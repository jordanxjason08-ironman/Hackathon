import { Members } from "./members";
import { GithubSessions, syncSeconds, type Grant, type Session } from "./github-sessions";
import { RefreshBusyError } from "./refresh-lock";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
export const repo = "jordanxjason08-ironman/Hackathon";
type Client = { id: string; secret: string };
type Clients = { login: Client; star: Client; store?: GithubSessions; members?: Members };
type Flow = {
  purpose: "login" | "login-sync" | "sync" | "link";
  proof: string;
  verifier: string;
  session: string;
  version?: string;
  en: boolean;
  expires: number;
};
const api = "https://api.github.com";
const token = () => randomBytes(32).toString("base64url");
const sha = (s: string) => createHash("sha256").update(s).digest("base64url");
export function clients(): Clients | undefined {
  const path = process.env.HACKATHON_GITHUB_CONFIG;
  if (!path) return;
  try {
    const c = JSON.parse(readFileSync(path, "utf8"));
    if (c.login?.id && c.login.secret && c.star?.id && c.star.secret && c.star.id !== c.login.id) {
      const dir = process.env.HACKATHON_GITHUB_SESSION_DIR;
      return {
        members: process.env.HACKATHON_MEMBER_DIR
          ? new Members(process.env.HACKATHON_MEMBER_DIR, path + ".member-key")
          : undefined,
        login: c.login,
        star: c.star,
        store: dir ? new GithubSessions(dir, path + ".session-key") : undefined,
      };
    }
  } catch {
    /* Never expose config errors to clients. */
  }
}
export function githubService(config: Clients | undefined, origin: string, send = fetch, clock = Date.now) {
  const flows = new Map<string, Flow>(),
    memory = new Map<string, Session>(),
    busy = new Set<string>();
  const disk = config?.store,
    sessions = disk ?? memory;
  setInterval(() => {
    const now = clock();
    for (const [k, v] of memory) if (v.expires <= now) memory.delete(k);
    for (const [k, v] of flows) if (v.expires <= now) flows.delete(k);
  }, 60000).unref();
  if (disk) {
    const sweep = () =>
      void disk.sweep(clock()).catch(() => console.error("GitHub session cleanup unavailable"));
    sweep();
    setInterval(sweep, 3600000).unref();
  }
  const cb = origin + "/api/account/github/callback";
  const prefix = origin.startsWith("https:") ? "__Host-hc-" : "hc-";
  // A fresh sign-in or explicit GitHub authorization starts a fixed site session.
  // Star grants may expire earlier and must never control the session lifetime.
  const sessionSeconds = 90 * 86400;
  const base = {
    "Cache-Control": "private, no-store",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex",
  };
  function cookie(r: Response, name: string, value = "", seconds = 0) {
    r.headers.append(
      "Set-Cookie",
      prefix +
        name +
        "=" +
        value +
        "; Path=/; Max-Age=" +
        seconds +
        "; HttpOnly; SameSite=Lax" +
        (origin.startsWith("https:") ? "; Secure" : ""),
    );
  }
  async function request(url: string, auth: string, method = "GET", body?: string) {
    return send(url, {
      method,
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
      redirect: "error",
      headers: {
        "User-Agent": "HackathonCalendar",
        Accept: "application/json",
        ...(auth ? { Authorization: "Bearer " + auth } : {}),
        ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}),
        ...(method === "PUT" ? { "Content-Length": "0" } : {}),
      },
      body,
    });
  }
  const exchangeUrl = "https://github.com/login/oauth/access_token";
  function credentials(data: Record<string, unknown>, limit: number): Grant {
    const {
      access_token: access,
      expires_in: seconds,
      refresh_token: refresh,
      refresh_token_expires_in: renewal,
    } = data;
    const now = clock();
    if (typeof access !== "string" || !access) throw Error();
    if (
      seconds !== undefined &&
      (typeof seconds !== "number" || !Number.isSafeInteger(seconds) || seconds <= 0)
    )
      throw Error();
    const accessUntil = typeof seconds === "number" ? Math.min(limit, now + seconds * 1000) : limit;
    if (
      typeof refresh === "string" &&
      refresh &&
      typeof renewal === "number" &&
      Number.isSafeInteger(renewal) &&
      renewal > 0
    )
      return { access, accessUntil, refresh, until: Math.min(limit, now + renewal * 1000) };
    return { access, accessUntil, until: accessUntil };
  }
  async function renew(grant: Grant, id: number) {
    const app = config!.star;
    const res = await request(
      exchangeUrl,
      "",
      "POST",
      new URLSearchParams({
        client_id: app.id,
        client_secret: app.secret,
        grant_type: "refresh_token",
        refresh_token: grant.refresh!,
      }).toString(),
    );
    if (res.status >= 500 || res.status === 429) throw Error();
    const data = await res.json();
    if (!res.ok || data.error) return;
    const next = credentials(data, grant.until);
    const verify = await request(api + "/user", next.access);
    if (!verify.ok || (await verify.json()).id !== id) return;
    return next;
  }
  async function identity(f: Flow, code: string) {
    const client = config![f.purpose === "login" || f.purpose === "link" ? "login" : "star"];
    const res = await request(
      exchangeUrl,
      "",
      "POST",
      new URLSearchParams({
        client_id: client.id,
        client_secret: client.secret,
        code,
        redirect_uri: cb,
        code_verifier: f.verifier,
      }).toString(),
    );
    if (!res.ok) throw Error();
    const grant = credentials(await res.json(), clock() + syncSeconds * 1000);
    const { access } = grant;
    const result = await request(api + "/user", access);
    if (!result.ok) throw Error();
    const { id, login } = await result.json();
    if (
      !Number.isSafeInteger(id) ||
      id <= 0 ||
      typeof login !== "string" ||
      !/^[a-zA-Z0-9-]{1,39}$/.test(login)
    )
      throw Error();
    return { id, login, grant };
  }
  const starUrl = api + "/user/starred/" + repo;
  const json = (data: object, status = 200) => Response.json(data, { status, headers: base });
  return async function handle(req: Request, action: string) {
    const read = (key: string) =>
      req.headers
        .get("cookie")
        ?.split(/;\s*/)
        .find((c) => c.startsWith(prefix + key + "="))
        ?.slice(prefix.length + key.length + 1) || "";
    const sid = read("sid");
    const processRequest = async () => {
      const now = clock();
      const stored = sessions.get(sid);
      const user = stored && stored.expires > now ? stored : undefined;
      if (user?.sync && user.sync.until <= now) delete user.sync;
      const account = (current = user) => ({
        ...(current ? {
          scope: sha("calendar-local:" + (current.member ? "member:" + current.member : "github:" + current.id)),
          expiresAt: current.expires,
        } : {}),
        ...(config?.members
          ? { passwordEnabled: true, nickname: current?.nickname ?? null, linked: !!current?.id }
          : {}),
        enabled: !!config,
        login: current?.login || null,
        starred: !!current?.starred,
        syncUntil: current?.sync?.until ?? null,
      });
      if (action === "session" && req.method === "GET") return json(account());
      if (!config) return json({ error: "disabled" }, 503);
      if (req.method === "GET" && action === "callback") {
        const q = new URL(req.url).searchParams;
        const state = q.get("state") || "",
          f = flows.get(state);
        function finish(message: string) {
          const r = new Response(null, {
            status: 303,
            headers: { ...base, Location: origin + (f?.en ? "/en/me" : "/me") + "#github-" + message },
          });
          if (f && sha(read("flow")) === f.proof) cookie(r, "flow");
          return r;
        }
        if (!f || f.expires <= now || sha(read("flow")) !== f.proof || sid !== f.session)
          return finish("expired");
        flows.delete(state);
        const code = q.get("code");
        if (q.has("error") || !code) return finish("cancel");
        if ((f.purpose === "sync" || f.purpose === "link") && (!user || f.version !== user.version))
          return finish("expired");

        try {
          const { id, login, grant } = await identity(f, code);
          const { access, until } = grant;
          if (user && f.purpose !== "link" && id !== user.id) return finish("different");
          const sync = f.purpose === "login-sync" || f.purpose === "sync";
          let starred = user?.starred ?? false;
          // Authorization is read-only here. Even a successful grant must never submit a Star.
          try {
            const check = await request(starUrl, access);
            if (check.status === 204 || check.status === 404) starred = check.status === 204;
            else if (sync) return finish("unavailable");
          } catch {
            if (sync) return finish("unavailable");
          }
          if (sync && until <= clock()) return finish("expired");
          if (user && (clock() >= user.expires || (f.purpose !== "sync" && f.purpose !== "link")))
            return finish("expired");
          if (!user && (f.purpose === "sync" || memory.size >= 10000)) return finish("retry");
          const linking = f.purpose === "link";
          if (linking && (!user?.member || user.id || !config.members)) return finish("expired");
          const member = await config.members?.github(id, login, linking ? user?.member : undefined);
          if (member?.error || (user?.member && user.member !== member?.uid)) return finish("conflict");
          if (user && clock() >= user.expires) return finish("expired");
          const key = user && !linking ? sid : token();
          sessions.set(key, {
            member: member?.uid,
            nickname: member?.nickname || undefined,
            id,
            login,
            starred,
            expires: clock() + sessionSeconds * 1000,
            sync: sync ? grant : undefined,
            version: token(),
          });
          if (linking) sessions.delete(sid);
          const r = finish(linking ? "linked" : sync ? "synced" : "welcome");
          cookie(r, "sid", key, sessionSeconds);
          return r;
        } catch {
          return finish("retry");
        }
      }
      if (
        req.method !== "POST" ||
        req.headers.get("origin") !== origin ||
        req.headers.get("x-calendar") !== "account-v1"
      )
        return json({ error: "origin" }, 403);
      if (action === "local-key") {
        if (!user?.member || !config.members || req.headers.get("x-calendar-scope") !== account().scope)
          return json({ error: "session" }, 403);
        return new Response(config.members.localKeys(user.member), {
          headers: { ...base, "Content-Type": "application/octet-stream", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" },
        });
      }
      if (action === "register" || action === "password" || action === "link") {
        if (!config.members) return json({ error: "disabled" }, 503);
        if (
          action === "link"
            ? !user?.member || user.id !== 0 || req.headers.get("x-login") !== user.login
            : !!user
        )
          return json({ error: "session" }, 409);
        const member = await config.members.authenticate(
          req,
          action,
          action === "link" ? user?.member : undefined,
        );
        if (member.error || !member.uid) {
          const error = member.error || "credentials";
          return json({ error }, error === "limit" ? 429 : error === "credentials" ? 401 : 400);
        }
        if (action !== "link") {
          const key = token();
          const signedIn: Session = {
            member: member.uid,
            nickname: member.nickname,
            id: member.github || 0,
            login: member.handle || "local:" + member.uid,
            starred: false,
            version: token(),
            expires: clock() + sessionSeconds * 1000,
          };
          sessions.set(key, signedIn);
          const r = json(account(signedIn));
          cookie(r, "sid", key, sessionSeconds);
          cookie(r, "flow");
          return r;
        }
        if (member.github || member.uid !== user?.member) return json({ error: "session" }, 409);
      }
      if (action === "sync" && user && !user.id) return json({ error: "session" }, 409);
      if (action === "login" || action === "login-sync") {
        if (user) return json({ error: "session" }, 409);
      } else if (!user || req.headers.get("x-login") !== user.login) return json({ error: "session" }, 409);
      if (action === "logout") {
        sessions.delete(sid);
        const r = json({ ok: true });
        cookie(r, "sid");
        cookie(r, "flow");
        return r;
      }

      if (action === "disconnect" && user) {
        delete user.sync;
        user.version = token();
        sessions.set(sid, user);
        for (const [k, f] of flows) if (f.session === sid) flows.delete(k);
        return json(account());
      }
      if (action === "star" && user) {
        if (req.headers.get("x-star-confirm") !== repo) return json({ error: "confirm" }, 403);
        let grant = user.sync;
        if (!grant) return json({ error: "sync" }, 409);
        if (user.starred) return json(account());
        const current = () => clock() < user.expires && !!user.sync && clock() < user.sync.until;
        const disable = () => {
          delete user.sync;
          user.version = token();
          sessions.set(sid, user);
          return json({ error: "sync" }, 409);
        };
        // Renew only for an explicit Star. A rotation never extends the original consent window.
        if (grant.refresh && grant.accessUntil <= clock() + 60000) {
          try {
            const next = await renew(grant, user.id);
            if (!next || !current() || clock() >= next.until) return disable();
            user.sync = grant = next;
            sessions.set(sid, user);
          } catch {
            return json({ error: "renew" }, 503);
          }
        }
        if (!current() || clock() >= grant.accessUntil) return disable();
        const access = grant.access;
        try {
          const readStar = () => request(starUrl, access);
          const check = await readStar();
          if (!current()) return json({ error: "sync" }, 409);
          if (check.status === 204) {
            user.starred = true;
            sessions.set(sid, user);
            return json(account());
          }
          if (check.status === 401 || check.status === 403) {
            return disable();
          }
          if (check.status !== 404) return json({ error: "unavailable" }, 502);
          // Never retry a write, even on timeout. Resolve ambiguity with one read.
          try {
            user.starred = (await request(starUrl, access, "PUT")).status === 204;
          } catch {
            /* read back below */
          }
          if (!user.starred && current()) {
            try {
              user.starred = (await readStar()).status === 204;
            } catch {
              /* unknown */
            }
          }
          if (user.starred) {
            try {
              sessions.set(sid, user);
            } catch {
              return json({ error: "unknown" }, 502);
            }
          }
          return user.starred ? json(account()) : json({ error: "unknown" }, 502);
        } catch {
          return json({ error: "unavailable" }, 502);
        }
      }
      if (action !== "login" && action !== "login-sync" && action !== "sync" && action !== "link")
        return json({ error: "action" }, 404);
      if (flows.size >= 2048) return json({ error: "busy" }, 429);
      const proof = token(),
        state = token(),
        verifier = token();
      flows.set(state, {
        purpose: action,
        proof: sha(proof),
        session: sid,
        version: user?.version,
        verifier,
        en: req.headers.get("x-lang") === "en",
        expires: now + 600000,
      });
      const query = new URLSearchParams({
        client_id: config[action === "login" || action === "link" ? "login" : "star"].id,
        redirect_uri: cb,
        state,
        code_challenge: sha(verifier),
        code_challenge_method: "S256",
        ...(action === "login-sync" || action === "sync" ? { scope: "offline_access" } : {}),
        ...(action === "sync" && user ? { login: user.login } : {}),
      });
      const r = json({ url: "https://github.com/login/oauth/authorize?" + query });
      cookie(r, "flow", proof, 600);
      return r;
    };
    try {
      if (action === "session" || action === "local-key" || !/^[\w-]{43}$/.test(sid) || !sessions.get(sid))
        return await processRequest();
      if (busy.has(sid)) return json({ error: "busy" }, 409);
      busy.add(sid);
      try {
        return await (disk ? disk.locked(sid, processRequest) : processRequest());
      } finally {
        busy.delete(sid);
      }
    } catch (e) {
      if (e instanceof RefreshBusyError) return json({ error: "busy" }, 409);
      return json({ error: "storage" }, 503);
    }
  };
}

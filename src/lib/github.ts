import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
export const repo = "jordanxjason08-ironman/Hackathon";
type Client = { id: string; secret: string };
type Clients = { login: Client; star: Client };
type Grant = { access: string; until: number };
type Session = { sync?: Grant; id: number; login: string; starred: boolean; expires: number; busy?: boolean };
type Flow = {
  purpose: "login" | "login-sync" | "sync";
  proof: string;
  verifier: string;
  session: string;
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
    if (c.login?.id && c.login.secret && c.star?.id && c.star.secret && c.star.id !== c.login.id) return c;
  } catch {
    /* Never expose config errors to clients. */
  }
}
export function githubService(config: Clients | undefined, origin: string, send = fetch, clock = Date.now) {
  const flows = new Map<string, Flow>(),
    sessions = new Map<string, Session>();
  // Bound credential lifetime even when no further requests arrive.
  setInterval(() => {
    const now = clock();
    for (const [k, v] of sessions) {
      if (v.expires <= now) sessions.delete(k);
      else if (v.sync && v.sync.until <= now) delete v.sync;
    }
    for (const [k, v] of flows) if (v.expires <= now) flows.delete(k);
  }, 60000).unref();
  const cb = origin + "/api/account/github/callback";
  const prefix = origin.startsWith("https:") ? "__Host-hc-" : "hc-";
  const ttl = 8 * 3600;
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
  async function identity(f: Flow, code: string) {
    const client = config![f.purpose === "login" ? "login" : "star"];
    const res = await request(
      "https://github.com/login/oauth/access_token",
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
    const { access_token: access, expires_in } = await res.json();
    const until = clock() + 1000 * (Number.isFinite(expires_in) ? Math.min(ttl, expires_in) : ttl);
    if (typeof access !== "string" || !access) throw Error();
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
    return { id, login, access, until };
  }
  const starUrl = api + "/user/starred/" + repo;
  const json = (data: object, status = 200) => Response.json(data, { status, headers: base });
  return async function handle(req: Request, action: string) {
    const now = clock();
    for (const [k, v] of flows) if (v.expires <= now) flows.delete(k);
    for (const [k, v] of sessions) if (v.expires <= now) sessions.delete(k);
    const read = (key: string) =>
      req.headers
        .get("cookie")
        ?.split(/;\s*/)
        .find((c) => c.startsWith(prefix + key + "="))
        ?.slice(prefix.length + key.length + 1) || "";
    const sid = read("sid"),
      user = sessions.get(sid);
    if (user?.sync && now >= user.sync.until) delete user.sync;
    const account = () => ({
      enabled: !!config,
      login: user?.login || null,
      starred: !!user?.starred,
      syncUntil: user?.sync?.until ?? null,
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
      if (!f || sha(read("flow")) !== f.proof || sid !== f.session) return finish("expired");
      flows.delete(state);
      const code = q.get("code");
      if (q.has("error") || !code) return finish("cancel");
      if (f.purpose === "sync" && (!user || user.busy)) return finish("expired");
      if (user) user.busy = true;
      try {
        const { id, login, access, until } = await identity(f, code);
        if (user && id !== user.id) return finish("different");
        const sync = f.purpose !== "login";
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
        if (user) {
          if (sessions.get(sid) !== user || clock() >= user.expires || f.purpose !== "sync")
            return finish("expired");
          user.sync = { access, until: Math.min(user.expires, until) };
          user.starred = starred;
          return finish("synced");
        }
        if (f.purpose === "sync" || sessions.size >= 10000) return finish("retry");
        const key = token();
        sessions.set(key, {
          id,
          login,
          starred,
          expires: clock() + ttl * 1000,
          sync: sync ? { access, until } : undefined,
        });
        const r = finish(sync ? "synced" : "welcome");
        cookie(r, "sid", key, ttl);
        return r;
      } catch {
        return finish("retry");
      } finally {
        if (user) user.busy = false;
      }
    }
    if (
      req.method !== "POST" ||
      req.headers.get("origin") !== origin ||
      req.headers.get("x-calendar") !== "account-v1"
    )
      return json({ error: "origin" }, 403);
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
    if (user?.busy) return json({ error: "busy" }, 409);
    if (action === "disconnect" && user) {
      delete user.sync;
      for (const [k, f] of flows) if (f.session === sid) flows.delete(k);
      return json(account());
    }
    if (action === "star" && user) {
      if (req.headers.get("x-star-confirm") !== repo) return json({ error: "confirm" }, 403);
      const grant = user.sync;
      if (!grant) return json({ error: "sync" }, 409);
      if (user.starred) return json(account());
      const current = () => sessions.get(sid) === user && user.sync === grant && clock() < grant.until;
      user.busy = true;
      try {
        const readStar = () => request(starUrl, grant.access);
        const check = await readStar();
        if (!current()) return json({ error: "sync" }, 409);
        if (check.status === 204) {
          user.starred = true;
          return json(account());
        }
        if (check.status === 401 || check.status === 403) {
          delete user.sync;
          return json({ error: "sync" }, 409);
        }
        if (check.status !== 404) return json({ error: "unavailable" }, 502);
        // Never retry a write, even on timeout. Resolve ambiguity with one read.
        try {
          user.starred = (await request(starUrl, grant.access, "PUT")).status === 204;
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
        return user.starred ? json(account()) : json({ error: "unknown" }, 502);
      } catch {
        return json({ error: "unavailable" }, 502);
      } finally {
        user.busy = false;
      }
    }
    if (action !== "login" && action !== "login-sync" && action !== "sync")
      return json({ error: "action" }, 404);
    if (flows.size >= 2048) return json({ error: "busy" }, 429);
    const proof = token(),
      state = token(),
      verifier = token();
    flows.set(state, {
      purpose: action,
      proof: sha(proof),
      session: sid,
      verifier,
      en: req.headers.get("x-lang") === "en",
      expires: now + 600000,
    });
    const query = new URLSearchParams({
      client_id: config[action === "login" ? "login" : "star"].id,
      redirect_uri: cb,
      state,
      code_challenge: sha(verifier),
      code_challenge_method: "S256",
      ...(action === "sync" && user ? { login: user.login } : {}),
    });
    const r = json({ url: "https://github.com/login/oauth/authorize?" + query });
    cookie(r, "flow", proof, 600);
    return r;
  };
}

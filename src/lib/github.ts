import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
export const repo = "jordanxjason08-ironman/Hackathon";
type Client = { id: string; secret: string };
type Clients = { login: Client; star: Client };
type Session = { id: number; login: string; starred: boolean; expires: number; busy?: boolean };
type Flow = {
  purpose: keyof Clients;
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
    const client = config![f.purpose];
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
    const access = (await res.json()).access_token;
    if (typeof access !== "string" || !access) throw Error();
    const result = await request(api + "/user", access);
    if (!result.ok) throw Error();
    const { id, login } = await result.json();
    if (!Number.isSafeInteger(id) || id <= 0 || typeof login !== "string" || !/^[a-zA-Z0-9-]{1,39}$/.test(login))
      throw Error();
    return { id, login, access };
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
    if (action === "session" && req.method === "GET")
      return json({ enabled: !!config, login: user?.login || null, starred: user?.starred || false });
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
      if (f.purpose === "star" && (!user || user.busy)) return finish("expired");
      if (user) user.busy = true;
      try {
        const { id, login, access } = await identity(f, code);
        if (f.purpose === "login") {
          if (sessions.size >= 10000) return finish("retry");
          const key = token();
          let starred = false;
          try {
            starred = (await request(starUrl, access)).status === 204;
          } catch {
            /* Public star status may not be available. */
          }
          if (sid) sessions.delete(sid);
          sessions.set(key, { id, login, starred, expires: clock() + ttl * 1000 });
          const r = finish("welcome");
          cookie(r, "sid", key, ttl);
          return r;
        }
        if (!user || id !== user.id) return finish("different");
        const current = () => sessions.get(sid) === user && clock() < user.expires;
        if (!current()) return finish("expired");
        const check = await request(starUrl, access);
        if (check.status === 204) {
          user.starred = true;
          return finish("already");
        }
        if (check.status !== 404 || !current()) return finish("unavailable");
        // Only an explicit Star flow can write. A lost reply can trigger one read, never a repeated PUT.
        let confirmed = false;
        try {
          confirmed = (await request(starUrl, access, "PUT")).status === 204;
        } catch {
          /* recheck below */
        }
        if (!confirmed)
          try {
            confirmed = (await request(starUrl, access)).status === 204;
          } catch {
            /* unknown */
          }
        if (confirmed) user.starred = true;
        return finish(confirmed ? "starred" : "unknown");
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
    if (action === "logout") {
      sessions.delete(sid);
      const r = json({ ok: true });
      cookie(r, "sid");
      cookie(r, "flow");
      return r;
    }
    if (action !== "login" && action !== "star") return json({ error: "action" }, 404);
    if (action === "star" && (!user || user.busy || req.headers.get("x-login") !== user.login))
      return json({ error: "session" }, 409);
    if (action === "star" && user?.starred) return json({ starred: true });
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
      client_id: config[action].id,
      redirect_uri: cb,
      state,
      code_challenge: sha(verifier),
      code_challenge_method: "S256",
      ...(action === "star" && user ? { login: user.login } : {}),
    });
    const r = json({ url: "https://github.com/login/oauth/authorize?" + query });
    cookie(r, "flow", proof, 600);
    return r;
  };
}

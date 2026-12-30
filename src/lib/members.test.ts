import test, { type TestContext } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { tmpdir } from "node:os";
import { mkdtempSync, readFileSync, rmSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { Members } from "./members";
import { githubService } from "./github";
import { contactKey, validateMember } from "./member-input";
const origin = "https://calendar.test";
const profile = { contact: "Demo+member@example.com", nickname: "星空旅人", password: "fixture passphrase" };
function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "calendar-login-")),
    dir = join(root, "members"),
    key = join(root, "key");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(key, randomBytes(32), { mode: 0o600 });
  const create = () =>
    githubService(
      {
        members: new Members(dir, key),
        login: { id: "login", secret: "fixture" },
        star: { id: "star", secret: "fixture" },
      },
      origin,
      async (url, init) => {
        if (String(url).endsWith("access_token")) return Response.json({ access_token: "fixture" });
        if (String(url).endsWith("/user")) return Response.json({ id: 42, login: "ExampleGithub" });
        assert.equal(init?.method, "GET");
        return new Response(null, { status: 404 });
      },
    );
  let run = create();
  const call = (action: string, data?: object, cookie = "", login = "", from = origin, query = "") =>
    run(
      new Request(origin + "/api/account/github/" + action + query, {
        method: ["session", "callback"].includes(action) ? "GET" : "POST",
        headers: {
          origin: from,
          "X-Calendar": "account-v1",
          "Content-Type": "application/json",
          cookie,
          "X-Login": login,
          "X-Calendar-Scope": action === "local-key" ? login : "",
        },
        body: data ? JSON.stringify(data) : undefined,
      }),
      action,
    );
  async function authorize(action: string, sid = "", login = "") {
    const r = await call(action, action === "link" ? { password: profile.password } : undefined, sid, login);
    assert.equal(r.status, 200);
    const url = new URL((await r.json()).url);
    assert.equal(url.searchParams.get("client_id"), "login");
    assert.equal(url.searchParams.has("scope"), false);
    const proof = r.headers.get("set-cookie")!.split(";")[0];
    return call(
      "callback",
      undefined,
      proof + "; " + sid,
      "",
      origin,
      "?state=" + url.searchParams.get("state") + "&code=fake",
    );
  }
  return { call, authorize, restart: () => (run = create()), file: join(dir, "members.sqlite") };
}
const sid = (res: Response) =>
  res.headers
    .getSetCookie()
    .find((v) => v.startsWith("__Host-hc-sid="))!
    .split(";")[0];
test("Contact normalization and form errors", () => {
  assert.equal(contactKey("  Demo+Test@EXAMPLE.com "), "demo+test@example.com");
  assert.equal(contactKey("138 0000 0000"), "+8613800000000");
  assert.equal(contactKey("+86 138-0000-0000"), "+8613800000000");
  assert.equal(contactKey("+1 (202) 555-0110"), "+12025550110");
  for (const contact of ["demo@", "x@a..com", "@domain.test", "12", "138000000", "abc", "12345678901"])
    assert.equal(validateMember("register", { ...profile, contact }), "contact");
  assert.equal(validateMember("register", { ...profile, password: "short" }), "password");
  assert.equal(validateMember("register", { ...profile, nickname: "13800000000" }), "nickname");
});
test("Registration creates an isolated session, survives a restart and never stores raw contact or password", async (t) => {
  const f = fixture(t);
  assert.equal((await f.call("register", profile, "", "", "https://other.test")).status, 403);
  assert.equal((await f.call("register", { ...profile, github: 42 })).status, 400);
  const before = Date.now();
  const r = await f.call("register", profile);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("set-cookie")!, /Max-Age=7776000;/);
  assert.match(r.headers.get("set-cookie")!, /HttpOnly; SameSite=Lax; Secure/);
  const value = await r.json();
  assert.ok(value.expiresAt >= before + 90 * 86400000 && value.expiresAt <= Date.now() + 90 * 86400000);
  assert.equal(value.nickname, profile.nickname);
  assert.match(value.scope, /^[\w-]{43}$/);
  assert.equal((await (await f.call("session")).json()).scope, undefined);
  assert.equal(value.linked, false);
  assert.equal((await f.call("sync", undefined, sid(r), value.login)).status, 409);
  assert.equal((await f.call("logout", undefined, sid(r), value.login)).status, 200);
  assert.equal((await (await f.call("session", undefined, sid(r))).json()).login, null);
  f.restart();
  const invalid = await f.call("password", { ...profile, password: "not-the-password" });
  const missing = await f.call("password", { ...profile, contact: "unknown@example.com" });
  assert.equal(invalid.status, 401);
  assert.equal(missing.status, 401);
  assert.deepEqual(await invalid.json(), await missing.json());
  const login = await f.call("password", { ...profile, contact: profile.contact.toUpperCase() });
  assert.match(login.headers.get("set-cookie")!, /Max-Age=7776000;/);
  const resumed = await login.json();
  assert.equal(resumed.login, value.login);
  assert.equal(resumed.scope, value.scope);
  const other = await (await f.call("register", { ...profile, contact: "different@example.com" })).json();
  assert.ok(other.scope && other.scope !== value.scope);
  assert.notEqual(sid(login), sid(r));
  assert.equal(statSync(f.file).mode & 0o077, 0);
  assert.doesNotMatch(readFileSync(f.file).toString(), /example\.com|fixture passphrase/i);
});
test("Concurrent phone registrations normalize to a single account, with a non-unique display name", async (t) => {
  const f = fixture(t);
  const results = await Promise.all(
    ["13800000000", "+86 13800000000"].map((contact) => f.call("register", { ...profile, contact })),
  );
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 400]);
  assert.equal((await f.call("password", { ...profile, contact: "+8613800000000" })).status, 200);
  assert.equal((await f.call("register", profile)).status, 200);
});
test("Password-confirmed GitHub link persists across login methods and never enables sync", async (t) => {
  const f = fixture(t);
  const r = await f.call("register", profile),
    account = await r.json();
  assert.equal((await f.call("link", { password: "wrong-password" }, sid(r), account.login)).status, 401);
  const linked = await f.authorize("link", sid(r), account.login);
  assert.match(linked.headers.get("location")!, /github-linked$/);
  assert.equal((await (await f.call("session", undefined, sid(r))).json()).login, null);
  const back = await f.authorize("login");
  const gh = await (await f.call("session", undefined, sid(back))).json();
  assert.equal(gh.nickname, profile.nickname);
  assert.equal(gh.syncUntil, null);
  assert.equal(gh.linked, true);
  const password = await (await f.call("password", profile)).json();
  assert.equal(password.login, gh.login);
  assert.ok(gh.scope && gh.scope === account.scope && gh.scope === password.scope);
});
test("Existing GitHub registration cannot be silently merged into a password account", async (t) => {
  const f = fixture(t);
  await f.authorize("login");
  const r = await f.call("register", profile),
    account = await r.json();
  const conflict = await f.authorize("link", sid(r), account.login);
  assert.match(conflict.headers.get("location")!, /github-conflict$/);
  assert.equal((await (await f.call("session", undefined, sid(r))).json()).linked, false);
});
test("Contact registration throttling persists across restarts", async (t) => {
  const f = fixture(t);
  for (let i = 0; i < 5; i++) await f.call("register", profile);
  f.restart();
  const r = await f.call("register", profile);
  assert.equal(r.status, 429);
  assert.equal((await r.json()).error, "limit");
});

test("Local keys require the matching active member and are isolated, stable and never cached", async (t) => {
  const f = fixture(t);
  const a = await f.call("register",profile);
  const b = await f.call("register",{...profile,contact:"second@example.com"});
  const one = await a.json(), two = await b.json();
  const request = (cookie: string, scope: string) => f.call("local-key", undefined, cookie, scope);
  assert.equal((await request("", one.scope)).status, 403);
  assert.equal((await request(sid(a), two.scope)).status, 403);
  assert.equal((await f.call("local-key",undefined,sid(a),one.scope,"https://other.test")).status,403);
  const first = await request(sid(a),one.scope);
  assert.equal(first.status,200);
  assert.match(first.headers.get("cache-control") || "", /no-store/);
  const material = Buffer.from(await first.arrayBuffer());
  assert.equal(material.length,64);
  const other = Buffer.from(await (await request(sid(b),two.scope)).arrayBuffer());
  assert.ok(!material.equals(other));
  await f.call("logout",undefined,sid(a),one.login);
  assert.equal((await request(sid(a),one.scope)).status,403);
  f.restart();
  const back = await f.call("password",profile);
  const resumed = await request(sid(back),one.scope);
  assert.ok(material.equals(Buffer.from(await resumed.arrayBuffer())));
});

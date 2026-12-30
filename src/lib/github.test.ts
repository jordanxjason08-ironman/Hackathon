import assert from "node:assert/strict";
import test from "node:test";
import { githubService, repo } from "./github";
const origin = "https://calendar.test";
const conf = { login: { id: "sign-in", secret: "fixture" }, star: { id: "star", secret: "fixture" } };
import { GithubSessions, syncSeconds } from "./github-sessions";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
function fixture(renewable = false, store?: GithubSessions) {
  let rotations = 0,
    failRefresh = false,
    revoked = false,
    blockRead = false;

  let now = 1000,
    id = 9,
    star = 404,
    puts = 0,
    reads = 0,
    lost = false,
    uncertain = false;
  const send: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/access_token")) {
      const body = new URLSearchParams(String(init?.body));
      if (body.get("grant_type") === "refresh_token") {
        assert.equal(body.get("client_id"), "star");
        assert.equal(body.get("refresh_token"), "fixture-rotate-" + rotations);
        if (failRefresh) throw Error("temporary");
        if (revoked) return Response.json({ error: "bad_refresh_token" });
        rotations++;
      } else {
        assert.ok(body.get("code_verifier"));
        assert.equal(body.get("redirect_uri"), origin + "/api/account/github/callback");
      }
      if (renewable && body.get("client_id") === "star")
        return Response.json({
          access_token: "fixture-access-" + rotations,
          expires_in: 28800,
          refresh_token: "fixture-rotate-" + rotations,
          refresh_token_expires_in: 15897600,
        });
      return Response.json({ access_token: "mock-credential", expires_in: 3600 });
    }
    if (rotations > 0)
      assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer fixture-access-" + rotations);
    if (url.endsWith("/user")) return Response.json({ login: "example", id });
    assert.equal(url, "https://api.github.com/user/starred/" + repo);
    if (init?.method === "PUT") {
      puts++;
      if (uncertain) throw Error("network");
      star = 204;
      if (lost) throw Error("timeout");
      return new Response(null, { status: 204 });
    }
    if (blockRead) return new Response(null, { status: 503 });
    reads++;
    return new Response(null, { status: star });
  };
  const create = () => githubService({ ...conf, store }, origin, send, () => now);
  let handle = create();
  const call = (action: string, cookie = "", qs = "", from = origin, confirm = repo, login = "example") =>
    handle(
      new Request(origin + "/api/account/github/" + action + qs, {
        method: ["callback", "session"].includes(action) ? "GET" : "POST",
        headers: {
          cookie,
          origin: from,
          "x-calendar": "account-v1",
          "x-login": login,
          "x-star-confirm": confirm,
        },
      }),
      action,
    );
  async function start(purpose: string, sid = "") {
    const r = await call(purpose, sid);
    assert.equal(r.status, 200);
    const redirect = new URL((await r.json()).url);
    assert.equal(redirect.host, "github.com");
    assert.equal(redirect.searchParams.get("client_id"), purpose === "login" ? "sign-in" : "star");
    assert.equal(redirect.searchParams.get("code_challenge_method"), "S256");
    assert.equal(redirect.searchParams.get("scope"), purpose === "login" ? null : "offline_access");
    const cookie = r.headers.get("set-cookie")!.split(";")[0] + (sid ? "; " + sid : "");
    const state = redirect.searchParams.get("state");
    return (opts = { cookie, code: "ok" }, cancel = false) =>
      call(
        "callback",
        opts.cookie,
        "?state=" + state + (cancel ? "&error=access_denied" : "&code=" + opts.code),
      );
  }
  async function login(sync = false) {
    const done = await start(sync ? "login-sync" : "login");
    const r = await done();
    assert.match(r.headers.get("location")!, sync ? /synced$/ : /welcome$/);
    assert.equal(puts, 0);
    const cookie = r.headers.getSetCookie().find((k) => k.startsWith("__Host-hc-sid="))!;
    assert.match(cookie, /Max-Age=7776000;/);
    assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
    return cookie.split(";")[0];
  }
  return {
    call,
    start,
    login,
    rotations: () => rotations,
    advance: (seconds: number) => (now += seconds * 1000),
    restart: () => (handle = create()),
    blockRead: (block: boolean) => (blockRead = block),
    failRefresh: () => (failRefresh = true),
    revoke: () => (revoked = true),
    stats: () => ({ puts, reads }),
    change: () => id++,
    expiry: () => (now += 601000),
    existing: () => (star = 204),
    deny: () => (star = 403),
    lapse: () => (now += 3601000),
    uncertain: () => (uncertain = true),
    fail: () => (lost = true),
  };
}
for (const sync of [false, true]) {
  test("Site login lasts exactly 90 days independent of a one-hour GitHub token, sync=" + sync, async () => {
    const f = fixture(), sid = await f.login(sync);
    const session = async () => (await f.call("session", sid)).json();
    const expires = 1000 + 90 * 86400000;
    f.advance(3600);
    assert.equal((await session()).syncUntil, null);
    assert.equal((await f.call("star", sid)).status, 409);
    f.advance(90 * 86400 - 3601);
    assert.equal((await session()).login, "example");
    assert.equal((await session()).expiresAt, expires);
    f.advance(1);
    assert.equal((await session()).login, null);
    assert.equal((await session()).scope, undefined);
    assert.equal(f.stats().puts, 0);
  });
}
test("Disconnect never shortens or renews the site session", async () => {
  const f = fixture(true), sid = await f.login(true);
  f.advance(86400);
  const result = await f.call("disconnect", sid);
  assert.equal(result.headers.has("set-cookie"), false);
  assert.equal((await result.json()).expiresAt, 1000 + 90 * 86400000);
  f.advance(86400);
  assert.equal((await (await f.call("session", sid)).json()).login, "example");
  assert.equal((await f.call("star", sid)).status, 409);
});
test("login cannot star. Origin, browser proof, single use and logout are enforced", async () => {
  const f = fixture();
  assert.equal((await f.call("login", "", "", "https://other.test")).status, 403);
  assert.equal((await f.call("star")).status, 409);
  const end = await f.start("login");
  assert.match((await end({ cookie: "", code: "ok" })).headers.get("location")!, /expired$/);
  assert.match((await end()).headers.get("location")!, /welcome$/);
  assert.match((await end()).headers.get("location")!, /expired$/);
  const sid = await f.login();
  const consent = await f.start("sync", sid);
  await f.call("logout", sid);
  assert.match((await consent()).headers.get("location")!, /expired$/);
  assert.equal(f.stats().puts, 0);
});

for (const result of ["different", "unavailable", "expired", "cancel", "synced"]) {
  test("Enabling sync does not star: " + result, async () => {
    const f = fixture(),
      sid = await f.login();
    assert.equal((await f.call("star", sid)).status, 409);
    const end = await f.start("sync", sid);
    if (result === "different") f.change();
    if (result === "unavailable") f.deny();
    if (result === "expired") f.expiry();
    const r = await end(undefined, result === "cancel");
    assert.equal(r.headers.get("location"), origin + "/me#github-" + result);
    assert.match((await end()).headers.get("location")!, /expired$/);
    const value = await (await f.call("session", sid)).json();
    assert.equal(!!value.syncUntil, result === "synced");
    assert.equal(f.stats().puts, 0);
  });
}
test("Combined sign-in grants one session, never exposes credentials or auto-stars", async () => {
  const f = fixture(),
    sid = await f.login(true);
  const res = await f.call("session", sid);
  const { scope, expiresAt, ...session } = await res.json();
  assert.match(scope, /^[\w-]{43}$/);
  assert.equal(expiresAt, 1000 + 90 * 86400000);
  assert.deepEqual(session, { enabled: true, login: "example", starred: false, syncUntil: 3601000 });
  assert.equal((await f.call("star", sid, "", origin, "")).status, 403);
  assert.equal((await f.call("star", sid, "", origin, repo, "other")).status, 409);
  assert.equal((await f.call("star", sid, "", "https://other.test")).status, 403);
  assert.equal((await f.call("disconnect", sid)).status, 200);
  assert.equal((await f.call("star", sid)).status, 409);
  assert.equal(f.stats().puts, 0);
});
test("A pending authorization cannot re-enable a disconnected session", async () => {
  const f = fixture(),
    sid = await f.login(),
    end = await f.start("sync", sid);
  await f.call("disconnect", sid);
  assert.match((await end()).headers.get("location")!, /expired$/);
  assert.equal((await f.call("star", sid)).status, 409);
});
for (const result of ["starred", "already", "expired", "denied", "timeout", "unknown", "logout"]) {
  test("Explicit Star confirmation: " + result, async () => {
    const f = fixture(),
      sid = await f.login(true);
    if (result === "already") f.existing();
    if (result === "expired") f.lapse();
    if (result === "denied") f.deny();
    if (result === "timeout") f.fail();
    if (result === "unknown") f.uncertain();
    if (result === "logout") await f.call("logout", sid);
    const res = await f.call("star", sid);
    const body = await res.json();
    if (result === "unknown") assert.equal(body.error, "unknown");
    else if (["expired", "denied", "logout"].includes(result)) assert.equal(res.status, 409);
    else {
      assert.equal(body.starred, true);
      await f.call("star", sid);
    }
    assert.equal(f.stats().puts, ["starred", "timeout", "unknown"].includes(result) ? 1 : 0);
  });
}
test("Concurrent confirmations cannot submit a second Star", async () => {
  const f = fixture(),
    sid = await f.login(true);
  const responses = await Promise.all([f.call("star", sid), f.call("star", sid)]);
  assert.deepEqual(
    responses.map((r) => r.status),
    [200, 409],
  );
  assert.equal(f.stats().puts, 1);
});
test("Only confirmed stars refresh rotating credentials, without sliding the 90-day deadline", async () => {
  const f = fixture(true),
    sid = await f.login(true);
  const deadline = 1000 + 90 * 86400000;
  f.advance(86400);
  assert.equal((await (await f.call("session", sid)).json()).syncUntil, deadline);
  assert.equal(f.rotations(), 0);
  f.blockRead(true);
  assert.equal((await f.call("star", sid)).status, 502);
  assert.equal(f.rotations(), 1);
  assert.equal(f.stats().puts, 0);
  f.advance(88 * 86400);
  f.blockRead(false);
  const r = await f.call("star", sid);
  assert.equal((await r.json()).syncUntil, deadline);
  assert.equal(f.rotations(), 2);
  assert.equal(f.stats().puts, 1);
  f.advance(86400);
  assert.equal((await f.call("star", sid)).status, 409);
  assert.equal((await (await f.call("session", sid)).json()).login, null);
  assert.equal(f.rotations(), 2);
});
test("Enabling sync after login gets its own full term. Disconnect stops renewal", async () => {
  const f = fixture(true),
    sid = await f.login();
  f.advance(7 * 3600);
  const end = await f.start("sync", sid),
    response = await end();
  assert.match(response.headers.get("set-cookie")!, /Max-Age=7776000/);
  f.advance(89 * 86400);
  assert.equal((await f.call("disconnect", sid)).status, 200);
  assert.equal((await f.call("star", sid)).status, 409);
  assert.equal(f.rotations(), 0);
});
for (const result of ["revoked", "different", "network", "expired"]) {
  test("Refresh does not submit a Star: " + result, async () => {
    const f = fixture(true),
      sid = await f.login(true);
    f.advance(result === "expired" ? syncSeconds : 28801);
    if (result === "different") f.change();
    if (result === "network") f.failRefresh();
    if (result === "revoked") f.revoke();
    const res = await f.call("star", sid);
    assert.equal(
      (await res.json()).error,
      result === "expired" ? "session" : result === "network" ? "renew" : "sync",
    );
    assert.equal(f.rotations(), result === "different" ? 1 : 0);
    assert.equal(f.stats().puts, 0);
  });
}
test("Encrypted sessions survive restarts, serialize refreshes and disappear on logout or expiry", async (t) => {
  const root = mkdtempSync(join(tmpdir(), "hc-auth-")),
    directory = join(root, "sessions"),
    key = join(root, "key");
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(key, randomBytes(32), { mode: 0o600 });
  const store = new GithubSessions(directory, key);
  const f = fixture(true, store),
    sid = await f.login(true);
  const files = () => readdirSync(directory).filter((x) => x.endsWith(".session"));
  const content = () => readFileSync(join(directory, files()[0]));
  assert.equal(files().length, 1);
  assert.doesNotMatch(content().toString(), /fixture|example|access_token|refresh_token/);
  assert.ok(!files()[0].includes(sid.split("=")[1]));
  f.advance(36000);
  f.restart();
  assert.equal((await (await f.call("session", sid)).json()).login, "example");
  const first = f.call("star", sid);
  f.restart();
  const results = await Promise.all([first, f.call("star", sid)]);
  assert.ok(results.some((r) => r.ok));
  assert.equal(f.rotations(), 1);
  assert.equal(f.stats().puts, 1);
  f.restart();
  assert.equal((await (await f.call("session", sid)).json()).starred, true);
  await f.call("logout", sid);
  assert.equal(files().length, 0);
  const g = fixture(true, store);
  await g.login(true);
  await store.sweep(1000 + syncSeconds * 1000);
  assert.equal(files().length, 0);
});

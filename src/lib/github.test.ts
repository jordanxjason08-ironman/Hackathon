import assert from "node:assert/strict";
import test from "node:test";
import { githubService, repo } from "./github";
const origin = "https://calendar.test";
const conf = { login: { id: "sign-in", secret: "fixture" }, star: { id: "star", secret: "fixture" } };
function fixture() {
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
      assert.ok(body.get("code_verifier"));
      assert.equal(body.get("redirect_uri"), origin + "/api/account/github/callback");
      return Response.json({ access_token: "mock-credential", expires_in: 3600 });
    }
    if (url.endsWith("/user")) return Response.json({ login: "example", id });
    assert.equal(url, "https://api.github.com/user/starred/" + repo);
    if (init?.method === "PUT") {
      puts++;
      if (uncertain) throw Error("network");
      star = 204;
      if (lost) throw Error("timeout");
      return new Response(null, { status: 204 });
    }
    reads++;
    return new Response(null, { status: star });
  };
  const handle = githubService(conf, origin, send, () => now);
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
    assert.match(cookie, /HttpOnly; SameSite=Lax; Secure/);
    return cookie.split(";")[0];
  }
  return {
    call,
    start,
    login,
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
  assert.deepEqual(await res.json(), { enabled: true, login: "example", starred: false, syncUntil: 3601000 });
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

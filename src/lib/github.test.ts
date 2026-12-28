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
    lost = false;
  const send: typeof fetch = async (input, init) => {
    const url = String(input);
    if (url.endsWith("/access_token")) {
      const body = new URLSearchParams(String(init?.body));
      assert.ok(body.get("code_verifier"));
      assert.equal(body.get("redirect_uri"), origin + "/api/account/github/callback");
      return Response.json({ access_token: "mock" });
    }
    if (url.endsWith("/user")) return Response.json({ login: "example", id });
    assert.equal(url, "https://api.github.com/user/starred/" + repo);
    if (init?.method === "PUT") {
      puts++;
      star = 204;
      if (lost) throw Error("timeout");
      return new Response(null, { status: 204 });
    }
    reads++;
    return new Response(null, { status: star });
  };
  const handle = githubService(conf, origin, send, () => now);
  const call = (action: string, cookie = "", qs = "", from = origin) =>
    handle(
      new Request(origin + "/api/account/github/" + action + qs, {
        method: ["callback", "session"].includes(action) ? "GET" : "POST",
        headers: { cookie, origin: from, "x-calendar": "account-v1", "x-login": "example" },
      }),
      action,
    );
  async function start(purpose: string, sid = "") {
    const r = await call(purpose, sid);
    assert.equal(r.status, 200);
    const redirect = new URL((await r.json()).url);
    assert.equal(redirect.host, "github.com");
    assert.equal(redirect.searchParams.get("client_id"), purpose === "star" ? "star" : "sign-in");
    assert.equal(redirect.searchParams.get("code_challenge_method"), "S256");
    const cookie = r.headers.get("set-cookie")!.split(";")[0] + (sid ? "; " + sid : "");
    const state = redirect.searchParams.get("state");
    return (opts = { cookie, code: "ok" }, cancel = false) =>
      call("callback", opts.cookie, "?state=" + state + (cancel ? "&error=access_denied" : "&code=" + opts.code));
  }
  async function login() {
    const done = await start("login");
    const r = await done();
    assert.match(r.headers.get("location")!, /welcome$/);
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
  const consent = await f.start("star", sid);
  await f.call("logout", sid);
  assert.match((await consent()).headers.get("location")!, /expired$/);
  assert.equal(f.stats().puts, 0);
});
for (const result of ["starred", "already", "different", "unavailable", "expired", "timeout", "cancel"]) {
  test("Star consent outcome " + result, async () => {
    const f = fixture();
    const sid = await f.login();
    const end = await f.start("star", sid);
    if (result === "already") f.existing();
    if (result === "different") f.change();
    if (result === "unavailable") f.deny();
    if (result === "expired") f.expiry();
    if (result === "timeout") f.fail();
    const r = await end(undefined, result === "cancel");
    assert.equal(r.headers.get("location"), origin + "/me#github-" + (result === "timeout" ? "starred" : result));
    await end();
    assert.equal(f.stats().puts, ["timeout", "starred"].includes(result) ? 1 : 0);
  });
}

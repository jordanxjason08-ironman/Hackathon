import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import timers from "node:timers/promises";
import test, { type TestContext } from "node:test";
import { pullConnpass as cachedConnpass, refreshConnpass as pullConnpass, pullEthGlobal } from "./sources";

const calendar = (events: string) => `BEGIN:VCALENDAR\r\nVERSION:2.0\r\n${events}\r\nEND:VCALENDAR`;
const icsEvent = (extra = "") => `BEGIN:VEVENT\r\nSUMMARY:ETHGlobal Can\r\n nes\r\nDTSTART;VALUE=DATE:20270414\r\nDTEND;VALUE=DATE:20270417\r\nDESCRIPTION:Hackathon\\nOfficial event\r\nURL:https://ethglobal.com/events/cannes2027\r\nLOCATION:Cannes\\, France\r\n${extra}\r\nEND:VEVENT`;

test("ETHGlobal uses the attributed public calendar when the official page is blocked", async context => {
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    if (String(input) === "https://ethglobal.com/events") return new Response("challenge", { status: 403 });
    assert.equal(String(input), "https://ethereal.news/calendar.ics");
    return new Response(calendar(icsEvent()));
  });
  const pull = await pullEthGlobal();
  assert.equal(pull.error, undefined);
  assert.equal(pull.source, "ETHGlobal（Ethereal 日历）");
  assert.equal(pull.drafts.length, 1);
  assert.equal(pull.drafts[0].title, "ETHGlobal Cannes");
  assert.equal(pull.drafts[0].source, pull.source);
  assert.equal(pull.drafts[0].end, "2027-04-16"); // iCalendar DTEND is exclusive.
  assert.equal(pull.drafts[0].country, "France");
  assert.equal(pull.drafts[0].city, "Cannes");
  assert.equal(pull.drafts[0].deadline, null);
  assert.equal(pull.drafts[0].deadlineKind, "unknown");
});

test("the calendar excludes conferences, cancelled events, invalid dates and nonofficial links", async context => {
  const valid = icsEvent();
  const events = [valid, valid, icsEvent("STATUS:CANCELLED"),
    icsEvent().replace("DESCRIPTION:Hackathon", "DESCRIPTION:Conference"),
    icsEvent().replace("ethglobal.com/events", "ethglobal.com.attacker.test/events"),
    icsEvent().replace("20270414", "20270231"),
  ].join("\r\n");
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => String(input).includes("ethglobal.com") ? new Response("blocked", { status: 403 }) : new Response(calendar(events)));
  const pull = await pullEthGlobal();
  assert.equal(pull.error, undefined);
  assert.equal(pull.drafts.length, 1);
});

test("ETHGlobal does not turn a malformed or unavailable backup calendar into a successful empty source", async context => {
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => String(input).includes("ethglobal.com") ? new Response("blocked", { status: 403 }) : new Response("<html>Unavailable</html>"));
  const pull = await pullEthGlobal();
  assert.equal(pull.error, "ETHGLOBAL_UNAVAILABLE");
  assert.deepEqual(pull.drafts, []);
});

function connpassContext(context: TestContext) {
  const before = process.cwd(), key = process.env.CONNPASS_API_KEY;
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hackathon-connpass-"));
  process.chdir(directory);
  process.env.CONNPASS_API_KEY = "unit-test-key";
  context.after(() => {
    process.chdir(before);
    if (key === undefined) delete process.env.CONNPASS_API_KEY; else process.env.CONNPASS_API_KEY = key;
    fs.rmSync(directory, { recursive: true, force: true });
  });
  return directory;
}

const apiEvent = {
  id: 123, title: "AI ハッカソン", url: "https://community.connpass.com/event/123/",
  started_at: "2027-04-14T09:00:00+09:00", ended_at: "2027-04-16T18:00:00+09:00",
  open_status: "preopen", catch: "Build together", description: "<p>Open source AI projects</p>",
  group: { title: "Developer Community" }, place: "オンライン", address: null,
  image_url: "https://example.com/expiring-image.jpg",
};
const apiResponse = (events = [apiEvent]) => ({ results_returned: events.length, results_available: events.length, results_start: 1, events });

test("connpass without a key explains the missing setup without making an HTTP request", async context => {
  connpassContext(context); delete process.env.CONNPASS_API_KEY;
  let requests = 0;
  context.mock.method(globalThis, "fetch", async () => { requests++; return new Response("", { status: 403 }); });
  const pull = await pullConnpass();
  assert.equal(pull.error, "CONNPASS_API_KEY_MISSING");
  assert.equal(requests, 0);
});

test("public connpass refresh never turns visitor actions into API calls", async context => {
  connpassContext(context); let requests = 0;
  context.mock.method(globalThis, "fetch", async () => { requests++; return new Response(JSON.stringify(apiResponse())); });
  const pull = await cachedConnpass();
  assert.equal(requests, 0);
  assert.equal(pull.error, "CONNPASS_SYNC_PENDING");
});

test("connpass reads official v2 fields with server header auth and never hotlinks expiring artwork", async context => {
  connpassContext(context);
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin + url.pathname, "https://connpass.com/api/v2/events/");
    assert.equal(new Headers(init?.headers).get("X-API-Key"), "unit-test-key");
    assert.equal(url.search.includes("unit-test-key"), false);
    assert.match(url.searchParams.get("keyword_or") || "", /ハッカソン/);
    assert.equal(url.searchParams.get("count"), "100");
    assert.equal(init?.redirect, "error");
    assert.ok(init?.signal);
    return new Response(JSON.stringify(apiResponse()));
  });
  const pull = await pullConnpass();
  assert.equal(pull.error, undefined);
  assert.equal(pull.drafts.length, 1);
  assert.equal(pull.drafts[0].url, apiEvent.url);
  assert.equal(pull.drafts[0].organizer, apiEvent.group.title);
  assert.equal(pull.drafts[0].start, "2027-04-14");
  assert.equal(pull.drafts[0].format, "online");
  assert.equal(pull.drafts[0].deadline, null);
  assert.equal(pull.drafts[0].deadlineKind, "unknown");
  assert.equal(pull.drafts[0].coverUrl, undefined);
  assert.match(pull.drafts[0].summary, /Open source/);
});

test("connpass reuses a successful source cache instead of spending quota on repeated public updates", async context => {
  const directory = connpassContext(context); let requests = 0;
  context.mock.method(globalThis, "fetch", async () => { requests++; return new Response(JSON.stringify(apiResponse())); });
  const first = await pullConnpass(), second = await pullConnpass();
  assert.equal(first.error, undefined); assert.deepEqual(second.drafts, first.drafts);
  assert.equal(requests, 1);
  assert.equal(fs.readFileSync(path.join(directory, "data/connpass-api-state.json"), "utf8").includes("unit-test-key"), false);
});

test("connpass auth failure is actionable, consumes a bounded attempt and does not retry immediately", async context => {
  connpassContext(context); let requests = 0;
  context.mock.method(globalThis, "fetch", async () => { requests++; return new Response("private failure", { status: 401 }); });
  assert.equal((await pullConnpass()).error, "CONNPASS_API_KEY_INVALID");
  assert.equal((await pullConnpass()).error, "CONNPASS_RATE_LIMITED");
  assert.equal(requests, 1);
});

test("connpass invalid JSON and malformed schemas cannot be reported as a successful empty update", async context => {
  connpassContext(context);
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify({ events: "not an array" })));
  assert.equal((await pullConnpass()).error, "CONNPASS_RESPONSE_INVALID");
});

test("connpass skips cancelled events and non-event links", async context => {
  connpassContext(context);
  context.mock.method(globalThis, "fetch", async () => new Response(JSON.stringify(apiResponse([
    apiEvent, { ...apiEvent, id: 124, open_status: "cancelled" },
    { ...apiEvent, id: 125, url: "https://attacker.test/" },
    { ...apiEvent, id: 126, title: "ハッカソン説明会" },
  ]))));
  const pull = await pullConnpass();
  assert.equal(pull.error, undefined);
  assert.equal(pull.drafts.length, 1);
});

test("connpass reserves every attempt and stops at 100 requests in a rolling day", async context => {
  const directory = connpassContext(context), now = Date.now();
  fs.mkdirSync(path.join(directory, "data"));
  fs.writeFileSync(path.join(directory, "data/connpass-api-state.json"), JSON.stringify({ attempts: Array.from({ length: 100 }, (_, i) => now - 300_000 - i * 60_000) }));
  let requests = 0;
  context.mock.method(globalThis, "fetch", async () => { requests++; return new Response(JSON.stringify(apiResponse())); });
  assert.equal((await pullConnpass()).error, "CONNPASS_RATE_LIMITED");
  assert.equal(requests, 0);
});

test("connpass paginates with at least 12 seconds between requests and uses v2 offsets", async context => {
  const directory = connpassContext(context); let now = Date.now(), calls = 0;
  context.mock.method(Date, "now", () => now);
  context.mock.method(timers, "setTimeout", async (milliseconds: number) => { assert.ok(milliseconds >= 12_000); now += milliseconds; });
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const request = new URL(String(input)); calls++;
    assert.equal(request.searchParams.get("start"), calls === 1 ? "1" : "101");
    const state = JSON.parse(fs.readFileSync(path.join(directory, "data/connpass-api-state.json"), "utf8"));
    assert.equal(state.attempts.length, calls);
    const events = calls === 1 ? Array.from({ length: 100 }, (_, index) => ({ ...apiEvent, id: index + 1, url: `https://community.connpass.com/event/${index + 1}/` })) : [{ ...apiEvent, id: 101, url: "https://community.connpass.com/event/101/" }];
    return new Response(JSON.stringify({ ...apiResponse(events), results_available: 101, results_start: calls === 1 ? 1 : 101 }));
  });
  const pull = await pullConnpass();
  assert.equal(pull.error, undefined); assert.equal(calls, 2); assert.equal(pull.drafts.length, 101);
});

test("connpass respects server retry-after and never leaks response text into errors", async context => {
  connpassContext(context); let now = Date.now(), calls = 0;
  context.mock.method(Date, "now", () => now);
  context.mock.method(globalThis, "fetch", async () => { calls++; return new Response("sensitive response", { status: 429, headers: { "retry-after": "300" } }); });
  assert.equal((await pullConnpass()).error, "CONNPASS_RATE_LIMITED");
  now += 90_000;
  assert.equal((await pullConnpass()).error, "CONNPASS_RATE_LIMITED");
  assert.equal(calls, 1);
});

test("an API 403 is not mistaken for proof that the key is invalid", async context => {
  connpassContext(context);
  context.mock.method(globalThis, "fetch", async () => new Response("blocked", { status: 403 }));
  assert.equal((await pullConnpass()).error, "CONNPASS_ACCESS_DENIED");
});

test("connpass date queries include the current Japanese month across UTC year boundaries", async context => {
  connpassContext(context);
  context.mock.method(Date, "now", () => Date.parse("2026-12-31T16:00:00Z"));
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    const months = new URL(String(input)).searchParams.get("ym")?.split(",");
    assert.equal(months?.[0], "202701"); assert.equal(months?.at(-1), "202801");
    return new Response(JSON.stringify(apiResponse([])));
  });
  assert.equal((await pullConnpass()).error, undefined);
});

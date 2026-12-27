import test from "node:test";
import assert from "node:assert/strict";
import { canIndex, detailGraph, detailMeta, directoryEvents, itemList, serializeGraph, siteUrl } from "./search";
import { changedUrls, previousForSite, searchState } from "./indexnow";
import type { EventItem } from "./types";

const today = "2026-12-19";
const event: EventItem = {
  id: "a12b0f15", title: "创作黑客松", titleZh: "", kind: "黑客松", region: "china", format: "offline",
  ages: ["成年人"], sectors: ["AI"], city: "上海", country: "中国", organizer: "社区",
  start: "2026-12-24", end: "2026-12-25", deadline: today, deadlineKind: "registration",
  prize: "", summary: "周末与其他开发者合作搭建原型。", url: "https://example.org/event",
  registrationUrl: "https://example.org/apply", sources: ["HackerTrip"],
};

test("directories exclude expired, hidden and empty records without treating submissions as registration", () => {
  const online: EventItem = { ...event, id: "a12b0f16", region: "international", format: "online", deadlineKind: "submission" };
  const rows = [online, event, { ...event, country: "印度" }, { ...event, end: "2026-12-01" }];
  assert.deepEqual(directoryEvents(rows, today, "registration"), [event]);
  assert.deepEqual(directoryEvents(rows, today, "online"), [online]);
  assert.deepEqual(directoryEvents(rows, today, "china"), [event]);
  assert.equal(directoryEvents(rows, today, "ai").length, 2);
  assert.equal(directoryEvents(rows, "2026-12-20").length, 0);
  assert.equal(canIndex({ ...event, deadline: null, start: null, end: null, summary: "" }, today), false);
  assert.equal(itemList([event]).itemListElement[0].url, siteUrl + "/event/a12b0f15");
});

test("canonical and sharing data reflect the event, and only real dated locations receive Event markup", () => {
  const meta = detailMeta(event, today);
  assert.equal(meta.alternates?.canonical, siteUrl + "/event/a12b0f15");
  assert.equal(meta.openGraph?.url, meta.alternates?.canonical);
  assert.match(String(meta.title), /报名截止.*2026-12-19/);
  const past = detailMeta(event, "2026-12-20");
  assert.deepEqual(past.robots, { index: false, follow: true });
  const graph = detailGraph(event, today);
  assert.equal(graph.find(v => v["@type"] === "Event" && "startDate" in v)?.["@type"], "Event");
  for (const change of [{ start: null }, { city: "" }, { format: "online" as const },
    { deadlineKind: "submission" as const, sources: ["Devpost"] }]) {
    assert.deepEqual(detailGraph({ ...event, ...change }, today).map(v => v["@type"]), ["WebPage", "BreadcrumbList"]);
  }
});

test("untrusted source text cannot close a JSON-LD script", () => {
  const input = '</script><img src=x onerror="void 0">';
  const script = serializeGraph([{ name: input }]);
  assert.equal(script.includes("<"), false);
  assert.equal(JSON.parse(script)["@graph"][0].name, input);
});

test("IndexNow proposes only local changed or removed listings and their affected directories", () => {
  const state = searchState([event], today);
  assert.equal(changedUrls({}, state).length, new URL(siteUrl).pathname === "/" ? 12 : 11);
  assert.deepEqual(changedUrls(state, state), []);
  assert.deepEqual(changedUrls({"/admin/traffic": "9", "/stats": "1", "//example.org": "2", "/events/../x": "3"}, {}), []);
  assert.deepEqual(changedUrls(state, searchState([event], "2026-12-20")).sort(), changedUrls({}, state).sort());
  assert.ok(changedUrls(state, searchState([{ ...event, title: "更名" }], today)).includes(siteUrl + "/event/a12b0f15"));
});

test("a domain migration announces current URLs once and never submits obsolete paths from the old site", () => {
  const paths = searchState([event], today);
  const first = changedUrls({}, paths);
  const saved = { site: "https://previous.example/old", paths: { ...paths, "/event/baad1234": "gone" } };
  assert.deepEqual(changedUrls(previousForSite(saved), paths), first);
  assert.deepEqual(changedUrls(previousForSite(paths), paths), first);
  assert.deepEqual(changedUrls(previousForSite({ site: siteUrl, paths }), paths), []);
  assert.ok(first.every(url => new URL(url).origin === new URL(siteUrl).origin));
  assert.equal(first.includes(siteUrl + "/"), new URL(siteUrl).pathname === "/");
  assert.deepEqual(searchState([], today), {});
});

test("bilingual variants link back to each other and share only authoritative deadline types", () => {
  const e = { ...event, id: "f7260865", title: "Build on SGLang 线上黑客松", format: "online" as const, deadlineKind: "submission" as const };
  const zh = detailMeta(e, today), en = detailMeta(e, today, true);
  assert.equal(en.alternates?.canonical, siteUrl + "/en/event/f7260865");
  assert.deepEqual(zh.alternates?.languages, en.alternates?.languages);
  assert.equal(en.alternates?.languages?.["zh-CN"], zh.alternates?.canonical);
  assert.equal(en.alternates?.languages?.en, en.alternates?.canonical);
  assert.match(String(en.title), /Build on SGLang Online Hackathon.*Submission deadline/);
  assert.doesNotMatch(String(en.title), /Registration/);
  assert.equal(itemList([e], true).itemListElement[0].url, en.alternates?.canonical);
  assert.equal(detailGraph(e, today, true).some(row => row["@type"] === "Event"), false);
  assert.deepEqual(changedUrls({"/en/admin":"1","/en/events/foo":"2","/en/../stats":"3"}, {}), []);
});

test("topic membership and IndexNow updates match in both languages", () => {
  const e = { ...event, sectors: ["学生", "硬件", "Web3"] };
  const state = searchState([e], today);
  for (const slug of ["students","hardware","web3"]) {
    assert.equal(directoryEvents([e], today, slug).length, 1);
    for (const prefix of ["", "/en"]) assert.ok(changedUrls({}, state).includes(siteUrl + prefix + "/events/" + slug));
  }
  assert.deepEqual(changedUrls(state, searchState([e], today)), []);
});

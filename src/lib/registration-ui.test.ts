import { MemberAccess } from "../components/MemberAccess";
import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { DiscoveryFilters } from "../components/discovery/DiscoveryFilters";
import { DiscoveryDetails } from "../components/discovery/DiscoveryDetails";
import { FilterSidebar } from "../components/calendar/FilterSidebar";
import { parseDiscoveryQuery } from "./discovery";
import { filterCalendarEvents } from "./calendar";
import type { EventItem } from "./types";

const noop = () => {};
const labels = ["未截止及待核实（默认）", "报名截止未到（日期已知）", "全部，含已截止及已结束"];
test("discovery offers three explicit registration states and gives old strict URLs priority", () => {
  const filters = parseDiscoveryQuery(new URLSearchParams("open=1&expired=1")).filters;
  const html = renderToStaticMarkup(createElement(DiscoveryFilters, { filters, countries: [], time: "all", scope: filters.region, onScope: noop, onChange: noop, onTime: noop, onReset: noop }));
  labels.forEach(label => assert.ok(html.includes(label), `missing ${label}`));
  assert.match(html, /<option value="known" selected="">报名截止未到/);
  assert.match(html, />1 项</);
  assert.equal(html.includes("仅报名未截止"), false);
});

test("calendar uses the same three registration states", () => {
  const filters = parseDiscoveryQuery(new URLSearchParams()).filters;
  const html = renderToStaticMarkup(createElement(FilterSidebar, {
    filters, countries: [], expanded: true, onQuery: noop, onRegion: noop, onFormat: noop, onAge: noop,
    onSector: noop, onCountry: noop, onDeadlineKind: noop, onRegistration: noop,
    onClosed: noop, onOpenOnly: noop, onReset: noop, onClose: noop,
  } as Parameters<typeof FilterSidebar>[0]));
  labels.forEach(label => assert.ok(html.includes(label), `missing ${label}`));
});

const base: EventItem = {
  id: "registration-boundary", title: "Boundary Hackathon", titleZh: "", kind: "黑客松", region: "international",
  format: "online", ages: ["未标明"], sectors: [], city: "线上", country: "", organizer: "Community",
  start: "2026-12-01", end: "2026-12-09", deadline: "2026-12-20", deadlineKind: "registration",
  summary: "", prize: "", url: "https://example.com/event", registrationUrl: "https://example.com/register", sources: [],
};
test("an ended event never advertises registration even when its source deadline is in the future", () => {
  const view = createElement(DiscoveryDetails, { event: base, today: "2026-12-11", variant: "page" });
  const html = renderToStaticMarkup(createElement(MemberAccess, { children: view }));
  assert.ok(html.includes("赛事已结束"));
  assert.ok(html.includes("查看赛事原文"));
  assert.match(html, /href="https:\/\/example.com\/event"[^>]*>查看赛事原文/);
  assert.equal(html.includes("前往官方报名"), false);
  assert.ok(html.includes("12月20日")); // Preserve the recorded deadline for review.
});

test("legacy strict URLs still exclude unknown, submission-only and ended events", () => {
  const events = [
    { ...base, id: "known", end: "2026-12-25" },
    { ...base, id: "unknown", end: "2026-12-25", deadline: null, deadlineKind: "unknown" as const },
    { ...base, id: "submission", end: "2026-12-25", deadlineKind: "submission" as const },
    { ...base, id: "ended" },
  ];
  const run = (query: string) => filterCalendarEvents(events, parseDiscoveryQuery(new URLSearchParams(query)).filters, "2026-12-11").map(event => event.id);
  assert.deepEqual(run(""), ["known", "unknown", "submission"]);
  assert.deepEqual(run("open=1&expired=1"), ["known"]);
  assert.deepEqual(run("expired=1"), ["known", "unknown", "submission", "ended"]);
});

import { LocaleProvider } from "../components/Locale";
import { englishTitle } from "./english";

test("English content is readable before hydration and dates do not imply registration", () => {
  const e = { ...base, id:"a24e57c1", title: "QwenPaw 开发大赛", titleZh:"QwenPaw 开发大赛", deadlineKind:"submission" as const, end: null };
  const view = createElement(DiscoveryDetails, { event:e, today:"2026-12-11", variant:"page" });
  const html = renderToStaticMarkup(createElement(LocaleProvider, {en:true, children:createElement(MemberAccess, { children:view })}));
  assert.ok(html.includes(englishTitle(e)));
  assert.ok(html.includes("Submission deadline"));
  assert.ok(html.includes("Check the rules"));
  assert.ok(!html.includes("Register on the official site"));
  const filters = parseDiscoveryQuery(new URLSearchParams("q=Developer+Challenge")).filters;
  assert.deepEqual(filterCalendarEvents([e], filters, "2026-12-11"), [e]);
});

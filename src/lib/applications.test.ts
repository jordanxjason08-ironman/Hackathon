import { test } from "node:test";
import assert from "node:assert/strict";
import {
  calendarReminder,
  compareFollowUps,
  isApplication,
  listingSnapshot,
  nextCheck,
  type Application,
} from "./applications";
import { isVisitPath } from "./visit-paths";
import type { EventItem } from "./types";

const event: EventItem = {
  id: "f7260865",
  title: "SGLang",
  titleZh: "线上黑客松",
  summary: "",
  url: "https://example.org/event",
  registrationUrl: "https://example.org/register",
  deadline: "2027-01-04",
  deadlineKind: "registration",
  start: "2027-01-11",
  end: "2027-01-17",
  kind: "黑客松",
  region: "china",
  format: "online",
  prize: "",
  ages: [],
  sectors: [],
  city: "",
  country: "",
  organizer: "",
  sources: [],
};
const item: Application = {
  id: event.id,
  listing: listingSnapshot(event),
  marked: "2026-12-30",
  revision: "first",
  phase: "pending",
  expected: null,
  checkOn: null,
};

test("unknown decisions never inherit submission dates, screening periods, prizes or event dates", () => {
  for (const summary of [
    "初筛结束：2027年1月10日。",
    "颁奖：2027年1月30日。",
    "报名结果公布：2027年2月30日。",
    "申请结果不确定。",
    "录取结果公布：2027年1月1日-4日",
    "报名结果公布：2027年1月1日；报名结果公布：2027年1月2日。",
    "报名结果公布：2027年1月2日（预计）",
  ]) {
    assert.equal(listingSnapshot({ ...event, deadlineKind: "submission", summary }).result, null);
  }
  assert.equal(nextCheck(item), "2027-01-02");
  assert.equal(nextCheck(item, listingSnapshot({ ...event, summary: "初筛结束：2027年1月10日。" })), "2027-01-11");
  assert.equal(listingSnapshot({ ...event, summary: "报名结果公布：2027年1月8日。" }).result, "2027-01-08");
  assert.equal(listingSnapshot({ ...event, summary: "Application results: 2027-01-09" }).result, "2027-01-09");
});

test("a clearly labelled review window produces a check-in after screening", () => {
  const screen = (summary: string) => listingSnapshot({ ...event, summary });
  const wake = screen("线上初筛：2027年1月1日-3日；颁奖：2027年1月24日。");
  assert.equal(wake.result, null);
  assert.equal(wake.screeningEnd, "2027-01-03");
  assert.equal(nextCheck(item, wake), "2027-01-04");
  for (const summary of [
    "初筛：2027年2月1日-30日",
    "初筛：2027年1月3日-1日",
    "初筛：2027年1月3日-2月1日",
    "初筛：2027年1月1日-4日；初筛结束：2027年1月2日。",
  ]) {
    assert.equal(screen(summary).screeningEnd, null);
  }
});

test("organizer dates stay bound to their edition and are separate from personal estimates", () => {
  const yai = { ...event, id: "c5e49c4b", url: "https://yai.sg/", start: "2027-01-03" };
  const listing = listingSnapshot(yai);
  assert.equal(listing.result, "2027-01-13");
  assert.equal(listingSnapshot({ ...yai, start: "2028-01-03" }).result, null);
  assert.equal(nextCheck(item, listing), "2027-01-13");
  assert.equal(nextCheck({ ...item, expected: "2027-01-14" }, listing), "2027-01-14");
  assert.equal(
    nextCheck({ ...item, phase: "waitlisted", expected: "2027-01-14", checkOn: "2027-01-18" }, listing),
    "2027-01-18",
  );
  for (const phase of ["accepted", "declined", "withdrawn"] as const)
    assert.equal(nextCheck({ ...item, phase }, listing), null);
  assert.equal(listing.result, "2027-01-13");
  const ordered = [{ ...item, phase: "accepted" as const }, { ...item, checkOn: "2027-01-05" }, item].sort(
    compareFollowUps,
  );
  assert.deepEqual(
    ordered.map((x) => nextCheck(x)),
    ["2027-01-02", "2027-01-05", null],
  );
});

test("local records validate IDs, links, dates and status before display or write", () => {
  assert.equal(isApplication(item), true);
  for (const bad of [
    { phase: "__proto__" },
    { expected: "2027-13-01" },
    { checkOn: 3 },
    { listing: null },
    { listing: { ...item.listing, source: "javascript:alert(1)" } },
    { id: "deadbeef" },
  ]) {
    assert.equal(isApplication({ ...item, ...bad }), false);
  }
  assert.equal(isVisitPath("/me"), false);
  assert.equal(isVisitPath("/en/me"), false);
});

test("calendar reminders keep one event, escape input and roll over leap days", () => {
  const testItem = {
    ...item,
    checkOn: "2028-02-29",
    listing: { ...item.listing, zh: "赛历".repeat(42) + "\nBEGIN:VEVENT,Test;" },
  };
  const ics = calendarReminder(testItem, false)!;
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20280229\r\nDTEND;VALUE=DATE:20280301"));
  assert.ok(ics.includes("BEGIN:VALARM"));
  assert.equal(ics.split("\r\n").filter((l) => l === "BEGIN:VEVENT").length, 1);
  assert.ok(ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75));
  assert.ok(ics.replaceAll("\r\n ", "").includes("BEGIN:VEVENT\\,Test\\;"));
  assert.equal(calendarReminder({ ...item, phase: "accepted" }, true), null);
});

import { eventTitle, isCalendarDay, safeEventUrl } from "./calendar";
import { getEventCover } from "./covers";
import { addDays, isoDate } from "./dates";
import { englishTitle } from "./english";
import type { EventItem } from "./types";

export const phases = {
  pending: ["等待结果", "Pending"],
  waitlisted: ["候补中", "Waitlisted"],
  accepted: ["已入选", "Accepted"],
  declined: ["未入选", "Not selected"],
  withdrawn: ["已退出", "Withdrawn"],
} as const;
export type Phase = keyof typeof phases;

export type ListingSnapshot = {
  id: string;
  zh: string;
  en: string;
  source: string | null;
  result: string | null;
  screeningEnd: string | null;
  finalists: boolean;
};
export type FollowUp = {
  phase: Phase;
  expected: string | null;
  checkOn: string | null;
};
export type Application = FollowUp & {
  id: string;
  revision: string;
  marked: string;
  listing: ListingSnapshot;
};

// An admission decision is distinct from judging, submitting a project and the event itself.
// Only parse explicit, full dates in a labelled schedule. Ambiguous ranges stay unknown.
function scheduleDate(text: string, label: string) {
  const pattern = new RegExp(
    "(?:^|[\\n；;。])\\s*(?:" +
      label +
      ")\\s*[:：]\\s*(\\d{4})(?:年(\\d{1,2})月(\\d{1,2})日|-(\\d\\d)-(\\d\\d))(?=\\s*(?:$|[\\n；;。]))",
    "gi",
  );
  const matches = Array.from(text.matchAll(pattern));
  if (matches.length !== 1) return null;
  const [, year, month, day, mm, dd] = matches[0];
  return isoDate(+year, +(month ?? mm), +(day ?? dd));
}

// A same-month review window gives us a useful check-in, never an admission date.
function screeningEnd(text: string) {
  const day = scheduleDate(text, "初筛结束|报名审核结束|Application review ends");
  const ranges = Array.from(
    text.matchAll(
      /(?:^|[\n；;。])\s*(?:线上|线下)?初筛\s*[:：]\s*(\d{4})年(\d{1,2})月(\d{1,2})日?\s*[-–—至]\s*(\d{1,2})日(?=\s*(?:$|[\n；;。]))/g,
    ),
  );
  if (!ranges.length) return day;
  if (day || ranges.length !== 1) return null;
  const [, y, m, start, end] = ranges[0];
  return +start <= +end && isoDate(+y, +m, +start) ? isoDate(+y, +m, +end) : null;
}

export function listingSnapshot(event: EventItem): ListingSnapshot {
  const source = safeEventUrl(event.url) ?? safeEventUrl(event.registrationUrl);
  // Season 26/27: https://yai.sg/ "Finalists", not the earlier project deadline.
  const finalists = event.id === "c5e49c4b" && source === "https://yai.sg/" && event.start === "2027-01-03";
  const result = finalists
    ? "2027-01-13"
    : scheduleDate(
        event.summary,
        "报名审核结果公布|报名结果公布|录取结果公布|录取通知日期|入选名单公布|Application results|Acceptance notifications",
      );
  return {
    id: event.id,
    zh: eventTitle(event),
    en: englishTitle(event),
    source,
    result,
    finalists,
    screeningEnd: screeningEnd(event.summary),
  };
}

// Only the public listing index crosses the server boundary. Never ask the server for a personal list.
export function catalogEntry(event: EventItem) {
  const cover = getEventCover(event)?.src;
  return { ...listingSnapshot(event), cover: cover?.startsWith("/") && !cover.startsWith("//") ? cover : null };
}

export type CatalogEntry = ReturnType<typeof catalogEntry>;

export function isPending(phase: Phase) {
  return phase === "pending" || phase === "waitlisted";
}

export function nextCheck(item: Application, listing: ListingSnapshot = item.listing) {
  if (!isPending(item.phase)) return null;
  if (item.checkOn) return item.checkOn;
  if (item.expected) return item.expected;
  if (listing.result) return listing.result;
  if (listing.screeningEnd) return addDays(listing.screeningEnd, 1);
  // A suggested time to check email, never presented as a predicted decision.
  return addDays(item.marked, 3);
}

export function compareFollowUps(a: Application, b: Application) {
  const ad = nextCheck(a),
    bd = nextCheck(b);
  if (ad !== bd) {
    if (!ad) return 1;
    if (!bd) return -1;
    return ad < bd ? -1 : 1;
  }
  return b.marked.localeCompare(a.marked) || a.id.localeCompare(b.id);
}

const validDay = (v: string | null) => v === null || isCalendarDay(v);
export function isApplication(value: unknown): value is Application {
  if (!value || typeof value !== "object") return false;
  const a = value as Application,
    l = a.listing;
  return (
    typeof a.id === "string" &&
    /^[a-f0-9]{8}$/.test(a.id) &&
    typeof a.revision === "string" &&
    a.revision.length > 0 &&
    isCalendarDay(a.marked) &&
    typeof a.phase === "string" &&
    Object.hasOwn(phases, a.phase) &&
    validDay(a.expected) &&
    validDay(a.checkOn) &&
    !!l &&
    l.id === a.id &&
    typeof l.zh === "string" &&
    typeof l.en === "string" &&
    typeof l.finalists === "boolean" &&
    validDay(l.result) &&
    validDay(l.screeningEnd) &&
    (l.source === null || (typeof l.source === "string" && safeEventUrl(l.source) === l.source))
  );
}

// Escape text and fold long content lines at UTF-8 boundaries (RFC 5545).
function calendarText(text: string) {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/[\r\n]+/g, " ")
    .replace(/[;,]/g, "\\$&");
}
function fold(line: string) {
  const encoder = new TextEncoder();
  let bytes = 0,
    out = "";
  for (const ch of line) {
    const size = encoder.encode(ch).length;
    if (bytes + size > 75) {
      out += "\r\n ";
      bytes = 1;
    }
    out += ch;
    bytes += size;
  }
  return out;
}
export function calendarReminder(item: Application, en: boolean, now = new Date()) {
  const day = nextCheck(item);
  if (!day || !isCalendarDay(day) || !isApplication(item)) return null;
  const title = en ? "Check application: " + item.listing.en : "查看报名结果：" + item.listing.zh;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Hackathon Calendar//Follow up//EN",
    "BEGIN:VEVENT",
    "UID:check-" + item.id + "@hackathon.51winwin.com",
    "DTSTAMP:" +
      now
        .toISOString()
        .replace(/[-:]/g, "")
        .replace(/\.\d+Z$/, "Z"),
    "DTSTART;VALUE=DATE:" + day.replaceAll("-", ""),
    "DTEND;VALUE=DATE:" + addDays(day, 1).replaceAll("-", ""),
    "SUMMARY:" + calendarText(title),
    ...(item.listing.source ? ["URL:" + item.listing.source] : []),
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT9H",
    "DESCRIPTION:" + calendarText(title),
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ]
    .map(fold)
    .join("\r\n");
}

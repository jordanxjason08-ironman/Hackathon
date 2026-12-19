import { isCalendarDay } from "./calendar";
import { addDays } from "./dates";
import type { EventDraft } from "./types";

export const ETHGLOBAL_CALENDAR_SOURCE = "ETHGlobal（Ethereal 日历）";

// This public subscription feed supplies event days, never registration deadlines.
export function readEthGlobalCalendar(text: string): EventDraft[] {
  if (!/^BEGIN:VCALENDAR\s*$/m.test(text)) throw new Error("Invalid calendar");
  const unfolded = text.replace(/\r?\n[ \t]/g, "");
  const drafts: EventDraft[] = [], seen = new Set<string>();
  for (const block of unfolded.split("BEGIN:VEVENT").slice(1)) {
    const lines = block.split("END:VEVENT")[0].split(/\r?\n/);
    const property = (key: string) => lines.find(line => line.startsWith(`${key}:`) || line.startsWith(`${key};`)) || "";
    const value = (key: string) => unescapeText(property(key).replace(/^[^:]*:/, ""));
    if (value("STATUS") === "CANCELLED" || !/\bhackathon\b/i.test(value("DESCRIPTION"))) continue;
    let url: URL;
    try { url = new URL(value("URL")); } catch { continue; }
    if (url.protocol !== "https:" || url.hostname !== "ethglobal.com" || url.username || url.password || !/^\/events\/[a-z\d-]+\/?$/i.test(url.pathname)) continue;
    url.hash = ""; url.search = "";
    if (seen.has(url.href)) continue;
    const title = value("SUMMARY").trim();
    const start = calendarDay(property("DTSTART"));
    const exclusiveEnd = calendarDay(property("DTEND"));
    if (!title || !start || (property("DTEND") && (!exclusiveEnd || exclusiveEnd <= start))) continue;
    const end = exclusiveEnd ? addDays(exclusiveEnd, -1) : start;
    const location = value("LOCATION").trim(), online = /^online$/i.test(location);
    const parts = location.split(/,\s*/);
    seen.add(url.href);
    drafts.push({
      title, start, end, deadline: null, deadlineKind: "unknown", format: online ? "online" : "offline",
      city: online ? "线上" : parts.slice(0, -1).join(", ") || location,
      country: online || parts.length < 2 ? "" : parts.at(-1) || "",
      organizer: "ETHGlobal", prize: "", summary: "", url: url.href, registrationUrl: url.href,
      hint: "Web3 hackathon", source: ETHGLOBAL_CALENDAR_SOURCE,
    });
  }
  if (!drafts.length) throw new Error("No supported ETHGlobal hackathons in calendar");
  return drafts;
}

function unescapeText(value: string): string {
  return value.replace(/\\([nN,;\\])/g, (_, char: string) => /n/i.test(char) ? "\n" : char);
}

function calendarDay(property: string): string | null {
  const match = /^(?:DTSTART|DTEND);VALUE=DATE:(\d{4})(\d{2})(\d{2})$/.exec(property);
  if (!match) return null;
  const day = `${match[1]}-${match[2]}-${match[3]}`;
  return isCalendarDay(day) ? day : null;
}

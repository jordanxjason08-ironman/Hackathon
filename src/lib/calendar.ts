import { english, englishSummary, englishTitle } from "./english";
import type { AgeGroup, DeadlineKind, EventFormat, EventItem } from "./types";
import { displayTitle } from "./present";

export type CalendarRegion = "all" | "china" | "international";
export type CalendarDeadlineKind = "all" | "registration" | "submission";

export function getCalendarView(params: Pick<URLSearchParams, "get" | "has">): "calendar" | "list" {
  const view = params.get("view");
  if (view === "calendar" || view === "list") return view;
  return ["time", "cp", "wp"].some((key) => params.has(key)) ? "list" : "calendar";
}

export function preserveLegacyCalendarView(params: URLSearchParams): void {
  const view = params.get("view");
  if (view === "calendar" || view === "list" || getCalendarView(params) !== "list") return;
  params.set("view", "list");
  if (!["month", "quarter", "half", "year"].includes(params.get("time") ?? "")) params.set("time", "year");
}

export interface CalendarFilters {
  query: string;
  region: CalendarRegion;
  formats: EventFormat[];
  ages: AgeGroup[];
  sectors: string[];
  country: string;
  deadlineKind: CalendarDeadlineKind;
  includeClosed: boolean;
  openOnly: boolean;
}

export const DEFAULT_AGES: AgeGroup[] = ["大学", "成年人", "未标明"];

export interface DeadlineMeta {
  date: string | null;
  kind: DeadlineKind;
  label: string;
  status: "open" | "closed" | "unknown";
  daysLeft: number | null;
  statusLabel: string;
}

const DAY_MS = 86400000;
const HIDDEN_COUNTRIES = new Set(["罗马尼亚", "印度"]);
export const isHiddenCountry = (country: string) => HIDDEN_COUNTRIES.has(country);
const DEADLINE_LABELS: Record<DeadlineKind, string> = {
  registration: "报名截止",
  submission: "作品提交截止",
  unknown: "截止日期",
};

function utcDay(value: string): number {
  const [year, month, day] = value.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}

export function getDeadlineMeta(event: Pick<EventItem, "deadline" | "deadlineKind">, today: string): DeadlineMeta {
  const kind = event.deadlineKind;
  const label = DEADLINE_LABELS[kind];
  const date = isCalendarDay(event.deadline) ? event.deadline : null;
  const daysLeft = date !== null && isCalendarDay(today) ? (utcDay(date) - utcDay(today)) / DAY_MS : null;
  if (daysLeft === null) {
    return { date, kind, label, status: "unknown", daysLeft, statusLabel: "截止待核实" };
  }
  if (daysLeft < 0) {
    const statusLabel = kind === "registration" ? "报名已截止" : kind === "submission" ? "提交已截止" : "已截止";
    return { date, kind, label, status: "closed", daysLeft, statusLabel };
  }
  const statusLabel = daysLeft === 0 ? "今天截止" : daysLeft <= 7 ? `${daysLeft} 天后截止` : "未截止";
  return { date, kind, label, status: "open", daysLeft, statusLabel };
}

export function filterCalendarEvents(events: EventItem[], filters: CalendarFilters, today: string): EventItem[] {
  const query = filters.query.trim().toLowerCase();
  const validToday = isCalendarDay(today);
  return events.filter((event) => {
    if (isHiddenCountry(event.country)) return false;
    if (filters.region !== "all" && event.region !== filters.region) return false;
    if (!filters.formats.includes(event.format)) return false;
    if (!event.ages.some((age) => filters.ages.includes(age))) return false;
    if (filters.sectors.length > 0 && !event.sectors.some((sector) => filters.sectors.includes(sector))) return false;
    if (filters.country && filters.country !== "全部" && event.country !== filters.country) return false;
    if (filters.deadlineKind !== "all" && event.deadlineKind !== filters.deadlineKind) return false;
    if (query) {
      const text = [event.title, event.titleZh, event.organizer, event.summary, ...event.sectors, englishTitle(event), englishSummary(event), english(event.organizer), english(event.city), english(event.country), ...event.sectors.map(english)].join(" ").toLowerCase();
      if (!text.includes(query)) return false;
    }
    const deadline = getDeadlineMeta(event, today);
    const ended = validToday && isCalendarDay(event.end) && event.end < today;
    if (filters.openOnly) return event.deadlineKind === "registration" && deadline.status === "open" && !ended;
    return filters.includeClosed || (deadline.status !== "closed" && !ended);
  });
}

export function isExpiredEvent(event: Pick<EventItem, "deadline" | "end">, today: string): boolean {
  return isCalendarDay(today) && ((isCalendarDay(event.deadline) && event.deadline < today) || (isCalendarDay(event.end) && event.end < today));
}

export function compareCalendarEvents(a: EventItem, b: EventItem): number {
  const aDate = isCalendarDay(a.deadline) ? a.deadline : null;
  const bDate = isCalendarDay(b.deadline) ? b.deadline : null;
  if (aDate !== bDate) {
    if (aDate === null) return 1;
    if (bDate === null) return -1;
    return aDate < bDate ? -1 : 1;
  }
  const regionOrder = Number(a.region !== "china") - Number(b.region !== "china");
  if (regionOrder !== 0) return regionOrder;
  const registrationOrder = Number(a.deadlineKind !== "registration") - Number(b.deadlineKind !== "registration");
  if (registrationOrder !== 0) return registrationOrder;
  return eventTitle(a).localeCompare(eventTitle(b), "zh");
}

export function getMonthDays(month: string): Array<{ date: string; inMonth: boolean }> {
  if (!isCalendarMonth(month)) return [];
  const [year, monthNumber] = month.split("-").map(Number);
  const first = new Date(Date.UTC(year, monthNumber - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const length = Math.ceil((offset + count) / 7) * 7;
  return Array.from({ length }, (_, index) => {
    const day = new Date(first.getTime() + (index - offset) * DAY_MS);
    const date = [day.getUTCFullYear(), day.getUTCMonth() + 1, day.getUTCDate()]
      .map((part, position) => String(part).padStart(position === 0 ? 4 : 2, "0"))
      .join("-");
    return { date, inMonth: index >= offset && index < offset + count };
  });
}

export function shiftMonth(month: string, delta: number): string {
  if (!isCalendarMonth(month) || !Number.isInteger(delta)) throw new RangeError("Invalid calendar month or month offset");
  const [year, monthNumber] = month.split("-").map(Number);
  const total = year * 12 + monthNumber - 1 + delta;
  if (total < 1000 * 12 || total >= 10000 * 12) throw new RangeError("Calendar month is outside 1000–9999");
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, "0")}`;
}

export function isCalendarDay(value: string | null): value is string {
  if (typeof value !== "string" || !/^[1-9]\d{3}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function isCalendarMonth(value: string | null): value is string {
  return typeof value === "string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(value);
}

export function eventTitle(event: Pick<EventItem, "title" | "titleZh">): string {
  return displayTitle(event.titleZh) || displayTitle(event.title);
}

export function safeEventUrl(value: string | null | undefined): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^https?:\/\//i.test(trimmed)) return null;
  try {
    const url = new URL(trimmed);
    return (url.protocol === "http:" || url.protocol === "https:") && url.hostname ? url.href : null;
  } catch {
    return null;
  }
}

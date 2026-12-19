import {
  DEFAULT_AGES,
  compareCalendarEvents,
  filterCalendarEvents,
  getDeadlineMeta,
  isCalendarDay,
  type CalendarFilters,
} from "./calendar";
import { AGE_GROUPS, FORMATS, SECTORS, type EventItem } from "./types";

export type HomeView = "discovery" | "calendar" | "list";
export type DiscoveryTimeRange = "all" | "month" | "quarter" | "half" | "year" | "unknown";
export type DiscoverySort = "china" | "deadline" | "start";
export type DiscoveryScope = CalendarFilters["region"] | "global-online";
type Search = Pick<URLSearchParams, "get" | "has">;

export const DISCOVERY_PAGE_SIZE = 24;

export function getHomeView(params: Search): HomeView {
  const view = params.get("view");
  if (view === "discovery" || view === "calendar" || view === "list") return view;
  return ["time", "cp", "wp"].some((key) => params.has(key)) ? "list" : "discovery";
}

// Only the shortcut owns the temporary format. Manually selecting international + online must remain independent.
export function isGlobalOnlineShortcut(params: Search): boolean {
  return params.has("priorFormat") && params.get("region") === "international" && params.get("format") === "online";
}

export function setDiscoveryScope(params: URLSearchParams, scope: DiscoveryScope) {
  const active = isGlobalOnlineShortcut(params);
  if (scope === "global-online") {
    if (!active) params.set("priorFormat", params.get("format") ?? "all");
    params.set("region", "international");
    params.set("format", "online");
    return;
  }
  if (active) {
    const prior = params.get("priorFormat");
    if (prior === "all") params.delete("format");
    else params.set("format", many(prior, FORMATS, FORMATS).join(","));
  }
  params.delete("priorFormat");
  if (scope === "all") params.delete("region");
  else params.set("region", scope);
}

export function getViewHref(search: Search, target: "discovery" | "calendar"): string {
  const shared = new URLSearchParams();
  for (const key of ["q", "region", "format", "ages", "country", "kind", "open", "expired", "sort"]) {
    const value = search.get(key);
    if (value !== null) shared.set(key, value);
  }
  const sectors = search.get("sectors") ?? search.get("tags");
  if (sectors !== null) shared.set("sectors", sectors);
  if (isGlobalOnlineShortcut(search)) shared.set("priorFormat", search.get("priorFormat")!);
  const time = search.get("time");
  if (time && ["month", "quarter", "half", "year"].includes(time)) shared.set("time", time);
  if (search.get("range") === "unknown" || time === "unknown") shared.set("range", "unknown");
  // Explicit discovery prevents a shared time range from activating the legacy list route.
  if (target === "calendar" || shared.has("time")) shared.set("view", target);
  return shared.size ? `/?${shared}` : "/";
}

function one<T extends string>(value: string | null, choices: readonly T[], fallback: T): T {
  return value !== null && choices.includes(value as T) ? value as T : fallback;
}

function many<T extends string>(value: string | null, choices: readonly T[], fallback: readonly T[]): T[] {
  return value === null ? [...fallback] : [...new Set(value.split(",").filter((item): item is T => choices.includes(item as T)))];
}

function discoveryLimit(value: string | null): number {
  if (value === null || !/^\d+$/.test(value)) return DISCOVERY_PAGE_SIZE;
  const number = Number(value);
  if (!Number.isInteger(number) || number <= 0) return DISCOVERY_PAGE_SIZE;
  return Math.min(480, Math.ceil(number / DISCOVERY_PAGE_SIZE) * DISCOVERY_PAGE_SIZE);
}

export function parseDiscoveryQuery(params: Search): {
  filters: CalendarFilters;
  time: DiscoveryTimeRange;
  sort: DiscoverySort;
  limit: number;
} {
  return {
    filters: {
      query: (params.get("q") ?? "").slice(0, 200),
      region: one(params.get("region"), ["all", "china", "international"], "all"),
      formats: many(params.get("format"), FORMATS, FORMATS),
      ages: many(params.get("ages"), AGE_GROUPS, DEFAULT_AGES),
      sectors: many(params.get("sectors") ?? params.get("tags"), SECTORS, []),
      country: params.get("country") || "全部",
      deadlineKind: one(params.get("kind"), ["all", "registration", "submission"], "all"),
      includeClosed: params.get("expired") === "1",
      openOnly: params.get("open") === "1",
    },
    time: params.get("range") === "unknown"
      ? "unknown"
      : one(params.get("time"), ["all", "month", "quarter", "half", "year", "unknown"], "all"),
    sort: one(params.get("sort"), ["china", "deadline", "start"], "china"),
    limit: discoveryLimit(params.get("n")),
  };
}

export function selectDiscoveryEvents(
  events: EventItem[],
  filters: CalendarFilters,
  time: DiscoveryTimeRange,
  sort: DiscoverySort,
  today: string,
): EventItem[] {
  const matched = filterCalendarEvents(events, filters, today).filter((event) => {
    if (time === "all") return true;
    const deadline = getDeadlineMeta(event, today);
    if (time === "unknown") return deadline.date === null;
    if (deadline.date === null || !isCalendarDay(today)) return false;
    if (time === "month") return deadline.date.slice(0, 7) === today.slice(0, 7);
    const maxDays = time === "quarter" ? 90 : time === "half" ? 180 : 365;
    return deadline.daysLeft !== null && deadline.daysLeft >= 0 && deadline.daysLeft <= maxDays;
  });
  return matched.sort((a, b) => {
    if (sort === "china") {
      const regionOrder = Number(a.region !== "china") - Number(b.region !== "china");
      if (regionOrder !== 0) return regionOrder;
    }
    if (sort === "start") {
      const aStart = isCalendarDay(a.start) ? a.start : null;
      const bStart = isCalendarDay(b.start) ? b.start : null;
      if (aStart !== bStart) {
        if (aStart === null) return 1;
        if (bStart === null) return -1;
        return aStart < bStart ? -1 : 1;
      }
    }
    return compareCalendarEvents(a, b);
  });
}

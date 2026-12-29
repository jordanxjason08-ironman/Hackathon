"use client";
import { trackCalendarAction } from "@/components/VisitTracker";

import { useCopy } from "@/components/Locale";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { AgeGroup, EventFormat, EventItem } from "@/lib/types";
import { AGE_GROUPS, FORMATS, SECTORS } from "@/lib/types";
import {
  DEFAULT_AGES,
  compareCalendarEvents,
  filterCalendarEvents,
  getCalendarView,
  getDeadlineMeta,
  isCalendarDay,
  isCalendarMonth,
  preserveLegacyCalendarView,
  shiftMonth,
  type CalendarFilters,
} from "@/lib/calendar";
import { addDays, shanghaiStamp } from "@/lib/dates";
import { isGlobalOnlineShortcut, setDiscoveryScope } from "@/lib/discovery";
import { useListNavigation } from "./useListNavigation";
import { EventDetails } from "./EventDetails";
import { Icon } from "./Icon";
import { SourceReports } from "./SourceReports";
import { UpdateStatus } from "./UpdateStatus";
import { FilterSidebar } from "./calendar/FilterSidebar";
import { MonthCalendar } from "./calendar/MonthCalendar";
import { EventList, Pagination } from "./calendar/EventList";
import { refreshMessage, type useEventRefresh } from "./calendar/useEventRefresh";

const PAGE_SIZE = 10;
const TIME_RANGES = { month: "本月", quarter: "近三月", half: "近半年", year: "近一年" } as const;
type TimeRange = keyof typeof TIME_RANGES;
function one<T extends string>(value: string | null, choices: readonly T[], fallback: T): T {
  return value && choices.includes(value as T) ? (value as T) : fallback;
}
function many<T extends string>(value: string | null, choices: readonly T[], fallback: readonly T[]): T[] {
  return value === null ? [...fallback] : value.split(",").filter((item): item is T => choices.includes(item as T));
}
function pageNumber(value: string | null): number {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 ? n : 1;
}
function writeMany<T extends string>(params: URLSearchParams, key: string, values: T[], defaults: readonly T[]) {
  if (values.length === defaults.length && defaults.every((value) => values.includes(value))) params.delete(key);
  else params.set(key, values.join(","));
}

function EmptyResults({ title, description, onReset }: { title: string; description: string; onReset: () => void }) {
  const { t } = useCopy();
  return (
    <div className="empty-state">
      <Icon name="calendar" />
      <h2>{title}</h2>
      <p>{description}</p>
      <button className="button button-secondary" type="button" onClick={onReset}>
        {t("清除筛选", "Clear filters")}
      </button>
    </div>
  );
}

export function CalendarBoard({ today, feed }: { today: string; feed: ReturnType<typeof useEventRefresh> }) {
  const { en, t, dayOf } = useCopy();
  const searchParams = useSearchParams();
  const queryString = searchParams.toString();
  const { cache, busy, status, outcome, refresh, cancel } = feed;
  const [filtersExpanded, setFiltersExpanded] = useState(false);
  const [detailOpen, setDetailOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const dayListRef = useRef<HTMLElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null);

  const update = useCallback((mutate: (params: URLSearchParams) => void, resetSelection = true) => {
    const params = new URLSearchParams(window.location.search);
    preserveLegacyCalendarView(params);
    if (resetSelection) {
      ["cp", "wp", "up", "event", "day"].forEach((key) => params.delete(key));
    }
    mutate(params);
    if (!isGlobalOnlineShortcut(params)) params.delete("priorFormat");
    const query = params.toString();
    window.history.replaceState(null, "", `${window.location.pathname}${query ? `?${query}` : ""}`);
  }, []);

  const parsedFilters = useMemo<CalendarFilters>(() => {
    const params = new URLSearchParams(queryString);
    return {
      query: (params.get("q") || "").slice(0, 200),
      region: one(params.get("region"), ["all", "china", "international"] as const, "all"),
      formats: many(params.get("format"), FORMATS, FORMATS),
      ages: many(params.get("ages"), AGE_GROUPS, DEFAULT_AGES),
      sectors: many(params.get("sectors"), SECTORS, []),
      country: params.get("country") || "全部",
      deadlineKind: one(params.get("kind"), ["all", "registration", "submission"] as const, "all"),
      includeClosed: params.get("expired") === "1",
      openOnly: params.get("open") === "1",
    };
  }, [queryString]);
  const view = getCalendarView(searchParams);
  const unknownView = searchParams.get("range") === "unknown";
  const monthRaw = searchParams.get("month");
  const month = isCalendarMonth(monthRaw) ? monthRaw : today.slice(0, 7);
  const dayRaw = searchParams.get("day");
  const selectedDay = isCalendarDay(dayRaw) && dayRaw.startsWith(month) && !unknownView ? dayRaw : null;
  const timeRange = one(
    searchParams.get("time"),
    Object.keys(TIME_RANGES) as TimeRange[],
    view === "list" && searchParams.get("view") !== "list" ? "year" : "month",
  );
  const countryPool = useMemo(() => {
    const candidates = filterCalendarEvents(cache.events, { ...parsedFilters, country: "全部" }, today);
    const last = addDays(today, timeRange === "quarter" ? 90 : timeRange === "half" ? 180 : 365);
    return candidates.filter((event) => {
      if (unknownView) return !isCalendarDay(event.deadline);
      if (!isCalendarDay(event.deadline)) return false;
      if (selectedDay) return event.deadline === selectedDay;
      if (view === "list" && timeRange !== "month") return event.deadline >= today && event.deadline <= last;
      return event.deadline.startsWith(month);
    });
  }, [cache.events, parsedFilters, today, unknownView, selectedDay, view, timeRange, month]);
  const countries = useMemo(
    () =>
      [...new Set(countryPool.map((event) => event.country).filter((country) => country && country !== "线上"))].sort(
        (a, b) => a.localeCompare(b, "zh"),
      ),
    [countryPool],
  );
  const country =
    parsedFilters.country === "全部" || countries.includes(parsedFilters.country) ? parsedFilters.country : "全部";
  const filters = useMemo(() => ({ ...parsedFilters, country }), [parsedFilters, country]);
  const matched = useMemo(
    () => filterCalendarEvents(cache.events, filters, today).sort(compareCalendarEvents),
    [cache.events, filters, today],
  );
  const known = useMemo(() => matched.filter((event) => isCalendarDay(event.deadline)), [matched]);
  const unknown = useMemo(() => matched.filter((event) => !isCalendarDay(event.deadline)), [matched]);
  const monthEvents = useMemo(() => known.filter((event) => event.deadline!.startsWith(month)), [known, month]);
  const rangeEvents = useMemo(() => {
    if (timeRange === "month") return monthEvents;
    const last = addDays(today, timeRange === "quarter" ? 90 : timeRange === "half" ? 180 : 365);
    return known.filter((event) => event.deadline! >= today && event.deadline! <= last);
  }, [known, monthEvents, timeRange, today]);
  const scopeEvents = unknownView
    ? unknown
    : selectedDay
      ? monthEvents.filter((event) => event.deadline === selectedDay)
      : view === "list"
        ? rangeEvents
        : monthEvents;
  const china = scopeEvents.filter((event) => event.region === "china");
  const world = scopeEvents.filter((event) => event.region === "international");
  const chinaPage = Math.min(pageNumber(searchParams.get("cp")), Math.max(1, Math.ceil(china.length / PAGE_SIZE)));
  const worldPage = Math.min(pageNumber(searchParams.get("wp")), Math.max(1, Math.ceil(world.length / PAGE_SIZE)));
  const unknownPage = Math.min(pageNumber(searchParams.get("up")), Math.max(1, Math.ceil(unknown.length / PAGE_SIZE)));
  const recommended = china.length ? china : scopeEvents.slice(0, 4);
  const previewEvents = unknownView
    ? unknown.slice((unknownPage - 1) * PAGE_SIZE, unknownPage * PAGE_SIZE)
    : view === "list"
      ? [
          ...china.slice((chinaPage - 1) * PAGE_SIZE, chinaPage * PAGE_SIZE),
          ...world.slice((worldPage - 1) * PAGE_SIZE, worldPage * PAGE_SIZE),
        ]
      : selectedDay
        ? scopeEvents
        : recommended;
  const selectedEvent =
    scopeEvents.find((event) => event.id === searchParams.get("event")) ||
    previewEvents.find((event) => event.region === "china" && event.deadlineKind === "registration") ||
    previewEvents[0] ||
    null;
  const selectedId = selectedEvent?.id || null;
  const summaryTitle = unknownView
    ? t("截止待核实的赛事", "Unconfirmed deadlines")
    : selectedDay
      ? en
        ? `Due on ${dayOf(selectedDay)}`
        : `${dayOf(selectedDay)}的截止赛事`
      : china.length
        ? t("本月国内赛事", "China this month")
        : filters.region === "international"
          ? t("本月国际赛事（最近 4 场）", "Next international events this month")
          : t("本月赛事（最近 4 场）", "Next events this month");
  const emptyDescription = !filters.formats.length
    ? t("还没有选择参赛形式，请至少选一种形式，或恢复默认筛选。", "Choose a format or reset the filters.")
    : !filters.ages.length
      ? t("还没有选择年龄条件，请在国家与年龄筛选中选择，或恢复默认筛选。", "Choose an age group or reset the filters.")
      : filters.openOnly && unknownView
        ? t(
            "“报名截止未到”会排除未知日期。将报名状态改为“未截止及待核实”，即可查看待核实赛事。",
            "Choose “Upcoming or unconfirmed” under Registration to see events with unknown dates.",
          )
        : filters.query
          ? en
            ? `No matches for “${filters.query}”. Try a different query or fewer filters.`
            : `没有匹配“${filters.query}”的赛事。请修改搜索词，或放宽筛选条件。`
          : t("可以切换日期、月份，或放宽地区、形式及兴趣筛选。", "Try another day or month, or remove a filter.");

  useEffect(() => {
    if (parsedFilters.country !== country) update((params) => params.delete("country"), false);
  }, [country, parsedFilters.country, update]);
  useListNavigation(queryString);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (detailOpen && selectedEvent && !dialog.open) dialog.showModal();
    else if ((!detailOpen || !selectedEvent) && dialog.open) dialog.close();
  }, [detailOpen, selectedId]);

  function selectEvent(event: EventItem) {
    trackCalendarAction({ event: event.id });
    lastTrigger.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    update((params) => {
      params.set("event", event.id);
      if (view === "calendar" && isCalendarDay(event.deadline) && !unknownView) {
        params.set("month", event.deadline.slice(0, 7));
        params.set("day", event.deadline);
      }
    }, false);
    if (window.matchMedia("(max-width: 1190px)").matches) setDetailOpen(true);
  }
  function selectDay(day: string) {
    update((params) => {
      params.set("month", day.slice(0, 7));
      params.set("day", day);
      params.delete("range");
    });
    if (window.matchMedia("(max-width: 680px)").matches)
      window.requestAnimationFrame(() => dayListRef.current?.scrollIntoView({ block: "nearest", behavior: "instant" }));
  }
  function resetFilters() {
    update((params) => {
      [
        "q",
        "region",
        "format",
        "ages",
        "sectors",
        "tags",
        "country",
        "kind",
        "expired",
        "open",
        "time",
        "range",
        "sort",
      ].forEach((key) => params.delete(key));
    });
  }
  function changeMonth(next: string) {
    update((params) => {
      params.set("month", next);
      params.delete("range");
    });
  }
  function setPage(key: "cp" | "wp" | "up", page: number, entries: EventItem[], anchor: string) {
    update((params) => {
      params.set(key, String(page));
      const first = entries[(page - 1) * PAGE_SIZE];
      if (first) params.set("event", first.id);
    }, false);
    document.getElementById(anchor)?.scrollIntoView({ block: "start" });
  }
  function toggleMany<T extends string>(
    key: string,
    values: T[],
    value: T,
    allowed: readonly T[],
    defaults: readonly T[],
  ) {
    const next = values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
    update((params) =>
      writeMany(
        params,
        key,
        allowed.filter((item) => next.includes(item)),
        defaults,
      ),
    );
  }
  const listProps = { today, selectedId, onSelect: selectEvent, activeSectors: filters.sectors };

  return (
    <div className="workspace-layout">
      <FilterSidebar
        filters={filters}
        countries={countries}
        expanded={filtersExpanded}
        onReset={resetFilters}
        onClose={() => {
          setFiltersExpanded(false);
          window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(".mobile-filter-toggle")?.focus());
        }}
        onQuery={(value) =>
          update((params) => {
            if (value) params.set("q", value);
            else params.delete("q");
          })
        }
        onRegion={(value) => update((params) => setDiscoveryScope(params, value))}
        onFormat={(value) => toggleMany<EventFormat>("format", filters.formats, value, FORMATS, FORMATS)}
        onAge={(value) => toggleMany<AgeGroup>("ages", filters.ages, value, AGE_GROUPS, DEFAULT_AGES)}
        onSector={(value) => {
          if (!value) update((params) => params.delete("sectors"));
          else toggleMany("sectors", filters.sectors, value, SECTORS, []);
        }}
        onCountry={(value) =>
          update((params) => {
            if (value === "全部") params.delete("country");
            else params.set("country", value);
          })
        }
        onDeadlineKind={(value) =>
          update((params) => {
            if (value === "all") params.delete("kind");
            else params.set("kind", value);
          })
        }
        onRegistration={(patch) =>
          update((params) => {
            if (patch.includeClosed) params.set("expired", "1");
            else params.delete("expired");
            if (patch.openOnly) params.set("open", "1");
            else params.delete("open");
          })
        }
      />
      <main className="calendar-workspace" id="main-content">
        <header className="workspace-intro">
          <div>
            <h1>{t("把下一场，安排进日历。", "Hackathon deadlines")}</h1>
            <p>{t("先看报名截止，再找到适合你的比赛。", "Choose a day to see what’s due.")}</p>
          </div>
          <div className="workspace-actions">
            <button
              className="button button-secondary mobile-filter-toggle"
              type="button"
              aria-expanded={filtersExpanded}
              aria-controls="event-filters"
              onClick={() => {
                const next = !filtersExpanded;
                setFiltersExpanded(next);
                if (next)
                  window.requestAnimationFrame(() => {
                    const panel = document.getElementById("event-filters");
                    panel?.scrollIntoView({ block: "start" });
                    panel?.querySelector<HTMLInputElement>("input[type=search]")?.focus({ preventScroll: true });
                  });
              }}
            >
              <Icon name="filter" />
              {t("筛选", "Filters")}
            </button>
            <button
              className="button button-secondary refresh-button"
              type="button"
              onClick={() => void refresh()}
              disabled={busy}
              aria-label={busy ? t("正在更新赛事", "Refreshing events") : t("更新赛事", "Refresh events")}
            >
              <Icon name="refresh" className={busy ? "is-spinning" : ""} />
              <span>{busy ? t("正在更新", "Refreshing") : t("更新赛事", "Refresh events")}</span>
            </button>
          </div>
        </header>
        <UpdateStatus en={en} cache={cache} />
        {status ? (
          <div className={`refresh-status outcome-${outcome}`} role="status">
            <Icon name="info" />
            <p>{en ? refreshMessage(status, outcome) : status}</p>
            {busy ? (
              <button className="text-button" type="button" onClick={cancel}>
                {t("停止等待", "Stop waiting")}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="month-toolbar">
          <h2 className="month-title">
            {unknownView ? (
              t("截止待核实", "Unconfirmed")
            ) : en ? (
              new Intl.DateTimeFormat("en", { month: "long", year: "numeric", timeZone: "UTC" }).format(
                new Date(month + "-01T00:00:00Z"),
              )
            ) : (
              <>
                {month.slice(0, 4)}
                <span>年</span> {Number(month.slice(5))} 月
              </>
            )}
          </h2>
          <div className="month-actions">
            {unknownView ? (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => update((params) => params.delete("range"))}
              >
                {t("返回月历", "Back to month")}
              </button>
            ) : (
              <>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t("上个月", "Previous month")}
                  disabled={month === "1000-01"}
                  onClick={() => changeMonth(shiftMonth(month, -1))}
                >
                  <Icon name="left" />
                </button>
                <button
                  className="icon-button"
                  type="button"
                  aria-label={t("下个月", "Next month")}
                  disabled={month === "9999-12"}
                  onClick={() => changeMonth(shiftMonth(month, 1))}
                >
                  <Icon name="right" />
                </button>
                <button className="button button-secondary today-button" type="button" onClick={() => selectDay(today)}>
                  {t("今天", "Today")}
                </button>
              </>
            )}
          </div>
        </div>
        <div className="view-toolbar">
          <div className="view-switch" role="group" aria-label={t("查看方式", "View")}>
            <button
              type="button"
              aria-pressed={view === "calendar"}
              onClick={() => update((params) => params.set("view", "calendar"), false)}
            >
              <Icon name="calendar" />
              {t("月历", "Month")}
            </button>
            <button
              type="button"
              aria-pressed={view === "list"}
              onClick={() => update((params) => params.set("view", "list"), false)}
            >
              <Icon name="list" />
              {t("清单", "List")}
            </button>
          </div>
          <button
            className="unknown-toggle"
            type="button"
            aria-pressed={unknownView}
            onClick={() =>
              update((params) => {
                if (unknownView) params.delete("range");
                else params.set("range", "unknown");
              })
            }
          >
            {t("截止待核实", "Unconfirmed")}
            <span>{unknown.length}</span>
          </button>
        </div>
        {unknownView ? (
          <p className="scope-note">
            {t(
              "这些赛事尚未收录报名或提交截止日期，请到官方核实。它们没有被安排进推测的日期。",
              "These listings have no confirmed deadline. See each event’s official page for dates.",
            )}
          </p>
        ) : (
          <div className="calendar-legend">
            <span>
              <i className="legend-dot deadline-registration" />
              {t("报名截止", "Registration deadline")}
            </span>
            <span>
              <i className="legend-dot deadline-submission" />
              {t("作品提交截止", "Submission deadline")}
            </span>
            <span className="mobile-calendar-hint">{t("数字为当日场数", "Events per day")}</span>
          </div>
        )}
        {!unknownView && view === "calendar" ? (
          <>
            <MonthCalendar
              month={month}
              today={today}
              events={known}
              selectedDay={selectedDay}
              selectedId={selectedId}
              onDay={selectDay}
              onEvent={selectEvent}
            />
            <div className="calendar-footer">
              <span>
                {en ? `${monthEvents.length} deadlines this month` : `本月 ${monthEvents.length} 场已知截止赛事`}
              </span>
              <span>{t("选择日期，查看当天赛事", "Select a day to see its events")}</span>
            </div>
          </>
        ) : null}
        {!unknownView && view === "list" ? (
          <div className="list-range">
            <label>
              {t("时间范围", "Date range")}
              <select value={timeRange} onChange={(event) => update((params) => params.set("time", event.target.value))}>
                {Object.entries(TIME_RANGES).map(([value, label]) => (
                  <option key={value} value={value}>
                    {t(label)}
                  </option>
                ))}
              </select>
            </label>
            {selectedDay ? (
              <button className="text-button" type="button" onClick={() => update((params) => params.delete("day"))}>
                {en ? "Clear date " : "清除日期 "}
                {dayOf(selectedDay)}
              </button>
            ) : (
              <span>
                {rangeEvents.length}
                {en ? " events · China first on ties" : " 场 · 同日国内优先"}
              </span>
            )}
          </div>
        ) : null}
        <section
          className="day-results"
          id={unknownView ? "unknown-list" : "day-results"}
          ref={dayListRef}
          aria-label={t("赛事结果", "Results")}
        >
          {view === "calendar" || unknownView ? (
            <>
              <div className="section-heading">
                <h2>{summaryTitle}</h2>
                <span>
                  {unknownView ? unknown.length : previewEvents.length}
                  {en ? "" : " 场"}
                </span>
              </div>
              {previewEvents.length ? (
                <EventList {...listProps} events={previewEvents} />
              ) : (
                <EmptyResults
                  title={
                    unknownView
                      ? t("没有符合条件的待核实赛事", "No matching events with unconfirmed dates")
                      : selectedDay
                        ? t("这一天没有符合条件的赛事", "No matches on this day")
                        : t("本月没有符合条件的赛事", "No matches this month")
                  }
                  description={emptyDescription}
                  onReset={resetFilters}
                />
              )}
              {unknownView ? (
                <Pagination
                  current={unknownPage}
                  count={unknown.length}
                  label={t("待核实赛事", "Unconfirmed dates")}
                  onChange={(page) => setPage("up", page, unknown, "unknown-list")}
                />
              ) : selectedDay ? (
                <button className="text-button" type="button" onClick={() => update((params) => params.delete("day"))}>
                  {t("查看整月赛事", "See full month")}
                </button>
              ) : null}
            </>
          ) : scopeEvents.length ? (
            <>
              {china.length ? (
                <section className="list-section" id="china-list">
                  <div className="section-heading">
                    <h2>{t("国内赛事", "China")}</h2>
                    <span>
                      {china.length}
                      {en ? "" : " 场"}
                    </span>
                  </div>
                  <EventList {...listProps} events={china.slice((chinaPage - 1) * PAGE_SIZE, chinaPage * PAGE_SIZE)} />
                  <Pagination
                    current={chinaPage}
                    count={china.length}
                    label={t("国内赛事", "China")}
                    onChange={(page) => setPage("cp", page, china, "china-list")}
                  />
                </section>
              ) : null}
              {world.length ? (
                <section className="list-section" id="world-list">
                  <div className="section-heading">
                    <h2>{t("国际赛事", "International")}</h2>
                    <span>
                      {world.length}
                      {en ? "" : " 场"}
                    </span>
                  </div>
                  <EventList {...listProps} events={world.slice((worldPage - 1) * PAGE_SIZE, worldPage * PAGE_SIZE)} />
                  <Pagination
                    current={worldPage}
                    count={world.length}
                    label={t("国际赛事", "International")}
                    onChange={(page) => setPage("wp", page, world, "world-list")}
                  />
                </section>
              ) : null}
            </>
          ) : (
            <EmptyResults
              title={t("没有符合条件的赛事", "No matching events")}
              description={emptyDescription}
              onReset={resetFilters}
            />
          )}
        </section>
        <footer className="data-footer">
          <p>
            <Icon name="info" />
            {cache.updatedAt
              ? en
                ? `Updated ${shanghaiStamp(cache.updatedAt)} UTC+8`
                : `上次更新 ${shanghaiStamp(cache.updatedAt)}`
              : t("尚未收录赛事数据", "No event data yet")}
            {en ? " · Check the organizer’s announcement" : " · 内容请以主办方公布为准"}
          </p>
          <SourceReports report={cache.report} />
        </footer>
      </main>
      <aside className="desktop-details" aria-label={t("赛事速览", "Event preview")}>
        <p className="details-caption">{t("赛事速览", "Event preview")}</p>
        {selectedEvent ? (
          <EventDetails key={selectedEvent.id} event={selectedEvent} today={today} headingId="side-detail-title" />
        ) : (
          <div className="details-placeholder">
            <Icon name="calendar" />
            <h2>{t("先选一场赛事", "Select an event")}</h2>
            <p>
              {t("点击月历或清单里的赛事，查看简介与参赛安排。", "Select an event in the calendar or list for details.")}
            </p>
          </div>
        )}
      </aside>
      <dialog
        ref={dialogRef}
        className="event-dialog"
        aria-labelledby="dialog-detail-title"
        onClose={() => {
          setDetailOpen(false);
          lastTrigger.current?.focus();
        }}
        onCancel={() => setDetailOpen(false)}
      >
        <div className="dialog-bar">
          <strong>{t("赛事详情", "Event details")}</strong>
          <button
            className="icon-button"
            type="button"
            aria-label={t("关闭赛事详情", "Close details")}
            onClick={() => setDetailOpen(false)}
          >
            <Icon name="close" />
          </button>
        </div>
        {selectedEvent ? (
          <EventDetails key={selectedEvent.id} event={selectedEvent} today={today} headingId="dialog-detail-title" />
        ) : null}
      </dialog>
    </div>
  );
}

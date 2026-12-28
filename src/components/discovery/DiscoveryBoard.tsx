"use client";

import { useSupport } from "../registration/Support";
import { destination } from "@/lib/registration";
import { useCopy } from "@/components/Locale";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { DEFAULT_AGES, getDeadlineMeta, type CalendarFilters } from "@/lib/calendar";
import {
  DISCOVERY_PAGE_SIZE,
  getViewHref,
  isGlobalOnlineShortcut,
  parseDiscoveryQuery,
  selectDiscoveryEvents,
  setDiscoveryScope,
  type DiscoverySort,
  type DiscoveryTimeRange,
} from "@/lib/discovery";
import { FORMATS, type EventItem } from "@/lib/types";
import { shanghaiStamp } from "@/lib/dates";
import { formatText } from "@/lib/present";
import { refreshMessage, type useEventRefresh } from "../calendar/useEventRefresh";
import { useListNavigation } from "../useListNavigation";
import { EventDetails } from "../EventDetails";
import { Icon } from "../Icon";
import { SourceReports } from "../SourceReports";
import { UpdateStatus } from "../UpdateStatus";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { EventCover } from "./EventCover";

function writeMany(params: URLSearchParams, key: string, values: readonly string[], defaults: readonly string[]) {
  if (values.length === defaults.length && defaults.every((value) => values.includes(value))) params.delete(key);
  else params.set(key, values.join(","));
}

export function DiscoveryBoard({ today, feed }: { today: string; feed: ReturnType<typeof useEventRefresh> }) {
  const support = useSupport();
  const { en, t, titleOf, dayOf, path } = useCopy();
  const search = useSearchParams(),
    queryString = search.toString();
  const parsed = useMemo(() => parseDiscoveryQuery(new URLSearchParams(queryString)), [queryString]);
  const { cache, busy, status, outcome, refresh, cancel } = feed;
  const dialogRef = useRef<HTMLDialogElement>(null),
    gridRef = useRef<HTMLDivElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null),
    openedId = useRef<string | null>(null),
    revealIndex = useRef<number | null>(null);
  const update = useCallback((mutate: (params: URLSearchParams) => void, reset = true) => {
    const params = new URLSearchParams(window.location.search);
    params.set("view", "discovery");
    if (reset) ["n", "event", "cp", "wp", "up", "day", "month"].forEach((key) => params.delete(key));
    mutate(params);
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  }, []);
  const countryPool = useMemo(
    () => selectDiscoveryEvents(cache.events, { ...parsed.filters, country: "全部" }, parsed.time, parsed.sort, today),
    [cache.events, parsed, today],
  );
  const countries = useMemo(
    () =>
      [...new Set(countryPool.map((event) => event.country).filter((country) => country && country !== "线上"))].sort(
        (a, b) => a.localeCompare(b, "zh"),
      ),
    [countryPool],
  );
  const country =
    parsed.filters.country === "全部" || countries.includes(parsed.filters.country) ? parsed.filters.country : "全部";
  const filters = useMemo(() => ({ ...parsed.filters, country }), [parsed.filters, country]);
  const scope = isGlobalOnlineShortcut(search) ? "global-online" : filters.region;
  const found = useMemo(
    () => (country === "全部" ? countryPool : countryPool.filter((event) => event.country === country)),
    [countryPool, country],
  );
  const shown = found.slice(0, parsed.limit);
  const selectedEvent = found.find((event) => event.id === search.get("event")) || null;
  useListNavigation(queryString);
  useEffect(() => {
    if (country !== parsed.filters.country) update((params) => params.delete("country"), false);
  }, [country, parsed.filters.country, update]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedEvent && !dialog.open) {
      openedId.current = selectedEvent.id;
      dialog.showModal();
      dialog.scrollTop = 0;
    } else if (!selectedEvent && dialog.open) dialog.close();
  }, [selectedEvent?.id]);
  useEffect(() => {
    if (revealIndex.current === null) return;
    const target = gridRef.current?.children[revealIndex.current] as HTMLAnchorElement | undefined;
    revealIndex.current = null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [parsed.limit]);

  function changeFilters(patch: Partial<CalendarFilters>) {
    update((params) => {
      if (patch.query !== undefined) {
        if (patch.query) params.set("q", patch.query);
        else params.delete("q");
      }
      if (patch.formats) {
        params.delete("priorFormat");
        writeMany(params, "format", patch.formats, FORMATS);
      }
      if (patch.ages) writeMany(params, "ages", patch.ages, DEFAULT_AGES);
      if (patch.sectors) {
        writeMany(params, "sectors", patch.sectors, []);
        params.delete("tags");
      }
      if (patch.country !== undefined) {
        if (patch.country === "全部") params.delete("country");
        else params.set("country", patch.country);
      }
      if (patch.deadlineKind !== undefined) {
        if (patch.deadlineKind === "all") params.delete("kind");
        else params.set("kind", patch.deadlineKind);
      }
      if (patch.includeClosed !== undefined) {
        if (patch.includeClosed) params.set("expired", "1");
        else params.delete("expired");
      }
      if (patch.openOnly !== undefined) {
        if (patch.openOnly) params.set("open", "1");
        else params.delete("open");
      }
    });
  }
  function changeTime(time: DiscoveryTimeRange) {
    update((params) => {
      params.delete("range");
      if (time === "all") params.delete("time");
      else params.set("time", time);
    });
  }
  function resetFilters() {
    update((params) =>
      [
        "q",
        "region",
        "format",
        "priorFormat",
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
        "view",
      ].forEach((key) => params.delete(key)),
    );
  }
  function chooseEvent(event: EventItem, trigger: HTMLElement) {
    lastTrigger.current = trigger;
    update((params) => params.set("event", event.id), false);
  }
  function onDialogClosed() {
    update((params) => params.delete("event"), false);
    window.requestAnimationFrame(() => {
      const fallback = openedId.current
        ? gridRef.current?.querySelector<HTMLAnchorElement>(`[data-event-id="${CSS.escape(openedId.current)}"]`)
        : null;
      const target = lastTrigger.current?.isConnected ? lastTrigger.current : fallback;
      target?.focus({ preventScroll: true });
    });
  }
  const heading = filters.sectors.length
    ? `${filters.sectors.map((s) => t(s)).join(" / ")}${en ? "" : " 赛事"}`
    : filters.region === "china"
      ? t("国内赛事")
      : scope === "global-online"
        ? t("全球线上赛事", "Online worldwide")
        : filters.region === "international"
          ? t("国际赛事")
          : t("全部赛事");
  const emptyReason = !filters.formats.length
    ? t(
        "没有选择参赛形式。请在更多筛选中至少选择一种形式，或清除筛选。",
        "Choose a format under More filters or clear the filters.",
      )
    : !filters.ages.length
      ? t(
          "没有选择年龄条件。请在更多筛选中至少选择一个年龄组，或清除筛选。",
          "Choose an age group under More filters or clear the filters.",
        )
      : filters.openOnly && parsed.time === "unknown"
        ? t(
            "“报名截止未到”需要已知报名日期。将报名状态改为“未截止及待核实”，即可查看这些赛事。",
            "Choose “Upcoming or unconfirmed” under Registration to see events with unknown dates.",
          )
        : filters.query
          ? en
            ? `No matches for “${filters.query}”. Try a shorter query or fewer filters.`
            : `没有匹配“${filters.query}”的赛事。试试更短的搜索词，或减少标签条件。`
          : !cache.events.length
            ? t(
                "尚未收录赛事。可以点击更新赛事获取内容，或稍后再试。",
                "Select Refresh events to check for listings or try again later.",
              )
            : t(
                "当前标签和时间范围内没有赛事。可以换一个方向、放宽日期，或清除筛选。",
                "Try another topic or date range, or clear the filters.",
              );
  return (
    <main className="discovery-page discovery-wrap" id="main-content">
      <DiscoveryFilters
        filters={filters}
        countries={countries}
        time={parsed.time}
        scope={scope}
        onScope={(value) => update((params) => setDiscoveryScope(params, value))}
        onChange={changeFilters}
        onTime={changeTime}
        onReset={resetFilters}
        freshness={<UpdateStatus en={en} cache={cache} />}
      />
      {status ? (
        <div className={`refresh-status discovery-refresh outcome-${outcome}`} role="status">
          <Icon name="info" />
          <p>{en ? refreshMessage(status, outcome) : status}</p>
          {busy ? (
            <button className="text-button" type="button" onClick={cancel}>
              {t("停止等待", "Stop waiting")}
            </button>
          ) : null}
        </div>
      ) : null}
      <section className="results" aria-labelledby="discovery-result-title">
        <div className="result-toolbar">
          <div>
            <h2 id="discovery-result-title">{heading}</h2>
            <span className="result-count" role="status">
              {found.length}
              {en ? "" : " 场"}
            </span>
          </div>
          <div className="result-actions">
            <Link
              className="discovery-calendar-link"
              href={path(getViewHref(search, "calendar"))}
              aria-label={t("按截止日历查看", "Open deadline calendar")}
            >
              <Icon name="calendar" />
            </Link>
            <label className="sort-label">
              <span className="sr-only">{t("赛事排序", "Sort events")}</span>
              <select
                aria-label={t("赛事排序", "Sort events")}
                value={parsed.sort}
                onChange={(event) =>
                  update((params) => {
                    const value = event.target.value as DiscoverySort;
                    if (value === "china") params.delete("sort");
                    else params.set("sort", value);
                  })
                }
              >
                <option value="china">{t("国内优先", "China first")}</option>
                <option value="deadline">{t("截止最早", "Deadline")}</option>
                <option value="start">{t("举办最早", "Start date")}</option>
              </select>
            </label>
          </div>
        </div>
        <div className="poster-grid" ref={gridRef}>
          {shown.map((event, index) => {
            const meta = getDeadlineMeta(event, today);
            const location =
              event.format === "online"
                ? event.region === "china"
                  ? t("国内", "China")
                  : t("全球", "Worldwide")
                : event.city || (event.country !== "未注明" ? event.country : t("地点待核实", "Location unconfirmed"));
            return (
              <Link
                className="event-card"
                key={event.id}
                href={path("/event/" + encodeURIComponent(event.id))}
                prefetch={false}
                aria-haspopup="dialog"
                data-event-id={event.id}
                aria-label={en ? `Details for ${titleOf(event)}` : `查看 ${titleOf(event)} 的详情`}
                title={titleOf(event)}
                onClick={(click) => {
                  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
                  click.preventDefault();
                  chooseEvent(event, click.currentTarget);
                }}
              >
                <EventCover event={event} priority={index < 4} />
                <div className="card-content">
                  <h3>{titleOf(event)}</h3>
                  {support?.matches.some(m => m.id === event.id && m.url === destination(event, today)) && (
                    <span className="reg-tag">{t("智能报名", "Smart registration")}</span>
                  )}
                  {support?.local?.some(m=>m.id===event.id)&&destination(event,today)&&(
                    <span className="reg-tag">{t("本机智能填表","Local autofill")}</span>
                  )}
                  <div className="card-meta">
                    <span>{t(formatText(event.format))}</span>
                    <i className="meta-dot" />
                    <span>{t(location)}</span>
                    {event.sectors[0] ? (
                      <>
                        <i className="meta-dot country-dot" />
                        <span className="country">{t(event.sectors[0])}</span>
                      </>
                    ) : null}
                  </div>
                  <p className={`card-deadline ${meta.status === "closed" ? "closed" : meta.kind}`}>
                    {meta.date
                      ? `${t(meta.label)} ${dayOf(meta.date)}${meta.daysLeft === 0 ? (en ? " · Today" : " · 今天") : meta.daysLeft !== null && meta.daysLeft > 0 && meta.daysLeft <= 7 ? (en ? ` · ${meta.daysLeft}d left` : ` · ${meta.daysLeft} 天后`) : meta.status === "closed" ? (en ? " · Closed" : " · 已截止") : ""}`
                      : t("截止待核实", "Unconfirmed")}
                  </p>
                </div>
              </Link>
            );
          })}
        </div>
        {!found.length ? (
          <div className="discovery-empty">
            <Icon name="search" />
            <h3>{t("没有找到合适的赛事", "No matching events")}</h3>
            <p>{emptyReason}</p>
            <button className="button button-primary" type="button" onClick={resetFilters}>
              {t("清除筛选", "Clear filters")}
            </button>
          </div>
        ) : (
          <div className="load-more">
            {shown.length < found.length && parsed.limit < 480 ? (
              <button
                className="button button-secondary"
                type="button"
                onClick={() => {
                  revealIndex.current = shown.length;
                  const next = Math.min(parsed.limit + DISCOVERY_PAGE_SIZE, 480);
                  update((params) => params.set("n", String(next)), false);
                }}
              >
                {t("加载更多赛事", "Load more events")}
              </button>
            ) : null}
            <span className="shown-count" role="status">
              {en ? "Showing " : "已显示 "}
              {shown.length} / {found.length}
              {en ? " events" : " 场赛事"}
              {shown.length < found.length && parsed.limit >= 480
                ? en
                  ? ". Narrow the filters to see more."
                  : "，请缩小筛选范围继续查找。"
                : ""}
            </span>
          </div>
        )}
      </section>
      <footer className="data-footer discovery-data-footer">
        <div className="discovery-footer-row">
          <p>
            {cache.updatedAt
              ? en
                ? `Updated ${shanghaiStamp(cache.updatedAt)} UTC+8`
                : `数据更新于 ${shanghaiStamp(cache.updatedAt)}`
              : t("尚未更新赛事数据", "No updates yet")}
            {en ? " · Check the official source" : " · 以主办方公告为准"}
          </p>
          <button className="text-button" type="button" onClick={() => void refresh()} disabled={busy}>
            <Icon name="refresh" className={busy ? "is-spinning" : undefined} />
            {busy ? t("正在更新赛事", "Refreshing events") : t("更新赛事", "Refresh events")}
          </button>
        </div>
        <SourceReports report={cache.report} />
        <nav className="directory-links" aria-label={t("赛事目录", "Event directory")}>
          <Link prefetch={false} href={path("/events")}>
            {t("赛事目录", "Event directory")}
          </Link>
          <Link prefetch={false} href={path("/events/china")}>
            {t("国内黑客松", "Hackathons in China")}
          </Link>
          <Link prefetch={false} href={path("/events/online")}>
            {t("全球线上黑客松", "Online hackathons")}
          </Link>
          <Link prefetch={false} href={path("/events/ai")}>
            {t("AI 黑客松", "AI hackathons")}
          </Link>
          <Link prefetch={false} href={path("/events/registration")}>
            {t("报名截止日历", "Registration deadlines")}
          </Link>
        </nav>
      </footer>
      <dialog
        className="discovery-dialog"
        ref={dialogRef}
        aria-labelledby="discovery-detail-title"
        onClose={onDialogClosed}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialogRef.current?.close();
        }}
      >
        <div className="dialog-top">
          <span>{t("赛事详情", "Event details")}</span>
          <button
            className="close-button"
            type="button"
            aria-label={t("关闭赛事详情", "Close details")}
            onClick={() => dialogRef.current?.close()}
          >
            <Icon name="close" />
          </button>
        </div>
        {selectedEvent ? (
          <EventDetails
            key={selectedEvent.id}
            event={selectedEvent}
            today={today}
            variant="discovery"
            headingId="discovery-detail-title"
          />
        ) : null}
      </dialog>
    </main>
  );
}

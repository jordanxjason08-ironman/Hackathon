"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { DEFAULT_AGES, eventTitle, getDeadlineMeta, type CalendarFilters } from "@/lib/calendar";
import { DISCOVERY_PAGE_SIZE, getViewHref, isGlobalOnlineShortcut, parseDiscoveryQuery, selectDiscoveryEvents, setDiscoveryScope, type DiscoverySort, type DiscoveryTimeRange } from "@/lib/discovery";
import { FORMATS, type EventItem } from "@/lib/types";
import { shanghaiStamp, formatDay } from "@/lib/dates";
import { formatText } from "@/lib/present";
import type { useEventRefresh } from "../calendar/useEventRefresh";
import { useListNavigation } from "../useListNavigation";
import { EventDetails } from "../EventDetails";
import { Icon } from "../Icon";
import { SourceReports } from "../SourceReports";
import { UpdateStatus } from "../UpdateStatus";
import { DiscoveryFilters } from "./DiscoveryFilters";
import { EventCover } from "./EventCover";

function writeMany(params: URLSearchParams, key: string, values: readonly string[], defaults: readonly string[]) {
  if (values.length === defaults.length && defaults.every(value => values.includes(value))) params.delete(key);
  else params.set(key, values.join(","));
}

export function DiscoveryBoard({ today, feed }: { today: string; feed: ReturnType<typeof useEventRefresh> }) {
  const search = useSearchParams(), queryString = search.toString();
  const parsed = useMemo(() => parseDiscoveryQuery(new URLSearchParams(queryString)), [queryString]);
  const { cache, busy, status, outcome, refresh, cancel } = feed;
  const dialogRef = useRef<HTMLDialogElement>(null), gridRef = useRef<HTMLDivElement>(null);
  const lastTrigger = useRef<HTMLElement | null>(null), openedId = useRef<string | null>(null), revealIndex = useRef<number | null>(null);
  const update = useCallback((mutate: (params: URLSearchParams) => void, reset = true) => {
    const params = new URLSearchParams(window.location.search);
    params.set("view", "discovery");
    if (reset) ["n", "event", "cp", "wp", "up", "day", "month"].forEach(key => params.delete(key));
    mutate(params);
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  }, []);
  const countryPool = useMemo(() => selectDiscoveryEvents(cache.events, { ...parsed.filters, country: "全部" }, parsed.time, parsed.sort, today), [cache.events, parsed, today]);
  const countries = useMemo(() => [...new Set(countryPool.map(event => event.country).filter(country => country && country !== "线上"))].sort((a, b) => a.localeCompare(b, "zh")), [countryPool]);
  const country = parsed.filters.country === "全部" || countries.includes(parsed.filters.country) ? parsed.filters.country : "全部";
  const filters = useMemo(() => ({ ...parsed.filters, country }), [parsed.filters, country]);
  const scope = isGlobalOnlineShortcut(search) ? "global-online" : filters.region;
  const found = useMemo(() => country === "全部" ? countryPool : countryPool.filter(event => event.country === country), [countryPool, country]);
  const shown = found.slice(0, parsed.limit);
  const selectedEvent = found.find(event => event.id === search.get("event")) || null;
  useListNavigation(queryString);
  useEffect(() => { if (country !== parsed.filters.country) update(params => params.delete("country"), false); }, [country, parsed.filters.country, update]);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (selectedEvent && !dialog.open) { openedId.current = selectedEvent.id; dialog.showModal(); dialog.scrollTop = 0; }
    else if (!selectedEvent && dialog.open) dialog.close();
  }, [selectedEvent?.id]);
  useEffect(() => {
    if (revealIndex.current === null) return;
    const target = gridRef.current?.children[revealIndex.current] as HTMLAnchorElement | undefined;
    revealIndex.current = null;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: "nearest", behavior: "instant" });
  }, [parsed.limit]);

  function changeFilters(patch: Partial<CalendarFilters>) {
    update(params => {
      if (patch.query !== undefined) { if (patch.query) params.set("q", patch.query); else params.delete("q"); }
      if (patch.formats) {
        params.delete("priorFormat");
        writeMany(params, "format", patch.formats, FORMATS);
      }
      if (patch.ages) writeMany(params, "ages", patch.ages, DEFAULT_AGES);
      if (patch.sectors) { writeMany(params, "sectors", patch.sectors, []); params.delete("tags"); }
      if (patch.country !== undefined) { if (patch.country === "全部") params.delete("country"); else params.set("country", patch.country); }
      if (patch.deadlineKind !== undefined) { if (patch.deadlineKind === "all") params.delete("kind"); else params.set("kind", patch.deadlineKind); }
      if (patch.includeClosed !== undefined) { if (patch.includeClosed) params.set("expired", "1"); else params.delete("expired"); }
      if (patch.openOnly !== undefined) { if (patch.openOnly) params.set("open", "1"); else params.delete("open"); }
    });
  }
  function changeTime(time: DiscoveryTimeRange) { update(params => { params.delete("range"); if (time === "all") params.delete("time"); else params.set("time", time); }); }
  function resetFilters() { update(params => ["q", "region", "format", "priorFormat", "ages", "sectors", "tags", "country", "kind", "expired", "open", "time", "range", "sort", "view"].forEach(key => params.delete(key))); }
  function chooseEvent(event: EventItem, trigger: HTMLElement) {
    lastTrigger.current = trigger;
    update(params => params.set("event", event.id), false);
  }
  function onDialogClosed() {
    update(params => params.delete("event"), false);
    window.requestAnimationFrame(() => {
      const fallback = openedId.current ? gridRef.current?.querySelector<HTMLAnchorElement>(`[data-event-id="${CSS.escape(openedId.current)}"]`) : null;
      const target = lastTrigger.current?.isConnected ? lastTrigger.current : fallback;
      target?.focus({ preventScroll: true });
    });
  }
  const heading = filters.sectors.length ? `${filters.sectors.join(" / ")} 赛事` : filters.region === "china" ? "国内赛事" : scope === "global-online" ? "全球线上赛事" : filters.region === "international" ? "国际赛事" : "全部赛事";
  const emptyReason = !filters.formats.length ? "没有选择参赛形式。请在更多筛选中至少选择一种形式，或清除筛选。" : !filters.ages.length ? "没有选择年龄条件。请在更多筛选中至少选择一个年龄组，或清除筛选。" : filters.openOnly && parsed.time === "unknown" ? "“报名截止未到”需要已知报名日期。将报名状态改为“未截止及待核实”，即可查看这些赛事。" : filters.query ? `没有匹配“${filters.query}”的赛事。试试更短的搜索词，或减少标签条件。` : !cache.events.length ? "尚未收录赛事。可以点击更新赛事获取内容，或稍后再试。" : "当前标签和时间范围内没有赛事。可以换一个方向、放宽日期，或清除筛选。";
  return <main className="discovery-page discovery-wrap" id="main-content">
    <DiscoveryFilters filters={filters} countries={countries} time={parsed.time} scope={scope} onScope={value => update(params => setDiscoveryScope(params, value))} onChange={changeFilters} onTime={changeTime} onReset={resetFilters} freshness={<UpdateStatus cache={cache} />} />
    {status ? <div className={`refresh-status discovery-refresh outcome-${outcome}`} role="status"><Icon name="info" /><p>{status}</p>{busy ? <button className="text-button" type="button" onClick={cancel}>停止等待</button> : null}</div> : null}
    <section className="results" aria-labelledby="discovery-result-title">
      <div className="result-toolbar"><div><h2 id="discovery-result-title">{heading}</h2><span className="result-count" role="status">{found.length} 场</span></div><div className="result-actions"><Link className="discovery-calendar-link" href={getViewHref(search, "calendar")} aria-label="按截止日历查看"><Icon name="calendar" /></Link><label className="sort-label"><span className="sr-only">赛事排序</span><select aria-label="赛事排序" value={parsed.sort} onChange={event => update(params => { const value = event.target.value as DiscoverySort; if (value === "china") params.delete("sort"); else params.set("sort", value); })}><option value="china">国内优先</option><option value="deadline">截止最早</option><option value="start">举办最早</option></select></label></div></div>
      <div className="poster-grid" ref={gridRef}>
        {shown.map((event, index) => {
          const meta = getDeadlineMeta(event, today);
          const location = event.format === "online" ? event.region === "china" ? "国内" : "全球" : event.city || (event.country !== "未注明" ? event.country : "地点待核实");
          return <Link className="event-card" key={event.id} href={"/event/" + encodeURIComponent(event.id)} prefetch={false} aria-haspopup="dialog" data-event-id={event.id} aria-label={`查看 ${eventTitle(event)} 的详情`} title={eventTitle(event)} onClick={click => {
            if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return;
            click.preventDefault();
            chooseEvent(event, click.currentTarget);
          }}><EventCover event={event} priority={index < 4} /><div className="card-content"><h3>{eventTitle(event)}</h3><div className="card-meta"><span>{formatText(event.format)}</span><i className="meta-dot" /><span>{location}</span>{event.sectors[0] ? <><i className="meta-dot country-dot" /><span className="country">{event.sectors[0]}</span></> : null}</div><p className={`card-deadline ${meta.status === "closed" ? "closed" : meta.kind}`}>{meta.date ? `${meta.label} ${formatDay(meta.date)}${meta.daysLeft === 0 ? " · 今天" : meta.daysLeft !== null && meta.daysLeft > 0 && meta.daysLeft <= 7 ? ` · ${meta.daysLeft} 天后` : meta.status === "closed" ? " · 已截止" : ""}` : "截止待核实"}</p></div></Link>;
        })}
      </div>
      {!found.length ? <div className="discovery-empty"><Icon name="search" /><h3>没有找到合适的赛事</h3><p>{emptyReason}</p><button className="button button-primary" type="button" onClick={resetFilters}>清除筛选</button></div> : <div className="load-more">{shown.length < found.length && parsed.limit < 480 ? <button className="button button-secondary" type="button" onClick={() => { revealIndex.current = shown.length; const next = Math.min(parsed.limit + DISCOVERY_PAGE_SIZE, 480); update(params => params.set("n", String(next)), false); }}>加载更多赛事</button> : null}<span className="shown-count" role="status">已显示 {shown.length} / {found.length} 场赛事{shown.length < found.length && parsed.limit >= 480 ? "，请缩小筛选范围继续查找。" : ""}</span></div>}
    </section>
    <footer className="data-footer discovery-data-footer"><div className="discovery-footer-row"><p>{cache.updatedAt ? `数据更新于 ${shanghaiStamp(cache.updatedAt)}` : "尚未更新赛事数据"} · 以主办方公告为准</p><button className="text-button" type="button" onClick={() => void refresh()} disabled={busy}><Icon name="refresh" className={busy ? "is-spinning" : undefined} />{busy ? "正在更新赛事" : "更新赛事"}</button></div><SourceReports report={cache.report} />
      <nav className="directory-links" aria-label="赛事目录">
        <Link prefetch={false} href="/events">赛事目录</Link>
        <Link prefetch={false} href="/events/china">国内黑客松</Link>
        <Link prefetch={false} href="/events/online">全球线上黑客松</Link>
        <Link prefetch={false} href="/events/ai">AI 黑客松</Link>
        <Link prefetch={false} href="/events/registration">报名截止日历</Link>
      </nav>
    </footer>
    <dialog className="discovery-dialog" ref={dialogRef} aria-labelledby="discovery-detail-title" onClose={onDialogClosed} onClick={event => { if (event.target === event.currentTarget) dialogRef.current?.close(); }}><div className="dialog-top"><span>赛事详情</span><button className="close-button" type="button" aria-label="关闭赛事详情" onClick={() => dialogRef.current?.close()}><Icon name="close" /></button></div>{selectedEvent ? <EventDetails key={selectedEvent.id} event={selectedEvent} today={today} variant="discovery" headingId="discovery-detail-title" /> : null}</dialog>
  </main>;
}

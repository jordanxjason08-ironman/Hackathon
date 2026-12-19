"use client";

import Link from "next/link";
import { useState } from "react";
import type { EventItem } from "@/lib/types";
import { eventTitle, getDeadlineMeta, isCalendarDay, safeEventUrl } from "@/lib/calendar";
import { formatDay, shanghaiStamp } from "@/lib/dates";
import { ageText, displayTitle, placeLine, readableText } from "@/lib/present";
import { rememberPlace } from "../BackLink";
import { Icon } from "../Icon";
import { useCoverImage } from "./EventCover";

export function DiscoveryDetails({ event, today, variant = "panel", headingId }: {
  event: EventItem; today: string; variant?: "panel" | "page" | "discovery"; headingId?: string;
}) {
  const fullPage = variant === "page", panel = variant === "panel";
  const [expanded, setExpanded] = useState(!panel);
  const meta = getDeadlineMeta(event, today);
  const { cover, image, unavailable } = useCoverImage(event, true);
  const title = eventTitle(event), original = displayTitle(event.title);
  const registration = safeEventUrl(event.registrationUrl) || safeEventUrl(event.url);
  const source = safeEventUrl(event.url), coverSource = cover ? safeEventUrl(cover.sourceUrl) : null;
  const Heading = fullPage ? "h1" : "h2";
  const start = isCalendarDay(event.start) ? event.start : null, end = isCalendarDay(event.end) ? event.end : null;
  const ended = !!end && isCalendarDay(today) && end < today;
  const period = start && end && start !== end ? `${formatDay(start)}至${formatDay(end)}` : start ? formatDay(start) : end ? `${formatDay(end)}结束` : "举办日期尚未收录";
  const intro = event.summary.trim() ? readableText(event.summary.replace(/^活动简介\s*/, "")) : "暂未收录赛事简介。请前往官方页面了解挑战内容、参赛要求和具体安排。";
  const action = ended || meta.status === "closed" ? "查看赛事原文" : meta.kind === "registration" && meta.date ? "前往官方报名" : meta.kind === "submission" && meta.date ? "查看参赛规则" : "查看赛事原文";
  const actionUrl = ended || meta.status === "closed" ? source || registration : registration;
  const note = ended ? "赛事已结束，以下保留来源记录的日期；最新安排请查看主办方公告。" : !meta.date ? "报名及作品提交截止日期尚未收录，请到官方页面核实。" : meta.kind === "submission" ? "这里展示作品提交截止，是否仍接受报名请以官方规则为准。" : meta.kind === "registration" ? "具体截止时刻和报名资格，请以主办方公告为准。" : "来源未明确截止阶段，请到官方页面确认报名与作品提交安排。";
  const stamp = meta.date && event.deadlineAt ? shanghaiStamp(event.deadlineAt) : null;
  const exact = stamp?.endsWith(" 00:00:00") && meta.date && stamp.slice(0, 10) !== meta.date.replaceAll("-", "/")
    ? meta.date.replaceAll("-", "/") + " 24:00" : stamp?.slice(0, 16);
  const facts = [[meta.label, exact ? exact + "（北京时间）" : meta.date ? formatDay(meta.date) : "待官方核实"],
    ...(event.registrationStart ? [["报名开始", formatDay(event.registrationStart)]] : []),
     [event.sources.includes("Devpost") && meta.kind === "submission" ? "作品提交时间" : "举办时间", period], ["参赛形式", placeLine(event)], ["年龄条件", ageText(event.ages)], ["主办方", event.organizer || "暂未收录"], ["赛事奖励", event.prize || "暂未收录奖励说明"], ["赛事类型", event.kind], ["信息来源", event.sources.join(" · ") || "暂未收录"]];
  return <article className={`details-card cinema-detail ${fullPage ? "details-page" : ""} ${panel ? "details-compact" : ""}`}>
    {!panel && image ? <div className="detail-cover">{image}</div> : null}
    <div className="detail-content">
      <div className="detail-tags"><span className={`detail-tag tag-${meta.kind}`}>{meta.label}</span><span className="detail-tag">{ended ? "赛事已结束" : meta.statusLabel}</span><span className="detail-tag">{event.region === "china" ? "国内赛事" : "国际赛事"}</span>{event.sectors.map(sector => <span className="detail-tag" key={sector}>{sector}</span>)}</div>
      <Heading id={headingId}>{title}</Heading>
      {original && original !== title ? <p className="original-title">{original}</p> : null}
      <div className="detail-action-row">{actionUrl ? <a className="button button-primary" href={actionUrl} target="_blank" rel="noopener noreferrer">{action}<Icon name="external" /></a> : <p className="inline-notice">官方入口尚未收录，请查阅主办方公布的信息。</p>}{source && source !== actionUrl ? <a className="text-link" href={source} target="_blank" rel="noopener noreferrer">来源原文</a> : null}</div>
      <p className="deadline-note">{note}</p>
      <dl className="facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
      <section className="detail-summary"><h3>关于这场赛事</h3><p className={!expanded && intro.length > 220 ? "summary-collapsed" : undefined}>{intro}</p>{panel && intro.length > 220 ? <button className="text-button" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>{expanded ? "收起简介" : "展开完整简介"}</button> : null}</section>
      {!fullPage ? <Link className="button button-secondary full-detail-link" href={`/event/${encodeURIComponent(event.id)}`} onClick={() => rememberPlace(event.id)}>完整赛事详情<Icon name="arrow" /></Link> : null}
      <p className="image-credit">{cover ? <>图片来源 · {coverSource ? <a href={coverSource} target="_blank" rel="noopener noreferrer">{cover.source}</a> : cover.source}</> : unavailable ? "海报暂时无法加载，当前封面由本站设计。" : "封面由本站根据赛事名称设计，主办方暂未提供可用海报。"}</p>
    </div>
  </article>;
}

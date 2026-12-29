"use client";
import { trackCalendarAction } from "@/components/VisitTracker";
import { useMatch } from "../registration/Support";
import { Registration } from "../registration/Registration";
import { useCopy } from "@/components/Locale";
import { englishSummary } from "@/lib/english";

import Link from "next/link";
import { useState } from "react";
import type { EventItem } from "@/lib/types";
import { getDeadlineMeta, isCalendarDay, safeEventUrl } from "@/lib/calendar";
import { shanghaiStamp } from "@/lib/dates";
import { ageText, displayTitle, readableText } from "@/lib/present";
import { rememberPlace } from "../BackLink";
import { Icon } from "../Icon";
import { ApplicationMark } from "../tracking/ApplicationMark";
import { useCoverImage } from "./EventCover";

export function DiscoveryDetails({
  event,
  today,
  variant = "panel",
  headingId,
}: {
  event: EventItem;
  today: string;
  variant?: "panel" | "page" | "discovery";
  headingId?: string;
}) {
  const { en, t, titleOf, dayOf, path, place } = useCopy();
  const fullPage = variant === "page",
    panel = variant === "panel";
  const [expanded, setExpanded] = useState(!panel);
  const meta = getDeadlineMeta(event, today);
  const { cover, image, unavailable } = useCoverImage(event, true);
  const title = titleOf(event),
    original = displayTitle(event.title);
  const registration = safeEventUrl(event.registrationUrl) || safeEventUrl(event.url);
  const source = safeEventUrl(event.url),
    coverSource = cover ? safeEventUrl(cover.sourceUrl) : null;
  const Heading = fullPage ? "h1" : "h2";
  const start = isCalendarDay(event.start) ? event.start : null,
    end = isCalendarDay(event.end) ? event.end : null;
  const ended = !!end && isCalendarDay(today) && end < today;
  const period =
    start && end && start !== end
      ? en
        ? `${start} – ${end}`
        : `${dayOf(start)}至${dayOf(end)}`
      : start
        ? dayOf(start)
        : end
          ? en
            ? `Ends ${end}`
            : `${dayOf(end)}结束`
          : t("举办日期尚未收录", "Dates unavailable");
  const summary = en ? englishSummary(event) : event.summary;
  const intro = summary.trim()
    ? readableText(summary.replace(/^活动简介\s*/, ""))
    : t(
        "暂未收录赛事简介。请前往官方页面了解挑战内容、参赛要求和具体安排。",
        "See the official event page for the challenge brief, entry requirements and schedule.",
      );
  const canRegister = !ended && meta.status !== "closed" && meta.kind === "registration" && !!meta.date;
  const action =
    ended || meta.status === "closed"
      ? t("查看赛事原文", "Official event page")
      : canRegister
        ? t("前往官方报名", "Register on the official site")
        : meta.kind === "submission" && meta.date
          ? t("查看参赛规则", "Check the rules")
          : t("查看赛事原文", "Official event page");
  const actionUrl = ended || meta.status === "closed" ? source || registration : registration;
  const match = useMatch(event.id, actionUrl);
  const note = ended
    ? t(
        "赛事已结束，以下保留来源记录的日期；最新安排请查看主办方公告。",
        "This event has ended. Check the organizer’s page for any changes.",
      )
    : !meta.date
      ? t(
          "报名及作品提交截止日期尚未收录，请到官方页面核实。",
          "No confirmed deadline is available. Check the official event page.",
        )
      : meta.kind === "submission"
        ? t(
            "这里展示作品提交截止，是否仍接受报名请以官方规则为准。",
            "This is a submission deadline. Check the rules to see whether you can still register.",
          )
        : meta.kind === "registration"
          ? t(
              "具体截止时刻和报名资格，请以主办方公告为准。",
              "Check the official page for the exact cutoff time and eligibility.",
            )
          : t(
              "来源未明确截止阶段，请到官方页面确认报名与作品提交安排。",
              "The source does not specify the deadline type. Check the registration and submission schedule.",
            );
  const stamp = meta.date && event.deadlineAt ? shanghaiStamp(event.deadlineAt) : null;
  const exact =
    stamp?.endsWith(" 00:00:00") && meta.date && stamp.slice(0, 10) !== meta.date.replaceAll("-", "/")
      ? meta.date.replaceAll("-", "/") + " 24:00"
      : stamp?.slice(0, 16);
  const facts = [
    [
      t(meta.label),
      exact
        ? exact + (en ? " (UTC+8)" : "（北京时间）")
        : meta.date
          ? dayOf(meta.date)
          : t("待官方核实", "Check with the organizer"),
    ],
    ...(event.registrationStart ? [[t("报名开始", "Registration opens"), dayOf(event.registrationStart)]] : []),
    [
      event.sources.includes("Devpost") && meta.kind === "submission"
        ? t("作品提交时间", "Submission window")
        : t("举办时间", "Event dates"),
      period,
    ],
    [t("参赛形式", "Format"), place(event)],
    [t("年龄条件", "Age group"), en ? event.ages.map((age) => t(age)).join(" · ") : ageText(event.ages)],
    [t("主办方", "Organizer"), t(event.organizer) || t("暂未收录", "Not listed")],
    [t("赛事奖励", "Prizes"), t(event.prize) || t("暂未收录奖励说明", "Not listed")],
    [t("赛事类型", "Event type"), t(event.kind)],
    [t("信息来源", "Sources"), event.sources.map((name) => t(name)).join(" · ") || t("暂未收录", "Not listed")],
  ];
  return (
    <article className={`details-card cinema-detail ${fullPage ? "details-page" : ""} ${panel ? "details-compact" : ""}`}>
      {!panel && image ? <div className="detail-cover">{image}</div> : null}
      <div className="detail-content">
        <div className="detail-tags">
          <span className={`detail-tag tag-${meta.kind}`}>{t(meta.label)}</span>
          <span className="detail-tag">{ended ? t("赛事已结束", "Event ended") : t(meta.statusLabel)}</span>
          <span className="detail-tag">{event.region === "china" ? t("国内赛事") : t("国际赛事")}</span>
          {event.sectors.map((sector) => (
            <span className="detail-tag" key={sector}>
              {t(sector)}
            </span>
          ))}
        </div>
        <Heading id={headingId}>{title}</Heading>
        {original && original !== title ? <p className="original-title">{original}</p> : null}
        <div className="detail-action-row">
          {actionUrl ? (
            <a className={match ? "button button-secondary" : "button button-primary"} href={actionUrl}
              onClick={canRegister ? () => trackCalendarAction("apply") : undefined}
              target="_blank" rel="noopener noreferrer">
              {action}
              <Icon name="external" />
            </a>
          ) : (
            <p className="inline-notice">
              {t(
                "官方入口尚未收录，请查阅主办方公布的信息。",
                "No official link available. Check the organizer’s announcements.",
              )}
            </p>
          )}
          {actionUrl && !ended && meta.status !== "closed" && (
            <Registration key={"reg-" + event.id} target={{ id: event.id, title, url: actionUrl }} match={match} />
          )}
          <ApplicationMark key={event.id} event={event} />
          {source && source !== actionUrl ? (
            <a className="text-link" href={source} target="_blank" rel="noopener noreferrer">
              {t("来源原文", "Original source")}
            </a>
          ) : null}
        </div>
        <p className="deadline-note">{note}</p>
        <dl className="facts">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt>{t(label)}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        <section className="detail-summary">
          <h3>{t("关于这场赛事", "About this event")}</h3>
          <p className={!expanded && intro.length > 220 ? "summary-collapsed" : undefined}>{intro}</p>
          {panel && intro.length > 220 ? (
            <button
              className="text-button"
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((value) => !value)}
            >
              {expanded ? t("收起简介", "Show less") : t("展开完整简介", "Read more")}
            </button>
          ) : null}
        </section>
        {!fullPage ? (
          <Link
            className="button button-secondary full-detail-link"
            href={path("/event/" + encodeURIComponent(event.id))}
            onClick={() => rememberPlace(event.id)}
          >
            {t("完整赛事详情", "Full event details")}
            <Icon name="arrow" />
          </Link>
        ) : null}
        <p className="image-credit">
          {cover ? (
            <>
              {en ? "Image credit · " : "图片来源 · "}
              {coverSource ? (
                <a href={coverSource} target="_blank" rel="noopener noreferrer">
                  {t(cover.source)}
                </a>
              ) : (
                t(cover.source)
              )}
            </>
          ) : unavailable ? (
            t("海报暂时无法加载，当前封面由本站设计。", "The poster could not load. Cover by Hackathon Calendar.")
          ) : (
            t(
              "封面由本站根据赛事名称设计，主办方暂未提供可用海报。",
              "Cover by Hackathon Calendar. No official poster is available.",
            )
          )}
        </p>
      </div>
    </article>
  );
}

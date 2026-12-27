import { english, englishSummary, englishTitle, localPath } from "./english";
import {
  directoryEvents,
  eventPath,
  siteUrl,
  localizedGuides,
  guidePath,
  cutoff,
  siteCopy,
  description,
} from "@/lib/search";
import { eventTitle, getDeadlineMeta, isCalendarDay, safeEventUrl } from "@/lib/calendar";
import { todayISO, shanghaiStamp } from "@/lib/dates";
import { readCache } from "@/lib/store";

export function eventFeed(en: boolean) {
  const { events, report, updatedAt } = readCache(),
    today = todayISO();
  const items = directoryEvents(events, today).map((e) => {
    const deadline = getDeadlineMeta(e, today);
    return {
      updatedAt: report.find((row) => row.refreshedAt && e.sources.includes(row.source))?.refreshedAt ?? updatedAt,
      summary: (en ? englishSummary(e) : e.summary.trim()) || null,
      title: en ? englishTitle(e) : eventTitle(e),
      originalTitle: e.title,
      url: siteUrl + localPath(eventPath(e.id), en),
      format: e.format,
      region: e.region,
      city: (en ? english(e.city) : e.city) || null,
      country: (en ? english(e.country) : e.country) || null,
      organizer: (en ? english(e.organizer) : e.organizer) || null,
      topics: en ? e.sectors.map(english) : e.sectors,
      periodType: e.sources.includes("Devpost") && e.deadlineKind === "submission" ? "submission" : "event",
      start: isCalendarDay(e.start) ? e.start : null,
      end: isCalendarDay(e.end) ? e.end : null,
      registrationStart: e.registrationStart,
      deadlineAt: e.deadlineAt,
      deadline: deadline.date,
      deadlineType: deadline.date ? deadline.kind : "unknown",
      sources: en ? e.sources.map(english) : e.sources,
      sourceUrl: safeEventUrl(e.url),
      registrationUrl: safeEventUrl(e.registrationUrl),
    };
  });
  return Response.json(
    {
      updatedAt,
      language: en ? "en" : "zh-CN",
      count: items.length,
      note: en
        ? "Registration and project submission are different deadlines. Unknown means unverified. Check the original source for eligibility, time and time zone."
        : "registration 为报名截止，submission 为作品提交截止，unknown 表示待核实。报名资格和时刻请核对主办方原文。",
      items,
    },
    { headers: { "Cache-Control": "public, max-age=300, must-revalidate", "X-Robots-Tag": "noindex" } },
  );
}

export function guideFeed(en: boolean) {
  const { events, report, updatedAt } = readCache(),
    today = todayISO();
  const guides = localizedGuides(en).filter((g) => directoryEvents(events, today, g.slug).length);
  const featured = directoryEvents(events, today, "china").slice(0, 15);
  const text = (
    en
      ? [
          "# Hackathon Calendar",
          "",
          "> Free directory of hackathons in China and worldwide. No account needed.",
          "",
          updatedAt ? "Last full refresh (UTC+8) " + shanghaiStamp(updatedAt) : "Last refresh unknown.",
          ...report.flatMap((row) =>
            row.refreshedAt
              ? [english(row.source) + " updated separately (UTC+8) " + shanghaiStamp(row.refreshedAt)]
              : [],
          ),
          "A submission deadline does not establish that registration is open. Check eligibility and exact times on the original site. Cite both the event page and the organizer.",
          "",
          "## Directory",
          "",
          ...guides.map((g) => "- [" + g.title + "](" + siteUrl + "/en" + guidePath(g.slug) + ")"),
          "- [All current listings with source URLs, dates and deadline types](" + siteUrl + "/en/events.json)",
          "- [Chinese edition](" + siteUrl + "/llms.txt)",
          "- [Sitemap](" + siteUrl + "/sitemap.xml)",
          ...(featured.length
            ? [
                "",
                "## Events in China",
                "",
                ...featured.map(
                  (e) =>
                    "- [" +
                    englishTitle(e).replace(/[\r\n\[\]]/g, " ") +
                    "](" +
                    siteUrl +
                    "/en" +
                    eventPath(e.id) +
                    ") " +
                    cutoff(e, today, true),
                ),
              ]
            : []),
          "",
        ]
      : [
          "# 黑客松日历",
          "",
          "> 免费的中英文黑客松和创新赛事目录，覆盖国内和全球线上赛事，无需注册。",
          "",
          updatedAt ? "最近一次全量更新为北京时间 " + shanghaiStamp(updatedAt) + "。" : "当前尚无已确认的更新时间。",
          ...report.flatMap((row) =>
            row.refreshedAt ? [row.source + "单独更新于北京时间 " + shanghaiStamp(row.refreshedAt) + "。"] : [],
          ),
          "报名截止与作品提交截止含义不同。截止待核实的赛事需要查询原文，不能推断仍开放报名。截止日期按来源提供的日期展示，具体时区、时间和资格以官方说明为准。",
          "每场赛事有独立详情和来源原文链接。引用时请保留详情与主办方来源。",
          "",
          "## 查找赛事",
          "",
          ...guides.map((g) => "- [" + g.title + "](" + siteUrl + guidePath(g.slug) + ")"),
          "- [English edition](" + siteUrl + "/en/llms.txt)",
          "- [公开赛事数据](" + siteUrl + "/events.json)",
          "- [网站地图](" + siteUrl + "/sitemap.xml)",
          ...(featured.length
            ? [
                "",
                "## 国内赛事",
                "",
                ...featured.map(
                  (e) =>
                    "- [" +
                    eventTitle(e).replace(/[\r\n\[\]]/g, " ") +
                    "](" +
                    siteUrl +
                    eventPath(e.id) +
                    ") " +
                    cutoff(e, today),
                ),
              ]
            : []),
          "",
        ]
  ).join("\n");
  return new Response(text, {
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300, must-revalidate" },
  });
}

function xml(value: string) {
  return value
    .replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function rss(en: boolean) {
  const copy = siteCopy(en),
    today = todayISO();
  const rows = directoryEvents(readCache().events, today);
  const items = rows.map((event) => {
    const url = xml(siteUrl + localPath(eventPath(event.id), en));
    return `<item><title>${xml(en ? englishTitle(event) : eventTitle(event))}</title><link>${url}</link><guid>${url}</guid><description>${xml(description(event, today, en))}</description></item>`;
  });
  const feed = `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${xml(copy.name)}</title><link>${xml(copy.root)}</link><description>${xml(copy.description)}</description><language>${copy.lang}</language>${items.join("")}</channel></rss>`;
  return new Response(feed, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300, must-revalidate",
    },
  });
}

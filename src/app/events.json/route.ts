import { directoryEvents, eventPath, siteUrl } from "@/lib/search";
import { eventTitle, getDeadlineMeta, isCalendarDay, safeEventUrl } from "@/lib/calendar";
import { todayISO } from "@/lib/dates";
import { readCache } from "@/lib/store";

export const dynamic = "force-dynamic";

export function GET() {
  const { events, report, updatedAt } = readCache(), today = todayISO();
  const items = directoryEvents(events, today).map(e => {
    const deadline = getDeadlineMeta(e, today);
    return {
      updatedAt: report.find(row => row.refreshedAt && e.sources.includes(row.source))?.refreshedAt ?? updatedAt,
      summary: e.summary.trim() || null,
      title: eventTitle(e), originalTitle: e.title, url: siteUrl + eventPath(e.id),
      format: e.format, region: e.region, city: e.city || null, country: e.country || null,
      organizer: e.organizer || null, topics: e.sectors,
      periodType: e.sources.includes("Devpost") && e.deadlineKind === "submission" ? "submission" : "event",
      start: isCalendarDay(e.start) ? e.start : null, end: isCalendarDay(e.end) ? e.end : null,
      registrationStart: e.registrationStart, deadlineAt: e.deadlineAt,
      deadline: deadline.date, deadlineType: deadline.date ? deadline.kind : "unknown",
      sources: e.sources, sourceUrl: safeEventUrl(e.url),
      registrationUrl: safeEventUrl(e.registrationUrl),
    };
  });
  return Response.json({ updatedAt, language: "zh-CN", count: items.length,
    note: "registration 为报名截止，submission 为作品提交截止，unknown 表示待核实。报名资格和时刻请核对主办方原文。", items },
    { headers: { "Cache-Control": "public, max-age=300, must-revalidate", "X-Robots-Tag": "noindex" } });
}

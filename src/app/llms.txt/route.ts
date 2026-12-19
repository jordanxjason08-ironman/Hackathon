import { siteUrl, guides, guidePath, directoryEvents, cutoff, eventPath } from "@/lib/search";
import { readCache } from "@/lib/store";
import { eventTitle } from "@/lib/calendar";
import { todayISO, shanghaiStamp } from "@/lib/dates";

export const dynamic = "force-dynamic";

export function GET() {
  const { events, report, updatedAt } = readCache(), today = todayISO();
  const featured = directoryEvents(events, today, "china").slice(0, 15);
  const text = [
    "# 黑客松日历", "",
    "> 免费的中文黑客松和创新赛事目录，覆盖国内和全球线上赛事，无需注册。", "",
    updatedAt ? "最近一次全量更新为北京时间 " + shanghaiStamp(updatedAt) + "。" : "当前尚无已确认的更新时间。",
    ...report.flatMap(row => row.refreshedAt ? [row.source + "单独更新于北京时间 " + shanghaiStamp(row.refreshedAt) + "。"] : []),
    "报名截止与作品提交截止含义不同。截止待核实的赛事需要查询原文，不能推断仍开放报名。截止日期按来源提供的日期展示，具体时区、时间和资格以官方说明为准。",
    "每场赛事有独立详情和来源原文链接。引用时请保留详情与主办方来源。", "",
    "## 查找赛事", "",
    ...guides.map(g => "- [" + g.title + "](" + siteUrl + guidePath(g.slug) + ")"),
    "- [公开赛事数据](" + siteUrl + "/events.json)",
    "- [网站地图](" + siteUrl + "/sitemap.xml)",
    ...(featured.length ? ["", "## 国内赛事", "", ...featured.map(e => "- [" + eventTitle(e).replace(/[\r\n\[\]]/g, " ") + "](" + siteUrl + eventPath(e.id) + ") " + cutoff(e, today))] : []), "",
  ].join("\n");
  return new Response(text, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=300, must-revalidate" } });
}

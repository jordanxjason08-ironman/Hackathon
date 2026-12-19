import Link from "next/link";
import { randomUUID } from "node:crypto";
import { isDay, readVisits, trafficReport, visitWindow, type RangeId } from "@/lib/analytics";
import { eventTitle } from "@/lib/calendar";
import { shanghaiStamp, todayISO } from "@/lib/dates";
import { readCache } from "@/lib/store";
import { visitPages } from "@/lib/visit-paths";
import { TrafficTrend } from "./TrafficTrend";
import "./traffic.css";

export const dynamic = "force-dynamic";
export const metadata = {
  title: "流量看板 · 黑客松日历",
  robots: { index: false, follow: false },
};

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";
const PRESETS = [["today", "今日"], ["7", "近 7 天"], ["30", "近 30 天"], ["all", "全部"]] as const;
const PAGE_SIZE = 12;

function one(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] || "" : value || "";
}

function formatDuration(ms: number) {
  if (!ms) return "—";
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) return seconds + " 秒";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + " 分" + (seconds % 60 ? " " + seconds % 60 + " 秒" : "");
  return Math.floor(minutes / 60) + " 小时" + (minutes % 60 ? " " + minutes % 60 + " 分" : "");
}

function Distribution({ title, items, total }: {
  title: string; items: { name: string; count: number }[]; total: number;
}) {
  const shown = items.slice(0, 5);
  if (shown.length < items.length) {
    shown.push({ name: "其他来源", count: total - shown.reduce((sum, entry) => sum + entry.count, 0) });
  }
  return (
    <section className="traffic-split">
      <header><h2>{title}</h2><span>按访问次数</span></header>
      <ul>
        {shown.map(({ name, count }) => (
          <li key={name}>
            <span>{name}</span><strong>{count} 次</strong><small>{Math.round(100 * count / total)}%</small>
            <span className="traffic-meter" aria-hidden><span style={{ width: 100 * count / total + "%" }} /></span>
          </li>
        ))}
      </ul>
      {items.length === 1 && items[0].name === "未知" && <p>这段时间的记录未提供{title}信息。</p>}
    </section>
  );
}

function Traffic({ report, pageRaw, href }: {
  report: ReturnType<typeof trafficReport>; pageRaw: string; href: string;
}) {
  const { uv, pv, visits, sessions, avgStayMs, avgPages } = report;
  const pages = Math.ceil(visits / PAGE_SIZE);
  const page = Math.max(1, Math.min(pages, /^\d+$/.test(pageRaw) ? Number(pageRaw) : 1));
  const names = new Map(readCache().events.map(event => [event.id, eventTitle(event)]));
  function pageName(path: string) {
    return visitPages.get(path) || names.get(path.slice(7)) || "已下架赛事";
  }

  return <>
    <section className="stats" aria-label="所选时段概况">
      {[
        ["独立访客 UV", uv.toLocaleString("zh-CN")],
        ["浏览量 PV", pv.toLocaleString("zh-CN")],
        ["平均停留", formatDuration(avgStayMs)],
        ["平均浏览页数", visits ? (Math.round(avgPages * 10) / 10).toString() : "—"],
      ].map(([label, value]) => (
        <div className="stat" key={label}><span>{label}</span><b>{value}</b></div>
      ))}
    </section>
    {!visits ? <section className="traffic-empty"><h2>这段时间还没有访问记录</h2><p>可以扩大日期范围，或在有人浏览赛事后刷新看板。查看看板本身不会增加流量。</p></section> :
      <>
        <div className="traffic-analysis">
          <TrafficTrend key={href} points={report.trend} />
          <Distribution title="访问来源" total={visits} items={report.sources} />
          <section className="traffic-popular">
            <header><h2>热门赛事</h2><span>按详情浏览量</span></header>
            {report.events.length ? <ol>{report.events.slice(0, 5).map(({ name: id, count }, i) => (
              <li key={id}>
                <small>{i + 1}</small>
                {names.has(id) ? <Link prefetch={false} href={"/event/" + id}>{names.get(id)}</Link> : <span>已下架赛事</span>}
                <strong>{count} 次</strong>
              </li>
            ))}</ol> : <p>这段时间还没有人打开赛事详情。</p>}
          </section>
          <Distribution title="访问设备" total={visits} items={report.devices} />
        </div>
        <section id="records" className="traffic-recent">
          <header><h2>最近访问</h2><span>共 {visits} 次 · 按最后浏览时间排序</span></header>
          <div className="traffic-entry traffic-head" aria-hidden>
            <span>匿名访客</span><span>最后浏览</span><span>设备</span><span>来源</span><span>最后查看</span><span>浏览</span><span>停留</span>
          </div>
          {sessions.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE).map((session, index) => (
            <div key={index} className="traffic-entry">
              <strong><span className="sr-only">匿名访客</span>#{session.visitor}</strong>
              <time>{shanghaiStamp(session.latest).slice(0, -3)}</time>
              <span>{session.device}</span>
              <span><span className="traffic-mini">来源</span>{session.source}</span>
              <span><span className="traffic-mini">最后查看</span>{pageName(session.lastPath)}</span>
              <span>{session.pages} 页</span>
              <span><span className="traffic-mini">停留</span>{formatDuration(session.stayMs)}</span>
            </div>
          ))}
          {pages > 1 && <nav aria-label="访问记录翻页">
            {page > 1 && <Link href={href + "&p=" + (page - 1) + "#records"} prefetch={false}>上一页</Link>}
            <span>第 {page} / {pages} 页</span>
            {page < pages && <Link href={href + "&p=" + (page + 1) + "#records"} prefetch={false}>下一页</Link>}
          </nav>}
        </section>
      </>}
  </>;
}

export default async function StatsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  const requested = one(params.range);
  const today = todayISO();
  const range: RangeId = requested === "custom" ? "custom" : PRESETS.find(([id]) => requested === id)?.[0] ?? "7";
  const start = one(params.from), end = one(params.to);
  const error = range !== "custom" ? "" : !isDay(start) ? "请选择有效的开始日期。" : !isDay(end) ? "请选择有效的结束日期。"
    : end < start ? "结束日期早于开始日期，请调整日期后再查看。" : end > today ? "结束日期不能晚于今天，请重新选择。" : "";
  const window = visitWindow(range, start, end, today);
  const href = "/stats?range=" + range + (range === "custom" && !error ? "&from=" + start + "&to=" + end : "");
  const pageRaw = one(params.p);
  let report;
  let message = error;
  try {
    if (!error) report = trafficReport(readVisits(), window);
  } catch {
    const issue = randomUUID();
    console.error("读取访问统计失败", { issue });
    message = "暂时无法读取访问记录，请稍后刷新。问题编号 " + issue;
  }

  const firstDay = window.start === null ? report?.trend[0]?.period.slice(0, 10) ?? ""
    : shanghaiStamp(new Date(window.start).toISOString()).slice(0, 10).replaceAll("/", "-");
  const fromValue = range === "custom" ? (isDay(start) ? start : "") : firstDay;
  const toValue = range === "custom" ? (isDay(end) ? end : "") : today;
  return (
    <main id="main-content" className="page traffic">
      <div className="traffic-heading">
        <h1 className="mark">流量看板</h1>
        <span>北京时间 · 匿名统计</span>
        <a href={BASE + (error ? "/stats" : href)} aria-label="刷新流量看板">刷新数据</a>
      </div>
      <div className="range">
        {PRESETS.map(([id, label]) => (
          <Link key={id} prefetch={false} href={"/stats?range=" + id} aria-current={range === id ? "true" : undefined}>{label}</Link>
        ))}
        <form key={href + fromValue + toValue} className="range-form" action={BASE + "/stats"} method="get">
          <input type="hidden" name="range" value="custom" />
          <input type="date" name="from" max={today} required defaultValue={fromValue} aria-label="开始日期" />
          <span>至</span>
          <input type="date" name="to" max={today} required defaultValue={toValue} aria-label="结束日期" />
          <button type="submit">查看</button>
        </form>
      </div>
      {report ? <Traffic report={report} pageRaw={pageRaw} href={href} /> : <p role="alert">{message}</p>}
      <details className="traffic-notes">
        <summary>统计方式与隐私</summary>
        <p>访客编号来自浏览器的随机标识。同一浏览器在所选时段内算一位访客，更换设备或清除浏览器数据会产生新编号。编号无法确认真实姓名。</p>
        <p>一次访问按浏览器标签页的会话计算。打开首页、日历、清单或赛事详情会计入浏览量，调整筛选、关闭详情弹窗和查看看板不重复计数。趋势图按各时段分别统计访客。</p>
        <p>平均停留和平均页数按访问次数计算。停留只累计页面可见期间已回传的时间，单次回传上限 30 分钟。横线表示尚无记录。来源和设备以该次访问在所选时段内的首条浏览为准，历史未采集的字段显示为未知。</p>
      </details>
    </main>
  );
}

import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StructuredData } from "@/components/StructuredData";
import { UpdateStatus } from "@/components/UpdateStatus";
import { eventTitle, getDeadlineMeta } from "@/lib/calendar";
import { todayISO } from "@/lib/dates";
import { placeLine } from "@/lib/present";
import { readCache } from "@/lib/store";
import { breadcrumb, directoryEvents, eventPath, guidePath, guides, itemList, pageMeta, siteName, homeUrl, siteUrl } from "@/lib/search";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ topic?: string[] }> };

const load = cache((slug: string) => {
  const guide = guides.find(g => g.slug === slug);
  if (!guide) notFound();
  const data = readCache(), today = todayISO();
  const events = directoryEvents(data.events, today, guide.slug);
  const path = guidePath(slug);
  return { data, events, today, path, guide };
});

export async function generateMetadata({ params }: Props) {
  const { events, guide, path } = load((await params).topic?.join("/") ?? "");
  return pageMeta(path, guide.title + "｜" + siteName, guide.intro, undefined, events.length > 0);
}

export default async function Directory({ params }: Props) {
  const { data, events, today, guide, path } = load((await params).topic?.join("/") ?? "");
  const trail: [string, string][] = [[siteName, ""], ["赛事目录", "/events"]];
  if (guide.slug) trail.push([guide.title, path]);
  return <main id="main-content" className="catalog discovery-wrap">
    <StructuredData graph={[
      { "@type": "CollectionPage", name: guide.title, description: guide.intro, url: siteUrl + path, inLanguage: "zh-CN",
        isPartOf: { "@id": homeUrl + "#website" }, mainEntity: itemList(events) },
      breadcrumb(trail),
    ]} />
    <h1>{guide.title} <span>{events.length} 场</span></h1>
    <p className="catalog-intro">{guide.intro}</p>
    <UpdateStatus cache={data} />
    <nav aria-label="赛事分类" className="directory-links">{guides.map(g =>
      <Link key={g.slug} href={guidePath(g.slug)} prefetch={false} aria-current={guide.slug === g.slug ? "page" : undefined}>{g.slug ? g.title : "全部赛事"}</Link>
    )}</nav>
    <ol className="catalog-list">{events.map(e => {
      const meta = getDeadlineMeta(e, today);
      const original = e.titleZh && e.titleZh !== e.title ? e.title : "";
      return <li key={e.id}>
        <Link prefetch={false} href={eventPath(e.id)}>
          <div><strong>{eventTitle(e)}</strong>{original && <span lang="und">{original}</span>}</div>
          <div>{placeLine(e)}<span>{e.sources.join(" · ")}</span></div>
          <div className={meta.kind}>{meta.date ? <><time dateTime={meta.date}>{meta.date}</time><span>{meta.label}</span></> : "截止待核实"}</div>
        </Link>
      </li>;
    })}</ol>
    {!events.length && <p>当前没有符合条件的赛事。<Link href="/">回到首页查看全部方向</Link></p>}
    <section aria-labelledby="guide-faq" className="catalog-notes">
      <h2 id="guide-faq">如何判断还能不能报名？</h2>
      <p>“报名截止”指报名的最后日期。“作品提交截止”指交作品的最后日期，报名可能更早结束。显示“截止待核实”时，请点开赛事，前往来源原文确认。</p>
      <h2>这里的赛事信息来自哪里？</h2>
      <p>我们整理主办方及赛事平台的公开信息，合并重复条目。目录只列出有可核实日期或简介的赛事。日期与资格以主办方最新公告为准，本站不代办报名。</p>
      <Link href="/">按兴趣查找黑客松 →</Link>
    </section>
  </main>;
}

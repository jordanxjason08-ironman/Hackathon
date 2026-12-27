import { english, englishTitle, englishPlace, localPath } from "@/lib/english";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StructuredData } from "@/components/StructuredData";
import { UpdateStatus } from "@/components/UpdateStatus";
import { eventTitle, getDeadlineMeta } from "@/lib/calendar";
import { todayISO } from "@/lib/dates";
import { placeLine } from "@/lib/present";
import { readCache } from "@/lib/store";
import {
  breadcrumb,
  directoryEvents,
  eventPath,
  guidePath,
  localizedGuides,
  itemList,
  pageMeta,
  siteCopy,
  siteUrl,
} from "@/lib/search";

export type Props = { params: Promise<{ topic?: string[] }> };

const load = cache((slug: string, en: boolean) => {
  const guides = localizedGuides(en);
  const guide = guides.find((g) => g.slug === slug);
  if (!guide) notFound();
  const data = readCache(),
    today = todayISO();
  const events = directoryEvents(data.events, today, guide.slug);
  const path = guidePath(slug);
  return { data, events, today, path, guide, guides, copy: siteCopy(en) };
});

export async function metadataFor({ params }: Props, en: boolean) {
  const { events, guide, path, copy } = load((await params).topic?.join("/") ?? "", en);
  return pageMeta(path, guide.title + (en ? " | " : "｜") + copy.name, guide.intro, undefined, events.length > 0, en);
}

export async function Directory({ params, en }: Props & { en: boolean }) {
  const { data, events, today, guide, path, guides, copy } = load((await params).topic?.join("/") ?? "", en);
  const link = (url: string) => localPath(url, en);
  const trail: [string, string][] = [
    [copy.name, en ? "/en" : ""],
    [en ? "Directory" : "赛事目录", link("/events")],
  ];
  if (guide.slug) trail.push([guide.title, link(path)]);
  const registration = directoryEvents(events, today, "registration");
  const submission = events.filter((e) => getDeadlineMeta(e, today).status === "open" && e.deadlineKind === "submission");
  const first = registration[0];
  const dataUrl = siteUrl + link("/events.json");
  return (
    <main id="main-content" className="catalog discovery-wrap">
      <StructuredData
        graph={[
          {
            "@type": "CollectionPage",
            name: guide.title,
            description: guide.intro,
            url: siteUrl + link(path),
            inLanguage: copy.lang,
            isPartOf: { "@id": copy.root + "#website" },
            mainEntity: itemList(events, en),
          },
          breadcrumb(trail),
          ...(!guide.slug && events.length
            ? [
                {
                  "@type": "Dataset",
                  name: guide.title,
                  description: guide.intro,
                  inLanguage: copy.lang,
                  url: siteUrl + link(path),
                  isAccessibleForFree: true,
                  distribution: { "@type": "DataDownload", contentUrl: dataUrl, encodingFormat: "application/json" },
                },
              ]
            : []),
        ]}
      />
      <h1>
        {guide.title}{" "}
        <span>
          {events.length}
          {en ? " events" : " 场"}
        </span>
      </h1>
      <p className="catalog-intro">{guide.intro}</p>
      {!!events.length && (
        <p className="catalog-summary">
          {en
            ? `As of ${today}, ${registration.length} listings have a registration deadline today or later and ${submission.length} have a project deadline.`
            : `截至 ${today}，有 ${registration.length} 场明确标注了今天或以后的报名截止日，另有 ${submission.length} 场标注了作品提交截止日。`}
          {first && (
            <>
              {" "}
              {en ? "Next registration deadline" : "最近的报名截止日"} {first.deadline} ·{" "}
              <Link href={link(eventPath(first.id))} prefetch={false}>
                {en ? englishTitle(first) : eventTitle(first)}
              </Link>
            </>
          )}
        </p>
      )}
      <UpdateStatus en={en} cache={data} />
      <nav aria-label={en ? "Topics" : "赛事分类"} className="directory-links">
        {guides.map((g) => (
          <Link
            key={g.slug}
            href={link(guidePath(g.slug))}
            prefetch={false}
            aria-current={guide.slug === g.slug ? "page" : undefined}
          >
            {g.slug ? g.title : en ? "All events" : "全部赛事"}
          </Link>
        ))}
      </nav>
      <ol className="catalog-list">
        {events.map((e) => {
          const meta = getDeadlineMeta(e, today);
          const title = en ? englishTitle(e) : eventTitle(e);
          const original = title !== e.title ? e.title : "";
          return (
            <li key={e.id}>
              <Link prefetch={false} href={link(eventPath(e.id))}>
                <div>
                  <strong>{title}</strong>
                  {original && <span lang="und">{original}</span>}
                </div>
                <div>
                  {en ? englishPlace(e) : placeLine(e)}
                  <span>{e.sources.map((s) => (en ? english(s) : s)).join(" · ")}</span>
                </div>
                <div className={meta.kind}>
                  {meta.date ? (
                    <>
                      <time dateTime={meta.date}>{meta.date}</time>
                      <span>{en ? english(meta.label) : meta.label}</span>
                    </>
                  ) : en ? (
                    "Unconfirmed"
                  ) : (
                    "截止待核实"
                  )}
                </div>
              </Link>
            </li>
          );
        })}
      </ol>
      {!events.length && (
        <p>
          {en ? "No current matches. " : "当前没有符合条件的赛事。"}
          <Link href={link("/")}>{en ? "Explore all topics" : "回到首页查看全部方向"}</Link>
        </p>
      )}
      <section aria-labelledby="guide-faq" className="catalog-notes">
        {en ? (
          <>
            <h2 id="guide-faq">Can I still register?</h2>
            <p>
              Registration is the last day to sign up. Submission is the last day to turn in a project. A submission
              deadline can fall after signups close. When the date is unconfirmed, open the official page to check.
            </p>
            <h2>Where do these listings come from?</h2>
            <p>
              We combine public organizer and event platform listings, merge duplicates and include entries with dates or
              a description. Check the original source for eligibility and local time. Registration takes place on the
              organizer’s site.
            </p>
            <Link href="/en">Explore events by topic →</Link>
          </>
        ) : (
          <>
            <h2 id="guide-faq">如何判断还能不能报名？</h2>
            <p>
              “报名截止”指报名的最后日期。“作品提交截止”指交作品的最后日期，报名可能更早结束。显示“截止待核实”时，请点开赛事，前往来源原文确认。
            </p>
            <h2>这里的赛事信息来自哪里？</h2>
            <p>
              我们整理主办方及赛事平台的公开信息，合并重复条目。目录只列出有可核实日期或简介的赛事。日期与资格以主办方最新公告为准，本站不代办报名。
            </p>
            <Link href="/">按兴趣查找黑客松 →</Link>
          </>
        )}
        <p>
          <a href={(process.env.NEXT_PUBLIC_BASE_PATH || "") + link("/events.json")}>
            {en ? "Event data (JSON)" : "赛事数据（JSON）"}
          </a>{" "}
          ·{" "}
          <a href={(process.env.NEXT_PUBLIC_BASE_PATH || "") + link("/feed.xml")}>
            {en ? "Subscribe via RSS" : "订阅 RSS"}
          </a>
        </p>
      </section>
    </main>
  );
}

import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BackLink } from "@/components/BackLink";
import { EventDetails } from "@/components/EventDetails";
import { StructuredData } from "@/components/StructuredData";
import { readCache } from "@/lib/store";
import { shanghaiStamp, todayISO } from "@/lib/dates";
import { canIndex, detailGraph, detailMeta, localizedGuides, directoryEvents, guidePath } from "@/lib/search";

const eventForPage = cache((id: string) => {
  const { events, report, updatedAt } = readCache();
  const event = events.find((item) => item.id === id);
  const corrected = report.find((row) => row.refreshedAt && event?.sources.includes(row.source));
  return { event, updatedAt: corrected?.refreshedAt ?? updatedAt, today: todayISO() };
});
export type Props = { params: Promise<{ id: string }> };

export async function metadataFor({ params }: Props, en: boolean): Promise<Metadata> {
  const { event, today } = eventForPage((await params).id);
  return event
    ? detailMeta(event, today, en)
    : { title: en ? "Event not found | Hackathon Calendar" : "赛事未找到 · 黑客松日历", robots: { index: false } };
}

export async function EventPage({ params, en }: Props & { en: boolean }) {
  const { event, updatedAt, today } = eventForPage((await params).id);
  if (!event) notFound();
  const topics = localizedGuides(en).filter((g) => g.slug && directoryEvents([event], today, g.slug).length);
  return (
    <main className="event-page" id="main-content">
      {canIndex(event, today) ? <StructuredData graph={detailGraph(event, today, en, updatedAt)} /> : null}
      <div className="event-links">
        <BackLink />
        <Link href={en ? "/en/events" : "/events"} prefetch={false}>
          {en ? "Directory" : "赛事目录"}
        </Link>
      </div>
      <EventDetails event={event} today={today} variant="page" />
      {updatedAt && (
        <p className="event-stamp">
          {en ? "Listing updated " : "赛事信息更新于 "}
          <time dateTime={updatedAt}>{shanghaiStamp(updatedAt)}</time>
          {en ? " (UTC+8)" : "（北京时间）"}
        </p>
      )}
      {!!topics.length && (
        <nav className="directory-links" aria-label={en ? "Related topics" : "相关专题"}>
          {topics.map((g) => (
            <Link key={g.slug} prefetch={false} href={(en ? "/en" : "") + guidePath(g.slug)}>
              {g.title}
            </Link>
          ))}
        </nav>
      )}
    </main>
  );
}

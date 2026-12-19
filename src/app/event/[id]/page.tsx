import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { BackLink } from "@/components/BackLink";
import { EventDetails } from "@/components/EventDetails";
import { StructuredData } from "@/components/StructuredData";
import { readCache } from "@/lib/store";
import { shanghaiStamp, todayISO } from "@/lib/dates";
import { canIndex, detailGraph, detailMeta } from "@/lib/search";

export const dynamic = "force-dynamic";
const eventForPage = cache((id: string) => {
  const { events, report, updatedAt } = readCache();
  const event = events.find(item => item.id === id);
  const corrected = report.find(row => row.refreshedAt && event?.sources.includes(row.source));
  return { event, updatedAt: corrected?.refreshedAt ?? updatedAt, today: todayISO() };
});
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { event, today } = eventForPage((await params).id);
  return event ? detailMeta(event, today) : { title: "赛事未找到 · 黑客松日历", robots: { index: false } };
}

export default async function EventPage({ params }: Props) {
  const { event, updatedAt, today } = eventForPage((await params).id);
  if (!event) notFound();
  return (
    <main className="event-page" id="main-content">
      {canIndex(event, today) ? <StructuredData graph={detailGraph(event, today)} /> : null}
      <div className="event-links"><BackLink /><Link href="/events" prefetch={false}>赛事目录</Link></div>
      <EventDetails event={event} today={today} variant="page" />
      {updatedAt && <p className="event-stamp">赛事信息更新于 <time dateTime={updatedAt}>{shanghaiStamp(updatedAt)}</time>（北京时间）</p>}
    </main>
  );
}

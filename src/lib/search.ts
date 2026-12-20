import type { Metadata } from "next";
import { compareCalendarEvents, eventTitle, getDeadlineMeta, isCalendarDay, isExpiredEvent, isHiddenCountry, safeEventUrl } from "./calendar";
import { getEventCover } from "./covers";
import { displayTitle, placeLine } from "./present";
import type { EventItem } from "./types";

export const siteName = "黑客松日历";
export const siteUrl = (process.env.HACKATHON_SITE_URL || "https://hackathon.51winwin.com").replace(/\/+$/, "");
export const homeUrl = new URL(siteUrl).href;
export const homeTitle = "黑客松日历｜国内黑客松、全球线上赛事与报名截止日期";
export const homeDescription = "用中文查找国内和全球线上黑客松。按 AI、硬件、开源等方向筛选，查看报名截止日、作品提交时间、举办地点和官方报名入口。免费使用，无需注册。";
export const eventPath = (id: string) => "/event/" + encodeURIComponent(id);

export const guides = [
  { slug: "", title: "黑客松赛事目录", intro: "按截止日期排列。报名和作品提交各自标注，缺少明确日期的赛事排在最后。" },
  { slug: "china", title: "国内黑客松", intro: "查找国内的黑客松和创新大赛。留意举办城市、线上参与方式和主办方给出的报名截止日。" },
  { slug: "online", title: "全球线上黑客松", intro: "这些国际赛事支持线上参赛。跨时区提交作品前，请到主办方页面核实具体时刻和参赛资格。" },
  { slug: "ai", title: "AI 黑客松与人工智能大赛", intro: "汇总人工智能、智能体和机器学习相关赛事。详情页提供主办方和参赛规则入口。" },
  { slug: "registration", title: "报名截止日历", intro: "仅列出有明确报名截止日期且日期未过的赛事。当天截止的赛事仍会显示，请核对主办方公布的具体时间和剩余名额。" },
] as const;

export const guidePath = (slug: string) => slug ? "/events/" + slug : "/events";

export function canIndex(event: EventItem, today: string) {
  if (!eventTitle(event) || isHiddenCountry(event.country) || isExpiredEvent(event, today)) return false;
  // A bare title and an unverified link do not constitute a dated listing.
  return [event.start, event.end, event.deadline].some(isCalendarDay) || event.summary.trim().length > 20;
}

export function directoryEvents(events: EventItem[], today: string, slug = "") {
  return events.filter(event => {
    if (!canIndex(event, today)) return false;
    switch (slug) {
      case "china": return event.region === "china";
      case "online": return event.format === "online" && event.region === "international";
      case "ai": return event.sectors.includes("AI");
      case "registration": return event.deadlineKind === "registration" && getDeadlineMeta(event, today).status === "open";
      default: return slug === "";
    }
  }).sort(compareCalendarEvents);
}

export function eventImage(event: EventItem) {
  const src = getEventCover(event)?.src;
  if (src?.startsWith("/")) return siteUrl + src;
  return src?.startsWith("https://") ? src : undefined;
}

export function cutoff(event: EventItem, today: string) {
  const meta = getDeadlineMeta(event, today);
  return meta.date ? meta.label + " " + meta.date : "截止待核实";
}

export function description(event: EventItem, today: string) {
  const name = eventTitle(event);
  const summary = event.summary.replace(/^(活动|项目)简介\s*/, "").replace(/\s+/g, " ").trim();
  const by = event.organizer ? "主办方为" + event.organizer : "";
  const timing = isCalendarDay(event.start) ? (event.sources.includes("Devpost") && event.deadlineKind === "submission" ? "作品提交开始 " : "开始日期 ") + event.start : "";
  const facts = [name, placeLine(event), cutoff(event, today), timing, by].filter(Boolean).join("，");
  const more = summary && summary !== name ? summary : "查看参赛条件及官方入口，具体安排以主办方公告为准。";
  const full = (facts + "。" + more).replace(/\s+/g, " ");
  return full.length <= 155 ? full : Array.from(full).slice(0, 151).join("") + "…";
}

export function pageMeta(path: string, title: string, description: string, image?: string, index = true): Metadata {
  const url = path ? siteUrl + path : homeUrl;
  const poster = image || siteUrl + "/share.png";
  return {
    title, description,
    alternates: { canonical: url },
    robots: index ? { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 } : { index: false, follow: true },
    openGraph: { type: "website", url, title, description, siteName, locale: "zh_CN", images: [{ url: poster, alt: image ? title : siteName }] },
    twitter: { card: "summary_large_image", title, description, images: [poster] },
  };
}

export function detailMeta(event: EventItem, today: string) {
  const title = [eventTitle(event), cutoff(event, today), siteName].join("｜");
  return pageMeta(eventPath(event.id), title, description(event, today), eventImage(event), canIndex(event, today));
}

export function breadcrumb(entries: [string, string][]) {
  return {
    "@type": "BreadcrumbList", itemListElement: entries.map(([name, path], index) => ({
      "@type": "ListItem", position: index + 1, name, item: path ? siteUrl + path : homeUrl,
    })),
  };
}

export function itemList(events: EventItem[]) {
  return { "@type": "ItemList", numberOfItems: events.length,
    itemListElement: events.map((e, i) => ({ "@type": "ListItem", position: i + 1, name: eventTitle(e), url: siteUrl + eventPath(e.id) })) };
}

export function detailGraph(event: EventItem, today: string) {
  const path = eventPath(event.id), url = siteUrl + path;
  const name = eventTitle(event), original = displayTitle(event.title);
  const source = safeEventUrl(event.url) || undefined;
  const info = { name, alternateName: original !== name ? original : undefined, description: description(event, today), image: eventImage(event), url };
  const page = { "@type": "WebPage", ...info, inLanguage: "zh-CN", citation: source, isPartOf: { "@id": homeUrl + "#website" } };
  const trail = breadcrumb([[siteName, ""], ["赛事目录", "/events"], [name, path]]);
  // Only describe a physical Event when the source gives a date and a location.
  // Submission periods, application windows and unverified dates are not start dates.
  const locality = event.city.trim();
  if (!isCalendarDay(event.start) || event.format === "online" || !locality || /线上|待定|未注明|^online$|^tbd$/i.test(locality)
      || event.sources.includes("Devpost") && event.deadlineKind === "submission") return [page, trail];
  const country = ["", "未注明", "线上"].includes(event.country) ? undefined : event.country;
  const entity = {
    "@type": "Event", "@id": url + "#event", ...info, startDate: event.start,
    endDate: isCalendarDay(event.end) && event.end >= event.start ? event.end : undefined,
    location: { "@type": "Place", name: locality, address: { "@type": "PostalAddress", addressLocality: locality, addressCountry: country } },
    organizer: event.organizer ? { "@type": "Organization", name: event.organizer } : undefined,
    sameAs: source,
  };
  return [{ ...page, mainEntity: { "@id": entity["@id"] } }, entity, trail];
}

export function serializeGraph(graph: unknown[]) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

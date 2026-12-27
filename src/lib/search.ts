import { english, englishPlace, englishSummary, englishTitle, localPath } from "./english";
import type { Metadata } from "next";
import {
  compareCalendarEvents,
  eventTitle,
  getDeadlineMeta,
  isCalendarDay,
  isExpiredEvent,
  isHiddenCountry,
  safeEventUrl,
} from "./calendar";
import { getEventCover } from "./covers";
import { displayTitle, placeLine } from "./present";
import type { EventItem } from "./types";

export const siteName = "黑客松日历";
export const siteUrl = (process.env.HACKATHON_SITE_URL || "https://hackathon.51winwin.com").replace(/\/+$/, "");
export const homeUrl = new URL(siteUrl).href;
export const homeTitle = "黑客松日历｜国内黑客松、全球线上赛事与报名截止日期";
export const homeDescription =
  "用中文查找国内和全球线上黑客松。按 AI、硬件、开源等方向筛选，查看报名截止日、作品提交时间、举办地点和官方报名入口。免费使用，无需注册。";
export function siteCopy(en: boolean) {
  return en
    ? {
        name: "Hackathon Calendar",
        title: "Hackathon Calendar | Hackathons in China and Online Worldwide",
        description:
          "Find hackathons in China and online worldwide. Compare registration and project deadlines, filter by topic and open the official rules. Free, no account required.",
        lang: "en",
        root: siteUrl + "/en",
      }
    : { name: siteName, title: homeTitle, description: homeDescription, lang: "zh-CN", root: homeUrl };
}

export function languages(path: string) {
  const zh = !path || path === "/" ? homeUrl : siteUrl + path;
  return { "zh-CN": zh, en: siteUrl + localPath(path, true), "x-default": zh };
}

export const eventPath = (id: string) => "/event/" + encodeURIComponent(id);

export const guides = [
  { slug: "", title: "黑客松赛事目录", intro: "按截止日期排列。报名和作品提交各自标注，缺少明确日期的赛事排在最后。" },
  {
    slug: "china",
    title: "国内黑客松",
    intro: "查找国内的黑客松和创新大赛。留意举办城市、线上参与方式和主办方给出的报名截止日。",
  },
  {
    slug: "online",
    title: "全球线上黑客松",
    intro: "这些国际赛事支持线上参赛。跨时区提交作品前，请到主办方页面核实具体时刻和参赛资格。",
  },
  {
    slug: "ai",
    title: "AI 黑客松与人工智能大赛",
    intro: "汇总人工智能、智能体和机器学习相关赛事。详情页提供主办方和参赛规则入口。",
  },
  {
    slug: "students",
    title: "学生黑客松与校园赛事",
    intro:
      "按学生主题整理。先核实年级、在读身份和跨校组队限制，再确认是否需要导师或监护人同意。学生主题不代表所有年龄都能报名。",
  },
  {
    slug: "hardware",
    title: "硬件黑客松与原型挑战",
    intro: "查找硬件相关赛事。准备原型前，先核实设备是否由现场提供、是否需要自带开发板，以及远程队伍能否用演示视频交付。",
  },
  {
    slug: "web3",
    title: "Web3 与区块链黑客松",
    intro: "按 Web3 方向查找黑客松。先核实赛道要求使用的网络、项目开源条件和演示方式，再安排合约部署和作品提交。",
  },
  {
    slug: "registration",
    title: "报名截止日历",
    intro: "仅列出有明确报名截止日期且日期未过的赛事。当天截止的赛事仍会显示，请核对主办方公布的具体时间和剩余名额。",
  },
] as const;

const guideCopy: Record<string, [string, string]> = {
  "": [
    "Hackathon directory",
    "Compare events by deadline. Registration and project submission have separate labels. Listings without a confirmed deadline appear last.",
  ],
  china: [
    "Hackathons in China",
    "Explore hackathons and innovation challenges in China. Check the host city, participation format and registration deadline before planning travel.",
  ],
  online: [
    "Online hackathons worldwide",
    "Find international events you can join online. Check time zones, eligibility and submission rules with the organizer before you start.",
  ],
  ai: [
    "AI hackathons and machine learning challenges",
    "Browse AI, agent and machine learning competitions. Each listing links to its source for the challenge brief and entry rules.",
  ],
  students: [
    "Student hackathons and campus events",
    "Check enrollment, grade level, cross-school team rules and any consent requirements. A student tag alone does not establish eligibility.",
  ],
  hardware: [
    "Hardware hackathons and prototype challenges",
    "Check which equipment is supplied, whether to bring a development board and whether remote teams can submit a demo video.",
  ],
  web3: [
    "Web3 and blockchain hackathons",
    "Compare blockchain events. Check required networks, source code rules and demo requirements before you schedule deployment and submission.",
  ],
  registration: [
    "Hackathon registration deadlines",
    "Only events with a known registration deadline today or later are listed. Check the exact time and remaining places on the official site.",
  ],
};

export function localizedGuides(en: boolean) {
  return guides.map((g) => (en ? { slug: g.slug, title: guideCopy[g.slug][0], intro: guideCopy[g.slug][1] } : g));
}

export const guidePath = (slug: string) => (slug ? "/events/" + slug : "/events");

export function canIndex(event: EventItem, today: string) {
  if (!eventTitle(event) || isHiddenCountry(event.country) || isExpiredEvent(event, today)) return false;
  // A bare title and an unverified link do not constitute a dated listing.
  return [event.start, event.end, event.deadline].some(isCalendarDay) || event.summary.trim().length > 20;
}

export function directoryEvents(events: EventItem[], today: string, slug = "") {
  return events
    .filter((event) => {
      if (!canIndex(event, today)) return false;
      switch (slug) {
        case "china":
          return event.region === "china";
        case "online":
          return event.format === "online" && event.region === "international";
        case "students":
          return event.sectors.includes("学生");
        case "hardware":
          return event.sectors.includes("硬件");
        case "web3":
          return event.sectors.includes("Web3");
        case "ai":
          return event.sectors.includes("AI");
        case "registration":
          return event.deadlineKind === "registration" && getDeadlineMeta(event, today).status === "open";
        default:
          return slug === "";
      }
    })
    .sort(compareCalendarEvents);
}

export function eventImage(event: EventItem) {
  const src = getEventCover(event)?.src;
  if (src?.startsWith("/")) return siteUrl + src;
  return src?.startsWith("https://") ? src : undefined;
}

export function cutoff(event: EventItem, today: string, en = false) {
  const meta = getDeadlineMeta(event, today);
  if (en) return meta.date ? english(meta.label) + " " + meta.date : "Deadline unconfirmed";
  return meta.date ? meta.label + " " + meta.date : "截止待核实";
}

export function description(event: EventItem, today: string, en = false) {
  if (en) {
    const facts = [englishTitle(event), englishPlace(event), cutoff(event, today, true), english(event.organizer)]
      .filter(Boolean)
      .join(" · ");
    const text = (facts + ". " + (englishSummary(event) || "See the official page for rules and eligibility.")).replace(
      /\s+/g,
      " ",
    );
    return text.length > 165
      ? Array.from(text)
          .slice(0, 161)
          .join("")
          .replace(/\s+\S*$/, "") + "…"
      : text;
  }
  const name = eventTitle(event);
  const summary = event.summary
    .replace(/^(活动|项目)简介\s*/, "")
    .replace(/\s+/g, " ")
    .trim();
  const by = event.organizer ? "主办方为" + event.organizer : "";
  const timing = isCalendarDay(event.start)
    ? (event.sources.includes("Devpost") && event.deadlineKind === "submission" ? "作品提交开始 " : "开始日期 ") +
      event.start
    : "";
  const facts = [name, placeLine(event), cutoff(event, today), timing, by].filter(Boolean).join("，");
  const more = summary && summary !== name ? summary : "查看参赛条件及官方入口，具体安排以主办方公告为准。";
  const full = (facts + "。" + more).replace(/\s+/g, " ");
  return full.length <= 155 ? full : Array.from(full).slice(0, 151).join("") + "…";
}

export function pageMeta(
  path: string,
  title: string,
  description: string,
  image?: string,
  index = true,
  en = false,
): Metadata {
  const copy = siteCopy(en);
  const url = path ? siteUrl + localPath(path, en) : copy.root;
  const poster = image || siteUrl + (en ? "/share-en.jpg" : "/share.png");
  return {
    title,
    description,
    alternates: {
      canonical: url,
      languages: languages(path),
      types: { "application/rss+xml": siteUrl + localPath("/feed.xml", en) },
    },
    robots: index
      ? { index: true, follow: true, "max-image-preview": "large", "max-snippet": -1 }
      : { index: false, follow: true },
    openGraph: {
      type: "website",
      url,
      title,
      description,
      siteName: copy.name,
      locale: en ? "en_US" : "zh_CN",
      alternateLocale: en ? "zh_CN" : "en_US",
      images: [{ url: poster, alt: image ? title : copy.name }],
    },
    twitter: { card: "summary_large_image", title, description, images: [poster] },
  };
}

export function detailMeta(event: EventItem, today: string, en = false) {
  const title = en
    ? [englishTitle(event), cutoff(event, today, true), siteCopy(true).name].join(" | ")
    : [eventTitle(event), cutoff(event, today), siteName].join("｜");
  return pageMeta(
    eventPath(event.id),
    title,
    description(event, today, en),
    eventImage(event),
    canIndex(event, today),
    en,
  );
}

export function breadcrumb(entries: [string, string][]) {
  return {
    "@type": "BreadcrumbList",
    itemListElement: entries.map(([name, path], index) => ({
      "@type": "ListItem",
      position: index + 1,
      name,
      item: path ? siteUrl + path : homeUrl,
    })),
  };
}

export function itemList(events: EventItem[], en = false) {
  return {
    "@type": "ItemList",
    numberOfItems: events.length,
    itemListElement: events.map((e, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: en ? englishTitle(e) : eventTitle(e),
      url: siteUrl + localPath(eventPath(e.id), en),
    })),
  };
}

export function detailGraph(event: EventItem, today: string, en = false, updatedAt?: string | null) {
  const copy = siteCopy(en);
  const path = localPath(eventPath(event.id), en),
    url = siteUrl + path;
  const name = en ? englishTitle(event) : eventTitle(event),
    original = displayTitle(event.title);
  const source = safeEventUrl(event.url) || undefined;
  const info = {
    name,
    alternateName: original !== name ? original : undefined,
    description: description(event, today, en),
    image: eventImage(event),
    url,
  };
  const page = {
    "@type": "WebPage",
    ...info,
    inLanguage: copy.lang,
    dateModified: updatedAt || undefined,
    citation: source,
    isPartOf: { "@id": copy.root + "#website" },
  };
  const trail = breadcrumb([
    [copy.name, en ? "/en" : ""],
    [en ? "Directory" : "赛事目录", localPath("/events", en)],
    [name, path],
  ]);
  // Only describe a physical Event when the source gives a date and a location.
  // Submission periods, application windows and unverified dates are not start dates.
  const locality = event.city.trim();
  if (
    !isCalendarDay(event.start) ||
    event.format === "online" ||
    !locality ||
    /线上|待定|未注明|^online$|^tbd$/i.test(locality) ||
    (event.sources.includes("Devpost") && event.deadlineKind === "submission")
  )
    return [page, trail];
  const country = ["", "未注明", "线上"].includes(event.country) ? undefined : event.country;
  const city = en ? english(locality) : locality;
  const entity = {
    "@type": "Event",
    "@id": url + "#event",
    ...info,
    startDate: event.start,
    endDate: isCalendarDay(event.end) && event.end >= event.start ? event.end : undefined,
    location: {
      "@type": "Place",
      name: city,
      address: {
        "@type": "PostalAddress",
        addressLocality: city,
        addressCountry: country && en ? english(country) : country,
      },
    },
    organizer: event.organizer
      ? { "@type": "Organization", name: en ? english(event.organizer) : event.organizer }
      : undefined,
    sameAs: source,
  };
  return [{ ...page, mainEntity: { "@id": entity["@id"] } }, entity, trail];
}

export function serializeGraph(graph: unknown[]) {
  return JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
}

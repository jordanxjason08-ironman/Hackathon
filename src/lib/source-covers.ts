import { DomUtils, parseDocument } from "htmlparser2";
import { isCalendarDay } from "./calendar";
import { inferFormat } from "./classify";
import { eventCoverFields } from "./covers";
import { parseEnglishRange } from "./dates";
import type { EventDraft } from "./types";

type Element = NonNullable<ReturnType<typeof DomUtils.findOne>>;

export function sourceCover(image: unknown, sourceUrl: string) {
  if (typeof image !== "string") return {};
  const fields = eventCoverFields({ coverUrl: image, url: sourceUrl });
  return fields.coverUrl?.startsWith("https://") ? fields : {};
}

function hasClass(element: Element, name: string) {
  return (element.attribs.class || "").split(/\s+/).includes(name);
}

function text(element: Element | null) {
  return element ? DomUtils.textContent(element).replace(/\s+/g, " ").trim() : "";
}

function eventUrl(href: string | undefined, base: string, path: RegExp) {
  if (!href) return null;
  try {
    const url = new URL(href, base);
    if (url.protocol !== "https:" || url.username || url.password || !path.test(url.pathname)) return null;
    return url.href;
  } catch {
    return null;
  }
}

function drivenDay(raw = ""): string | null {
  // Active cards prepend "-1" to the deadline as a sort key.
  const match = /^(?:-1)?(\d{4})(\d{2})(\d{2})$/.exec(raw);
  const day = match ? [match[1], match[2], match[3]].join("-") : null;
  return isCalendarDay(day) ? day : null;
}

export function readDrivenData(html: string): EventDraft[] {
  const sections = DomUtils.findAll(el => el.name === "section" && ["prize", "practice"].includes(el.attribs.id), parseDocument(html));
  const cards = sections.flatMap(section => DomUtils.findAll(el => hasClass(el, "panel-container"), section.children));
  const drafts: EventDraft[] = [];
  let completed = 0;
  for (const card of cards) {
    if (card.attribs["data-status_completed"] === "1" || hasClass(card, "completed-comp")) {
      completed++;
      continue;
    }
    if (card.attribs["data-status_active"] !== "1") continue;
    const heading = DomUtils.findOne(el => el.name === "h3" && hasClass(el, "panel-competition-title"), card.children);
    const link = heading && DomUtils.findOne(el => el.name === "a", heading.children);
    const title = text(link);
    const url = eventUrl(link?.attribs.href, "https://www.drivendata.org", /^\/competitions\/\d+\/[^/]+/);
    if (!url || !title) continue;
    const imageLink = DomUtils.findOne(el => el.name === "a" && hasClass(el, "image") && el.attribs.href === link?.attribs.href, card.children);
    const image = imageLink?.attribs.style?.match(/background-image\s*:\s*url\(\s*["']?([^"')\s]+)/i)?.[1];
    const deadline = drivenDay(card.attribs["data-deadline"]);
    drafts.push({
      title, url, registrationUrl: url, ...sourceCover(image, url),
      start: drivenDay(card.attribs["data-start_date"]), end: null,
      deadline, deadlineKind: deadline ? "submission" : "unknown",
      format: "online", city: "线上", country: "线上", organizer: "DrivenData",
      prize: text(DomUtils.findOne(el => hasClass(el, "prize"), card.children)),
      summary: text(DomUtils.findOne(el => hasClass(el, "row-description"), card.children)),
      hint: "data science AI competition", source: "DrivenData",
    });
  }
  // A recognized empty listing is different from a redesign or a challenge page.
  const emptyList = cards.length ? completed === cards.length : sections.length && sections.every(section =>
    DomUtils.existsOne(el => hasClass(el, "competition-list") && !text(el), section.children));
  if (!drafts.length && !emptyList) throw new Error("DrivenData 未识别到有效赛事列表");
  return drafts;
}

const LAB_ORIGIN = "https://starfieldlabs.ai";
export function readLablab(html: string): EventDraft[] {
  const drafts: EventDraft[] = [];
  const seen = new Set<string>();
  let ended = 0;
  let listings = 0;
  for (const card of DomUtils.findAll(el => el.name === "article", parseDocument(html))) {
    const slot = (name: string) => DomUtils.findOne(el => el.attribs["data-slot"] === name, card.children);
    const heading = slot("title");
    if (!heading && !slot("status-line")) continue;
    listings++;
    const link = heading && DomUtils.findOne(el => el.name === "a", heading.children);
    const title = text(link);
    // The old lablab.ai domain redirects even deep links to the generic list.
    const url = eventUrl(link?.attribs.href, LAB_ORIGIN, /^\/ai-hackathons\/[\w-]+\/?$/);
    if (!title || !url || new URL(url).origin !== LAB_ORIGIN || seen.has(url)) continue;
    const status = text(slot("status-line"));
    if (/^(ended|closed|completed|cancelled)$/i.test(status)) {
      ended++;
      continue;
    }
    if (!/^(live|open|upcoming|registration open)$/i.test(status)) continue;
    seen.add(url);
    const media = slot("media");
    const image = media && DomUtils.findOne(el => el.name === "img", media.children)?.attribs.src;
    const prize = text(DomUtils.findOne(el => hasClass(el, "text-card-prize"), card.children)).replace(/\s*✦$/, "");
    const dates = parseEnglishRange(text(slot("chip")));
    const format = inferFormat(text(slot("pill")), "");
    drafts.push({
      title, url, registrationUrl: url, ...sourceCover(image, url),
      start: dates.start, end: dates.end, deadline: null, deadlineKind: "unknown",
      format, city: format === "online" ? "线上" : "", country: format === "online" ? "线上" : "",
      organizer: "lablab.ai", prize, summary: text(slot("meta")),
      hint: "AI hackathon", source: "lablab.ai",
    });
  }
  if (!drafts.length && (!listings || listings !== ended)) throw new Error("lablab.ai 未识别到有效赛事列表");
  return drafts;
}

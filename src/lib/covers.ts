import { safeEventUrl } from "./calendar";
import eventCovers from "./event-covers.json";
import type { EventDraft, EventItem } from "./types";

export interface EventCover {
  src: string;
  sourceUrl: string;
  source: string;
}

export function isCoverKey(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{64}$/.test(value);
}

export function normalizeCoverUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  const url = safeEventUrl(trimmed.startsWith("//") ? `https:${trimmed}` : trimmed);
  if (!url) return null;
  try {
    if (/\.svgz?(?:\/|$)/i.test(decodeURIComponent(new URL(url).pathname))) return null;
    return url;
  } catch {
    return null;
  }
}

export function eventCoverFields(event: Pick<EventDraft, "coverUrl" | "coverSourceUrl" | "url">): Pick<EventDraft, "coverUrl" | "coverSourceUrl"> {
  const coverUrl = normalizeCoverUrl(event.coverUrl);
  if (!coverUrl) return {};
  // Older caches may contain Devpost's shared placeholder instead of artwork.
  const image = new URL(coverUrl);
  if (image.hostname === "assets.devpost.com" && image.pathname.startsWith("/assets/defaults/thumbnail-placeholder")) return {};
  return { coverUrl, coverSourceUrl: safeEventUrl(event.coverSourceUrl) || safeEventUrl(event.url) || coverUrl };
}

const indexedCovers: Readonly<Record<string, EventCover>> = eventCovers;

export function getEventCoverCandidates(event: EventItem): EventCover[] {
  const covers: EventCover[] = [];
  const { coverUrl, coverSourceUrl } = eventCoverFields(event);
  if (coverUrl && coverSourceUrl) {
    const hostname = new URL(coverSourceUrl).hostname;
    const source = /(^|\.)devpost\.com$/i.test(hostname) ? "Devpost"
      : /(^|\.)hackertrip\.(space|cn)$/i.test(hostname) ? "HackerTrip"
      : /(^|\.)mlh\.(?:com|io)$/i.test(hostname) ? "MLH"
      : /(^|\.)dorahacks\.io$/i.test(hostname) ? "DoraHacks"
      : hostname === "lbsai.amap.com" ? "高德开放平台"
      : hostname === "flagos.io" ? "FlagOS"
      : event.sources.join(" / ") || hostname;
    const credit = { sourceUrl: coverSourceUrl, source };
    if (isCoverKey(event.coverKey)) covers.push({ src: "/api/covers/" + event.coverKey, ...credit });
    covers.push({ src: coverUrl, ...credit });
  }
  if (Object.hasOwn(indexedCovers, event.id)) covers.push(indexedCovers[event.id]);
  return covers;
}

export function getEventCover(event: EventItem): EventCover | null {
  return getEventCoverCandidates(event)[0] ?? null;
}

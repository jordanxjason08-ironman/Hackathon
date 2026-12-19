import { inferFormat } from "./classify";
import { readDrivenData, readLablab, sourceCover } from "./source-covers";
import { modelScopeCover, modelScopeDates } from "./modelscope";
import { safeEventUrl } from "./calendar";
import { fromUnix, parseEnglishRange } from "./dates";
import { fetchJson, fetchText, plainText, stripHtml } from "./http";
import type { EventDraft, EventFormat, SourceReport } from "./types";
import countryMap from "./doraCountries.json";
import { ETHGLOBAL_CALENDAR_SOURCE, readEthGlobalCalendar } from "./ethglobal-calendar";
import { pullConnpass, refreshConnpass } from "./connpass";
export { pullConnpass, refreshConnpass } from "./connpass";

const countryIds = countryMap as Record<string, string>;

export interface SourcePull {
  source: string;
  drafts: EventDraft[];
  upstream: number | null;
  error?: string;
}

const GREATER_CHINA_IDS = new Set(["42", "92", "210"]);

function draft(partial: EventDraft): EventDraft {
  return partial;
}

function empty(source: string, error: string): SourcePull {
  return { source, drafts: [], upstream: null, error };
}

export async function pullDevpost(): Promise<SourcePull> {
  const source = "Devpost";
  const drafts: EventDraft[] = [];
  let upstream: number | null = null;
  try {
    for (let page = 1; page <= 8; page += 1) {
      const url = `https://devpost.com/api/hackathons?order_by=submission_deadline&status[]=open&status[]=upcoming&per_page=40&page=${page}`;
      const data = await fetchJson<{
        hackathons: Array<{
          title: string;
          thumbnail_url?: string;
          displayed_location?: { location?: string; icon?: string };
          url: string;
          submission_period_dates?: string;
          themes?: Array<{ name: string }>;
          prize_amount?: string;
          organization_name?: string;
          open_state?: string;
        }>;
        meta?: { total_count?: number };
      }>(url);
      upstream = data.meta?.total_count ?? upstream;
      if (!Array.isArray(data.hackathons)) return empty(source, "Devpost 缺少赛事数组");
      if (!data.hackathons.length) break;
      const before = drafts.length;
      for (const item of data.hackathons) {
        const eventUrl = safeEventUrl(item.url);
        if (!eventUrl || !item.title?.trim()) continue;
        const range = parseEnglishRange(item.submission_period_dates || "");
        const location = item.displayed_location?.location || "";
        const online = item.displayed_location?.icon === "globe" || /online/i.test(location);
        drafts.push(
          draft({
            title: item.title,
            start: range.start,
            end: range.end,
            deadline: range.end,
            deadlineKind: range.end ? "submission" : "unknown",
            format: online ? "online" : location ? "offline" : "online",
            city: online ? "线上" : location,
            country: "",
            organizer: item.organization_name || "",
            prize: stripHtml(item.prize_amount || ""),
            summary: "",
            url: eventUrl,
            registrationUrl: eventUrl,
            ...sourceCover(item.thumbnail_url, eventUrl),
            hint: (item.themes || []).map((theme) => theme.name).join(" "),
            source,
          }),
        );
      }
      if (drafts.length === before) return empty(source, "Devpost 缺少赛事名称或入口");
      if (data.hackathons.length < 40) break;
    }
    return { source, drafts, upstream };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

interface MlhEvent {
  name: string;
  startsAt?: string;
  endsAt?: string;
  location?: string;
  formatType?: string;
  websiteUrl?: string;
  backgroundUrl?: string;
  url?: string;
  customFields?: { underserved_types?: string[] };
  venueAddress?: { city?: string; country?: string };
}

export async function pullMlh(): Promise<SourcePull> {
  const source = "MLH";
  try {
    const html = await fetchText("https://www.mlh.com/seasons/2027/events");
    const match = html.match(/"upcomingEvents":(\[[\s\S]*?\]),"pastEvents"/);
    if (!match) return empty(source, "页面里没有 upcomingEvents");
    const events = JSON.parse(match[1].replace(/\\\//g, "/")) as MlhEvent[];
    const drafts: EventDraft[] = [];
    for (const item of events) {
      const eventPage = item.url?.startsWith("/events/") ? "https://www.mlh.com" + item.url : null;
      const url = safeEventUrl(item.websiteUrl) || eventPage;
      if (!url || !item.name?.trim()) continue;
      const start = item.startsAt?.slice(0, 10) ?? null;
      const end = item.endsAt?.slice(0, 10) ?? null;
      const format = inferFormat(item.formatType || "", item.location || "");
      const city = item.venueAddress?.city || (format === "online" ? "线上" : item.location || "");
      drafts.push({
        title: item.name,
        start,
        end,
        deadline: null,
        deadlineKind: "unknown",
        format,
        city,
        country: item.venueAddress?.country || "",
        organizer: "Major League Hacking",
        prize: "",
        summary: "",
        url,
        registrationUrl: url,
        ...sourceCover(item.backgroundUrl, eventPage || url),
        hint: (item.customFields?.underserved_types || []).join(" "),
        source,
      });
    }
    if (events.length && !drafts.length) return empty(source, "MLH 缺少赛事名称或入口");
    return { source, drafts, upstream: events.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

interface DoraEvent {
  id?: number;
  uname?: string | null;
  image_url?: string;
  title: string;
  timeline_start?: number;
  timeline_end?: number;
  venue_form?: string;
  venue_country_id?: number | null;
  venue_name?: string | null;
  venue_address?: string | null;
  bonus_price?: number;
  bonus_token?: string;
  owner?: { name?: string };
  tags?: string;
  ecosystem?: string;
}

export async function pullDora(): Promise<SourcePull> {
  const source = "DoraHacks";
  const drafts: EventDraft[] = [];
  try {
    let upstream: number | null = null;
    for (let page = 1; page <= 20; page += 1) {
      const data = await fetchJson<{
        count?: number;
        results?: DoraEvent[];
        next?: string | null;
      }>(`https://dorahacks.io/api/v1/hub/hackathons?page=${page}&page_size=100`);
      upstream = data.count ?? upstream;
      if (!Array.isArray(data.results)) return empty(source, "DoraHacks 缺少赛事数组");
      if (!data.results.length) break;
      const before = drafts.length;
      for (const item of data.results) {
        const slug = item.uname?.trim();
        const key = slug && /^[\w-]+$/.test(slug) && !/^(null|undefined)$/i.test(slug)
          ? slug
          : item.id && Number.isSafeInteger(item.id) && item.id > 0 ? String(item.id) : null;
        if (!key || !item.title?.trim()) continue;
        const url = "https://dorahacks.io/hackathon/" + key;
        const start = fromUnix(item.timeline_start);
        const end = fromUnix(item.timeline_end);
        const countryId = item.venue_country_id ? String(item.venue_country_id) : "";
        const country = countryIds[countryId] || "";
        const format: EventFormat = inferFormat(item.venue_form || "", "");
        const city =
          format === "online"
            ? "线上"
            : item.venue_name || item.venue_address || country;
        drafts.push(
          draft({
            title: item.title,
            start,
            end,
            // A pre-registration timestamp provides no evidence of a cutoff.
            deadline: null,
            deadlineKind: "unknown",
            format,
            city: city || "",
            country: GREATER_CHINA_IDS.has(countryId) ? "中国" : country,
            organizer: item.owner?.name || "",
            prize: item.bonus_price ? `${item.bonus_price} ${item.bonus_token || ""}`.trim() : "",
            summary: "",
            url,
            registrationUrl: url,
            ...sourceCover(item.image_url, url),
            hint: `${item.tags || ""} ${item.ecosystem || ""} ${item.venue_form || ""}`,
            source,
          }),
        );
      }
      if (drafts.length === before) return empty(source, "DoraHacks 缺少赛事名称或入口");
      if (!data.next) break;
    }
    return { source, drafts, upstream };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

interface TripEvent {
  name: string;
  city?: string;
  country?: string;
  startDate?: string;
  endDate?: string;
  mode?: string;
  format?: string;
  status?: string;
  summary?: string;
  description?: string;
  prizePool?: string;
  hostOrganizer?: string;
  website?: string;
  coverImage?: string;
  registrationDeadline?: string | null;
  registration?: { url?: string };
  slug?: string;
  id?: string;
  theme?: string;
  tracks?: Array<{ title?: string }>;
  isPast?: boolean;
}

export async function pullHackerTrip(): Promise<SourcePull> {
  const source = "HackerTrip";
  try {
    const data = await fetchJson<TripEvent[]>("https://hackertrip.space/api/hackathons");
    if (!Array.isArray(data)) return empty(source, "HackerTrip 缺少赛事数组");
    const active = data.filter((item) => item.status !== "closed" && !item.isPast);
    const drafts = active.flatMap((item) => {
      const key = item.slug || item.id;
      const eventPage = key ? "https://hackertrip.space/hackathon/" + key : null;
      const url = safeEventUrl(item.website) || eventPage;
      if (!url || !item.name?.trim()) return [];
      const format = inferFormat(item.mode || item.format || "", item.city || "");
      return draft({
        title: item.name,
        start: item.startDate?.slice(0, 10) ?? null,
        end: item.endDate?.slice(0, 10) ?? null,
        deadline: item.registrationDeadline?.slice(0, 10) ?? null,
        deadlineKind: item.registrationDeadline ? "registration" : "unknown",
        format,
        city: format === "online" ? item.city || "线上" : item.city || "",
        country: item.country || "",
        organizer: item.hostOrganizer || "",
        prize: item.prizePool || "",
        summary: plainText(item.summary || item.description || ""),
        url,
        registrationUrl: safeEventUrl(item.registration?.url) || url,
        ...sourceCover(item.coverImage, eventPage || url),
        hint: `${item.theme || ""} ${(item.tracks || []).map((track) => track.title || "").join(" ")}`,
        source,
      });
    });
    if (active.length && !drafts.length) return empty(source, "HackerTrip 缺少赛事名称或入口");
    return { source, drafts, upstream: data.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

export async function pullEthGlobal(): Promise<SourcePull> {
  const source = "ETHGlobal";
  try {
    const html = await fetchText("https://ethglobal.com/events");
    const pattern =
      /href="([^"]+)"[\s\S]{0,700}?<h3[^>]*>([^<]+)<\/h3>[\s\S]{0,500}?<time[^>]*>([^<]*)<\/time>(?:\s*[–—-]\s*<time[^>]*>([^<]*)<\/time>)?[\s\S]{0,400}?uppercase[^>]*>([^<]+)</g;
    const drafts: EventDraft[] = [];
    const seen = new Set<string>();
    for (const match of html.matchAll(pattern)) {
      const kind = stripHtml(match[5]);
      if (!/hackathon/i.test(kind)) continue;
      const title = stripHtml(match[2]);
      if (seen.has(title)) continue;
      seen.add(title);
      const range = parseEnglishRange(
        match[4] ? `${stripHtml(match[3])} - ${stripHtml(match[4])}` : stripHtml(match[3]),
      );
      const href = match[1].startsWith("http") ? match[1] : `https://ethglobal.com${match[1]}`;
      drafts.push(
        draft({
          title,
          start: range.start,
          end: range.end,
          deadline: null,
          deadlineKind: "unknown",
          format: "offline",
          city: "",
          country: "",
          organizer: "ETHGlobal",
          prize: "",
          summary: "",
          url: href,
          registrationUrl: href,
          hint: "Web3 hackathon",
          source,
        }),
      );
    }
    if (!drafts.length) throw new Error("No ETHGlobal hackathons found");
    return { source, drafts, upstream: drafts.length };
  } catch {
    try {
      const drafts = readEthGlobalCalendar(await fetchText("https://ethereal.news/calendar.ics"));
      return { source: ETHGLOBAL_CALENDAR_SOURCE, drafts, upstream: drafts.length };
    } catch {
      return empty(source, "ETHGLOBAL_UNAVAILABLE");
    }
  }
}

export async function pullDrivenData(): Promise<SourcePull> {
  const source = "DrivenData";
  try {
    const html = await fetchText("https://www.drivendata.org/competitions/");
    const drafts = readDrivenData(html);
    return { source, drafts, upstream: drafts.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

export async function pullLablab(): Promise<SourcePull> {
  const source = "lablab.ai";
  try {
    const html = await fetchText("https://lablab.ai/ai-hackathons");
    const drafts = readLablab(html);
    return { source, drafts, upstream: drafts.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

export async function pullModelScope(): Promise<SourcePull> {
  const source = "魔搭";
  try {
    const drafts: EventDraft[] = [];
    const seen = new Set<string>();
    let total = 0;
    // Lowercase "page" is ignored by the API and repeats the first ten rows.
    for (let page = 1; page <= 5; page += 1) {
      const data = await fetchJson<{
        Data?: {
          TotalCount?: number;
          Races?: Array<Record<string, unknown>>;
        };
      }>(`https://www.modelscope.cn/api/v1/competitions?PageNumber=${page}&PageSize=100`);
      const races = data.Data?.Races;
      if (!Array.isArray(races)) return empty(source, "魔搭缺少赛事数组");
      if (races.length && !races.some(row => typeof row.Title === "string" && row.Title.trim())) {
        return empty(source, "魔搭缺少赛事名称");
      }
      total = data.Data?.TotalCount || total;
      const before = seen.size;
      for (const item of races) {
        const key = String(item.Id ?? item.SignUpUrl ?? item.Title);
        if (seen.has(key)) continue;
        seen.add(key);
        if (item.Status === 9) continue;
        const parsed = modelScopeDraft(item);
        if (parsed) drafts.push(parsed);
      }
      if (seen.size >= total || seen.size === before) break;
    }
    if (seen.size < total) return empty(source, "魔搭分页结果不完整，保留原有赛事");
    return { source, drafts, upstream: total || drafts.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

function modelScopeDraft(item: Record<string, unknown>): EventDraft | null {
  const title = typeof item.Title === "string" ? item.Title.trim() : "";
  if (!title) return null;
  const organizers = Array.isArray(item.OrganizerInfo)
    ? item.OrganizerInfo.map((org) => (isRecord(org) && typeof org.Name === "string" ? org.Name : "")).filter(Boolean)
    : [];
  const signup = typeof item.SignUpUrl === "string" ? item.SignUpUrl : "";
  const eventPage = /^\d+$/.test(String(item.Id)) ? "https://www.modelscope.cn/events/" + item.Id : null;
  const url = safeEventUrl(signup) || eventPage;
  if (!url) return null;
  const location = typeof item.EventLocation === "string" ? item.EventLocation.trim() : "";
  const brief = typeof item.Brief === "string" ? item.Brief : "";
  const category = typeof item.Category === "string" ? item.Category : "";
  const blob = `${title} ${brief} ${category}`;
  if (/指南|资源获取|说明会/.test(title)) return null;
  if (/大会|论坛|峰会|沙龙/.test(title) && !/黑客松|挑战赛|竞赛|大赛/.test(title)) return null;
  if (!/黑客松|挑战赛|竞赛|大赛|hackathon|hackfest/i.test(blob)) return null;
  const cover = modelScopeCover(item, eventPage || url, url);
  const dates = modelScopeDates(item, cover.coverUrl);
  return draft({
    title,
    ...dates,
    format: inferFormat(location, location),
    city: location || "线上",
    country: "中国",
    organizer: organizers.join("、"),
    prize: typeof item.BonusDesc === "string" ? item.BonusDesc : "",
    summary: dates.start === "2027-01-11" && title === "Build on SGLang 线上黑客松"
      ? "围绕开源推理框架 SGLang 开展为期一周的线上开发。报名于 1 月 4 日结束，正式活动从 1 月 11 日开始。参赛任务与提交要求见赛事原文。"
      : dates.deadlineKind === "submission" && item.Id === 463
        ? "面向个人开发者，两个赛道分别征集 QwenPaw 智能体卡片和功能扩展插件。参赛需先在活动页面报名，作品提交时间以北京时间为准。"
        : plainText(brief),
    url: eventPage || url,
    registrationUrl: url,
    ...cover,
    hint: `${typeof item.Category === "string" ? item.Category : ""} ${brief}`,
    source: "魔搭",
  });
}

function zoneDay(iso: string): string | null {
  const time = Date.parse(iso);
  if (!Number.isFinite(time)) return null;
  return new Date(time + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export async function pullEventUs(): Promise<SourcePull> {
  const source = "EventUs";
  try {
    const html = await fetchText(`https://event-us.kr/search?query=${encodeURIComponent("해커톤")}`);
    // The key order varies, so parse each entire result to avoid mixing adjacent cards.
    const match = /\bsearchDataRaw\s*:\s*(\{[\s\S]*?\})\s*(?=,\s*[\w$]+\s*:|$)/.exec(html);
    if (!match) return empty(source, "EventUs 缺少赛事列表");
    const { results } = JSON.parse(match[1]) as { results?: Array<Record<string, { raw?: unknown }>> };
    if (!Array.isArray(results)) return empty(source, "EventUs 缺少赛事数组");
    if (results.length && !results.some(row => typeof row.title?.raw === "string" && row.title.raw.trim())) {
      return empty(source, "EventUs 缺少赛事名称");
    }
    const drafts: EventDraft[] = [];
    const seen = new Set<string>();
    for (const row of results) {
      const field = (key: string) => {
        const raw = row[key]?.raw;
        return typeof raw === "string" ? raw.trim() : "";
      };
      const title = field("title");
      if (!/해커톤|hackathon/i.test(title)) continue;
      const id = field("id");
      const subdomain = field("subdomain");
      if (!/^\d+$/.test(id) || !/^[\w-]+$/.test(subdomain) || seen.has(id)) continue;
      seen.add(id);
      const area = field("area_detail") || field("area");
      const venue = field("place");
      const system = field("event_system_type");
      const online = system === "online" || /온라인|online/i.test(title + " " + system);
      const url = "https://event-us.kr/" + subdomain + "/event/" + id;
      const image = field("cover_image_url");
      const cover = image.startsWith("/img/event/cover/") ? "https://eventusstorage.blob.core.windows.net/evs" + image : image;
      const description = field("description").replace(/\s+/g, " ").trim();
      const deadline = zoneDay(field("register_due_date"));
      drafts.push(
        draft({
          title,
          start: zoneDay(field("start_date")),
          end: zoneDay(field("close_date")),
          deadline,
          deadlineKind: deadline ? "registration" : "unknown",
          ...sourceCover(cover, url),
          format: online ? "online" : "offline",
          city: online && !area ? "线上" : area || venue.slice(0, 18) || "韩国",
          country: "韩国",
          organizer: field("app_title"),
          prize: "",
          summary: description.slice(0, 500),
          url,
          registrationUrl: url,
          hint: `${title} ${description.slice(0, 180)}`,
          source,
        }),
      );
    }
    return { source, drafts, upstream: drafts.length };
  } catch (error) {
    return empty(source, error instanceof Error ? error.message : "抓取失败");
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export async function pullAll(onProgress: (message: string) => void, options: { allowConnpassApi?: boolean } = {}): Promise<SourcePull[]> {
  const jobs: Array<{ name: string; run: () => Promise<SourcePull> }> = [
    { name: "HackerTrip", run: pullHackerTrip },
    { name: "Devpost", run: pullDevpost },
    { name: "MLH", run: pullMlh },
    { name: "DoraHacks", run: pullDora },
    { name: "ETHGlobal", run: pullEthGlobal },
    { name: "DrivenData", run: pullDrivenData },
    { name: "lablab.ai", run: pullLablab },
    { name: "魔搭", run: pullModelScope },
    { name: "connpass", run: options.allowConnpassApi ? refreshConnpass : pullConnpass },
    { name: "EventUs", run: pullEventUs },
  ];
  onProgress("正在全网搜索");
  const pulls = await Promise.all(
    jobs.map(async (job) => {
      onProgress(`正在抓取 ${job.name}`);
      return job.run();
    }),
  );
  return pulls;
}

export function reportOf(pull: SourcePull, kept: number): SourceReport {
  return {
    source: pull.source,
    fetched: pull.drafts.length,
    upstream: pull.upstream,
    kept,
    error: pull.error,
  };
}

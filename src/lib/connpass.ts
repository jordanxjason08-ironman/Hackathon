import fs from "node:fs";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { isCalendarDay } from "./calendar";
import { stripHtml } from "./http";
import type { SourcePull } from "./sources";
import type { EventDraft } from "./types";

const SOURCE = "connpass", DAY = 86_400_000, CACHE_TTL = 12 * 3_600_000;
interface ApiState { attempts: number[]; retryAt?: number; cachedAt?: number; pull?: SourcePull }
let pending: Promise<SourcePull> | undefined;

// Public refreshes only read the batch cache; a visitor cannot spend API quota.
export async function pullConnpass(): Promise<SourcePull> {
  const fail = (error: string): SourcePull => ({ source: SOURCE, drafts: [], upstream: null, error });
  if (!process.env.CONNPASS_API_KEY?.trim()) return fail("CONNPASS_API_KEY_MISSING");
  try {
    const state = readState(path.join(process.cwd(), "data", "connpass-api-state.json"));
    return state.pull || fail("CONNPASS_SYNC_PENDING");
  } catch { return fail("CONNPASS_STATE_INVALID"); }
}

export function refreshConnpass(): Promise<SourcePull> {
  if (!pending) pending = pull().finally(() => { pending = undefined; });
  return pending;
}

async function pull(): Promise<SourcePull> {
  const fail = (error: string): SourcePull => ({ source: SOURCE, drafts: [], upstream: null, error });
  const key = process.env.CONNPASS_API_KEY?.trim();
  if (!key) return fail("CONNPASS_API_KEY_MISSING");
  const file = path.join(process.cwd(), "data", "connpass-api-state.json");
  let state: ApiState;
  try {
    state = readState(file);
  } catch { return fail("CONNPASS_STATE_INVALID"); }
  const now = Date.now();
  if (state.pull && state.cachedAt && now >= state.cachedAt && now - state.cachedAt < CACHE_TTL) return state.pull;
  if (state.retryAt && now < state.retryAt) return fail("CONNPASS_RATE_LIMITED");
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(`${file}.tmp`, JSON.stringify(state), { mode: 0o600 });
    fs.renameSync(`${file}.tmp`, file);
  };
  const drafts: EventDraft[] = [], seen = new Set<string>();
  let upstream: number | null = null;
  try {
    for (let page = 0; page < 5; page++) {
      if (page) await delay(12_500);
      const time = Date.now();
      state.attempts = state.attempts.filter(attempt => time - attempt < DAY);
      if (state.attempts.length >= 100 || state.attempts.some(attempt => time - attempt < 12_000)) return fail("CONNPASS_RATE_LIMITED");
      state.attempts.push(time);
      state.retryAt = time + 60_000; // Failed attempts also count. No immediate retries.
      save(); // Reserve quota before the network call, including crashes and timeouts.
      const url = new URL("https://connpass.com/api/v2/events/");
      const month = new Date(time + 9 * 3_600_000); // Query months in Japan, including UTC month/year boundaries.
      const months = Array.from({ length: 13 }, (_, offset) => {
        const date = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + offset, 1));
        return date.toISOString().slice(0, 7).replace("-", "");
      });
      url.search = new URLSearchParams({ keyword_or: "ハッカソン,hackathon", ym: months.join(","), order: "2", start: String(page * 100 + 1), count: "100" }).toString();
      const response = await fetch(url.href, {
        headers: { "X-API-Key": key, Accept: "application/json", "User-Agent": "HackathonCalendar/1.0" },
        signal: AbortSignal.timeout(25_000), redirect: "error",
      });
      if (response.status === 401) return fail("CONNPASS_API_KEY_INVALID");
      if (response.status === 403) return fail("CONNPASS_ACCESS_DENIED");
      if (response.status === 429) {
        const retry = response.headers.get("retry-after") || "";
        const seconds = /^\d+$/.test(retry) ? Number(retry) : (Date.parse(retry) - time) / 1000;
        state.retryAt = time + Math.max(60_000, Math.min(DAY, (Number.isFinite(seconds) ? seconds : 60) * 1000));
        save(); return fail("CONNPASS_RATE_LIMITED");
      }
      if (!response.ok) return fail("CONNPASS_UNAVAILABLE");
      let payload: unknown;
      try { payload = await response.json(); } catch { return fail("CONNPASS_RESPONSE_INVALID"); }
      if (!record(payload) || !Array.isArray(payload.events) || !Number.isInteger(payload.results_available) || !Number.isInteger(payload.results_returned) ||
        payload.results_returned !== payload.events.length || (payload.results_available as number) < 0) return fail("CONNPASS_RESPONSE_INVALID");
      upstream = payload.results_available as number;
      for (const item of payload.events) {
        if (!record(item) || typeof item.title !== "string" || typeof item.url !== "string") return fail("CONNPASS_RESPONSE_INVALID");
        if (!/ハッカソン|hackathon/i.test(item.title) || /説明会|後夜祭|応援|勉強会|もくもく|発表会|キックオフ/.test(item.title) || ["cancelled", "close"].includes(String(item.open_status))) continue;
        let eventUrl: URL;
        try { eventUrl = new URL(item.url); } catch { continue; }
        if (eventUrl.protocol !== "https:" || !/(^|\.)connpass\.com$/.test(eventUrl.hostname) || eventUrl.username || eventUrl.password || !/^\/event\/\d+\/$/.test(eventUrl.pathname) || seen.has(eventUrl.href)) continue;
        seen.add(eventUrl.href);
        const place = [item.place, item.address].filter(value => typeof value === "string").join(" ").trim();
        const online = /オンライン|online/i.test(place), physical = /[市区県都府]/.test(place);
        const text = (value: unknown) => typeof value === "string" ? stripHtml(value) : "";
        const day = (value: unknown) => typeof value === "string" && isCalendarDay(value.slice(0, 10)) ? value.slice(0, 10) : null;
        drafts.push({
          title: text(item.title), start: day(item.started_at), end: day(item.ended_at), deadline: null, deadlineKind: "unknown",
          format: online && physical ? "hybrid" : online ? "online" : "offline", city: online && !physical ? "线上" : place.slice(0, 40), country: "日本",
          organizer: record(item.group) ? text(item.group.title) : "", prize: "", summary: text(item.description) || text(item.catch),
          url: eventUrl.href, registrationUrl: eventUrl.href, hint: `${text(item.title)} ${text(item.catch)}`, source: SOURCE,
          // API image_url expires; its specification disallows direct external embedding.
        });
      }
      if (payload.events.length < 100 || page * 100 + payload.events.length >= upstream) break;
      if (page === 4) return { source: SOURCE, drafts, upstream, error: "CONNPASS_RESULT_LIMIT" };
    }
    const result: SourcePull = { source: SOURCE, drafts, upstream };
    state.cachedAt = Date.now(); state.pull = result; delete state.retryAt; save();
    return result;
  } catch {
    return fail("CONNPASS_UNAVAILABLE");
  }
}

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

function readState(file: string): ApiState {
  let state: ApiState;
  try { state = JSON.parse(fs.readFileSync(file, "utf8")) as ApiState; }
  catch (error) { if ((error as NodeJS.ErrnoException).code === "ENOENT") return { attempts: [] }; throw error; }
  if (!record(state) || !Array.isArray(state.attempts) || !state.attempts.every(value => Number.isFinite(value)) ||
    (state.cachedAt !== undefined && (!Number.isFinite(state.cachedAt) || !state.pull || !Array.isArray(state.pull.drafts)))) throw new Error("Invalid source cache");
  return state;
}

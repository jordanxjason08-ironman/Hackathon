import { toEvent } from "./classify";
import { cacheEventCovers, pruneOldCovers } from "./cover-cache";
import { addDays, todayISO } from "./dates";
import { dedupeEvents } from "./dedupe";
import { readCache, readCacheForUpdate, writeCache } from "./store";
import { pullAll, reportOf } from "./sources";
import { translateTitles } from "./translate";
import { isCalendarDay, isExpiredEvent } from "./calendar";
import { withRefreshLock } from "./refresh-lock";
import type { CacheFile, EventItem, SourceReport } from "./types";

interface RefreshOptions { allowConnpassApi?: boolean; scheduledSlot?: string; automaticUpdates?: boolean }

export function refreshAll(onProgress: (message: string) => void, options: RefreshOptions = {}): Promise<CacheFile> {
  return withRefreshLock(() => refreshCache(onProgress, options));
}

async function refreshCache(onProgress: (message: string) => void, options: RefreshOptions): Promise<CacheFile> {
  const previous = readCacheForUpdate();
  const pulls = await pullAll(onProgress, options);
  if (pulls.length > 0 && pulls.every(source => source.error !== undefined)) {
    throw new Error("本次更新的全部来源均抓取失败，旧赛事清单已保留，请稍后重试。");
  }
  const today = todayISO();
  const horizon = addDays(today, 365);
  const successfulSources = new Set(pulls.filter(pull => pull.error === undefined).map(pull => sourceFamily(pull.source)));
  const retained = previous.events.filter(event => !isExpiredEvent(event, today))
    .map(event => ({ ...event, sources: event.sources.filter(source => !successfulSources.has(sourceFamily(source))) }))
    .filter(event => event.sources.length > 0);
  // DrivenData now supplies start dates and decoded titles. Its individual
  // competition URLs are stable even when the old title/date hash changes.
  const previousDrivenIds = new Map(previous.events.filter(event => event.sources.includes("DrivenData") && event.url)
    .map(event => [event.url, event.id]));
  const drafted = dedupeEvents([
    ...pulls.flatMap((pull) => pull.drafts).map((item) => toEvent(item, "")).filter(event => inHorizon(event, today, horizon)),
    ...retained,
  ]).filter(event => !isExpiredEvent(event, today)).map(event => {
    const id = event.sources.includes("DrivenData") && previousDrivenIds.get(event.url);
    return id ? { ...event, id } : event;
  });
  onProgress("正在保存赛事封面和翻译名称");
  const [illustrated, translations] = await Promise.all([
    cacheEventCovers(drafted, previous.events),
    translateTitles(drafted.map(item => item.title), onProgress),
  ]);
  const events = illustrated.map((event) => ({
    ...event,
    titleZh: translations.get(event.title) || event.titleZh || "",
  }));

  const keptBySource = new Map<string, number>();
  for (const event of events) {
    for (const source of new Set(event.sources.map(sourceFamily))) keptBySource.set(source, (keptBySource.get(source) || 0) + 1);
  }
  const report: SourceReport[] = pulls.map((pull) => reportOf(pull, keptBySource.get(sourceFamily(pull.source)) || 0));
  const cache: CacheFile = {
    ...previous,
    updatedAt: new Date().toISOString(),
    lastCleanupAt: new Date().toISOString(),
    ...(options.scheduledSlot ? { lastScheduledSlot: options.scheduledSlot } : {}),
    ...(options.automaticUpdates !== undefined ? { automaticUpdates: options.automaticUpdates } : {}),
    events: events.sort(compareEvents),
    report,
  };
  onProgress("正在写入清单");
  writeCache(cache);
  await pruneOldCovers(events);
  return cache;
}

function inHorizon(event: EventItem, today: string, horizon: string): boolean {
  const start = [event.start, event.deadline, event.end].find(isCalendarDay);
  if (isExpiredEvent(event, today)) return false;
  if (start && start > horizon) return false;
  return true;
}

function sourceFamily(source: string): string {
  return source.startsWith("ETHGlobal") ? "ETHGlobal" : source;
}

function compareEvents(a: EventItem, b: EventItem): number {
  const aKey = a.deadline || a.start || "9999-99-99";
  const bKey = b.deadline || b.start || "9999-99-99";
  if (aKey !== bKey) return aKey < bKey ? -1 : 1;
  return a.title.localeCompare(b.title, "zh");
}

export function loadCache(): CacheFile {
  return readCache();
}

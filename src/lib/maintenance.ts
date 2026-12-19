import { isExpiredEvent } from "./calendar";
import { todayISO } from "./dates";
import { refreshAll } from "./pipeline";
import { withRefreshLock } from "./refresh-lock";
import { readCacheForUpdate, writeCache } from "./store";
import type { CacheFile } from "./types";

export function scheduledSlot(now: Date): string {
  if (!Number.isFinite(now.getTime())) throw new RangeError("Invalid maintenance time");
  // 03:00 Beijing == 19:00 UTC on the previous day. Shifting by five hours
  // makes this cutoff the boundary of a logical local calendar day.
  const local = new Date(now.getTime() + 5 * 3_600_000);
  return `${local.toISOString().slice(0, 7)}-${local.getUTCDate() >= 16 ? "16" : "01"}`;
}

export function maintainCache(cache: CacheFile, at: string, automaticUpdates = cache.automaticUpdates ?? false): CacheFile {
  const time = new Date(at);
  if (!Number.isFinite(time.getTime())) throw new RangeError("Invalid cleanup time");
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit" }).format(time);
  const events = cache.events.filter(event => !isExpiredEvent(event, today));
  return {
    ...cache, events, automaticUpdates, lastCleanupAt: time.toISOString(),
    report: cache.report.map(row => ({ ...row, kept: events.filter(event => event.sources.some(source => source === row.source || (source.startsWith("ETHGlobal") && row.source.startsWith("ETHGlobal")))).length })),
  };
}

export async function runMaintenance(options: { forceRefresh?: boolean; cleanupOnly?: boolean; automaticUpdates?: boolean; now?: Date } = {}, onProgress: (message: string) => void = () => {}) {
  return withRefreshLock(async () => {
    const previous = readCacheForUpdate(), now = options.now || new Date(), slot = scheduledSlot(now);
    if (!options.cleanupOnly && (options.forceRefresh || !previous.lastScheduledSlot || previous.lastScheduledSlot < slot)) {
      try {
        const cache = await refreshAll(onProgress, { allowConnpassApi: true, scheduledSlot: slot, automaticUpdates: options.automaticUpdates });
        return { mode: "refresh" as const, slot, events: cache.events.length, removed: previous.events.filter(event => isExpiredEvent(event, todayISO())).length, updatedAt: cache.updatedAt };
      } catch (error) {
        // Cleanup is independent of upstream availability; do not move the
        // successful refresh time or mark a failed scheduled slot complete.
        writeCache(maintainCache(previous, now.toISOString(), options.automaticUpdates));
        throw error;
      }
    }
    const cache = maintainCache(previous, now.toISOString(), options.automaticUpdates);
    writeCache(cache);
    return { mode: "cleanup" as const, slot, events: cache.events.length, removed: previous.events.length - cache.events.length, updatedAt: cache.updatedAt };
  });
}

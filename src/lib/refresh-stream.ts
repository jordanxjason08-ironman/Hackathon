import { AGE_GROUPS, FORMATS, type CacheFile } from "./types";
import { isCalendarDay, safeEventUrl } from "./calendar";
import { isCoverKey, normalizeCoverUrl } from "./covers";

export class RefreshStreamError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RefreshStreamError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === "string");
}

function isOneOf(value: unknown, options: readonly string[]): boolean {
  return typeof value === "string" && options.includes(value);
}

function isNullableString(value: unknown): boolean {
  return value === null || typeof value === "string";
}

function isCount(value: unknown): boolean {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function isCacheFile(value: unknown): value is CacheFile {
  if (!isRecord(value) || !isNullableString(value.updatedAt) || !Array.isArray(value.events) || !Array.isArray(value.report)) return false;
  if (value.automaticUpdates !== undefined && typeof value.automaticUpdates !== "boolean") return false;
  if (value.lastCleanupAt !== undefined && (typeof value.lastCleanupAt !== "string" || !Number.isFinite(Date.parse(value.lastCleanupAt)))) return false;
  if (value.lastScheduledSlot !== undefined && (typeof value.lastScheduledSlot !== "string" || !isCalendarDay(value.lastScheduledSlot) || !/-(01|16)$/.test(value.lastScheduledSlot))) return false;
  const eventsValid = value.events.every(event => isRecord(event)
    && ["id", "title", "titleZh", "city", "country", "organizer", "prize", "summary", "url", "registrationUrl"].every(field => typeof event[field] === "string")
    && isOneOf(event.kind, ["黑客松", "AI创新大赛", "机器人赛", "线上数据赛", "青少年学科竞赛"])
    && isOneOf(event.region, ["china", "international"])
    && isOneOf(event.format, FORMATS)
    && isOneOf(event.deadlineKind, ["registration", "submission", "unknown"])
    && (!("registrationStart" in event) || (typeof event.registrationStart === "string" && isCalendarDay(event.registrationStart)))
    && (!("deadlineAt" in event) || (typeof event.deadlineAt === "string" && Number.isFinite(Date.parse(event.deadlineAt))))
    && isStringArray(event.ages) && event.ages.every(age => isOneOf(age, AGE_GROUPS))
    && isStringArray(event.sectors) && isStringArray(event.sources)
    && (!("coverUrl" in event) || normalizeCoverUrl(event.coverUrl) !== null)
    && (!("coverKey" in event) || ("coverUrl" in event && isCoverKey(event.coverKey)))
    && (!("coverSourceUrl" in event) || (typeof event.coverSourceUrl === "string" && safeEventUrl(event.coverSourceUrl) !== null))
    && [event.start, event.end, event.deadline].every(isNullableString));
  const reportsValid = value.report.every(report => isRecord(report)
    && typeof report.source === "string"
    && isCount(report.fetched) && isCount(report.kept)
    && (report.upstream === null || isCount(report.upstream))
    && (report.error === undefined || typeof report.error === "string"));
  return eventsValid && reportsValid;
}

function abortError(): Error {
  const error = new Error("已停止等待更新");
  error.name = "AbortError";
  return error;
}

export async function readRefreshStream(
  stream: ReadableStream<Uint8Array>,
  onProgress: (message: string) => void,
  signal?: AbortSignal,
): Promise<CacheFile> {
  if (signal?.aborted) throw abortError();
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let cache: CacheFile | undefined;
  let rejectAbort!: (reason: Error) => void;
  const aborted = new Promise<never>((_, reject) => { rejectAbort = reject; });
  const onAbort = () => rejectAbort(abortError());
  signal?.addEventListener("abort", onAbort, { once: true });

  const parseFrame = (frame: string) => {
    const data = frame.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).replace(/^ /, "")).join("\n");
    if (!data) return;
    let payload: unknown;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new RefreshStreamError("更新响应无法解析，当前赛事清单仍保留，请稍后重试。");
    }
    if (!isRecord(payload)) throw new RefreshStreamError("更新响应无法解析，当前赛事清单仍保留，请稍后重试。");
    if ("error" in payload) throw new RefreshStreamError("更新服务未能完成，当前赛事清单仍保留，请稍后重试。");
    if ("cache" in payload) {
      if (!isCacheFile(payload.cache)) throw new RefreshStreamError("更新结果缺少有效的赛事清单，当前赛事清单仍保留，请稍后重试。");
      cache = payload.cache;
    }
    // The cache, rather than a progress label, confirms the completed update.
    if (typeof payload.message === "string" && payload.message && payload.message !== "更新完成") onProgress(payload.message);
  };

  try {
    while (true) {
      if (signal?.aborted) throw abortError();
      const step = await Promise.race([reader.read(), aborted]);
      if (signal?.aborted) throw abortError();
      buffer += step.done ? decoder.decode() : decoder.decode(step.value, { stream: true });
      let boundary: RegExpExecArray | null;
      while ((boundary = /\r?\n\r?\n/.exec(buffer)) !== null) {
        parseFrame(buffer.slice(0, boundary.index));
        buffer = buffer.slice(boundary.index + boundary[0].length);
      }
      if (step.done) {
        if (buffer.trim()) parseFrame(buffer);
        if (!cache) throw new RefreshStreamError("没有收到新的赛事清单，原清单仍保留，请稍后重试或刷新页面查看。");
        return cache;
      }
    }
  } catch (error) {
    if (signal?.aborted) throw abortError();
    if (error instanceof RefreshStreamError) throw error;
    throw new RefreshStreamError("更新连接中断，当前赛事清单仍保留，请检查网络或稍后重试。");
  } finally {
    signal?.removeEventListener("abort", onAbort);
    // A source may never settle cancellation; it must not prolong the UI wait.
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

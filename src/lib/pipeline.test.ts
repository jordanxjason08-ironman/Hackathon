import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import * as classify from "./classify";
import * as dates from "./dates";
import * as dedupe from "./dedupe";
import * as calendar from "./calendar";
import { reportOf, type SourcePull } from "./sources";
import type { CacheFile, EventDraft } from "./types";

const draft: EventDraft = {
  title: "示例 AI 黑客松", start: "2026-12-25", end: "2026-12-26", deadline: "2026-12-20",
  deadlineKind: "registration", format: "online", city: "线上", country: "中国", organizer: "示例社区",
  prize: "", summary: "示例赛事说明", url: "https://example.com/event", registrationUrl: "https://example.com/register",
  hint: "AI 学生 黑客松", source: "正常来源",
};
const previousCache: CacheFile = {
  updatedAt: "2026-12-10T08:00:00Z", events: [classify.toEvent(draft, "")],
  report: [{ source: draft.source, fetched: 1, upstream: 1, kept: 1 }],
};

function isolatedPipeline(pulls: SourcePull[], initial = previousCache) {
  // Run the real refreshAll source; only network, translation, clock and storage
  // boundaries are substituted, so neither external services nor data/ are used.
  const source = readFileSync(new URL("./pipeline.ts", import.meta.url), "utf8");
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2017 } }).outputText;
  let stored = JSON.stringify(initial);
  const writes: CacheFile[] = [];
  const dependencies: Record<string, unknown> = {
    "./classify": classify,
    "./cover-cache": { cacheEventCovers: (items: unknown[]) => items, pruneOldCovers: async () => {} },
    "./dates": { ...dates, todayISO: () => "2026-12-11" },
    "./dedupe": dedupe,
    "./calendar": calendar,
    "./refresh-lock": { withRefreshLock: async (action: () => Promise<unknown>) => action() },
    "./sources": { pullAll: async () => pulls, reportOf },
    "./translate": { translateTitles: async () => new Map<string, string>() },
    "./store": {
      readCache: () => JSON.parse(stored) as CacheFile,
      readCacheForUpdate: () => JSON.parse(stored) as CacheFile,
      writeCache: (cache: CacheFile) => { writes.push(cache); stored = JSON.stringify(cache); },
    },
  };
  const exported = {} as {
    refreshAll: (onProgress: (message: string) => void) => Promise<CacheFile>;
    loadCache: () => CacheFile;
  };
  new Function("require", "exports", compiled)((specifier: string) => {
    assert.ok(specifier in dependencies, `Unexpected pipeline dependency: ${specifier}`);
    return dependencies[specifier];
  }, exported);
  return { ...exported, writes, snapshot: () => stored };
}

test("all failed sources leave the old cache untouched and explain how to recover", async () => {
  const pipeline = isolatedPipeline([
    { source: "失败来源 A", drafts: [], upstream: null, error: "HTTP 503" },
    { source: "失败来源 B", drafts: [], upstream: null, error: "request timed out" },
  ]);
  const before = pipeline.snapshot();
  let failure: unknown;
  try { await pipeline.refreshAll(() => {}); } catch (error) { failure = error; }
  assert.equal(pipeline.writes.length, 0, "全来源失败仍写入了空缓存");
  assert.equal(pipeline.snapshot(), before);
  assert.deepEqual(pipeline.loadCache(), previousCache);
  assert.ok(failure instanceof Error);
  assert.match(failure.message, /全部.*失败.*旧.*清单.*保留.*稍后重试/);
  assert.ok(!failure.message.includes("request timed out"));
});

test("a successful source with zero events is a valid empty update", async () => {
  const pipeline = isolatedPipeline([{ source: "正常来源", drafts: [], upstream: 0 }]);
  const cache = await pipeline.refreshAll(() => {});
  assert.equal(pipeline.writes.length, 1);
  assert.deepEqual(cache.events, []);
  assert.equal(cache.report[0].error, undefined);
  assert.deepEqual(pipeline.loadCache(), JSON.parse(JSON.stringify(cache)));
});

test("an empty error message still counts as a failed source", async () => {
  const pipeline = isolatedPipeline([{ source: "失败来源", drafts: [], upstream: null, error: "" }]);
  const before = pipeline.snapshot();
  await assert.rejects(pipeline.refreshAll(() => {}), /全部.*失败.*旧.*清单.*保留.*稍后重试/);
  assert.equal(pipeline.writes.length, 0);
  assert.equal(pipeline.snapshot(), before);
});

test("partial source failure still writes the successful source events and reports failures", async () => {
  const pipeline = isolatedPipeline([
    { source: "失败来源", drafts: [], upstream: null, error: "HTTP 503" },
    { source: draft.source, drafts: [draft], upstream: 1 },
  ]);
  const cache = await pipeline.refreshAll(() => {});
  assert.equal(pipeline.writes.length, 1);
  assert.equal(cache.events.length, 1);
  assert.equal(cache.events[0].title, draft.title);
  assert.equal(cache.report[0].error, "HTTP 503");
  assert.equal(cache.report[1].kept, 1);
});

test("an empty report does not count as all sources failing", async () => {
  const pipeline = isolatedPipeline([]);
  const cache = await pipeline.refreshAll(() => {});
  assert.equal(pipeline.writes.length, 1);
  assert.deepEqual(cache.report, []);
});

test("refresh removes a passed registration deadline even while the event end is in the future", async () => {
  const pipeline = isolatedPipeline([{ source: draft.source, drafts: [{ ...draft, deadline: "2026-12-10" }], upstream: 1 }]);
  assert.deepEqual((await pipeline.refreshAll(() => {})).events, []);
});

test("refresh preserves genuinely unknown dates instead of treating them as expired", async () => {
  const pipeline = isolatedPipeline([{ source: draft.source, drafts: [{ ...draft, start: null, end: null, deadline: null, deadlineKind: "unknown" }], upstream: 1 }]);
  assert.equal((await pipeline.refreshAll(() => {})).events.length, 1);
});

test("enriching a DrivenData competition does not invalidate its shared detail URL", async () => {
  const listing = { ...draft, source: "DrivenData", url: "https://www.drivendata.org/competitions/21/name/" };
  const old = classify.toEvent({ ...listing, start: null, title: "Original name" }, "");
  const pipeline = isolatedPipeline([{ source: listing.source, drafts: [listing], upstream: 1 }], { ...previousCache, events: [old] });
  const [event] = (await pipeline.refreshAll(() => {})).events;
  assert.equal(event.id, old.id);
  assert.equal(event.start, listing.start);
  assert.equal(event.title, listing.title);
});

test("partial failure keeps the failed source's unexpired cached event and its translated title", async () => {
  const oldEvent = { ...classify.toEvent({ ...draft, title: "Old Hackathon", source: "失败来源" }, "旧赛事"), titleZh: "旧赛事" };
  const pipeline = isolatedPipeline([
    { source: "失败来源", drafts: [], upstream: null, error: "HTTP 503" },
    { source: draft.source, drafts: [draft], upstream: 1 },
  ], { ...previousCache, events: [oldEvent] });
  const cache = await pipeline.refreshAll(() => {});
  assert.equal(cache.events.length, 2);
  assert.equal(cache.events.find(event => event.id === oldEvent.id)?.titleZh, "旧赛事");
  assert.equal(cache.report[0].kept, 1);
});

test("a failed source does not keep its already expired cached events", async () => {
  const oldEvent = classify.toEvent({ ...draft, source: "失败来源", deadline: "2026-12-10" }, "");
  const pipeline = isolatedPipeline([
    { source: "失败来源", drafts: [], upstream: null, error: "HTTP 503" },
    { source: draft.source, drafts: [], upstream: 0 },
  ], { ...previousCache, events: [oldEvent] });
  assert.deepEqual((await pipeline.refreshAll(() => {})).events, []);
});

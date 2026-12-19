import assert from "node:assert/strict";
import { mkdtempSync, rmSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { scheduledSlot, maintainCache } from "./maintenance";
import { toEvent } from "./classify";
import type { CacheFile, EventDraft } from "./types";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import * as calendar from "./calendar";
import * as dates from "./dates";

const draft: EventDraft = { title: "Test Hackathon", start: null, end: null, deadline: null, deadlineKind: "unknown", format: "online", city: "线上", country: "中国", organizer: "社区", prize: "", summary: "", url: "https://example.com/event", registrationUrl: "https://example.com/event", hint: "", source: "测试来源" };
const cache: CacheFile = { updatedAt: "2026-12-10T03:00:00Z", events: [toEvent(draft, "")], report: [{ source: "测试来源", fetched: 1, upstream: 1, kept: 1 }] };

test("scheduled slots use 03:00 Beijing on the 1st and 16th including year boundaries", () => {
  assert.equal(scheduledSlot(new Date("2026-12-15T18:59:59Z")), "2026-12-01");
  assert.equal(scheduledSlot(new Date("2026-12-15T19:00:00Z")), "2026-12-16");
  assert.equal(scheduledSlot(new Date("2026-12-31T19:00:00Z")), "2027-01-01");
  assert.equal(scheduledSlot(new Date("2026-12-31T18:59:59Z")), "2026-12-16");
});

test("cleanup removes passed deadlines and ended events, keeping today and unknown dates", () => {
  const input = { ...cache, events: [cache.events[0], { ...cache.events[0], id: "past-deadline", deadline: "2026-12-11", end: "2026-12-25" }, { ...cache.events[0], id: "past-end", end: "2026-12-11" }, { ...cache.events[0], id: "today", deadline: "2026-12-12" }, { ...cache.events[0], id: "invalid", deadline: "2026-02-31", end: "invalid" }, { ...cache.events[0], id: "started", start: "2026-12-01" }] };
  const result = maintainCache(input, "2026-12-12T02:00:00Z", true);
  assert.deepEqual(result.events.map(e => e.id), [cache.events[0].id, "today", "invalid", "started"]);
  assert.equal(result.updatedAt, cache.updatedAt, "清理不能冒充成功抓取");
  assert.equal(result.report[0].kept, 4);
  assert.equal(input.events.length, 6);
});

function job(initial: CacheFile, fail = false) {
  let stored = structuredClone(initial), calls = 0, failing = fail;
  const exported = {} as { runMaintenance: typeof import("./maintenance").runMaintenance };
  const dependencies = {
    "./calendar": calendar, "./dates": dates,
    "./refresh-lock": { withRefreshLock: (action: () => Promise<unknown>) => action() },
    "./store": { readCacheForUpdate: () => structuredClone(stored), writeCache: (value: CacheFile) => { stored = structuredClone(value); } },
    "./pipeline": { refreshAll: async (_: unknown, options: { scheduledSlot: string; automaticUpdates?: boolean }) => {
      calls++; if (failing) throw new Error("全部来源失败");
      stored = { ...stored, updatedAt: "2026-12-12T09:00:00Z", lastScheduledSlot: options.scheduledSlot, automaticUpdates: options.automaticUpdates };
      return stored;
    } },
  };
  const compiled = transpileModule(readFileSync(new URL("./maintenance.ts", import.meta.url), "utf8"), { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2017 } }).outputText;
  new Function("require", "exports", compiled)((name: keyof typeof dependencies) => { assert.ok(name in dependencies); return dependencies[name]; }, exported);
  return { run: exported.runMaintenance, snapshot: () => structuredClone(stored), calls: () => calls, recover: () => { failing = false; } };
}

test("a successful half-month slot survives a repeated run and a fresh scheduler instance", async () => {
  const first = job(cache);
  const options = { automaticUpdates: true, now: new Date("2026-12-12T09:00:00Z") };
  assert.equal((await first.run(options)).mode, "refresh");
  assert.equal((await first.run(options)).mode, "cleanup");
  assert.equal(first.calls(), 1);
  const restarted = job(first.snapshot());
  assert.equal((await restarted.run(options)).mode, "cleanup");
  assert.equal(restarted.calls(), 0);
  assert.equal(restarted.snapshot().updatedAt, "2026-12-12T09:00:00Z");
});

test("failed scheduled refresh cleans expired records without claiming success and retries the same slot", async () => {
  const failed = job({ ...cache, events: [cache.events[0], { ...cache.events[0], id: "expired", end: "2026-12-10" }] }, true);
  const options = { now: new Date("2026-12-12T09:00:00Z"), automaticUpdates: true };
  await assert.rejects(failed.run(options), /全部来源失败/);
  assert.equal(failed.snapshot().events.length, 1);
  assert.equal(failed.snapshot().updatedAt, cache.updatedAt);
  assert.equal(failed.snapshot().lastScheduledSlot, undefined);
  failed.recover(); await failed.run(options);
  assert.equal(failed.calls(), 2);
  assert.equal(failed.snapshot().lastScheduledSlot, "2026-12-01");
});

test("a backward clock correction does not repeat an already completed newer slot", async () => {
  const future = job({ ...cache, lastScheduledSlot: "2026-12-16" });
  assert.equal((await future.run({ now: new Date("2026-12-15T01:00:00Z") })).mode, "cleanup");
  assert.equal(future.calls(), 0);
});

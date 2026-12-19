import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { ModuleKind, transpileModule } from "typescript";
import { readRefreshStream, RefreshStreamError } from "./refresh-stream";
import type { CacheFile } from "./types";
import type { useEventRefresh } from "../components/calendar/useEventRefresh";

const cache = { updatedAt: "2026-12-11T08:00:00Z", events: [], report: [] };
const cachedEvent: CacheFile["events"][number] = {
  id: "event-1", title: "Hackathon", titleZh: "黑客松", kind: "黑客松", region: "china", format: "online",
  ages: ["大学"], sectors: ["AI"], city: "", country: "中国", organizer: "社区", start: null, end: null,
  deadline: "2026-12-20", deadlineKind: "registration", prize: "", summary: "", url: "https://example.com",
  registrationUrl: "", sources: ["示例来源"],
};
const encoder = new TextEncoder();
const chunks = (parts: string[]) => new ReadableStream<Uint8Array>({ start(controller) { parts.forEach(part => controller.enqueue(encoder.encode(part))); controller.close(); } });

test("accepts split SSE frames and retains Chinese progress", async () => {
  const progress: string[] = [];
  const result = await readRefreshStream(chunks(['data: {"message":"正在查找国内', '赛事"}\r\n\r\ndata: ', JSON.stringify({ cache }), '\r\n\r\n']), message => progress.push(message));
  assert.deepEqual(result, cache);
  assert.deepEqual(progress, ["正在查找国内赛事"]);
});

test("accepts a final data frame without an extra blank line", async () => {
  assert.deepEqual(await readRefreshStream(chunks([`data: ${JSON.stringify({ cache })}`]), () => {}), cache);
});

test("does not report success when the connection closes before a cache arrives", async () => {
  await assert.rejects(readRefreshStream(chunks(['data: {"message":"查找中"}\n\n']), () => {}), /没有收到新的赛事清单.*原清单仍保留/);
});

test("malformed JSON gives an actionable response error", async () => {
  await assert.rejects(readRefreshStream(chunks(['data: {broken}\n\n']), () => {}), /更新响应无法解析.*稍后重试/);
});

test("rejects an invalid cache without replacing the old event list", async () => {
  await assert.rejects(readRefreshStream(chunks(['data: {"cache":{"events":null}}\n\n']), () => {}), /更新结果缺少有效的赛事清单/);
});

test("a service error is not mistaken for a completed update", async () => {
  await assert.rejects(readRefreshStream(chunks(['data: {"error":"upstream unavailable"}\n\n']), () => {}), /更新服务未能完成.*当前赛事清单仍保留/);
});

test("aborting an idle stream ends the wait", async () => {
  const controller = new AbortController();
  const stream = new ReadableStream<Uint8Array>();
  const result = readRefreshStream(stream, () => {}, controller.signal);
  controller.abort();
  await assert.rejects(result, error => error instanceof Error && error.name === "AbortError");
});

test("decodes UTF-8 characters split across byte chunks", async () => {
  const progress: string[] = [];
  const bytes = encoder.encode(`data: ${JSON.stringify({ message: "正在查找全球赛事" })}\n\ndata: ${JSON.stringify({ cache })}\n\n`);
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (let index = 0; index < bytes.length; index++) controller.enqueue(bytes.subarray(index, index + 1));
      controller.close();
    },
  });
  assert.deepEqual(await readRefreshStream(stream, message => progress.push(message)), cache);
  assert.deepEqual(progress, ["正在查找全球赛事"]);
  assert.equal(stream.locked, false);
});

test("joins SSE data lines and ignores comment frames", async () => {
  const progress: string[] = [];
  const stream = chunks([`: keep-alive\r\n\r\ndata: {"message":\r\ndata: "查找中"}\r\n\r\ndata: ${JSON.stringify({ cache })}`]);
  assert.deepEqual(await readRefreshStream(stream, message => progress.push(message)), cache);
  assert.deepEqual(progress, ["查找中"]);
});

test("a completion message alone is never shown as a successful update", async () => {
  const progress: string[] = [];
  await assert.rejects(readRefreshStream(chunks(['data: {"message":"更新完成"}\n\n']), message => progress.push(message)), /没有收到新的赛事清单/);
  assert.deepEqual(progress, []);
});

test("validates nested event and source-report arrays", async () => {
  for (const invalid of [
    { ...cache, events: [{}] },
    { ...cache, report: [{}] },
    { ...cache, report: null },
    { ...cache, updatedAt: 123 },
  ]) {
    const stream = chunks([`data: ${JSON.stringify({ cache: invalid })}\n\n`]);
    await assert.rejects(readRefreshStream(stream, () => {}), /更新结果缺少有效的赛事清单/);
    assert.equal(stream.locked, false);
  }
});

test("accepts valid events and source reports including partial source failures", async () => {
  const completeCache: CacheFile = {
    ...cache,
    events: [cachedEvent],
    report: [{ source: "示例来源", fetched: 0, upstream: null, kept: 0, error: "upstream unavailable" }],
  };
  assert.deepEqual(await readRefreshStream(chunks([`data: ${JSON.stringify({ cache: completeCache })}\n\n`]), () => {}), completeCache);
  const invalidEvent = { ...completeCache, events: [{ ...completeCache.events[0], sources: null }] };
  await assert.rejects(readRefreshStream(chunks([`data: ${JSON.stringify({ cache: invalidEvent })}\n\n`]), () => {}), /更新结果缺少有效的赛事清单/);
});

test("refresh accepts legacy events without optional cover fields", async () => {
  const legacy: CacheFile = { ...cache, events: [cachedEvent] };
  assert.deepEqual(await readRefreshStream(chunks([`data: ${JSON.stringify({ cache: legacy })}\n\n`]), () => {}), legacy);
});

test("refresh retains valid optional cover fields", async () => {
  const illustrated: CacheFile = { ...cache, events: [{
    ...cachedEvent, coverUrl: "https://images.example.com/poster.webp", coverSourceUrl: "https://example.com/event",
  }] };
  assert.deepEqual(await readRefreshStream(chunks([`data: ${JSON.stringify({ cache: illustrated })}\n\n`]), () => {}), illustrated);
});

test("refresh rejects malformed optional cover fields with an actionable retained-list error", async () => {
  for (const fields of [
    { coverUrl: 123 }, { coverUrl: null }, { coverUrl: "" }, { coverUrl: "data:image/png;base64,AA" },
    { coverUrl: "javascript:alert(1)" }, { coverUrl: "/local.png" }, { coverUrl: "https://images.example.com/poster.svg" },
    { coverSourceUrl: [] }, { coverSourceUrl: null }, { coverSourceUrl: "javascript:alert(1)" },
  ]) {
    const invalid = { ...cache, events: [{ ...cachedEvent, ...fields }] };
    await assert.rejects(readRefreshStream(chunks([`data: ${JSON.stringify({ cache: invalid })}\n\n`]), () => {}), /更新结果缺少有效的赛事清单.*当前赛事清单仍保留.*稍后重试/);
  }
});

test("does not expose raw service exceptions", async () => {
  const raw = "Error: upstream token=secret at /server/private.ts:42";
  await assert.rejects(readRefreshStream(chunks([`data: ${JSON.stringify({ error: raw })}\n\n`]), () => {}), error => {
    assert.ok(error instanceof Error);
    assert.match(error.message, /更新服务未能完成.*当前赛事清单仍保留.*稍后重试/);
    assert.ok(!error.message.includes(raw));
    return true;
  });
});

test("aborts immediately even when source cancellation never resolves", { timeout: 1000 }, async () => {
  const controller = new AbortController();
  const stream = new ReadableStream<Uint8Array>({ cancel: () => new Promise(() => {}) });
  const result = readRefreshStream(stream, () => {}, controller.signal);
  controller.abort();
  await assert.rejects(result, error => error instanceof Error && error.name === "AbortError");
  assert.equal(stream.locked, false);
});

test("removes the abort listener when the stream finishes", async context => {
  const controller = new AbortController();
  const remove = context.mock.method(controller.signal, "removeEventListener");
  const stream = chunks([`data: ${JSON.stringify({ cache })}\n\n`]);
  await readRefreshStream(stream, () => {}, controller.signal);
  assert.equal(remove.mock.callCount(), 1);
  assert.equal(remove.mock.calls[0].arguments[0], "abort");
  assert.equal(stream.locked, false);
});

test("disconnecting the API stream keeps the refresh lock until background completion", async () => {
  let finish!: (value: CacheFile) => void;
  let progress!: (message: string) => void;
  const pending = new Promise<CacheFile>(resolve => { finish = resolve; });
  const source = readFileSync(new URL("../app/api/refresh/route.ts", import.meta.url), "utf8");
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText;
  const exported: { POST?: () => Promise<Response> } = {};
  new Function("require", "exports", compiled)((specifier: string) => {
    if (specifier === "@/lib/refresh-lock") return { acquireRefreshLock: async () => ({ run: (action: () => Promise<unknown>) => action(), release: async () => {} }) };
    assert.equal(specifier, "@/lib/pipeline");
    return { refreshAll: (onProgress: typeof progress) => { progress = onProgress; return pending; } };
  }, exported);
  assert.ok(exported.POST);
  const response = await exported.POST();
  assert.equal(response.status, 200);
  const stopped = response.body!.cancel();
  try {
    assert.equal((await exported.POST()).status, 409);
    assert.doesNotThrow(() => progress("客户端断连后的进度"));
  } finally {
    finish(cache);
    await stopped;
    await new Promise(resolve => setImmediate(resolve));
  }
  const next = await exported.POST();
  assert.equal(next.status, 200);
  await next.body!.cancel();
});

function isolatedRefreshHook(initialCache: CacheFile, responseCache: CacheFile) {
  // Substitute the React host and HTTP boundary to run the real async hook
  // without a browser; the root integration check covers rendered React UI.
  const slots: unknown[] = [];
  const cleanups: Array<() => void> = [];
  let cursor = 0;
  const react = {
    useState<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = initial;
      return [slots[index] as T, (value: T) => { slots[index] = value; }];
    },
    useRef<T>(initial: T) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: initial };
      return slots[index];
    },
    useCallback<T>(callback: T) { return callback; },
    useEffect(effect: () => (() => void) | void) {
      const index = cursor++;
      if (!(index in slots)) {
        slots[index] = true;
        const cleanup = effect();
        if (cleanup) cleanups.push(cleanup);
      }
    },
  };
  const source = readFileSync(new URL("../components/calendar/useEventRefresh.ts", import.meta.url), "utf8");
  const compiled = transpileModule(source, { compilerOptions: { module: ModuleKind.CommonJS } }).outputText;
  const exported = {} as { useEventRefresh: typeof useEventRefresh };
  new Function("require", "exports", "fetch", compiled)((specifier: string) => {
    if (specifier === "react") return react;
    assert.equal(specifier, "@/lib/refresh-stream");
    return { readRefreshStream, RefreshStreamError };
  }, exported, async () => new Response(chunks([`data: ${JSON.stringify({ cache: responseCache })}\n\n`])));
  return {
    render() { cursor = 0; return exported.useEventRefresh(initialCache); },
    unmount() { cleanups.forEach(cleanup => cleanup()); },
  };
}

test("the refresh hook rejects an all-failed cache and preserves the displayed events", async () => {
  const original: CacheFile = { ...cache, events: [cachedEvent] };
  const allFailed: CacheFile = { ...cache, updatedAt: "2026-12-11T09:00:00Z", report: [{ source: "失败来源", fetched: 0, upstream: null, kept: 0, error: "" }] };
  const hook = isolatedRefreshHook(original, allFailed);
  try {
    await hook.render().refresh();
    const state = hook.render();
    assert.equal(state.cache, original);
    assert.equal(state.outcome, "error");
    assert.match(state.status, /本次更新.*全部失败.*旧清单.*保留.*稍后重试/);
    assert.equal(state.busy, false);
  } finally { hook.unmount(); }
});

test("the refresh hook preserves the displayed events when an optional cover field is invalid", async () => {
  const original: CacheFile = { ...cache, events: [cachedEvent] };
  const invalid = { ...cache, events: [{ ...cachedEvent, coverUrl: 123 }] } as unknown as CacheFile;
  const hook = isolatedRefreshHook(original, invalid);
  try {
    await hook.render().refresh();
    const state = hook.render();
    assert.equal(state.cache, original);
    assert.equal(state.outcome, "error");
    assert.match(state.status, /当前赛事清单仍保留.*稍后重试/);
    assert.equal(state.busy, false);
  } finally { hook.unmount(); }
});

test("the refresh hook accepts partial source failure and explains it", async () => {
  const partial: CacheFile = { ...cache, events: [cachedEvent], report: [
    { source: "失败来源", fetched: 0, upstream: null, kept: 0, error: "upstream unavailable" },
    { source: "connpass", fetched: 0, upstream: null, kept: 0, error: "CONNPASS_API_KEY_MISSING" },
    { source: "正常来源", fetched: 1, upstream: 1, kept: 1 },
  ] };
  const hook = isolatedRefreshHook(cache, partial);
  try {
    await hook.render().refresh();
    const state = hook.render();
    assert.deepEqual(state.cache, partial);
    assert.equal(state.outcome, "success");
    assert.match(state.status, /1 个来源更新失败/);
  } finally { hook.unmount(); }
});

test("待授权和首次同步不算更新失败，其他来源正常时无需重试", async () => {
  for (const [error, reason] of [["CONNPASS_API_KEY_MISSING", "授权"], ["CONNPASS_SYNC_PENDING", "首次同步"]]) {
    const updated: CacheFile = { ...cache, events: [cachedEvent], report: [
      { source: "connpass", fetched: 0, upstream: null, kept: 0, error },
      { source: "可用来源", fetched: 1, upstream: 1, kept: 1 },
    ] };
    const hook = isolatedRefreshHook(cache, updated);
    try {
      await hook.render().refresh();
      const state = hook.render();
      assert.equal(state.outcome, "success");
      assert.deepEqual(state.cache, updated);
      assert.ok(state.status.includes("已更新") && state.status.includes(reason));
      assert.doesNotMatch(state.status, /失败|重试|CONNPASS_/);
    } finally { hook.unmount(); }
  }
});

test("待授权不算成功，其他来源全部失败或没有可更新来源时保留旧清单", async () => {
  const original = { ...cache, events: [cachedEvent] };
  const pending = { source: "connpass", fetched: 0, upstream: null, kept: 0, error: "CONNPASS_API_KEY_MISSING" };
  const failed = { source: "失败来源", fetched: 0, upstream: null, kept: 0, error: "timeout" };
  for (const report of [[pending], [pending, failed]]) {
    const hook = isolatedRefreshHook(original, { ...cache, report });
    try {
      await hook.render().refresh();
      const state = hook.render();
      assert.equal(state.cache, original);
      assert.equal(state.outcome, "error");
      assert.match(state.status, report.length === 1 ? /等待授权.*旧清单.*保留/ : /全部失败.*旧清单.*稍后重试/);
    } finally { hook.unmount(); }
  }
});

test("the refresh hook accepts a healthy source with a genuinely empty result", async () => {
  const empty: CacheFile = { ...cache, report: [{ source: "正常来源", fetched: 0, upstream: 0, kept: 0 }] };
  const hook = isolatedRefreshHook({ ...cache, events: [cachedEvent] }, empty);
  try {
    await hook.render().refresh();
    const state = hook.render();
    assert.deepEqual(state.cache, empty);
    assert.equal(state.outcome, "success");
  } finally { hook.unmount(); }
});

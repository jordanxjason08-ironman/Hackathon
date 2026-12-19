import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from "typescript";
import * as visitPaths from "./visit-paths";
import type { VisitTracker } from "../components/VisitTracker";

const source = readFileSync(new URL("../components/VisitTracker.tsx", import.meta.url), "utf8");
const compiled = transpileModule(source, { compilerOptions: { jsx: JsxEmit.ReactJSX, module: ModuleKind.CommonJS, target: ScriptTarget.ES2022 } }).outputText;

// Exercise the component's real listeners with an isolated clock, browser events and transport.
function tracker(initial: DocumentVisibilityState, acceptBeacon = true, referrer = "") {
  let now = 0;
  const clock = { now: () => now };
  const page = Object.assign(new EventTarget(), { visibilityState: initial, referrer });
  const browser = Object.assign(new EventTarget(), { location: { origin: "https://example.org" } });
  let address = new URL(browser.location.origin);
  const ref = { current: null };
  const store = { getItem: () => "a".repeat(32) };
  const sent: Promise<string>[] = [];
  const navigator = { sendBeacon(_url: string, body: Blob) {
    if (acceptBeacon) sent.push(body.text());
    return acceptBeacon;
  } };
  const fetch = async (_url: string, options: { body: string }) => { sent.push(Promise.resolve(options.body)); };
  let cleanup: (() => void) | void;
  let previous: unknown[] | undefined;
  const modules = {
    "@/lib/visit-paths": visitPaths,
    "next/navigation": { usePathname: () => address.pathname, useSearchParams: () => address.searchParams },
    "react/jsx-runtime": { jsx(component: () => void) { component?.(); } },
    react: {
      useRef: () => ref,
      useEffect(effect: () => (() => void) | void, deps: unknown[]) {
        if (previous && previous.every((x, i) => deps[i] === x)) return;
        previous = deps;
        cleanup?.();
        cleanup = effect();
      },
    },
  };
  const target = {} as { VisitTracker: typeof VisitTracker };
  new Function("require", "exports", "document", "window", "navigator", "localStorage", "sessionStorage", "fetch", "performance", "Date", compiled)(
    (id: keyof typeof modules) => modules[id], target, page, browser, navigator, store, store, fetch, clock, clock,
  );
  target.VisitTracker();
  return {
    advance(ms: number) { now += ms; },
    visibility(value: DocumentVisibilityState) { page.visibilityState = value; page.dispatchEvent(new Event("visibilitychange")); },
    lifecycle(name: "pagehide" | "pageshow") { browser.dispatchEvent(new Event(name)); },
    unmount() { cleanup?.(); },
    navigate(path: string) {
      address = new URL(path, browser.location.origin);
      target.VisitTracker();
    },
    async views() {
      return (await Promise.all(sent)).map(body => JSON.parse(body)).filter(row => row.kind === "view");
    },
    async stays() {
      const rows = (await Promise.all(sent)).map(body => JSON.parse(body));
      assert.equal(rows.filter(row => row.kind === "view").length, 1);
      return rows.filter(row => row.kind === "stay").map(row => row.ms);
    },
  };
}

test("切到后台再离开、卸载只结算一次，后台时间不计入停留", async () => {
  const page = tracker("visible");
  page.advance(900);
  page.visibility("hidden");
  page.advance(20 * 60_000);
  page.lifecycle("pagehide");
  page.advance(1000);
  page.unmount();
  assert.deepEqual(await page.stays(), [900]);
});

test("后台打开且从未显示的页面没有停留时间", async () => {
  const page = tracker("hidden");
  page.advance(45_000);
  page.lifecycle("pagehide");
  page.unmount();
  assert.deepEqual(await page.stays(), []);
});

test("后台打开后只累计可见区间，重复可见事件不重置起点", async () => {
  const page = tracker("hidden");
  page.advance(45_000);
  page.visibility("visible");
  page.advance(900);
  page.visibility("visible");
  page.advance(1300);
  page.visibility("hidden");
  page.advance(10_000);
  page.visibility("visible");
  page.advance(1500);
  page.unmount();
  assert.deepEqual(await page.stays(), [2200, 1500]);
});

test("离开事件先到、页面从缓存恢复时重启计时，短于半秒的停留不上传", async () => {
  const page = tracker("visible");
  page.advance(1400);
  page.lifecycle("pagehide");
  page.advance(30_000);
  page.lifecycle("pageshow");
  page.advance(500);
  page.lifecycle("pagehide");
  page.advance(10_000);
  page.lifecycle("pageshow");
  page.advance(499);
  page.unmount();
  assert.deepEqual(await page.stays(), [1400, 500]);
});

test("浏览器拒绝入队时用 keepalive 请求补报一次", async () => {
  const page = tracker("visible", false);
  page.advance(2500);
  page.visibility("hidden");
  page.lifecycle("pagehide");
  page.unmount();
  assert.deepEqual(await page.stays(), [2500]);
});

test("搜索、筛选、关闭弹窗与查看流量看板均不重复记浏览，详情弹窗与完整页共享一次浏览", async () => {
  const page = tracker("visible", true, "https://www.example.net/page?keyword=private");
  page.navigate("/?q=private&view=discovery&region=china");
  page.navigate("/?event=1234abcd");
  page.navigate("/");
  page.navigate("/?event=1234abcd");
  page.navigate("/event/1234abcd");
  page.navigate("/stats");
  page.navigate("/stats?range=7");
  page.navigate("/admin/traffic");
  page.navigate("/admin/traffic?range=30");
  page.navigate("/?view=calendar");
  page.navigate("/?view=calendar&month=2026-12");
  page.navigate("/events/registration");
  page.navigate("/api/refresh");
  page.navigate("/unrecognized");
  page.unmount();
  const rows = await page.views();
  assert.deepEqual(rows.map(row => row.path), ["/", "/event/1234abcd", "/event/1234abcd", "/calendar", "/events/registration"]);
  assert.ok(rows.every(row => row.source === "example.net"));
  assert.ok(!JSON.stringify(rows).includes("private"));
});

test("仅传递来源主机，自站跳转、缺少来源及 IP 均单独处理", async () => {
  for (const [referrer, expected] of [
    ["", "direct"], ["https://example.org/event/1234abcd", "internal"],
    ["http://192.168.0.1:9000/secret", undefined], ["not a URL", undefined],
    ["https://news.example.net:9000/secret", "example.net"],
  ] as const) {
    const page = tracker("visible", true, referrer);
    assert.equal((await page.views())[0].source, expected);
    page.unmount();
  }
});

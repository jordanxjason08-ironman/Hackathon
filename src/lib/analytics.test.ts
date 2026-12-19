import assert from "node:assert/strict";
import test from "node:test";
import { acceptVisit, rowsInWindow, trafficReport, visitWindow, type VisitRow } from "./analytics";
import { sourceDomain } from "./visit-paths";
import { POST } from "../app/api/visit/route";

const vid = "a".repeat(32), sid = "b".repeat(32);
const home: VisitRow = { t: "2026-12-19T01:05:00.000Z", path: "/", vid, sid, kind: "view" };
const event = { ...home, t: "2026-12-19T05:15:00.000Z", path: "/event/1234abcd" };
const day = visitWindow("today", "", "", "2026-12-19");

test("按北京时间划分半开区间，跨年、自定义日期、月末和闰日均可用", () => {
  assert.equal(day.start, Date.parse("2026-12-18T16:00:00Z"));
  assert.equal(day.end, Date.parse("2026-12-19T16:00:00Z"));
  const rows = ["2026-12-18T15:59:59Z", "2026-12-18T16:00:00Z", "2026-12-19T15:59:59Z", "2026-12-19T16:00:00Z"].map(t => ({ ...home, t }));
  assert.deepEqual(rowsInWindow(rows, day.start, day.end), rows.slice(1, 3));
  const leap = visitWindow("custom", "2024-02-28", "2024-02-29", "2026-01-05");
  assert.equal(leap.end! - leap.start!, 2 * 86_400_000);
  assert.equal(visitWindow("7", "", "", "2026-01-03").start, Date.parse("2025-12-27T16:00:00Z"));
  assert.equal(visitWindow("30", "", "", "2026-03-15").start, Date.parse("2026-02-13T16:00:00Z"));
  assert.deepEqual(visitWindow("custom", "2026-02-29", "2026-03-02", "2026-12-19"), day);
});

test("同一访客跨标签页只计一个 UV，跨视图计 PV，最近访问与时长按会话汇总", () => {
  const rows: VisitRow[] = [
    { ...event, kind: "stay", ms: 12_000 },
    { ...home, t: "2026-12-19T06:01:00.000Z", sid: "d".repeat(32), source: "direct", device: "手机" },
    { ...home, path: "/calendar", vid: "f".repeat(32), source: "internal" },
    { ...event, source: "example.org" },
    { ...home, source: "alice.github.io", device: "电脑" },
    { ...home, sid: "e".repeat(32), kind: "stay", ms: 80_000 },
  ];
  const report = trafficReport(rows, day);
  assert.deepEqual([report.uv, report.pv, report.visits, report.avgStayMs], [2, 4, 3, 4000]);
  assert.equal(report.trend.length, 24);
  assert.equal(report.trend[9].uv, 2);
  assert.equal(report.trend[9].pv, 2);
  assert.equal(report.trend[13].pv, 1);
  assert.equal(report.sessions[0].visitor, report.sessions[1].visitor);
  assert.notEqual(report.sessions[0].visitor, report.sessions[2].visitor);
  assert.match(report.sessions[0].visitor, /^[A-F0-9]{8}$/);
  assert.equal(report.sessions[1].lastPath, event.path);
  assert.equal(report.sessions[1].pages, 2);
  assert.equal(report.sessions[1].source, "github.io");
  assert.equal(report.sessions[1].stayMs, 12_000);
  assert.deepEqual(report.events, [{ name: "1234abcd", count: 1 }]);
  assert.ok([vid, sid, "alice", "example.org"].every(value => !JSON.stringify(report).includes(value)));
});

test("旧记录保留匿名统计且来源、设备显示未知，空区间不伪造数据", () => {
  const report = trafficReport([home], day);
  assert.equal(report.visits, 1);
  assert.equal(report.sources[0].name, "未知");
  assert.equal(report.devices[0].name, "未知");
  assert.equal(report.trend.filter(point => point.uv).length, 1);
  const empty = trafficReport([], day);
  assert.deepEqual([empty.pv, empty.uv, empty.visits], [0, 0, 0]);
  assert.deepEqual(empty.trend, []);
});

test("取主域时不保存 IP、查询词、子域用户名、路径、登录凭据或原始 UA", () => {
  for (const source of ["127.0.0.1", "[::1]", "accounts.example.com?id=123", "a@site.cn", "site.local", "example.org/user", "localhost", "192.168.0.1:9000"]) {
    assert.equal(acceptVisit({ ...home, source })?.source, undefined);
  }
  assert.equal(sourceDomain("private.app.google.com.hk"), "google.com.hk");
  const row = acceptVisit({ ...home, source: "user.github.io", name: "private", ip: "192.168.1.1", device: "电脑" }, "private iPhone Mobile");
  assert.equal(row?.device, "手机");
  assert.equal(row?.source, "github.io");
  assert.ok(!JSON.stringify(row).includes("private"));
  assert.ok(!JSON.stringify(row).includes("192.168"));
  assert.equal(acceptVisit(home, "iPad Mobile")?.device, "平板");
  assert.equal(acceptVisit(home, "Windows NT")?.device, "电脑");
});

test("统计入口仅接受已有页面与匿名标识，停留时长封顶", () => {
  for (const path of ["/stats", "/stats?range=all", "/admin/traffic", "/admin/traffic/session", "/api/visit", "/event/1234abcd?name=Bob", "/profile/alice", "//example.org", "/events/alice"]) {
    assert.equal(acceptVisit({ ...home, path }), null);
  }
  for (const path of ["/", "/calendar", "/list", "/events", "/events/ai", "/events/china", "/events/online", "/events/registration", "/event/ab12d435"]) {
    assert.equal(acceptVisit({ ...home, path })?.path, path);
  }
  assert.equal(acceptVisit({ ...home, vid: "name" }), null);
  assert.equal(acceptVisit({ ...home, sid: "user" }), null);
  assert.equal(acceptVisit({ ...home, kind: "stay", ms: -1 }), null);
  assert.equal(acceptVisit({ ...home, kind: "stay", ms: 2_000_000 })?.ms, 1_800_000);
});

test("拒绝跨站、非 JSON、损坏和分块超限请求，未写入访问记录", async () => {
  const request = (body: string, headers: Record<string, string> = {}) => POST(new Request("https://example.org/api/visit", {
    method: "POST", headers: { "content-type": "application/json", ...headers }, body,
  }));
  assert.equal((await request("{}", { "sec-fetch-site": "cross-site" })).status, 403);
  assert.equal((await request("{}", { "content-type": "text/plain" })).status, 415);
  assert.equal((await request("{bad")).status, 400);
  assert.equal((await request("a".repeat(1025))).status, 413);
  assert.equal((await request(JSON.stringify({ ...home, path: "/stats" }))).status, 400);
});

import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { UpdateStatus } from "../components/UpdateStatus";

test("the visible update time remains the successful fetch time when daily cleanup runs later", () => {
  const html = renderToStaticMarkup(createElement(UpdateStatus, { cache: { updatedAt: "2026-12-11T13:57:37.174Z", lastCleanupAt: "2026-12-12T09:15:00Z", automaticUpdates: true, events: [], report: [] } }));
  assert.ok(html.includes("2026/12/11 21:57:37"));
  assert.ok(html.includes("北京时间"));
  assert.ok(html.includes("每月1日和16日03:00自动更新"));
  assert.ok(html.includes("过期赛事每天清理"));
  assert.equal(html.includes("2026/12/12 17:15"), false);
});

test("legacy caches never promise an automatic schedule before it has been enabled", () => {
  const html = renderToStaticMarkup(createElement(UpdateStatus, { cache: { updatedAt: null, events: [], report: [] } }));
  assert.ok(html.includes("尚未成功更新赛事"));
  assert.equal(html.includes("自动更新"), false);
});

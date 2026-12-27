import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as React from "react";
import * as jsx from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import { JsxEmit, ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { UpdateStatus } from "../components/UpdateStatus";
import { useEventRefresh } from "../components/calendar/useEventRefresh";
import * as search from "./search";
import { StructuredData } from "../components/StructuredData";
import * as discovery from "./discovery";
import type { CacheFile } from "./types";

function load(file: string, dependencies: Record<string, unknown>) {
  const code = transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2017, jsx: JsxEmit.ReactJSX } }).outputText;
  const exported: Record<string, unknown> = {};
  new Function("require", "exports", code)((name: string) => { assert.ok(name in dependencies, name); return dependencies[name]; }, exported);
  return exported;
}

for (const view of ["discovery", "calendar"]) test(`the actual page and Board preserve automatic-update metadata on initial ${view} load`, () => {
  const cache: CacheFile = { updatedAt: "2026-12-11T13:57:37Z", events: [], report: [], automaticUpdates: true, lastCleanupAt: "2026-12-12T08:00:00Z", lastScheduledSlot: "2026-12-01" };
  const visible = ({ feed }: { feed: { cache: CacheFile } }) => {
    assert.deepEqual(feed.cache, cache);
    return React.createElement(UpdateStatus, { cache: feed.cache });
  };
  const board = load("../components/Board.tsx", {
    react: React, "react/jsx-runtime": jsx,
    "next/navigation": { useSearchParams: () => new URLSearchParams({ view }) },
    "@/lib/discovery": discovery, "./calendar/useEventRefresh": { useEventRefresh },
    "./CalendarBoard": { CalendarBoard: visible }, "./discovery/DiscoveryBoard": { DiscoveryBoard: visible },
  });
  const page = load("../components/Home.tsx", {
    react: React, "react/jsx-runtime": jsx, "@/components/Board": board,
    "@/lib/search": search, "@/lib/discovery": discovery, "@/components/StructuredData": { StructuredData },
    "@/lib/dates": { todayISO: () => "2026-12-12" }, "@/lib/store": { readCache: () => cache },
  });
  const html = renderToStaticMarkup(React.createElement(page.Home as React.ComponentType));
  assert.ok(html.includes("每月1日和16日03:00自动更新"));
  assert.ok(html.includes("2026/12/11 21:57:37"));
});

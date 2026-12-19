import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createRequire } from "node:module";
import test from "node:test";
import { ModuleKind, ScriptTarget, transpileModule } from "typescript";
import { withRefreshLock } from "./refresh-lock";
import type { CacheFile } from "./types";

const require = createRequire(import.meta.url);
function isolatedStore(directory: string): typeof import("./store") {
  const compiled = transpileModule(fs.readFileSync(new URL("./store.ts", import.meta.url), "utf8"), { compilerOptions: { module: ModuleKind.CommonJS, target: ScriptTarget.ES2017, esModuleInterop: true } }).outputText;
  const exports = {};
  new Function("require", "exports", "process", compiled)(require, exports, { cwd: () => directory, pid: process.pid });
  return exports as typeof import("./store");
}

test("cache writes retain a recoverable previous version and preserve scheduling metadata", async context => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hackathon-store-")); context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.join(directory, "data"));
  const old: CacheFile = { updatedAt: "2026-12-10T03:00:00Z", events: [], report: [] };
  const raw = JSON.stringify(old); fs.writeFileSync(path.join(directory, "data/events.json"), raw);
  const next = { ...old, automaticUpdates: true, lastCleanupAt: "2026-12-12T03:00:00Z", lastScheduledSlot: "2026-12-01" };
  const store = isolatedStore(directory);
  await withRefreshLock(async () => store.writeCache(next), path.join(directory, "data/refresh.lock"));
  const backups = fs.existsSync(path.join(directory, "data/backups")) ? fs.readdirSync(path.join(directory, "data/backups")) : [];
  assert.equal(backups.length, 1, "旧缓存没有保存恢复副本");
  assert.equal(fs.readFileSync(path.join(directory, "data/backups", backups[0]), "utf8"), raw);
  assert.deepEqual(store.readCache(), next);
});

test("a malformed existing cache is never silently overwritten by scheduled maintenance", async context => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "hackathon-store-")); context.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  fs.mkdirSync(path.join(directory, "data")); const file = path.join(directory, "data/events.json"); fs.writeFileSync(file, "broken json");
  const store = isolatedStore(directory);
  await withRefreshLock(async () => assert.throws(() => store.writeCache({ updatedAt: null, events: [], report: [] }), /缓存.*损坏|缓存.*格式/), path.join(directory, "data/refresh.lock"));
  assert.equal(fs.readFileSync(file, "utf8"), "broken json");
});

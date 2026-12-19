import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as delay } from "node:timers/promises";
import test from "node:test";
import { acquireRefreshLock, withRefreshLock } from "./refresh-lock";

test("the actual OS mutex rejects a second owner and releases after an exception", async context => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hackathon-lock-")); context.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "refresh.lock");
  const lease = await acquireRefreshLock(file);
  await assert.rejects(acquireRefreshLock(file), /更新.*进行/);
  await lease.release();
  await assert.rejects(withRefreshLock(async () => { throw new Error("test failure"); }, file), /test failure/);
  await withRefreshLock(async () => {}, file);
});

test("the maintenance caller can reuse its own mutex while invoking the refresh pipeline", async context => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hackathon-lock-")); context.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "refresh.lock");
  const value = await withRefreshLock(() => withRefreshLock(async () => 42, file), file);
  assert.equal(value, 42);
});

test("a crashed owning Node process cannot leave the mutex permanently locked", async context => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hackathon-lock-")); context.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, "refresh.lock"), modulePath = path.resolve("src/lib/refresh-lock.ts");
  const child = spawn(process.execPath, ["--import", "tsx", "-e", `require(${JSON.stringify(modulePath)}).withRefreshLock(async()=>{console.log('ready');await new Promise(()=>{});},${JSON.stringify(file)})`], { stdio: ["ignore", "pipe", "pipe"] });
  context.after(() => child.kill("SIGKILL"));
  await once(child.stdout, "data"); const exited = once(child, "exit"); child.kill("SIGKILL"); await exited;
  let acquired = false;
  for (let i = 0; i < 30; i++) { try { await withRefreshLock(async () => { acquired = true; }, file); break; } catch { await delay(25); } }
  assert.equal(acquired, true);
});

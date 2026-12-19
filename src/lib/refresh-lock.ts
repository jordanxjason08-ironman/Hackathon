import { AsyncLocalStorage } from "node:async_hooks";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

export class RefreshBusyError extends Error {
  constructor() { super("已有更新或清理正在进行，请稍后重试。"); }
}

// Kernel-owned POSIX lock: when Node crashes, its stdin pipe closes and the
// helper exits. No stale PID files, time-based lock stealing or npm native addon.
const LOCK_HELPER = `import fcntl, os, sys
fd = os.open(sys.argv[1], os.O_RDWR | os.O_CREAT, 0o600)
try:
    fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
except BlockingIOError:
    sys.exit(75)
print("locked", flush=True)
sys.stdin.buffer.read()
`;

interface Lease {
  file: string;
  assertActive(): void;
  run<T>(action: () => Promise<T>): Promise<T>;
  release(): Promise<void>;
}
const context = new AsyncLocalStorage<Lease>();
const defaultFile = () => path.join(process.cwd(), "data", "refresh.lock");

export async function acquireRefreshLock(file = defaultFile()): Promise<Lease> {
  // Runtime state is not a build asset; callers use the shared data directory.
  file = path.resolve(/* turbopackIgnore: true */ file);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const child = spawn("python3", ["-u", "-c", LOCK_HELPER, file], { stdio: ["pipe", "pipe", "pipe"] });
  let active = false, released = false;
  const closed = new Promise<void>(resolve => { child.once("close", () => { active = false; resolve(); }); child.once("error", () => { active = false; resolve(); }); });
  await new Promise<void>((resolve, reject) => {
    let ready = false, output = "";
    child.stdout.on("data", chunk => { output += String(chunk); if (!ready && output.includes("locked\n")) { ready = true; active = true; resolve(); } });
    child.stderr.resume();
    child.once("error", () => reject(new Error("无法取得更新锁，请维护者检查服务器Python运行环境。")));
    child.once("close", code => { if (!ready) reject(code === 75 ? new RefreshBusyError() : new Error("无法取得更新锁，赛事数据未写入，请稍后重试。")); });
  });
  child.stdin.on("error", () => { active = false; });
  const lease: Lease = {
    file,
    assertActive() { if (!active || released) throw new Error("更新锁已失效，赛事数据未写入，请稍后重试。"); },
    run(action) { lease.assertActive(); return context.run(lease, action); },
    async release() { if (released) return; released = true; active = false; child.stdin.end(); await closed; },
  };
  return lease;
}

export async function withRefreshLock<T>(action: () => Promise<T>, file = defaultFile()): Promise<T> {
  const current = context.getStore();
  if (current?.file === path.resolve(/* turbopackIgnore: true */ file)) { current.assertActive(); return action(); }
  const lease = await acquireRefreshLock(file);
  try { return await lease.run(action); } finally { await lease.release(); }
}

export function assertRefreshLock(): void {
  const lease = context.getStore();
  if (!lease) throw new Error("缓存写入缺少更新锁，赛事数据未写入。");
  lease.assertActive();
}

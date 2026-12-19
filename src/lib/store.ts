import fs from "fs";
import path from "path";
import { randomUUID } from "node:crypto";
import { isCacheFile } from "./refresh-stream";
import { assertRefreshLock } from "./refresh-lock";
import type { CacheFile } from "./types";

const dataDir = path.join(process.cwd(), "data");
const cachePath = path.join(dataDir, "events.json");
const translationPath = path.join(dataDir, "translations.json");

function ensure() {
  fs.mkdirSync(dataDir, { recursive: true });
}

export function readCache(): CacheFile {
  try {
    const raw = fs.readFileSync(cachePath, "utf8");
    const parsed = JSON.parse(raw) as CacheFile;
    return {
      updatedAt: parsed.updatedAt ?? null,
      events: parsed.events ?? [],
      report: parsed.report ?? [],
      ...(typeof parsed.automaticUpdates === "boolean" ? { automaticUpdates: parsed.automaticUpdates } : {}),
      ...(typeof parsed.lastCleanupAt === "string" ? { lastCleanupAt: parsed.lastCleanupAt } : {}),
      ...(typeof parsed.lastScheduledSlot === "string" ? { lastScheduledSlot: parsed.lastScheduledSlot } : {}),
    };
  } catch {
    return { updatedAt: null, events: [], report: [] };
  }
}

export function writeCache(cache: CacheFile) {
  assertRefreshLock();
  if (!isCacheFile(cache)) throw new Error("新赛事缓存格式错误，原清单已保留。");
  readCacheForUpdate();
  atomicWrite(cachePath, JSON.stringify(cache));
}

export function readCacheForUpdate(): CacheFile {
  try {
    const cache: unknown = JSON.parse(fs.readFileSync(cachePath, "utf8"));
    if (!isCacheFile(cache)) throw new Error("invalid cache");
    return cache;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { updatedAt: null, events: [], report: [] };
    throw new Error("已有赛事缓存损坏或格式错误，本次未覆盖，请维护者检查备份后恢复。");
  }
}

export function readTranslations(): Record<string, string> {
  try {
    return JSON.parse(fs.readFileSync(translationPath, "utf8")) as Record<string, string>;
  } catch {
    return {};
  }
}

export function writeTranslations(map: Record<string, string>) {
  assertRefreshLock();
  atomicWrite(translationPath, JSON.stringify(map, null, 2));
}

function atomicWrite(file: string, content: string) {
  ensure();
  const backupDir = path.join(dataDir, "backups");
  if (fs.existsSync(file)) {
    const previous = fs.readFileSync(file, "utf8");
    if (previous === content) return;
    fs.mkdirSync(backupDir, { recursive: true, mode: 0o700 });
    fs.copyFileSync(file, path.join(backupDir, `${path.basename(file, ".json")}-${new Date().toISOString().replace(/[:.]/g, "-")}-${randomUUID()}.json`), fs.constants.COPYFILE_EXCL);
  }
  const temporary = path.join(dataDir, `.update-${randomUUID()}.tmp`);
  try {
    const descriptor = fs.openSync(temporary, "wx", 0o600);
    try { fs.writeFileSync(descriptor, content); fs.fsyncSync(descriptor); } finally { fs.closeSync(descriptor); }
    assertRefreshLock();
    fs.renameSync(temporary, file);
  } finally { if (fs.existsSync(temporary)) fs.unlinkSync(temporary); }
  if (fs.existsSync(backupDir)) {
    const prefix = path.basename(file, ".json");
    const backups = fs.readdirSync(backupDir).filter(name => new RegExp(`^${prefix}-\\d{4}-\\d{2}-\\d{2}T[\\dZ-]+-[a-f\\d-]{36}\\.json$`).test(name)).sort().reverse();
    for (const name of backups.slice(30)) fs.unlinkSync(path.join(backupDir, name));
  }
}

export function readEvent(id: string) {
  return readCache().events.find((event) => event.id === id) ?? null;
}

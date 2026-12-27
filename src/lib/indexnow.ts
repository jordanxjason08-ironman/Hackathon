import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { englishSummary, englishTitle } from "./english";
import { directoryEvents, eventPath, guidePath, guides, siteUrl } from "./search";
import { readCacheForUpdate } from "./store";
import { withRefreshLock } from "./refresh-lock";
import { todayISO } from "./dates";
import type { EventItem } from "./types";

const data = path.join(process.cwd(), "data");
const stateFile = path.join(data, "indexnow-state.json");
const fingerprint = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
type State = Record<string, string>;
const rootSite = new URL(siteUrl).pathname === "/";

// Path-only snapshots from the previous site must not suppress discovery on a new host.
export function previousForSite(saved: unknown): State {
  if (!saved || typeof saved !== "object" || !("site" in saved) || saved.site !== siteUrl) return {};
  if (!("paths" in saved) || !saved.paths || typeof saved.paths !== "object" || Array.isArray(saved.paths)) {
    throw new Error("无法读取本站索引记录，请核对备份后重试。");
  }
  return saved.paths as State;
}

export function searchState(events: EventItem[], today: string): State {
  const rows = directoryEvents(events, today);
  const state: State = {};
  for (const event of rows) {
    state[eventPath(event.id)] = fingerprint(["bilingual-v1", event]);
    state["/en" + eventPath(event.id)] = fingerprint([event, englishTitle(event), englishSummary(event)]);
  }
  for (const guide of guides) {
    const group = directoryEvents(rows, today, guide.slug);
    if (group.length) for (const prefix of ["", "/en"]) {
      state[prefix + guidePath(guide.slug)] = fingerprint(group.map(e => state[prefix + eventPath(e.id)]));
    }
  }
  // Subdirectory validation only covers URLs below its key file's directory.
  if (rootSite && rows.length) state["/"] = fingerprint([siteUrl, state["/events"]]);
  if (rows.length) state["/en"] = fingerprint([siteUrl, state["/en/events"]]);
  return state;
}

export function changedUrls(previous: State, next: State) {
  return [...new Set([...Object.keys(previous), ...Object.keys(next)])]
    .filter(key => ((rootSite && key === "/") || key === "/en" || /^(?:\/en)?\/(?:event\/[a-f0-9]{8}|events(?:\/(?:china|online|registration|ai|hardware|students|web3))?)$/.test(key)) && previous[key] !== next[key])
    .map(key => siteUrl + key);
}

// The opt-in ownership file is public by design. No GitHub or application credential is used.
export function indexNowKey() {
  try {
    const key = fs.readFileSync(path.join(data, "indexnow-key.txt"), "utf8").trim();
    return /^[a-zA-Z0-9-]{8,128}$/.test(key) ? key : null;
  } catch { return null; }
}

export async function submitUpdates() {
  const key = indexNowKey();
  if (!key) return { submitted: 0, status: "disabled" };
  return withRefreshLock(async () => {
    const previous = fs.existsSync(stateFile) ? previousForSite(JSON.parse(fs.readFileSync(stateFile, "utf8"))) : {};
    const next = searchState(readCacheForUpdate().events, todayISO());
    const urlList = changedUrls(previous, next);
    if (!urlList.length) return { submitted: 0, status: "unchanged" };
    if (!Object.keys(next).some(key => key.startsWith("/event/")) || urlList.length > 10000) throw new Error("请检查赛事索引数量，已暂停提交。");
    const response = await fetch("https://api.indexnow.org/indexnow", {
      method: "POST", signal: AbortSignal.timeout(10000), redirect: "error",
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ host: new URL(siteUrl).hostname, key, keyLocation: siteUrl + "/indexnow.txt", urlList }),
    });
    await response.body?.cancel();
    if (response.status !== 200 && response.status !== 202) throw new Error("IndexNow HTTP " + response.status);
    const tmp = path.join(data, ".update-" + randomUUID() + ".tmp");
    try {
      fs.writeFileSync(tmp, JSON.stringify({ site: siteUrl, paths: next }), { flag: "wx", mode: 0o600 });
      fs.renameSync(tmp, stateFile);
    } finally {
      if (fs.existsSync(tmp)) fs.unlinkSync(tmp);
    }
    return { submitted: urlList.length, status: response.status };
  });
}

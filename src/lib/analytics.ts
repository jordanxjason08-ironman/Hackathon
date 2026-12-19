import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { addDays, todayISO } from "./dates";
import { isVisitPath, sourceDomain } from "./visit-paths";

const filePath = path.join(process.cwd(), "data", "visits.jsonl");
const MAX_STAY_MS = 30 * 60 * 1000;
const DAY = 86_400_000;
const ID = /^[a-f0-9]{32}$/;
const DEVICES = ["手机", "平板", "电脑"] as const;

export type VisitRow = {
  t: string;
  kind: "view" | "stay";
  vid: string;
  sid: string;
  path: string;
  ms?: number;
  source?: string;
  device?: typeof DEVICES[number];
};

export type VisitSession = {
  visitor: string;
  latest: string;
  pages: number;
  stayMs: number;
  lastPath: string;
  source: string;
  device: string;
};

function validIdentity(row: Partial<VisitRow>) {
  return typeof row.vid === "string" && ID.test(row.vid)
    && typeof row.sid === "string" && ID.test(row.sid)
    && isVisitPath(row.path);
}

// Only keep a public hostname. No full referrer, ports, IP addresses or query strings.
function sourceName(value: unknown): string {
  if (value === "direct") return "直接访问或来源未提供";
  if (value === "internal") return "站内跳转";
  return sourceDomain(value) ?? "未知";
}

function deviceType(agent: string | null) {
  if (!agent) return undefined;
  if (/iPad|Tablet|Android(?!.*Mobile)/i.test(agent)) return "平板";
  if (/Mobi|iPhone|iPod|Windows Phone/i.test(agent)) return "手机";
  if (/Windows NT|Macintosh|Linux|CrOS/i.test(agent)) return "电脑";
  return undefined;
}

function isRow(value: unknown): value is VisitRow {
  if (!value || typeof value !== "object") return false;
  const row = value as VisitRow;
  return validIdentity(row) && typeof row.t === "string" && Number.isFinite(Date.parse(row.t))
    && (row.kind === "view" || (row.kind === "stay" && typeof row.ms === "number" && row.ms >= 0 && row.ms <= MAX_STAY_MS));
}

export function readVisits(): VisitRow[] {
  let raw: string;
  try {
    raw = fs.readFileSync(filePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
  const rows: VisitRow[] = [];
  for (const line of raw.split("\n")) {
    if (!line.trim()) continue;
    try {
      const parsed: unknown = JSON.parse(line);
      if (isRow(parsed)) rows.push(parsed);
    } catch {
      // Ignore one incomplete line without discarding the rest of the log.
    }
  }
  return rows;
}

export function appendVisit(row: VisitRow) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.appendFileSync(filePath, JSON.stringify(row) + "\n", { mode: 0o600 });
}

export function acceptVisit(body: unknown, agent: string | null = null): VisitRow | null {
  if (!body || typeof body !== "object") return null;
  const input = body as VisitRow;
  if (!validIdentity(input) || (input.kind !== "view" && input.kind !== "stay")) return null;
  const row: VisitRow = {
    t: new Date().toISOString(),
    kind: input.kind,
    vid: input.vid,
    sid: input.sid,
    path: input.path,
  };
  if (input.kind === "stay") {
    if (typeof input.ms !== "number" || !Number.isFinite(input.ms) || input.ms < 0) return null;
    row.ms = Math.min(Math.round(input.ms), MAX_STAY_MS);
  } else {
    const device = deviceType(agent);
    if (device) row.device = device;
    const source = input.source === "direct" || input.source === "internal" ? input.source : sourceDomain(input.source);
    if (source) row.source = source;
  }
  return row;
}

export type RangeId = "today" | "7" | "30" | "all" | "custom";

export function isDay(value: string): boolean {
  if (!/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const midnight = (day: string) => Date.parse(day + "T00:00:00+08:00");
const shanghaiDay = (instant: number) => new Date(instant + 8 * 3_600_000).toISOString().slice(0, 10);

export function visitWindow(range: RangeId, from?: string, to?: string, today = todayISO()) {
  if (range === "all") return { start: null, end: null };
  if (range === "custom" && from && to && isDay(from) && isDay(to) && from <= to && to <= today) {
    return { start: midnight(from), end: midnight(to) + DAY };
  }
  const days = range === "30" ? 30 : range === "7" ? 7 : 1;
  return { start: midnight(addDays(today, 1 - days)), end: midnight(today) + DAY };
}

export function rowsInWindow(rows: VisitRow[], start: number | null, end: number | null): VisitRow[] {
  return rows.filter(row => {
    const instant = Date.parse(row.t);
    return (start === null || instant >= start) && (end === null || instant < end);
  });
}

export type TrendPoint = { label: string; period: string; uv: number; pv: number };

function trend(views: VisitRow[], window: ReturnType<typeof visitWindow>): TrendPoint[] {
  if (!views.length) return [];
  const first = window.start ?? midnight(shanghaiDay(Date.parse(views[0].t)));
  const end = window.end ?? midnight(todayISO()) + DAY;
  const days = Math.max(1, Math.ceil((end - first) / DAY));
  const step = days === 1 ? DAY / 24 : Math.ceil(days / 31) * DAY;
  const buckets = Array.from({ length: Math.ceil((end - first) / step) }, (_, i) => {
    const at = first + step * i;
    const startDay = shanghaiDay(at);
    const label = days === 1 ? String(i).padStart(2, "0") + "时" : startDay.slice(5).replace("-", "/");
    const until = shanghaiDay(Math.min(at + step, end) - 1);
    const period = days === 1 ? startDay + " " + label : startDay === until ? startDay : startDay + " 至 " + until;
    return { label, period, visitors: new Set<string>(), pv: 0 };
  });
  for (const row of views) {
    const bucket = buckets[Math.floor((Date.parse(row.t) - first) / step)];
    if (!bucket) continue;
    bucket.visitors.add(row.vid);
    bucket.pv++;
  }
  return buckets.map(({ label, period, visitors, pv }) => ({ label, period, uv: visitors.size, pv }));
}

function rank(entries: string[]) {
  const counts = new Map<string, number>();
  for (const entry of entries) counts.set(entry, (counts.get(entry) ?? 0) + 1);
  return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

export function trafficReport(all: VisitRow[], window: ReturnType<typeof visitWindow>) {
  const rows = rowsInWindow(all, window.start, window.end);
  const views = rows.filter(row => row.kind === "view").sort((a, b) => a.t.localeCompare(b.t));
  const grouped = new Map<string, VisitSession>();
  const visitors = new Set<string>();
  for (const row of views) {
    const key = row.vid + row.sid;
    visitors.add(row.vid);
    let session = grouped.get(key);
    if (!session) {
      session = {
        visitor: createHash("sha256").update("hackathon-visitor-" + row.vid).digest("hex").slice(0, 8).toUpperCase(),
        latest: row.t, pages: 0, stayMs: 0, lastPath: row.path,
        source: sourceName(row.source),
        device: row.device && DEVICES.includes(row.device) ? row.device : "未知",
      };
      grouped.set(key, session);
    }
    session.pages++;
    session.latest = row.t;
    session.lastPath = row.path;
  }
  let stayMs = 0;
  for (const row of rows) {
    if (row.kind !== "stay" || !row.ms) continue;
    const session = grouped.get(row.vid + row.sid);
    if (!session) continue;
    session.stayMs += row.ms;
    stayMs += row.ms;
  }
  const sessions = [...grouped.values()].sort((a, b) => b.latest.localeCompare(a.latest));
  const visits = sessions.length;
  return {
    uv: visitors.size,
    pv: views.length,
    visits,
    avgStayMs: visits ? stayMs / visits : 0,
    avgPages: visits ? views.length / visits : 0,
    sessions,
    trend: trend(views, window),
    sources: rank(sessions.map(s => s.source)),
    devices: rank(sessions.map(s => s.device)),
    events: rank(views.filter(v => v.path.startsWith("/event/")).map(v => v.path.slice(7))),
  };
}

const MONTHS = [
  "january", "february", "march", "april", "may", "june",
  "july", "august", "september", "october", "november", "december",
];

export function isoDate(year: number, month: number, day: number): string | null {
  if (year < 1000 || year > 9999) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return dt.toISOString().slice(0, 10);
}

export function fromUnix(seconds: number | null | undefined): string | null {
  if (typeof seconds !== "number" || seconds < 1_000_000_000) return null;
  const date = new Date(seconds * 1000);
  if (!Number.isFinite(date.getTime()) || date.getUTCFullYear() > 9999) return null;
  return date.toISOString().slice(0, 10);
}

function parseOne(chunk: string, fallbackMonth?: number) {
  const match = chunk.trim().match(/^(?:([a-z]+)\.?\s+)?(\d{1,2})(?:st|nd|rd|th)?(?:(?:,\s*|\s+)(\d{4}))?$/i);
  if (!match) return null;
  const name = match[1]?.toLowerCase().replace(/^sept$/, "sep");
  const month = name
    ? MONTHS.findIndex(full => full === name || full.slice(0, 3) === name) + 1
    : fallbackMonth;
  if (!month) return null;
  return { year: match[3] ? Number(match[3]) : null, month, day: Number(match[2]) };
}

export function parseEnglishRange(input: string): { start: string | null; end: string | null } {
  const unknown = { start: null, end: null };
  if (typeof input !== "string") return unknown;
  const parts = input.split(/[–—-]/);
  if (parts.length > 2) return unknown;
  const first = parseOne(parts[0]);
  if (!first) return unknown;
  const last = parts.length === 1 ? first : parseOne(parts[1], first.month);
  if (!last) return unknown;
  const year = first.year ?? last.year;
  if (!year) return unknown;

  // A range like "Dec 20 - Jan 12, 2027" supplies only the ending year.
  const rollover = first.month > last.month ? 1 : 0;
  const start = isoDate(first.year ?? year - rollover, first.month, first.day);
  const end = isoDate(last.year ?? year + rollover, last.month, last.day);
  return start && end && start <= end ? { start, end } : unknown;
}

export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

export function formatDay(iso: string | null): string {
  if (!iso) return "日期待定";
  const match = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "日期待定";
  const year = Number(match[1]);
  const current = Number(todayISO().slice(0, 4));
  const prefix = year === current ? "" : `${year}年`;
  return `${prefix}${Number(match[2])}月${Number(match[3])}日`;
}

export function daysUntil(iso: string | null, today = todayISO()): number | null {
  if (!iso) return null;
  const [y1, m1, d1] = today.split("-").map(Number);
  const [y2, m2, d2] = iso.split("-").map(Number);
  const a = Date.UTC(y1, m1 - 1, d1);
  const b = Date.UTC(y2, m2 - 1, d2);
  return Math.round((b - a) / 86400000);
}

export function rangesOverlap(
  start: string | null,
  end: string | null,
  windowStart: string,
  windowEnd: string,
): boolean {
  const eventStart = start || end || windowStart;
  const eventEnd = end || start || eventStart;
  return eventStart <= windowEnd && eventEnd >= windowStart;
}

export function shanghaiStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const shifted = new Date(date.getTime() + 8 * 60 * 60 * 1000);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${shifted.getUTCFullYear()}/${pad(shifted.getUTCMonth() + 1)}/${pad(shifted.getUTCDate())} ${pad(shifted.getUTCHours())}:${pad(shifted.getUTCMinutes())}:${pad(shifted.getUTCSeconds())}`;
}

export function monthMatrix(year: number, month: number): Array<string | null> {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const startWeekday = (first.getUTCDay() + 6) % 7;
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const cells: Array<string | null> = [];
  for (let i = 0; i < startWeekday; i += 1) cells.push(null);
  for (let day = 1; day <= days; day += 1) cells.push(isoDate(year, month, day));
  while (cells.length % 7 !== 0) cells.push(null);
  return cells;
}

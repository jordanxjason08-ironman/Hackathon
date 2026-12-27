// Only these logical pages are recorded. Search terms and filter parameters never enter the log.
export const visitPages = new Map([
  ["/", "赛事首页"],
  ["/calendar", "截止日历"],
  ["/list", "赛事清单"],
  ["/events", "赛事目录"],
  ["/events/china", "国内黑客松"],
  ["/events/online", "全球线上黑客松"],
  ["/events/students", "学生黑客松"],
  ["/events/web3", "Web3 黑客松"],
  ["/events/hardware", "硬件黑客松"],
  ["/events/ai", "AI 黑客松"],
  ["/events/registration", "报名截止日历"],
]);

export function isVisitPath(path: unknown): path is string {
  return typeof path === "string" && (visitPages.has(path) || /^\/event\/[a-f0-9]{8}$/.test(path));
}

// Suppress usernames in personal subdomains (e.g. alice.github.io), IPs,
// private hosts and non-hostname input. Only retain a coarse site label.
export function sourceDomain(value: unknown) {
  if (typeof value !== "string" || value.length > 253) return undefined;
  const host = value.toLowerCase();
  if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/.test(host)) return undefined;
  if (/\.(local|lan|internal|localhost|test|invalid|home|arpa)$/.test(host)) return undefined;
  const parts = host.split(".");
  const suffix = /^(?:ac|co|com|edu|gov|net|org)\.[a-z]{2}$/.test(parts.slice(-2).join("."));
  return parts.slice(suffix ? -3 : -2).join(".");
}

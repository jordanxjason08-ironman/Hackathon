import sample from "./registration-sample.json";
import { getDeadlineMeta, isCalendarDay, safeEventUrl } from "./calendar";
import type { EventItem } from "./types";

export type Field = keyof typeof sample;
export const keys = Object.keys(sample) as Field[];
export const labels: Record<Field, string> = {
  姓名: "Name",
  手机号: "Phone",
  微信号: "WeChat ID",
  邮箱: "Email",
  "常驻省份／地区": "Province / region",
  "常驻城市／区县": "City / district",
  当前身份: "Current status",
  技能标签: "Skills",
  "链接／主页（选填）": "Portfolio / website",
  介绍自己: "Introduction",
  最高学历: "Education",
  "公司／工作室名称": "Organization",
  职业类别: "Occupation",
  "具体岗位／职业方向": "Role",
};
export type Profile = Partial<Record<Field, string>>;
export type Match = { id: string; url: string; fields: Field[] };
export type Support = { total: number; active: number; matches: (Match & { title: string; english: string })[] };
export function destination(e: EventItem, today: string) {
  if ((isCalendarDay(e.end) && e.end! < today) || getDeadlineMeta(e, today).status === "closed") return null;
  return safeEventUrl(e.registrationUrl) || safeEventUrl(e.url);
}
export function platform(url: string) {
  const host = new URL(url).hostname;
  for (const [domain, name] of Object.entries({
    "feishu.cn": "飞书",
    "wj.qq.com": "腾讯问卷",
    "devpost.com": "Devpost",
    "dorahacks.io": "DoraHacks",
    "docs.google.com": "Google Forms",
    "forms.gle": "Google Forms",
    "lu.ma": "Luma",
    "luma.com": "Luma",
    "tally.so": "Tally",
  }))
    if (host === domain || host.endsWith("." + domain)) return name;
  return host.replace(/^www\./, "");
}
export function candidate(url: string) {
  return /^https:\/\/[a-z0-9-]+\.feishu\.cn\/share\/base\/form\/[A-Za-z0-9_-]+$/.test(url);
}
export function prefill(url: string, profile: Profile, selected: Field[]) {
  if (!candidate(url)) return null;
  const params = keys
    .filter((k) => selected.includes(k) && profile[k]?.trim())
    .map((k) => "prefill_" + encodeURIComponent(k) + "=" + encodeURIComponent(profile[k]!.trim()));
  return params.length ? url + "?" + params.join("&") : null;
}
export function verified(raw: unknown, updatedAt: string | null, events: EventItem[], today: string): Match[] {
  const check = raw as { version?: string; matches?: Match[] };
  if (!updatedAt || check?.version !== updatedAt || !Array.isArray(check.matches)) return [];
  return events.flatMap((e) => {
    const url = destination(e, today);
    if (!url || !candidate(url)) return [];
    const hit = check.matches?.find((m) => m?.id === e.id && m.url === url);
    if (!hit || !Array.isArray(hit.fields)) return [];
    const fields = keys.filter((k) => hit.fields.includes(k));
    return fields.includes("姓名") && (fields.includes("邮箱") || fields.includes("手机号"))
      ? [{ id: e.id, url, fields }]
      : [];
  });
}

import { sourceCover } from "./source-covers";
import { fromUnix } from "./dates";

// These official signup pages render the event banner as a CSS/JS asset.
// Never reuse one by organizer, hostname, or name alone across editions.
const reviewedBanners = [
  {
    id: "443", title: "2026 高德空间智能开发者大赛正式开启！",
    page: "https://lbsai.amap.com/contests/tantuzhe",
    image: "https://lbsai.amap.com/assets/tantuzhe-banner-ad328b8d.webp",
  },
  {
    id: "342", title: "FlagOS开放计算全球挑战赛S2",
    page: "https://flagos.io/Register?utm_source=modelscope",
    image: "https://flagos.ks3-cn-beijing.ksyuncs.com/images/VFF6VVQ6/header_img.png",
  },
];

// ModelScope stores introductions as JSON arrays [element, properties, ...children].
// Only a standalone lead poster qualifies. Never search the rest of the article
// for images: typical later figures are schedules, prize tables, and QR codes.
function leadPoster(content: unknown): string | undefined {
  if (typeof content !== "string" || content.length > 1_000_000) return;
  let tabs;
  try { tabs = JSON.parse(content); } catch { return; }
  const intro = Array.isArray(tabs) && tabs[0];
  if (!/^(?:比赛|赛事)(?:详情|介绍|简介)$/.test(intro?.name) || !Array.isArray(intro.content) || intro.content[0] !== "root") return;
  for (const block of intro.content.slice(2, 7)) {
    if (!Array.isArray(block) || block[0] !== "p") return;
    let text = "", image;
    for (const node of block.slice(2)) {
      if (!Array.isArray(node)) return;
      if (node[0] === "img" && !image) {
        image = node[1];
      } else if (node[0] === "span" || node[0] === "a") {
        // Inspect text leaves only. Attribute values include unrelated URLs.
        for (const child of node.slice(2)) {
          if (!Array.isArray(child) || child[0] !== "span") return;
          const value = node[0] === "a" ? child[2]?.[2] : child[2];
          if (typeof value !== "string") return;
          text += value;
        }
      } else return;
    }
    if (!image) {
      if (!text.trim() || /^(?:比赛|赛事)官网[：:]\s*https:\/\/\S+$/.test(text.trim())) continue;
      return;
    }
    if (text.trim() || /规则|赛程|奖项|流程|二维码|头像|logo|qr.?code|schedule|rules/i.test(image.name)) return;
    const { width, height, src } = image;
    if (!Number.isFinite(width) || !Number.isFinite(height) || width < 600 || height < 300) return;
    const ratio = width / height;
    if (ratio < 0.45 || ratio > 3.5 || Math.abs(ratio - 1) < 0.1) return;
    if (typeof src === "string" && /^https:\/\/resources\.modelscope\.cn\/race\/image\/[a-f\d-]{36}\.(?:png|webp|jpe?g)$/i.test(src)) return src;
    return;
  }
}

export function modelScopeCover(item: Record<string, unknown>, eventPage: string, signup: string) {
  const explicit = sourceCover(item.ImageUrl, eventPage);
  if (explicit.coverUrl) return explicit;
  const reviewed = reviewedBanners.find(entry => entry.id === String(item.Id) && entry.title === item.Title && entry.page === signup);
  if (reviewed) return sourceCover(reviewed.image, reviewed.page);
  return sourceCover(leadPoster(item.Content), eventPage);
}

function validSeconds(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && fromUnix(value) ? value : null;
}

function beijingDay(seconds: number | null, cutoff = false) {
  if (seconds === null) return null;
  const local = seconds + 8 * 3600;
  // A cutoff at midnight belongs to the preceding day (24:00).
  return fromUnix(cutoff && local % 86400 === 0 ? local - 1 : local);
}

export function modelScopeDates(item: Record<string, unknown>, coverUrl?: string) {
  const signup = validSeconds(item.SignUpStart);
  const cutoff = validSeconds(item.RegistrationDeadline);
  const idStart = fromUnix(signup);
  const registrationStart = beijingDay(signup);
  const deadline = beijingDay(cutoff, true);
  // The SGLang organizers confirm the event dates separately on this poster
  // and https://datawhalechina.github.io/zero-to-sglang/ch/hackathon/.
  const sglang = String(item.Id) === "451" && item.Title === "Build on SGLang 线上黑客松"
    && coverUrl === "https://resources.modelscope.cn/race/image/a640d3f1-39a2-4649-9347-f63698af3447.png";
  // Published rules for this edition close both tracks before the platform listing expires.
  // Do not treat that listing expiry as a valid application date.
  const rules = String(item.Content || "").replace(/\s/g, "");
  const flagOS = item.Id === 342 && item.Title === "FlagOS开放计算全球挑战赛S2"
    && cutoff === 1798646400 && rules.includes("2026年11月13日") && rules.includes("2026年11月10日");
  const submission = item.Id === 463 && /^QwenPaw 开发大赛/.test(String(item.Title)) && cutoff === 1799769540;
  const deadlineKind = !deadline ? "unknown" as const : submission ? "submission" as const : "registration" as const;
  return {
    ...(idStart ? { idStart } : {}),
    ...(registrationStart ? { registrationStart: sglang && signup === 1796446534 ? "2026-12-12" : registrationStart } : {}),
    ...(!flagOS && deadline && cutoff ? { deadlineAt: new Date(cutoff * 1000).toISOString() } : {}),
    deadline: flagOS ? "2026-11-13" : deadline,
    deadlineKind,
    start: sglang ? "2027-01-11" : null,
    end: beijingDay(validSeconds(item.EndTime)) ?? (sglang ? "2027-01-17" : null),
  };
}

import type { EventItem } from "./types";
import { displayTitle, formatText } from "./present";

// Editorial translations of listings originally published in Chinese.
// Keep the source title, dates and links intact. New untranslated titles stay in the original language.
const editions: Record<string, [string, string]> = {
  e8623bcb: [
    "WAKEATHON 2027 · Chongqing Youth AI Hackathon",
    "Students and young creators from technology, design, arts and business come together in Chongqing to build an AI project around a real problem. The theme is “Wake Up with AI”.",
  ],
  "2c564a09": [
    "AI for Good Hackathon 2026 · Fall",
    "NPI invites real problems and early prototypes in elder care, disability inclusion, animal welfare, the environment and youth services. Ideas can be as small as an accessibility tool or a way to match requests with services.",
  ],
  "5c7b1e65": [
    "ModelScope AI Open 2027",
    "Work individually or in teams of up to three on challenges from open-source communities and research groups including SGLang, vLLM and Google LiteRT. Projects are evaluated against real workloads and reproducibility requirements.",
  ],
  a24e57c1: [
    "QwenPaw Developer Challenge",
    "Individual developers can submit up to six entries across two tracks, agent cards and plugins for QwenPaw. Register on the event page first. The submission schedule uses Beijing time.",
  ],
  f7260865: [
    "Build on SGLang Online Hackathon",
    "Spend a week building online with SGLang, an open-source inference framework. Registration closes before the build week begins. See the official page for tasks and submission instructions.",
  ],
  "48b287fe": [
    "Amap Spatial Intelligence Developer Challenge 2026",
    "The Explorer track invites developers to build AI applications that use the Amap Qianyu spatial intelligence platform to explore the physical world.",
  ],
};

export const englishTitle = (event: EventItem) =>
  editions[event.id]?.[0] || displayTitle(event.title) || displayTitle(event.titleZh);
export const englishSummary = (event: EventItem) =>
  editions[event.id]?.[1] || (/\p{Script=Han}/u.test(event.summary) ? "" : event.summary.trim());
const terms: Record<string, string> = {
  中国: "China",
  沙坪坝区: "Shapingba, Chongqing",
  上海: "Shanghai",
  北京: "Beijing",
  杭州: "Hangzhou",
  深圳: "Shenzhen",
  广州: "Guangzhou",
  成都: "Chengdu",
  香港: "Hong Kong",
  美国: "United States",
  加拿大: "Canada",
  英国: "United Kingdom",
  印度: "India",
  未注明: "Unspecified",
  未标明: "Unspecified",
  小学: "Primary school",
  初中: "Middle school",
  高中: "High school",
  大学: "University",
  成年人: "Adults",
  年龄未标明: "Not specified",
  黑客松: "Hackathon",
  AI创新大赛: "AI challenge",
  机器人赛: "Robotics competition",
  线上数据赛: "Data competition",
  青少年学科竞赛: "Youth competition",
  硬件: "Hardware",
  机器人: "Robotics",
  医疗: "Health",
  开源: "Open source",
  安全: "Security",
  游戏: "Games",
  学生: "Students",
  大厂: "Big tech",
  魔搭: "ModelScope",
  魔搭社区: "ModelScope Community",
  高德开放平台: "Amap Open Platform",
  NPI恩派公益: "NPI",
  "魔搭社区、QwenPaw、AgentScope Platform": "ModelScope Community, QwenPaw, AgentScope Platform",
  "SGLang、Datawhale、AMD、魔搭": "SGLang, Datawhale, AMD, ModelScope",
  "ETHGlobal（Ethereal 日历）": "ETHGlobal (Ethereal calendar)",
  "总奖池超 20 万元": "Over CNY 200,000 in prizes",
  "八个奖项（最高1万元奖金）+影响力投资机会": "Eight awards (up to CNY 10,000) and impact investment opportunities",
  "现金+实物奖品+真格合伙人 1v1+实习/校招机会+联合证书":
    "Cash, merchandise, a meeting with a ZhenFund partner, recruiting opportunities and certificates",
  "¥20,000 Token奖池": "CNY 20,000 token pool",
  "现金+显卡+AMD开发者云积分+魔搭魔粒": "Cash, graphics cards, AMD Developer Cloud credits and ModelScope rewards",
  报名截止: "Registration deadline",
  作品提交截止: "Submission deadline",
  截止日期: "Deadline",
  报名已截止: "Registration closed",
  提交已截止: "Submissions closed",
  已截止: "Closed",
  今天截止: "Due today",
  未截止: "Upcoming",
  截止待核实: "Deadline unconfirmed",
  国内赛事: "China",
  国际赛事: "International",
  全球线上: "Online worldwide",
  全部赛事: "All events",
  全部地区: "All regions",
  线上参赛: "Online",
  线下共创: "In person",
  "线上 + 线下": "Hybrid",
  线上: "Online",
  线下: "In person",
  报名及提交截止: "Both deadlines",
  仅报名截止: "Registration only",
  仅作品提交截止: "Submissions only",
  本月: "This month",
  近三月: "Next 90 days",
  近半年: "Next 180 days",
  近一年: "Next 365 days",
};

export function english(value: string) {
  if (Object.hasOwn(terms, value)) return terms[value];
  const days = value.match(/^(\d+) 天后截止$/);
  return days ? "Due in " + days[1] + (days[1] === "1" ? " day" : " days") : value;
}

export function englishPlace(event: EventItem) {
  if (event.format === "online") return "Online";
  return [
    ...new Set(
      [formatText(event.format), event.city, event.country]
        .filter((s) => s && !["未注明", "线上"].includes(s))
        .map(english),
    ),
  ].join(" · ");
}

export function localPath(path: string, en: boolean) {
  return en ? "/en" + path.replace(/^\/(?=\?|$)/, "") : path || "/";
}

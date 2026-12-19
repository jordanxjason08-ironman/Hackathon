import assert from "node:assert/strict";
import test from "node:test";
import { toEvent } from "./classify";
import { pullModelScope } from "./sources";

const img = "https://resources.modelscope.cn/race/image/15fe2575-83fd-4f7c-9655-2a213b5e5641.png";
const span = (text: string) => ["span", { "data-type": "text" }, ["span", { "data-type": "leaf" }, text]];
const paragraph = (...children: unknown[]) => ["p", {}, ...children];
const poster = (extra = {}) => ["img", { width: 990, height: 556.875, src: img, name: "image.png", ...extra }];
const content = (name: string, ...children: unknown[]) => JSON.stringify([{ name, content: ["root", {}, ...children] }]);
const race = { EventType: "competition", Title: "AI 黑客松", ImageUrl: "" };

test("ModelScope uses the explicit cover or a standalone lead poster in a competition introduction", async ctx => {
  const intro = content("赛事详情", paragraph(span("")), paragraph(span(""), poster(), span("")), paragraph(span("规则说明")));
  const vertical = content("比赛简介", paragraph(span("")),
    paragraph(span("比赛官网："), ["a", { href: "https://example.org/" }, span("https://example.org/")]),
    paragraph(span("")), paragraph(span(""), poster({ width: 986, height: 1662 }), span("")));
  const Races = [
    { ...race, Id: 455, Content: intro },
    { ...race, Id: 451, Content: vertical },
    { ...race, Id: 11, Content: intro, ImageUrl: "https://resources.modelscope.cn/race/image/preferred.png" },
  ];
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races } }));
  const { drafts } = await pullModelScope();
  assert.deepEqual(drafts.map(item => item.coverUrl), [img, img, Races[2].ImageUrl]);
  assert.equal(drafts[0].coverSourceUrl, "https://www.modelscope.cn/events/455");
  assert.equal(drafts[1].coverSourceUrl, "https://www.modelscope.cn/events/451");
});

test("ModelScope ignores arbitrary body pictures, avatars, QR codes, rules, untrusted URLs and malformed introductions", async ctx => {
  const pictures = [
    "not json", "[]", "<img src='" + img + "'>",
    content("赛事规则", paragraph(poster())),
    content("比赛介绍", paragraph(span("赛程安排")), paragraph(poster())),
    content("比赛介绍", paragraph(span("扫码报名"), poster())),
    content("比赛介绍", paragraph(poster({ width: 240, height: 120 }))),
    content("比赛介绍", paragraph(poster({ width: 900, height: 900 }))),
    content("比赛介绍", paragraph(poster({ name: "赛事规则.png" }))),
    content("比赛介绍", paragraph(poster({ src: img.replace("resources.modelscope.cn", "invalid.example") }))),
    content("比赛介绍", paragraph(poster({ src: img.replace(".png", ".svg") }))),
    content("比赛介绍", paragraph(poster(), poster())),
  ];
  const Races = pictures.map((Content, Id) => ({ ...race, Content, Id: Id + 1, OrganizerInfo: [{ Icon: img }] }));
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races } }));
  const { drafts } = await pullModelScope();
  assert.equal(drafts.length, Races.length);
  assert.ok(drafts.every(item => !item.coverUrl && !item.coverSourceUrl));
});

test("ModelScope requests real page numbers and matches reviewed organizer banners to the exact contest only", async ctx => {
  const amap = { ...race, Id: 443, Title: "2026 高德空间智能开发者大赛正式开启！", SignUpUrl: "https://lbsai.amap.com/contests/tantuzhe" };
  const flag = { ...race, Id: 342, Title: "FlagOS开放计算全球挑战赛S2", SignUpUrl: "https://flagos.io/Register?utm_source=modelscope" };
  const pages = [[amap, flag], [{ ...amap, Id: 12 }, { ...flag, Id: 13, Title: "FlagOS开放计算全球挑战赛S3" }]];
  const calls: number[] = [];
  ctx.mock.method(globalThis, "fetch", async (url: string) => {
    const number = Number(new URL(url).searchParams.get("PageNumber"));
    calls.push(number);
    return Response.json({ Data: { Races: pages[number - 1], TotalCount: 4 } });
  });
  const { drafts } = await pullModelScope();
  assert.deepEqual(calls, [1, 2]);
  assert.equal(new URL(drafts[0].coverUrl!).hostname, "lbsai.amap.com");
  assert.equal(drafts[0].coverSourceUrl, amap.SignUpUrl);
  assert.equal(new URL(drafts[1].coverUrl!).hostname, "flagos.ks3-cn-beijing.ksyuncs.com");
  assert.equal(drafts[1].coverSourceUrl, flag.SignUpUrl);
  assert.ok(drafts.slice(2).every(item => !item.coverUrl));
});

test("a repeated first page or truncated response cannot remove other live ModelScope listings", async ctx => {
  let Races: unknown[] = [{ ...race, Id: 1 }];
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races, TotalCount: 2 } }));
  for (const rows of [Races, []]) {
    Races = rows;
    const result = await pullModelScope();
    assert.match(result.error ?? "", /魔搭.*分页.*不完整/);
    assert.deepEqual(result.drafts, []);
  }
});

test("ModelScope keeps historic URLs while separating Beijing registration dates from actual event dates", async ctx => {
  const Races = [
    { Id: 455, Title: "魔搭 AI 公开赛2027", Category: "hackathon", SignUpStart: 1796918400, RegistrationDeadline: 1799575200, EndTime: 0 },
    { Id: 463, Title: "QwenPaw 开发大赛｜快速报名不组队，一人最多投 6 件", SignUpStart: 1797046156, RegistrationDeadline: 1799769540, EndTime: 0 },
    { Id: 451, Title: "Build on SGLang 线上黑客松", SignUpStart: 1796446534, RegistrationDeadline: 1799078400, EndTime: 0,
      ImageUrl: "https://resources.modelscope.cn/race/image/a640d3f1-39a2-4649-9347-f63698af3447.png" },
    { Id: 443, Title: "2026 高德空间智能开发者大赛正式开启！", SignUpStart: 1795363200, RegistrationDeadline: 1798387140, EndTime: 0 },
    { Id: 342, Title: "FlagOS开放计算全球挑战赛S2", SignUpStart: 1784390400, RegistrationDeadline: 1798646400, EndTime: 0 },
  ];
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races } }));
  const { drafts } = await pullModelScope();
  const events = drafts.map(item => toEvent(item, ""));
  assert.deepEqual(events.map(e => e.id), ["5c7b1e65", "a24e57c1", "f7260865", "48b287fe", "16eba3fa"]);
  assert.equal(events[1].deadlineKind, "submission");
  assert.deepEqual(events.map(e => e.registrationStart), ["2026-12-11", "2026-12-12", "2026-12-12", "2026-11-23", "2026-07-19"]);
  assert.deepEqual(events.map(e => e.deadline), ["2027-01-10", "2027-01-12", "2027-01-04", "2026-12-27", "2026-12-30"]);
  assert.deepEqual(events.map(e => e.deadlineAt), Races.map(row => new Date(row.RegistrationDeadline * 1000).toISOString()));
  assert.deepEqual(events.map(e => [e.start, e.end]), [[null, null], [null, null], ["2027-01-11", "2027-01-17"], [null, null], [null, null]]);
});

test("only exact midnight receives the previous Beijing deadline, and invalid dates remain unknown", async ctx => {
  const midnight = Date.parse("2027-01-01T00:00:00+08:00") / 1000;
  const Races = [
    { ...race, Id: 4, RegistrationDeadline: midnight, EndTime: midnight + 600 },
    { ...race, Id: 5, RegistrationDeadline: midnight + 1, SignUpStart: 0 },
    { ...race, Id: 6, RegistrationDeadline: 1e20, SignUpStart: -1, EndTime: "invalid" },
    { Id: 451, Title: "Build on SGLang 线上黑客松", ImageUrl: img },
  ];
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races } }));
  const { drafts } = await pullModelScope();
  assert.deepEqual(drafts.map(item => item.deadline), ["2026-12-31", "2027-01-01", null, null]);
  assert.equal(drafts[0].end, "2027-01-01");
  assert.ok(drafts.every(item => !("idStart" in item) && !("registrationStart" in item)));
  assert.equal(drafts[2].deadlineAt, undefined);
  assert.equal(drafts[2].deadlineKind, "unknown");
  assert.equal(drafts[2].end, null);
  assert.equal(drafts[3].start, null);
  assert.equal(drafts[3].end, null);
});

test("FlagOS registration follows the last track deadline when both track schedules match", async ctx => {
  const race = { Id: 342, Title: "FlagOS开放计算全球挑战赛S2", RegistrationDeadline: 1798646400,
    Content: "赛道一至2026 年 11月 13日，赛道二至2026年11月10日" };
  ctx.mock.method(globalThis, "fetch", async () => Response.json({ Data: { Races: [race] } }));
  const { drafts } = await pullModelScope();
  assert.equal(drafts[0].deadline, "2026-11-13");
  assert.equal(drafts[0].deadlineAt, undefined);
});

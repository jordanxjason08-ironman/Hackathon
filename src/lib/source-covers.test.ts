import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { pullDevpost, pullDora, pullDrivenData, pullEventUs, pullHackerTrip, pullLablab, pullMlh, pullModelScope } from "./sources";

function respond(ctx: TestContext, data: unknown) {
  const body = typeof data === "string" ? data : JSON.stringify(data);
  ctx.mock.method(globalThis, "fetch", async () => new Response(body));
}

test("MLH uses the event background and attributes the source event, never the logo", async ctx => {
  const cover = "https://mlhusercontent.com/backgrounds/events/123/team.jpg";
  const rows = [{ name: "Build", websiteUrl: "https://example.org/build", url: "/events/build/prizes", backgroundUrl: cover },
    { name: "No poster", url: "/events/next/prizes", logoUrl: "https://mlhusercontent.com/logos/events/123/logo.png" }];
  respond(ctx, JSON.stringify({ upcomingEvents: rows, pastEvents: [] }));
  const { drafts } = await pullMlh();
  assert.equal(drafts[0].coverUrl, cover);
  assert.equal(drafts[0].coverSourceUrl, "https://www.mlh.com/events/build/prizes");
  assert.equal(drafts[0].registrationUrl, rows[0].websiteUrl);
  assert.equal(drafts[1].coverUrl, undefined);
});

test("DoraHacks uses a real slug or numeric event ID and never interprets pre-registration as a deadline", async ctx => {
  const image_url = "https://cdn.dorahacks.io/static/files/123.png";
  const event = { title: "Build", image_url, timeline_start: 1_900_000_000, timeline_pre_register: 1_899_999_999, timeline_end: 1_900_000_500 };
  respond(ctx, { results: [{ ...event, uname: null, id: 2418 }, { ...event, uname: "qday", id: 42 },
    { ...event, uname: "null" }, { ...event, uname: "../home" }] });
  const { drafts } = await pullDora();
  assert.deepEqual(drafts.map(d => d.url), ["https://dorahacks.io/hackathon/2418", "https://dorahacks.io/hackathon/qday"]);
  assert.equal(drafts[0].coverUrl, image_url);
  assert.equal(drafts[0].coverSourceUrl, drafts[0].url);
  assert.equal(drafts[0].deadline, null);
  assert.equal(drafts[0].deadlineKind, "unknown");
});

test("ModelScope only uses an explicit race poster, never a content image", async ctx => {
  const poster = "https://resources.modelscope.cn/race/image/poster.png";
  const race = { Title: "AI 黑客松", SignUpUrl: "https://example.org/signup", Content: '<img src="https://example.org/rules.png">' };
  respond(ctx, { Data: { Races: [{ ...race, Id: 7, ImageUrl: poster }, { ...race, Id: 8, ImageUrl: "" }] } });
  const { drafts } = await pullModelScope();
  assert.equal(drafts[0].coverUrl, poster);
  assert.equal(drafts[0].coverSourceUrl, "https://www.modelscope.cn/events/7");
  assert.equal(drafts[0].registrationUrl, race.SignUpUrl);
  assert.equal(drafts[1].coverUrl, undefined);
});

const banner = "https://drivendata-prod-public.s3.amazonaws.com/comp_images/race.jpg";
function drivenCard(slug: string, cover = "", status = "active") {
  const href = "/competitions/123/" + slug + "/";
  return '<div class="panel-container ' + status + '-comp" data-status_' + status + '="1" data-start_date="20261210" data-deadline="-120270223">' +
    '<a href="' + href + '" class="image" style="background-image: url(' + cover + ' )"><img src="https://example.org/logo.png"></a>' +
    '<h3 class="panel-competition-title"><a href="' + href + '">A &amp; B ' + slug + '</a></h3>' +
    '<div class="row-description"><p>Build &#x27;better&#x27; models.</p></div></div>';
}

test("DrivenData uses matching active prize/practice cards and skips benchmarks, archive and footer", async ctx => {
  respond(ctx, '<section id="prize">' + drivenCard("one", banner) + drivenCard("two") + drivenCard("ended", banner, "completed") +
    '</section><section id="benchmark">' + drivenCard("benchmark", banner) +
    '</section><section id="practice">' + drivenCard("practice") +
    '</section><section id="completed">' + drivenCard("past", banner) + '</section><h3><a href="/about">About</a></h3>');
  const { drafts } = await pullDrivenData();
  assert.deepEqual(drafts.map(d => d.title), ["A & B one", "A & B two", "A & B practice"]);
  assert.equal(drafts[0].coverUrl, banner);
  assert.equal(drafts[0].coverSourceUrl, "https://www.drivendata.org/competitions/123/one/");
  assert.equal(drafts[0].summary, "Build 'better' models.");
  assert.equal(drafts[0].start, "2026-12-10");
  assert.equal(drafts[0].deadline, "2027-02-23");
  assert.equal(drafts[0].deadlineKind, "submission");
  assert.equal(drafts[1].coverUrl, undefined);
});

const labImage = "https://images.starfieldlabs.ai/events/game/960.webp";
function labCard(slug: string, status: string) {
  return '<article><div data-slot="media"><img src="' + labImage + '"></div>' +
    '<h2 data-slot="title"><a href="/ai-hackathons/' + slug + '">Game ' + slug + '</a></h2>' +
    '<p data-slot="meta"><span>Try &amp; build.</span></p><span data-slot="chip">Nov 30, 2026 – Jan 31, 2027</span>' +
    '<span data-slot="status-line"><span>' + status + '</span></span><span data-slot="pill">Online</span></article>';
}

test("lablab follows current event links and binds photos to live or open articles only", async ctx => {
  respond(ctx, '<h2>Join a hackathon</h2>' + labCard("live", "Live") + labCard("open", "Open") + labCard("old", "Ended"));
  const { drafts } = await pullLablab();
  assert.deepEqual(drafts.map(d => d.title), ["Game live", "Game open"]);
  assert.equal(drafts[0].url, "https://starfieldlabs.ai/ai-hackathons/live");
  assert.equal(drafts[0].coverUrl, labImage);
  assert.equal(drafts[0].summary, "Try & build.");
  assert.equal(drafts[0].end, "2027-01-31");
  assert.equal(drafts[0].deadline, null);
});

test("an all-ended lablab page is a healthy empty source", async ctx => {
  respond(ctx, labCard("past", "Ended"));
  const pull = await pullLablab();
  assert.equal(pull.error, undefined);
  assert.deepEqual(pull.drafts, []);
});

test("EventUs joins title, URL, date and cover from the same JSON record despite field order", async ctx => {
  const results = [
    { title: { raw: "Conference" }, subdomain: { raw: "other" } },
    { title: { raw: "AI 해커톤" }, id: { raw: "123" }, subdomain: { raw: "expo" }, register_due_date: { raw: "2026-12-18T14:30:00Z" },
      cover_image_url: { raw: "/img/event/cover/expo/123/poster.jpg" }, description: { raw: "Code together." } },
  ];
  respond(ctx, "searchDataRaw: " + JSON.stringify({ results }) + ",\n banners: []");
  const { drafts } = await pullEventUs();
  assert.equal(drafts.length, 1);
  assert.equal(drafts[0].url, "https://event-us.kr/expo/event/123");
  assert.equal(drafts[0].deadline, "2026-12-18");
  assert.equal(drafts[0].coverUrl, "https://eventusstorage.blob.core.windows.net/evs/img/event/cover/expo/123/poster.jpg");
  assert.equal(drafts[0].summary, "Code together.");
});

test("HTTP 200 error documents cannot silently erase cached sources", async ctx => {
  respond(ctx, { success: false, message: "Unavailable" });
  for (const pull of [pullDevpost, pullDora, pullModelScope, pullDrivenData, pullLablab, pullEventUs, pullHackerTrip]) {
    const result = await pull();
    assert.ok(result.error, result.source);
    assert.deepEqual(result.drafts, []);
  }
});

test("explicit empty collections remain healthy and cannot be confused with malformed source responses", async ctx => {
  respond(ctx, { hackathons: [], results: [], Data: { Races: [] } });
  for (const pull of [pullDevpost, pullDora, pullModelScope]) {
    const result = await pull();
    assert.equal(result.error, undefined, result.source);
    assert.deepEqual(result.drafts, []);
  }
});

test("empty DrivenData competitions list is valid, unfamiliar markup must keep cached entries", async ctx => {
  let body = '<section id="prize"><div class="competition-list"></div></section>';
  ctx.mock.method(globalThis, "fetch", async () => new Response(body));
  assert.deepEqual(await pullDrivenData(), { source: "DrivenData", drafts: [], upstream: 0 });
  body = '<section id="practice">' + drivenCard("ended", banner, "completed") +
    drivenCard("active").replace("panel-competition-title", "new-heading") + '</section>';
  assert.match((await pullDrivenData()).error ?? "", /DrivenData 未识别到有效赛事列表/);
});

test("ended cards alone cannot conceal a broken live lablab listing", async ctx => {
  respond(ctx, labCard("ended", "Ended") + labCard("live", "Live").replace("status-line", "some-new-field"));
  assert.match((await pullLablab()).error ?? "", /lablab.ai 未识别到有效赛事列表/);
});

test("invalid cards in a nonempty response cannot revoke the whole source", async ctx => {
  respond(ctx, { hackathons: [{}], results: [{}], Data: { Races: [{}] } });
  for (const pull of [pullDevpost, pullDora, pullModelScope]) {
    const result = await pull();
    assert.match(result.error ?? "", /缺少赛事名称/);
    assert.deepEqual(result.drafts, []);
  }
});

test("irrelevant valid entries are distinct from a changed EventUs data format", async ctx => {
  let body = "searchDataRaw: " + JSON.stringify({ results: [{ title: { raw: "Conference" } }] });
  ctx.mock.method(globalThis, "fetch", async () => new Response(body));
  assert.deepEqual(await pullEventUs(), { source: "EventUs", drafts: [], upstream: 0 });
  body = "searchDataRaw: " + JSON.stringify({ results: [{ name: "Conference" }] });
  assert.match((await pullEventUs()).error ?? "", /EventUs 缺少赛事名称/);
});

test("non-HTTPS, broken and mismatched photos do not suppress event cards", async ctx => {
  const different = drivenCard("wrong", banner).replace("/competitions/123/wrong/", "/competitions/345/another/");
  const insecure = drivenCard("insecure", "http://example.org/photo.jpg");
  const invalid = drivenCard("invalid", "https://example.org/photo.svg");
  respond(ctx, '<section id="practice">' + different + insecure + invalid + "</section>");
  const { drafts } = await pullDrivenData();
  assert.equal(drafts.length, 3);
  assert.ok(drafts.every(row => !row.coverUrl && !row.coverSourceUrl));
});

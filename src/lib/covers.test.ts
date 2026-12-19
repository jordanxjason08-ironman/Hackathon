import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { toEvent } from "./classify";
import { getEventCover, normalizeCoverUrl } from "./covers";
import { dedupeEvents } from "./dedupe";
import { pullDevpost, pullHackerTrip } from "./sources";
import type { EventDraft } from "./types";

const draft: EventDraft = {
  title: "Cover Hackathon", start: "2026-12-25", end: "2026-12-26", deadline: "2026-12-20",
  deadlineKind: "registration", format: "online", city: "Online", country: "中国", organizer: "社区",
  prize: "", summary: "", url: "https://example.com/event", registrationUrl: "https://example.com/register",
  hint: "AI 黑客松", source: "Devpost",
};

test("normalizing a draft retains a valid cover and its source page", () => {
  const event = toEvent({ ...draft, coverUrl: " //images.example.com/poster.png ", coverSourceUrl: "https://devpost.com/events/cover" }, "");
  assert.equal(event.coverUrl, "https://images.example.com/poster.png");
  assert.equal(event.coverSourceUrl, "https://devpost.com/events/cover");
});

test("an invalid cover is omitted while valid events remain usable", () => {
  const event = toEvent({ ...draft, coverUrl: "javascript:alert(1)", coverSourceUrl: "https://example.com/source" }, "");
  assert.equal(event.coverUrl, undefined);
  assert.equal(event.coverSourceUrl, undefined);
});

test("normalizing a valid cover falls back to the event page for an invalid source", () => {
  const event = toEvent({ ...draft, coverUrl: "http://images.example.com/poster.jpg", coverSourceUrl: "data:text/html,bad" }, "");
  assert.equal(event.coverUrl, "http://images.example.com/poster.jpg");
  assert.equal(event.coverSourceUrl, draft.url);
});

test("adding or replacing artwork does not change an existing event ID", () => {
  const legacy = toEvent(draft, "");
  const withCover = toEvent({ ...draft, coverUrl: "https://images.example.com/first.png" }, "");
  const replaced = toEvent({ ...draft, coverUrl: "https://images.example.com/second.jpg" }, "");
  assert.equal(legacy.id, "0b84ebf6");
  assert.equal(withCover.id, legacy.id);
  assert.equal(replaced.id, legacy.id);
});

test("deduplication retains a secondary cover with its matching source page", () => {
  const rich = { ...toEvent(draft, ""), summary: "A detailed description from the primary event source" };
  const illustrated = { ...toEvent(draft, ""), coverUrl: "https://images.example.com/poster.png", coverSourceUrl: "https://devpost.com/events/cover" };
  const [merged] = dedupeEvents([rich, illustrated]);
  assert.equal(merged.summary, rich.summary);
  assert.equal(merged.coverUrl, illustrated.coverUrl);
  assert.equal(merged.coverSourceUrl, illustrated.coverSourceUrl);
});

test("deduplication ignores an invalid primary cover in favor of a valid secondary cover", () => {
  const primary = { ...toEvent(draft, ""), summary: "Longer primary description", coverUrl: "https://images.example.com/unsafe.svg", coverSourceUrl: "https://primary.example.com/cover" };
  const secondary = { ...toEvent(draft, ""), coverUrl: "https://images.example.com/poster.webp", coverSourceUrl: "https://secondary.example.com/cover" };
  const [merged] = dedupeEvents([primary, secondary]);
  assert.equal(merged.coverUrl, secondary.coverUrl);
  assert.equal(merged.coverSourceUrl, secondary.coverSourceUrl);
});

test("Devpost reads thumbnail_url without making a live request", async context => {
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    assert.match(String(input), /^https:\/\/devpost.com\/api\/hackathons\?/);
    return new Response(JSON.stringify({ hackathons: [{
      title: draft.title, url: "https://cover-hack.devpost.com/", thumbnail_url: "//images.example.com/devpost.png",
      displayed_location: { location: "Online", icon: "globe" },
    }] }));
  });
  const result = await pullDevpost();
  assert.equal(result.error, undefined);
  assert.equal(result.drafts[0].coverUrl, "https://images.example.com/devpost.png");
  assert.equal(result.drafts[0].coverSourceUrl, "https://cover-hack.devpost.com/");
});

test("HackerTrip reads its public coverImage string and attributes its event page", async context => {
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request) => {
    assert.equal(String(input), "https://hackertrip.space/api/hackathons");
    return new Response(JSON.stringify([{
      name: draft.title, slug: "cover-hack", website: "https://organizer.example.com/",
      coverImage: "https://images.example.com/hackertrip.webp", mode: "online",
    }]));
  });
  const result = await pullHackerTrip();
  assert.equal(result.error, undefined);
  assert.equal(result.drafts[0].coverUrl, "https://images.example.com/hackertrip.webp");
  assert.equal(result.drafts[0].coverSourceUrl, "https://hackertrip.space/hackathon/cover-hack");
  assert.equal(result.drafts[0].url, "https://organizer.example.com/");
});

test("a legacy event resolves its indexed cover without adding the deployment base path", () => {
  const event = { ...toEvent(draft, ""), id: "3243343e" };
  assert.deepEqual(getEventCover(event), {
    src: "/event-covers/3243343e.webp",
    sourceUrl: "https://hackertrip.cn/hackathon/mp-ht-delin-residency-564a235f",
    source: "HackerTrip",
  });
});

test("events without remote or indexed artwork return no cover", () => {
  for (const id of ["unknown-cover-id", "__proto__", "constructor"]) {
    assert.equal(getEventCover({ ...toEvent(draft, ""), id }), null);
  }
});

test("a valid remote cover takes precedence over the legacy indexed artwork", () => {
  const event = { ...toEvent(draft, ""), id: "3243343e", coverUrl: "https://images.example.com/new.png", coverSourceUrl: "https://cover-hack.devpost.com/" };
  assert.deepEqual(getEventCover(event), {
    src: "https://images.example.com/new.png", sourceUrl: "https://cover-hack.devpost.com/", source: "Devpost",
  });
});

test("protocol-relative remote artwork becomes HTTPS before rendering", () => {
  assert.equal(getEventCover({ ...toEvent(draft, ""), coverUrl: "//images.example.com/remote.webp" })?.src, "https://images.example.com/remote.webp");
  assert.equal(normalizeCoverUrl("http://images.example.com/poster.jpg"), "http://images.example.com/poster.jpg");
});

test("invalid remote artwork falls back to an indexed legacy cover", () => {
  for (const coverUrl of ["", "data:image/png;base64,AA", "data:image/svg+xml,<svg/>", "javascript:alert(1)", "/local/poster.png", "file:///tmp/poster.png", "https://images.example.com/poster.SVG?size=1", "https://images.example.com/poster%2Esvg", "https://"]) {
    assert.equal(getEventCover({ ...toEvent(draft, ""), id: "3243343e", coverUrl })?.src, "/event-covers/3243343e.webp", coverUrl);
    assert.equal(normalizeCoverUrl(coverUrl), null, coverUrl);
  }
});

test("remote cover attribution uses its source page and safely falls back when absent", () => {
  const event = { ...toEvent(draft, ""), coverUrl: "https://images.example.com/new.png", coverSourceUrl: "https://hackertrip.cn/hackathon/source", sources: ["Devpost", "HackerTrip"] };
  assert.equal(getEventCover(event)?.source, "HackerTrip");
  const fallback = getEventCover({ ...event, coverSourceUrl: "javascript:alert(1)" });
  assert.equal(fallback?.sourceUrl, draft.url);
  assert.equal(getEventCover({ ...event, url: "", registrationUrl: "", coverSourceUrl: "" })?.sourceUrl, event.coverUrl);
});

test("all 118 indexed artworks retain their exact bytes and adjacent provenance sidecars", () => {
  const prototype = new URL("../../docs/design/prototypes/discovery/covers.json", import.meta.url);
  const manifest = new URL("../../public/event-covers/provenance.json", import.meta.url);
  const original = JSON.parse(readFileSync(manifest, "utf8")) as {
    covers: Record<string, { file: string; sha256: string; sourceUrl: string; source: string }>;
  };
  if (existsSync(prototype)) assert.equal(readFileSync(manifest, "utf8"), readFileSync(prototype, "utf8"));
  assert.equal(Object.keys(original.covers).length, 118);
  for (const [id, cover] of Object.entries(original.covers)) {
    const name = cover.file.replace(/^assets\//, "");
    const copy = new URL(`../../public/event-covers/${name}`, import.meta.url);
    assert.ok(existsSync(copy), `${id}: missing artwork`);
    const bytes = readFileSync(copy);
    assert.equal(createHash("sha256").update(bytes).digest("hex"), cover.sha256, `${id}: artwork changed`);
    if (existsSync(prototype)) assert.deepEqual(bytes, readFileSync(new URL(`../../docs/design/prototypes/discovery/${cover.file}`, import.meta.url)));
    assert.deepEqual(getEventCover({ ...toEvent(draft, ""), id }), { src: `/event-covers/${name}`, sourceUrl: cover.sourceUrl, source: cover.source });
    const originalSidecar = new URL(`../../docs/design/prototypes/discovery/${cover.file}.json`, import.meta.url);
    if (existsSync(originalSidecar)) assert.deepEqual(readFileSync(new URL(`${copy.href}.json`)), readFileSync(originalSidecar), `${id}: sidecar changed`);
  }
});

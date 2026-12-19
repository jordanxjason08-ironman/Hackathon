import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import sharp from "sharp";
import { cacheEventCovers, pruneOldCovers } from "./cover-cache";
import { eventCoverFields, getEventCoverCandidates } from "./covers";
import { isCacheFile } from "./refresh-stream";
import { toEvent } from "./classify";
import { dedupeEvents } from "./dedupe";
import { GET } from "../app/api/covers/[key]/route";

const example = toEvent({
  title: "Fresh Hack", source: "MLH", coverUrl: "https://mlhusercontent.com/backgrounds/events/100/card.png",
  url: "https://www.mlh.com/events/fresh", registrationUrl: "https://example.org/apply",
  deadline: "2026-12-23", deadlineKind: "registration", start: null, end: null, city: "", country: "",
  format: "online", organizer: "", summary: "", prize: "", hint: "",
}, "");

async function temporary(context: TestContext) {
  const folder = await mkdtemp(path.join(tmpdir(), "hackathon-covers-"));
  context.after(() => rm(folder, { force: true, recursive: true }));
  return folder;
}

test("a new event gets an immutable WebP, shared across URLs and refreshes, served only by hash", async context => {
  const cwd = await temporary(context);
  const dir = path.join(cwd, "data", "covers");
  const png = await sharp({ create: { width: 1600, height: 800, channels: 3, background: "#4169a1" } }).png().toBuffer();
  const fetcher = context.mock.method(globalThis, "fetch", async (_url: string, init: RequestInit) => {
    assert.equal(init.redirect, "error");
    assert.ok(init.signal);
    return new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } });
  });
  const fresh = await cacheEventCovers([example, { ...example, id: "new" }], [], dir);
  const [event, other] = fresh;
  assert.equal(fetcher.mock.callCount(), 1);
  assert.ok(event.coverKey);
  assert.equal(other.coverKey, event.coverKey);
  const file = path.join(dir, event.coverKey + ".webp");
  const bytes = await readFile(file);
  assert.equal(event.coverKey, createHash("sha256").update(bytes).digest("hex"));
  const { format, width, height } = await sharp(bytes).metadata();
  assert.deepEqual([format, width, height], ["webp", 960, 480]);
  assert.deepEqual(await cacheEventCovers([example], fresh, dir), [event]);
  assert.deepEqual(await cacheEventCovers([{ ...example, coverUrl: undefined }], fresh, dir), [event]);
  assert.equal(fetcher.mock.callCount(), 1);
  assert.ok(isCacheFile({ updatedAt: null, report: [], events: fresh }));
  assert.ok(!isCacheFile({ updatedAt: null, report: [], events: [{ ...event, coverKey: "../../bad" }] }));
  context.mock.method(process, "cwd", () => cwd);
  const get = (key: string) => GET(new Request("https://example.org"), { params: Promise.resolve({ key }) });
  const response = await get(event.coverKey);
  assert.equal(response.headers.get("content-type"), "image/webp");
  assert.match(response.headers.get("cache-control") || "", /immutable/);
  assert.deepEqual(Buffer.from(await response.arrayBuffer()), bytes);
  for (const key of ["abc", "../events.json", "0".repeat(64)]) assert.equal((await get(key)).status, 404);
  assert.equal(fetcher.mock.callCount(), 1);
  await utimes(file, 1, 1);
  context.mock.method(globalThis, "fetch", async () => { throw new Error("timeout"); });
  assert.deepEqual(await cacheEventCovers([example], fresh, dir), [event]);
  const [replaced] = await cacheEventCovers([{ ...event, coverUrl: example.coverUrl + "?v=2" }], fresh, dir);
  assert.equal(replaced.coverKey, undefined);
  assert.equal(replaced.coverUrl, example.coverUrl + "?v=2");
  await writeFile(path.join(dir, "notes.webp"), bytes);
  await pruneOldCovers(fresh, dir);
  assert.deepEqual((await readdir(dir)).sort(), [event.coverKey + ".webp", "notes.webp"].sort());
  await pruneOldCovers([], dir);
  assert.deepEqual(await readdir(dir), ["notes.webp"]);
});

test("a failed, oversized, non-raster or untrusted origin never blocks publishing an event", async context => {
  const dir = await temporary(context);
  const responses = [
    new Response("bad", { status: 403 }),
    new Response("not an image", { headers: { "content-type": "text/html" } }),
    new Response('<svg width="400" height="400" xmlns="http://www.w3.org/2000/svg"/>', { headers: { "content-type": "image/png" } }),
    new Response("fake bytes", { headers: { "content-type": "image/png", "content-length": "9000000" } }),
    new Response(new Uint8Array(6 * 1024 * 1024 + 1), { headers: { "content-type": "image/png" } }),
  ];
  const inputs = [...responses.map((_, i) => example.coverUrl + "?case=" + i),
    "https://unknown.example.org/x.png", "http://mlhusercontent.com/x.png", "https://mlhusercontent.com:8443/x.png"];
  const fetcher = context.mock.method(globalThis, "fetch", async () => responses.shift());
  const events = inputs.map(coverUrl => ({ ...example, coverUrl }));
  assert.deepEqual(await cacheEventCovers(events, [], dir), events);
  assert.equal(fetcher.mock.callCount(), 5);
  assert.deepEqual(await readdir(dir), []);
});

test("cover fallbacks keep attribution, ignore placeholders, and preserve old cache compatibility", () => {
  const placeholder = { ...example, coverUrl: "https://assets.devpost.com/assets/defaults/thumbnail-placeholder-abc.gif" };
  assert.ok(isCacheFile({ updatedAt: null, events: [placeholder], report: [] }));
  assert.deepEqual(eventCoverFields(placeholder), {});
  assert.deepEqual(getEventCoverCandidates(placeholder), []);
  const coverKey = "a".repeat(64);
  const candidates = getEventCoverCandidates({ ...example, coverKey, id: "3243343e" });
  assert.deepEqual(candidates.map(cover => cover.src), ["/api/covers/" + coverKey, example.coverUrl, "/event-covers/3243343e.webp"]);
  assert.deepEqual(candidates.map(cover => cover.source), ["MLH", "MLH", "HackerTrip"]);
  assert.equal(candidates[0].sourceUrl, example.url);
  assert.notEqual(candidates[2].sourceUrl, example.url);
});

test("only the known Devfolio bucket may redirect to the same poster", async context => {
  const dir = await temporary(context);
  const png = await sharp({ create: { width: 320, height: 160, channels: 3, background: "#123456" } }).png().toBuffer();
  const bucket = "https://devfolio-prod.s3.ap-south-1.amazonaws.com";
  const requests: string[] = [];
  context.mock.method(globalThis, "fetch", async (input: string | URL, init: RequestInit) => {
    const url = new URL(input);
    requests.push(url.href);
    if (url.origin === bucket) {
      assert.equal(init.redirect, "error");
      return new Response(new Uint8Array(png), { headers: { "content-type": "image/png" } });
    }
    assert.equal(init.redirect, "manual");
    return Response.redirect(url.pathname === "/bad" ? "https://example.org/bad" : bucket + "/poster", 301);
  });
  const items = ["/poster", "/bad", "/different"].map(file => ({ ...example, coverUrl: "https://assets.devfolio.co" + file }));
  const result = await cacheEventCovers(items, [], dir);
  assert.deepEqual(result.map(item => !!item.coverKey), [true, false, false]);
  assert.equal(requests.length, 4);
  assert.ok(requests.includes(bucket + "/poster"));
});

test("a richer submission listing cannot replace registration dates or links, regardless of order", () => {
  const submission = { ...example, summary: "More details", deadline: "2027-01-03", deadlineKind: "submission" as const,
    registrationUrl: "https://example.org/submit", sources: ["Devpost"] };
  for (const pair of [[example, submission], [submission, example]]) {
    const [merged] = dedupeEvents(pair);
    assert.equal(merged.registrationUrl, example.registrationUrl);
    assert.equal(merged.deadlineKind, "registration");
    assert.equal(merged.deadline, example.deadline);
    assert.equal(merged.summary, submission.summary);
  }
});

test("generic uploads only qualify at ModelScope race paths with a matching decoded image", async context => {
  const dir = await temporary(context);
  const bytes = await sharp({ create: { width: 240, height: 160, channels: 3, background: "#294161" } }).png().toBuffer();
  context.mock.method(globalThis, "fetch", async () =>
    new Response(new Uint8Array(bytes), { headers: { "content-type": "application/octet-stream" } }));
  const name = "12345678-1234-abcd-1234-123456789abc";
  const url = "https://resources.modelscope.cn/race/image/" + name;
  const list = [url + ".png", url + ".jpg", url.replace("/race/", "/other/") + ".png",
    url.replace("resources.modelscope.cn", "mlhusercontent.com") + ".png"];
  const events = await cacheEventCovers(list.map(coverUrl => ({ ...example, coverUrl })), [], dir);
  assert.deepEqual(events.map(e => !!e.coverKey), [true, false, false, false]);
});

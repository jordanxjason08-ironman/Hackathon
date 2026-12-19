import { createHash, randomUUID } from "node:crypto";
import { mkdir, readdir, rename, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import sharp from "sharp";
import { eventCoverFields, isCoverKey } from "./covers";
import { UA } from "./http";
import type { EventItem } from "./types";

// The refresh worker only fetches known media origins. The public endpoint
// accepts a content hash and never fetches a caller-supplied URL.
const mediaHosts = new Set([
  "d112y698adiu2z.cloudfront.net", "media.hacker-trip.com", "shhacks.com",
  "pub-d7a436bb140a401a98a2b96d1850d970.r2.dev", "wimg.huodongxing.com",
  "framerusercontent.com", "apply.orionsheep.com", "assets.devfolio.co",
  "assets.qundaosys.com", "pseo-prod-cn.v2fun.art", "hackathon.ugnas.com",
  "mlhusercontent.com", "cdn.dorahacks.io", "drivendata-prod-public.s3.amazonaws.com",
  "images.starfieldlabs.ai", "eventusstorage.blob.core.windows.net", "resources.modelscope.cn", "lbsai.amap.com", "flagos.ks3-cn-beijing.ksyuncs.com",
]);
const maxBytes = 6 * 1024 * 1024;
const day = 86_400_000;
const coverDir = () => path.join(process.cwd(), "data", "covers");

function allowed(url: string) {
  const src = new URL(url);
  return src.protocol === "https:" && !src.port && !src.username && !src.password && mediaHosts.has(src.hostname);
}

async function download(url: string, directory: string, budget: AbortSignal): Promise<string | undefined> {
  const src = new URL(url);
  const slowOrigin = src.hostname === "drivendata-prod-public.s3.amazonaws.com";
  const signal = AbortSignal.any([budget, AbortSignal.timeout(slowOrigin ? 45_000 : 10_000)]);
  const init: RequestInit = {
    signal, redirect: "error", cache: "no-store",
    headers: { "User-Agent": UA, Accept: "image/webp,image/jpeg,image/png,image/avif,image/gif" },
  };
  const devfolio = src.hostname === "assets.devfolio.co";
  let response = await fetch(url, devfolio ? { ...init, redirect: "manual" } : init);
  // Devfolio serves a permanent redirect to the same file in its S3 bucket.
  if (devfolio && response.status === 301) {
    await response.body?.cancel();
    const target = new URL(response.headers.get("location") || "", url);
    if (target.origin !== "https://devfolio-prod.s3.ap-south-1.amazonaws.com" ||
        target.username || target.password || target.pathname !== src.pathname) return;
    response = await fetch(target, init);
  }
  const type = response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "";
  // Some official ModelScope uploads use a generic MIME type. Only allow
  // their dedicated race objects, and verify the decoded format below.
  const upload = type === "application/octet-stream" && src.hostname === "resources.modelscope.cn"
    ? /^\/race\/image\/[a-f\d-]{36}\.(png|webp|jpe?g)$/i.exec(src.pathname) : null;
  if (!response.ok || !response.body || Number(response.headers.get("content-length")) > maxBytes ||
      (!upload && !/^image\/(jpe?g|png|webp|avif|gif)$/.test(type))) {
    await response.body?.cancel();
    return;
  }
  const parts: Uint8Array[] = [];
  let size = 0;
  const reader = response.body.getReader();
  const cancel = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener("abort", cancel, { once: true });
  try {
    for (;;) {
      signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) {
        await reader.cancel();
        return;
      }
      parts.push(value);
    }
  } finally {
    signal.removeEventListener("abort", cancel);
  }
  signal.throwIfAborted();
  const image = sharp(Buffer.concat(parts, size), { limitInputPixels: 20_000_000, failOn: "error" });
  const { width, height, format } = await image.metadata();
  if (upload && upload[1].toLowerCase().replace(/^jpg$/, "jpeg") !== format) return;
  if (!["jpeg", "png", "webp", "gif", "heif"].includes(format) || width < 120 || height < 64) return;
  const webp = await image.rotate().resize(960, 720, { fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 }).toBuffer();
  const key = createHash("sha256").update(webp).digest("hex");
  const temp = path.join(directory, "." + randomUUID() + ".tmp");
  try {
    await writeFile(temp, webp, { flag: "wx" });
    await rename(temp, path.join(directory, key + ".webp"));
  } finally {
    await unlink(temp).catch(() => {});
  }
  return key;
}

export async function cacheEventCovers(events: EventItem[], previous: EventItem[], directory = coverDir()): Promise<EventItem[]> {
  const prior = new Map(previous.map(event => [event.id, event]));
  const keys = new Map<string, string>();
  for (const { coverUrl, coverKey } of previous) {
    if (coverUrl && isCoverKey(coverKey)) keys.set(coverUrl, coverKey);
  }
  // Preserve a previously saved poster if this same listing transiently omits it.
  const prepared = events.map(({ coverKey: _old, coverUrl, coverSourceUrl, ...event }) => {
    const old = prior.get(event.id);
    let fields = eventCoverFields({ coverUrl, coverSourceUrl, url: event.url });
    if (!coverUrl && old?.coverKey && event.url && old.url === event.url) fields = eventCoverFields(old);
    return { ...event, ...fields };
  });
  const queue = new Set(prepared.flatMap(event => event.coverUrl && allowed(event.coverUrl) ? [event.coverUrl] : []));
  if (!queue.size) return prepared;
  try {
    await mkdir(directory, { recursive: true });
  } catch {
    console.warn("封面缓存目录不可写，本轮使用来源图片。");
    return prepared;
  }
  const budget = AbortSignal.timeout(60_000);
  const work = queue.values();
  const saved = new Map<string, string>();
  async function worker() {
    for (const url of work) {
      const key = keys.get(url);
      if (key) {
        const file = await stat(path.join(directory, key + ".webp")).catch(() => null);
        if (file?.isFile() && file.size > 0) {
          saved.set(url, key);
          if (Date.now() - file.mtimeMs < 14 * day) continue;
        }
      }
      if (budget.aborted) continue;
      // A failed revalidation keeps the last good copy for this URL.
      const fresh = await download(url, directory, budget).catch(() => undefined);
      if (fresh) saved.set(url, fresh);
    }
  }
  await Promise.all(Array.from({ length: Math.min(queue.size, 6) }, worker));
  if (saved.size < queue.size) console.warn("本轮未缓存封面数", queue.size - saved.size);
  return prepared.map(event => {
    const coverKey = event.coverUrl && saved.get(event.coverUrl);
    return coverKey ? { ...event, coverKey } : event;
  });
}

export async function pruneOldCovers(events: EventItem[], directory = coverDir()) {
  const used = new Set(events.map(event => event.coverKey));
  try {
    // Runtime files live on the shared data volume, outside the build.
    const root = path.resolve(/* turbopackIgnore: true */ directory);
    for (const entry of await readdir(root, { withFileTypes: true })) {
      if (!entry.isFile() || !entry.name.endsWith(".webp")) continue;
      const key = entry.name.slice(0, -5);
      if (!isCoverKey(key) || used.has(key)) continue;
      const file = path.join(/* turbopackIgnore: true */ root, entry.name);
      if ((await stat(file)).mtimeMs < Date.now() - 30 * day) await unlink(file);
    }
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn("未能清理旧封面，下次更新时重试。");
  }
}

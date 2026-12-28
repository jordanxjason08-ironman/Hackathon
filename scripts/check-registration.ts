import { createRequire } from "node:module";
import { renameSync, writeFileSync, watchFile } from "node:fs";
import { readCacheForUpdate } from "../src/lib/store";
import { candidate, destination, keys, platform, prefill, type Match } from "../src/lib/registration";
import sample from "../src/lib/registration-sample.json";
import { todayISO } from "../src/lib/dates";

const file = "data/registration-checks.json";
async function probe(url: string) {
  const { chromium } = createRequire(process.cwd() + "/package.json")("playwright-core");
  const browser = await chromium.launch({ channel: "chrome", headless: true, timeout: 15000 });
  try {
    const page = await browser.newPage({ serviceWorkers: "block" });
    await page.route(
      "**/*",
      (r: {
        request(): { isNavigationRequest(): boolean; method(): string; url(): string };
        abort(): unknown;
        continue(): unknown;
      }) => {
        const q = r.request();
        if (q.isNavigationRequest() && (q.method() !== "GET" || new URL(q.url()).origin !== new URL(url).origin))
          return r.abort();
        return r.continue();
      },
    );
    await page.goto(prefill(url, sample, keys), { waitUntil: "domcontentloaded", timeout: 25000 });
    await page.getByText(sample.姓名, { exact: true }).first().waitFor({ state: "visible", timeout: 16000 });
    if (page.url().split("?")[0] !== url) return [];
    const body: string = await page.locator("body").innerText({ timeout: 5000 });
    const checked: string[] = await page
      .locator(".base-component-select-list-editor-option-checked:visible")
      .allInnerTexts();
    const lines = body.split("\n").map((s) => s.trim());
    if (!/报名|参赛申请/.test(body.slice(0, 250)) || /导师招募|志愿者招募|作品提交表/.test(body.slice(0, 250)))
      return [];
    return keys.filter(
      (k) =>
        lines.includes(k) &&
        sample[k]
          .split(",")
          .every((v) =>
            ["当前身份", "最高学历", "职业类别", "技能标签"].includes(k) ? checked.includes(v) : body.includes(v),
          ),
    );
  } finally {
    await browser.close();
  }
}
let running = false,
  pending = false;
async function scan() {
  if (running) {
    pending = true;
    return;
  }
  running = true;
  try {
    const { events, updatedAt: version } = readCacheForUpdate();
    const matches: Match[] = [];
    const hosts: Record<string, number> = Object.create(null);
    const today = todayISO();
    for (const e of events) {
      const url = destination(e, today);
      if (!url) continue;
      const host = platform(url);
      hosts[host] = (hosts[host] || 0) + 1;
      if (!candidate(url)) continue;
      try {
        const fields = await probe(url);
        console.log(e.id, fields.length, "verified fields");
        if (fields.includes("姓名") && (fields.includes("邮箱") || fields.includes("手机号")))
          matches.push({ id: e.id, url, fields });
      } catch (err) {
        console.warn(e.id, "copy only", err instanceof Error ? err.name : "unavailable");
      }
    }
    if (readCacheForUpdate().updatedAt !== version) {
      pending = true;
      return;
    }
    const tmp = file + "." + process.pid + ".tmp";
    writeFileSync(tmp, JSON.stringify({ version, checkedAt: new Date().toISOString(), hosts, matches }));
    renameSync(tmp, file);
    console.log(version, events.length, "events", matches.length, "prefill");
  } catch {
    console.error("无法读取赛事或写入检测结果，请检查 data 目录。");
    if (!process.argv.includes("--watch")) process.exitCode = 1;
  } finally {
    running = false;
    if (pending) {
      pending = false;
      void scan();
    }
  }
}
if (process.argv.includes("--watch")) watchFile("data/events.json", { interval: 3000 }, () => void scan());
void scan();

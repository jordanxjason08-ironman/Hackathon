// Opt-in desktop preview only. Launch with node --import tsx scripts/registration/local.cjs.
const { createServer } = require("node:http");
const { randomUUID } = require("node:crypto");
const { readCache } = require("../../src/lib/store.ts");
const { todayISO } = require("../../src/lib/dates.ts");
const { keys, destination } = require("../../src/lib/registration.ts");
const { inspect, apply } = require("./fields.cjs");
const site = process.argv.includes("--site");
const port = site ? 4409 : 4408;
const addr = "127.0.0.1:" + port,
  origin = site ? "https://hackathon.51winwin.com" : "http://127.0.0.1:4407";
const tested = "https://huahuar.net/s/comm/ygac/hackathon/register.html";
const sessions = new Map();
let launching = false;
async function eventUrl(id) {
  if (typeof id !== "string" || !/^[0-9a-f]{8}$/.test(id)) return;
  if (site) {
    const response = await fetch(origin + "/api/registration-support?event=" + id, {
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) return;
    const { url } = await response.json();
    if (typeof url === "string" && url.startsWith("https://")) return url;
    return;
  }
  const e = readCache().events.find((e) => e.id === id);
  if (e) {
    const url = destination(e, todayISO());
    if (url?.startsWith("https://")) return url;
  }
}
async function forget(s) {
  const snapshot = s.snapshot;
  s.snapshot = null;
  if (snapshot) await snapshot.handles.dispose().catch(() => {});
}
function launchBrowser() {
  const { chromium } = require("playwright-core");
  return chromium.launch({ channel: "chrome", headless: false, timeout: 12000 });
}
async function open(id, url, launch) {
  if (launching || sessions.size >= 3) return { error: "limit" };
  launching = true;
  let browser;
  try {
    browser = await launch();
    const context = await browser.newContext({ acceptDownloads: false, viewport: null });
    const page = await context.newPage();
    const session = randomUUID(),
      s = { id, url, context, browser, session, touched: Date.now() };
    sessions.set(session, s);
    browser.on("disconnected", () => sessions.delete(session));
    context.on("page", (p) =>
      p.on("close", () => {
        if (!context.pages().length) void browser.close().catch(() => {});
      }),
    );
    page.on("close", () => {
      if (!context.pages().length) void browser.close().catch(() => {});
    });
    // The user handles site navigation, login, verification and submission.
    void page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 }).catch(() => {});
    return { session };
  } catch {
    if (browser) await browser.close().catch(() => {});
    return { error: "chrome" };
  } finally {
    launching = false;
  }
}
async function run(input, launch = launchBrowser) {
  const { action, session, id } = input;
  if (action === "status") {
    if (site) return { local: [] };
    const local = readCache()
      .events.filter((e) => destination(e, todayISO())?.split("?")[0] === tested)
      .map((e) => ({ id: e.id, title: e.titleZh || e.title }));
    return { local };
  }
  const url = await eventUrl(id);
  if (!url) return { error: "event" };
  if (action === "open") return input.url === url ? open(id, url, launch) : { error: "event" };
  const s = sessions.get(session);
  if (!s || s.id !== id || s.url !== url) return { error: "closed" };
  if (s.busy) return { error: "busy" };
  s.busy = true;
  s.touched = Date.now();
  try {
    const page = s.context.pages().at(-1);
    if (!page || page.isClosed()) return { error: "closed" };
    if (action === "scan") {
      await forget(s);
      const scan = await inspect(page);
      if (!scan) return { error: "wait" };
      scan.fields = scan.fields.filter((k) => keys.includes(k));
      scan.ticket = randomUUID();
      scan.page = page;
      scan.expires = Date.now() + 120000;
      s.snapshot = scan;
      return { ticket: scan.ticket, host: scan.host, fields: scan.fields };
    }
    if (action === "fill") {
      const snap = s.snapshot;
      if (
        !snap ||
        snap.ticket !== input.ticket ||
        snap.expires < Date.now() ||
        snap.page !== page ||
        snap.href !== page.url() ||
        input.host !== snap.host
      )
        return { error: "changed" };
      const values = input.values;
      if (
        !values ||
        !Object.keys(values).length ||
        Object.entries(values).some(
          ([k, v]) =>
            !snap.fields.includes(k) ||
            typeof v !== "string" ||
            !v.trim() ||
            v.length > (k === "介绍自己" ? 500 : 120),
        )
      )
        return { error: "fields" };
      s.snapshot = null;
      try {
        const filled = await apply(page, snap, values);
        await page.bringToFront().catch(() => {});
        return { filled };
      } finally {
        await snap.handles.dispose().catch(() => {});
      }
    }
    return { error: "request" };
  } catch {
    return { error: "changed" };
  } finally {
    s.busy = false;
  }
}
// A timed-out session loses access. Do not close a window containing a user's unfinished draft.
setInterval(() => {
  for (const [key, s] of sessions) {
    if (s.busy) continue;
    if (s.snapshot?.expires < Date.now()) void forget(s);
    if (Date.now() - s.touched > 20 * 60000) {
      sessions.delete(key);
      void forget(s);
    }
  }
}, 30000).unref();
const server = createServer(async (req, res) => {
  if (req.headers.host !== addr || req.headers.origin !== origin || req.url !== "/registration") {
    res.writeHead(403).end();
    return;
  }
  res.setHeader("Access-Control-Allow-Origin", origin);
  if (site) res.setHeader("Access-Control-Allow-Private-Network", "true");
  res.setHeader("Access-Control-Allow-Methods", "POST");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Calendar");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Content-Type", "application/json");
  if (req.method === "OPTIONS") {
    res.writeHead(204).end();
    return;
  }
  if (
    req.method !== "POST" ||
    req.headers["x-calendar"] !== "forms-v1" ||
    req.headers["content-type"] !== "application/json"
  ) {
    res.writeHead(403).end();
    return;
  }
  try {
    let body = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      body += part;
      if (body.length > 8192) {
        res.writeHead(413).end();
        return;
      }
    }
    const result = await run(JSON.parse(body));
    res.end(JSON.stringify(result));
  } catch {
    res.writeHead(400).end('{"error":"request"}');
  }
});
server.requestTimeout = 15000;
module.exports = { run };
if (require.main === module) server.listen(port, "127.0.0.1", () => console.log("Local form preview ready"));

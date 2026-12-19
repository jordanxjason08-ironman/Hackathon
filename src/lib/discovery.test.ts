import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_AGES, type CalendarFilters } from "./calendar";
import { AGE_GROUPS, FORMATS, type EventItem } from "./types";
import { DISCOVERY_PAGE_SIZE, getHomeView, getViewHref, isGlobalOnlineShortcut, parseDiscoveryQuery, selectDiscoveryEvents, setDiscoveryScope } from "./discovery";

const TODAY = "2026-12-11";

function event(id: string, overrides: Partial<EventItem> = {}): EventItem {
  return {
    id,
    title: id,
    titleZh: "",
    kind: "黑客松",
    region: "china",
    format: "online",
    ages: ["大学"],
    sectors: ["开源"],
    city: "上海",
    country: "中国",
    organizer: "主办方",
    start: null,
    end: null,
    deadline: "2026-12-15",
    deadlineKind: "registration",
    prize: "",
    summary: "",
    url: "https://example.com/event",
    registrationUrl: "",
    sources: [],
    ...overrides,
  };
}

const ids = (events: EventItem[]) => events.map((item) => item.id);

function filters(overrides: Partial<CalendarFilters> = {}): CalendarFilters {
  return {
    query: "",
    region: "all",
    formats: [...FORMATS],
    ages: [...DEFAULT_AGES],
    sectors: [],
    country: "全部",
    deadlineKind: "all",
    includeClosed: false,
    openOnly: false,
    ...overrides,
  };
}

test("新首页和只有共同筛选的链接默认打开发现页", () => {
  for (const query of ["", "q=AI&region=china", "month=2026-12&ages=大学", "range=unknown", "n=48"]) {
    assert.equal(getHomeView(new URLSearchParams(query)), "discovery", query);
  }
});

test("合法的显式视图优先于旧时间与分页参数", () => {
  for (const view of ["discovery", "calendar", "list"] as const) {
    for (const suffix of ["", "&time=month&cp=2&wp=3"]) {
      assert.equal(getHomeView(new URLSearchParams(`view=${view}${suffix}`)), view);
    }
  }
});

test("无合法显式视图但有旧清单参数时继续打开清单", () => {
  for (const query of ["time=month", "cp=2", "wp=3", "time=", "cp=", "wp=", "view=&time=year", "view=timeline&cp=2", "view=Discovery&wp=3"]) {
    assert.equal(getHomeView(new URLSearchParams(query)), "list", query);
  }
});

test("空值或非法视图且没有旧参数时回退发现页", () => {
  for (const query of ["view=", "view=timeline", "view=Discovery&q=AI"]) {
    assert.equal(getHomeView(new URLSearchParams(query)), "discovery", query);
  }
});

function switchView(params: URLSearchParams, target: "calendar" | "discovery") {
  const url = new URL(getViewHref(params, target), "https://example.com");
  assert.equal(getHomeView(url.searchParams), target);
  return url.searchParams;
}

test("发现和日历切换保留共同筛选、排序和待核实，清除详情与分页", () => {
  const source = new URLSearchParams({
    view: "discovery", q: "AI & 开源", tags: "AI,开源", region: "international", ages: "", format: "hybrid,online",
    country: "日本", kind: "submission", expired: "1", open: "1", time: "unknown", sort: "deadline",
    event: "detail", n: "48", cp: "2", wp: "3", up: "4", month: "2027-01", day: "2027-01-01",
  });
  const calendar = switchView(source, "calendar");
  assert.equal(calendar.get("range"), "unknown");
  assert.equal(calendar.get("sectors"), "AI,开源");
  for (const key of ["tags", "time", "event", "n", "cp", "wp", "up", "month", "day"]) assert.equal(calendar.has(key), false, key);
  const discovery = switchView(calendar, "discovery");
  const original = parseDiscoveryQuery(source);
  assert.deepEqual(parseDiscoveryQuery(discovery), { ...original, limit: DISCOVERY_PAGE_SIZE });
  calendar.delete("range");
  assert.equal(parseDiscoveryQuery(switchView(calendar, "discovery")).time, "all");
});

test("清单显式时间范围回到发现页不误入旧清单，空 sectors 优先于 tags", () => {
  for (const time of ["month", "quarter", "half", "year"]) {
    const source = new URLSearchParams({ time, tags: "AI", sectors: "", format: "" });
    const discovery = switchView(source, "discovery");
    assert.equal(parseDiscoveryQuery(discovery).time, time);
    assert.equal(discovery.get("sectors"), "");
    assert.equal(discovery.get("format"), "");
    assert.equal(switchView(discovery, "calendar").get("time"), time);
  }
});

test("退出全球线上时恢复原手选形式，重复点击和切换日历不覆盖原选择", () => {
  for (const region of ["all", "china", "international"] as const) {
    for (const format of [null, "", "offline", "hybrid,offline", "online"]) {
      const params = new URLSearchParams("q=AI&open=1");
      if (format !== null) params.set("format", format);
      setDiscoveryScope(params, "global-online");
      setDiscoveryScope(params, "global-online");
      assert.equal(isGlobalOnlineShortcut(params), true);
      assert.equal(params.get("region"), "international");
      assert.equal(params.get("format"), "online");
      const restored = switchView(switchView(params, "calendar"), "discovery");
      setDiscoveryScope(restored, region);
      assert.equal(isGlobalOnlineShortcut(restored), false);
      assert.equal(parseDiscoveryQuery(restored).filters.region, region);
      assert.equal(restored.get("format"), format);
      assert.equal(restored.get("q"), "AI");
      assert.equal(restored.get("open"), "1");
    }
  }
});

test("手动选择国际和线上不会被误当成快捷条件，手动改选覆盖旧条件", () => {
  const params = new URLSearchParams("region=international&format=online");
  assert.equal(isGlobalOnlineShortcut(params), false);
  setDiscoveryScope(params, "china");
  assert.equal(params.get("format"), "online");
  setDiscoveryScope(params, "global-online");
  params.set("format", "hybrid");
  setDiscoveryScope(params, "all");
  assert.equal(params.get("format"), "hybrid");
});

test("发现页 URL 缺省保留共同默认筛选，展示 24 场且国内优先", () => {
  assert.equal(DISCOVERY_PAGE_SIZE, 24);
  assert.deepEqual(parseDiscoveryQuery(new URLSearchParams()), {
    filters: filters(), time: "all", sort: "china", limit: 24,
  });
});

test("发现页读取旧 URL 筛选键和显式显示状态", () => {
  const params = new URLSearchParams({
    q: "Agent AI", region: "international", format: "hybrid,offline", ages: "高中,大学",
    sectors: "AI,机器人", country: "日本", kind: "submission", open: "1", expired: "1",
    time: "quarter", sort: "deadline", n: "48",
  });
  assert.deepEqual(parseDiscoveryQuery(params), {
    filters: filters({
      query: "Agent AI", region: "international", formats: ["hybrid", "offline"], ages: ["高中", "大学"],
      sectors: ["AI", "机器人"], country: "日本", deadlineKind: "submission", openOnly: true, includeClosed: true,
    }),
    time: "quarter", sort: "deadline", limit: 48,
  });
});

test("明确清空形式或年龄保持空选择，避免返回详情后恢复默认", () => {
  const parsed = parseDiscoveryQuery(new URLSearchParams("format=&ages="));
  assert.deepEqual(parsed.filters.formats, []);
  assert.deepEqual(parsed.filters.ages, []);
});

test("重复多选参数归为同一选择，不能把重复线上误显示成全部形式", () => {
  const parsed = parseDiscoveryQuery(new URLSearchParams({
    format: "online,online,online", ages: "大学,大学,成年人", sectors: "AI,AI,开源",
  }));
  assert.deepEqual(parsed.filters.formats, ["online"]);
  assert.deepEqual(parsed.filters.ages, ["大学", "成年人"]);
  assert.deepEqual(parsed.filters.sectors, ["AI", "开源"]);
});

test("多选只接受既有合法枚举，合法选择保留原顺序", () => {
  const parsed = parseDiscoveryQuery(new URLSearchParams({
    format: "online,bad,offline,Online", ages: "幼儿,大学,高中", sectors: "开源,AI,unknown",
  }));
  assert.deepEqual(parsed.filters.formats, ["online", "offline"]);
  assert.deepEqual(parsed.filters.ages, ["大学", "高中"]);
  assert.deepEqual(parsed.filters.sectors, ["开源", "AI"]);
  const allAges = parseDiscoveryQuery(new URLSearchParams({ ages: AGE_GROUPS.join(",") }));
  assert.deepEqual(allAges.filters.ages, AGE_GROUPS);
});

test("仅在 sectors 缺省时读取预览 tags 别名", () => {
  assert.deepEqual(parseDiscoveryQuery(new URLSearchParams("tags=AI,开源")).filters.sectors, ["AI", "开源"]);
  assert.deepEqual(parseDiscoveryQuery(new URLSearchParams("sectors=机器人&tags=AI")).filters.sectors, ["机器人"]);
  assert.deepEqual(parseDiscoveryQuery(new URLSearchParams("sectors=&tags=AI")).filters.sectors, []);
});

test("非法单值枚举回默认，开关只有精确 1 才启用，搜索限 200 字符", () => {
  const parsed = parseDiscoveryQuery(new URLSearchParams({
    q: "x".repeat(205), region: "China", kind: "unknown", time: "Month", sort: "random",
    open: "true", expired: "yes", country: "",
  }));
  assert.deepEqual(parsed, {
    filters: filters({ query: "x".repeat(200) }), time: "all", sort: "china", limit: 24,
  });
});

test("各合法时间与排序可恢复，旧 range=unknown 优先于 time", () => {
  for (const time of ["all", "month", "quarter", "half", "year", "unknown"]) {
    assert.equal(parseDiscoveryQuery(new URLSearchParams({ time })).time, time);
  }
  for (const sort of ["china", "deadline", "start"]) {
    assert.equal(parseDiscoveryQuery(new URLSearchParams({ sort })).sort, sort);
  }
  assert.equal(parseDiscoveryQuery(new URLSearchParams("time=year&range=unknown")).time, "unknown");
  assert.equal(parseDiscoveryQuery(new URLSearchParams("time=quarter&range=other")).time, "quarter");
});

test("展示量 n 按 24 向上取整且限制在 24 至 480", () => {
  for (const [raw, limit] of [["1", 24], ["23", 24], ["24", 24], ["25", 48], ["48", 48], ["49", 72], ["479", 480], ["480", 480], ["481", 480], ["99999", 480], ["00048", 48]] as const) {
    assert.equal(parseDiscoveryQuery(new URLSearchParams({ n: raw })).limit, limit, raw);
  }
});

test("缺失、垃圾或非整数字符串的展示量恢复 24", () => {
  for (const raw of ["", "0", "-24", "1.5", "24.0", "1e2", "0x30", "Infinity", "NaN", " 48", "+48", "48more"]) {
    assert.equal(parseDiscoveryQuery(new URLSearchParams({ n: raw })).limit, 24, raw);
  }
});

test("解析不改写 URL，返回的默认数组彼此独立", () => {
  const params = new URLSearchParams("view=discovery&ages=&tags=AI&n=25");
  const before = params.toString();
  parseDiscoveryQuery(params);
  assert.equal(params.toString(), before);
  const first = parseDiscoveryQuery(new URLSearchParams());
  first.filters.ages.length = 0;
  first.filters.formats.length = 0;
  assert.deepEqual(parseDiscoveryQuery(new URLSearchParams()).filters, filters());
});

test("全部时间包含截止待核实的赛事，仍应用默认过期筛选", () => {
  const events = [
    event("unknown", { deadline: null, start: "2027-01-01" }),
    event("known"),
    event("invalid", { deadline: "2026-02-30" }),
    event("closed", { deadline: "2026-12-10" }),
    event("ended", { deadline: null, end: "2026-12-10" }),
  ];
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "all", "deadline", TODAY)), ["known", "invalid", "unknown"]);
});

test("待核实范围只看严格无效或缺失截止，不用真实开赛和结束日补全", () => {
  const events = [
    event("known"),
    ...[null, "", "2026-02-30", "2026-12-12T00:00:00Z"].map((deadline, index) => event(`unknown-${index}`, {
      deadline, start: "2026-12-12", end: "2026-12-20",
    })),
  ];
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "unknown", "deadline", TODAY)), ["unknown-0", "unknown-1", "unknown-2", "unknown-3"]);
  assert.deepEqual(selectDiscoveryEvents(events, filters({ openOnly: true }), "unknown", "deadline", TODAY), []);
});

test("本月按 today 的自然月取完整边界，显示已截止时也不变成未来 30 天", () => {
  const events = [
    event("previous", { deadline: "2026-11-30" }),
    event("first", { deadline: "2026-12-01" }),
    event("today", { deadline: TODAY }),
    event("last", { deadline: "2026-12-31" }),
    event("next", { deadline: "2027-01-01" }),
    event("unknown", { deadline: null, start: TODAY }),
  ];
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters({ includeClosed: true }), "month", "deadline", TODAY)), ["first", "today", "last"]);
});

test("近季度、半年和一年从今天起按 90、180、365 自然日含两端", () => {
  for (const [time, last, outside] of [
    ["quarter", "2027-03-11", "2027-03-12"],
    ["half", "2027-06-09", "2027-06-10"],
    ["year", "2027-12-11", "2027-12-12"],
  ] as const) {
    const events = [
      event("previous", { deadline: "2026-12-10" }),
      event("today", { deadline: TODAY }),
      event("last", { deadline: last }),
      event("outside", { deadline: outside }),
      event("unknown", { deadline: null, start: TODAY, end: last }),
      event("invalid", { deadline: "2027-02-29", start: TODAY }),
    ];
    assert.deepEqual(ids(selectDiscoveryEvents(events, filters({ includeClosed: true }), time, "deadline", TODAY)), ["today", "last"], time);
  }
});

test("自然日窗口在闰年与夏令时区仍守住边界", () => {
  const previous = process.env.TZ;
  try {
    for (const timezone of ["Asia/Shanghai", "America/Los_Angeles", "Pacific/Kiritimati"]) {
      process.env.TZ = timezone;
      const events = [
        event("last", { deadline: "2024-05-28" }),
        event("outside", { deadline: "2024-05-29" }),
      ];
      assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "quarter", "deadline", "2024-02-28")), ["last"], timezone);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("国内优先先分组，再按截止排序；截止排序仍遵循日历的同日语义", () => {
  const events = [
    event("world-first", { region: "international", country: "日本", deadline: "2026-12-12" }),
    event("china-later", { deadline: "2026-12-20" }),
    event("world-tie", { region: "international", country: "日本", deadline: "2026-12-15" }),
    event("china-submission", { deadlineKind: "submission" }),
    event("china-registration"),
    event("china-unknown", { deadline: null }),
  ];
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "all", "china", TODAY)), [
    "china-registration", "china-submission", "china-later", "china-unknown", "world-first", "world-tie",
  ]);
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "all", "deadline", TODAY)), [
    "world-first", "china-registration", "china-submission", "world-tie", "china-later", "china-unknown",
  ]);
});

test("开赛排序只使用严格真实 start，缺失排后且不假借 end", () => {
  const events = [
    event("missing", { start: null, end: "2026-12-12", deadline: "2026-12-13" }),
    event("later", { start: "2027-02-01", deadline: "2026-12-14" }),
    event("tie-later-deadline", { start: "2027-01-01", deadline: "2026-12-20" }),
    event("tie-earlier-deadline", { start: "2027-01-01", deadline: "2026-12-19" }),
    event("invalid", { start: "2027-02-29", end: "2026-12-11", deadline: "2026-12-12" }),
  ];
  assert.deepEqual(ids(selectDiscoveryEvents(events, filters(), "all", "start", TODAY)), [
    "tie-earlier-deadline", "tie-later-deadline", "later", "invalid", "missing",
  ]);
});

test("相同排序键维持输入顺序，筛选与所有排序都不修改赛事或筛选对象", () => {
  const events = [
    event("second", { title: "相同标题", start: "2027-01-01" }),
    event("first", { title: "相同标题", start: "2027-01-01" }),
  ];
  const selectedFilters = filters();
  const originalEvents = structuredClone(events);
  const originalFilters = structuredClone(selectedFilters);
  for (const item of events) {
    Object.freeze(item.ages);
    Object.freeze(item.sectors);
    Object.freeze(item.sources);
    Object.freeze(item);
  }
  Object.freeze(events);
  Object.freeze(selectedFilters.formats);
  Object.freeze(selectedFilters.ages);
  Object.freeze(selectedFilters.sectors);
  Object.freeze(selectedFilters);
  for (const sort of ["china", "deadline", "start"] as const) {
    const result = selectDiscoveryEvents(events, selectedFilters, "all", sort, TODAY);
    assert.deepEqual(ids(result), ["second", "first"]);
    assert.notEqual(result, events);
  }
  assert.deepEqual(events, originalEvents);
  assert.deepEqual(selectedFilters, originalFilters);
});

test("发现页共同筛选保留方向 OR、年龄默认和国家排除规则", () => {
  const events = [
    event("ai", { sectors: ["AI"] }),
    event("open-source", { sectors: ["开源"] }),
    event("both", { sectors: ["AI", "开源"] }),
    event("other", { sectors: ["硬件"] }),
    event("school", { sectors: ["AI"], ages: ["高中"] }),
    event("hidden", { sectors: ["AI"], region: "international", country: "印度" }),
  ];
  const parsed = parseDiscoveryQuery(new URLSearchParams("sectors=AI,开源"));
  assert.deepEqual(ids(selectDiscoveryEvents(events, parsed.filters, parsed.time, parsed.sort, TODAY)), ["ai", "both", "open-source"]);
  assert.deepEqual(selectDiscoveryEvents(events, filters({ formats: [] }), "all", "china", TODAY), []);
  assert.deepEqual(selectDiscoveryEvents(events, filters({ ages: [] }), "all", "china", TODAY), []);
});

test("当前时间窗口的国家候选可通过同一选择函数放开国家后计算", () => {
  const events = [
    event("japan", { region: "international", country: "日本", deadline: "2026-12-20" }),
    event("germany", { region: "international", country: "德国", deadline: "2026-12-21" }),
    event("future-country", { region: "international", country: "美国", deadline: "2027-01-01" }),
    event("unknown-country", { region: "international", country: "加拿大", deadline: null }),
  ];
  const selected = filters({ country: "日本" });
  assert.deepEqual(ids(selectDiscoveryEvents(events, selected, "month", "deadline", TODAY)), ["japan"]);
  const options = selectDiscoveryEvents(events, { ...selected, country: "全部" }, "month", "deadline", TODAY).map(item => item.country);
  assert.deepEqual(options, ["日本", "德国"]);
});

test("加载更多的 URL 状态经独立详情返回后恢复筛选和前 48 场", () => {
  const events = Array.from({ length: 60 }, (_, index) => event(`AI-${String(index).padStart(2, "0")}`, { sectors: ["AI"] }));
  const params = new URLSearchParams("view=discovery&q=AI&sectors=AI&time=month&sort=deadline");
  const initial = parseDiscoveryQuery(params);
  const initialVisible = selectDiscoveryEvents(events, initial.filters, initial.time, initial.sort, TODAY).slice(0, initial.limit);
  assert.equal(initialVisible.length, 24);
  params.set("n", String(initial.limit + DISCOVERY_PAGE_SIZE));
  const beforeDetail = parseDiscoveryQuery(params);
  const visibleBefore = selectDiscoveryEvents(events, beforeDetail.filters, beforeDetail.time, beforeDetail.sort, TODAY).slice(0, beforeDetail.limit);
  const savedListUrl = `/?${params.toString()}`;
  const restoredParams = new URL(savedListUrl, "https://example.com").searchParams;
  const afterReturn = parseDiscoveryQuery(restoredParams);
  assert.equal(getHomeView(restoredParams), "discovery");
  assert.equal(afterReturn.limit, 48);
  assert.deepEqual(afterReturn, beforeDetail);
  assert.deepEqual(ids(selectDiscoveryEvents(events, afterReturn.filters, afterReturn.time, afterReturn.sort, TODAY).slice(0, afterReturn.limit)), ids(visibleBefore));
  assert.equal(visibleBefore.length, 48);
  assert.equal(visibleBefore[30].id, "AI-30");
});

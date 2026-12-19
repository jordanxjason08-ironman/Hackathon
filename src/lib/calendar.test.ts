import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_AGES,
  compareCalendarEvents,
  eventTitle,
  filterCalendarEvents,
  getCalendarView,
  getDeadlineMeta,
  getMonthDays,
  isCalendarDay,
  isCalendarMonth,
  preserveLegacyCalendarView,
  safeEventUrl,
  shiftMonth,
  type CalendarFilters,
} from "./calendar";
import type { EventItem } from "./types";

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

function filters(overrides: Partial<CalendarFilters> = {}): CalendarFilters {
  return {
    query: "",
    region: "all",
    formats: ["online", "offline", "hybrid"],
    ages: ["大学", "成年人", "未标明"],
    sectors: [],
    country: "全部",
    deadlineKind: "all",
    includeClosed: false,
    openOnly: false,
    ...overrides,
  };
}

const ids = (events: EventItem[]) => events.map((item) => item.id);

test("空 URL 与只有共同筛选条件的链接默认打开月历", () => {
  for (const query of ["", "q=AI&region=china", "month=2026-12&ages=大学"]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "calendar", query);
  }
});

test("明确指定 calendar 或 list 时优先于旧清单参数", () => {
  for (const query of ["view=calendar", "view=calendar&time=month&cp=2&wp=3"]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "calendar", query);
  }
  for (const query of ["view=list", "view=list&time=quarter&cp=2&wp=3"]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "list", query);
  }
});

test("没有明确视图的旧 time、cp、wp 参数链接继续打开清单", () => {
  for (const query of ["time=month", "time=quarter", "cp=2", "wp=3", "time=", "cp=", "wp="]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "list", query);
  }
});

test("空值或不支持的视图按旧链接参数与默认视图回退", () => {
  for (const query of ["view=", "view=timeline", "view=Calendar"]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "calendar", query);
  }
  for (const query of ["view=&time=year", "view=timeline&cp=2"]) {
    assert.equal(getCalendarView(new URLSearchParams(query)), "list", query);
  }
});

test("旧分页链接在清页码并搜索后仍保持清单与近一年范围", () => {
  for (const page of ["cp", "wp"]) {
    const params = new URLSearchParams(`${page}=2`);
    preserveLegacyCalendarView(params);
    params.delete(page);
    params.set("q", "AI");
    assert.equal(getCalendarView(params), "list", page);
    assert.equal(params.get("view"), "list", page);
    assert.equal(params.get("time"), "year", page);
    assert.equal(params.get("q"), "AI", page);
  }
});

test("旧链接固定视图时保留所有合法时间范围与其他筛选", () => {
  for (const time of ["month", "quarter", "half", "year"]) {
    const params = new URLSearchParams(`cp=2&time=${time}&region=china`);
    preserveLegacyCalendarView(params);
    params.delete("cp");
    assert.equal(params.get("view"), "list", time);
    assert.equal(params.get("time"), time);
    assert.equal(params.get("region"), "china");
  }
});

test("旧链接缺失或非法时间范围固定为近一年", () => {
  for (const query of ["time=", "time=invalid", "time=Half", "view=&cp=2", "view=timeline&wp=2"]) {
    const params = new URLSearchParams(query);
    preserveLegacyCalendarView(params);
    assert.equal(params.get("view"), "list", query);
    assert.equal(params.get("time"), "year", query);
  }
});

test("空 URL 和没有旧清单参数的默认月历链接保持原样", () => {
  for (const query of ["", "q=AI&region=china", "month=2026-12", "view=timeline&q=AI"]) {
    const params = new URLSearchParams(query);
    const before = params.toString();
    preserveLegacyCalendarView(params);
    assert.equal(params.toString(), before, query);
  }
});

test("明确月历视图不因旧页码或时间参数被改写", () => {
  const params = new URLSearchParams("view=calendar&cp=2&wp=3&time=half");
  const before = params.toString();
  preserveLegacyCalendarView(params);
  assert.equal(params.toString(), before);
});

test("明确清单视图保持自己的时间默认值，不额外强加近一年", () => {
  for (const query of ["view=list", "view=list&cp=2", "view=list&time=half", "view=list&time=invalid"]) {
    const params = new URLSearchParams(query);
    const before = params.toString();
    preserveLegacyCalendarView(params);
    assert.equal(params.toString(), before, query);
  }
});

test("日期校验接受真实闰日并拒绝日期溢出及非标准输入", () => {
  for (const value of ["1000-01-01", "2000-02-29", "2024-02-29", "9999-12-31"]) {
    assert.equal(isCalendarDay(value), true, value);
  }
  for (const value of [null, "", "2026-02-30", "2100-02-29", "2026-04-31", "2026-00-10", "2026-13-01", "2026-12-00", "2026-2-01", "2026-12-11T00:00:00Z", " 2026-12-11"]) {
    assert.equal(isCalendarDay(value), false, String(value));
  }
});

test("月份校验严格限制四位年份 1000—9999 与双位月份", () => {
  for (const value of ["1000-01", "2026-12", "9999-12"]) {
    assert.equal(isCalendarMonth(value), true, value);
  }
  for (const value of [null, "", "0999-12", "10000-01", "2026-00", "2026-13", "2026-2", "2026-12-01", "2026-12 "]) {
    assert.equal(isCalendarMonth(value), false, String(value));
  }
});

test("报名截止当天仍未截止且天数为零", () => {
  assert.deepEqual(getDeadlineMeta(event("today", { deadline: TODAY }), TODAY), {
    date: TODAY,
    kind: "registration",
    label: "报名截止",
    status: "open",
    daysLeft: 0,
    statusLabel: "今天截止",
  });
});

test("未来截止区分临近七天与更远日期", () => {
  for (const [date, daysLeft, statusLabel] of [
    ["2026-12-12", 1, "1 天后截止"],
    ["2026-12-18", 7, "7 天后截止"],
    ["2026-12-19", 8, "未截止"],
  ] as const) {
    const meta = getDeadlineMeta(event(date, { deadline: date }), TODAY);
    assert.equal(meta.status, "open");
    assert.equal(meta.daysLeft, daysLeft);
    assert.equal(meta.statusLabel, statusLabel);
  }
});

test("已过截止按照真实类型分别标注报名、作品提交或通用截止", () => {
  for (const [deadlineKind, label, statusLabel] of [
    ["registration", "报名截止", "报名已截止"],
    ["submission", "作品提交截止", "提交已截止"],
    ["unknown", "截止日期", "已截止"],
  ] as const) {
    assert.deepEqual(getDeadlineMeta(event(deadlineKind, { deadline: "2026-12-10", deadlineKind }), TODAY), {
      date: "2026-12-10", kind: deadlineKind, label, status: "closed", daysLeft: -1, statusLabel,
    });
  }
});

test("未知截止类型即使有有效日期也不冒称报名截止", () => {
  assert.deepEqual(getDeadlineMeta(event("unknown", { deadlineKind: "unknown" }), TODAY), {
    date: "2026-12-15",
    kind: "unknown",
    label: "截止日期",
    status: "open",
    daysLeft: 4,
    statusLabel: "4 天后截止",
  });
});

test("缺失或非法截止保留待核实状态，不拿举办日期代替", () => {
  for (const deadline of [null, "", "2026-02-30", "2026-12-11T12:00:00Z", "not-a-day"]) {
    assert.deepEqual(getDeadlineMeta(event("unknown", { deadline, deadlineKind: "submission", start: "2026-12-20", end: "2026-12-21" }), TODAY), {
      date: null,
      kind: "submission",
      label: "作品提交截止",
      status: "unknown",
      daysLeft: null,
      statusLabel: "截止待核实",
    });
  }
});

test("日差按 UTC 自然日计算，跨闰日与主机夏令时保持一致", () => {
  const previous = process.env.TZ;
  try {
    for (const timezone of ["Asia/Shanghai", "America/Los_Angeles", "Pacific/Kiritimati"]) {
      process.env.TZ = timezone;
      assert.equal(getDeadlineMeta(event("leap", { deadline: "2024-03-01" }), "2024-02-28").daysLeft, 2);
      assert.equal(getDeadlineMeta(event("dst", { deadline: "2027-03-15" }), "2027-03-13").daysLeft, 2);
    }
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test("默认年龄保留大学、成年人和未标明", () => {
  assert.deepEqual(DEFAULT_AGES, ["大学", "成年人", "未标明"]);
});

test("搜索覆盖中英文标题、主办方、简介和方向且忽略英文大小写", () => {
  for (const [key, value, query] of [
    ["title", "Neural Sprint", "  nEuRaL  "],
    ["titleZh", "中文创新赛", "创新"],
    ["organizer", "Open Studio", "OPEN STUDIO"],
    ["summary", "一起开发医疗工具", "医疗工具"],
    ["sectors", ["Web3"], "web3"],
  ] as const) {
    const item = event("matching", { [key]: value });
    assert.deepEqual(ids(filterCalendarEvents([item, event("other")], filters({ query }), TODAY)), ["matching"], key);
  }
});

test("共同筛选组合地区、形式、年龄、国家与方向 OR", () => {
  const selected = event("selected", { region: "international", country: "日本", format: "hybrid", ages: ["高中", "成年人"], sectors: ["AI", "开源"] });
  const events = [
    selected,
    event("region", { ...selected, id: "region", region: "china" }),
    event("format", { ...selected, id: "format", format: "online" }),
    event("age", { ...selected, id: "age", ages: ["高中"] }),
    event("sector", { ...selected, id: "sector", sectors: ["游戏"] }),
    event("country", { ...selected, id: "country", country: "韩国" }),
  ];
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ region: "international", formats: ["offline", "hybrid"], ages: ["成年人"], sectors: ["AI", "机器人"], country: "日本" }), TODAY)), ["selected"]);
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ region: "china" }), TODAY)), ["region"]);
});

test("空形式或年龄选择不返回赛事，空方向和全部国家不限", () => {
  const item = event("eligible");
  assert.deepEqual(filterCalendarEvents([item], filters({ formats: [] }), TODAY), []);
  assert.deepEqual(filterCalendarEvents([item], filters({ ages: [] }), TODAY), []);
  assert.deepEqual(ids(filterCalendarEvents([item], filters({ sectors: [], country: "全部" }), TODAY)), ["eligible"]);
});

test("印度与罗马尼亚仍排除，筛选不自行限制月份", () => {
  const events = [event("india", { country: "印度" }), event("romania", { country: "罗马尼亚" }), event("future", { deadline: "2028-01-01" })];
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ includeClosed: true }), TODAY)), ["future"]);
});

test("截止类型筛选不依赖日期是否已收录", () => {
  const events = [event("registration", { deadline: null }), event("submission", { deadlineKind: "submission" }), event("unknown", { deadlineKind: "unknown" })];
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ deadlineKind: "registration" }), TODAY)), ["registration"]);
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ deadlineKind: "submission" }), TODAY)), ["submission"]);
});

test("默认隐藏真实截止已过或明确结束的赛事，未知截止保留", () => {
  const events = [
    event("closed", { deadline: "2026-12-10" }),
    event("ended", { end: "2026-12-10" }),
    event("ended-unknown", { deadline: null, end: "2026-12-10" }),
    event("today", { deadline: TODAY, end: TODAY }),
    event("unknown", { deadline: null }),
    event("invalid", { deadline: "2026-02-30", end: "2026-02-30" }),
    event("started", { deadline: null, start: "2026-12-01" }),
  ];
  assert.deepEqual(ids(filterCalendarEvents(events, filters(), TODAY)), ["today", "unknown", "invalid", "started"]);
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ includeClosed: true }), TODAY)), ids(events));
});

test("仅报名未截止严格要求报名类有效截止且赛事尚未结束", () => {
  const events = [
    event("today", { deadline: TODAY }),
    event("future"),
    event("submission", { deadlineKind: "submission" }),
    event("unknown-kind", { deadlineKind: "unknown" }),
    event("missing", { deadline: null }),
    event("invalid", { deadline: "2026-02-30" }),
    event("closed", { deadline: "2026-12-10" }),
    event("ended", { end: "2026-12-10" }),
  ];
  assert.deepEqual(ids(filterCalendarEvents(events, filters({ openOnly: true, includeClosed: true }), TODAY)), ["today", "future"]);
});

test("筛选不修改传入数组、赛事或筛选条件，并保留原顺序", () => {
  const events = [event("later", { deadline: "2026-12-20" }), event("earlier")];
  const selectedFilters = filters();
  const before = structuredClone({ events, selectedFilters });
  for (const item of events) {
    Object.freeze(item.ages);
    Object.freeze(item.sectors);
    Object.freeze(item);
  }
  Object.freeze(events);
  Object.freeze(selectedFilters.formats);
  Object.freeze(selectedFilters.ages);
  Object.freeze(selectedFilters.sectors);
  Object.freeze(selectedFilters);
  assert.deepEqual(ids(filterCalendarEvents(events, selectedFilters, TODAY)), ["later", "earlier"]);
  assert.deepEqual({ events, selectedFilters }, before);
});

test("排序按有效截止、同日国内、同地区报名、标题顺序，非法日期排末", () => {
  const events = [
    event("invalid", { deadline: "2026-02-30" }),
    event("missing", { deadline: null }),
    event("international-registration", { region: "international" }),
    event("china-submission", { deadlineKind: "submission" }),
    event("china-registration-z", { title: "Zulu" }),
    event("china-registration-a", { title: "Alpha" }),
    event("earliest", { region: "international", deadline: "2026-12-12" }),
  ];
  assert.deepEqual(ids([...events].sort(compareCalendarEvents)), ["earliest", "china-registration-a", "china-registration-z", "china-submission", "international-registration", "invalid", "missing"]);
  assert.equal(compareCalendarEvents(events[0], events[0]), 0);
});

test("月历以周一开始，跨月日期完整补齐到周日", () => {
  const days = getMonthDays("2026-12");
  assert.equal(days.length, 35);
  assert.deepEqual(days[0], { date: "2026-11-30", inMonth: false });
  assert.deepEqual(days[1], { date: "2026-12-01", inMonth: true });
  assert.deepEqual(days.at(-1), { date: "2027-01-03", inMonth: false });
  assert.equal(days.filter((day) => day.inMonth).length, 31);
  assert.equal(new Set(days.map((day) => day.date)).size, days.length);
});

test("闰年二月包含闰日，整四周与六周月份均稳定", () => {
  assert.deepEqual(getMonthDays("2024-02").find((day) => day.date === "2024-02-29"), { date: "2024-02-29", inMonth: true });
  assert.equal(getMonthDays("2021-02").length, 28);
  assert.equal(getMonthDays("2021-05").length, 42);
  for (const invalid of ["2026-13", "2026-2", "0000-01", "10000-01", "no-month"]) {
    assert.deepEqual(getMonthDays(invalid), []);
  }
});

test("月份滚动支持跨年和多月步进，非法输入或越界抛 RangeError", () => {
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
  assert.equal(shiftMonth("2024-02", 25), "2026-03");
  assert.equal(shiftMonth("2026-12", 0), "2026-12");
  for (const [month, delta] of [["2026-13", 1], ["bad", -1], ["1000-01", -1], ["9999-12", 1], ["2026-12", 0.5], ["2026-12", Infinity], ["2026-12", NaN]] as const) {
    assert.throws(() => shiftMonth(month, delta), RangeError);
  }
});

test("标题优先清理后的中文，无中文正文时回退原名", () => {
  assert.equal(eventTitle({ title: "Original", titleZh: "  🏆 中文创新赛 ⚡ " }), "中文创新赛");
  assert.equal(eventTitle({ title: " 🚀 Original  Sprint ", titleZh: "  " }), "Original Sprint");
  assert.equal(eventTitle({ title: "Original", titleZh: "🏆 ⚡" }), "Original");
});

test("官方链接只接受合法绝对 http/https 地址", () => {
  assert.equal(safeEventUrl("https://example.com/rules?q=1#apply"), "https://example.com/rules?q=1#apply");
  assert.equal(safeEventUrl("  http://example.com  "), "http://example.com/");
  for (const value of [null, undefined, "", "javascript:alert(1)", "data:text/html,test", "/event/1", "//example.com/event", "https:example.com", "ftp://example.com/event", "https://", "https://bad host/"]) {
    assert.equal(safeEventUrl(value), null, String(value));
  }
});

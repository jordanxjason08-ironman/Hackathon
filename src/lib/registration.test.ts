import assert from "node:assert/strict";
import test from "node:test";
import type { EventItem } from "./types";
import { candidate, prefill, verified, platform, destination } from "./registration";
const url = "https://test.feishu.cn/share/base/form/abc123";
const event = { id: "example", registrationUrl: url, end: null, deadline: null } as EventItem;
const match = { id: event.id, url, fields: ["姓名", "邮箱", "密码"] };
const version = "2026-12-28T08:31:10.940Z",
  today = "2026-12-28";
const manifest = { version, matches: [match] };
test("prefill requires the same snapshot, event and public form, never arbitrary fields", () => {
  assert.deepEqual(verified(manifest, version, [event], today), [{ ...match, fields: ["姓名", "邮箱"] }]);
  for (const raw of [
    null,
    {},
    [],
    { version, matches: [null] },
    { version: "old", matches: [match] },
    { version, matches: [{ ...match, fields: ["姓名"] }] },
  ])
    assert.deepEqual(verified(raw, version, [event], today), []);
  for (const e of [
    { ...event, id: "other" },
    { ...event, registrationUrl: url + "2" },
    { ...event, deadline: "2026-12-25", deadlineKind: "registration" as const },
    { ...event, end: "2026-12-27" },
  ])
    assert.deepEqual(verified(manifest, version, [e], today), []);
});
test("unsupported links are copy only and dangerous links are dropped", () => {
  for (const weak of [
    url + "?id=1",
    url + "#f",
    url.replace("cn/", "cn.evil/"),
    url.replace("https", "http"),
    url.replace("test", "me@host"),
  ]) {
    assert.equal(candidate(weak), false);
    assert.equal(prefill(weak, { 姓名: "A" }, ["姓名"]), null);
  }
  assert.equal(platform("https://new.devpost.com"), "Devpost");
  assert.equal(platform("https://wj.qq.com/x"), "腾讯问卷");
  assert.ok(!destination({ ...event, registrationUrl: "javascript:alert(0)" }, today));
});
test("encoded links contain only checked nonempty fields and preserve punctuation", () => {
  const profile = { 姓名: " A & 乙+#/?= ", 邮箱: "private@example.com", 手机号: " " };
  assert.equal(prefill(url, profile, []), null);
  const params = new URL(prefill(url, profile, ["姓名", "手机号", "姓名"])!).searchParams;
  assert.deepEqual([...params], [["prefill_姓名", "A & 乙+#/?="]]);
});

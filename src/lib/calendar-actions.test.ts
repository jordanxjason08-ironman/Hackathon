import { test } from "node:test";
import assert from "node:assert/strict";
import { acceptAction } from "./calendar-actions";

test("calendar actions contain only a known action, browser id and server timestamp", () => {
  const vid = "a".repeat(32);
  for (const kind of ["apply", "follow", "starClick"]) {
    const row = acceptAction({ kind, vid });
    assert.ok(row && Number.isFinite(Date.parse(row.t)));
    assert.deepEqual(row, { kind, vid, t: row.t });
    for (const extra of [{ uid: "test" }, { t: 1 }, { url: "test" }, { path: "/" }])
      assert.equal(acceptAction({ kind, vid, ...extra }), null);
  }
  for (const input of [null, {}, { kind: "follow", vid: "bad" }, { kind: "start", vid }, { kind: "githubNew", vid }])
    assert.equal(acceptAction(input), null);
});

test("registration impressions accept only a per-display id, with no visitor or account data", () => {
  const kind = "signupPrompt";
  const eventId = "b".repeat(32);
  const row = acceptAction({ kind, eventId });
  assert.ok(row && Number.isFinite(Date.parse(row.t)));
  assert.deepEqual(row, { kind, eventId, t: row.t });
  for (const input of [{ kind, vid: eventId }, { kind, eventId: "invalid" }, { kind, eventId, uid: "test" },
    { kind: "signupStart", eventId }, { kind: "apply", eventId }])
    assert.equal(acceptAction(input), null);
});

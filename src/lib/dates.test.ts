import assert from "node:assert/strict";
import test from "node:test";
import { fromUnix, isoDate, parseEnglishRange } from "./dates";

test("Devpost submission periods support omitted months, explicit years and single days", () => {
  for (const [input, start, end] of [
    ["Dec 01 - 31, 2026", "2026-12-01", "2026-12-31"],
    ["Dec 05 - 12, 2026", "2026-12-05", "2026-12-12"],
    ["Oct 27 - Dec 22, 2026", "2026-10-27", "2026-12-22"],
    ["Nov 11, 2026 - Jan 11, 2027", "2026-11-11", "2027-01-11"],
    ["Dec 12, 2026", "2026-12-12", "2026-12-12"],
  ]) {
    assert.deepEqual(parseEnglishRange(input), { start, end }, input);
  }
});

test("English ranges handle compact dashes, omitted years and leap days", () => {
  for (const [input, start, end] of [
    ["Dec 13–27, 2026", "2026-12-13", "2026-12-27"],
    ["Dec 20 - Jan 12, 2027", "2026-12-20", "2027-01-12"],
    ["Dec 20, 2026—Jan 12", "2026-12-20", "2027-01-12"],
    ["February 28th – 29th, 2028", "2028-02-28", "2028-02-29"],
    ["Sept. 3rd, 2026", "2026-09-03", "2026-09-03"],
  ]) {
    assert.deepEqual(parseEnglishRange(input), { start, end }, input);
  }
});

test("missing, invalid or reversed periods never invent a deadline", () => {
  for (const input of [
    "", "Dec 10 - 18", "Dec 1 - TBD, 2026", "Dec 1 - 2 - 3, 2026",
    "Feb 29, 2026", "Feb 30, 2028", "Apr 26 - 31, 2026", "Marching 1, 2026",
    "Dec 31 - 01, 2026", "Dec 31, 2026 - Jan 01, 2026",
  ]) {
    assert.deepEqual(parseEnglishRange(input), { start: null, end: null }, input);
  }
});

test("dates reject calendar rollover and out-of-range Unix seconds without throwing", () => {
  assert.equal(isoDate(2028, 2, 29), "2028-02-29");
  assert.equal(isoDate(2026, 2, 29), null);
  assert.equal(isoDate(2026, 13, 1), null);
  assert.equal(isoDate(2026, 12, 1.5), null);
  assert.equal(isoDate(10000, 1, 1), null);
  const seconds = Date.UTC(2026, 11, 12) / 1000;
  assert.equal(fromUnix(seconds), "2026-12-12");
  for (const value of [null, undefined, 0, -1, 1e300, Infinity, NaN, seconds * 1000, Date.UTC(10000, 0, 1) / 1000]) {
    assert.equal(fromUnix(value), null, String(value));
  }
});

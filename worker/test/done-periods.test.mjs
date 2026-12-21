process.env.TZ = "Europe/Madrid";

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PERIODS, calMonth, calPick, calSaid, civilOf, compactNum, dayAt, dayOf, periodFrom, rangeSaid, shortNum, weekStart } from "../src/web/sheet.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const day = (iso) => {
  const [y, m, d] = iso.split("-").map(Number);
  return dayAt(y, m, d);
};
const named = (n) => civilOf(n).map((v, i) => (i ? String(v).padStart(2, "0") : String(v))).join("-");
const at = (iso) => dayOf(Date.parse(iso));

test("done periods: the week starts on Monday at the person's own midnight", () => {
  const today = day("2026-12-10");
  assert.equal(named(periodFrom("week", today)), "2026-12-07");
  assert.equal(named(at("2026-12-06T22:59:00Z")), "2026-12-06", "Sunday 23:59 in Madrid");
  assert.equal(named(at("2026-12-06T23:00:00Z")), "2026-12-07", "Monday 00:00 in Madrid");
  assert.equal(weekStart(day("2026-12-07")), day("2026-12-07"));
  assert.equal(weekStart(day("2026-12-13")), day("2026-12-07"));
  assert.equal(weekStart(day("1969-12-31")), day("1969-12-29"));
});

test("done periods: the month and the year start on their first day at the person's own midnight", () => {
  const today = day("2026-03-15");
  assert.equal(named(periodFrom("month", today)), "2026-03-01");
  assert.equal(named(periodFrom("year", today)), "2026-01-01");
  assert.equal(named(at("2026-02-28T23:00:00Z")), "2026-03-01");
  assert.equal(named(at("2026-02-28T22:59:59Z")), "2026-02-28");
  assert.equal(named(at("2025-12-31T23:00:00Z")), "2026-01-01");
  assert.deepEqual(PERIODS, ["week", "month", "year"]);
});

test("done periods: short numbers keep three figures, as the window says them", () => {
  for (const [n, said] of [[0, "0"], [999, "999"], [1000, "1k"], [1223, "1.22k"], [1955, "1.96k"], [2480, "2.48k"], [5361, "5.36k"], [24800, "24.8k"], [99950, "100k"], [100000, "100k"], [999499, "999k"], [999500, "1M"], [1250000, "1.25M"], [3000000000, "3B"]]) {
    assert.equal(shortNum(n), said, String(n));
  }
});

test("done periods: the done count's compact numbers floor, keep one decimal under ten and none from ten, as the window says them", () => {
  for (const [n, said] of [[0, "0"], [999, "999"], [1000, "1K"], [1999, "1.9K"], [6035, "6K"], [6305, "6.3K"], [9999, "9.9K"], [10000, "10K"], [12345, "12K"], [999999, "999K"], [1000000, "1M"], [1250000, "1.2M"], [99999999, "99M"], [3000000000, "3B"]]) {
    assert.equal(compactNum(n), said, String(n));
  }
});

test("done periods: a range says its days, with the year only when it is not this one", () => {
  const today = day("2026-12-12");
  const said = (a, b) => rangeSaid(day(a), day(b), today);
  assert.equal(said("2026-12-03", "2026-12-12"), "3–12 Dec");
  assert.equal(said("2026-12-12", "2026-12-03"), "3–12 Dec");
  assert.equal(said("2026-11-28", "2026-12-03"), "28 Nov – 3 Dec");
  assert.equal(said("2026-12-05", "2026-12-05"), "5 Dec");
  assert.equal(said("2025-12-03", "2025-12-12"), "3–12 Dec 2025");
  assert.equal(said("2025-12-28", "2026-01-03"), "28 Dec 2025 – 3 Jan");
});

test("done periods: the picker's first tap sets the start, the second the end, the end again applies", () => {
  const cal = { cursor: day("2026-12-12"), start: null, end: null };
  assert.equal(calSaid(cal), "Pick the first day");
  assert.equal(calPick(cal, day("2026-12-10")), false);
  assert.deepEqual([cal.start, cal.end, cal.cursor], [day("2026-12-10"), null, day("2026-12-10")]);
  assert.equal(calSaid(cal), "Pick the last day");
  assert.equal(calPick(cal, day("2026-12-03")), false, "an earlier second tap swaps");
  assert.deepEqual([cal.start, cal.end], [day("2026-12-03"), day("2026-12-10")]);
  assert.equal(calSaid(cal), "Enter or the last day again applies");
  assert.equal(calPick(cal, day("2026-12-05")), false, "a tap on another day starts over");
  assert.deepEqual([cal.start, cal.end], [day("2026-12-05"), null]);
  calPick(cal, day("2026-12-05"));
  assert.deepEqual([cal.start, cal.end], [day("2026-12-05"), day("2026-12-05")], "one day is a range");
  assert.equal(calPick(cal, day("2026-12-05")), true, "the end again applies");
});

test("done periods: the picker's months keep the day where the month has it", () => {
  const cal = { cursor: day("2026-01-31") };
  calMonth(cal, 1);
  assert.equal(named(cal.cursor), "2026-02-28");
  calMonth(cal, -2);
  assert.equal(named(cal.cursor), "2025-12-28");
  calMonth(cal, 13);
  assert.equal(named(cal.cursor), "2027-01-28");
});

test("done periods: the web strip reads This week · This month · This year · Range, short Week · Month · Year · Range", () => {
  const board = readFileSync(join(root, "src/web/board.js"), "utf8");
  const word = (k) => board.match(new RegExp(`\\n  ${k}: "([^"]*)"`))[1];
  assert.deepEqual(["week", "month", "year", "range"].map((k) => word("span_" + k)), ["This week", "This month", "This year", "Range"]);
  assert.deepEqual(["week", "month", "year", "range"].map((k) => word(`span_${k}_short`)), ["Week", "Month", "Year", "Range"]);
  assert.equal(word("empty_period"), "Nothing done {period}");
  assert.equal(word("empty_range"), "Nothing done in {period}");
});

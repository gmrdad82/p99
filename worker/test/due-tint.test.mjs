import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { dueFrom } from "../src/due.js";
import { lookModule } from "../src/look.js";

const raw = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../src/web/look.json"), "utf8");
const look = await import("data:text/javascript," + encodeURIComponent(lookModule(raw)));

const rgb = (s) => s.match(/\d+/g).map(Number);
function hue([r, g, b]) {
  const [R, G, B] = [r, g, b].map((v) => v / 255);
  const hi = Math.max(R, G, B), lo = Math.min(R, G, B), d = hi - lo;
  if (!d) return 0;
  const h = hi === R ? ((G - B) / d) % 6 : hi === G ? (B - R) / d + 2 : (R - G) / d + 4;
  return (h * 60 + 360) % 360;
}
const tintOf = (from, due, today) => rgb(look.dueTint(look.dueLeft(due, from, today)));

test("a due chip's colour follows the share of its time left, not the days", () => {
  assert.deepEqual(tintOf("2026-12-03", "2026-12-10", "2026-12-09"), [229, 72, 77], "a 7-day due with 1 day left is red");
  assert.deepEqual(tintOf("2026-11-01", "2026-12-01", "2026-11-22"), [240, 124, 26], "a 30-day due with 9 days left is orange");
  assert.deepEqual(tintOf("2026-11-01", "2026-12-01", "2026-11-30"), [229, 72, 77], "a 30-day due with 1 day left is red");
  const plenty = hue(tintOf("2026-11-01", "2026-12-01", "2026-11-06"));
  assert.ok(plenty >= 100 && plenty <= 200, `a 30-day due with 25 days left is green-blue: ${plenty}`);
  const half = hue(tintOf("2026-12-01", "2026-12-11", "2026-12-06"));
  assert.ok(half >= 40 && half <= 60, `half the time left is yellow: ${half}`);
  assert.deepEqual(tintOf("2026-12-01", "2026-12-11", "2026-12-12"), [229, 72, 77], "overdue is red");
  assert.deepEqual(tintOf("2026-12-10", "2026-12-10", "2026-12-10"), [229, 72, 77], "due the day it was set is red");
  assert.deepEqual(tintOf(null, "2026-12-10", "2026-12-01"), [229, 72, 77], "no start counts as no time left");
});

test("the colour moves smoothly, never in steps", () => {
  const seen = [];
  for (let left = 0; left <= 1.0001; left += 0.01) seen.push(rgb(look.dueTint(Math.min(1, left))));
  for (let i = 1; i < seen.length; i++) {
    const jump = Math.max(...seen[i].map((v, k) => Math.abs(v - seen[i - 1][k])));
    assert.ok(jump <= 8, `a 1% step moves each channel by at most 8: ${seen[i - 1]} -> ${seen[i]}`);
  }
});

test("dueShown carries the tint for an open card and none for a closed one", () => {
  const open = look.dueShown("2026-12-12", false, true, "2026-12-10", "2026-12-08");
  assert.equal(open.word, "Sat");
  assert.ok(hue(rgb(open.tint)) >= 40 && hue(rgb(open.tint)) <= 200, open.tint);
  assert.equal(look.dueShown("2026-12-12", false, false, "2026-12-10", "2026-12-02").tint, null);
  assert.deepEqual(rgb(look.dueShown("2026-12-08", true, true, "2026-12-10", "2026-12-01").tint), [229, 72, 77]);
});

test("the day the due was set falls back to the card's creation day", () => {
  assert.equal(dueFrom({ due: "2026-12-10", due_set: "2026-12-03", created_at: "2026-11-01T09:00:00.000Z" }), "2026-12-03");
  assert.equal(dueFrom({ due: "2026-12-10", due_set: null, created_at: "2026-11-01T09:00:00.000Z" }), "2026-11-01");
  assert.equal(dueFrom({ due: null, due_set: "2026-12-03", created_at: "2026-11-01T09:00:00.000Z" }), null);
});

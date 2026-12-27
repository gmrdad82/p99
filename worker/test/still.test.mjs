import { test } from "node:test";
import assert from "node:assert/strict";
import { judge, times } from "../src/web/still.js";

test("the times looked at start at second five, and a short clip starts at its middle", () => {
  assert.deepEqual(times(90), [5, 6, 7, 8, 4, 3, 2]);
  assert.deepEqual(times(6.5), [5, 6, 4, 3, 2]);
  assert.equal(times(4)[0], 2);
  assert.ok(times(4).every((t) => t < 4));
});

test("a dark picture and one flat colour are not good, and the better of two poor ones is worth more", () => {
  const of = (at) => Uint8Array.from({ length: 64 * 64 * 4 }, (_, n) => (n % 4 === 3 ? 255 : at((n >> 2) % 64, (n >> 2) >> 6)));
  const dark = judge(of((x) => x / 16));
  const flat = judge(of(() => 180));
  const scene = judge(of((x, y) => (x * 3 + y) % 256));
  assert.deepEqual([dark.good, flat.good, scene.good], [false, false, true]);
  assert.ok(flat.worth > judge(of(() => 0)).worth);
  assert.ok(scene.worth > flat.worth);
  assert.equal(judge(of((x, y) => (x < 4 && y < 4 ? 255 : 2))).good, false, "a small light on black is still dark");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { CAP, MARGIN, inked, marble } from "../src/web/avatar.js";

const SHADOW_EM = 0.05;
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

test("initials fill the marble: a cap height of at least 40% of it for common pairs", () => {
  for (const pair of ["RD", "DD", "GD", "AL"]) {
    const tall = inked(pair).fit * CAP;
    assert.ok(tall >= 0.4, `${pair} stands ${tall.toFixed(3)} of the marble`);
  }
  assert.ok(inked("WM").fit * CAP >= 0.3, "WM stays readable");
});

test("every pair's box, outline included, stays inside the marble at every size", () => {
  const drawn = [...LETTERS, ...LETTERS.flatMap((a) => LETTERS.map((b) => a + b))];
  for (const text of drawn) {
    const { wide, fit } = inked(text);
    const corner = Math.hypot((wide * fit) / 2, (CAP * fit) / 2);
    assert.ok(corner <= 0.5 - MARGIN + 1e-9, `${text} reaches ${corner.toFixed(4)} of the marble's 0.5 radius`);
    const outlined = Math.hypot((wide * fit) / 2 + SHADOW_EM * fit, (CAP * fit) / 2 + SHADOW_EM * fit);
    assert.ok(outlined < 0.5, `${text}'s outline reaches ${outlined.toFixed(4)} of the 0.5 radius`);
  }
});

test("the drawn marble's initials use the fitted size, centred on the capitals", () => {
  const svg = marble("adalovelace", "WM", 24);
  const size = Number(/font-size="([\d.]+)"/.exec(svg)[1]);
  const y = Number(/<text x="[\d.]+" y="([\d.]+)"/.exec(svg)[1]);
  assert.equal(size, Number((inked("WM").fit * 100).toFixed(2)));
  assert.ok(Math.abs(y - (50 + (size * CAP) / 2)) < 0.01, `baseline at ${y} for a ${size} font`);
});

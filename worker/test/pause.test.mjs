import { test } from "node:test";
import assert from "node:assert/strict";

import { PAUSE, limitOf } from "../src/limits.js";
import { PAUSE as SAID, overOf } from "../src/web/sheet.js";

test("a space over Cloudflare's daily limit says it reached the limit and comes back at the daily reset or with an upgraded plan", () => {
  assert.equal(PAUSE, "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.");
  assert.equal(SAID, PAUSE, "the web board says what the Worker says");
  assert.doesNotMatch(PAUSE, /free|paid|\d|%/);
  for (const raw of ["D1_ERROR: Your account has exceeded D1's free tier daily row read limit (code 7500)", "D1_ERROR: exceeded D1's free tier daily row write limit (code 7500)"]) assert.deepEqual(limitOf(new Error(raw)), { said: PAUSE, daily: true }, raw);
});

test("the board shows the same words to every role, and nothing for any other failure", () => {
  const e = { code: "limit", status: 503, body: { error: "limit", message: PAUSE, limit: true, space: { slug: "acme", name: "Acme" } } };
  assert.equal(overOf(e), PAUSE);
  assert.equal(overOf({ ...e, body: { ...e.body, today: { percent: 100, resets_at: "2026-12-21T00:00:00.000Z" } } }), PAUSE, "an older Worker's today is not read");
  assert.equal(overOf({ code: "limit", status: 503, body: { error: "limit", message: "This space's database is full; delete old cards or upgrade the Cloudflare plan" } }), null);
  assert.equal(overOf({ code: "internal", status: 500, body: {} }), null);
  assert.equal(overOf(undefined), null);
  assert.equal(overOf(null), null);
});

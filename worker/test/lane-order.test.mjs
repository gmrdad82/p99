import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { doneOrder, laneOrder } from "../src/web/sheet.js";

const fixture = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "lane-order.json"), "utf8"));
const keys = (cards) => cards.map((c) => c.key);

test("a lane reads its unplaced cards newest first, then by stored place, the same fixture the window and CLI read", () => {
  const lane = fixture.lane.map((c) => ({ ...c }));
  assert.deepEqual(keys(lane.slice().sort(laneOrder)), fixture.before);
  for (const c of lane) if (c.key === fixture.move.key) c.order = fixture.move.order;
  assert.deepEqual(keys(lane.slice().sort(laneOrder)), fixture.after);
});

test("the done lane reads the newest done card first, the same fixture the window and CLI read", () => {
  assert.deepEqual(keys(fixture.done.slice().sort(doneOrder)), fixture.done_order);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { repaired, settled } from "../src/space-colours.js";

const ALL = ["ada", "grace", "lab"];

test("default_space_takes_first_colour", () => {
  const fresh = settled(6, {}, ALL, "lab");
  assert.deepEqual(fresh, { lab: 0, ada: 1, grace: 2 });

  assert.deepEqual(settled(6, {}, ALL, undefined), { ada: 0, grace: 1, lab: 2 }, "with no default the spaces number in their stable order");

  assert.deepEqual(settled(6, { grace: 0 }, ALL, "lab"), { grace: 0, lab: 1, ada: 2 }, "a stored 0 is kept and the default takes the lowest free");

  assert.deepEqual(settled(6, fresh, ALL, "grace"), fresh, "a new default repaints nothing");
  assert.equal(settled(6, fresh, [...ALL, "north"], "north").north, 3, "a new default takes 0 only while 0 is free");
  const { lab, ...gone } = fresh;
  assert.equal(settled(6, gone, ["ada", "grace", "north"], "north").north, 0, "a new default takes 0 once it is free");
});

test("the number stored first keeps its space and the rest take the lowest free", () => {
  const got = repaired(4, { north: 2, ada: 9 }, { north: 0, lab: 2, home: 0 }, "home");
  assert.equal(got.north, 2, "a stored number never moves");
  assert.equal(got.home, 0);
  assert.deepEqual([got.ada, got.lab], [1, 3], "repaired to the lowest free slots");
  const late = repaired(4, { ada: 7 }, { home: null }, "home");
  assert.deepEqual([late.home, late.ada], [0, 1], "the default takes 0 when it is free");
});

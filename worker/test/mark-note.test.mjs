import { test } from "node:test";
import assert from "node:assert/strict";
import { MARK_NEEDS_NOTE } from "../src/cards.js";
import { markAsked, noteText } from "../src/cards-write.js";

const refusal = (body, note) => {
  try {
    markAsked(body, note);
  } catch (e) {
    return [e.status, e.message];
  }
  return null;
};

test("a check needs no note and a cross needs one", () => {
  assert.equal(markAsked({ mark: "check" }, null), "check");
  assert.equal(markAsked({ mark: "check" }, noteText("   ")), "check");
  assert.equal(markAsked({ mark: "check" }, "lgtm"), "check");
  assert.equal(markAsked({ mark: "cross" }, "Fails on Safari"), "cross");
  assert.deepEqual(refusal({ mark: "cross" }, null), [400, MARK_NEEDS_NOTE]);
  assert.deepEqual(refusal({ mark: "cross" }, noteText("  ")), [400, MARK_NEEDS_NOTE]);
  assert.equal(MARK_NEEDS_NOTE, "a cross comes with a comment saying why; a check needs none");
  assert.equal(markAsked({}, null), undefined);
  assert.equal(markAsked({ mark: null }, null), undefined);
  assert.deepEqual(refusal({ mark: "maybe" }, "x"), [400, "mark must be check or cross"]);
});

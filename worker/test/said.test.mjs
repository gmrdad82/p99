import { test } from "node:test";
import assert from "node:assert/strict";
import { SAID, said } from "../src/said.js";
import { errorResponse } from "../src/kit.js";

test("every example is said as the app's core says it, and every sentence starts with a capital", () => {
  for (const [raw, shown] of SAID.examples) assert.equal(said(raw), shown, raw);
  for (const out of Object.values(SAID.says)) {
    assert.match(out, /^[A-Z{]/, out);
    assert.match(out, /\.$/, out);
  }
  assert.equal(said("no project is called Web; p99 projects add makes one"), "There is no project called Web. An Owner or an Editor can add it with p99 projects add.");
});

test("an error body keeps its message for the command line and adds the sentence a person reads", async () => {
  const body = await errorResponse(404, "no such card").json();
  assert.deepEqual(body, { error: "not_found", message: "no such card", said: "This card is gone. It may have been deleted or merged." });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { switchFor } from "../src/spaces.js";

const SPACES = JSON.stringify({
  spaces: [
    { slug: "a", name: "Alpha", url: "https://p99.example.com/" },
    { slug: "b", name: "Beta", url: "https://p99.example.org/x" },
    { slug: "c", name: "Plain", url: "http://p99.example.net/" },
    { slug: "n", name: 7, url: "https://p99.example.net/" },
  ],
});

test("the switcher lists the space's configured spaces to an Owner", () => {
  assert.deepEqual(switchFor({ SPACE: "a", SPACES }, true, ["b", "c", "n"]), [
    { name: "Alpha", slug: "a", url: "https://p99.example.com/" },
    { name: "Beta", slug: "b", url: "https://p99.example.org/" },
  ]);
  assert.equal(switchFor({ SPACE: "a", SPACES: JSON.parse(SPACES) }, true, ["b"]).length, 2);
});

test("a space whose page sits on one of its sites keeps the /_p99 path", () => {
  const list = JSON.stringify({
    spaces: [
      { slug: "a", name: "Alpha", url: "https://p99.example.com/" },
      { slug: "s", name: "Site", url: "https://shop.example.com/_p99" },
    ],
  });
  assert.equal(switchFor({ SPACE: "a", SPACES: list }, true, ["s"])[1].url, "https://shop.example.com/_p99");
});

test("an Editor or Viewer, a broken list or a single space shows no switcher", () => {
  assert.deepEqual(switchFor({ SPACE: "a", SPACES }, false, ["b"]), []);
  assert.deepEqual(switchFor({}, true, []), []);
  assert.deepEqual(switchFor({ SPACES: "{" }, true, []), []);
  const one = JSON.stringify({ spaces: [{ slug: "a", name: "Alpha", url: "https://p99.example.com/" }] });
  assert.deepEqual(switchFor({ SPACE: "a", SPACES: one }, true, []), []);
});

test("a space the person holds no seat in is never listed", () => {
  assert.deepEqual(switchFor({ SPACE: "a", SPACES }, true, []), []);
  assert.deepEqual(switchFor({ SPACE: "a", SPACES }, true, ["zzz"]), []);
});

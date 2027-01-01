import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const repo = fileURLToPath(new URL("../..", import.meta.url));
const lines = (folder, take) => readdirSync(join(repo, folder)).filter(take).flatMap((name) => readFileSync(join(repo, folder, name), "utf8").split("\n").map((line, at) => [`${name}:${at + 1}`, line]));

function without(text, call) {
  let left = "";
  let rest = text;
  for (let at = rest.indexOf(call); at >= 0; at = rest.indexOf(call)) {
    left += rest.slice(0, at);
    let deep = 1;
    let end = at + call.length;
    while (end < rest.length && deep > 0) deep += { "(": 1, ")": -1 }[rest[end++]] || 0;
    rest = rest.slice(end);
  }
  return left + rest;
}

function appByHand(value) {
  const words = without(value, "Theme.pill(").split(/[\s(),]+/).filter(Boolean);
  return words.some((word, at) => word === "/" || (Number(word) > 0 && !(at > 0 && /^[+-]$/.test(words[at - 1]))));
}

function webByHand(value) {
  const bare = value.replace(/var\((--[\w-]+),\s*[\d.]+px\)/g, "var($1)").replace(/([+-]) [\d.]+(px|\*var\(--u\))/g, "$1").replace(/calc\(var\(--sh,calc\(32\*var\(--u\)\)\) \/ 2/g, "calc(0");
  return /\d(px|em|rem|\*)/.test(bare);
}

const appCorner = /(?:^|[\s{;])(?:radius|corner|(?:top|bottom)(?:Left|Right)Radius): ([^;}]*)/g;
const webCorner = /border(?:-(?:top|bottom)-(?:left|right))?-radius: ?([^;}]*)/g;

test("no screen of the app writes a corner by hand: round ends come from Theme.pill and the rest from its named corners", () => {
  let seen = 0;
  const bad = [];
  for (const [at, line] of lines("ui/qml/P99", (name) => name.endsWith(".qml") && name !== "Theme.qml" && name !== "Icon.qml")) {
    for (const [, value] of line.matchAll(appCorner)) {
      seen += 1;
      if (appByHand(value)) bad.push(`${at} ${value}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(seen > 150, String(seen));
});

test("no page of the web board writes a corner by hand: round ends are --d-r-pill and the rest are the shared corners", () => {
  let seen = 0;
  const bad = [];
  for (const [at, line] of lines("worker/src/web", (name) => /\.(js|css)$/.test(name)).concat(lines("worker/src", (name) => name === "connector-page.js"))) {
    for (const [, value] of line.matchAll(webCorner)) {
      seen += 1;
      if (webByHand(value)) bad.push(`${at} ${value}`);
    }
  }
  assert.deepEqual(bad, []);
  assert.ok(seen > 150, String(seen));
});

test("a corner by hand is told from one of the shared ones", () => {
  for (const [value, hand] of [["Theme.pill(height)", false], ["Theme.pill(Math.min(width, height))", false], ["Theme.radius + 2", false], ["full ? 0 : Theme.radiusLane", false], ["spot.corner + 4", false], ["12", true], ["height / 2", true], ["Math.min(height / 2, 6)", true], ["phone ? 4 : Theme.radius", true]]) assert.equal(appByHand(value), hand, value);
  for (const [value, hand] of [["var(--d-r-pill)", false], ["var(--d-r-pill,999px)", false], ["50%", false], ["0 var(--d-r-control) var(--d-r-control) 0", false], ["calc(var(--d-r-card) - 1*var(--u))", false], ["10px", true], ["calc(6*var(--u))", true], ["0.24em", true]]) assert.equal(webByHand(value), hand, value);
});

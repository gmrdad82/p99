import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "../src/web/markdown.js";

const fixtures = JSON.parse(readFileSync(new URL("../../internal/markdown-fixtures.json", import.meta.url), "utf8"));

for (const { name, md, tree } of fixtures) {
  test(`markdown: ${name}`, () => assert.deepEqual(parse(md), tree));
}

test("the longest hostile bodies parse into a shallow tree without stalling or overflowing", () => {
  const long = (unit) => unit.repeat(Math.ceil(40000 / unit.length)).slice(0, 40000);
  const depth = (v) => {
    let max = 0;
    const walk = [[v, 1]];
    while (walk.length) {
      const [x, d] = walk.pop();
      if (!Array.isArray(x)) continue;
      max = Math.max(max, d);
      for (const k of x) walk.push([k, d + 1]);
    }
    return max;
  };
  const nested = Array.from({ length: 250 }, (_, i) => " ".repeat(i * 2) + "- x").join("\n");
  for (const body of [long("["), long("[a]("), long("*a "), long("(_"), long("`"), long("` `` "), long("- "), long("- x\n\n\n\n"), long("|") + "\n" + long("|-"), long("https://x" + ")"), long("h"), long("(*") + "x" + long("*)"), "-" + "\n".repeat(40000), long("# "), long("<a "), long("<a b=\"c\" "), long("<!--"), long("<a b=c d"), nested]) {
    const tree = parse(body);
    assert.ok(depth(tree) < 160, `${body.slice(0, 20)} nests ${depth(tree)}`);
  }
});

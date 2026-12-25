import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { hex, lookModule } from "../src/look.js";
import { figures, projectTint, tintAt, tintOf } from "../src/web/sheet.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const served = async () => (await import("data:text/javascript," + encodeURIComponent(lookModule(readFileSync(join(root, "src/web/look.json"), "utf8"))))).default;

test("the web gets the space tints, light and dark, as look.json holds them, and a project without its number takes one from its name, FNV-1a over the lowercased key", async () => {
  const look = JSON.parse(readFileSync(join(root, "src/web/look.json"), "utf8"));
  const { tints, tintsDark, projects } = await served();
  assert.deepEqual(tints, look.tints.spaces.map(hex));
  assert.deepEqual(tintsDark, look.tints.spaces_dark.map(hex));
  const named = { p99: 1, Storefront: 25, Warehouse: 4, Catalog: 24 };
  for (const [key, at] of Object.entries(named)) {
    assert.equal(tintAt(key, projects.length), at, key);
    assert.equal(tintOf(key, projects), projects[at], key);
  }
  assert.equal(tintOf(" P99 ", projects), tintOf("p99", projects));
  assert.equal(tintAt("anything", 0), 0);
});

const lin = (u) => (u <= 0.04045 ? u / 12.92 : ((u + 0.055) / 1.055) ** 2.4);
const gam = (u) => (u <= 0.0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - 0.055);
const oklab = ([r, g, b]) => {
  [r, g, b] = [r, g, b].map(lin);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
};
const srgb = ([L, a, b]) => {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s].map(gam);
};
const lum = (c) => { const [r, g, b] = c.map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const hue = (c) => { const [, a, b] = oklab(c); return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360; };
const apart = (a, b) => { const d = Math.abs(a - b) % 360; return Math.min(d, 360 - d); };
const dist = (p, q) => Math.hypot(1.5 * (p[0] - q[0]), p[1] - q[1], p[2] - q[2]);
const NEAR = 0.11;
const CLEAR = 28;
const WERE = [[0.067, 0.29, 1.0], [0.88, 0.07, 0.38], [0.45, 0.2, 0.82], [0.0, 0.48, 0.58], [0.62, 0.12, 0.58]];

function projectTable(look) {
  const strict = [[1.0, 0.13, 0.19], [0.067, 0.29, 1.0]];
  const kept = WERE.concat(strict);
  const cands = [];
  for (const L of [0.42, 0.6]) for (let h = 0; h < 360; h += 4) {
    let c = null;
    for (let C = 0.18; C > 0.04 && !c; C -= 0.005) {
      const x = srgb([L, C * Math.cos((h * Math.PI) / 180), C * Math.sin((h * Math.PI) / 180)]);
      if (x.every((v) => v >= 0 && v <= 1)) c = x.map((v) => Math.round(v * 1000) / 1000);
    }
    if (!c || 1.05 / (lum(c) + 0.05) < 3) continue;
    if (!strict.every((x) => apart(hue(c), hue(x)) >= CLEAR)) continue;
    if (!kept.every((x) => dist(oklab(c), oklab(x)) >= NEAR)) continue;
    cands.push(c);
  }
  const taken = [...kept, [0.1, 0.66, 0.38], [0.78, 0.45, 0.0]].map(oklab);
  const out = [];
  while (out.length < 32) {
    let best = -1, far = -1;
    cands.forEach((c, i) => { const d = Math.min(...taken.map((t) => dist(oklab(c), t))); if (d > far + 1e-9) { far = d; best = i; } });
    out.push(cands[best]);
    taken.push(oklab(cands[best]));
  }
  return out;
}

test("each project's colour comes from one table, each next colour the farthest from the board's colours and the ones before it", async () => {
  const look = JSON.parse(readFileSync(join(root, "src/web/look.json"), "utf8"));
  const table = look.tints.projects;
  assert.deepEqual(table, projectTable(look), "look.json's project colours are the ones the rule picks against the space colours they were first picked beside; a change to the board's colours means the table is picked again");
  const { projects } = await served();
  assert.equal(projects.length, 32);
  const thirteen = Array.from({ length: 13 }, (_, n) => projectTint(n, projects));
  assert.equal(new Set(thirteen).size, 13, "13 projects of one space take 13 colours");
  assert.deepEqual(Array.from({ length: 14 }, (_, n) => projectTint(n, projects)).slice(0, 13), thirteen, "a 14th leaves the first 13 as they were");
  const lab = table.slice(0, 13).map(oklab);
  let closest = 9;
  lab.forEach((a, i) => lab.slice(i + 1).forEach((b) => { closest = Math.min(closest, dist(a, b)); }));
  assert.ok(closest >= 0.065, `the 13 first colours stay apart: the closest two are ${closest.toFixed(3)} apart`);
  for (const c of table) {
    for (const x of [[1.0, 0.13, 0.19], [0.067, 0.29, 1.0]]) assert.ok(apart(hue(c), hue(x)) >= CLEAR, `${c} keeps ${CLEAR} degrees from Waiting's red and Open's blue`);
    for (const x of WERE) assert.ok(dist(oklab(c), oklab(x)) >= NEAR, `${c} keeps clear of the space colours it was picked against, ${x}`);
    assert.ok(1.05 / (lum(c) + 0.05) >= 3, `${c} reads on a light chip`);
  }
  assert.equal(projectTint(32, projects), projects[0], "past the table the colours start again");
});

const LANES = ["new", "planned", "in-progress", "validating", "releasing", "done"];
const cards = [
  ["acme", "P99", "new"], ["acme", "P99", "planned"], ["acme", "P99", "done"], ["acme", "P99", "done"],
  ["acme", "Catalog", "validating"], ["acme", "Catalog", "done"], ["acme", "Catalog", "done"],
  ["abbey", "Storefront", "in-progress"], ["abbey", "Storefront", "releasing"], ["abbey", "Storefront", "done"],
  ["abbey", "VulpeaCarpatina", "new"],
].map(([space, project, status]) => ({ space, project, status }));
const count = (list) => figures(list, { lane: (c) => (LANES.includes(c.status) ? c.status : null), closed: (c) => c.status === "done", chip: (c) => c.space + "/" + c.project });
const sum = (map) => [...map.values()].reduce((a, b) => a + b, 0);

test("the board's figures add up: ALL is the six lanes, Open is the chips' sum, one project's Open is its chip", () => {
  for (const [where, list] of [["all spaces", cards], ["one space", cards.filter((c) => c.space === "acme")]]) {
    const f = count(list);
    assert.equal(f.all, sum(f.lanes), where);
    assert.equal(f.all, list.length, where);
    assert.equal(f.open, f.all - f.done, where);
    assert.equal(f.open, sum(f.chips), where);
    for (const [chip, open] of f.chips) {
      const one = count(list.filter((c) => c.space + "/" + c.project === chip));
      assert.equal(one.open, open, `${where}: ${chip}`);
      assert.equal(one.all, sum(one.lanes), `${where}: ${chip}`);
    }
  }
  const acme = count(cards.filter((c) => c.space === "acme"));
  assert.deepEqual([acme.all, acme.done, acme.open], [7, 4, 3]);
  assert.deepEqual(Object.fromEntries(acme.chips), { "acme/P99": 2, "acme/Catalog": 1 });
  assert.deepEqual([count(cards).all, count(cards).done, count(cards).open], [11, 5, 6]);
});

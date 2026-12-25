import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";

const SHOTS = process.env.P99_ICON_SHOTS || "";
const LOGOS = process.env.P99_ICON_LOGOS || "";
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAGklEQVR4nGNk+M+AFTDhEh9VMKoAH8AaQgAAZ9wBFRbPtj8AAAAASUVORK5CYII=", "base64");
const logo = (name) => (LOGOS && existsSync(join(LOGOS, name + ".png")) ? readFileSync(join(LOGOS, name + ".png")) : PNG);

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const BOARDS = {
  northwind: { icon: "/_p99/api/icons/space?v=n1", icons: ["/_p99/api/icons/1?v=c1", null] },
  lab: { icon: "/_p99/api/icons/space?v=l1", icons: ["/_p99/api/icons/1?v=c2", "/_p99/api/icons/2?v=c3"] },
};
const FILES = { "space?v=n1": "pitomd", "1?v=c1": "p99", "space?v=l1": "fepra", "1?v=c2": "fepra3", "2?v=c3": "jarvis" };

async function open(o, asked = []) {
  return openSpaces(browser, { width: 1440, height: 900, boards: BOARDS, pictures: (space, path) => {
    const at = /^\/icons\/(.+)$/.exec(path);
    if (!at) return null;
    asked.push(space.handle + " " + at[1]);
    return logo(FILES[at[1]]);
  }, ...o });
}

const board = (page, fn, arg) => page.evaluate(([src, arg]) => new Function("r", "arg", "return (" + src + ")(r, arg)")(document.querySelector("p99-root.app-board").shadowRoot, arg), [fn.toString(), arg]);
const drawn = (page) => page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelectorAll(".tile .chip-p[data-pic]").length > 2, null, { timeout: 10000 });

test("a project with an icon shows it as a circle and a space as a rounded square, each from its own space", async () => {
  const asked = [];
  const { page, errors } = await open({}, asked);
  await drawn(page);
  const seen = await board(page, (r) => {
    const rows = [...r.querySelectorAll(".rrow[data-project]")].filter((e) => e.querySelector(".dot")).map((e) => {
      const d = e.querySelector(".dot"), s = getComputedStyle(d);
      return { space: e.dataset.space, name: e.querySelector(".el").textContent, pic: "pic" in d.dataset, round: s.borderRadius, w: d.offsetWidth, h: d.offsetHeight, image: s.backgroundImage.startsWith("url(") };
    });
    const fan = [...r.querySelectorAll(".sfan i[data-space]")].map((e) => [e.dataset.space, "pic" in e.dataset, getComputedStyle(e).borderRadius]);
    const chips = [...r.querySelectorAll(".tile .chip-p")].map((e) => [e.textContent, "pic" in e.dataset, getComputedStyle(e, "::before").borderRadius]);
    return { rows, fan, chips };
  });
  const row = (space, name) => seen.rows.find((x) => x.space === space && x.name === name);
  for (const [space, name] of [["northwind", "Checkout"], ["lab", "Checkout"], ["lab", "Catalog"]]) {
    const x = row(space, name);
    assert.ok(x.pic && x.image, `${space} ${name} shows its icon`);
    assert.equal(x.round, "50%");
    assert.equal(x.w, x.h);
  }
  assert.equal(row("northwind", "Catalog").pic, false, "a project with no icon keeps its dot");
  assert.equal(row("docs", "Checkout").pic, false, "the same name in another space keeps its dot");
  for (const [space, pic, round] of seen.fan) {
    assert.equal(pic, space !== "docs", space);
    assert.notEqual(round, "50%");
  }
  assert.ok(seen.chips.some(([, pic]) => pic) && seen.chips.some(([, pic]) => !pic));
  assert.ok(seen.chips.filter(([, pic]) => pic).every(([, , round]) => round === "50%"));
  assert.equal(new Set(asked).size, 5);
  assert.equal(asked.length, 5, "each icon is read once");
  assert.deepEqual(errors, []);
  await page.context().close();
});

test("the icons fit on every size, light and dark", async () => {
  for (const look of ["light", "dark"]) for (const [width, height, phone] of [[1440, 900, false], [1100, 800, false], [393, 852, true]]) {
    const { page, errors } = await open({ width, height, phone, look, scale: 2 });
    await drawn(page);
    const over = await board(page, (r) => [...r.querySelectorAll(".tile")].filter((t) => [...t.querySelectorAll(".chip-p[data-pic]")].some((c) => c.getBoundingClientRect().right > t.getBoundingClientRect().right + 0.5)).length);
    assert.equal(over, 0);
    if (SHOTS) await page.screenshot({ path: join(SHOTS, `web-${look}-${width}.png`) });
    assert.deepEqual(errors, []);
    await page.context().close();
  }
});

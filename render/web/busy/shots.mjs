import { mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { boardShown, busy, cardShown, inBoard, launch, open } from "./stage.mjs";

const out = resolve(process.argv[2] || "tmp/show/web");
const only = process.argv.slice(3);
const SIZES = [["wide", 1950, 1220, false], ["desktop", 1440, 900, false], ["tablet", 1032, 1376, true], ["phone", 390, 844, true], ["phone-wide", 844, 390, true]];
const home = "/juniper";
const NEW_KEY = JSON.parse(readFileSync(new URL("../../../worker/src/web/look.json", import.meta.url), "utf8")).keys.new_card[0];
const KEY = "IMP-12804";

const pick = (page) => inBoard(page, (r, keys) => {
  for (const key of keys) {
    const tile = r.querySelector(`.p99-board.is-open .p99-card[data-key="${key}"]`);
    if (tile) tile.dispatchEvent(new MouseEvent("click", { bubbles: true, composed: true, ctrlKey: true }));
  }
}, busy().picked);

const SCREENS = {
  board: async (page) => { await page.goto(new URL(home, page.url()).href); await boardShown(page); },
  spaces: async (page) => { await page.goto(new URL("/", page.url()).href); await boardShown(page); },
  picked: async (page) => { await SCREENS.board(page); await pick(page); },
  waiting: async (page) => { await page.goto(new URL(home + "?pick=waiting", page.url()).href); await boardShown(page, 1); },
  card: async (page) => { await page.goto(new URL(`${home}/${KEY}`, page.url()).href); await cardShown(page); },
  talk: async (page) => { await page.goto(new URL(`${home}/BUG-12`, page.url()).href); await cardShown(page); },
  new: async (page) => { await SCREENS.board(page); await page.keyboard.press(NEW_KEY); },
  keys: async (page) => { await SCREENS.board(page); await page.keyboard.press("?"); },
  settings: async (page) => { await SCREENS.board(page); await page.keyboard.press(","); },
  filters: async (page) => { await SCREENS.board(page); await inBoard(page, (r) => [...r.querySelectorAll(".p99-board.is-open .filters")].find((e) => e.checkVisibility()).click()); },
  filtered: async (page) => { await page.goto(new URL(home + "?pick=bugs&mark=none", page.url()).href); await boardShown(page); },
  menu: async (page) => { await SCREENS.board(page); await inBoard(page, (r) => r.querySelector('.p99-board.is-open .p99-card[data-key="BUG-12"] .more').click()); },
};

mkdirSync(out, { recursive: true });
const browser = await launch();
let bad = 0;
try {
  for (const look of ["light", "dark"]) for (const [size, width, height, touch] of SIZES) for (const [name, go] of Object.entries(SCREENS)) {
    if (only.length && !only.every((x) => [look, size, name].includes(x) || x.split(",").some((y) => [look, size, name].includes(y)))) continue;
    if (name === "keys" && touch) continue;
    const { ctx, page, errors } = await open(browser, { width, height, look, touch, path: home });
    const file = join(out, `web-${name}-${size}-${look}.png`);
    try {
      await go(page);
      await page.mouse.move(1, 1);
      await page.waitForTimeout(700);
    } catch (e) {
      bad++;
      console.error(file, String(e && e.message).split("\n")[0]);
    }
    await page.screenshot({ path: file });
    if (errors.length) { bad++; console.error(file, errors.join("\n")); }
    await ctx.close();
  }
} finally {
  await browser.close();
}
process.exitCode = bad ? 1 : 0;

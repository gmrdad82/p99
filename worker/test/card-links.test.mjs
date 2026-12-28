import { describe, test, after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ORIGIN, launch, stage } from "./sheet-stage.mjs";
import { DOOR } from "./front-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

const table = JSON.parse(readFileSync(new URL("../../internal/card-key-fixtures.json", import.meta.url), "utf8"));

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser.close(); });

const AT = "2026-12-01T09:00:00.000Z";
const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const TITLES = { northwind: { "BUG-12": "The total is wrong", "TSK-2": "Northwind card 2 on the sample shop" }, lab: { "TSK-40": "Order the lamps", "ASK-7": "Which lamp?" }, docs: { "ASK-7": "Which page?" } };

function world(body, { hidden = [], comment = "" } = {}) {
  const asked = [];
  const reply = (space, method, path, data, search) => {
    const titles = TITLES[space.handle] || {};
    if (path === "/known") {
      const keys = new URLSearchParams(search).get("keys").split(",");
      asked.push([space.handle, ...keys]);
      return { cards: Object.fromEntries(keys.filter((k) => titles[k] && !hidden.includes(`${space.handle}/${k}`)).map((k) => [k, { key: k === "BUG-12" ? "FTR-12" : k, title: titles[k] }])) };
    }
    const card = /^\/issues\/([A-Z]+-\d+)$/.exec(path);
    if (!card || method !== "GET") return null;
    const first = card[1] === "TSK-1";
    return {
      issue: { key: card[1], id: Number(card[1].split("-")[1]), kind: "task", title: titles[card[1]] || `Card ${card[1]}`, body: first ? body : "Nothing more.", label: "New", status: "new", stage: "new", project: "Checkout", host: "shop.example.com", created_at: AT, updated_at: AT, reporter: ADA, assignee: null, markable: false, editable: true, page: {} },
      comments: first && comment ? [{ id: 1, body: comment, created_at: AT, author: ADA, attachments: [], mentions: [] }] : [], events: [], attachments: [],
    };
  };
  return { asked, reply };
}

const inCard = (page, fn, arg) => page.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-sheet").shadowRoot, arg), [String(fn), arg]);
const links = (page) => inCard(page, (r) => [...r.querySelectorAll(".p99-panel.is-open .p99-body .p99-card-link")].map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("aria-label"), a.title || a.getAttribute("data-tip") || ""]));
const words = (page) => inCard(page, (r) => [...r.querySelectorAll(".p99-panel.is-open .p99-body")].map((e) => e.textContent));

async function until(ask, why) {
  const end = Date.now() + 5000;
  for (;;) {
    if (await ask()) return;
    if (Date.now() > end) assert.fail(why);
    await new Promise((done) => setTimeout(done, 40));
  }
}

async function opened(body, more = {}, size = { width: 1440, height: 900 }) {
  const w = world(body, more);
  const s = await openSpaces(browser, { ...size, reply: w.reply });
  await inBoard(s.page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
  await until(async () => (await words(s.page)).length > 0, "the card opens");
  return { ...s, ...w };
}

const key = (page) => page.evaluate(() => {
  const p = document.querySelector("p99-root.app-sheet").shadowRoot.querySelector(".p99-panel.is-open");
  return p ? p.querySelector(".p99-key")?.textContent || "" : "";
});

describe("card links", { concurrency: 4 }, () => {
  test("the web board finds the same keys in the shared table as the app", async () => {
    const s = await stage(browser, { width: 900, height: 700 });
    try {
      for (const { name, md, cards } of table) {
        const found = await s.page.evaluate(async (md) => {
          const m = await import("/_p99/markdown.js?v=4.1.0");
          const box = document.createElement("div");
          box.append(...m.render(md));
          return m.cardSpots(box).map((x) => x.written);
        }, md);
        assert.deepEqual(found, cards, name);
      }
    } finally {
      await s.context.close();
    }
  });

  test("a key of this space, one of another space and a full link are links; other words and unknown keys are not", async () => {
    const { ctx, page, errors, asked } = await opened(`Same fault as **TSK-2**, BUG-12 and lab/TSK-40. TSK-40 is there too, ASK-7 is in two spaces, BUG-99 in none.\n\n- ${DOOR}/lab/TSK-40 the lamps\n- ${DOOR}/northwind/TSK-2\n- saved as UTF-8 and ISO-9001 \`TSK-2\``, { comment: "See TSK-2." });
    try {
      await until(async () => (await links(page)).length === 7, "the links are drawn");
      assert.deepEqual((await links(page)).map((l) => l.slice(0, 3)), [
        ["TSK-2", `${DOOR}/northwind/TSK-2`, "card TSK-2"],
        ["BUG-12", `${DOOR}/northwind/FTR-12`, "card BUG-12"],
        ["lab/TSK-40", `${DOOR}/lab/TSK-40`, "card lab/TSK-40"],
        ["TSK-40", `${DOOR}/lab/TSK-40`, "card TSK-40"],
        ["lab/TSK-40", `${DOOR}/lab/TSK-40`, "card lab/TSK-40"],
        ["TSK-2", `${DOOR}/northwind/TSK-2`, "card TSK-2"],
        ["TSK-2", `${DOOR}/northwind/TSK-2`, "card TSK-2"],
      ]);
      const text = (await words(page))[0];
      assert.match(text, /ASK-7 is in two spaces, BUG-99 in none/);
      const all = asked.flatMap(([space, ...keys]) => keys.map((k) => `${space}/${k}`));
      assert.equal(new Set(all).size, all.length, `no key is asked twice: ${JSON.stringify(asked)}`);
      assert.ok(asked.length <= 4, `few asks: ${JSON.stringify(asked)}`);
      assert.ok(!all.includes("northwind/TSK-2"), "a card on the page is not asked for");
      assert.ok(!all.some((k) => /\/BUG-12$/.test(k) && !k.startsWith("northwind")), "a key found at home is asked nowhere else");
      const look = await inCard(page, (r) => { const a = r.querySelector(".p99-card-link"); const s = getComputedStyle(a); return [s.whiteSpace, s.textDecorationLine, Number(s.fontWeight) >= 700, getComputedStyle(a, "::before").backgroundImage.includes("p99-64.png")]; });
      assert.deepEqual(look, ["nowrap", "underline", true, true]);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test("a card the reader may not open reads exactly like one that does not exist", async () => {
    const { ctx, page } = await opened("Not lab/TSK-40, not lab/TSK-41, not TSK-40.", { hidden: ["lab/TSK-40"], comment: "TSK-2" });
    try {
      await until(async () => (await links(page)).length === 1, "the known card is a link");
      const html = await inCard(page, (r) => r.querySelector(".p99-panel.is-open .p99-body").innerHTML);
      assert.equal(html, "Not lab/TSK-40, not lab/TSK-41, not TSK-40.");
    } finally {
      await ctx.close();
    }
  });

  for (const size of [{ width: 1440, height: 900 }, { width: 393, height: 852, phone: true }]) test(`${size.phone ? "phone" : "desktop"}: a link opens its card on the page, Back returns, and closing it leads to the board`, async () => {
    const { ctx, page, errors } = await opened("After lab/TSK-40.", {}, size);
    const press = () => inCard(page, (r) => r.querySelector(".p99-panel.is-open .p99-card-link").click());
    try {
      await until(async () => (await links(page)).length === 1, "the link is drawn");
      await page.evaluate(() => { window.stayed = true; });
      await press();
      await until(async () => (await key(page)) === "TSK-40", "the other card opens");
      assert.equal(await page.evaluate(() => location.pathname), "/lab/TSK-40");
      await page.goBack();
      await until(async () => (await key(page)) === "TSK-1", "Back returns to the first card");
      assert.equal(await page.evaluate(() => location.pathname), "/northwind/TSK-1");
      await until(async () => (await links(page)).length === 1, "the link is there again");
      await press();
      await until(async () => (await key(page)) === "TSK-40", "the other card opens again");
      await inCard(page, (r) => r.querySelector(".p99-panel.is-open .p99-x").click());
      if (size.phone) {
        await until(async () => (await key(page)) === "TSK-1", "the phone's arrow returns to the first card");
        await inCard(page, (r) => r.querySelector(".p99-panel.is-open .p99-x").click());
      }
      await until(async () => (await key(page)) === "", "the card closes");
      await until(() => page.evaluate(() => location.pathname === "/"), "the board's address is back");
      assert.equal(await page.evaluate(() => window.stayed), true);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });

  test("Copy gives what was written, with the whole address of a pasted link", async () => {
    const written = `See ${DOOR}/lab/TSK-40 and TSK-2 now.`;
    const { ctx, page } = await opened(written);
    try {
      await until(async () => (await links(page)).length === 2, "the links are drawn");
      const copy = (cut) => inCard(page, (r, cut) => {
        const body = r.querySelector(".p99-panel.is-open .p99-body");
        const range = document.createRange();
        range.selectNodeContents(body);
        if (cut) range.setStart(body.querySelector(".p99-card-link").firstChild, 4);
        const picked = r.getSelection();
        picked.removeAllRanges();
        picked.addRange(range);
        const data = new DataTransfer();
        const e = new ClipboardEvent("copy", { clipboardData: data, bubbles: true, cancelable: true, composed: true });
        body.dispatchEvent(e);
        return e.defaultPrevented ? data.getData("text/plain") : String(picked);
      }, cut);
      await until(() => inCard(page, (r) => r.querySelector(".p99-panel.is-open .p99-body").innerText.length > 0), "the card has slid in");
      assert.equal(await copy(false), written);
      assert.equal(await copy(true), "TSK-40 and TSK-2 now.");
    } finally {
      await ctx.close();
    }
  });

  test("a space's own board links its own cards and leaves an unknown key plain", async () => {
    const file = (path) => (path === "/_p99/api/known" ? { status: 200, contentType: "application/json", body: JSON.stringify({ cards: { "BUG-12": { key: "BUG-12", title: "The total is wrong" } } }) } : null);
    const s = await stage(browser, { width: 1200, height: 800, body: `BUG-12, shop/BUG-12, ${ORIGIN}/BUG-12 and BUG-13`, talk: false, world: { file } });
    const drawn = () => s.page.evaluate(() => [...document.querySelectorAll("p99-root")].flatMap((e) => [...(e.shadowRoot?.querySelectorAll(".p99-body .p99-card-link") ?? [])]).map((a) => [a.textContent, a.href]));
    try {
      await until(async () => (await drawn()).length === 3, "the links are drawn");
      assert.deepEqual(await drawn(), [["BUG-12", `${ORIGIN}/BUG-12`], ["shop/BUG-12", `${ORIGIN}/BUG-12`], ["BUG-12", `${ORIGIN}/BUG-12`]]);
      assert.deepEqual(s.errors, []);
    } finally {
      await s.context.close();
    }
  });
});

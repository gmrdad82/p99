import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { cards, inBoard, inSheet, launch, OWN, shelf, shown, standOwn, until, world } from "./instant-stage.mjs";
import { world as spaceWorld } from "./connector-world.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const gate = (w) => { let free; w.hold = new Promise((ok) => (free = ok)); return () => { w.hold = null; free(); }; };
const waits = (page) => page.evaluate(() => !!document.querySelector("p99-root.app-cold"));

async function warm(w) {
  const t = await standOwn(browser, w);
  await t.page.goto(OWN + "/");
  await shown(t.page, 8);
  await until("the board and the person kept", async () => { const k = Object.keys(await shelf(t.page)); return k.includes("~first") && k.some((x) => x.startsWith("here|")); });
  return t;
}

test("a space's own page draws its kept board and card first, then what is new, in place", async () => {
  const w = Object.assign(world(), { mark: "a".repeat(43) });
  const { ctx, page, errors } = await warm(w);
  try {
    await inBoard(page, (r) => r.querySelector('.p99-card[data-key="TSK-1"]').click());
    await until("the card kept", async () => Object.keys(await shelf(page)).includes("!here|TSK-1"));
    const free = gate(w);
    await page.goto(OWN + "/TSK-1");
    await shown(page, 8);
    await until("the kept card", () => inSheet(page, (r) => r.querySelectorAll(".p99-panel.is-open .p99-thread > li").length === 9));
    assert.equal(await waits(page), false);
    w.boards.get("northwind").cards[2].title = "A title someone changed";
    free();
    await until("the change", () => inBoard(page, (r) => r.textContent.includes("A title someone changed")));
    w.away = true;
    await page.goto(OWN + "/");
    await shown(page, 8);
    await until("the words", () => inBoard(page, (r) => /Showing what was read/.test(r.querySelector(".content").innerText)));
    assert.equal(await page.evaluate(() => document.getElementById("app").dataset.screen), "board");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("on a space's own page another person starts with nothing, and an ended session wipes the copy", async () => {
  const w = Object.assign(world(), { mark: "a".repeat(43) });
  const { ctx, page } = await warm(w);
  try {
    w.mark = "b".repeat(43);
    const free = gate(w);
    await page.reload({ waitUntil: "commit" });
    await until("the shapes", () => waits(page));
    assert.equal((await cards(page)) || 0, 0);
    assert.deepEqual(Object.keys(await shelf(page)), ["~form"]);
    free();
    await shown(page, 8);
    w.ended = true;
    await page.reload();
    await until("the sign-in", () => page.evaluate(() => !!document.querySelector(".app-signin")));
    await until("an empty shelf", async () => Object.keys(await shelf(page)).length === 0);
  } finally { await ctx.close(); }
});

test("the page names whose copy it is by a mark of the code, the same at every sign-in, another for another person, gone after signing out", async () => {
  const w = await spaceWorld();
  const headers = (cookie) => ({ origin: w.origin, "x-p99-app": "1", "content-type": "application/json", "cf-connecting-ip": "192.0.2.200", ...(cookie ? { cookie } : {}) });
  const sign = async (who, steps, cookie) => {
    const r = await w.send(`${w.origin}/_p99/app/signin`, { method: "POST", headers: headers(cookie), body: JSON.stringify({ email: w.email(who), totp: w.digits(who, steps) }) });
    assert.equal(r.status, 200);
    return { said: (await r.json()).kept, cookie: r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ") };
  };
  const page = async (cookie) => (await (await w.send(w.origin + "/", { headers: cookie ? { cookie } : {} })).text()).match(/data-kept="([^"]+)"/)?.[1] ?? null;
  const who = Object.keys(w.secrets).filter((x) => w.one("SELECT totp_secret FROM codes WHERE email = ?", w.email(x)).totp_secret);
  const a = await sign(who[0], 0);
  assert.match(a.said, /^[0-9a-f]{43}$/);
  assert.equal(await page(a.cookie), a.said);
  assert.equal((await sign(who[0], 1)).said, a.said);
  const b = await sign(who[1], 0, a.cookie);
  assert.notEqual(b.said, a.said, "a browser that held another person's cookies");
  assert.equal(await page(b.cookie), b.said);
  assert.equal(await page(null), null);
  const old = a.cookie.split("; ").find((c) => c.startsWith("__Host-p99="));
  assert.match(await page(old), /^[0-9a-f]{43}$/, "a session from before the mark still has one");
  const out = await w.send(`${w.origin}/_p99/app/signout`, { method: "POST", headers: headers(b.cookie), body: "{}" });
  assert.equal(out.status, 200);
  assert.ok(out.headers.getSetCookie().some((c) => c.startsWith("__Host-p99-kept=;")));
});

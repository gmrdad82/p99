import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace" };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper" };
const year = new Date().getFullYear();

async function card(size, change = {}, events = []) {
  const sent = [];
  const reply = (space, method, path, body) => {
    if (method === "POST" && path === "/move") { sent.push(JSON.parse(body)); return { ok: true }; }
    if (method !== "GET" || path !== "/issues/TSK-1") return null;
    return {
      issue: { key: "TSK-1", id: 1, kind: "bug", title: "The total does not update after a coupon is removed", body: "See the cart.", status: "in-progress", stage: "in-progress", label: "In progress", project: "Checkout", host: "shop.example.com", created_at: `${year}-01-05T12:00:00Z`, updated_at: `${year}-01-06T12:00:00Z`, due: `${year}-01-10`, overdue: true, reporter: { ...ADA, agent: true, via: "claude" }, assignee: GRACE, markable: false, editable: true, page: {}, ...change },
      comments: [], events: events.map((e, n) => ({ at: `${year}-01-05T1${n}:00:00Z`, actor: ADA.email, by: ADA, ...e })), attachments: [],
    };
  };
  const o = await openSpaces(browser, { ...size, reply });
  await inBoard(o.page, (r) => r.querySelector('.tile[data-key="TSK-1"]').click());
  await o.page.locator(".p99-facts .p99-filed").waitFor();
  await o.page.waitForTimeout(500);
  return { ...o, sent };
}

const look = (page) => page.locator(".p99-facts").evaluate((f) => {
  const shown = [...f.children].filter((e) => e.getClientRects().length), rows = [];
  for (const e of shown) { const b = e.getBoundingClientRect(); if (!rows.length || b.top >= rows.at(-1) - 2) rows.push(b.bottom); else rows[rows.length - 1] = Math.max(rows.at(-1), b.bottom); }
  const box = f.getBoundingClientRect(), root = f.getRootNode(), head = root.querySelector(".p99-item-head");
  const view = f.closest("[data-view=item]");
  return {
    order: shown.map((e) => e.className), rows: rows.length, out: shown.filter((e) => e.getBoundingClientRect().right > box.right + 0.5).map((e) => e.className),
    due: f.querySelector(".p99-due-day").innerText.trim(), filed: f.querySelector(".p99-filed .p99-sr").textContent, tip: f.querySelector(".p99-filed").title || f.querySelector(".p99-filed").dataset.tip, mark: f.querySelector(".p99-filed .p99-face").dataset.agent,
    labels: view.querySelectorAll("dt").length, space: view.querySelector(".p99-menu-space span").textContent, chip: !!view.querySelector(".p99-field-space"),
    said: view.querySelector(".p99-labels .p99-key + .p99-sr").textContent, kindWide: parseFloat(getComputedStyle(head, "::after").width), kind: getComputedStyle(head, "::after").backgroundColor, rest: getComputedStyle(head).borderBottomColor, wide: head.getBoundingClientRect().width,
    controls: [...f.querySelectorAll("button, input[role=combobox]")].filter((e) => e.getClientRects().length && !e.disabled).length,
  };
});

for (const [width, height, phone, scheme] of [[360, 760, true, "light"], [393, 852, true, "dark"], [430, 932, true, "light"], [1440, 900, false, "light"]]) {
  test(`${width}: a card says its project, lane, assignee, day and who filed it in one row, two at most, and its space by the line`, async () => {
    const { ctx, page, errors } = await card({ width, height, phone, look: scheme });
    try {
      const got = await look(page);
      assert.deepEqual(got.order, ["p99-field-project", "p99-field-status", "p99-field-owner", "p99-field-due", "p99-filed"]);
      assert.ok(got.rows <= 2, `${got.rows} rows`);
      assert.deepEqual([got.out, got.labels, got.chip, got.due, got.mark], [[], 0, false, "Jan 10", "claude"]);
      assert.equal(got.filed, "Filed by Claude for ada.lovelace, Jan 5");
      assert.deepEqual([got.said, got.space], ["Bug in Northwind", "Space: Northwind"]);
      assert.ok(got.kindWide > 40 && got.kindWide < got.wide / 3, `the kind's part is ${got.kindWide} of ${got.wide}`);
      assert.notEqual(got.kind, got.rest);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  });
}

test("the lane in the row opens a menu that moves the card, and the assignee opens its picker inside the panel", async () => {
  const { ctx, page, sent, errors } = await card({ width: 393, height: 852, phone: true });
  try {
    await page.locator(".p99-facts .p99-field-status button").click();
    assert.deepEqual(await page.locator(".p99-facts .p99-dd-list [role=option]").allInnerTexts(), ["New", "Planned", "In progress", "Validating", "Releasing", "Done"]);
    await page.locator(".p99-facts .p99-dd-list [role=option]").nth(3).click();
    await page.waitForFunction(() => true);
    await page.waitForTimeout(600);
    assert.deepEqual(sent, [{ key: "TSK-1", from: "In progress", to: "Validating" }]);
    const high = await page.locator(".p99-facts input[role=combobox]").evaluate((e) => { const b = e.getBoundingClientRect(), r = e.getRootNode(), on = (y) => { const x = r.elementFromPoint(b.left + b.width / 2, y); return x === e || (x && x.matches("label") && x.control === e); }; return [on(b.top - 6), on(b.bottom + 6)]; });
    assert.deepEqual(high, [true, true], "the assignee takes a thumb");
    await page.locator(".p99-facts input[role=combobox]").focus();
    await page.locator(".p99-facts .p99-listbox li").nth(1).waitFor();
    const at = await page.locator(".p99-facts .p99-listbox").evaluate((e) => { const b = e.getBoundingClientRect(); return [b.left, b.right, innerWidth]; });
    assert.ok(at[0] >= 0 && at[1] <= at[2], JSON.stringify(at));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("someone who may only read sees the same row as text, and a day of another year names it", async () => {
  const { ctx, page } = await card({ width: 1440, height: 900 }, { editable: false, due: "2031-02-03", overdue: false });
  try {
    const got = await look(page);
    assert.deepEqual([got.controls, got.due, got.rows <= 2], [0, "Feb 3, 2031", true]);
    assert.deepEqual(got.order, ["p99-field-project", "p99-field-status", "p99-field-owner", "p99-field-due", "p99-filed"]);
  } finally {
    await ctx.close();
  }
});

test("a move in the history names the lane for every stored spelling", async () => {
  const label = (from, to, more = {}) => ({ kind: "label", detail: { from, to, ...more } });
  const { ctx, page } = await card({ width: 1440, height: 900 }, {}, [label("inbox", "in_progress"), label("in progress", "needs-you"), label("Validating", "done", { resolution: "dropped" }), { kind: "status", detail: { from: "received", to: "duplicate" } }]);
  try {
    assert.deepEqual((await page.locator(".p99-pill:is([data-tone=lane],[data-tone=status])").allInnerTexts()).sort(), ["In progress → Validating", "New → Done, duplicate", "New → In progress", "Validating → Done, dropped"]);
  } finally {
    await ctx.close();
  }
});

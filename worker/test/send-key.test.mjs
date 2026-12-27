import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { launch, stage, repo } from "./sheet-stage.mjs";

const panel = readFileSync(join(repo, "worker/src/web/panel.js"), "utf8");

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

function sent(page) {
  const out = [];
  page.on("request", (q) => { if (q.method() !== "GET" && !q.url().includes("/stream-ticket")) out.push(q.method() + " " + new URL(q.url()).pathname); });
  return out;
}

async function settle(page) { await page.waitForTimeout(450); }

async function newLine(page, box) {
  await box.click();
  await box.fill("");
  await page.keyboard.type("one");
  await page.keyboard.press("Enter");
  await page.keyboard.type("two");
  assert.equal(await box.inputValue(), "one\ntwo", "Enter alone adds a line");
}

async function disabled(box, on) {
  await box.evaluate((e, on) => { e.form.querySelector("button[type=submit]").disabled = on; }, on);
}

async function hint(box) {
  return box.evaluate((t) => {
    const h = t.parentNode.querySelector(".p99-send-hint");
    const s = getComputedStyle(h);
    const a = h.getBoundingClientRect();
    const frame = t.closest(".p99-compose .p99-send");
    const b = (frame ?? t).getBoundingClientRect();
    const ts = getComputedStyle(t);
    const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
    return { text: h.textContent, shown: s.display !== "none", opacity: Number(s.opacity), colour: rgb(s.color), ink: rgb(ts.color), right: b.right - a.right, bottom: b.bottom - a.bottom, inside: a.left >= b.left && a.top >= b.top && a.right <= b.right && a.bottom <= b.bottom, room: frame ? a.top - t.getBoundingClientRect().bottom : parseFloat(ts.paddingBottom) - (b.bottom - a.top), keys: t.getAttribute("aria-keyshortcuts") };
  });
}

function placed(h, verb, keys = "Ctrl+Enter") {
  assert.equal(h.text, `${keys} to ${verb}`);
  assert.doesNotMatch(h.text, /\b(check|cross)/i);
  assert.ok(h.shown, verb + ": the hint shows on a desktop");
  assert.ok(h.inside, verb + ": the hint sits inside the box");
  assert.ok(h.right >= (verb === "comment" ? 12 : 16), `${verb}: the hint clears the resize corner (${h.right}px)`);
  assert.ok(h.room >= 0, `${verb}: the reserved strip keeps typed text off the hint (${h.room}px)`);
  assert.notDeepEqual(h.colour, h.ink, verb + ": the hint is muted, not ink");
}

test("one helper gives every multi-line box on the web its Ctrl+Enter", () => {
  const boxes = [...panel.matchAll(/h\("textarea", \{([^}]*)\}/g)].map((m) => m[1]);
  assert.equal(boxes.length, 4);
  const calls = [...panel.matchAll(/sendKey\(/g)].length;
  assert.equal(calls, 4, "the helper and three boxes: details, comment, new card");
  assert.equal(boxes.filter((b) => b.includes("p99-title-field")).length, 1, "the one-line title keeps Enter to save");
  assert.equal([...panel.matchAll(/requestSubmit\(\)/g)].length, 1, "no box keeps its own Ctrl+Enter");
});

for (const dark of [false, true]) {
  const scheme = dark ? "dark" : "light";

  test(`${scheme}: the comment box sends with Ctrl+Enter as Send does, is inert while Send is disabled, and Enter adds a line`, async () => {
    const { page, context, errors } = await stage(browser, { width: 1400, height: 900, dark });
    try {
      const asked = sent(page);
      const box = page.locator(".p99-comment-form textarea");
      placed(await hint(box), "comment");
      await newLine(page, box);
      await settle(page);
      const h = await hint(box);
      placed(h, "comment");
      assert.equal(h.opacity, 1);
      assert.equal(h.keys, "Control+Enter");
      await disabled(box, true);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.deepEqual(asked, [], "inert while the button is disabled");
      await disabled(box, false);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.deepEqual(asked, ["POST /_p99/api/issues/TSK-213/comments"]);
      assert.deepEqual(errors.filter((e) => !/404/.test(e)), []);
    } finally {
      await context.close();
    }
  });

  test(`${scheme}: the details editor saves with Ctrl+Enter as Save does, and a new card's details send as Send does`, async () => {
    const { page, context, errors } = await stage(browser, { width: 1400, height: 900, dark });
    try {
      const asked = sent(page);
      await page.locator(".p99-details-edit").click();
      const box = page.locator(".p99-body-edit textarea");
      await newLine(page, box);
      placed(await hint(box), "save");
      await disabled(box, true);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.deepEqual(asked, []);
      await disabled(box, false);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.deepEqual(asked, ["PATCH /_p99/api/issues/TSK-213"]);
      asked.length = 0;
      await page.keyboard.press("Escape");
      await settle(page);
      await page.keyboard.press("Escape");
      await settle(page);
      await page.keyboard.press("n");
      const fresh = page.locator(".p99-new textarea");
      await fresh.waitFor();
      await newLine(page, fresh);
      placed(await hint(fresh), "send");
      await page.locator(".p99-new input[name=title]").fill("The total keeps the old price");
      await fresh.click();
      await disabled(fresh, true);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.deepEqual(asked, []);
      await disabled(fresh, false);
      await page.keyboard.press("Control+Enter");
      await settle(page);
      assert.ok(asked.includes("POST /_p99/api/cards"), asked.join(" "));
      assert.deepEqual(errors.filter((e) => !/404/.test(e)), []);
    } finally {
      await context.close();
    }
  });
}

test("on a Mac the key is Command+Enter and the hint says so", async () => {
  const { page, context } = await stage(browser, { width: 1400, height: 900, platform: "MacIntel" });
  try {
    const asked = sent(page);
    const box = page.locator(".p99-comment-form textarea");
    await box.click();
    await page.keyboard.type("Seen on a Mac");
    await settle(page);
    const h = await hint(box);
    placed(h, "comment", "⌘ Enter");
    assert.equal(h.keys, "Meta+Enter");
    await page.keyboard.press("Control+Enter");
    await settle(page);
    assert.deepEqual(asked, []);
    assert.equal(await box.inputValue(), "Seen on a Mac");
    await page.keyboard.press("Meta+Enter");
    await settle(page);
    assert.deepEqual(asked, ["POST /_p99/api/issues/TSK-213/comments"]);
  } finally {
    await context.close();
  }
});

test("a phone or tablet shows no hint, and an attached keyboard's Ctrl+Enter still sends", async () => {
  const { page, context } = await stage(browser, { width: 820, height: 1180, touch: true });
  try {
    const asked = sent(page);
    const box = page.locator(".p99-comment-form textarea");
    await box.focus();
    await page.keyboard.type("From a tablet");
    await settle(page);
    const h = await hint(box);
    assert.equal(h.shown, false);
    await page.keyboard.press("Control+Enter");
    await settle(page);
    assert.deepEqual(asked, ["POST /_p99/api/issues/TSK-213/comments"]);
  } finally {
    await context.close();
  }
});

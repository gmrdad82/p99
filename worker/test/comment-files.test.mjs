import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { launch, repo, stage } from "./sheet-stage.mjs";

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 360, height: 800, touch: true };
const PICTURE = readFileSync(`${repo}/core/demo/files/cart-total.png`);
const FILM = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const src = (id) => `/_p99/view/${id}/0/1893456000/${"0".repeat(32)}`;
const file = (id, name, type, comment = null, more = {}) => ({ id, name, type, bytes: 48213, role: "file", comment_id: comment, created_at: "2026-12-01T10:00:00Z", ...(/^(image|video)/.test(type) ? { src: src(id) } : {}), ...more });

function world(many = 2, broken = new Set()) {
  const asked = [];
  const pictures = Array.from({ length: many }, (_, n) => file(100 + n, `total-${n + 1}.png`, "image/png", 1));
  return {
    asked,
    broken,
    issue: (base) => ({
      ...base,
      attachments: [
        file(1, "cart-total.png", "image/png"),
        file(2, "console.txt", "text/plain"),
        ...pictures,
        file(50, "checkout.webm", "video/webm", 2, { frame: true, seconds: 3, frame_src: src(900) }),
        file(51, "console-after-the-fix-on-the-slow-line-of-the-shop.txt", "text/plain", 2),
        file(60, "from-a-deleted-comment.png", "image/png", 999),
      ],
      comments: [
        { ...base.comments[0], body: "The total keeps its width now.", attachments: pictures.map((a) => a.id) },
        { ...base.comments[1], body: "The whole recording.", attachments: [50, 51] },
        { ...base.comments[2], body: "The same place as here.\n\n![The total](p99:1)\n\nSee [the first one](p99:1), not `![x](p99:2)`." },
      ],
    }),
    file: (path) => {
      const id = Number(/^\/_p99\/(?:view|api\/files)\/(\d+)/.exec(path)?.[1]);
      if (!id) return null;
      asked.push(id);
      if (broken.has(id)) return { status: 500, body: "" };
      return id === 50 ? { status: 200, contentType: "video/webm", body: FILM } : { status: 200, contentType: "image/png", body: PICTURE };
    },
  };
}

const open = (size, w, more = {}) => stage(browser, { ...size, body: "The total.", world: w, ...more });
const broke = (s) => s.errors.filter((e) => !e.startsWith("Failed to load resource"));
const held = (s, n) => s.page.locator(`[data-entry=c${n}] .p99-held`);
const ids = (at) => at.locator("li").evaluateAll((all) => all.map((e) => Number(e.dataset.file)));

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) for (const many of [1, 8]) test(`a comment holds its ${many === 1 ? "one picture" : "eight pictures"} small and inside it, ${name}`, async () => {
  const s = await open(size, world(many));
  await held(s, 1).scrollIntoViewIfNeeded();
  await held(s, 2).scrollIntoViewIfNeeded();
  assert.equal((await ids(held(s, 1))).length, many);
  const facts = await s.page.evaluate(() => {
    const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-held"));
    const wide = (e) => e.getBoundingClientRect();
    return {
      small: [...r.querySelectorAll(".p99-held .p99-tile-face")].map((e) => wide(e).height),
      card: wide(r.querySelector(".p99-files .p99-tile-face")).height,
      row: new Set([...r.querySelectorAll(".p99-files li")].map((e) => Math.round(wide(e).top))).size,
      out: [...r.querySelectorAll(".p99-held li")].filter((e) => wide(e).right > wide(e.closest(".p99-comment")).right).length,
      page: document.documentElement.scrollWidth - innerWidth,
    };
  });
  for (const h of facts.small) assert.ok(h < facts.card, `${h} is smaller than the card's own ${facts.card}`);
  assert.equal(facts.row, 1, "the card's three files share one row");
  assert.equal(facts.out, 0);
  assert.ok(facts.page <= 0);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("the card's own strip keeps its files and the one whose comment is gone, and no comment's", async () => {
  const s = await open(WIDE, world());
  assert.deepEqual(await s.page.locator(".p99-files .p99-tile").evaluateAll((all) => all.map((e) => e.getAttribute("aria-label").split(", ")[0])), ["cart-total.png", "console.txt", "from-a-deleted-comment.png"]);
  assert.equal(await s.page.locator(".p99-files-count").innerText(), "3 files");
  await s.context.close();
});

test("a file named by its id shows small in the comment and its link opens the same viewer", async () => {
  const s = await open(WIDE, world());
  assert.deepEqual(await ids(held(s, 3)), [1]);
  assert.equal(await s.page.locator("[data-entry=c3] .p99-body img").count(), 0);
  assert.doesNotMatch(await s.page.locator("[data-entry=c3] .p99-body").innerText(), /\n\s*\n\s*\n/, "no hole where the picture was");
  assert.match(await s.page.locator("[data-entry=c3] .p99-body").innerText(), /See the first one.*not !\[x\]\(p99:2\)/);
  await s.page.locator("[data-entry=c3] .p99-body a").click();
  assert.equal(await s.page.locator(".p99-lens-name").innerText(), "cart-total.png");
  await s.context.close();
});

test("a press opens the picture in the viewer, and next stays with that comment's files", async () => {
  const s = await open(WIDE, world());
  await s.page.locator("[data-file='101'] .p99-tile").click();
  const name = s.page.locator(".p99-lens-name");
  assert.match(await name.innerText(), /^total-2\.png\s+·\s+2 \/ 2$/);
  await s.page.keyboard.press("ArrowRight");
  assert.match(await name.innerText(), /^total-1\.png\s+·\s+1 \/ 2$/);
  await s.page.keyboard.press("Escape");
  await s.page.locator(".p99-files .p99-lensable").first().click();
  assert.match(await name.innerText(), /^cart-total\.png\s+·\s+1 \/ 2$/);
  await s.context.close();
});

test("a video shows its length and plays in the viewer", async () => {
  const s = await open(WIDE, world());
  const film = s.page.locator("[data-file='50'] .p99-tile");
  await film.scrollIntoViewIfNeeded();
  await s.page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector(".p99-tile-long")?.textContent === "0:03"), null, { timeout: 5000 });
  assert.equal(await film.locator("video").count(), 0);
  await film.click();
  assert.equal(await s.page.locator(".p99-lens-film").isVisible(), true);
  assert.equal(await s.page.locator(".p99-lens > img").isVisible(), false);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("pictures out of sight are not asked for, and one that arrives moves nothing", async () => {
  const w = world(8);
  const s = await open({ width: 360, height: 420, touch: true }, w, { body: undefined });
  assert.deepEqual(w.asked.filter((id) => id >= 100), []);
  const high = () => held(s, 1).evaluate((e) => e.getBoundingClientRect().height);
  const before = await high();
  await held(s, 1).scrollIntoViewIfNeeded();
  await s.page.waitForTimeout(500);
  assert.equal(w.asked.filter((id) => id >= 100).length, 8);
  assert.equal(await high(), before);
  await s.context.close();
});

test("a picture that did not load says its name and loads on a second try", async () => {
  const broken = new Set([100]);
  const s = await open(WIDE, world(2, broken));
  const mini = s.page.locator("[data-file='100'] .p99-tile");
  await mini.scrollIntoViewIfNeeded();
  await s.page.locator("[data-file='100'] .p99-tile[data-failed]").waitFor({ timeout: 5000 });
  assert.equal(await mini.locator(".p99-tile-name").innerText(), "total-1.png");
  assert.equal(await mini.locator("small").innerText(), "Retry");
  broken.clear();
  await mini.click();
  await s.page.locator("[data-file='100'] .p99-tile:not([data-failed]) img").waitFor({ timeout: 5000 });
  assert.equal(await s.page.locator(".p99-lens").count(), 0, "the press tried again and opened nothing");
  await s.context.close();
});

test("a picture added to a comment shows small before it is sent and can be taken out", async () => {
  const s = await open(PHONE, world());
  await s.page.locator(".p99-comment-form input[type=file]").setInputFiles([{ name: "after.png", mimeType: "image/png", buffer: PICTURE }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("notes") }]);
  const rows = s.page.locator(".p99-comment-form .p99-file-list li");
  assert.equal(await rows.count(), 2);
  await s.page.waitForTimeout(300);
  assert.ok(await rows.first().locator("canvas").evaluate((e) => e.width) > 1);
  await rows.first().locator("button").click();
  assert.equal(await rows.count(), 1);
  assert.match(await rows.first().innerText(), /notes\.txt/);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

const LONG = "checkout-total-on-the-last-step-after-the-address-changes.png";
const only = (attachments) => ({ ...world(0), issue: (base) => ({ ...base, attachments, comments: [] }) });
const edges = (s) => s.page.evaluate(() => {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-details"));
  const right = (e) => e && Math.round(e.getBoundingClientRect().right);
  const words = r.querySelector(".p99-attach span:last-child");
  return { attach: right(words), order: right(r.querySelector(".p99-discussion")), count: r.querySelector(".p99-files-count")?.textContent ?? null, clip: !!r.querySelector(".p99-attach svg") };
});

for (const [name, size] of [["wide", WIDE], ["phone", { ...PHONE, width: 393 }]]) test(`a card's files stand four in a row with the end of a long name in sight, ${name}`, async () => {
  const s = await open(size, only([file(1, LONG, "image/png"), file(2, "console.txt", "text/plain"), file(3, "a.zip", "application/zip"), file(4, "b.pdf", "application/pdf", null, { pages: 3 })]));
  const tiles = await s.page.locator(".p99-files .p99-tile").evaluateAll((all) => all.map((e) => ({ top: Math.round(e.getBoundingClientRect().top), text: e.querySelector(".p99-tile-name").innerText, label: e.getAttribute("aria-label"), fits: e.querySelector(".p99-tile-name").scrollWidth <= e.querySelector(".p99-tile-name").clientWidth })));
  assert.equal(new Set(tiles.map((t) => t.top)).size, 1);
  assert.equal(tiles[0].text.split("\n").length, 2);
  assert.match(tiles[0].text, /^checkout-[^]*….*\.png$/);
  assert.ok(tiles.every((t) => t.fits));
  assert.equal(tiles[0].label, `${LONG}, 47 KB`);
  assert.equal(tiles[3].label, "b.pdf, PDF · 3 pages, 47 KB");
  const at = await edges(s);
  assert.equal(at.count, "4 files");
  assert.ok(at.clip && Math.abs(at.attach - at.order) <= 1, `Attach ends at ${at.attach}, the comments' row at ${at.order}`);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("a card with no files keeps Attach in place, and someone who may not attach sees no row", async () => {
  const s = await open(PHONE, only([]));
  const at = await edges(s);
  assert.equal(at.count, "No files");
  assert.ok(Math.abs(at.attach - at.order) <= 1);
  await s.context.close();
  const r = await open(PHONE, only([]), { edit: false });
  assert.equal(await r.page.locator(".p99-details-attach").count(), 0);
  await r.context.close();
  const f = await open(PHONE, only([file(2, "console.txt", "text/plain")]), { edit: false });
  assert.equal(await f.page.locator(".p99-files-count").innerText(), "1 file");
  assert.equal(await f.page.locator(".p99-attach").count(), 0);
  await f.context.close();
});

test("the viewer offers the open picture as a download", async () => {
  const s = await open(WIDE, world());
  await s.page.locator(".p99-files .p99-lensable").first().click();
  const [got] = await Promise.all([s.page.waitForEvent("download", { timeout: 5000 }), s.page.locator(".p99-lens-get").click()]);
  assert.equal(got.suggestedFilename(), "cart-total.png");
  await s.context.close();
});

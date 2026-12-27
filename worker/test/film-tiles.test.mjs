import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { jpegSize } from "../src/media.js";
import { KEY, launch, stage } from "./sheet-stage.mjs";

const WIDE = { width: 1440, height: 900 };
const FILM = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));
const FRAME = readFileSync(new URL("./fixtures/frame.jpg", import.meta.url));
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const src = (id) => `/_p99/view/${id}/0/1893456000/${"0".repeat(32)}`;
const film = (id, name, more) => ({ id, name, type: "video/webm", bytes: 48213, role: "file", comment_id: null, created_at: "2026-12-01T10:00:00Z", src: src(id), ...more });

function world(attachments) {
  const w = {
    asked: [],
    puts: [],
    attachments,
    issue: (base) => ({ ...base, comments: [], attachments: w.attachments }),
    file: (path) => {
      const id = Number(/^\/_p99\/view\/(\d+)/.exec(path)?.[1]);
      if (!id) return null;
      w.asked.push(id);
      return id >= 900 ? { status: 200, contentType: "image/jpeg", body: FRAME } : { status: 200, contentType: "video/webm", body: FILM };
    },
    answer: (method, path, body) => {
      if (method !== "PUT") return null;
      w.puts.push([path, body]);
      if (path.includes("/frame")) return { id: 70, frame: true };
      return { id: 70, name: "after.webm", type: "video/webm", frame: false, seconds: null };
    },
  };
  return w;
}
const open = (w, more = {}) => stage(browser, { ...WIDE, body: "The total.", world: w, ...more });
const tile = (s, id) => s.page.locator(`[data-file='${id}'] .p99-tile`);
const until = async (ready, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await new Promise((r) => setTimeout(r, 50))) if (ready()) return true;
  return ready();
};
const frames = (w) => w.puts.filter(([path]) => path.includes("/frame"));

test("a video's tile is its stored picture with a play sign and its length, and the video itself is not loaded", async () => {
  const w = world([film(50, "checkout.webm", { frame: true, seconds: 75, frame_src: src(900) }), film(51, "console.webm", { frame: false, seconds: null }), film(52, "older.webm", {})]);
  const s = await open(w);
  await tile(s, 50).locator("img").waitFor({ timeout: 5000 });
  assert.equal(await tile(s, 50).locator(".p99-tile-long").innerText(), "1:15");
  assert.equal(await tile(s, 50).locator(".p99-tile-play svg").count(), 1);
  assert.equal(await tile(s, 50).locator("img").evaluate((e) => e.naturalWidth), 480);
  for (const id of [51, 52]) {
    assert.equal(await tile(s, id).locator(".p99-tile-slab svg").count(), 1);
    assert.equal(await tile(s, id).locator("img,video").count(), 0);
  }
  await s.page.waitForTimeout(300);
  assert.deepEqual(w.asked, [900]);
  assert.deepEqual(s.errors, []);
  await s.context.close();
});

test("a video whose picture doesn't load keeps the play tile and still opens", async () => {
  const w = world([film(50, "checkout.webm", { frame: true, seconds: 3, frame_src: src(900) })]);
  const file = w.file;
  w.file = (path) => (path.includes("/900/") ? (w.asked.push(900), { status: 404, body: "" }) : file(path));
  const s = await open(w);
  assert.ok(await until(() => w.asked.includes(900)));
  await s.page.waitForTimeout(200);
  assert.equal(await tile(s, 50).locator(".p99-tile-slab svg").count(), 1);
  assert.equal(await tile(s, 50).getAttribute("data-failed"), null);
  await tile(s, 50).click();
  assert.equal(await s.page.locator(".p99-lens-film").isVisible(), true);
  await s.context.close();
});

test("the browser takes a frame of a video it attaches and stores it after the upload", async () => {
  const w = world([]);
  const s = await open(w);
  await s.page.locator(".p99-details-attach input[type=file]").setInputFiles([{ name: "after.webm", mimeType: "video/webm", buffer: FILM }]);
  assert.ok(await until(() => frames(w).length === 1), JSON.stringify(w.puts.map(([p]) => p)));
  assert.match(w.puts[0][0], new RegExp(`/issues/${KEY}/attachments/`), "the video goes first");
  const [path, jpeg] = frames(w)[0];
  assert.equal(path, "/_p99/api/files/70/frame?seconds=3");
  assert.deepEqual(jpegSize(jpeg), { width: 128, height: 96 });
  assert.deepEqual(s.errors, []);
  await s.context.close();
});

test("a video the browser can't read is attached all the same, with no frame", async () => {
  const w = world([]);
  const s = await open(w);
  await s.page.locator(".p99-details-attach input[type=file]").setInputFiles([{ name: "broken.mp4", mimeType: "video/mp4", buffer: Buffer.from("not a film") }, { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("notes") }]);
  assert.ok(await until(() => w.puts.length === 2));
  await s.page.waitForTimeout(500);
  assert.equal(frames(w).length, 0);
  await s.context.close();
});

test("a space whose Worker knows no frames is sent none", async () => {
  const w = world([]);
  w.answer = (method, path, body) => (method === "PUT" ? (w.puts.push([path, body]), { id: 70, name: "after.webm", type: "video/webm" }) : null);
  const s = await open(w);
  await s.page.locator(".p99-details-attach input[type=file]").setInputFiles([{ name: "after.webm", mimeType: "video/webm", buffer: FILM }]);
  assert.ok(await until(() => w.puts.length === 1));
  await s.page.waitForTimeout(800);
  assert.equal(frames(w).length, 0);
  await s.context.close();
});

test("opening an older video gives it its frame once, and only from someone who may write to the card", async () => {
  const w = world([film(50, "older.webm", { frame: false, seconds: null })]);
  const s = await open(w);
  await tile(s, 50).click();
  assert.ok(await until(() => frames(w).length === 1));
  assert.equal(frames(w)[0][0], "/_p99/api/files/50/frame?seconds=3");
  w.attachments = [film(50, "older.webm", { frame: true, seconds: 3, frame_src: src(900) })];
  await tile(s, 50).locator("img").waitFor({ state: "attached", timeout: 5000 });
  await s.page.keyboard.press("Escape");
  assert.equal(await tile(s, 50).locator("img").isVisible(), true);
  await s.context.close();
  const reader = world([film(50, "older.webm", { frame: false, seconds: null })]);
  const r = await open(reader, { edit: false });
  await tile(r, 50).click();
  assert.equal(await r.page.locator(".p99-lens-film").isVisible(), true);
  await r.page.waitForTimeout(1200);
  assert.deepEqual(reader.puts, []);
  await r.context.close();
});

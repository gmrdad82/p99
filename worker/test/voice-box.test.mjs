import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { voiceLabel } from "../src/voice.js";
import { KEY, ORIGIN, launch, stage } from "./sheet-stage.mjs";

const LOOK = { url: new URL("../src/web/look.json", import.meta.url).href, format: "json", importAttributes: { type: "json" }, shortCircuit: true };
registerHooks({ resolve: (name, context, next) => (name.startsWith("/_p99/look.js") ? LOOK : next(name, context)) });
const { clock, kindOf, label, oggMs, oggOf, samplesOf } = await import("../src/web/voice.js");

const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 360, height: 800, touch: true };
const SOUND = readFileSync(new URL("./fixtures/voice.ogg", import.meta.url));
let browser;
before(async () => { browser = await launch(["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"]); });
after(async () => { await browser?.close(); });

const file = { id: 70, name: "voice-note.ogg", type: "audio/ogg", bytes: SOUND.length, role: "file", comment_id: 2, voice_ms: 3000, created_at: "2026-12-01T10:00:00Z", src: `/_p99/view/70/0/1893456000/${"0".repeat(32)}` };

async function open(size, { answers = {}, heard = false } = {}) {
  const s = await stage(browser, { ...size, body: "The total.", world: {
    issue: (base) => ({ ...base, attachments: heard ? [file] : [], comments: base.comments.map((c, n) => (heard && n === 1 ? { ...c, body: "Voice note, 0:03", voice: true, voice_seconds: 3, voice_file: 70, attachments: [70] } : c)) }),
    file: (path) => (path.startsWith("/_p99/view/70/") ? { status: 200, contentType: "audio/ogg", headers: { "accept-ranges": "bytes" }, body: SOUND } : null),
  } });
  await s.context.grantPermissions(["microphone"], { origin: ORIGIN });
  s.sent = [];
  await s.context.route(/\/_p99\/api\/issues\/.*\/(attachments|comments)/, async (route) => {
    const q = route.request();
    const url = new URL(q.url());
    s.sent.push({ method: q.method(), path: url.pathname, query: Object.fromEntries(url.searchParams), type: q.headers()["content-type"], body: q.postDataBuffer() });
    const kind = url.pathname.includes("/attachments/") ? "sound" : "words";
    const said = (answers[kind] || []).shift() || { status: 201 };
    await route.fulfill({ status: said.status, contentType: "application/json", body: JSON.stringify(said.status < 300 ? { id: 900 } : { message: "not now" }) });
  });
  s.form = s.page.locator(".p99-comment-form");
  s.mic = s.form.locator(".p99-mic");
  s.ship = s.form.locator(".p99-ship");
  return s;
}
const broke = (s) => s.errors.filter((e) => !e.startsWith("Failed to load resource"));

test("the length reads the same on the board and on the space", () => {
  assert.deepEqual([400, 42_400, 59_700, 300_000].map(label), [400, 42_400, 59_700, 300_000].map(voiceLabel));
  assert.equal(clock(61_000), "1:01");
});

test("AAC is recorded where the browser makes it, Opus where it doesn't", () => {
  const with_ = (...known) => kindOf((type) => known.some((k) => type.startsWith(k)));
  assert.equal(with_("audio/mp4", "audio/webm")[1], "audio/mp4");
  assert.equal(with_("audio/ogg", "audio/webm")[1], "audio/ogg");
  assert.equal(with_("audio/webm")[1], "audio/webm");
  assert.equal(with_(), null);
});

test("a packet says how long it is, and an Ogg sound says its length", () => {
  assert.deepEqual([[0x08, 0], [0x78, 0], [0xf8, 0], [0xf9, 0], [0xfb, 3]].map((p) => samplesOf(Uint8Array.from(p))), [960, 960, 960, 1920, 2880]);
  assert.ok(Math.abs(oggMs(new Uint8Array(SOUND)) - 3000) < 40);
  assert.throws(() => oggOf(new Uint8Array(SOUND)));
});

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) test(`one press records, one stops, it can be heard and discarded, ${name}`, async () => {
  const s = await open(size);
  const row = s.form.locator(".p99-voice-row");
  assert.equal(await row.isVisible(), false);
  await s.mic.click();
  await row.locator(".p99-voice-dot").waitFor();
  await s.page.waitForTimeout(1300);
  assert.equal(await row.locator(".p99-voice-on").innerText(), "0:01");
  assert.equal(await s.mic.getAttribute("aria-label"), "Stop recording");
  await s.mic.click();
  const play = row.locator(".p99-voice button");
  await play.waitFor();
  assert.match(await row.locator(".p99-voice-time").innerText(), /^0:0[12]$/);
  await play.click();
  await s.page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => /scaleX\(0\.[1-9]/.test(x.shadowRoot?.querySelector(".p99-voice-row .p99-voice-line > i")?.style.transform ?? "")));
  assert.equal(s.sent.length, 0, "nothing is sent by itself");
  await row.locator("[aria-label='Discard the voice note']").click();
  assert.equal(await row.isVisible(), false);
  assert.equal(await s.mic.getAttribute("aria-label"), "Record a voice note");
  assert.ok(await s.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("the arrow sends what is being recorded at once, the sound first and then the comment", async () => {
  const s = await open(PHONE);
  await s.mic.click();
  await s.form.locator(".p99-voice-dot").waitFor();
  await s.page.waitForTimeout(1200);
  await s.ship.click();
  await s.page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector(".p99-voice-row")?.hidden));
  const [sound, words] = s.sent;
  assert.equal(s.sent.length, 2);
  assert.deepEqual([sound.method, sound.query.for, sound.query.role, "comment" in sound.query], ["PUT", "voice", "file", false]);
  assert.ok(["audio/mp4", "audio/ogg"].includes(sound.type), sound.type);
  if (sound.type === "audio/ogg") {
    assert.equal(sound.body.subarray(0, 4).toString(), "OggS");
    assert.ok(oggMs(new Uint8Array(sound.body)) > 800);
  }
  assert.ok(sound.body.length < 12_000, `${sound.body.length} bytes for a second`);
  const said = JSON.parse(words.body.toString());
  assert.equal(words.path, `/_p99/api/issues/${KEY}/comments`);
  assert.deepEqual([said.body, said.voice.file, said.voice.ms > 800 && said.voice.ms < 4000], ["", sound.path.split("/").at(-1), true]);
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("a voice note that didn't arrive is kept and goes again as the same one, with its reply and its words", async () => {
  const s = await open(WIDE, { answers: { words: [{ status: 409 }] } });
  await s.page.locator("[data-entry=c2] .p99-reply").click();
  await s.form.locator("textarea").fill("The one in the cart.");
  await s.mic.click();
  await s.form.locator(".p99-voice-dot").waitFor();
  await s.page.waitForTimeout(600);
  await s.mic.click();
  await s.form.locator(".p99-voice").waitFor();
  await s.ship.click();
  await s.page.waitForTimeout(500);
  assert.equal(await s.form.locator(".p99-voice").isVisible(), true, "it is still there");
  await s.ship.click();
  await s.page.waitForTimeout(500);
  const posts = s.sent.filter((x) => x.method === "POST").map((x) => JSON.parse(x.body.toString()));
  assert.equal(posts.length, 2);
  assert.deepEqual(posts[0], posts[1]);
  assert.deepEqual([posts[1].parent, posts[1].body], [2, "The one in the cart."]);
  assert.equal(await s.form.locator(".p99-voice-row").isVisible(), false);
  await s.context.close();
});

for (const [name, size] of [["wide", WIDE], ["phone", PHONE]]) test(`a voice note in the thread is a player with its length, ${name}`, async () => {
  const s = await open(size, { heard: true });
  const note = s.page.locator("[data-entry=c2]");
  await note.scrollIntoViewIfNeeded();
  assert.equal(await note.locator(".p99-voice-time").innerText(), "0:03");
  assert.equal(await note.locator(".p99-body").count(), 0, "its label isn't said twice");
  assert.equal(await note.locator(".p99-held").count(), 0, "and its file isn't listed twice");
  const button = note.locator(".p99-voice button");
  await button.click();
  await s.page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector("[data-entry=c2] .p99-voice")?.dataset.state === "playing"));
  await s.page.waitForTimeout(500);
  assert.equal(await button.getAttribute("aria-label"), "Pause");
  await button.click();
  await note.locator(".p99-voice[data-state=still]").waitFor();
  assert.equal(await button.getAttribute("aria-label"), "Play");
  const frames = await s.page.evaluate(async () => {
    let n = 0;
    const real = requestAnimationFrame;
    window.requestAnimationFrame = (f) => { n++; return real(f); };
    await new Promise((done) => setTimeout(done, 300));
    window.requestAnimationFrame = real;
    return n;
  });
  assert.equal(frames, 0, "nothing is drawn while nothing plays");
  assert.deepEqual(broke(s), []);
  await s.context.close();
});

test("without a microphone the board says so and the box stays as it was", async () => {
  const s = await open(WIDE);
  await s.page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("no", "NotAllowedError")); });
  await s.mic.click();
  await s.page.waitForTimeout(200);
  assert.match(await s.form.locator(".p99-status-line").innerText(), /can't use the microphone/);
  assert.equal(await s.mic.isEnabled(), true);
  await s.context.close();
});

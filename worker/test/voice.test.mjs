import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { voiceLabel } from "../src/voice.js";
import { forgetSpent, realTime, world } from "./connector-world.mjs";

const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const real = globalThis.fetch;
beforeEach(() => {
  globalThis.fetch = async () => ({ ok: true, status: 200, json: async () => ({}), text: async () => "" });
});
afterEach(() => {
  globalThis.fetch = real;
  realTime();
  forgetSpent();
});

globalThis.FixedLengthStream ??= class extends TransformStream {
  constructor() {
    super({}, { highWaterMark: 64 }, { highWaterMark: 64 });
  }
};

const boxed = (fill = 3) => Buffer.concat([Buffer.from([0, 0, 0, 20]), Buffer.from("ftypM4A "), Buffer.alloc(400, fill)]);
const ogg = () => Buffer.concat([Buffer.from("OggS"), Buffer.alloc(400, 5)]);

async function space() {
  const w = await world({ more: { RESEND_API_KEY: "test", MAIL_FROM: "P99 <p99@example.com>" } });
  w.call = async (method, path, body, actor = GRACE, want = 200) => {
    const got = await w.signed(method, `/_p99/v1${path}`, { body, actor });
    assert.equal(got.status, want, JSON.stringify(got.json));
    return got.json;
  };
  w.hold = async (data = boxed(), type = "audio/mp4", actor = GRACE, want = 201, as = randomUUID()) => {
    const got = await w.bytes("PUT", `/_p99/v1/issues/BUG-1/attachments/${as}?name=voice.m4a&role=file&for=voice`, data, type, actor);
    assert.equal(got.status, want, JSON.stringify(got.json));
    return want < 300 ? as : got.json;
  };
  w.say = (voice, more = {}, actor = GRACE, want = 201) => w.call("POST", "/issues/BUG-1/comments", { client_uid: randomUUID(), body: "", voice, ...more }, actor, want);
  for (const who of [ADA, GRACE]) w.db.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?, 'x')").run(who.email);
  await w.call("POST", "/cards", { client_uid: randomUUID(), project: "Checkout", title: "The total keeps the old price", body: "", kind: "bug" }, ADA, 201);
  return w;
}

test("the length reads as minutes and seconds", () => {
  assert.deepEqual([400, 1000, 42_400, 59_700, 300_000].map(voiceLabel), ["Voice note, 0:01", "Voice note, 0:01", "Voice note, 0:42", "Voice note, 1:00", "Voice note, 5:00"]);
});

test("a voice note needs no text, arrives with its sound in one step and says what it is everywhere", async () => {
  const w = await space();
  const sound = await w.hold();
  let thread = await w.call("GET", "/issues/BUG-1");
  assert.deepEqual([thread.attachments, thread.comments, thread.issue.attachments], [[], [], 0], "nobody sees a sound that no comment holds yet");
  const events = w.one("SELECT count(*) AS n FROM events").n;
  const said = await w.say({ file: sound, ms: 42_300 });
  assert.deepEqual([said.body, said.voice, said.voice_seconds, said.attachments], ["Voice note, 0:42", true, 42, [said.voice_file]]);
  thread = await w.call("GET", "/issues/BUG-1");
  assert.equal(thread.issue.attachments, 1);
  assert.deepEqual([thread.comments[0].voice, thread.comments[0].voice_seconds, thread.comments[0].voice_file], [true, 42, thread.attachments[0].id]);
  assert.deepEqual([thread.attachments[0].voice_ms, thread.attachments[0].comment_id, thread.attachments[0].type], [42_300, said.id, "audio/mp4"]);
  const card = await w.call("GET", "/cards/BUG-1");
  assert.deepEqual([card.comments[0].voice, card.comments[0].voice_seconds, card.comments[0].voice_file, card.comments[0].body], [true, 42, said.voice_file, "Voice note, 0:42"]);
  assert.equal(w.one("SELECT count(*) AS n FROM events").n, events + 1, "one line in the history, the comment");
  assert.equal(w.one("SELECT comment_count AS n FROM items").n, 1);
  assert.match(w.one("SELECT detail_json AS d FROM digest_events WHERE email = 'ada@example.com' ORDER BY id DESC LIMIT 1").d, /Voice note, 0:42/, "the mail to come quotes it so");
});

test("typed text goes with a voice note, in a reply too, and an ordinary comment says nothing of voice", async () => {
  const w = await space();
  const first = await w.call("POST", "/issues/BUG-1/comments", { client_uid: randomUUID(), body: "Which total?" }, ADA, 201);
  assert.ok(!("voice" in first));
  const said = await w.say({ file: await w.hold(ogg(), "audio/ogg"), ms: 9000 }, { body: "The one in the cart.", parent: first.id });
  assert.deepEqual([said.body, said.parent_id, said.voice_seconds], ["The one in the cart.", first.id, 9]);
  const card = await w.call("GET", "/cards/BUG-1", undefined, ADA);
  assert.deepEqual(card.comments.map((cm) => ["voice" in cm, cm.voice_seconds ?? null]), [[false, null], [true, 9]]);
  const byKey = await w.call("POST", "/cards/BUG-1/comments", { client_uid: randomUUID(), body: "", voice: { file: await w.hold(), ms: 3000 } }, GRACE, 201);
  assert.deepEqual([byKey.comment.voice, byKey.comment.voice_seconds, byKey.comment.body], [true, 3, "Voice note, 0:03"]);
});

test("sent twice it is there once, and the sound is not stored again", async () => {
  const w = await space();
  const sound = await w.hold();
  await w.hold(boxed(), "audio/mp4", GRACE, 200, sound);
  const as = randomUUID();
  const one = await w.say({ file: sound, ms: 5000 }, { client_uid: as });
  const two = await w.say({ file: sound, ms: 5000 }, { client_uid: as }, GRACE, 200);
  assert.deepEqual([two.id, two.voice, two.voice_file], [one.id, true, one.voice_file]);
  await w.hold(boxed(), "audio/mp4", GRACE, 200, sound);
  assert.deepEqual([w.one("SELECT count(*) AS n FROM comments").n, w.one("SELECT attachment_count AS n FROM items").n], [1, 1]);
});

test("a comment is refused, and nothing is written, when its sound is missing, taken or someone else's", async () => {
  const w = await space();
  await w.say({ file: randomUUID(), ms: 5000 }, {}, GRACE, 409);
  const sound = await w.hold();
  await w.say({ file: sound, ms: 5000 }, {}, ADA, 409);
  assert.equal(w.one("SELECT count(*) AS n FROM comments").n, 0);
  await w.say({ file: sound, ms: 5000 });
  await w.say({ file: sound, ms: 5000 }, {}, GRACE, 409);
  assert.equal(w.one("SELECT count(*) AS n FROM comments").n, 1);
  assert.match((await w.say(undefined, {}, GRACE, 400)).message, /body must be 1 to/, "without a voice note a comment still needs words");
});

test("five minutes is the most, and only a small .m4a or .ogg is a voice note", async () => {
  const w = await space();
  const sound = await w.hold();
  assert.match((await w.say({ file: sound, ms: 302_000 }, {}, GRACE, 400)).message, /five minutes/);
  for (const bad of [{ file: sound }, { file: sound, ms: 0 }, { file: sound, ms: 1.5 }, { ms: 4000 }, "loud"]) await w.say(bad, {}, GRACE, 400);
  const full = await w.say({ file: sound, ms: 300_400 });
  assert.deepEqual([full.voice_seconds, full.body], [300, "Voice note, 5:00"]);
  await w.hold(Buffer.concat([Buffer.from("RIFF\0\0\0\0WAVE"), Buffer.alloc(100)]), "audio/wav", GRACE, 400);
  await w.hold(Buffer.from("not a sound at all, only words"), "audio/mp4", GRACE, 400);
  await w.hold(Buffer.concat([boxed(), Buffer.alloc(5 * 1024 * 1024)]), "audio/mp4", GRACE, 413);
});

test("the voice files of a card are found by the card's own files", async () => {
  const w = await space();
  const plan = w.all("EXPLAIN QUERY PLAN SELECT id, comment_id, voice_ms FROM attachments WHERE item_id = 1 AND voice_ms IS NOT NULL AND stored_at IS NOT NULL").map((r) => r.detail).join("; ");
  assert.match(plan, /SEARCH attachments USING INDEX attachments_item/);
});

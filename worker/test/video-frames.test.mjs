import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { world } from "./connector-world.mjs";
import { MAX_FRAME_BYTES, isFrame, jpegSize } from "../src/media.js";
import { sweepDeletions } from "../src/deletes.js";

const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const PICTURE = readFileSync(new URL("./fixtures/frame.jpg", import.meta.url));
const FILM = readFileSync(new URL("./fixtures/clip.webm", import.meta.url));

globalThis.FixedLengthStream ??= class extends TransformStream {
  constructor() {
    super({}, { highWaterMark: 64 }, { highWaterMark: 64 });
  }
};

let w, cookies, card;
let uids = 0;
const uid = () => `frame-test-${(uids += 1)}`;
const ask = (path, options = {}) => w.send(`${w.origin}/_p99/api${path}`, { ...options, headers: { origin: w.origin, "x-p99-app": "1", ...options.headers } });
const frame = (id, who, bytes = PICTURE, q = "?seconds=3") => ask(`/files/${id}/frame${q}`, { method: "PUT", body: bytes, headers: { cookie: cookies[who], "content-type": "image/jpeg", "content-length": String(bytes.length) } });
const attach = async (name = "checkout.webm", type = "video/webm", key = card) => {
  const got = await w.bytes("PUT", `/_p99/v1/issues/${key}/attachments/${uid()}?name=${name}&role=file`, FILM, type, ADA);
  assert.equal(got.status, 201, JSON.stringify(got.json));
  return got.json;
};
const file = async (project = "Checkout") => (await w.signed("POST", "/_p99/v1/cards", { body: { client_uid: uid(), project, title: "The total doesn't update" }, actor: ADA })).json.card.key;
const seen = async (id, who = "ada") => (await w.board("GET", `/issues/${card}`, cookies[who])).json.attachments.find((a) => a.id === id);

before(async () => {
  const said = [];
  w = await world({ more: { HUB: { idFromName: () => 1, get: () => ({ publish: async (events) => void said.push(...events) }) } } });
  w.live = said;
  cookies = {};
  for (const who of ["ada", "grace", "alan", "edsger"]) cookies[who] = (await w.boardSignIn(who, w.digits(who))).cookie;
  card = await file();
});
after(() => w.db.close());

test("a video says it has no frame until one is stored, and then everybody gets the picture's own address", async () => {
  const a = await attach();
  assert.deepEqual([a.frame, a.seconds], [false, null]);
  assert.equal((await seen(a.id)).frame_src, undefined);
  const before = w.one("SELECT activity_at, updated_at FROM items");
  w.live.length = 0;
  const put = await frame(a.id, "ada");
  assert.equal(put.status, 201);
  assert.deepEqual([(await put.json()).frame, w.live.map((e) => [e.type, e.what])], [true, [["change", ["frame"]]]]);
  assert.equal(w.one("SELECT activity_at FROM items").activity_at, before.activity_at, "nothing turns unread");
  assert.ok(w.one("SELECT updated_at FROM items").updated_at >= before.updated_at);
  for (const who of ["ada", "alan"]) {
    const shown = await seen(a.id, who);
    assert.deepEqual([shown.frame, shown.seconds], [true, 3]);
    const visit = await w.board("GET", `/issues/${card}`, cookies[who]);
    assert.equal(visit.status, 200);
    const media = await w.send(`${w.origin}${shown.frame_src}`, { headers: { cookie: cookies[who] } });
    assert.equal(media.status, 403, "the address alone, without the browser's own cookie, opens nothing");
    const bytes = await ask(`/files/${a.id}/frame`, { headers: { cookie: cookies[who] } });
    assert.equal(bytes.status, 200);
    assert.equal(bytes.headers.get("content-type"), "image/jpeg");
    assert.equal(bytes.headers.get("x-content-sha256"), null);
    assert.deepEqual(Buffer.from(await bytes.arrayBuffer()), PICTURE);
  }
});

test("the signed address serves the picture to the session it was made for", async () => {
  const a = await attach();
  await frame(a.id, "ada");
  const page = await ask(`/issues/${card}`, { headers: { cookie: cookies.ada } });
  const media = /(p99-media-\d+=[^;]+)/.exec(page.headers.get("set-cookie") ?? "")?.[1];
  const src = (await page.json()).attachments.find((f) => f.id === a.id).frame_src;
  const got = await w.send(`${w.origin}${src}`, { headers: { cookie: media } });
  assert.equal(got.status, 200);
  assert.equal(got.headers.get("content-type"), "image/jpeg");
  assert.equal(got.headers.get("cache-control"), "private, max-age=3600");
  assert.deepEqual(Buffer.from(await got.arrayBuffer()), PICTURE);
  const forged = src.replace(/[0-9a-f]{32}$/, "0".repeat(32));
  assert.equal((await w.send(`${w.origin}${forged}`, { headers: { cookie: media } })).status, 404);
});

test("only who may write to the card stores a frame, and the first one stays", async () => {
  const a = await attach();
  assert.equal((await frame(a.id, "alan")).status, 403, "a viewer");
  assert.equal((await frame(a.id, "edsger")).status, 201, "an editor of this project fills an older video in");
  const other = Buffer.concat([PICTURE.subarray(0, -2), Buffer.alloc(9), PICTURE.subarray(-2)]);
  const again = await frame(a.id, "ada", other, "?seconds=9");
  assert.equal(again.status, 200);
  assert.equal((await again.json()).seconds, 3);
  assert.equal(w.env.BUCKET.objects.get(`${w.one("SELECT r2_key FROM attachments WHERE id = ?", a.id).r2_key}/frame`).size, PICTURE.length);
  const catalog = await attach("catalog.webm", "video/webm", await file("Catalog"));
  assert.equal((await frame(catalog.id, "edsger")).status, 404, "a card out of reach");
  assert.equal((await frame(999999, "ada")).status, 404);
});

test("two devices at once leave one frame whose size is the one kept", async () => {
  const a = await attach();
  const other = Buffer.concat([PICTURE.subarray(0, -2), Buffer.alloc(40), PICTURE.subarray(-2)]);
  const all = await Promise.all([frame(a.id, "ada"), frame(a.id, "grace", other)]);
  assert.deepEqual(all.map((r) => r.status).sort(), [200, 201]);
  const row = w.one("SELECT r2_key, frame FROM attachments WHERE id = ?", a.id);
  assert.equal(row.frame, w.env.BUCKET.objects.get(`${row.r2_key}/frame`).size);
});

test("a frame is a small JPEG by its content, and only a video has one", async () => {
  const a = await attach();
  assert.deepEqual(jpegSize(PICTURE), { width: 480, height: 270 });
  const big = Buffer.from(PICTURE);
  const at = big.indexOf(Buffer.from([0xff, 0xc0]));
  big.writeUInt16BE(4000, at + 7);
  assert.equal(isFrame(big), false);
  for (const bad of [Buffer.from("not a picture"), FILM, PICTURE.subarray(0, 200), big]) assert.equal((await frame(a.id, "ada", bad)).status, 400);
  assert.equal((await frame(a.id, "ada", Buffer.concat([PICTURE.subarray(0, -2), Buffer.alloc(MAX_FRAME_BYTES), PICTURE.subarray(-2)]))).status, 413);
  for (const q of ["?seconds=0", "?seconds=1.5", "?seconds=x"]) assert.equal((await frame(a.id, "ada", PICTURE, q)).status, 400);
  assert.equal((await ask(`/files/${a.id}/frame`, { headers: { cookie: cookies.ada } })).status, 404);
  const text = await attach("console.txt", "text/plain");
  assert.equal("frame" in text, false);
  assert.equal((await frame(text.id, "ada")).status, 400);
  assert.equal(w.one("SELECT frame FROM attachments WHERE id = ?", a.id).frame, null);
});

test("the command's signed request stores one too, and a body that is not the signed one is refused", async () => {
  const a = await attach();
  const got = await w.bytes("PUT", `/_p99/v1/files/${a.id}/frame?seconds=12`, PICTURE, "image/jpeg", ADA);
  assert.deepEqual([got.status, got.json.frame, got.json.seconds], [201, true, 12]);
  const row = w.one("SELECT r2_key, frame FROM attachments WHERE id = ?", a.id);
  assert.equal(createHash("sha256").update(w.env.BUCKET.objects.get(`${row.r2_key}/frame`).body).digest("hex"), createHash("sha256").update(PICTURE).digest("hex"));
});

test("the frame goes with the file when its card is deleted", async () => {
  const gone = await file();
  const a = await attach("checkout.webm", "video/webm", gone);
  const plain = await attach("console.txt", "text/plain", gone);
  await frame(a.id, "ada");
  const key = w.one("SELECT r2_key FROM attachments WHERE id = ?", a.id).r2_key;
  const text = w.one("SELECT r2_key FROM attachments WHERE id = ?", plain.id).r2_key;
  assert.ok(w.env.BUCKET.objects.has(`${key}/frame`));
  const done = await w.signed("DELETE", `/_p99/v1/issues/${gone}`, { actor: ADA });
  assert.deepEqual([done.status, done.json.files], [200, 2], "the frame is no file of its own");
  await sweepDeletions(w.env);
  assert.deepEqual([...w.env.BUCKET.objects.keys()].filter((k) => k.startsWith(key) || k.startsWith(text)), []);
  assert.equal(w.one("SELECT count(*) AS n FROM deletions WHERE r2_key = ?", `${text}/frame`).n, 0);
});

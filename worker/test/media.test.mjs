import { test } from "node:test";
import assert from "node:assert/strict";
import { MEDIA_PATH, contentDisposition, downloadHeaders, expiry, fileKind, pageCounter, playable, previews, rangeOf, served } from "../src/media.js";

const BYTES = new Uint8Array(Array.from({ length: 1000 }, (_, i) => i % 251));
const ROW = { r2_key: "k", bytes: BYTES.length };
const bucket = {
  asked: [],
  async get(key, options) {
    this.asked.push(options);
    if (key !== "k") return null;
    const r = options?.range;
    return { body: r ? BYTES.slice(r.offset, r.offset + r.length) : BYTES };
  },
};
const ask = (range) => new Request("https://example.com/_p99/media/1/2/3", { headers: range ? { range } : {} });

test("ranges read as the bytes they name, open ends and tails included", () => {
  assert.deepEqual(rangeOf("bytes=0-99", 1000), { start: 0, end: 99 });
  assert.deepEqual(rangeOf("bytes=900-", 1000), { start: 900, end: 999 });
  assert.deepEqual(rangeOf("bytes=990-5000", 1000), { start: 990, end: 999 });
  assert.deepEqual(rangeOf("bytes=-10", 1000), { start: 990, end: 999 });
  assert.deepEqual(rangeOf("bytes=-5000", 1000), { start: 0, end: 999 });
});

test("an unsatisfiable range is refused and an unreadable one serves the whole file", () => {
  assert.deepEqual(rangeOf("bytes=1000-", 1000), { bad: true });
  assert.deepEqual(rangeOf("bytes=50-10", 1000), { bad: true });
  assert.deepEqual(rangeOf("bytes=-0", 1000), { bad: true });
  for (const h of [null, "", "bytes=-", "bytes=0-1,5-6", "items=0-1", "bytes=a-b"]) assert.equal(rangeOf(h, 1000), null, String(h));
});

test("a range answers 206 with its slice, no range 200 with the whole file, past the end 416", async () => {
  const part = await served(bucket, ROW, ask("bytes=100-199"), { "content-type": "video/mp4" });
  assert.equal(part.status, 206);
  assert.equal(part.headers.get("content-range"), "bytes 100-199/1000");
  assert.equal(part.headers.get("content-length"), "100");
  assert.equal(part.headers.get("accept-ranges"), "bytes");
  assert.equal(part.headers.get("content-type"), "video/mp4");
  assert.deepEqual(new Uint8Array(await part.arrayBuffer()), BYTES.slice(100, 200));
  assert.deepEqual(bucket.asked.at(-1), { range: { offset: 100, length: 100 } });
  const whole = await served(bucket, ROW, ask(), {});
  assert.equal(whole.status, 200);
  assert.equal(whole.headers.get("content-length"), "1000");
  assert.deepEqual(new Uint8Array(await whole.arrayBuffer()), BYTES);
  const past = await served(bucket, ROW, ask("bytes=1000-"), {});
  assert.equal(past.status, 416);
  assert.equal(past.headers.get("content-range"), "bytes */1000");
  assert.equal(await served(bucket, { ...ROW, r2_key: "gone" }, ask(), {}), null);
});

test("only images, clips and audio play; pages, scripts and pictures that run code never do", () => {
  for (const t of ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/wav", "audio/ogg", "audio/opus", "audio/flac", "audio/mp4"]) assert.ok(playable(t), t);
  for (const t of ["image/svg+xml", "text/html", "application/pdf", "text/plain", "video/mp4; x", "", null]) assert.equal(playable(t), false, String(t));
});

test("an address lasts an hour or two, to the hour, so a reread keeps the same one", () => {
  assert.equal(expiry("2026-11-28T10:00:00.000Z"), Date.parse("2026-11-28T11:00:00.000Z") / 1000);
  assert.equal(expiry("2026-11-28T10:59:59.000Z"), Date.parse("2026-11-28T12:00:00.000Z") / 1000);
  assert.ok(MEDIA_PATH.test("/_p99/media/12/7/1795822800/" + "a".repeat(32)));
  for (const p of ["/_p99/media/12/1795822800/" + "a".repeat(32), "/_p99/media/12/7/1795822800/" + "A".repeat(32), "/_p99/media/x/7/1795822800/" + "a".repeat(32), "/_p99/media/12/7/1795822800/" + "a".repeat(31)]) assert.equal(MEDIA_PATH.test(p), false, p);
});

test("a PDF's pages are counted across chunk edges, and a PDF that hides them says unknown", () => {
  const pdf = "%PDF-1.4\n1 0 obj <</Type /Pages /Kids [2 0 R 3 0 R 4 0 R] /Count 3>> endobj\n2 0 obj <</Type /Page>> endobj\n3 0 obj <</Type/Page /Parent 1 0 R>> endobj\n4 0 obj <</Type /Page\n>> endobj\n%%EOF";
  const bytes = new TextEncoder().encode(pdf);
  for (const size of [1, 7, 13, bytes.length]) {
    const c = pageCounter();
    for (let i = 0; i < bytes.length; i += size) c.feed(bytes.subarray(i, i + size));
    assert.equal(c.count(), 3, `chunks of ${size}`);
  }
  const packed = pageCounter();
  packed.feed(new TextEncoder().encode("%PDF-1.7\n1 0 obj <</Type /ObjStm /Length 9>> stream\nxxxxxxxxx\nendstream endobj\n%%EOF"));
  assert.equal(packed.count(), null);
});

test("a file keeps the type it declares, and a missing or malformed one reads as application/octet-stream", () => {
  assert.equal(fileKind("image/svg+xml"), "image/svg+xml");
  assert.equal(fileKind("Font/WOFF2; charset=binary"), "font/woff2");
  assert.equal(fileKind("application/vnd.oasis.opendocument.text"), "application/vnd.oasis.opendocument.text");
  for (const bad of ["", null, undefined, "not a type", "text/", "/x", "text/html<script>", "a/b/c"]) {
    assert.equal(fileKind(bad), "application/octet-stream", String(bad));
  }
});

test("only pictures, clips, audio, PDFs and HTML pages preview, so only they must prove their type", () => {
  for (const t of ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif", "video/mp4", "video/webm", "audio/mpeg", "application/pdf", "text/html"]) {
    assert.ok(previews(t), t);
  }
  for (const t of ["image/svg+xml", "image/bmp", "font/woff2", "font/ttf", "application/zip", "application/gzip", "application/sql", "text/javascript", "text/plain", "application/octet-stream"]) {
    assert.ok(!previews(t), t);
  }
});

test("a download is served as an attachment that never sniffs, runs or renders", () => {
  const headers = downloadHeaders({ type: "image/svg+xml", name: "logo \"ä\".svg", sha256: "ab" });
  assert.deepEqual(headers, {
    "content-type": "image/svg+xml",
    "content-disposition": `attachment; filename="logo ___.svg"; filename*=UTF-8''logo%20%22%C3%A4%22.svg`,
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "private, no-store",
    "x-content-sha256": "ab",
  });
  assert.equal(contentDisposition("it's (1).sql.gz"), `attachment; filename="it's (1).sql.gz"; filename*=UTF-8''it%27s%20%281%29.sql.gz`);
});

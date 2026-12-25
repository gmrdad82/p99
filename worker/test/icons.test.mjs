import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { forgetSpent, realTime, world } from "./connector-world.mjs";

const real = { fetch: globalThis.fetch, log: console.log };
beforeEach(() => {
  globalThis.fetch = async () => {
    throw new Error("the network was asked");
  };
  console.log = () => {};
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  console.log = real.log;
  realTime();
  forgetSpent();
});

const png = (n) => Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, n]);

async function stage() {
  const w = await world();
  const files = new Map();
  w.files = files;
  w.env.BUCKET.put = async (key, bytes, options) => files.set(key, { body: bytes, httpMetadata: options.httpMetadata });
  w.env.BUCKET.get = async (key) => files.get(key) ?? null;
  w.env.BUCKET.delete = async (key) => files.delete(key);
  const cookies = {};
  w.as = async (who, method, path, bytes, type = "image/png", more = {}) => {
    cookies[who] ??= (await w.boardSignIn(who, w.digits(who))).cookie;
    const response = await w.send(`${w.origin}/_p99/api${path}`, { method, headers: { origin: w.origin, "x-p99-app": "1", cookie: cookies[who], ...(bytes ? { "content-type": type } : {}), ...more }, body: bytes });
    const body = new Uint8Array(await response.arrayBuffer());
    const json = /json/.test(response.headers.get("content-type") ?? "") ? JSON.parse(new TextDecoder().decode(body)) : null;
    return { status: response.status, body, json, headers: response.headers };
  };
  w.board = async (who) => (await w.as(who, "GET", "/board")).json;
  return w;
}

const pathOf = (icon) => icon.replace("/_p99/api", "");

test("an Owner sets, changes and removes a project's icon, and the board and the space name it", async () => {
  const w = await stage();
  const none = await w.board("ada");
  assert.deepEqual([none.icon, none.icons], [null, [null, null]]);
  const set = await w.as("ada", "PUT", "/projects/checkout/icon", png(1));
  assert.equal(set.status, 200);
  assert.match(set.json.icon, /^\/_p99\/api\/icons\/1\?v=[0-9a-f]{16}$/);
  const board = await w.board("ada");
  assert.equal(board.icons[board.projects.indexOf("Checkout")], set.json.icon);
  assert.equal(board.icons[board.projects.indexOf("Catalog")], null);
  const space = (await w.as("ada", "GET", "/space")).json;
  assert.equal(space.projects.find((p) => p.name === "Checkout").icon, set.json.icon);
  const shown = await w.as("ada", "GET", pathOf(set.json.icon));
  assert.deepEqual([shown.status, [...shown.body], shown.headers.get("content-type")], [200, [...png(1)], "image/png"]);
  assert.match(shown.headers.get("cache-control"), /max-age=86400/);
  const next = await w.as("ada", "PUT", "/projects/Checkout/icon", png(2));
  assert.notEqual(next.json.icon, set.json.icon);
  assert.equal(w.files.size, 1, "the older picture is deleted");
  assert.deepEqual((await w.as("ada", "DELETE", "/projects/Checkout/icon")).json, { icon: null, removed: true });
  assert.deepEqual((await w.as("ada", "DELETE", "/projects/Checkout/icon")).json, { icon: null, removed: false });
  assert.equal(w.files.size, 0);
  assert.equal((await w.as("ada", "GET", pathOf(next.json.icon))).status, 404);
});

test("an Owner of the whole space sets its icon, and everyone in it can see it", async () => {
  const w = await stage();
  const set = await w.as("ada", "PUT", "/space/icon", png(3));
  assert.match(set.json.icon, /^\/_p99\/api\/icons\/space\?v=[0-9a-f]{16}$/);
  assert.equal((await w.board("edsger")).icon, set.json.icon);
  assert.equal((await w.as("ada", "GET", "/space")).json.space.icon, set.json.icon);
  assert.equal((await w.as("edsger", "GET", pathOf(set.json.icon))).status, 200);
  assert.deepEqual((await w.as("ada", "DELETE", "/space/icon")).json, { icon: null, removed: true });
  assert.equal((await w.board("edsger")).icon, null);
});

test("a kept board is read again once an icon changes", async () => {
  const w = await stage();
  const first = await w.as("ada", "GET", "/board");
  const etag = first.headers.get("etag");
  assert.equal((await w.as("ada", "GET", "/board", undefined, undefined, { "if-none-match": etag })).status, 304);
  await w.as("ada", "PUT", "/space/icon", png(4));
  assert.equal((await w.as("ada", "GET", "/board", undefined, undefined, { "if-none-match": etag })).status, 200);
});

test("only an Owner changes an icon, and a project out of reach stays unknown", async () => {
  const w = await stage();
  w.db.prepare("UPDATE projects SET icon = 'icons/2/abc' WHERE id = 2").run();
  w.files.set("icons/2/abc", { body: png(5), httpMetadata: { contentType: "image/png" } });
  for (const who of ["alan", "edsger"]) {
    assert.equal((await w.as(who, "PUT", "/projects/Checkout/icon", png(1))).status, 403, who);
    assert.equal((await w.as(who, "PUT", "/space/icon", png(1))).status, 403, who);
    assert.equal((await w.as(who, "DELETE", "/space/icon")).status, 403, who);
  }
  assert.equal((await w.as("edsger", "GET", "/icons/2?v=abc")).status, 404);
  assert.equal((await w.as("ada", "GET", "/icons/2?v=abc")).status, 200);
  assert.equal((await w.as("ada", "PUT", "/projects/Nowhere/icon", png(1))).status, 404);
  assert.equal(w.files.size, 1);
});

test("anything but a small PNG, JPEG or WebP is refused", async () => {
  const w = await stage();
  assert.equal((await w.as("ada", "PUT", "/space/icon", png(1), "image/svg+xml")).status, 400);
  assert.equal((await w.as("ada", "PUT", "/space/icon", new TextEncoder().encode("<svg/>"))).status, 400);
  const big = new Uint8Array(256 * 1024 + 1);
  big.set(png(1));
  assert.equal((await w.as("ada", "PUT", "/space/icon", big)).status, 413);
  assert.equal(w.files.size, 0);
});

test("removing an empty project removes its icon", async () => {
  const w = await stage();
  await w.as("ada", "PUT", "/projects/Catalog/icon", png(6));
  assert.equal(w.files.size, 1);
  assert.equal((await w.as("ada", "DELETE", "/projects/Catalog")).status, 200);
  assert.equal(w.files.size, 0);
});

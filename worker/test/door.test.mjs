import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { doorModule } from "./web-text.mjs";
import { d1 } from "./backup-kit.mjs";
import { STORE_PEPPER } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { serve } = await doorModule();
const NOW = "2026-12-04T09:00:00.000Z";
const DOOR = "p99.example.com";

function envOf(extra = {}) {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  return { DB: d1(db), VERSION: "4.0.0", DOOR_HOST: DOOR, CODE_PEPPER: STORE_PEPPER, ...extra };
}

const get = (url, env, init) => serve(new Request(url, init), env, NOW);

test("the store's own host still answers as the profile store", async () => {
  const env = envOf();
  const health = await get("https://p99-profiles.example.com/health", env);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { ok: true, version: "4.0.0" });
  const bare = await get(`https://${DOOR}/`, envOf({ DOOR_HOST: undefined }));
  assert.equal(bare.status, 404, "without DOOR_HOST no host is the shared board");
  assert.equal((await get("https://p99-profiles.example.com/", env)).status, 404);
});

test("the shared board's page answers at /, /<handle> and /<handle>/<KEY> under a strict policy", async () => {
  const env = envOf();
  for (const path of ["/", "/acme", "/initech", "/abbey/BUG-12", "/acme/task-3/"]) {
    const page = await get(`https://${DOOR}${path}`, env);
    assert.equal(page.status, 200, path);
    assert.match(page.headers.get("content-type"), /^text\/html/);
    const csp = page.headers.get("content-security-policy");
    assert.match(csp, /script-src 'self';/);
    assert.match(csp, /connect-src 'self' https: wss:;/);
    assert.match(csp, /img-src 'self' https: blob: data:;/);
    assert.match(csp, /media-src 'self' https: blob: data:;/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe-inline|http: /);
    assert.match(page.headers.get("strict-transport-security"), /max-age=31536000/);
    assert.equal(page.headers.get("x-frame-options"), "DENY");
    const html = await page.text();
    assert.match(html, /<script type="module" src="\/id\/web\/front\.js\?v=4\.0\.0"><\/script>/);
    assert.doesNotMatch(html, /<script>|style=/, "no inline script or style");
  }
});

test("the shared board's host names the P99 apps that may open its links, for Android and for Apple", async () => {
  const env = envOf();
  const android = await get(`https://${DOOR}/.well-known/assetlinks.json`, env);
  assert.equal(android.status, 200);
  assert.match(android.headers.get("content-type"), /^application\/json/);
  const [link] = await android.json();
  assert.deepEqual(link.relation, ["delegate_permission/common.handle_all_urls"]);
  assert.equal(link.target.package_name, "com.pitomd.p99");
  assert.ok(link.target.sha256_cert_fingerprints.length >= 1);
  for (const print of link.target.sha256_cert_fingerprints) assert.match(print, /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/);
  const apple = await get(`https://${DOOR}/.well-known/apple-app-site-association`, env);
  assert.equal(apple.status, 200);
  assert.match(apple.headers.get("content-type"), /^application\/json/);
  const [detail] = (await apple.json()).applinks.details;
  assert.match(detail.appIDs[0], /^[A-Z0-9]{10}\.com\.pitomd\.p99$/);
  assert.deepEqual(detail.components.at(-1), { "/": "/?*" });
  assert.equal((await get(`https://${DOOR}/.well-known/other`, env)).status, 404);
  assert.equal((await get("https://p99-profiles.example.com/.well-known/assetlinks.json", env)).status, 404, "only the shared board's host answers");
});

test("a bare card address goes to the Acme Co space", async () => {
  const env = envOf();
  for (const [path, to] of [["/BUG-12", "/acme/BUG-12"], ["/bug-7", "/acme/BUG-7"]]) {
    const hop = await get(`https://${DOOR}${path}`, env, { redirect: "manual" });
    assert.equal(hop.status, 301, path);
    assert.equal(hop.headers.get("location"), to);
  }
});

test("the web files come from /id/web and /_p99 with the version filled in", async () => {
  const env = envOf();
  for (const [path, type] of [["/id/web/front.js", /javascript/], ["/id/web/many.js", /javascript/], ["/id/web/front.css", /css/], ["/id/web/first.css", /css/], ["/_p99/board.js", /javascript/], ["/_p99/panel.js", /javascript/], ["/_p99/sheet.js", /javascript/], ["/_p99/look.js", /javascript/], ["/_p99/p99.css", /css/], ["/_p99/app.css", /css/]]) {
    const file = await get(`https://${DOOR}${path}?v=4.0.0`, env);
    assert.equal(file.status, 200, path);
    assert.match(file.headers.get("content-type"), type, path);
    assert.match(file.headers.get("cache-control"), /immutable/);
    assert.doesNotMatch(await file.text(), /__P99_VERSION__/, path);
  }
  const first = await (await get(`https://${DOOR}/id/web/first.css`, env)).text();
  assert.match(first, /:root\[data-look=dark\][^{]*\{[^}]*--w-white:#0e0f13;/);
  assert.match(first, /prefers-color-scheme:dark/);
  const art = await get(`https://${DOOR}/_p99/art/p99-dark.svg`, env);
  assert.equal(art.status, 200);
  for (const path of ["/id/web/nope.js", "/id/web/sounds/land.wav", "/id/web/sounds/open.wav", "/_p99/worker.js", "/acme/BUG-1/more", "/Acme", "/id/api"]) assert.equal((await get(`https://${DOOR}${path}`, env)).status, 404, path);
  assert.equal((await get(`https://${DOOR}/`, env, { method: "POST" })).status, 404);
  assert.equal((await get(`https://${DOOR}/read`, env, { method: "POST" })).status, 404);
  assert.equal((await get(`https://${DOOR}/id/store/read`, env, { method: "POST" })).status, 401);
  assert.equal((await get(`https://${DOOR}/id/store/backups`, env)).status, 401);
});

test("the sign-in API answers on the shared board's host", async () => {
  const env = envOf();
  const asked = await get(`https://${DOOR}/id/api/code`, env, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: "grace@example.com" }) });
  assert.equal(asked.status, 202);
  assert.deepEqual(await asked.json(), { sent: true });
  assert.match(asked.headers.get("content-security-policy"), /default-src 'none'/);
  const out = await get(`https://${DOOR}/id/api/spaces`, env);
  assert.equal(out.status, 401);
});

test("over plain http the page lets the browser reach plain spaces, and HTTPS_ONLY sends it to https", async () => {
  const plain = await get(`http://${DOOR}/`, envOf());
  assert.match(plain.headers.get("content-security-policy"), /connect-src 'self' https: wss: http: ws:;/);
  const env = envOf({ HTTPS_ONLY: "1" });
  const hop = await get(`http://${DOOR}/acme/BUG-1`, env, { redirect: "manual" });
  assert.equal(hop.status, 301);
  assert.equal(hop.headers.get("location"), `https://${DOOR}/acme/BUG-1`);
  const write = await get(`http://${DOOR}/id/api/code`, env, { method: "POST", body: "{}" });
  assert.equal(write.status, 403);
  const safe = await get(`https://${DOOR}/`, env);
  assert.equal(safe.status, 200);
});

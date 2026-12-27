import { CONNECTOR_PATHS } from "./connector-world.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";
import { d1, migrated } from "./backup-kit.mjs";
import { closeRescoped, codeScope, fanOut } from "../src/boards.js";
import { grantOf, parked, reachOf, reachesItem } from "../src/grants.js";
import { deliverDigests, mayHear, queueDigest, reachesOf } from "../src/digest.js";
import { imageToken, mailPage, offToken } from "../src/mailer.js";
import { switchFor } from "../src/spaces.js";
import { seatsOf } from "../src/profiles.js";
import { handle as store } from "../src/profile-store.js";

const WORKER = join(dirname(fileURLToPath(import.meta.url)), "..");

const SOURCES = new Map();

function source(path) {
  if (!SOURCES.has(path)) SOURCES.set(path, readFileSync(join(WORKER, path), "utf8").replace(/\r\n/g, "\n"));
  return SOURCES.get(path);
}

function body(path, name) {
  const text = source(path);
  const found = new RegExp(`^(export )?(async )?function ${name}\\(`, "m").exec(text);
  if (!found) throw new Error(`${path} has no function ${name}`);
  const end = text.indexOf("\n}\n", found.index);
  return text.slice(found.index, end + 3);
}

function database() {
  const raw = migrated(WORKER);
  return { raw, DB: d1(raw) };
}

function card(raw, id, reporter) {
  raw
    .prepare(
      `INSERT INTO items (id, client_uid, kind, label_id, open, resolution, title, body, project_id, page_url, page_path, page_title,
         reporter_email, reporter_name, reporter_json, mark, duplicate_of, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
       VALUES (?, ?, 'bug', 7, 1, NULL, 'A card', '', 1, '', '', '', ?, 'Ada Lovelace', '{}', NULL, NULL, '{}', '[]', '', 'x', 'x', 'x', 'x')`,
    )
    .run(id, `uid-${id}`, reporter);
}

const GRANTS = { none: null, parked: '{"projects":[]}', shop: '{"projects":[1]}', blog: '{"projects":[2]}', both: '{"projects":[1,2]}', space: '{"space":true}' };
const PROJECTS = { shop: 1, blog: 2 };
const OPEN = ["shop", "blog", "both", "space"];
const GRACE = "grace@example.com";
const DIR = { projects: new Map([[1, { id: 1, name: "Shop" }], [2, { id: 2, name: "Blog" }]]), mail: { provider: "resend", sender: "P99 <p99@example.com>" } };

const mayRead = (grant, project) => grant === "space" || grant === "both" || grant === project;

function withCode(grant) {
  const world = database();
  world.raw.exec("INSERT INTO projects (id, name, created_at) VALUES (1, 'Shop', 'x'), (2, 'Blog', 'x')");
  world.raw
    .prepare("INSERT INTO codes (id, hash, hint, name, email, created_at, created_by, role, grant_json, revoked_at) VALUES (5, 'h', 'x', 'Grace Hopper', ?, 'x', 'setup', 'editor', ?, ?)")
    .run(GRACE, GRANTS[grant] ?? '{"space":true}', grant === "none" ? "x" : null);
  return world;
}

async function reads(grant, project) {
  if (grant === "none") return (await codeScope(withCode("none").DB, [5])) !== null;
  const parsed = grantOf({ grant_json: GRANTS[grant] }, DIR);
  return !parked(parsed) && reachesItem(reachOf(parsed, DIR), { project_id: PROJECTS[project] });
}

async function hears(grant, project) {
  const { results } = await withCode(grant).DB.prepare("SELECT lower(email) AS email, grant_json, role FROM codes WHERE revoked_at IS NULL").all();
  return mayHear(false, reachesOf(results, DIR).get(GRACE), { project_id: PROJECTS[project] });
}

async function pushed(scope, DB, project) {
  let sent = false;
  const socket = { send: () => (sent = true), close() {} };
  await fanOut(DB, [[socket, { ...scope, code: 5 }]], [{ type: "change", projects: [PROJECTS[project]] }]);
  return sent;
}

async function switcherLists(memberThere) {
  const db = new DatabaseSync(":memory:");
  db.exec(source("profiles.sql"));
  const sha = (text) => createHash("sha256").update(text).digest("hex");
  for (const slug of ["here", "there"]) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, 0)").run(slug, sha(`key-${slug}`));
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
  }
  db.exec("INSERT INTO profiles (email, name, username, updated_at) VALUES ('grace@example.com', 'Grace', 'grace', 'x')");
  db.exec("INSERT INTO seats (space, email) VALUES ('here', 'grace@example.com'), ('there', 'grace@example.com')");
  const asked = async (request) => new Response(JSON.stringify({ member: request.url.startsWith("https://here.") || memberThere }));
  const storeEnv = { DB: d1(db), ASK: { fetch: asked }, CODE_PEPPER: STORE_PEPPER, SIGN_KEY: signKeys().SIGN_KEY };
  const env = { SPACE: "here", PROFILES_KEY: "key-here", PROFILES: { fetch: (request) => store(request, storeEnv) } };
  const SPACES = { spaces: ["here", "there"].map((slug) => ({ slug, name: slug, url: `https://${slug}.example.com/` })) };
  return switchFor({ ...env, SPACES }, true, await seatsOf(env, GRACE)).some((s) => s.name === "there");
}

test("a code reads and hears exactly the projects its grant gives, and a revoked or parked code nothing", async () => {
  for (const grant of Object.keys(GRANTS))
    for (const project of Object.keys(PROJECTS)) {
      assert.equal(await reads(grant, project), mayRead(grant, project), `${grant} code reading a ${project} card`);
      assert.equal(await hears(grant, project), mayRead(grant, project), `${grant} code mailed about a ${project} card`);
    }
});

test("a live push reaches an open board only within the scope it opened with, nothing once revoked or parked, and a regrant closes it", async () => {
  const now = Object.fromEntries(Object.keys(GRANTS).map((grant) => [grant, withCode(grant).DB]));
  for (const open of OPEN) {
    const scope = await codeScope(now[open], [5]);
    assert.ok(scope, `a socket opens for a ${open} code`);
    for (const grant of Object.keys(GRANTS))
      for (const project of Object.keys(PROJECTS))
        assert.equal(await pushed(scope, now[grant], project), mayRead(open, project) && grant !== "none" && grant !== "parked", `socket opened as ${open}, now ${grant}, ${project} card`);
  }
  let closed = 0;
  assert.deepEqual(closeRescoped([[{ close: () => (closed += 1) }, { projects: [1], code: 5 }]], 5), []);
  assert.equal(closed, 1, "a regrant closes the code's open sockets");
  assert.match(body("src/spaces.js", "patchCode"), /if \(grant\) await K\.socketsRescoped\(c\.env, row\.id\);/);
});

test("a mail queued before a revoke isn't sent after it", async () => {
  const world = withCode("shop");
  const env = { DB: world.DB, RESEND_API_KEY: "test", RESEND_API_URL: "http://127.0.0.1:9", CODE_PEPPER: "a test pepper" };
  world.raw.prepare("INSERT INTO email_on (email, at) VALUES (?, 'x')").run(GRACE);
  card(world.raw, 12, GRACE);
  const at = Date.parse("2026-11-27T09:00:00Z");
  await queueDigest(env, DIR, [{ item_id: 12, project: 1, detail: { what: "comment", body: "Figures.", actor: { name: "Ada", agent: false } } }], "ada@example.com", at);
  assert.equal(world.raw.prepare("SELECT count(*) AS n FROM digest_events").get().n, 1);
  world.raw.exec("UPDATE codes SET revoked_at = 'x'");
  const real = globalThis.fetch;
  let mails = 0;
  globalThis.fetch = async () => ((mails += 1), { ok: true, status: 200 });
  try {
    const kit = { keyOf: (_, id) => `BUG-${id}`, pageLink: () => null, cardLinks: () => null, appHost: () => "p99.example.com", spaceName: () => "Example", managers: () => [], imageToken, offToken, hash: async (t) => createHash("sha256").update(t).digest("hex") };
    await deliverDigests(env, DIR, at + 24 * 60 * 60 * 1000, kit, { all: true });
  } finally {
    globalThis.fetch = real;
  }
  assert.equal(mails, 0);
});

test("a mail's picture opens only for someone who still reads the card", async () => {
  const world = withCode("shop");
  card(world.raw, 12, "ada@example.com");
  world.raw.exec("INSERT INTO attachments (id, item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at) VALUES (3, 12, 'a', 0, 'screenshot', 's.png', 'image/png', 4, 'x', 'k', 'x', 'x', 'x')");
  const env = { DB: world.DB, BUCKET: { get: async () => ({ body: "png" }) }, CODE_PEPPER: "a test pepper", APP_HOST: "p99.example.com" };
  const url = new URL(`https://p99.example.com/_p99/mail?i=${await imageToken(env, 3, GRACE)}`);
  const status = async (allowed) => (await mailPage(new Request(url), env, url, () => "", async (email) => allowed && email === GRACE)).status;
  assert.equal(await status(false), 404);
  assert.equal(await status(true), 200);
  assert.match(body("src/worker.js", "handle"), /\(email, row\) => personReads\(env, email, row\)/);
});

test("viewer, media and mail links check the code that asked for them each time they open", () => {
  for (const [path, name, text] of [
    ["src/worker.js", "getView", "viewPath(c.env, row.id, c.code ? c.code.id : 0, expiry(c.now))"],
    ["src/worker.js", "viewerReads", "AND revoked_at IS NULL"],
    ["src/worker.js", "viewerReads", "fileReach(env, String(held.email).toLowerCase(), codes, item, row, dir)"],
    ["src/worker.js", "personReads", "WHERE revoked_at IS NULL AND lower(email) = ?1"],
    ["src/worker.js", "personReads", "fileReach(env, email, codes, items[0] ?? null, row, dir)"],
    ["src/worker.js", "signedFile", "await viewerReads(env, Number(id), Number(viewer))"],
    ["src/worker.js", "signedFile", "if (!allowed) fail("],
    ["src/mailer.js", "imagePage", "(await reads(claim.email.toLowerCase(), row))"],
  ])
    assert.ok(body(path, name).includes(text), `${name} has ${text}`);
});

test("the space switcher lists only the spaces the person is a member of", async () => {
  assert.equal(await switcherLists(true), true);
  assert.equal(await switcherLists(false), false);
});

test("every way into the Worker is one this file accounts for", () => {
  const ways = ["handle"].flatMap((name) => [...body("src/worker.js", name).matchAll(/path(?: === |\.startsWith\()"([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual(ways, [
    "/_p99/health",
    "/_p99/test/clock",
    "/_p99/test/cron",
    "/_p99/test/tables",
    "/_p99/test/digest",
    "/_p99/v1/github",
    "/_p99/profiles/member",
    "/_p99/link",
    "/_p99/v1/",
    "/_p99/media/frame/",
    "/_p99/media/",
    "/_p99/view/",
    "/_p99/push/",
    "/_p99/mail",
  ]);
  assert.match(body("src/worker.js", "handle"), /if \(isConnector\(path\)\) return connectorRequest\(request, env, ctx, url\);/);
  assert.deepEqual(CONNECTOR_PATHS, [
    "/_p99/mcp",
    "/.well-known/oauth-protected-resource/_p99/mcp",
    "/.well-known/oauth-authorization-server/_p99",
    "/_p99/connect/authorize",
    "/_p99/connect/signin",
    "/_p99/connect/allow",
    "/_p99/connect/token",
    "/_p99/connect/register",
    "/_p99/connect/revoke",
  ]);
});

test("every browser and signed request is authorised before its route runs", () => {
  assert.match(body("src/worker.js", "signedRequest"), /const signed = await verifySignature\(request, env, url\);[\s\S]*return runHandler\(/);
  assert.match(body("src/standalone.js", "api"), /const codes = await signedIn\(request, env, url, now\);[\s\S]*return K\.browserRun\(/);
  assert.match(body("src/standalone.js", "spaces"), /const codes = await signedIn\(/);
  assert.match(body("src/standalone.js", "ticket"), /const codes = await signedIn\(/);
  assert.match(body("src/link.js", "postLinkSync"), /if \(!c\.signed\) K\.requireManager\(c\);\n  return K\.json\(200, await syncSeats\(/);
  assert.deepEqual([...source("src/link.js").matchAll(/^export const \w+_ROUTES = \[\[([^\]]+)\]\];$/gm)].map((m) => m[1]), ['"POST", /^\\/link\\/sync$/, postLinkSync']);
});

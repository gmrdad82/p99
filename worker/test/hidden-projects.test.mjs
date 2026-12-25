import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { forgetSpent, realTime, world } from "./connector-world.mjs";
import { fanOut } from "../src/boards.js";
import { deliverDigests, queueDigest } from "../src/digest.js";
import { planPushes } from "../src/notify.js";
import { said } from "../src/said.js";

const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
beforeEach(() => {
  globalThis.fetch = async () => {
    throw new Error("the network was asked");
  };
  console.log = () => {};
});
afterEach(() => {
  Object.assign(console, { error: real.error, log: real.log });
  globalThis.fetch = real.fetch;
  realTime();
  forgetSpent();
});

const HIDDEN = /Catalog|Secret shelf|Grace|grace@example\.com/;

async function stage() {
  const w = await world();
  const ask = async (method, path, body, who) => {
    const done = await w.signed(method, `/_p99/v1${path}`, { body, ...(who ? { actor: who } : {}) });
    assert.ok(done.status < 300, `${method} ${path}: ${JSON.stringify(done.json)}`);
    return done.json;
  };
  w.ask = ask;
  w.file = async (project, title, more = {}, who) => (await ask("POST", "/cards", { client_uid: randomUUID(), project, title, body: "", kind: "bug", ...more }, who)).card.key;
  const cookies = {};
  w.as = async (who, method, path, body) => {
    cookies[who] ??= (await w.boardSignIn(who, w.digits(who))).cookie;
    assert.ok(cookies[who], `${who} signs in`);
    return w.board(method, path, cookies[who], body);
  };
  return w;
}

const GRACE = { email: "grace@example.com", name: "Grace Hopper" };

test("a card merged from a project a person can't see is left out of the card for them", async () => {
  const w = await stage();
  const kept = await w.file("Checkout", "The total is wrong");
  const seen = await w.file("Checkout", "The total is off");
  const hidden = await w.file("Catalog", "Secret shelf", {}, GRACE);
  await w.ask("POST", "/merge", { items: [seen, hidden], into: kept });
  const limited = await w.as("edsger", "GET", `/issues/${kept}`);
  assert.equal(limited.status, 200);
  assert.deepEqual(limited.json.issue.merged.map((m) => m.key), [seen]);
  assert.doesNotMatch(limited.text, HIDDEN);
  assert.ok(!limited.text.includes(hidden));
  const whole = await w.as("alan", "GET", `/issues/${kept}`);
  assert.deepEqual(whole.json.issue.merged.map((m) => m.key), [seen, hidden]);
});

test("a card's history names no project and no card the reader can't see", async () => {
  const w = await stage();
  const card = await w.file("Catalog", "The total is wrong");
  const hidden = await w.file("Catalog", "Secret shelf");
  await w.ask("PATCH", `/issues/${card}`, { project: "Checkout" });
  await w.ask("POST", "/merge", { items: [hidden], into: card });
  const history = (answer, kind) => answer.json.events.filter((ev) => ev.kind === kind).map((ev) => ev.detail);
  for (const path of [`/issues/${card}`, `/cards/${card}`]) {
    const limited = await w.as("edsger", "GET", path);
    assert.equal(limited.status, 200, path);
    assert.deepEqual(history(limited, "project"), [{ from: null, to: "Checkout" }], path);
    assert.deepEqual(history(limited, "merge"), [{ item: null }], path);
    assert.doesNotMatch(limited.text, /Catalog/, path);
    assert.ok(!limited.text.includes(hidden), path);
    const whole = await w.as("alan", "GET", path);
    assert.deepEqual(history(whole, "project"), [{ from: "Catalog", to: "Checkout" }], path);
    assert.deepEqual(history(whole, "merge"), [{ item: hidden }], path);
  }
});

test("a duplicate of a card a person can't see does not name it, and neither does the refusal to merge into it", async () => {
  const w = await stage();
  const card = await w.file("Checkout", "The total is wrong");
  const other = await w.file("Checkout", "The total is off");
  const seen = await w.file("Checkout", "The total is late");
  const hidden = await w.file("Catalog", "Secret shelf");
  await w.ask("POST", "/merge", { items: [card], into: hidden });
  await w.ask("POST", "/merge", { items: [other], into: seen });
  const limited = await w.as("edsger", "GET", `/issues/${card}`);
  assert.equal(limited.json.issue.duplicate_of, null);
  assert.equal(limited.json.issue.resolution, "duplicate");
  assert.ok(!limited.text.includes(hidden));
  assert.equal((await w.as("edsger", "GET", `/issues/${other}`)).json.issue.duplicate_of, seen);
  assert.equal((await w.as("alan", "GET", `/issues/${card}`)).json.issue.duplicate_of, hidden);
  const refused = await w.as("edsger", "POST", "/merge", { items: [seen], into: card });
  assert.equal(refused.status, 409);
  assert.ok(!refused.text.includes(hidden), refused.text);
  assert.equal(refused.json.said, `${card} is already merged into another card. Pick a different one.`);
  const named = await w.as("alan", "GET", `/issues/${card}`);
  assert.equal(named.status, 200);
  const editor = await w.as("grace", "POST", "/merge", { items: [seen], into: card });
  assert.equal(editor.json.message, `${card} is merged into ${hidden}; merge into that one`);
  const changed = await w.as("edsger", "PATCH", `/issues/${card}`, { title: "The total is very wrong" });
  assert.equal(changed.json.duplicate_of, null);
  assert.ok(!changed.text.includes(hidden));
});

test("deleting a card tells an Owner of one project nothing of its duplicates elsewhere, and a reopened duplicate does not name it", async () => {
  const w = await stage();
  const gone = await w.file("Checkout", "The total is wrong");
  const seen = await w.file("Checkout", "The total is off");
  const hidden = await w.file("Catalog", "Secret shelf");
  await w.ask("POST", "/merge", { items: [seen, hidden], into: gone });
  const done = await w.as("barbara", "DELETE", `/issues/${gone}`);
  assert.equal(done.status, 200, done.text);
  assert.deepEqual(done.json.unlinked, [seen]);
  const elsewhere = await w.file("Catalog", "Another shelf");
  const card = await w.file("Checkout", "The total is late");
  await w.ask("POST", "/merge", { items: [card], into: elsewhere });
  await w.ask("DELETE", `/issues/${elsewhere}`);
  for (const path of [`/issues/${card}`, `/cards/${card}`]) {
    const limited = await w.as("edsger", "GET", path);
    assert.ok(!limited.text.includes(elsewhere), `${path}: ${limited.text}`);
    assert.ok((await w.as("alan", "GET", path)).text.includes(elsewhere), path);
  }
});

test("a picture opens only for someone who shares a project with its person or was shown it", async () => {
  const w = await stage();
  const pictures = new Map([["ada", "a1"], ["grace", "b2"], ["edsger", "c3"], ["barbara", "d4"], ["radia", "e5"]]);
  w.db.prepare("UPDATE codes SET grant_json = '{\"projects\":[2]}' WHERE email = 'grace@example.com'").run();
  w.db.prepare("UPDATE codes SET revoked_at = created_at WHERE email = 'radia@example.com'").run();
  for (const [who, v] of pictures) w.db.prepare("UPDATE people SET avatar = ? WHERE username = ?").run(`avatars/${who}/${v}`, who);
  w.env.BUCKET.get = async (key) => ({ body: key, httpMetadata: { contentType: "image/png" } });
  const status = async (who, name) => (await w.as(who, "GET", `/avatars/${name}`)).status;
  assert.deepEqual([await status("edsger", "ada"), await status("edsger", "barbara"), await status("edsger", "edsger")], [200, 200, 200]);
  assert.equal(await status("edsger", "grace"), 404);
  assert.equal(await status("edsger", "grace?v=wrong"), 404);
  assert.equal(await status("edsger", "radia"), 404);
  assert.equal(await status("edsger", "nobody"), 404);
  assert.deepEqual(await w.as("edsger", "GET", "/avatars/grace"), await w.as("edsger", "GET", "/avatars/nobody"));
  assert.deepEqual([await status("alan", "grace"), await status("alan", "radia")], [200, 200]);
  const card = await w.file("Checkout", "The total is wrong", {}, GRACE);
  const shown = (await w.as("edsger", "GET", `/issues/${card}`)).json.issue.reporter.avatar;
  assert.equal(shown, "/_p99/api/avatars/grace?v=b2");
  assert.equal(await status("edsger", shown.replace("/_p99/api/avatars/", "")), 200);
});

test("an Owner of one project learns nothing of the others' names from an invite, a grant or a rename", async () => {
  const w = await stage();
  const invite = (grant) => w.as("barbara", "POST", "/codes", { name: "Hedy Lamarr", email: "hedy@example.com", role: "viewer", client_uid: randomUUID(), grant });
  const hidden = await invite({ projects: ["Catalog"] });
  const missing = await invite({ projects: ["Nowhere"] });
  assert.deepEqual([hidden.status, hidden.text], [missing.status, missing.text.replaceAll("Nowhere", "Catalog")]);
  assert.equal(hidden.status, 400);
  assert.equal((await invite({ projects: ["Checkout", "Catalog"] })).status, 400);
  assert.equal((await invite({ space: true })).status, 403);
  const id = w.codeId("edsger");
  const grant = (name) => w.as("barbara", "PATCH", `/codes/${id}`, { grant: { projects: [name] } });
  const [unseen, unknown] = [await grant("Catalog"), await grant("Nowhere")];
  assert.deepEqual([unseen.status, unseen.text], [unknown.status, unknown.text.replaceAll("Nowhere", "Catalog")]);
  const renamed = await w.as("barbara", "PATCH", "/projects/Checkout", { name: "catalog" });
  assert.equal(renamed.status, 409);
  assert.doesNotMatch(renamed.text, /catalog|exist/i);
  assert.equal(renamed.json.said, "This name can't be used here. Pick another name.");
  const plain = await w.as("ada", "PATCH", "/projects/Checkout", { name: "Catalog" });
  assert.equal(plain.json.message, "a project called Catalog exists");
  assert.equal((await w.as("barbara", "PATCH", "/projects/Checkout", { name: "Tills" })).status, 200);
});

test("the live link names a card's new project only to people who reach it", async () => {
  const w = await stage();
  const sent = { limited: [], both: [], whole: [] };
  const socket = (name) => ({ send: (line) => sent[name].push(JSON.parse(line)), close: () => {} });
  const code = w.codeId("edsger");
  const sockets = [[socket("limited"), { code, projects: [1] }], [socket("both"), { code, projects: [1, 2] }], [socket("whole"), { code, projects: null }]];
  await fanOut(w.env.DB, sockets, [{ type: "change", key: "BUG-1", projects: [1, 2], project: "Catalog", what: ["project"] }]);
  assert.deepEqual(sent.limited, [{ type: "change", key: "BUG-1", project: null, what: ["project"] }]);
  assert.equal(sent.both[0].project, "Catalog");
  assert.equal(sent.whole[0].project, "Catalog");
});

test("a mail about a merge names the other card only to people who reach it", async () => {
  const w = await stage();
  const mails = [];
  Object.assign(w.env, { MAIL_FROM: "board@example.com", RESEND_API_KEY: "made-up", RESEND_API_URL: "http://127.0.0.1:9" });
  await w.file("Checkout", "The total is wrong");
  const hidden = await w.file("Catalog", "Secret shelf");
  const row = w.one("SELECT id FROM items WHERE title = 'The total is wrong'");
  for (const who of ["edsger", "grace"]) w.db.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?, ?)").run(w.email(who), new Date().toISOString());
  w.db.prepare("UPDATE items SET reporter_email = 'grace@example.com', assignee = 'edsger@example.com' WHERE id = ?").run(row.id);
  const dir = { projects: new Map([[1, { id: 1, name: "Checkout" }], [2, { id: 2, name: "Catalog" }]]), mail: null };
  const now = Date.parse("2026-10-05T10:00:00.000Z");
  await queueDigest(w.env, dir, [{ item_id: row.id, project: 1, internal: false, detail: { what: "move", to: "Done", merged_into: hidden, merged_project: 2, actor: { email: "ada@example.com", name: "Ada Lovelace" } } }], "ada@example.com", now);
  globalThis.fetch = async (url, init) => {
    mails.push(JSON.parse(init.body));
    return new Response(JSON.stringify({ data: [{ id: "1" }] }), { status: 200 });
  };
  const kit = { keyOf: (kind, id) => `BUG-${id}`, cardLinks: () => null, appHost: () => null, spaceName: () => "Example", hash: async () => "hash", managers: () => [], imageToken: async () => "", offToken: async () => "" };
  await deliverDigests(w.env, dir, now, kit, { all: true });
  const text = Object.fromEntries(mails.flat().map((m) => [[].concat(m.to)[0], JSON.stringify(m)]));
  assert.ok(text["grace@example.com"].includes(hidden), JSON.stringify(mails));
  assert.ok(!text["edsger@example.com"].includes(hidden));
  assert.match(text["edsger@example.com"], /merged BUG-\d+ into another card/);
});

test("the board names no card of a project taken from someone, whatever still waits on them there, and names it again when the project is given back", async () => {
  const w = await stage();
  const keys = {};
  for (const what of ["pinned", "due", "asked", "dismissed", "replied", "mentioned"]) keys[what] = await w.file("Checkout", `Till ${what}`);
  const open = await w.file("Catalog", "A shelf");
  const today = new Date().toISOString().slice(0, 10);
  const comment = async (who, key, body, more = {}) => {
    const done = await w.as(who, "POST", `/cards/${key}/comments`, { client_uid: randomUUID(), body, ...more });
    assert.equal(done.status, 201, done.text);
    return done.json.comment.id;
  };
  for (const key of [keys.pinned, open]) assert.equal((await w.as("grace", "PUT", `/cards/${key}/pin`)).status, 200);
  assert.equal((await w.as("ada", "PATCH", `/issues/${keys.due}`, { assignee: "grace", due: today })).status, 200);
  assert.equal((await w.as("grace", "POST", `/cards/${keys.asked}/ask`, { text: "Which till?" })).status, 201);
  await comment("ada", keys.dismissed, "@grace look");
  assert.equal((await w.as("grace", "POST", `/cards/${keys.dismissed}/dismiss`)).json.dismissed, true);
  const old = await comment("grace", keys.replied, "I saw this too");
  await comment("ada", keys.mentioned, "@grace look");
  const board = async () => {
    const { json } = await w.as("grace", "GET", "/board");
    return { mentioned: json.mentioned.sort(), asks: Object.keys(json.asks), waits: Object.keys(json.waits).sort(), due: json.due, dated: json.dated, pins: Object.keys(json.pins).sort(), seen: json.seen };
  };
  const grant = async (value) => assert.equal((await w.as("ada", "PATCH", `/codes/${w.codeId("grace")}`, { grant: value })).status, 200);
  const before = await board();
  assert.deepEqual(before, { mentioned: [keys.asked, keys.mentioned].sort(), asks: [keys.asked], waits: [keys.asked, keys.mentioned].sort(), due: [keys.due], dated: [keys.due], pins: [keys.pinned, open].sort(), seen: [keys.dismissed] });
  await grant({ projects: ["Catalog"] });
  await comment("ada", keys.replied, "Fixed now", { parent: old });
  assert.deepEqual(await board(), { mentioned: [], asks: [], waits: [], due: [], dated: [], pins: [open], seen: [] });
  const text = (await w.as("grace", "GET", "/board")).text;
  for (const key of Object.values(keys)) assert.ok(!text.includes(`"${key}"`), key);
  await grant({ space: true });
  assert.deepEqual((await board()).pins, before.pins);
  assert.deepEqual((await board()).asks, before.asks);
});

test("the number on a phone's icon counts only cards its person reaches", async () => {
  const w = await stage();
  const near = await w.file("Checkout", "The total is wrong");
  const far = await w.file("Catalog", "Secret shelf");
  for (const key of [near, far]) assert.equal((await w.as("ada", "POST", `/cards/${key}/status`, { status: "validating" })).status, 200);
  const wait = w.db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, 0, ?, 'mention')");
  const at = new Date().toISOString();
  for (const who of ["edsger", "alan"]) for (const key of [near, far]) wait.run(w.email(who), Number(key.split("-")[1]), at);
  const phone = "a".repeat(64);
  const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
  Object.assign(w.env, { APNS_KEY: pair.privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "KEYID12345", APNS_TEAM_ID: "TEAM123456" });
  for (const [who, n] of [["edsger", 0], ["alan", 1]]) w.db.prepare("INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?, 'ios', ?, 'sandbox', 'com.pitomd.p99', 'iPhone', ?, ?)").run(w.email(who), `${n}${phone.slice(1)}`, at, at);
  const c = { env: w.env, actor: { email: "ada@example.com", name: "Ada Lovelace" }, now: at, url: new URL(w.origin), browser: false };
  const told = await planPushes(c, [{ type: "comment", key: near, projects: [1], comment: 1, mentions: ["edsger", "alan"], at }]);
  assert.deepEqual(told.map((m) => [m.device.token[0], m.badge]).sort(), [["0", 1], ["1", 2]]);
  const mine = told.find((m) => m.badge === 1);
  const read = await w.send(mine.readUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: near, token: mine.read, device: mine.device.token }) });
  assert.deepEqual(await read.json(), { key: near, read: true, badge: 0, cleared: 0 });
});

test("the sentences for these refusals are plain", () => {
  assert.equal(said("BUG-3 is merged into another card; pick a different one"), "BUG-3 is already merged into another card. Pick a different one.");
  assert.equal(said("this name can't be used here; pick another"), "This name can't be used here. Pick another name.");
});

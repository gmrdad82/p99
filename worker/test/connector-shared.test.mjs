import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { d1 } from "./backup-kit.mjs";
import { STORE_PEPPER } from "./store-keys.mjs";
import { webAsText } from "./web-text.mjs";

webAsText();
const { WIRE_ROUTE, answerOf, doorPublic, openedCall, signedCall, wireAnswer, wireUrl } = await import("../src/connector-wire.js");
const { routed, sharedToolList, toolNamed } = await import("../src/connector-list.js");
const { connectHelp, sharedAt } = await import("../src/connector-help.js");
const { OLD_TOKEN, genuine, minted, register, tokenDesk } = await import("../src/connector-oauth.js");
const { page } = await import("../src/connector-page.js");
const { shiftClock } = await import("../src/clock.js");

const sha = (text) => createHash("sha256").update(text).digest("hex");
const pair = () => generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" });
const KEY = "a link key of the tests";
const SPACE = { handle: "example", link: sha(KEY), url: "https://example.com/_p99/" };
const door = { SIGN_KEY: JSON.stringify(pair()), CODE_PEPPER: STORE_PEPPER };
const mine = { publicKey: doorPublic(door), key: KEY, handle: "example" };
const HANDLES = ["example", "shop"];

test("a signed call opens in the one space and under the one link it names", async () => {
  assert.equal(wireUrl(SPACE), `https://example.com${WIRE_ROUTE}`);
  const send = () => signedCall(door, SPACE, { op: "tool", ref: "r", tool: "list_projects", given: {} });
  const sent = await send();
  assert.equal(sent.headers.has("authorization"), false);
  const call = await openedCall(sent, mine);
  assert.deepEqual(call, { op: "tool", ref: "r", tool: "list_projects", given: {}, v: 1, space: "example", link: sha(KEY) });
  assert.equal(await openedCall(await send(), { ...mine, handle: "shop" }), null);
  assert.equal(await openedCall(await send(), { ...mine, key: "the key after a new link" }), null);
  assert.equal(await openedCall(await send(), { ...mine, publicKey: doorPublic({ SIGN_KEY: JSON.stringify(pair()) }) }), null);
  assert.equal(await openedCall(await send(), { ...mine, publicKey: null }), null);
});

test("a changed, old or unsigned call opens nothing", async () => {
  const sent = await signedCall(door, SPACE, { op: "end", ref: "r", by: "person" });
  const body = await sent.clone().text();
  const again = (headers, text = body) => openedCall(new Request(sent.url, { method: "POST", headers, body: text }), mine);
  const headers = Object.fromEntries(sent.headers);
  assert.ok(await again(headers));
  assert.equal(await again(headers, body.replace('"end"', '"tool"')), null);
  assert.equal(await again({ ...headers, "x-p99-time": String(Number(headers["x-p99-time"]) - 1) }), null);
  assert.equal(await again({ "x-p99-time": headers["x-p99-time"] }), null);
  const real = Date.now;
  Date.now = () => real() + 61000;
  try {
    assert.equal(await again(headers), null);
  } finally {
    Date.now = real;
  }
  await assert.rejects(signedCall(door, SPACE, { op: "delete" }), /no such op/);
});

test("the test clock of a space does not make a call old", async () => {
  const sent = await signedCall(door, SPACE, { op: "end", ref: "r", by: "person" });
  shiftClock(86400000);
  try {
    assert.ok(await openedCall(sent, mine));
  } finally {
    shiftClock(0);
  }
});

test("an answer counts only when it is one the op can have", async () => {
  assert.equal((await answerOf(wireAnswer("ok", { answer: {} }), "tool")).state, "ok");
  assert.equal(await answerOf(wireAnswer("open"), "tool"), null);
  assert.equal(await answerOf(Response.json({ v: 1, state: "ok" }, { status: 404 }), "tool"), null);
  assert.equal(await answerOf(new Response("<html>"), "tool"), null);
  assert.equal(await answerOf(new Response(JSON.stringify({ v: 1, state: "ok", answer: "a".repeat(600 * 1024) })), "tool"), null);
});

test("the shared list names the spaces, and only filing a card needs one", () => {
  const list = sharedToolList(HANDLES);
  assert.equal(list.length, 11);
  for (const tool of list) {
    const { properties, required = [] } = tool.inputSchema;
    assert.doesNotMatch(tool.title, / in$/);
    assert.equal(tool.annotations.title, tool.title);
    if (properties.key) assert.equal(properties.space, undefined);
    else assert.deepEqual(properties.space.enum, HANDLES);
    assert.equal(required.includes("space"), tool.name === "create_card");
  }
});

test("a read goes to every space, and a change to the one it names", () => {
  const to = (name, sent) => routed(toolNamed(name), sent, HANDLES);
  assert.deepEqual(to("list_cards", {}), { given: {}, handles: HANDLES });
  assert.deepEqual(to("list_cards", { space: "shop", cursor: "c" }), { given: { cursor: "c" }, handles: ["shop"] });
  assert.deepEqual(to("move_card", { key: "shop/BUG-12", lane: "done" }).handles, ["shop"]);
  assert.deepEqual(to("create_card", { space: "example", project: "Shop", title: "A card" }).handles, ["example"]);
  assert.throws(() => to("list_cards", { cursor: "c" }), /name that space too/);
  assert.throws(() => to("list_cards", { space: "other" }), /may not use the space other/);
  assert.throws(() => to("create_card", { project: "Shop", title: "A card" }), /needs space, one of example, shop/);
  assert.throws(() => to("read_card", { key: "BUG-12" }), /names no space/);
  assert.throws(() => to("read_card", { key: "other/BUG-12" }), /may not use the space of other\/BUG-12/);
  assert.throws(() => to("move_card", { key: "shop/BUG-12", lane: "done", space: "example" }), /takes no space/);
});

test("the steps of the one connector name one address", () => {
  const help = connectHelp(sharedAt("https://door.example.org"));
  assert.equal(help.shared, true);
  assert.equal(help.address, "https://door.example.org/mcp");
  assert.equal(help.ways[1].command, "claude mcp add --transport http p99 https://door.example.org/mcp");
});

test("a page with a script may call spaces and post no form", async () => {
  const live = await page(200, "Allow", "", { live: { script: "/id/web/connect.js?v=dev", style: "/id/web/connect.css?v=dev" } });
  const policy = live.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self'; .*connect-src 'self' https:; form-action 'none'; .*frame-ancestors 'none'/);
  assert.match(await live.text(), /<script type="module" src="\/id\/web\/connect\.js\?v=dev">/);
  assert.doesNotMatch((await page(200, "Plain", "")).headers.get("content-security-policy"), /script-src|connect-src/);
});

test("the shared board's own table takes the token rules, and an old token ends the connection and tells", async () => {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(new URL("../profiles.sql", import.meta.url), "utf8"));
  const env = { ...door, DB: d1(db) };
  const at = { origin: "https://door.example.org", issuer: "https://door.example.org", resource: "https://door.example.org/mcp" };
  const back = "https://claude.ai/api/mcp/auth_callback";
  const post = (body, type) => new Request(`${at.origin}/connect/token`, { method: "POST", headers: type ? { "content-type": type } : {}, body });
  const made = await (await register(post(JSON.stringify({ redirect_uris: [back] }), "application/json"), env)).json();
  const tag = randomBytes(16).toString("base64url");
  const code = await minted(env, "p99o", tag);
  const verifier = randomBytes(32).toString("base64url");
  const later = (ms) => new Date(Date.now() + ms).toISOString();
  db.prepare("INSERT INTO connections (tag, email, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until) VALUES (?, 'ada@example.com', 'claude', ?, ?, ?, ?, ?, ?, ?)")
    .run(tag, made.client_id, back, at.resource, createHash("sha256").update(verifier).digest("base64url"), code.hash, later(60000), later(86400000));
  const told = [];
  const begun = [];
  const desk = tokenDesk("1 = 1", { started: async (e, a, row) => void begun.push(row.tag), ended: async (e, a, ended, by) => void told.push([ended, by]) });
  const ask = async (fields) => {
    const answer = await desk.token(post(new URLSearchParams({ client_id: made.client_id, resource: at.resource, ...fields })), env, at);
    return { status: answer.status, body: await answer.json() };
  };
  const first = await ask({ grant_type: "authorization_code", code: code.token, redirect_uri: back, code_verifier: verifier });
  assert.equal(first.status, 200);
  const second = await ask({ grant_type: "refresh_token", refresh_token: first.body.refresh_token });
  const third = await ask({ grant_type: "refresh_token", refresh_token: second.body.refresh_token });
  assert.equal(third.status, 200);
  assert.deepEqual([begun, told], [[tag], []]);
  assert.equal((await ask({ grant_type: "refresh_token", refresh_token: first.body.refresh_token })).body.error, "invalid_grant");
  assert.deepEqual(told, [[tag, OLD_TOKEN]]);
  assert.equal((await ask({ grant_type: "refresh_token", refresh_token: third.body.refresh_token })).status, 400);
});

test("a space's one-time grant is its own kind of token", async () => {
  const tag = randomBytes(16).toString("base64url");
  const grant = await minted(door, "p99g", tag);
  assert.equal((await genuine(door, grant.token, ["p99g"])).hash, grant.hash);
  assert.equal(await genuine(door, grant.token, ["p99o", "p99a", "p99r"]), null);
});

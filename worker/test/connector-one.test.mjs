import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { BOARD, board, mail, sha } from "./connector-board.mjs";
import { DAY, MINUTE, SECOND, forgetSpent, later, realTime, world } from "./connector-world.mjs";

const { forgetLink } = await import("../src/link.js");
const { signedCall } = await import("../src/connector-wire.js");
const real = { error: console.error, log: console.log, warn: console.warn };
let logs = [];
beforeEach(() => {
  logs = [];
  forgetLink();
  for (const name of ["error", "log", "warn"]) console[name] = (...said) => logs.push(said.map(String).join(" "));
});
afterEach(() => {
  Object.assign(console, real);
  realTime();
  forgetSpent();
});

const ADA = { name: "Ada Lovelace", grant: { space: true } };
const GRACE = { name: "Grace Hopper", grant: { space: true } };

async function estate({ own = true } = {}) {
  let b = null;
  const LINK = { fetch: (request) => b.raw(new URL(request.url).pathname, { method: request.method, headers: request.headers, body: request.body, duplex: "half" }) };
  const make = async (handle, name, more, people) => {
    const w = await world({ handle, name, host: `${handle}.example.com`, more: { DOOR: BOARD, ...more }, people });
    w.space = { handle, name, host: `${handle}.example.com`, url: `${w.origin}/_p99/`, key: more.PROFILES_KEY ?? more.LINK_KEY, mode: "up", asked: 0, serve: async (request) => {
      if (w.space.mode === "down") throw new Error("connection refused");
      if (w.space.mode === "slow") return new Promise(() => {});
      w.space.asked += 1;
      return w.send(request);
    } };
    w.grant = async (who, client = "claude") => {
      const done = await w.signed("POST", "/_p99/v1/connections/grant", { body: { client }, actor: { email: mail(who), name: who } });
      assert.equal(done.status, 200, JSON.stringify(done.json));
      return { space: handle, grant: done.json.grant };
    };
    w.file = async (title) => (await w.signed("POST", "/_p99/v1/cards", { body: { client_uid: randomBytes(8).toString("hex"), project: "Checkout", title, body: `About ${title}.`, kind: "bug" } })).json.card.key;
    return w;
  };
  const key = () => randomBytes(24).toString("hex");
  const example = await make("example", "Example", own ? { PROFILES_KEY: key(), PROFILES_URL: "https://profiles.example.org", PROFILES_SIGN_PUBLIC: "" } : { PROFILES_LINK: "self", LINK_KEY: key(), LINK }, { ada: { ...ADA, role: "owner" }, grace: { ...GRACE, role: "editor" } });
  const shop = await make("shop", "Shop", { PROFILES_LINK: "self", LINK_KEY: key(), LINK }, { ada: { ...ADA, role: "viewer" }, grace: { ...GRACE, role: "owner" } });
  b = await board({ own: own ? [example.space] : [], linked: own ? [shop.space] : [example.space, shop.space] });
  if (own) example.env.PROFILES_SIGN_PUBLIC = b.keys.PROFILES_SIGN_PUBLIC;
  example.env.PROFILES = { fetch: async () => Response.json({ profiles: [], forgotten: [], set_up: true }) };
  return { b, example, shop };
}

const both = async ({ b, example, shop }, who = "ada", client = "claude") => b.visit({ client }).connect(who, [await example.grant(who, client), await shop.grant(who, client)]);
const live = (w) => w.connections().filter((c) => c.started_at && !c.ended_at).length;

test("one connection reads across two spaces, changes a card in the one it names, and ends in both", async () => {
  const s = await estate();
  const { b, example, shop } = s;
  const keys = [];
  for (const [w, title] of [[example, "Velvet umbrella"], [shop, "Copper lantern"]]) keys.push(await w.file(title));
  assert.equal(keys[0].replace(/^.*\//, ""), keys[1].replace(/^.*\//, ""), "the same card number is in both");
  const number = keys[0].replace(/^.*\//, "");
  const v = await both(s);
  const all = (await v.use("list_cards")).value;
  assert.deepEqual(all.spaces.map((x) => [x.space, x.name, x.cards.map((c) => c.key)]), [["example", "Example", [`example/${number}`]], ["shop", "Shop", [`shop/${number}`]]]);
  const found = (await v.use("search_cards", { text: "lantern" })).value;
  assert.deepEqual(found.spaces.map((x) => x.cards.length), [0, 1]);
  const said = (await v.use("comment_on_card", { key: `example/${number}`, text: "Looked at." })).value;
  assert.equal(said.space, "example");
  const thread = (await v.use("read_card", { key: `example/${number}` })).value;
  assert.deepEqual(thread.comments.map((c) => [c.text, c.by.username, c.by.through]), [["Looked at.", "ada", "Claude"]]);
  assert.equal(shop.all("SELECT * FROM comments").length, 0);
  assert.deepEqual([live(example), live(shop)], [1, 1]);
  const [{ id }] = b.connections();
  assert.equal((await b.api("POST", `/connections/${id}/spaces/shop/end`, "ada")).json.left, 1);
  assert.deepEqual([live(example), live(shop)], [1, 0]);
  assert.deepEqual((await v.use("list_cards")).value.spaces.map((x) => x.space), ["example"]);
  assert.equal((await b.api("POST", `/connections/${id}/spaces`, "ada", await shop.grant("ada"))).json.added, true);
  assert.equal((await v.use("list_cards")).value.spaces.length, 2);
  assert.equal((await b.api("POST", `/connections/${id}/end`, "ada")).json.ended, true);
  assert.deepEqual([live(example), live(shop), (await v.call()).status], [0, 0, 401]);
});

test("someone who is an Owner in one space and a Viewer in the other has each space's own rights", async () => {
  const s = await estate();
  const { example, shop } = s;
  const mine = await example.file("Mine");
  const theirs = await shop.file("Theirs");
  const v = await both(s, "ada", "chatgpt");
  assert.equal((await v.use("move_card", { key: mine.includes("/") ? mine : `example/${mine}`, lane: "planned" })).isError, false);
  const no = await v.use("move_card", { key: theirs.includes("/") ? theirs : `shop/${theirs}`, lane: "planned" });
  assert.equal(no.isError, true);
  assert.match(no.value.said, /^You can read cards and comment on them/);
  assert.deepEqual([no.value.space, no.value.name], ["shop", "Shop"]);
  assert.equal((await v.use("read_card", { key: theirs.includes("/") ? theirs : `shop/${theirs}` })).value.card.lane, "new");
  assert.equal((await v.use("create_card", { space: "shop", project: "Checkout", title: "New", text: "x" })).isError, true);
  assert.equal(shop.all("SELECT * FROM items").length, 1);
});

test("the shared board's sign-in alone opens no space, and a grant is one use, two minutes, one person", async () => {
  const s = await estate();
  const { b, example, shop } = s;
  const v = b.visit();
  await v.open();
  const made = `p99g_${randomBytes(16).toString("base64url")}.${randomBytes(32).toString("base64url")}.${randomBytes(32).toString("hex")}`;
  assert.equal((await v.allow("ada", [{ space: "example", grant: made }])).status, 422);
  await v.open();
  assert.equal((await v.allow("grace", [await example.grant("ada")])).status, 422, "another person's");
  await v.open();
  const crossed = await example.grant("ada");
  assert.equal((await v.allow("ada", [{ space: "shop", grant: crossed.grant }])).status, 422, "another space's");
  await v.open();
  const old = await example.grant("ada");
  later(121 * SECOND);
  assert.equal((await v.allow("ada", [old])).status, 422, "too old");
  await v.open();
  const once = await example.grant("ada");
  assert.equal((await v.allow("ada", [once])).status, 200);
  await v.open();
  assert.equal((await v.allow("ada", [once])).status, 422, "used");
  assert.deepEqual([live(example), live(shop)], [1, 0]);
});

test("one space down or slow leaves the other's answer, and a signed call of one space is nothing at another", async (t) => {
  const s = await estate();
  const { b, example, shop } = s;
  const v = await both(s);
  shop.space.mode = "down";
  assert.deepEqual((await v.use("list_projects")).value.away, [{ space: "shop", name: "Shop", why: "It did not answer." }]);
  shop.space.mode = "slow";
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ticking = setInterval(() => t.mock.timers.tick(1000), 5);
  const slow = (await v.use("list_projects")).value;
  clearInterval(ticking);
  t.mock.timers.reset();
  assert.deepEqual([slow.spaces.map((x) => x.space), slow.away.map((x) => x.space)], [["example"], ["shop"]]);
  shop.space.mode = "up";
  assert.equal((await v.use("list_projects")).value.spaces.length, 2);
  const { ref } = b.rows().find((x) => x.handle === "example");
  const call = await signedCall(b.env, { handle: "example", link: sha(example.space.key), url: shop.space.url }, { op: "tool", ref, tool: "list_projects", given: {}, room: 4000 });
  assert.equal((await shop.send(call)).status, 404);
});

test("a code revoked in a space ends that space alone", async () => {
  const s = await estate();
  const { b, example, shop } = s;
  const v = await both(s);
  shop.db.prepare("UPDATE codes SET revoked_at = ? WHERE email = ?").run(new Date().toISOString(), mail("ada"));
  const all = (await v.use("list_projects")).value;
  assert.deepEqual([all.spaces.map((x) => x.space), all.away.map((x) => x.space)], [["example"], ["shop"]]);
  assert.deepEqual(b.rows().filter((x) => x.ended_at).map((x) => [x.handle, x.ended_by]), [["shop", "space"]]);
  assert.equal((await v.use("list_projects")).value.spaces.length, 1);
});

test("a deploy's new key at the profile store keeps the connection, and a new link of a space ends it", async () => {
  const s = await estate();
  const { b, example, shop } = s;
  const v = await both(s);
  example.env.PROFILES_KEY = randomBytes(24).toString("hex");
  b.db.prepare("UPDATE spaces SET key_hash = ? WHERE slug = 'example'").run(sha(example.env.PROFILES_KEY));
  assert.equal((await v.use("list_projects")).value.spaces.length, 2);
  shop.env.LINK_KEY = randomBytes(24).toString("hex");
  b.db.prepare("UPDATE links SET key_hash = ? WHERE handle = 'shop'").run(sha(shop.env.LINK_KEY));
  forgetLink();
  const all = (await v.use("list_projects")).value;
  assert.deepEqual([all.spaces.map((x) => x.space), all.away.map((x) => x.space)], [["example"], ["shop"]]);
});

test("renewing for weeks keeps both spaces, 30 days without it ends them", async () => {
  const s = await estate();
  const { b, example, shop } = s;
  const v = await both(s);
  for (let week = 0; week < 3; week++) {
    later(7 * DAY);
    b.db.prepare("UPDATE links SET seen_at = ?").run(new Date().toISOString());
    assert.equal((await v.renew()).status, 200);
    assert.equal((await v.use("list_projects")).value.spaces.length, 2);
  }
  later(31 * DAY);
  b.db.prepare("UPDATE links SET seen_at = ?").run(new Date().toISOString());
  assert.equal((await v.renew()).json.error, "invalid_grant");
  await b.sweep(Math.ceil(Date.now() / (60 * MINUTE)) * 60 * MINUTE);
  assert.deepEqual([live(example), live(shop)], [0, 0]);
});

test("after every tool, no table and no log line of the shared board holds a card's text, and no space learns another's", async () => {
  const s = await estate({ own: false });
  const { b, example, shop } = s;
  const texts = ["Velvet umbrella", "Copper lantern", "Quiet harbour", "Paper lighthouse", "Silver thimble"];
  await example.file(texts[0]);
  await shop.file(texts[1]);
  const v = await both(s);
  const key = (await v.use("list_cards", { space: "example" })).value.spaces[0].cards[0].key;
  for (const [name, given] of [
    ["list_cards", {}], ["waiting_cards", {}], ["search_cards", { text: "umbrella" }], ["list_projects", {}], ["list_people", {}], ["read_card", { key }],
    ["create_card", { space: "example", project: "Checkout", title: texts[2], text: texts[2] }],
    ["comment_on_card", { key, text: texts[3] }], ["move_card", { key, lane: "validating", comment: texts[4] }], ["mark_card", { key, mark: "check" }], ["assign_card", { key, person: "me" }],
  ]) assert.equal((await v.use(name, given)).isError, false, name);
  const tables = b.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((t) => t.name);
  const held = JSON.stringify([logs, tables.map((name) => b.all(`SELECT * FROM ${name}`)), b.seen.map((x) => x.args)]);
  for (const text of texts) assert.equal(held.includes(text), false, text);
  assert.equal(JSON.stringify(shop.seen.map((x) => x.args)).includes(texts[0]), false);
  const holds = JSON.stringify([example, shop].map((w) => [w.connections(), w.all("SELECT * FROM settings")]));
  for (const secret of [v.pair.access, v.pair.refresh, b.sessions.ada]) assert.equal(holds.includes(secret), false);
});

test("a connector page brings P99's mark and icons itself, light and dark, as a space may serve no pictures at that address", async () => {
  const { page } = await import("../src/connector-page.js");
  const text = await (await page(200, "A title", "<p>x</p>")).text();
  assert.equal(/\/_p99\/art\/p99/.test(text), false);
  assert.equal(text.split("data:image/svg+xml;base64,").length > 3, true);
  assert.equal(atob(/class="app-logo" src="data:image\/svg\+xml;base64,([^"]+)"/.exec(text)[1]).includes("<!--"), false);
});

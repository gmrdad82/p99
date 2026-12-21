import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { DIGEST, awake, deliverDigests, dueFor, queueDigest } from "../src/digest.js";
import { imageToken, offToken } from "../src/mailer.js";
import { d1 } from "./backup-kit.mjs";
import { cardLinks } from "../src/kit.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const files = readdirSync(join(root, "migrations")).filter((f) => f.endsWith(".sql")).sort();
const MIN = 60000;
const at = (iso) => Date.parse(iso);
const ADA = "ada@example.com";
const GRACE = "grace@example.com";
const MARY = "mary@example.com";
const KATHERINE = "katherine@example.com";
const STOREFRONT = "j.example.com";
const ABBEY = "f.example.com";
const LANES = { New: 5, Planned: 6, "In progress": 7, Validating: 8, Releasing: 9, Done: 4 };

function space() {
  const raw = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  for (const f of files) raw.exec(readFileSync(join(root, "migrations", f), "utf8"));
  raw.exec(`INSERT INTO projects (id, name, created_at) VALUES (1, 'Storefront', '2026-01-01'), (2, 'Checkout', '2026-01-01');
    INSERT INTO hosts (host, config_json, created_at, project_id) VALUES ('${STOREFRONT}', '{}', '2026-01-01', 1), ('${ABBEY}', '{}', '2026-01-01', 2);`);
  const code = raw.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, role, grant_json) VALUES (?, 'x', ?, ?, '2026-01-01', 'setup', ?, ?)");
  code.run("h-ada", "Ada Lovelace", ADA, "owner", '{"space":true}');
  code.run("h-grace", "Grace Hopper", GRACE, "editor", '{"projects":[1]}');
  code.run("h-mary", "Mary Jackson", MARY, "owner", '{"projects":[2]}');
  code.run("h-kath", "Katherine Johnson", KATHERINE, "editor", '{"projects":[1]}');
  raw.exec("INSERT INTO people (email, username, created_at) VALUES ('mary@example.com', 'mary', '2026-01-01')");
  return { raw, DB: d1(raw) };
}

function card(s, id, { title, host = STOREFRONT, project = 1, lane = "In progress", mark = null, reporter = GRACE, assignee = null }) {
  s.raw
    .prepare(
      `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, host, project_id, page_url, page_path, page_title,
         reporter_email, reporter_name, reporter_json, assignee, mark, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
       VALUES (?, ?, 'bug', ?, 1, ?, '', ?, ?, ?, '/', '', ?, 'Someone', '{}', ?, ?, '{}', '[]', '', 'x', 'x', 'x', 'x')`,
    )
    .run(id, `uid-${id}`, LANES[lane], title, host, project, `https://${host}/`, reporter, assignee, mark);
}

function setOn(s, ...emails) {
  for (const e of emails) s.raw.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?, 'x')").run(e);
}

const dir = {
  mail: { provider: "resend", sender: "P99 <p99@example.com>" },
  hosts: new Map([
    [STOREFRONT, { host: STOREFRONT, project_id: 1, config: {} }],
    [ABBEY, { host: ABBEY, project_id: 2, config: {} }],
  ]),
  projects: new Map([
    [1, { id: 1, name: "Storefront" }],
    [2, { id: 2, name: "Checkout" }],
  ]),
};

const kit = {
  keyOf: (kind, id) => `BUG-${id}`,
  pageLink: (row) => (row.host ? `https://${row.host}/#p99=BUG-${row.id}` : null),
  cardLinks,
  appHost: () => "p99.example.com",
  spaceName: () => "Example",
  managers: () => [],
  imageToken,
  offToken,
  hash: async (text) => Buffer.from(text).toString("hex").slice(0, 32),
};

const sent = [];
globalThis.fetch = async (url, init) => {
  for (const m of JSON.parse(init.body)) sent.push(m);
  return { ok: true, status: 200 };
};

function world() {
  const s = space();
  const env = { DB: s.DB, RESEND_API_KEY: "test", RESEND_API_URL: "http://127.0.0.1:9", CODE_PEPPER: "a test pepper" };
  return { s, env };
}

const person = { [ADA]: "Ada Lovelace", [GRACE]: "Grace Hopper", [MARY]: "Mary Jackson", [KATHERINE]: "Katherine Johnson" };

function act(w, by, item, detail, now, internal = false) {
  const row = w.s.raw.prepare("SELECT host, project_id FROM items WHERE id = ?").get(item);
  return queueDigest(w.env, dir, [{ item_id: item, host: row.host, project: row.project_id, internal, detail: { ...detail, actor: { name: person[by], agent: false } } }], by, now);
}

async function deliver(w, now) {
  const before = sent.length;
  await deliverDigests(w.env, dir, now, kit);
  return sent.slice(before);
}

function stateOf(w, email) {
  return w.s.raw.prepare("SELECT * FROM digest_state WHERE email = ?").get(email);
}

test("the windows are named numbers in one place", () => {
  assert.equal(DIGEST.firstWait, 30 * MIN);
  assert.equal(DIGEST.soonWait, 60 * MIN);
  assert.equal(DIGEST.busyWait, 120 * MIN);
  assert.equal(DIGEST.busyAfter, 3);
  assert.equal(DIGEST.zone, "Europe/Madrid");
});

test("a burst waits 30 minutes from its first event, then goes out as one mail", async () => {
  const w = world();
  setOn(w.s, GRACE);
  card(w.s, 12, { title: "Login fails on staging" });
  await act(w, ADA, 12, { what: "comment", body: "Looking." }, at("2026-11-27T09:00:00Z"));
  assert.equal(stateOf(w, GRACE).due_at, "2026-11-27T09:30:00.000Z");
  await act(w, ADA, 12, { what: "comment", body: "Found it." }, at("2026-11-27T09:20:00Z"));
  assert.equal(stateOf(w, GRACE).due_at, "2026-11-27T09:30:00.000Z", "a later event never pushes the window");
  assert.deepEqual(await deliver(w, at("2026-11-27T09:29:59Z")), []);
  const mails = await deliver(w, at("2026-11-27T09:30:00Z"));
  assert.equal(mails.length, 1, "one provider call per digest");
  assert.equal(mails[0].to[0], GRACE);
  assert.equal(mails[0].subject, "BUG-12: Login fails on staging · 2 new comments");
  assert.deepEqual(await deliver(w, at("2026-11-27T10:30:00Z")), [], "nothing is sent twice");
});

test("a digest within 2 hours makes the next window an hour, a third in a day makes it 2 hours, and a quiet day resets it", async () => {
  const w = world();
  setOn(w.s, GRACE);
  card(w.s, 12, { title: "Login fails on staging" });
  const round = async (iso) => {
    await act(w, ADA, 12, { what: "comment", body: "More." }, at(iso));
    return stateOf(w, GRACE).due_at;
  };
  assert.equal(await round("2026-11-27T09:00:00Z"), "2026-11-27T09:30:00.000Z");
  assert.equal((await deliver(w, at("2026-11-27T09:30:00Z"))).length, 1);
  assert.equal(await round("2026-11-27T10:00:00Z"), "2026-11-27T11:00:00.000Z", "a digest 30 minutes ago: an hour");
  assert.equal((await deliver(w, at("2026-11-27T11:00:00Z"))).length, 1);
  assert.equal(await round("2026-11-27T11:10:00Z"), "2026-11-27T12:10:00.000Z");
  assert.equal((await deliver(w, at("2026-11-27T12:10:00Z"))).length, 1);
  assert.equal(stateOf(w, GRACE).sent, 3);
  assert.equal(await round("2026-11-27T16:00:00Z"), "2026-11-27T18:00:00.000Z", "after a third digest today: 2 hours, even after a gap");
  assert.equal((await deliver(w, at("2026-11-27T18:00:00Z"))).length, 1);
  assert.equal(await round("2026-11-28T10:00:00Z"), "2026-11-28T10:30:00.000Z", "a new day starts at 30 minutes again");
});

test("nothing goes out between 22:00 and 08:00 in Madrid: the night's events wait for 08:00", () => {
  assert.equal(new Date(awake(at("2026-11-27T20:59:00Z"))).toISOString(), "2026-11-27T20:59:00.000Z", "21:59 in Madrid is still day");
  assert.equal(new Date(awake(at("2026-11-27T21:00:00Z"))).toISOString(), "2026-11-28T07:00:00.000Z", "22:00 in Madrid waits for 08:00");
  assert.equal(new Date(awake(at("2026-11-28T02:00:00Z"))).toISOString(), "2026-11-28T07:00:00.000Z", "03:00 waits for 08:00 the same day");
  assert.equal(new Date(awake(at("2026-07-10T21:30:00Z"))).toISOString(), "2026-07-11T06:00:00.000Z", "in summer 08:00 in Madrid is 06:00 UTC");
  assert.equal(new Date(awake(at("2026-10-24T22:00:00Z"))).toISOString(), "2026-10-25T07:00:00.000Z", "across the clock change it is 08:00 on the new time");
  assert.equal(new Date(dueFor(null, at("2026-11-27T20:45:00Z"))).toISOString(), "2026-11-28T07:00:00.000Z", "a window closing after 22:00 waits too");
});

test("the night's events arrive as one morning digest at 08:00", async () => {
  const w = world();
  setOn(w.s, GRACE);
  card(w.s, 12, { title: "Login fails on staging" });
  card(w.s, 15, { title: "Export drops the last row" });
  await act(w, ADA, 12, { what: "comment", body: "Late look." }, at("2026-11-27T21:30:00Z"));
  await act(w, ADA, 15, { what: "move", to: "Validating" }, at("2026-11-28T03:00:00Z"));
  assert.deepEqual(await deliver(w, at("2026-11-28T06:59:00Z")), []);
  const mails = await deliver(w, at("2026-11-28T07:00:00Z"));
  assert.equal(mails.length, 1);
  assert.equal(mails[0].subject, "2 updates in Storefront: BUG-15, BUG-12");
});

test("three comments and a move on one card merge into one entry", async () => {
  const w = world();
  setOn(w.s, GRACE);
  card(w.s, 12, { title: "Login fails on staging", lane: "Validating", mark: "check" });
  const t = at("2026-11-27T09:00:00Z");
  await act(w, ADA, 12, { what: "comment", body: "One." }, t);
  await act(w, ADA, 12, { what: "comment", body: "Two." }, t + MIN);
  await act(w, KATHERINE, 12, { what: "comment", body: "Three, and the fix is on staging.\nSecond line." }, t + 2 * MIN);
  await act(w, ADA, 12, { what: "move", to: "Validating" }, t + 3 * MIN);
  const [mail] = await deliver(w, t + 30 * MIN);
  assert.equal(mail.subject, "BUG-12: Login fails on staging · 3 new comments, moved to Validating ✓");
  assert.ok(mail.text.includes("Katherine wrote:\nThree, and the fix is on staging.\nSecond line."), mail.text);
  assert.ok(mail.html.includes("Open the card"));
  assert.equal(mail.html.match(/BUG-12 · Login fails on staging/g).length, 1, "one entry for the card");
});

test("one card's subject names who did what", async () => {
  const cases = [
    [{ what: "comment", body: "Hi" }, "Ada commented on BUG-12: Login fails on staging"],
    [{ what: "move", to: "Validating" }, "Ada moved BUG-12 to Validating: Login fails on staging"],
    [{ what: "mark", to: "check" }, "Ada marked BUG-12 ✓: Login fails on staging"],
    [{ what: "assigned", to_email: GRACE }, "Ada assigned BUG-12 to you: Login fails on staging"],
    [{ what: "move", to: "Done", merged_into: "BUG-9" }, "Ada merged BUG-12 into BUG-9: Login fails on staging"],
  ];
  for (const [detail, subject] of cases) {
    const w = world();
    setOn(w.s, GRACE);
    card(w.s, 12, { title: "Login fails on staging" });
    await act(w, ADA, 12, detail, at("2026-11-27T09:00:00Z"));
    const [mail] = await deliver(w, at("2026-11-27T09:30:00Z"));
    assert.equal(mail.subject, subject);
  }
  const w = world();
  setOn(w.s, GRACE);
  card(w.s, 12, { title: "Login fails on staging" });
  await queueDigest(w.env, dir, [{ item_id: 12, host: STOREFRONT, project: 1, internal: false, detail: { what: "landed", host: STOREFRONT, version: "v1.4.0", actor: null } }], null, at("2026-11-27T09:00:00Z"));
  const [mail] = await deliver(w, at("2026-11-27T09:30:00Z"));
  assert.equal(mail.subject, `BUG-12 shipped to ${STOREFRONT} in v1.4.0: Login fails on staging`);
});

async function burst(n) {
  const w = world();
  setOn(w.s, ADA);
  const t = at("2026-11-27T09:00:00Z");
  for (let i = 0; i < n; i += 1) {
    const id = 12 + i;
    const abbey = i % 3 === 2;
    card(w.s, id, { title: `Card number ${id}`, host: abbey ? ABBEY : STOREFRONT, project: abbey ? 2 : 1, reporter: ADA });
    await act(w, GRACE, id, { what: "comment", body: `Comment on ${id}` }, t + i * MIN);
  }
  const [mail] = await deliver(w, t + 30 * MIN);
  return mail;
}

test("two to five cards: one compact block each, and the subject lists their keys", async () => {
  const mail = await burst(4);
  assert.equal(mail.subject, "4 updates in Storefront and Checkout: BUG-15, BUG-14, BUG-13 …");
  assert.equal((mail.html.match(/border-top:1px solid/g) || []).length, 5, "a block per card and the footer");
  assert.ok(mail.text.includes("Grace: “Comment on 15”"));
});

test("six or more cards: a plain list grouped by project, counts on top", async () => {
  const mail = await burst(7);
  assert.equal(mail.subject, "7 updates across Storefront and Checkout");
  assert.ok(mail.text.startsWith("7 cards: 7 new comments\n\nCheckout\nBUG-17 Card number 17 — Grace commented"), mail.text);
  assert.ok(mail.text.includes("\n\nStorefront\nBUG-18 Card number 18 — Grace commented"));
  assert.equal(mail.html.includes("<img"), false);
});

test("the footer has one link that turns this space's Email me off", async () => {
  const mail = await burst(1);
  const links = [...mail.html.matchAll(/href="([^"]*_p99\/mail\?off=[^"]+)"/g)];
  assert.equal(links.length, 1);
  assert.ok(links[0][1].startsWith("https://p99.example.com/_p99/mail?off="));
  assert.ok(mail.text.includes("Turn it off: https://p99.example.com/_p99/mail?off="));
  assert.equal(mail.headers["List-Unsubscribe"], `<${links[0][1].replace(/&amp;/g, "&")}>`);
});

test("only what matters: nothing for a switched-off person, nobody hears of their own actions, and an Owner is not mailed for being one", async () => {
  const w = world();
  setOn(w.s, ADA, GRACE, MARY);
  card(w.s, 12, { title: "Login fails on staging", reporter: GRACE });
  card(w.s, 20, { title: "Abbey card", host: ABBEY, project: 2, reporter: KATHERINE });
  const t = at("2026-11-27T09:00:00Z");
  await act(w, GRACE, 12, { what: "comment", body: "Mine." }, t);
  assert.equal(stateOf(w, GRACE), undefined, "her own comment queues nothing for her");
  assert.equal(stateOf(w, ADA), undefined, "Ada owns the space but is not on the card");
  await act(w, ADA, 20, { what: "comment", body: "For Katherine." }, t);
  assert.equal(stateOf(w, KATHERINE), undefined, "Email me is off for Katherine");
  await act(w, KATHERINE, 20, { what: "created", body: "New" }, t);
  assert.ok(stateOf(w, ADA), "a new card reaches the people whose projects hold it");
  assert.ok(stateOf(w, MARY));
  assert.equal(stateOf(w, GRACE), undefined, "Grace reaches Storefront only");
  await act(w, ADA, 12, { what: "comment", body: "Owners only." }, t, true);
  assert.equal(w.s.raw.prepare("SELECT count(*) AS n FROM digest_events WHERE email = ? AND item_id = 12").get(GRACE).n, 0, "an internal comment never reaches an Editor");
  w.s.raw.prepare("DELETE FROM email_on WHERE email = ?").run(MARY);
  const mails = await deliver(w, t + 30 * MIN);
  assert.deepEqual(mails.map((m) => m.to[0]), [ADA], "turned off before the window closed: Mary gets nothing");
  assert.equal(w.s.raw.prepare("SELECT count(*) AS n FROM digest_events").get().n, 0);
});

test("everyone starts with Email me off, an Owner added after 0024 too, and an Owner who turned it on keeps it", () => {
  const raw = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  for (const f of files.filter((f) => f < "0024")) raw.exec(readFileSync(join(root, "migrations", f), "utf8"));
  const code = raw.prepare("INSERT INTO codes (hash, hint, name, email, created_at, created_by, role) VALUES (?, 'x', ?, ?, ?, 'setup', ?)");
  code.run("h1", "Ada Lovelace", "Ada@Example.com", "2026-01-01T00:00:00.000Z", "owner");
  code.run("h2", "Grace Hopper", GRACE, "2026-01-01T00:00:00.000Z", "editor");
  code.run("h3", "Mary Jackson", MARY, "2026-01-01T00:00:00.000Z", "owner");
  raw.exec(readFileSync(join(root, "migrations", files.find((f) => f.startsWith("0024"))), "utf8"));
  raw.prepare("DELETE FROM email_off WHERE email = ?").run("ada@example.com");
  code.run("h4", "Katherine Johnson", KATHERINE, "2999-01-01T00:00:00.000Z", "owner");
  for (const f of files.filter((f) => f >= "0025")) raw.exec(readFileSync(join(root, "migrations", f), "utf8"));
  assert.deepEqual(raw.prepare("SELECT email FROM email_on").all().map((r) => r.email), ["ada@example.com"]);
});

async function scenario(to, cards) {
  const w = world();
  setOn(w.s, to);
  let t = at("2026-11-27T09:00:00Z");
  for (const c of cards) {
    card(w.s, c.id, { title: c.title, host: c.project === 2 ? ABBEY : STOREFRONT, project: c.project ?? 1, lane: c.lane ?? "In progress", mark: c.mark ?? null, reporter: c.reporter ?? to, assignee: c.assignee ?? null });
    if (c.shot) {
      w.s.raw.exec(`INSERT INTO attachments (item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at)
        VALUES (${c.id}, 'shot-${c.id}', 0, 'screenshot', 'shot.png', 'image/png', 10, 'x', 'k', '${GRACE}', 'x', 'x')`);
    }
  }
  for (const c of cards) {
    for (const [by, detail] of c.events) {
      t += MIN;
      await act(w, by, c.id, detail, t);
    }
  }
  const [mail] = await deliver(w, t + 2 * 60 * MIN);
  return mail;
}

test("each layout renders once with fixture data", { skip: !process.env.DIGEST_OUT }, async () => {
  const out = process.env.DIGEST_OUT;
  mkdirSync(out, { recursive: true });
  const one = await scenario(GRACE, [
    {
      id: 12,
      title: "Login fails on staging",
      lane: "Validating",
      mark: "check",
      shot: true,
      events: [
        [ADA, { what: "comment", body: "I can reproduce it with a fresh account." }],
        [KATHERINE, { what: "comment", body: "The session cookie is set for the wrong domain on staging.\n\nI pushed a fix to the staging config; it should be live in a few minutes. Can you try again and tell me if it works?" }],
        [ADA, { what: "move", to: "Validating" }],
      ],
    },
  ]);
  const few = await scenario(ADA, [
    { id: 12, title: "Login fails on staging", lane: "Validating", mark: "check", events: [[GRACE, { what: "comment", body: "Works for me now, thanks!" }], [KATHERINE, { what: "move", to: "Validating" }]] },
    { id: 15, title: "Export drops the last row", shot: true, reporter: GRACE, events: [[GRACE, { what: "created", body: "The CSV export stops one row short when the table has more than 100 rows." }]] },
    { id: 21, title: "Invoice totals round the wrong way", project: 2, reporter: MARY, assignee: ADA, events: [[MARY, { what: "assigned", to_email: ADA }], [MARY, { what: "comment", body: "Can you take this one? It blocks the monthly report.\nDetails in the thread." }]] },
    { id: 9, title: "Dark mode logo is invisible", lane: "Done", events: [[KATHERINE, { what: "landed", host: STOREFRONT, version: "v2.4.0" }]] },
  ]);
  const titles = [
    "Login fails on staging", "Export drops the last row", "Search ignores accents", "Avatar upload spins forever",
    "Invoice totals round the wrong way", "Date picker starts on Sunday", "Report PDF cuts the footer", "Password reset mail is late", "Filters reset on back",
  ];
  const many = await scenario(ADA, titles.map((title, i) => ({
    id: 12 + i,
    title,
    project: i >= 4 ? 2 : 1,
    lane: i % 4 === 0 ? "Validating" : "In progress",
    mark: i % 4 === 0 ? "check" : null,
    reporter: i % 3 === 0 ? GRACE : ADA,
    events: i % 3 === 0 ? [[GRACE, { what: "created", body: "New" }]] : i % 4 === 0 ? [[KATHERINE, { what: "move", to: "Validating" }]] : [[GRACE, { what: "comment", body: "A note" }], [KATHERINE, { what: "comment", body: "Another note" }]],
  })));
  for (const [name, mail] of [["one", one], ["few", few], ["many", many]]) {
    writeFileSync(join(out, `${name}.html`), mail.html.replace(/https:\/\/p99\.example\.com\/_p99\/mail\?i=[^"]+/g, "shot.png"));
    writeFileSync(join(out, `${name}.txt`), `Subject: ${mail.subject}\n\n${mail.text}`);
  }
});

test("a queued mail never reaches someone revoked, regranted away or whose card left their projects before it went", async () => {
  const w = world();
  setOn(w.s, GRACE, KATHERINE, MARY);
  card(w.s, 12, { title: "Login fails on staging", assignee: KATHERINE });
  card(w.s, 13, { title: "The total is wrong", assignee: KATHERINE });
  await act(w, ADA, 12, { what: "comment", body: "Looking." }, at("2026-11-27T09:00:00Z"));
  await act(w, ADA, 13, { what: "comment", body: "Secret figures." }, at("2026-11-27T09:00:00Z"));
  w.s.raw.prepare("UPDATE codes SET revoked_at = 'x' WHERE email = ?").run(GRACE);
  w.s.raw.exec("UPDATE items SET project_id = 2, host = NULL WHERE id = 13");
  const mails = await deliver(w, at("2026-11-27T09:30:00Z"));
  assert.deepEqual(mails.map((m) => m.to[0]), [KATHERINE]);
  assert.match(mails[0].text, /Login fails on staging/);
  assert.doesNotMatch(mails[0].text + mails[0].html + mails[0].subject, /The total is wrong|Secret figures/);

  await act(w, ADA, 12, { what: "comment", body: "More." }, at("2026-11-27T12:00:00Z"));
  w.s.raw.prepare("UPDATE codes SET grant_json = '{\"projects\":[]}' WHERE email = ?").run(KATHERINE);
  assert.deepEqual(await deliver(w, at("2026-11-27T14:00:00Z")), []);
});

test("an internal note queued for an Owner who is no longer one is not mailed", async () => {
  const w = world();
  setOn(w.s, MARY);
  card(w.s, 14, { title: "Notes stay inside", host: ABBEY, project: 2, assignee: MARY });
  await act(w, ADA, 14, { what: "comment", body: "Owners only." }, at("2026-11-27T09:00:00Z"), true);
  w.s.raw.prepare("UPDATE codes SET role = 'viewer' WHERE email = ?").run(MARY);
  assert.deepEqual(await deliver(w, at("2026-11-27T09:30:00Z")), []);
});

test("a linked space's mail links each card on the shared board and in the app, never on the space's own Worker host", async () => {
  const spaces = [
    { SPACE: "acme", HANDLE: "acme", DOOR: "https://p99.pitomd.com", APP_HOST: "p99.acme.example.com", PROFILES_KEY: "k" },
    { SPACE: "abbey", APP_HOST: "p99.abbey.example.com", PROFILES_KEY: "k" },
    { SPACE: "ini", HANDLE: "initech", DOOR: "https://p99.pitomd.com/", APP_HOST: "p99.initech.example.com", PROFILES_KEY: "k" },
  ];
  for (const space of spaces) {
    const handle = space.HANDLE || space.SPACE;
    for (const n of [1, 3, 7]) {
      const w = world();
      Object.assign(w.env, space);
      setOn(w.s, GRACE);
      const t = at("2026-11-27T09:00:00Z");
      const keys = [];
      for (let i = 0; i < n; i += 1) {
        card(w.s, 40 + i, { title: `Card number ${40 + i}` });
        keys.push(`BUG-${40 + i}`);
        await act(w, ADA, 40 + i, { what: "comment", body: "@grace have a look" }, t + i * MIN);
      }
      const [mail] = await deliver(w, t + 30 * MIN);
      for (const key of keys) {
        const web = `https://p99.pitomd.com/${handle}/${key}`;
        const app = `p99://card/${handle}/${key}`;
        assert.ok(mail.text.includes(web) && mail.text.includes(app), `${handle} ${n}: ${mail.text}`);
        assert.ok(mail.html.includes(`href="${web}"`) && mail.html.includes(`href="${app}"`), `${handle} ${n}`);
      }
      const cardLinks = [...mail.html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((href) => keys.some((k) => href.includes(k)));
      assert.ok(cardLinks.length >= 2 * n);
      for (const href of cardLinks) assert.ok(href.startsWith("https://p99.pitomd.com/") || href.startsWith("p99://card/"), href);
      assert.equal(mail.text.includes(`//${space.APP_HOST}/BUG-`) || mail.text.includes("/_p99/open"), false, mail.text);
    }
  }
});

test("a flag mails only the Owners who reach the card, never the one who wrote it, and names the reason", async () => {
  const w = world();
  setOn(w.s, ADA, GRACE, MARY);
  card(w.s, 12, { title: "Login fails on staging", reporter: GRACE });
  await act(w, KATHERINE, 12, { what: "report", comment: 5, reason: "spam" }, at("2026-11-27T09:00:00Z"));
  assert.deepEqual(w.s.raw.prepare("SELECT email FROM digest_events").all().map((r) => r.email), [ADA], "Grace filed it and Mary owns another project: only Ada hears");
  const [mail] = await deliver(w, at("2026-11-27T09:30:00Z"));
  assert.equal(mail.subject, "Katherine flagged a comment on BUG-12 (Spam): Login fails on staging");
  assert.match(mail.text, /Katherine flagged a comment on it \(Spam\)/);
  await act(w, KATHERINE, 12, { what: "report", comment: null, reason: "abuse" }, at("2026-11-28T09:00:00Z"));
  await act(w, KATHERINE, 12, { what: "comment", body: "Sorry, wrong card." }, at("2026-11-28T09:01:00Z"));
  const mails = await deliver(w, at("2026-11-28T09:31:00Z"));
  assert.deepEqual(mails.map((m) => [m.to[0], m.subject]).sort(), [
    [ADA, "Katherine flagged BUG-12 (Abuse or harassment): Login fails on staging"],
    [GRACE, "Katherine commented on BUG-12: Login fails on staging"],
  ]);
});

test("no digest line reaches a person from someone they blocked", async () => {
  const w = world();
  setOn(w.s, ADA, GRACE);
  card(w.s, 13, { title: "Export is empty", reporter: ADA, assignee: GRACE });
  w.s.raw.prepare("INSERT INTO blocks (email, blocked, at) VALUES (?, ?, 'x')").run(ADA, KATHERINE);
  await act(w, KATHERINE, 13, { what: "comment", body: "Spam spam." }, at("2026-11-27T09:00:00Z"));
  assert.deepEqual(w.s.raw.prepare("SELECT email FROM digest_events").all().map((r) => r.email), [GRACE]);
  await act(w, GRACE, 13, { what: "comment", body: "Real news." }, at("2026-11-27T09:05:00Z"));
  assert.deepEqual(w.s.raw.prepare("SELECT email FROM digest_events ORDER BY id").all().map((r) => r.email), [GRACE, ADA]);
});

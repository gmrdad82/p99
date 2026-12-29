import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, randomUUID } from "node:crypto";
import { forgetSpent, later, realTime, world, worker } from "./connector-world.mjs";
import { waitingListStatement } from "../src/cards-read.js";
import { waitersNow } from "../src/waiters.js";
import { EVERYWHERE } from "../src/grants.js";
import { laneId } from "./waiting.mjs";

const APNS = { APNS_KEY: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "KEYID12345", APNS_TEAM_ID: "TEAM123456" };
const FCM = { FCM_KEY: generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({ type: "pkcs8", format: "pem" }), FCM_PROJECT_ID: "p99-example", FCM_CLIENT_EMAIL: "push@p99-example.iam.gserviceaccount.com" };
const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const EDSGER = { email: "edsger@example.com", name: "Edsger Dijkstra" };
const claudeOf = (who) => ({ ...who, agent: true, via: "claude" });
const codexOf = (who) => ({ ...who, agent: true, via: "codex" });
const PHONES = { ada: "a", grace: "b", edsger: "c" };
const phone = (who) => `f${PHONES[who]}Xy-_:APA91b${PHONES[who].repeat(140)}`;
const TABLET = "7".repeat(64);
const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

globalThis.FixedLengthStream ??= class extends TransformStream {
  constructor() {
    super({}, { highWaterMark: 64 }, { highWaterMark: 64 });
  }
};

const real = { fetch: globalThis.fetch, log: console.log };
beforeEach(() => {
  console.log = () => {};
});
afterEach(() => {
  globalThis.fetch = real.fetch;
  console.log = real.log;
  realTime();
  forgetSpent();
});

async function stage() {
  const w = await world({ more: { ...APNS, ...FCM } });
  const sent = [];
  globalThis.fetch = async (url, init) => {
    const at = String(url);
    if (at.includes("oauth2.googleapis.com")) return Response.json({ access_token: "ya29.1", expires_in: 3600 });
    if (at.includes("fcm.googleapis.com")) {
      const { token, data } = JSON.parse(init.body).message;
      sent.push({ to: Object.keys(PHONES).find((who) => phone(who) === token), on: "android", ...data });
      return Response.json({ name: "projects/p99-example/messages/1" });
    }
    if (at.includes("push.apple.com")) {
      const body = JSON.parse(init.body);
      sent.push({ to: "ada", on: "ios", ...body, body: body.aps.alert?.body, badge: String(body.aps.badge) });
      return new Response("", { status: 200 });
    }
    throw new Error(`asked ${at}`);
  };
  const device = (email, platform, token, environment) => w.db.prepare("INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?, ?, ?, ?, 'com.pitomd.p99', '', ?, ?)").run(email, platform, token, environment, new Date().toISOString(), new Date().toISOString());
  for (const who of Object.keys(PHONES)) device(w.email(who), "android", phone(who), "production");
  const s = { w, sent, tablet: () => device(ADA.email, "ios", TABLET, "sandbox") };
  s.ask = async (method, path, body, actor = GRACE) => {
    const done = await w.signed(method, `/_p99/v1${path}`, { body, actor });
    assert.ok(done.status < 300 || done.json?.error === "stopped", `${method} ${path}: ${JSON.stringify(done.json)}`);
    return done.json;
  };
  s.file = async (title, actor = GRACE, more = {}) => (await s.ask("POST", "/cards", { client_uid: randomUUID(), project: "Checkout", title, body: "", kind: "bug", ...more }, actor)).card.key;
  s.say = async (key, body, actor = GRACE, more = {}) => (await s.ask("POST", `/cards/${key}/comments`, { client_uid: randomUUID(), body, ...more }, actor)).comment;
  s.edit = (key, body, actor = GRACE) => s.ask("PATCH", `/issues/${key}`, body, actor);
  s.move = (key, status, actor = GRACE, more = {}) => s.ask("POST", `/cards/${key}/status`, { status, ...more }, actor);
  s.told = async (act) => {
    sent.length = 0;
    await act();
    return sent.map((m) => [m.to, m.type === "read" ? "gone" : m.body]).sort();
  };
  s.list = async (actor = ADA) => (await s.ask("GET", "/cards/waiting", undefined, actor)).cards.map((c) => c.key);
  return s;
}

test("a mention and a reply tell the person they are for and nobody else", async () => {
  const s = await stage();
  const key = await s.file("Totals");
  assert.deepEqual(await s.told(() => s.say(key, "@ada can you look?")), [["ada", "Grace mentioned you: @ada can you look?"]]);
  const [m] = s.sent;
  assert.deepEqual([m.kind, m.channel, m.tag, m.key, m.link, m.badge], ["mention", "mentions", `example/${key}`, key, `p99://card/example/${key}`, "1"]);
  assert.match(m.at, /^\d{13}$/);
  const asked = await s.say(key, "What broke?", ADA);
  assert.deepEqual(await s.told(() => s.say(key, "The total.", GRACE, { parent: asked.id })), [["ada", "Grace replied to you: The total."]]);
  assert.equal(s.sent[0].kind, "reply");
});

test("a mention of two people tells both, each with their own count, and one's answer leaves the other's notification", async () => {
  const s = await stage();
  const key = await s.file("Totals", EDSGER);
  const other = await s.file("Other");
  await s.say(other, "@ada first");
  assert.deepEqual(await s.told(() => s.say(key, "@ada @grace please", EDSGER)), [["ada", "Edsger mentioned you: @ada @grace please"], ["grace", "Edsger mentioned you: @ada @grace please"]]);
  assert.deepEqual(s.sent.map((m) => [m.to, m.badge]).sort(), [["ada", "2"], ["grace", "1"]]);
  assert.deepEqual(await s.told(() => s.say(key, "On it.", ADA)), [["ada", "gone"]]);
  assert.deepEqual(await s.list(GRACE), [key]);
});

test("a question put by the person's own agent tells the person with its words; repeated it stays silent, a second question tells again", async () => {
  const s = await stage();
  const key = await s.file("Export", ADA);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/ask`, { text: "May I add --csv?" }, claudeOf(ADA))), [["ada", "Ada ✻ asks you: May I add --csv?"]]);
  assert.deepEqual([s.sent[0].kind, s.sent[0].agent], ["mention", "claude"]);
  later(1000);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/ask`, { text: "May I add --csv?" }, claudeOf(ADA))), []);
  later(1000);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/ask`, { text: "Or --tsv?" }, claudeOf(ADA))), [["ada", "Ada ✻ asks you: Or --tsv?"]]);
  assert.deepEqual(await s.told(() => s.say(key, "@ada see the file", GRACE)), [["ada", "Grace mentioned you: @ada see the file"]]);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/ask`, { text: "Or both?" }, codexOf(ADA))), [["ada", "Ada ⬡ Codex asks you: Or both?"]]);
});

test("an answer takes the notification away on every device of the person", async () => {
  const s = await stage();
  s.tablet();
  const key = await s.file("Export", ADA);
  const other = await s.file("Other");
  await s.say(other, "@ada later");
  assert.equal((await s.told(() => s.ask("POST", `/cards/${key}/ask`, { text: "Ship it?" }, claudeOf(ADA)))).length, 2);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/answer`, { go: true }, ADA)), [["ada", "gone"], ["ada", "gone"]]);
  assert.deepEqual(s.sent.map((m) => [m.on, m.tag, m.badge]).sort(), [["android", `example/${key}`, "1"], ["ios", `example/${key}`, "1"]]);
  const ios = s.sent.find((m) => m.on === "ios");
  assert.deepEqual([ios.aps["content-available"], ios.aps.alert, typeof ios.at], [1, undefined, "number"]);
});

test("a question an agent takes back takes the notification with it", async () => {
  const s = await stage();
  const key = await s.file("Export", ADA);
  await s.ask("POST", `/cards/${key}/ask`, { text: "Ship it?" }, claudeOf(ADA));
  const shown = await s.ask("GET", `/cards/${key}`, undefined, claudeOf(ADA));
  const at = s.w.one("SELECT at FROM mentions WHERE reason = 'ask'").at;
  assert.ok(shown);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/ask/done`, { asked: at, done: "You said yes in the chat." }, claudeOf(ADA))), [["ada", "gone"]]);
});

test("a plan two agents agreed on tells the person it waits for their go, and their go takes it away", async () => {
  const s = await stage();
  const key = await s.file("Export", ADA);
  const [claude, codex] = [claudeOf(ADA), codexOf(ADA)];
  assert.deepEqual(await s.told(async () => {
    await s.ask("POST", `/cards/${key}/settle`, { with: "codex" }, claude);
    await s.ask("POST", `/cards/${key}/turns`, { client_uid: randomUUID(), body: "Add --csv.", to: "codex" }, claude);
  }), []);
  const plan = s.w.one("SELECT id, revision FROM comments ORDER BY id DESC LIMIT 1");
  const told = await s.told(() => s.ask("POST", `/cards/${key}/agree`, { comment: plan.id, revision: plan.revision }, codex));
  assert.equal(told.length, 1);
  assert.match(told[0][1], /^Ada ⬡ Codex asks you: .*Add --csv\./s);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/answer`, { go: true }, ADA)), [["ada", "gone"]]);
});

test("Validating tells the one whose yes or no it waits for: moved in by another or by their own agent, not by their own hand", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA);
  assert.deepEqual(await s.told(() => s.move(key, "in-progress")), []);
  assert.deepEqual(await s.told(() => s.move(key, "validating", GRACE, { note: "Works on both phones.", client_uid: randomUUID() })), [["ada", "Grace moved it from In progress to Validating: Works on both phones."]]);
  assert.deepEqual(await s.told(() => s.edit(key, { mark: "check" }, ADA)), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.edit(key, { mark: null })), [["ada", "Grace cleared the mark"]]);
  assert.deepEqual(await s.told(() => s.move(key, "in-progress")), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.move(key, "validating", claudeOf(ADA))), [["ada", "Ada ✻ moved it from In progress to Validating"]]);
  await s.move(key, "in-progress");
  assert.deepEqual(await s.told(() => s.move(key, "validating", ADA)), []);
  assert.deepEqual(await s.list(), [key]);
});

test("a card assigned while it is in Validating tells its new person and takes the old one's notification away", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA);
  await s.move(key, "validating");
  assert.deepEqual(await s.told(() => s.edit(key, { assignee: "edsger" })), [["ada", "gone"], ["edsger", "Grace assigned it to you in Validating"]]);
  assert.equal(s.sent.find((m) => m.to === "edsger").kind, "assigned");
});

test("the board's own moves, one card or many, tell and take away by the same rule", async () => {
  const s = await stage();
  const keys = [await s.file("One", ADA), await s.file("Two", ADA), await s.file("Three", GRACE)];
  assert.deepEqual(await s.told(() => s.ask("POST", "/move", { keys, lane: "validating" })), [["ada", "Grace moved it from New to Validating"], ["ada", "Grace moved it from New to Validating"]]);
  assert.deepEqual(await s.told(() => s.ask("POST", "/move", { key: keys[0], from: "Validating", to: "Planned" })), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.edit(keys[1], { status: "abandoned" })), [["ada", "gone"]]);
});

test("a due day tells once, when it is set for tomorrow or sooner or when the day before it begins, and clearing it takes that away", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA);
  assert.deepEqual(await s.told(() => s.edit(key, { due: day(5) })), []);
  assert.deepEqual(await s.told(() => s.edit(key, { due: "tomorrow" })), [["ada", "Grace set it due tomorrow"]]);
  assert.equal(s.sent[0].kind, "due");
  assert.deepEqual(await s.told(() => s.edit(key, { due: "today" })), []);
  assert.deepEqual(await s.told(() => s.edit(key, { due: null })), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.edit(key, { due: "tomorrow" }, ADA)), []);
  await s.edit(key, { due: null });
  await s.edit(key, { due: day(3) });
  await s.edit(key, { due: "tomorrow", assignee: "edsger" });
  assert.deepEqual(s.sent.filter((m) => m.to === "edsger").map((m) => m.body), ["Grace set it due tomorrow"]);
});

async function midnight(s, days) {
  const at = Date.parse(`${day(days)}T00:03:00.000Z`);
  later(at - Date.now());
  const waits = [];
  worker.scheduled({ cron: "*/15 * * * *", scheduledTime: at }, s.w.env, { waitUntil: (job) => waits.push(job) });
  await Promise.all(waits);
}

test("the turn of the day tells a card due tomorrow once, not again the next day, and leaves a dismissed or already waiting card alone", async () => {
  const s = await stage();
  const due = day(4);
  const [plain, dismissed, asked, archived] = [await s.file("Plain", ADA), await s.file("Dismissed", ADA), await s.file("Asked", ADA), await s.file("Shelved", ADA, { project: "Catalog" })];
  for (const key of [plain, dismissed, asked, archived]) await s.edit(key, { due });
  await s.ask("POST", `/cards/${dismissed}/dismiss`, undefined, ADA);
  await s.say(asked, "@ada look");
  s.w.db.prepare("UPDATE projects SET archived_at = ? WHERE id = 2").run(new Date().toISOString());
  assert.deepEqual(await s.told(() => midnight(s, 2)), []);
  assert.deepEqual(await s.told(() => midnight(s, 1)), [["ada", "Due tomorrow"]]);
  assert.deepEqual([s.sent[0].key, s.sent[0].kind, s.sent[0].read_url], [plain, "due", "https://board.example.com/_p99/push/read"]);
  assert.deepEqual(["who", "initials", "face"].filter((name) => name in s.sent[0]), [], "nobody did it, so it has no sender");
  assert.deepEqual(await s.told(() => midnight(s, 1)), []);
});

test("nothing else tells anyone: plain comments, reactions, moves, edits, files, far due days, marks, assignments, pins and new cards", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA);
  await s.say(key, "I was here.", EDSGER);
  const note = await s.say(key, "The sum is off.", ADA);
  await s.ask("PUT", `/cards/${key}/pin`, undefined, ADA);
  const acts = {
    "a plain comment": () => s.say(key, "Looking."),
    "a reaction": () => s.ask("PUT", `/issues/${key}/comments/${note.id}/reactions/${encodeURIComponent("👍")}`, undefined, GRACE),
    "a move": () => s.move(key, "planned"),
    "a rename": () => s.edit(key, { title: "Totals are off" }),
    "new details": () => s.edit(key, { body: "See @ada and the receipt." }),
    "a far due day": () => s.edit(key, { due: day(9) }),
    "no due day": () => s.edit(key, { due: null }),
    "an assignment": () => s.edit(key, { assignee: "edsger" }),
    "no assignee": () => s.edit(key, { assignee: null }),
    "a file": async () => assert.equal((await s.w.bytes("PUT", `/_p99/v1/issues/${key}/attachments/${randomUUID()}?role=file&name=a.txt`, Buffer.from("sum"), "text/plain", GRACE)).status, 201),
    "a link": () => s.ask("POST", `/cards/${key}/links`, { ref: "v1.2.3" }),
    "a note of work": () => s.ask("POST", `/cards/${key}/handling`, { state: "working" }, claudeOf(ADA)),
    "a new card that names someone": () => s.file("New one", GRACE, { body: "please look, @ada" }),
    "done": () => s.move(key, "done"),
    "a mark": () => s.edit(key, { mark: "cross", note: "No.", client_uid: randomUUID() }),
  };
  for (const [what, act] of Object.entries(acts)) assert.deepEqual(await s.told(act), [], what);
});

test("on a card that already waits everything but a new question, mention or reply stays silent", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA);
  await s.say(key, "@ada first");
  for (const act of [() => s.say(key, "More."), () => s.move(key, "planned"), () => s.edit(key, { due: "tomorrow" }), () => s.move(key, "validating"), () => s.edit(key, { title: "Totals again" })]) assert.deepEqual(await s.told(act), []);
  assert.deepEqual(await s.told(() => s.say(key, "@ada second")), [["ada", "Grace mentioned you: @ada second"]]);
  assert.equal(s.sent[0].tag, `example/${key}`);
});

test("a dismissed card is taken away on every device, stays silent through repeats and quiet changes, and a new question tells again", async () => {
  const s = await stage();
  s.tablet();
  const key = await s.file("Export", ADA);
  await s.ask("POST", `/cards/${key}/ask`, { text: "Ship it?" }, claudeOf(ADA));
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/dismiss`, undefined, ADA)), [["ada", "gone"], ["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.ask("POST", `/cards/${key}/dismiss`, undefined, ADA)), []);
  const shown = async (act) => (await s.told(act)).filter(([, body]) => body !== "gone");
  assert.deepEqual(await shown(() => s.say(key, "Still here.")), []);
  assert.deepEqual(await shown(() => s.edit(key, { title: "Export again" })), []);
  assert.deepEqual(await shown(() => s.move(key, "in-progress")), [], "a card a move puts back on the list only counts again");
  assert.deepEqual(await s.list(), [key]);
  await s.ask("POST", `/cards/${key}/dismiss`, undefined, ADA);
  assert.deepEqual(await shown(() => s.ask("DELETE", `/cards/${key}/dismiss`, undefined, ADA)), []);
  await s.ask("POST", `/cards/${key}/dismiss`, undefined, ADA);
  later(1000);
  assert.deepEqual(await shown(() => s.ask("POST", `/cards/${key}/ask`, { text: "And now?" }, claudeOf(ADA))), [["ada", "Ada ✻ asks you: And now?"], ["ada", "Ada ✻ asks you: And now?"]]);
});

test("opening a card takes a mention's notification away everywhere, an agent reading it does not, and a question stays until it is answered", async () => {
  const s = await stage();
  const key = await s.file("Totals");
  await s.say(key, "@ada look");
  assert.deepEqual(await s.told(() => s.ask("GET", `/issues/${key}`, undefined, claudeOf(ADA))), []);
  assert.deepEqual(await s.told(() => s.ask("GET", `/issues/${key}`, undefined, ADA)), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.ask("GET", `/issues/${key}`, undefined, ADA)), []);
  await s.ask("POST", `/cards/${key}/ask`, { text: "Ship it?" }, claudeOf(ADA));
  assert.deepEqual(await s.told(() => s.ask("GET", `/issues/${key}`, undefined, ADA)), []);
  await s.move(key, "validating", EDSGER);
  await s.say(key, "@edsger look");
  await s.edit(key, { assignee: "edsger" });
  assert.deepEqual(await s.told(() => s.ask("GET", `/issues/${key}`, undefined, EDSGER)), [], "it still waits for Edsger's yes or no");
});

test("a card deleted or merged away is taken off the phones it waited on", async () => {
  const s = await stage();
  const [gone, dup, into] = [await s.file("Gone", ADA), await s.file("Again", ADA), await s.file("Kept", ADA)];
  for (const key of [gone, dup]) await s.move(key, "validating");
  assert.deepEqual(await s.told(() => s.ask("DELETE", `/issues/${gone}`, undefined, ADA)), [["ada", "gone"]]);
  assert.deepEqual(await s.told(() => s.ask("POST", "/merge", { items: [dup], into }, GRACE)), [["ada", "gone"]]);
});

test("what the person does by hand moves the count on an iPhone and shows nothing", async () => {
  const s = await stage();
  s.tablet();
  const key = await s.file("Totals", ADA);
  assert.deepEqual(await s.told(() => s.move(key, "validating", ADA)), [["ada", "gone"]]);
  assert.deepEqual(s.sent.map((m) => [m.on, m.badge, m.aps.alert]), [["ios", "1", undefined]]);
});

test("a card outside a person's projects never reaches their phone", async () => {
  const s = await stage();
  const key = await s.file("Totals", ADA, { project: "Catalog" });
  assert.deepEqual(await s.told(() => s.say(key, "@edsger @ada look")), [["ada", "Grace mentioned you: @edsger @ada look"]]);
});

test("every message carries when its state was read, so a later state always has the later time", async () => {
  const s = await stage();
  const key = await s.file("Totals");
  await s.told(() => s.say(key, "@ada look"));
  const shown = Number(s.sent[0].at);
  later(5000);
  await s.told(() => s.say(key, "Never mind.", ADA));
  assert.equal(s.sent[0].type, "read");
  assert.ok(Number(s.sent[0].at) > shown);
});

test("who a card waits for is the same on the phone and on the Waiting list", async () => {
  const s = await stage();
  const lanes = ["New", "In progress", "Validating", "Releasing", "Done"].map((name) => laneId(s.w.db, name));
  const people = [ADA.email, GRACE.email, EDSGER.email];
  const now = new Date().toISOString();
  const add = s.w.db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id, assignee, mark, due, resolution)
    VALUES (?, ?, 'bug', ?, ?, 't', '', '', '', '', ?, '', '{}', '{}', '[]', '', ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const ids = [];
  for (let n = 0; n < 240; n++) {
    const id = 500 + n;
    ids.push(id);
    const lane = lanes[n % 5];
    add.run(id, `u${id}`, lane, n % 5 === 4 ? 0 : 1, people[n % 3], now, now, now, now, n % 7 === 0 ? 2 : 1, n % 4 === 0 ? people[(n + 1) % 3] : null, n % 5 === 2 && n % 6 === 0 ? "check" : null, n % 8 === 0 ? day(n % 11) : null, n % 5 === 4 ? "fixed" : null);
    if (n % 9 === 0) s.w.db.prepare("INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, 0, ?, ?)").run(people[(n + 2) % 3], id, now, ["mention", "reply", "ask"][n % 3]);
    if (n % 10 === 0) s.w.db.prepare("INSERT INTO seen (email, item_id, at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING").run(people[n % 3], id, now);
  }
  s.w.db.prepare("UPDATE projects SET archived_at = ? WHERE id = 2").run(now);
  const waits = (await waitersNow(s.w.env.DB, ids)).filter((x) => !x.seen);
  assert.ok(waits.length > 60);
  for (const email of people) {
    const { results } = await waitingListStatement({ env: s.w.env, actor: { email }, reach: EVERYWHERE, browser: true, now }).all();
    const listed = results.filter((r) => r.why !== "pinned").map((r) => r.id).sort((a, b) => a - b);
    assert.deepEqual(waits.filter((x) => x.email === email).map((x) => x.id).sort((a, b) => a - b), listed, email);
  }
});

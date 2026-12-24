import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { OWNER_ONLY, VIEWER_REFUSED } from "../src/kit.js";
import { K, SECOND, forgetSpent, later, realTime, world } from "./connector-world.mjs";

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

const READ_ONLY = "You can read cards and comment on them. Only an Editor or an Owner can change a card.";

async function stage() {
  const w = await world();
  const cookies = {};
  w.as = async (who, method, path, body) => {
    cookies[who] ??= (await w.boardSignIn(who, w.digits(who))).cookie;
    return w.board(method, path, cookies[who], body);
  };
  w.file = async (project, title) => {
    const done = await w.signed("POST", "/_p99/v1/cards", { body: { client_uid: randomUUID(), project, title, body: "", kind: "bug" } });
    assert.equal(done.status, 201);
    return done.json.card.key;
  };
  w.invite = async (from, who, role, projects) => {
    const done = await w.as(from, "POST", "/codes", { name: who, email: w.email(who), role, grant: { projects }, client_uid: randomUUID() });
    assert.equal(done.status, 201, done.text);
    return done.json.code.id;
  };
  w.sees = async (who) => (await w.as(who, "GET", "/projects")).json.projects.map((p) => p.name);
  w.rows = () => JSON.stringify(["items", "comments", "events", "projects", "labels", "attachments"].map((t) => w.all(`SELECT * FROM ${t}`)).concat(w.all("SELECT id, email, role, grant_json, revoked_at FROM codes")));
  await w.file("Checkout", "In Checkout");
  await w.file("Catalog", "In Catalog");
  return w;
}

async function use(v, name, given = {}) {
  const { result } = (await v.call(name, given)).json;
  return result.isError ? { refused: result.content[0].text } : JSON.parse(result.content[0].text);
}

test("an invite by an Owner of one project takes no other project from anyone, on the board or through an assistant", async () => {
  const w = await stage();
  const open = {};
  for (const who of ["grace", "alan", "ada"]) open[who] = await w.connect(who);
  later(31 * SECOND);
  const listed = async (who) => (await use(open[who], "list_projects")).projects.map((p) => p.name);
  for (const who of ["grace", "alan", "ada"]) assert.deepEqual([await w.sees(who), await listed(who)], [["Catalog", "Checkout"], ["Catalog", "Checkout"]], who);
  later(31 * SECOND);
  const made = [await w.invite("barbara", "grace", "owner", ["Checkout"]), await w.invite("barbara", "alan", "editor", ["Checkout"]), await w.invite("barbara", "ada", "viewer", ["Checkout"])];
  for (const who of ["grace", "alan", "ada"]) {
    assert.deepEqual([await w.sees(who), await listed(who)], [["Catalog", "Checkout"], ["Catalog", "Checkout"]], who);
    assert.equal((await w.as(who, "GET", "/cards/BUG-2")).status, 200, who);
    assert.equal((await use(open[who], "list_cards")).cards.length, 2, who);
    assert.deepEqual((await w.as(who, "GET", "/me")).json.projects, ["Catalog", "Checkout"], who);
    const fresh = await use(await w.connect(who, { client: "chatgpt" }), "list_projects");
    assert.equal(fresh.projects.length, 2, who);
  }
  assert.equal((await w.as("grace", "PATCH", "/issues/2", { title: "Still an Editor there" })).status, 200);
  assert.equal((await w.as("ada", "PATCH", "/issues/1", { title: "Still an Owner here" })).status, 200);
  for (const id of made) assert.equal((await w.as("barbara", "DELETE", `/codes/${id}`)).status, 200);
  assert.deepEqual([await w.sees("grace"), await w.sees("alan")], [["Catalog", "Checkout"], ["Catalog", "Checkout"]]);
  assert.equal((await w.as("grace", "DELETE", "/issues/1")).status, 403);
});

test("when the code that did not sign in is revoked, a live connection reads and changes nothing more of its project", async () => {
  const w = await stage();
  const second = await w.invite("ada", "edsger", "editor", ["Catalog"]);
  const v = await w.connect("edsger");
  const signedIn = w.one("SELECT code_id FROM connections").code_id;
  assert.notEqual(signedIn, second);
  const key = "example/BUG-2";
  const names = async (tool, field) => (await use(v, tool))[field].map((x) => x.name ?? x.key);
  assert.deepEqual([await names("list_projects", "projects"), (await names("list_cards", "cards")).sort()], [["Catalog", "Checkout"], ["example/BUG-1", key]]);
  assert.equal((await use(v, "move_card", { key, lane: "validating" })).lane, "validating");
  assert.equal((await w.as("ada", "POST", `/codes/${second}/revoke`)).status, 200);
  const before = w.rows();
  assert.deepEqual([await names("list_projects", "projects"), await names("list_cards", "cards")], [["Checkout"], ["example/BUG-1"]]);
  assert.deepEqual((await use(v, "search_cards", { text: "Catalog", state: "any" })).cards, []);
  for (const [name, given] of [["read_card", {}], ["comment_on_card", { text: "x" }], ["move_card", { lane: "planned" }], ["assign_card", { person: "me" }], ["mark_card", { mark: "check" }]]) {
    assert.equal((await use(v, name, { key, ...given })).refused, `${key} is not on this board. It may have been deleted or merged.`, name);
  }
  assert.match((await use(v, "create_card", { project: "Catalog", title: "x" })).refused, /Catalog/);
  assert.equal(w.rows(), before);
  assert.equal((await use(v, "move_card", { key: "example/BUG-1", lane: "planned" })).lane, "planned", "the other project stays");
});

test("someone who views the space and edits one project changes that project's cards and no other's, by every way there is", async () => {
  const w = await stage();
  await w.invite("barbara", "alan", "editor", ["Checkout"]);
  const refused = async (method, path, body, said = VIEWER_REFUSED) => {
    const before = w.rows();
    const done = await w.as("alan", method, path, body);
    assert.deepEqual([done.status, done.json?.message], [403, said], `${method} ${path} ${JSON.stringify(body)}`);
    assert.equal(w.rows(), before, `${method} ${path}`);
  };
  const fine = async (method, path, body, status = 200) => {
    const done = await w.as("alan", method, path, body);
    assert.equal(done.status, status, `${method} ${path}: ${done.text}`);
    return done.json;
  };
  const card = (project) => ({ client_uid: randomUUID(), project, title: "New", body: "", kind: "bug" });
  await refused("POST", "/cards", card("Catalog"));
  await refused("PATCH", "/issues/2", { title: "x" });
  await refused("PATCH", "/issues/2", { assignee: "me" });
  await refused("PATCH", "/issues/2", { project: "Checkout" });
  await refused("PATCH", "/issues/1", { project: "Catalog" });
  await refused("POST", "/cards/2/status", { status: "planned" });
  await refused("POST", "/cards/2/links", { ref: "shop#1" });
  await refused("POST", "/move", { key: "BUG-2", from: "New", to: "Planned" });
  await refused("POST", "/merge", { into: "BUG-1", items: ["BUG-2"] });
  await refused("POST", "/merge", { into: "BUG-2", items: ["BUG-1"] });
  await refused("POST", "/issues/2/comments", { client_uid: randomUUID(), body: "x", internal: true });
  await refused("PUT", `/issues/2/attachments/${randomUUID()}?name=a.txt&role=file`, "x");
  await refused("DELETE", "/issues/2", undefined, OWNER_ONLY);
  await refused("POST", "/projects", { name: "Mine" });
  const many = await fine("POST", "/move", { keys: ["BUG-1", "BUG-2"], lane: "Planned" });
  assert.deepEqual(many.cards.map((c) => [c.key, c.error]), [["BUG-1", undefined], ["BUG-2", VIEWER_REFUSED]]);
  assert.deepEqual([(await fine("GET", "/issues/1")).issue.editable, (await fine("GET", "/issues/2")).issue.editable], [true, false]);
  await fine("POST", "/cards", card("Checkout"), 201);
  await fine("PATCH", "/issues/1", { title: "Changed" });
  await fine("POST", "/cards/1/status", { status: "validating", note: "Ready.", client_uid: randomUUID() });
  await fine("POST", "/cards/1/links", { ref: "shop#1" }, 201);
  await fine("POST", "/issues/2/comments", { client_uid: randomUUID(), body: "A Viewer comments." }, 201);
  later(31 * SECOND);
  const v = await w.connect("alan");
  const before = w.rows();
  const writes = () => w.one("SELECT writes FROM connections ORDER BY id DESC LIMIT 1").writes;
  for (const [name, given] of [["create_card", { project: "Catalog", title: "x" }], ["move_card", { lane: "planned" }], ["move_card", { lane: "new", comment: "x" }], ["assign_card", { person: "me" }], ["mark_card", { mark: "check" }]]) {
    assert.equal((await use(v, name, name === "create_card" ? given : { key: "example/BUG-2", ...given })).refused, READ_ONLY, name);
  }
  assert.equal(w.rows(), before);
  assert.equal(writes(), 0, "a refusal is no change");
  assert.equal((await use(v, "move_card", { key: "example/BUG-1", lane: "planned" })).lane, "planned");
  assert.equal((await use(v, "create_card", { project: "Checkout", title: "x" })).project, "Checkout");
});

test("an Owner of one project who edits the space owns that project alone", async () => {
  const w = await stage();
  await w.invite("barbara", "grace", "owner", ["Checkout"]);
  const whole = w.one("SELECT id FROM codes WHERE email = 'grace@example.com' ORDER BY id").id;
  const ada = w.codeId("ada");
  const edsger = w.codeId("edsger");
  const refused = async (method, path, body, status, message) => {
    const before = w.rows();
    const done = await w.as("grace", method, path, body);
    assert.deepEqual([done.status, done.json.message], [status, message], `${method} ${path} ${JSON.stringify(body)}`);
    assert.equal(w.rows(), before, `${method} ${path}`);
  };
  await refused("DELETE", "/issues/2", undefined, 403, OWNER_ONLY);
  await refused("PATCH", "/projects/Catalog", { name: "Mine" }, 403, OWNER_ONLY);
  await refused("PATCH", "/projects/Catalog", { archived: true }, 403, OWNER_ONLY);
  await refused("DELETE", "/projects/Catalog", undefined, 403, OWNER_ONLY);
  for (const id of [whole, ada]) {
    await refused("PATCH", `/codes/${id}`, { role: "owner" }, 404, "no such code, or it is revoked");
    await refused("POST", `/codes/${id}/revoke`, undefined, 404, "no such code, or it is revoked");
    await refused("DELETE", `/codes/${id}`, undefined, 404, "no such code, or it is revoked");
    await refused("POST", `/codes/${id}/relink`, {}, 404, "no such code, or it is revoked");
  }
  const invite = (grant) => ({ name: "Mary", email: "mary@example.com", role: "editor", grant, client_uid: randomUUID() });
  await refused("POST", "/codes", invite({ space: true }), 403, "an Owner gives only the projects their own code grants");
  await refused("POST", "/codes", invite({ projects: ["Catalog"] }), 403, "an Owner gives only the projects their own code grants");
  await refused("PATCH", `/codes/${edsger}`, { grant: { projects: ["Checkout", "Catalog"] } }, 403, "an Owner gives only the projects their own code grants");
  const lane = w.one("SELECT id, name FROM labels WHERE name = 'Planned'");
  await refused("PATCH", `/labels/${lane.id}`, { name: "Later" }, 403, OWNER_ONLY);
  const payroll = { client_uid: randomUUID(), project: "Payroll", title: "x", body: "", kind: "bug" };
  await refused("POST", "/cards", payroll, 404, "no project is called Payroll");
  const team = (await w.as("grace", "GET", "/codes")).json;
  assert.deepEqual([team.space, team.projects], [false, ["Checkout"]]);
  assert.ok(team.codes.every((c) => JSON.stringify(c.grant) === '{"projects":["Checkout"]}'), JSON.stringify(team.codes));
  assert.equal((await w.as("grace", "GET", "/connections")).json.everyone, false);
  for (const id of [1, 2]) assert.equal((await w.as("grace", "POST", `/cards/${id}/status`, { status: "planned", note: "On it.", client_uid: `n-${id}` })).status, 200);
  assert.deepEqual(w.all("SELECT item_id, author_manager FROM comments ORDER BY item_id"), [{ item_id: 1, author_manager: 1 }, { item_id: 2, author_manager: 0 }], "a comment carries its writer's role on that card");
  assert.equal((await w.as("grace", "POST", "/projects", { name: "Till" })).status, 201, "an Editor of the space still makes a project");
  assert.equal((await w.as("grace", "PATCH", "/projects/Checkout", { archived: true })).status, 200);
  assert.equal((await w.as("grace", "PATCH", `/codes/${edsger}`, { role: "viewer" })).status, 200);
  assert.equal((await w.as("grace", "DELETE", "/issues/1")).status, 200);
});

test("someone whose role differs by project is said to have each role on its own projects, on the board, to an assistant and on the consent page", async () => {
  const w = await stage();
  const plain = (html) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  const told = async (who, name) => {
    const v = await w.connect(who);
    const listed = (await use(v, "list_people")).people.find((p) => p.username === name);
    later(16 * 60 * SECOND);
    const read = (await w.as(who, "GET", "/people")).json.people.find((p) => p.username === name);
    later(16 * 60 * SECOND);
    return { listed, read: [read.role, read.projects, read.roles] };
  };
  const consent = async (who) => {
    later(16 * 60 * SECOND);
    const v = w.visit({ client: "chatgpt" });
    await v.register();
    await v.open();
    return plain((await v.signIn(w.email(who), w.digits(who))).text);
  };
  assert.deepEqual(await told("ada", "alan"), { listed: { username: "alan", name: "Alan Turing", role: "viewer", projects: null }, read: ["viewer", null, undefined] });
  assert.equal((await w.as("alan", "GET", "/me")).json.roles, undefined);
  assert.match(await consent("alan"), /Alan Turing, alan@example\.com, Viewer The answer/);

  later(16 * 60 * SECOND);
  await w.invite("barbara", "alan", "owner", ["Checkout"]);
  const mixed = [{ role: "owner", projects: ["Checkout"] }, { role: "viewer", projects: null }];
  for (const who of ["ada", "alan", "barbara"]) assert.deepEqual(await told(who, "alan"), { listed: { username: "alan", name: "Alan Turing", roles: mixed }, read: ["owner", null, mixed] }, who);
  assert.deepEqual((await w.as("alan", "GET", "/me")).json.roles, mixed);
  const page = await consent("alan");
  assert.match(page, /alan@example\.com, Owner in Checkout, Viewer in every other project/);
  assert.match(page, /file, move, assign and mark cards in Checkout, and nowhere else/);

  later(16 * 60 * SECOND);
  await w.invite("barbara", "grace", "owner", ["Checkout"]);
  assert.deepEqual((await told("ada", "grace")).listed.roles, [{ role: "owner", projects: ["Checkout"] }, { role: "editor", projects: null }]);
  const edits = await consent("grace");
  assert.match(edits, /Owner in Checkout, Editor in every other project/);
  assert.match(edits, /file, move, assign and mark cards It can never/);

  later(16 * 60 * SECOND);
  await w.invite("ada", "edsger", "viewer", ["Catalog"]);
  assert.deepEqual(await told("ada", "edsger"), { listed: { username: "edsger", name: "Edsger Dijkstra", roles: [{ role: "editor", projects: ["Checkout"] }, { role: "viewer", projects: ["Catalog"] }] }, read: ["editor", ["Catalog", "Checkout"], [{ role: "editor", projects: ["Checkout"] }, { role: "viewer", projects: ["Catalog"] }]] });
  const barbara = await told("barbara", "edsger");
  assert.deepEqual(barbara.listed, { username: "edsger", name: "Edsger Dijkstra", role: "editor", projects: ["Checkout"] });
  assert.match(await consent("edsger"), /Editor in Checkout, Viewer in Catalog/);

  later(16 * 60 * SECOND);
  await w.invite("barbara", "ada", "viewer", ["Checkout"]);
  assert.deepEqual((await told("ada", "ada")).listed, { username: "ada", name: "Ada Lovelace", role: "owner", projects: null });
});

test("the live board of someone with several codes hears all their projects, and ends when one is taken", async () => {
  const w = await stage();
  const tickets = [];
  w.env.HUB = { idFromName: (n) => n, get: () => ({ ticket: async (hash, entry) => void tickets.push(entry), publish: async () => {}, digestAt: async () => {}, revoked: async () => {}, rescoped: async () => {} }) };
  const first = w.codeId("alan");
  const second = await w.invite("barbara", "alan", "editor", ["Checkout"]);
  assert.equal((await w.as("alan", "POST", "/stream-ticket")).status, 201);
  assert.deepEqual([tickets[0].projects, tickets[0].codes], [null, [first, second].sort((a, b) => b - a)]);
  K.forgetDirectory();
});

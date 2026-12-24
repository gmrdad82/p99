import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { K, forgetSpent, realTime, world } from "./connector-world.mjs";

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

const LOOKS = ["Check\u200bout", "Check\u00adout", "Check\u200dout", "Check\u2060OUT\ufeff", "\u{e0043}Checkout", "check\ufe0fout"];

async function stage() {
  const w = await world();
  const cookies = {};
  w.as = async (who, method, path, body) => {
    cookies[who] ??= (await w.boardSignIn(who, w.digits(who))).cookie;
    return w.board(method, path, cookies[who], body);
  };
  w.names = () => w.all("SELECT name FROM projects ORDER BY id").map((p) => p.name);
  w.card = (project) => w.signed("POST", "/_p99/v1/cards", { body: { client_uid: randomUUID(), project, title: "One", body: "", kind: "bug" } });
  return w;
}

test("no project is made or renamed so that it looks like another", async () => {
  const w = await stage();
  for (const name of LOOKS) {
    const made = await w.as("grace", "POST", "/projects", { name });
    assert.equal(made.status, 409, JSON.stringify(name));
    assert.match(made.json.message, /^a project called \S+ exists$/);
    const renamed = await w.as("ada", "PATCH", "/projects/Catalog", { name });
    assert.equal(renamed.status, 409, JSON.stringify(name));
  }
  assert.deepEqual(w.names(), ["Checkout", "Catalog"]);
  await w.as("ada", "PATCH", "/projects/Catalog", { name: "Shop floor" });
  for (const name of ["Shop\u00a0floor", "Shop  floor"]) assert.equal((await w.as("grace", "POST", "/projects", { name })).status, 409, JSON.stringify(name));
});

test("characters that draw nothing are left out of a new name", async () => {
  const w = await stage();
  assert.equal((await w.as("grace", "POST", "/projects", { name: "Til\u200bls\u00ad" })).json.project.name, "Tills");
  assert.equal((await w.as("ada", "PATCH", "/projects/Tills", { name: "\u2060Shelves" })).json.project.name, "Shelves");
  assert.equal((await w.card("Pay\u200broll")).json.card.project, "Payroll");
  assert.deepEqual(w.names(), ["Checkout", "Catalog", "Shelves", "Payroll"]);
  assert.equal((await w.as("grace", "POST", "/projects", { name: "\u200b\u2060" })).status, 400);
  assert.equal((await w.as("grace", "POST", "/projects", { name: "Family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}" })).json.project.name, "Family \u{1f468}\u200d\u{1f469}\u200d\u{1f467}");
  assert.equal((await w.as("ada", "PATCH", "/projects/Shelves", { name: "SHELVES" })).json.project.name, "SHELVES");
});

test("a card filed into a name that looks like a project's goes into that project", async () => {
  const w = await stage();
  for (const name of LOOKS) assert.equal((await w.card(name)).json.card.project, "Checkout", JSON.stringify(name));
  assert.deepEqual(w.names(), ["Checkout", "Catalog"]);
});

test("a rename onto a name that looks like a hidden project's says no more than that it cannot be used", async () => {
  const w = await stage();
  const refused = await w.as("barbara", "PATCH", "/projects/Checkout", { name: "Cata\u200dlog" });
  assert.deepEqual([refused.status, refused.json.message], [409, "this name can't be used here; pick another"]);
});

test("an older project whose name holds such a character is found by the name an assistant is shown", async () => {
  const w = await stage();
  w.db.prepare("UPDATE projects SET name = ? WHERE id = 2").run("Cata\u200blog");
  K.forgetDirectory();
  const v = await w.connect("ada");
  const use = async (tool, given) => JSON.parse((await v.call(tool, given)).json.result.content[0].text);
  const [shown] = (await use("list_projects", {})).projects;
  assert.equal(shown.name, "Catalog");
  assert.equal((await use("create_card", { project: shown.name, title: "One" })).project, "Catalog");
  assert.equal((await use("list_cards", { project: shown.name })).cards.length, 1);
  assert.equal((await use("search_cards", { project: shown.name, text: "one" })).cards.length, 1);
});

import { afterEach, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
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

async function stage() {
  const w = await world();
  const cookies = {};
  w.as = async (who, method, path, body) => {
    cookies[who] ??= (await w.boardSignIn(who, w.digits(who))).cookie;
    return w.board(method, path, cookies[who], body);
  };
  w.file = async (project, title, kind) => {
    const done = await w.signed("POST", "/_p99/v1/cards", { body: { client_uid: randomUUID(), project, title, body: "", kind } });
    assert.equal(done.status, 201);
    return done.json.card.key;
  };
  w.known = async (who, keys) => {
    const said = who ? await w.as(who, "GET", `/known?keys=${encodeURIComponent(keys.join(","))}`) : await w.signed("GET", `/_p99/v1/known?keys=${encodeURIComponent(keys.join(","))}`);
    assert.equal(said.status, 200, said.text);
    return said.json.cards;
  };
  await w.file("Checkout", "The total is wrong", "bug");
  await w.file("Catalog", "Sort by name", "feature");
  await w.file("Catalog", "Write the help", "task");
  return w;
}

test("the known read answers real keys with their card, and leaves every other key out", async () => {
  const w = await stage();
  const cards = await w.known(null, ["BUG-1", "FTR-2", "FEAT-2", "TASK-3", "TSK-1", "BUG-99", "UTF-8", "ISO-9001", "", "nonsense"]);
  assert.deepEqual(cards, {
    "BUG-1": { key: "BUG-1", title: "The total is wrong" },
    "FTR-2": { key: "FTR-2", title: "Sort by name" },
    "FEAT-2": { key: "FTR-2", title: "Sort by name" },
    "TASK-3": { key: "TSK-3", title: "Write the help" },
  });
  assert.deepEqual(await w.known(null, []), {});
});

test("a key a card had before its kind changed is known by its new key, one it never had is not", async () => {
  const w = await stage();
  assert.equal((await w.as("barbara", "PATCH", "/issues/1", { kind: "improvement" })).status, 200);
  assert.deepEqual(await w.known(null, ["BUG-1", "IMP-1", "TSK-1"]), {
    "BUG-1": { key: "IMP-1", title: "The total is wrong" },
    "IMP-1": { key: "IMP-1", title: "The total is wrong" },
  });
});

test("a done card stays known", async () => {
  const w = await stage();
  assert.equal((await w.signed("POST", "/_p99/v1/cards/BUG-1/status", { body: { status: "done" } })).status, 200);
  assert.deepEqual(Object.keys(await w.known(null, ["BUG-1"])), ["BUG-1"]);
});

test("a card in a project the reader can't open answers exactly like a card that doesn't exist", async () => {
  const w = await stage();
  assert.equal((await w.as("barbara", "GET", "/cards/FTR-2")).status, 404);
  assert.deepEqual(Object.keys(await w.known("barbara", ["BUG-1", "FTR-2"])), ["BUG-1"]);
  assert.deepEqual(Object.keys(await w.known("ada", ["BUG-1", "FTR-2"])), ["BUG-1", "FTR-2"]);
  const [hidden, missing] = [await w.as("barbara", "GET", "/known?keys=FTR-2"), await w.as("barbara", "GET", "/known?keys=FTR-77")];
  assert.deepEqual([hidden.status, hidden.text], [missing.status, missing.text]);
});

test("one ask takes at most fifty keys", async () => {
  const w = await stage();
  const many = (n) => `/known?keys=${Array.from({ length: n }, (_, i) => `BUG-${i + 1}`).join(",")}`;
  assert.equal((await w.as("barbara", "GET", many(50))).status, 200);
  assert.equal((await w.as("barbara", "GET", many(51))).status, 400);
});

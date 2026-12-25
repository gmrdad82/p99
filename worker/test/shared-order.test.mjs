import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { placeBetween } from "../src/boards.js";
import { generateKeyBetween } from "../src/order.js";

const dir = join(dirname(fileURLToPath(import.meta.url)), "..", "migrations");
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const NOW = "2026-12-25T09:00:00.000Z";

function world(numbers) {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: false });
  for (const file of files.filter((f) => f < "0062")) db.exec(readFileSync(join(dir, file), "utf8"));
  const { board, lane } = db.prepare("SELECT b.id AS board, bc.label_id AS lane FROM boards b JOIN board_columns bc ON bc.board_id = b.id WHERE b.cards = 1 ORDER BY bc.position LIMIT 1 OFFSET 1").get();
  for (const [id, key] of numbers) {
    db.prepare(
      `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title,
         reporter_email, reporter_name, reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at)
       VALUES (?, ?, 'bug', ?, 1, 'x', '', 'shop.example.com', 'https://shop.example.com/', '/', '', 'ada@example.com', 'Ada', '{}', '{}', '[]', '', ?, ?, ?, ?)`,
    ).run(id, `uid-${id}`, lane, NOW, NOW, NOW, NOW);
    if (key) db.prepare("INSERT INTO board_positions (board_id, item_id, label_id, key) VALUES (?, ?, ?, ?)").run(board, id, lane, key);
  }
  return db;
}

const column = (db) => db.prepare("SELECT i.id, bp.key FROM items i LEFT JOIN board_positions bp ON bp.item_id = i.id AND bp.label_id = i.label_id ORDER BY bp.key IS NOT NULL, bp.key, i.id DESC").all().map((r) => ({ ...r }));

test("every open card gets a place of its own that keeps its column as it was, and two spaces never share one", () => {
  const one = world([[4, null], [9, null], [3, "Zz"], [7, "a0"], [5, "a0V"]]);
  const two = world([[104, null], [103, "Zz"], [107, "a0"]]);
  const was = [one, two].map((db) => column(db).map((r) => r.id));
  for (const db of [one, two]) db.exec(readFileSync(join(dir, "0062_places.sql"), "utf8"));
  assert.deepEqual([one, two].map((db) => column(db).map((r) => r.id)), was);
  const keys = [...column(one), ...column(two)].map((r) => r.key);
  assert.equal(new Set(keys).size, 8);
  for (const key of keys) assert.ok(generateKeyBetween(null, key) < key && generateKeyBetween(key, null) > key);
});

test("a card lands between the cards above and below it, whichever space they are in", () => {
  for (const [over, under] of [["T5187001", "T7251001"], ["T5187001", "T5187002"], [null, "T5187001"], ["T7251004", null], ["Zz", "a0"], ["a0", "a0V"]]) {
    const { key } = placeBetween(1, over, under);
    assert.ok(over === null || over < key, `${over} ${key}`);
    assert.ok(under === null || key < under, `${key} ${under}`);
  }
});

test("a hundred cards put on top of each other, and between the same two, keep their order and stay short", () => {
  let top = "T5187001";
  let low = "T5187001";
  for (let i = 0; i < 100; i++) {
    const up = placeBetween(1, null, top).key;
    assert.ok(up < top);
    top = up;
  }
  for (let i = 0; i < 100; i++) {
    const next = placeBetween(1, low, "T5187002");
    if (!next) break;
    assert.ok(low < next.key && next.key < "T5187002");
    low = next.key;
  }
  assert.ok(top.length < 16);
});

test("neighbours that don't say a place leave it to the space's own order", () => {
  for (const [over, under] of [[null, null], ["a1", "a0"], ["a0", "a0"], ["x y", null], [7, null], [null, "'"]]) assert.equal(placeBetween(1, over, under), null);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { UNKNOWN, UNKNOWN_REFUSED, knownOrUnknown, placeholder, usernameColumnSql, usernameProblem, usernameSql } from "../src/usernames.js";
import { RESERVED_SKELETONS, skeleton } from "../src/usernames.js";
import { defaultUsername, shownNameSql } from "../src/people.js";

const isEmail = (value) => typeof value === "string" && value.length >= 3 && value.length <= 254 && /^[^\s@]+@[^\s@]+$/.test(value);

test("an import's person with no usable e-mail lands on John Doe", () => {
  for (const raw of [undefined, null, "", "   ", "ada", "a@b@c", "ada @example.com", 7, {}]) {
    assert.equal(knownOrUnknown(raw, isEmail), UNKNOWN.email, JSON.stringify(raw));
  }
  assert.equal(knownOrUnknown(" Ada@Example.com ", isEmail), "ada@example.com");
  assert.deepEqual(UNKNOWN, { email: "unknown@users.invalid", name: "John Doe", username: "johndoe" });
});

test("John Doe always gets @johndoe and nobody else can take it, nor @unknown", () => {
  const taken = new Set([...RESERVED_SKELETONS]);
  assert.equal(defaultUsername("John Doe", UNKNOWN.email, taken), "johndoe");
  assert.notEqual(defaultUsername("John Doe", "someone@example.com", new Set([...RESERVED_SKELETONS])), "johndoe");
  for (const name of ["johndoe", "unknown"]) {
    assert.ok(RESERVED_SKELETONS.has(skeleton(name)));
    assert.equal(usernameProblem(name).problem, `@${name} is reserved`);
  }
  assert.equal(usernameProblem("john.doe").problem, "@john.doe is reserved");
});

test("the reserved address reads as John Doe and @johndoe whatever name and username its rows stored", () => {
  const db = new DatabaseSync(":memory:");
  db.exec("CREATE TABLE people (email TEXT PRIMARY KEY, username TEXT, name TEXT NOT NULL DEFAULT '')");
  db.exec("CREATE TABLE comments (author_email TEXT, author_name TEXT)");
  db.prepare("INSERT INTO people (email, username, name) VALUES (?, 'unknown', 'Unknown'), ('ada@example.com', 'ada', '')").run(UNKNOWN.email);
  db.prepare("INSERT INTO comments VALUES (?, 'Unknown'), ('ada@example.com', 'Ada Lovelace'), (NULL, NULL)").run(UNKNOWN.email);
  const shown = db
    .prepare(`SELECT ${shownNameSql("author_email", "author_name")} AS name, ${usernameSql("author_email")} AS username FROM comments ORDER BY rowid`)
    .all()
    .map((r) => ({ ...r }));
  assert.deepEqual(shown, [
    { name: "John Doe", username: "johndoe" },
    { name: "Ada Lovelace", username: "ada" },
    { name: null, username: null },
  ]);
  const listed = db.prepare(`SELECT email, ${usernameColumnSql()} AS username FROM people ORDER BY email`).all().map((r) => ({ ...r }));
  assert.deepEqual(listed, [
    { email: "ada@example.com", username: "ada" },
    { email: UNKNOWN.email, username: "johndoe" },
  ]);
});

test("an .invalid address is P99's placeholder and is refused an invite", () => {
  assert.ok(placeholder(UNKNOWN.email));
  assert.ok(placeholder(" Grace@Example.INVALID "));
  assert.ok(!placeholder("grace@example.com"));
  assert.ok(!placeholder("grace@invalid.example.com"));
  assert.ok(!placeholder(undefined));
  assert.equal(UNKNOWN_REFUSED, "John Doe is P99's placeholder for people an import couldn't name; it can't sign in");
});

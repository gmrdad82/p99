import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";

import { MANAGER_GONE, ROLES, ROLE_WORDS, authorRole, higher, rights, roleFromBody, roleOf, roleWord } from "../src/roles.js";
import { combinedCode, manages, within } from "../src/grants.js";

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

useKit({
  fail(status, message) {
    throw new Refused(status, message);
  },
});

test("a role is owner, editor or viewer, and its word is Owner, Editor or Viewer", () => {
  assert.deepEqual(ROLES, ["owner", "editor", "viewer"]);
  assert.deepEqual(ROLE_WORDS, { owner: "Owner", editor: "Editor", viewer: "Viewer" });
  for (const role of ROLES) assert.equal(roleOf({ role, manager: 0 }), role);
  assert.equal(roleOf({ manager: 1 }), "owner", "a row before 0023 reads its manager flag");
  assert.equal(roleOf({ manager: 0 }), "editor", "a User before 0023 reads as an Editor");
  assert.equal(roleOf({ role: "user", manager: 0 }), "editor");
  assert.equal(roleOf(null), "editor");
  assert.equal(roleWord("viewer"), "Viewer");
});

test("rights: an Owner manages and edits, an Editor edits, a Viewer does neither", () => {
  assert.deepEqual(rights("owner"), { role: "owner", manager: true, edit: true });
  assert.deepEqual(rights("editor"), { role: "editor", manager: false, edit: true });
  assert.deepEqual(rights("viewer"), { role: "viewer", manager: false, edit: false });
  assert.deepEqual(rights(null), { role: null, manager: false, edit: false });
});

test("a comment's author is an Owner or carries no role", () => {
  assert.equal(authorRole(1), "owner");
  assert.equal(authorRole(0), null);
});

test("a body's role is read, a missing one is an Editor, and the old user word is an Editor", () => {
  assert.equal(roleFromBody({ role: "owner" }), "owner");
  assert.equal(roleFromBody({ role: "viewer" }), "viewer");
  assert.equal(roleFromBody({ role: "user" }), "editor");
  assert.equal(roleFromBody({}), "editor");
  assert.equal(roleFromBody({ role: null }), "editor");
});

test("an unknown role word is refused", () => {
  for (const role of ["guest", "Owner", "VIEWER", "manager", "person", "reporter", "", 1, true]) {
    assert.throws(() => roleFromBody({ role }), (e) => e.status === 400 && /owner, editor or viewer/.test(e.message), String(role));
  }
});

test("the old manager alias is refused, never read as a role", () => {
  for (const body of [{ manager: true }, { manager: false }, { role: "owner", manager: true }, { role: "editor", manager: null }]) {
    assert.throws(() => roleFromBody(body), (e) => e.status === 400 && e.message === MANAGER_GONE, JSON.stringify(body));
  }
});

test("of a person's codes, each gives its role on its own projects, and none takes anything from another", () => {
  assert.equal(higher("viewer", "editor"), "editor");
  assert.equal(higher("owner", "viewer"), "owner");
  const code = (id, role, projects) => ({ id, role, manager: role === "owner" ? 1 : 0, grant: { projects } });
  const both = combinedCode([code(1, "viewer", [1]), code(2, "editor", [2]), code(3, "editor", [3])]);
  assert.equal(roleOf(both), "editor");
  assert.deepEqual(both.reach, { all: false, projects: [1, 2, 3] });
  assert.deepEqual(both.edits, { all: false, projects: [2, 3] });
  assert.deepEqual(both.owns, { all: false, projects: [] });
  assert.deepEqual(both.codes, [1, 2, 3]);
  const whole = combinedCode([code(5, "owner", [1]), { id: 6, role: "viewer", manager: 0, grant: { space: true } }]);
  assert.equal(roleOf(whole), "owner");
  assert.deepEqual([whole.id, whole.reach, whole.edits, whole.owns], [5, { all: true, projects: null }, { all: false, projects: [1] }, { all: false, projects: [1] }]);
  const own = { id: 7, role: "owner", manager: 1, grant: { space: true }, reach: { all: true, projects: null } };
  assert.equal(combinedCode([own, code(8, "viewer", [1])]), own, "a code for everything speaks alone");
  assert.equal(roleOf(combinedCode([code(4, "viewer", [1])])), "viewer");
  assert.equal(combinedCode([]), null);
});

test("an Owner manages only the codes inside their own projects, and gives no more than those", () => {
  const space = { all: true, projects: null };
  const shop = { all: false, projects: [1] };
  assert.equal(manages(space, { space: true }), true);
  assert.equal(manages(space, { projects: [] }), true);
  assert.equal(manages(shop, { projects: [1] }), true);
  assert.equal(manages(shop, { projects: [1, 2] }), false);
  assert.equal(manages(shop, { space: true }), false);
  assert.equal(manages(shop, { projects: [] }), false, "a parked code belongs to no project of theirs");
  assert.equal(within(shop, { projects: [] }), true, "they may park a code they manage");
  assert.equal(within(shop, { projects: [2] }), false);
  assert.equal(within(shop, { space: true }), false);
});

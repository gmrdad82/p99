import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";

import { EVERYWHERE } from "../src/grants.js";
import { LAST_OWNER, PEOPLE_ROUTES, SELF_DEMOTE } from "../src/spaces.js";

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
  requireManager(c) {
    if (!c.manager) throw new Refused(403, "only an Owner may do this");
  },
  readJson: async (c) => c.body,
  json: (status, body) => ({ status, body }),
  MAX_JSON_BYTES: 1024,
});

const patchCode = PEOPLE_ROUTES.find(([method]) => method === "PATCH")[2];

function space(rows, managers = []) {
  const updates = [];
  const DB = {
    prepare(sql) {
      return {
        bind(...args) {
          return {
            async first() {
              if (sql.startsWith("SELECT * FROM codes")) return rows.find((r) => r.id === args[0]) ?? null;
              if (sql.startsWith("SELECT count(*)")) return { n: rows.filter((r) => r.id !== args[0] && r.role === "owner").length };
              if (sql.trim().startsWith("UPDATE codes")) {
                updates.push(args);
                const row = rows.find((r) => r.id === args[0]);
                return { ...row, role: args[2] ?? row.role };
              }
              throw new Error(`unexpected ${sql}`);
            },
          };
        },
      };
    },
  };
  useKit({
    codeOf: (row) => ({ id: row.id, role: row.role }),
    managersOf: () => managers,
    forgetCodes: () => {},
    socketsRescoped: async () => {},
  });
  return { env: { DB }, updates };
}

const owner = (id) => ({ id, role: "owner", manager: 1, grant_json: '{"space":true}', email: `owner${id}@example.com` });
const ask = (env, code, id, role) =>
  patchCode({ env, actor: { email: "ada@example.com", agent: false }, manager: true, reach: EVERYWHERE, dir: { projects: new Map(), hosts: new Map() }, code, body: { role } }, String(id));

test("an Owner cannot make their own code an Editor or a Viewer, and nothing is written", async () => {
  const { env, updates } = space([owner(1), owner(2)]);
  for (const role of ["editor", "viewer"]) {
    await assert.rejects(ask(env, { id: 1 }, 1, role), (e) => e.status === 403 && e.message === SELF_DEMOTE);
  }
  assert.deepEqual(updates, []);
  const kept = await ask(env, { id: 1 }, 1, "owner");
  assert.equal(kept.status, 200, "saving their own row as Owner still works");
});

test("an Owner lowers another Owner while one Owner is left", async () => {
  const { env } = space([owner(1), owner(2)]);
  const r = await ask(env, { id: 1 }, 2, "editor");
  assert.deepEqual([r.status, r.body.code.role], [200, "editor"]);
});

test("the last Owner code is never lowered, unless the space names its Owners in its setup", async () => {
  const { env, updates } = space([owner(2), { ...owner(3), role: "editor", manager: 0 }]);
  await assert.rejects(ask(env, null, 2, "viewer"), (e) => e.status === 409 && e.message === LAST_OWNER);
  assert.deepEqual(updates, []);
  const named = space([owner(2)], ["ada@example.com"]);
  assert.equal((await ask(named.env, null, 2, "viewer")).status, 200);
});

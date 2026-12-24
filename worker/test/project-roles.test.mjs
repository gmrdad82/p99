import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";

import { EVERYWHERE } from "../src/grants.js";
import { OWNER_ONLY, VIEWER_REFUSED, rights } from "../src/roles.js";
import { PROJECT_ROUTES, WHOLE_SPACE } from "../src/spaces.js";

useKit({ forgetDirectory: () => {} });

const route = (method) => PROJECT_ROUTES.find(([m]) => m === method)[2];
const SHOP = { id: 1, name: "Shop", created_at: "2026-12-01T09:00:00.000Z", archived: false, tint: 0 };

function space() {
  const wrote = [];
  const DB = {
    prepare(sql) {
      return {
        async all() {
          return { results: [SHOP] };
        },
        bind(...args) {
          return {
            async first() {
              if (sql.startsWith("INSERT INTO projects")) {
                wrote.push(sql);
                return { id: 2, name: args[0], created_at: args[1] };
              }
              throw new Error(`unexpected ${sql}`);
            },
            async run() {
              wrote.push(sql);
              return {};
            },
            async all() {
              if (sql.startsWith("SELECT id, kind FROM items")) return { results: [] };
              return { results: [] };
            },
          };
        },
      };
    },
  };
  return { DB, wrote };
}

function asked(role, { body = null, reach = EVERYWHERE, method = "POST" } = {}) {
  const { DB, wrote } = space();
  const c = {
    request: new Request("https://p99.example.com/_p99/api/projects", body === null ? { method } : { method, body: JSON.stringify(body) }),
    env: { DB },
    dir: { projects: new Map([[SHOP.id, SHOP]]) },
    browser: true,
    signed: false,
    actor: { email: "grace@example.com", name: "Grace Hopper", agent: false, via: null },
    ...rights(role),
    reach,
    now: "2026-12-21T09:00:00.000Z",
    outbox: [],
    pushes: [],
  };
  return { c, wrote };
}

async function refused(run, status, message) {
  await assert.rejects(run, (e) => e.status === status && e.message === message);
}

test("an Editor makes a project in a space their code reaches whole", async () => {
  const { c, wrote } = asked("editor", { body: { name: "Mobile" } });
  const r = await route("POST")(c);
  assert.equal(r.status, 201);
  assert.deepEqual(await r.json(), { project: { name: "Mobile", open: 0, closed: 0 } });
  assert.equal(wrote.length, 1);
});

test("an Owner still makes a project", async () => {
  const { c } = asked("owner", { body: { name: "Mobile" } });
  assert.equal((await route("POST")(c)).status, 201);
});

test("a Viewer is refused a new project with the Viewer's refusal, and nothing is written", async () => {
  const { c, wrote } = asked("viewer", { body: { name: "Mobile" } });
  await refused(() => route("POST")(c), 403, VIEWER_REFUSED);
  assert.deepEqual(wrote, []);
});

test("an Editor whose code reaches only some projects makes none", async () => {
  const { c, wrote } = asked("editor", { body: { name: "Mobile" }, reach: { all: false, projects: [1] } });
  await refused(() => route("POST")(c), 403, WHOLE_SPACE);
  assert.deepEqual(wrote, []);
});

test("an Editor still renames, archives and removes no project: those stay an Owner's", async () => {
  for (const body of [{ name: "Shop 2" }, { archived: true }, { archived: false }]) {
    const { c, wrote } = asked("editor", { body, method: "PATCH" });
    await refused(() => route("PATCH")(c, "Shop"), 403, OWNER_ONLY);
    assert.deepEqual(wrote, [], JSON.stringify(body));
  }
  const { c, wrote } = asked("editor", { method: "DELETE" });
  await refused(() => route("DELETE")(c, "Shop"), 403, OWNER_ONLY);
  assert.deepEqual(wrote, []);
  for (const method of ["PATCH", "DELETE"]) {
    const viewer = asked("viewer", { body: method === "PATCH" ? { name: "Shop 2" } : null, method });
    await refused(() => route(method)(viewer.c, "Shop"), 403, OWNER_ONLY);
  }
});

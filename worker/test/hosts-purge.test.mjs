import { useKit } from "../src/kit.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { getOneBoard } from "../src/one-board.js";
import { getWaiting } from "../src/needs-you.js";
import { PROJECT_COUNTS } from "../src/spaces.js";
import { PURGE_ROUTES } from "../src/purge.js";
import { backupStep } from "../src/backup.js";
import { restoreStep } from "../src/restore.js";
import { d1, migrated, minutes, r2 } from "./backup-kit.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const NOW = "2026-12-18T09:00:00.000Z";
const ADA = { email: "ada@example.com", name: "Ada Lovelace", agent: false, via: null };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", agent: false, via: null };
const KIND_PREFIXES = { bug: "BUG", feature: "FTR", task: "TSK" };

class Failure extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

useKit({
  KIND_PREFIXES,
  clean: (v) => v,
  fail: (status, message) => {
    throw new Failure(status, message);
  },
  json: (status, body) => ({ status, body }),
  keyOf: (kind, id) => `${KIND_PREFIXES[kind] || "BUG"}-${id}`,
  readJson: async (c) => c.body ?? {},
  requireEmptyBody: () => {},
  forgetDirectory: () => {},
  forgetCodes: () => {},
});

const [dryRun, runPurge] = PURGE_ROUTES.map((r) => r[2]);

async function purgeAll(env, between = async () => {}) {
  const did = [];
  for (let n = 0; n < 50; n++) {
    const answer = await runPurge(context(env, "/hosts/purge", ADA, { body: { yes: true } }));
    did.push(answer.body.did);
    if (answer.body.purged) return { ...answer, did };
    await between(answer.body);
  }
  throw new Error(`the purge never finished: ${did.slice(0, 12).join(" | ")}`);
}

const HOSTS = [
  ["shop.example.com", 1],
  ["docs.example.com", 1],
  ["blog.example.com", 2],
  ["old.example.com", null],
];

const CARDS = [
  { id: 1, host: "shop.example.com", project: 1, title: "Checkout total is wrong", path: "/cart", shots: ["screenshot", "region"] },
  { id: 2, host: "shop.example.com", project: 1, title: "Checkout button overlaps", path: "/checkout", done: "2026-11-02T10:00:00.000Z", mark: "check", shots: ["screenshot"] },
  { id: 3, host: "docs.example.com", project: 1, title: "Search page is blank", path: "/search", assignee: GRACE.email, due: "2026-12-18", shots: ["page"] },
  { id: 4, host: "blog.example.com", project: 2, title: "Checkout link in the footer is dead", path: "/", reporter: GRACE, shots: ["screenshot"] },
  { id: 5, host: "blog.example.com", project: 2, title: "Old post renders twice", path: "/2025/post", done: "2025-06-01T10:00:00.000Z", mark: "cross" },
  { id: 6, host: "old.example.com", project: null, title: "Checkout on the old site", path: "/old", shots: ["screenshot", "file"] },
  { id: 7, host: null, project: 2, title: "Write the release notes", path: null },
];

function world() {
  const db = migrated(root, "0047", true);
  db.exec(readFileSync(join(root, "migrations", "0049_waiting_pins.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0050_waiting_seen.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0051_reports_blocks.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0052_set_up.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0053_events_link.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0054_reaction_agent.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0055_card_people.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0056_connector.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0057_agent_reads.sql"), "utf8"));
  db.exec(readFileSync(join(root, "migrations", "0060_turns.sql"), "utf8"));
  db.prepare("INSERT INTO projects (id, name, created_at) VALUES (1, 'Shop', ?), (2, 'Blog', ?)").run(NOW, NOW);
  for (const p of [ADA, GRACE]) db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(p.email, p.email.split("@")[0], NOW, p.name);
  for (const [host, project] of HOSTS) db.prepare("INSERT INTO hosts (host, config_json, created_at, project_id) VALUES (?, '{}', ?, ?)").run(host, NOW, project);
  const add = db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, assignee, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, mark, due)
    VALUES (?, ?, 'bug', (SELECT id FROM labels WHERE role = ?), ?, ?, '', ?, ?, ?, ?, ?, ?, '{}', ?, '{}', '[]', lower(?), ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
  const shot = db.prepare(`INSERT INTO attachments (item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at, mark)
    VALUES (?, ?, 0, ?, ?, 'image/png', 1024, ?, ?, ?, ?, ?, ?)`);
  for (const c of CARDS) {
    const who = c.reporter ?? ADA;
    const done = Boolean(c.done);
    const at = c.done ?? "2026-12-01T10:00:00.000Z";
    const url = c.host ? `https://${c.host}${c.path}` : "";
    add.run(c.id, `uid-${c.id}`, done ? "done" : "inbox", done ? 0 : 1, c.title, c.host, url, c.path ?? "", c.host ? `${c.title} page` : "", who.email, who.name, c.assignee ?? null, c.title, at, at, at, at, c.done ?? null, done ? "fixed" : null, c.project, c.mark ?? null, c.due ?? null);
    (c.shots ?? []).forEach((role, n) => shot.run(c.id, `shot-${c.id}-${n}`, role, `${role}.png`, "0".repeat(64), `items/${c.id}/${role}-${n}`, who.email, at, at, role === "region" ? '{"x":1,"y":2,"w":30,"h":40}' : null));
  }
  db.prepare("INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (1, 'c-1', ?, ?, 0, 'Seen it too.', 0, ?)").run(GRACE.email, GRACE.name, NOW);
  db.prepare("INSERT INTO reads (actor_email, item_id, read_at) VALUES (?, 4, ?)").run(ADA.email, "2026-12-02T00:00:00.000Z");
  for (const [host, service] of [["shop.example.com", "slack"], ["docs.example.com", "slack"], ["blog.example.com", "discord"], ["old.example.com", "slack"]]) {
    db.prepare(`INSERT INTO hooks (host, service, url_sealed, hint, events_json, created_at, created_by, updated_at) VALUES (?, ?, 'sealed', 'abcd', '["created"]', ?, ?, ?)`).run(
      host,
      service,
      NOW,
      ADA.email,
      host === "docs.example.com" ? "2026-12-10T00:00:00.000Z" : NOW,
    );
  }
  db.prepare("INSERT INTO github (host, repo, hook_id, created_at, updated_at) VALUES ('shop.example.com', 'acme/shop', 7, ?, ?), ('old.example.com', 'acme/old', 8, ?, ?)").run(NOW, NOW, NOW, NOW);
  db.prepare("INSERT INTO github_deliveries (id, host, at) VALUES ('d-1', 'shop.example.com', ?)").run(NOW);
  return { db, env: { DB: d1(db), BUCKET: r2() } };
}

const DIR = { projects: new Map([[1, { id: 1, name: "Shop" }], [2, { id: 2, name: "Blog" }]]) };

function context(env, path, actor = ADA, extra = {}) {
  return { env, actor: { ...actor }, browser: false, reach: { all: true, projects: null }, dir: DIR, url: new URL(`https://p99.example.com${path}`), now: NOW, pushes: [], keyId: "p99", ...extra };
}

const board = async (env, path) => {
  const body = (await getOneBoard(context(env, path))).body;
  return { cards: body.cards.map((c) => [c.key, c.project, c.status, c.title, c.mark, c.assignee, c.due]).sort(), done: body.done ?? null };
};

async function snapshot(db, env) {
  return {
    board: await board(env, "/board?done=50"),
    search: (await board(env, "/board?done=50&q=checkout")).cards.map((c) => c[0]),
    waiting: {
      ada: (await getWaiting(context(env, "/cards/waiting"))).body,
      grace: (await getWaiting(context(env, "/cards/waiting", GRACE))).body,
    },
    counts: db.prepare(PROJECT_COUNTS).all(JSON.stringify([1, 2])).map((r) => ({ ...r })),
    open: db.prepare("SELECT COALESCE(sum(n), 0) AS n FROM open_counts").get().n,
    follows: db.prepare("SELECT email, NULLIF(project_id, 0) AS project, sum(open_n) AS open, sum(unread_n) AS unread, sum(replied_n) AS replied FROM follow_counts GROUP BY 1, 2 HAVING sum(open_n) + sum(unread_n) + sum(replied_n) > 0 ORDER BY 1, 2").all().map((r) => ({ ...r })),
    kept: db.prepare("SELECT id, project_id, page_url, page_path, page_title FROM items ORDER BY id").all().map((r) => ({ ...r })),
    files: db.prepare("SELECT item_id, role, r2_key FROM attachments ORDER BY id").all().map((r) => ({ ...r })),
  };
}

const columnsOf = (db, table) => db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().map((r) => r.name);
const tableNames = (db) => db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);

async function backUp(env, db, at) {
  for (let tick = 0; tick < 200; tick++) {
    await backupStep(env, minutes(at, tick * 15));
    if (db.prepare("SELECT count(*) AS n FROM backup_runs").get().n > 0 && db.prepare("SELECT count(*) AS n FROM backup_runs WHERE finished_at IS NULL").get().n === 0) return;
  }
  throw new Error("the backup never finished");
}

async function restored(env, date, at) {
  for (let step = 0; step < 400; step++) {
    const done = await restoreStep(env, date, minutes(at, step));
    if (done.done) return done;
  }
  throw new Error("the restore never finished");
}

test("cards filed through several sites keep board, counts, search, waiting and everything they hold through 0047 and the purge", async () => {
  const { db, env } = world();
  const before = await snapshot(db, env);
  assert.equal(before.board.cards.length, 7);
  assert.deepEqual(before.search, ["BUG-1", "BUG-2", "BUG-3", "BUG-4", "BUG-6", "BUG-7"], "the open cards and the done card that says checkout, never the other done one");
  db.exec(readFileSync(join(root, "migrations", "0047_cards_by_project.sql"), "utf8"));
  assert.deepEqual(await snapshot(db, env), before, "0047 adds and changes nothing a reader sees");
  assert.deepEqual(db.prepare("SELECT project_id, service, created_by FROM project_hooks ORDER BY 1, 2").all().map((r) => ({ ...r })), [
    { project_id: 1, service: "slack", created_by: ADA.email },
    { project_id: 2, service: "discord", created_by: ADA.email },
  ]);
  assert.deepEqual(db.prepare("SELECT project_id, repo, seed, hook_id FROM project_github").all().map((r) => ({ ...r })), [{ project_id: 1, repo: "acme/shop", seed: "shop.example.com", hook_id: 7 }]);
  assert.deepEqual(db.prepare("SELECT id FROM github_seen").all().map((r) => r.id), ["d-1"]);

  const dry = await dryRun(context(env, "/hosts/purge"));
  if (process.env.P99_PURGE_SHOW === "1") console.log(JSON.stringify(dry.body, null, 2));
  assert.equal(dry.status, 200);
  assert.equal(dry.body.purged, false);
  assert.deepEqual(dry.body.tables, [
    { name: "hosts", rows: 4 },
    { name: "hooks", rows: 4 },
    { name: "github", rows: 2 },
    { name: "github_deliveries", rows: 1 },
  ]);
  assert.deepEqual(dry.body.columns.map((c) => [c.table, c.filled]), [["items", 6], ["follows", 0], ["boards", 0], ["open_counts", 4], ["done_counts", 2], ["follow_counts", 0]]);
  assert.deepEqual(
    dry.body.hosts.map((h) => [h.host, h.project, h.cards, h.screenshots, h.attachments, h.hooks, h.github, h.connections_kept]),
    [
      ["blog.example.com", "Blog", 2, 1, 1, 1, null, true],
      ["docs.example.com", "Shop", 1, 0, 1, 1, null, true],
      ["old.example.com", null, 1, 1, 2, 1, "acme/old", false],
      ["shop.example.com", "Shop", 2, 2, 3, 1, "acme/shop", true],
    ],
  );
  assert.deepEqual(dry.body.step_names, ["start", "counts", "items", "follows", "boards", "tables"]);
  assert.deepEqual(dry.body.hosts.map((h) => [h.host, h.hooks_lost, h.github_lost]), [
    ["blog.example.com", 0, null],
    ["docs.example.com", 0, null],
    ["old.example.com", 1, "acme/old"],
    ["shop.example.com", 0, null],
  ]);
  assert.deepEqual(dry.body.cards, { total: 7, without_project: 1, with_page: 6, attachments: 7, screenshots: 4 });
  assert.deepEqual(await snapshot(db, env), before, "the dry run changes nothing");

  await assert.rejects(runPurge(context(env, "/hosts/purge", ADA, { body: {} })), (e) => e.status === 400 && /--yes/.test(e.message));
  await assert.rejects(runPurge(context(env, "/hosts/purge", ADA, { keyId: "code", body: { yes: true } })), (e) => e.status === 403);
  assert.ok(tableNames(db).includes("hosts"), "a refused purge drops nothing");

  const done = await purgeAll(env, async (step) => {
    assert.deepEqual(await snapshot(db, env), before, `after step ${step.step}, ${step.did}, a reader sees the same`);
    const left = (await dryRun(context(env, "/hosts/purge"))).body;
    assert.equal(left.started.steps_done, step.step);
    assert.equal(left.steps, dry.body.steps - step.step, "the dry run between steps counts only what is left");
  });
  assert.equal(done.status, 200);
  assert.equal(done.body.steps, dry.body.steps);
  assert.equal(done.did.length, dry.body.steps);
  assert.equal(done.body.purged, true);
  for (const table of ["hosts", "hooks", "github", "github_deliveries"]) assert.equal(tableNames(db).includes(table), false, table);
  for (const table of ["items", "follows", "boards", "open_counts", "done_counts", "follow_counts"]) assert.equal(columnsOf(db, table).includes("host"), false, table);
  assert.deepEqual(
    db.prepare("SELECT name FROM sqlite_master WHERE sql LIKE '%host%' ORDER BY name").all().map((r) => r.name),
    ["build_items", "builds", "landings"],
    "only the deploy targets p99 announce names keep their host; no index, trigger or other table names one",
  );
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check, "ok");
  assert.deepEqual(await snapshot(db, env), before, "the purge changes nothing a reader sees");
  const record = JSON.parse(db.prepare("SELECT value FROM settings WHERE key = 'hosts_purged'").get().value);
  assert.equal(record.by, ADA.email);
  assert.equal(record.tables.length, 4);

  for (const [handler, extra] of [[dryRun, {}], [runPurge, { body: { yes: true } }], [runPurge, { body: {} }]]) {
    const again = await handler(context(env, "/hosts/purge", ADA, extra));
    assert.equal(again.status, 200);
    assert.match(again.body.nothing, /nothing to purge/);
    assert.equal(again.body.last.by, ADA.email);
  }

  db.prepare(`INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id)
    VALUES (8, 'uid-8', 'task', (SELECT id FROM labels WHERE role = 'inbox'), 1, 'After the purge', '', 'https://shop.example.com/after', '/after', 'After', ?, ?, '{}', '{}', '[]', 'after the purge', ?, ?, ?, ?, 2)`).run(GRACE.email, GRACE.name, NOW, NOW, NOW, NOW);
  db.prepare("UPDATE items SET open = 0, resolution = 'fixed', closed_at = ?, mark = 'check', label_id = (SELECT id FROM labels WHERE role = 'done') WHERE id = 3").run(NOW);
  db.prepare("UPDATE items SET project_id = 1 WHERE id = 6").run();
  db.prepare("INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at) VALUES (4, 'c-2', ?, ?, 0, 'Fixed?', 0, ?)").run(ADA.email, ADA.name, NOW);
  const truth = (sql) => db.prepare(sql).all().map((r) => ({ ...r }));
  assert.deepEqual(truth("SELECT project_id, n FROM open_counts WHERE n > 0 ORDER BY 1"), truth("SELECT COALESCE(project_id, 0) AS project_id, count(*) AS n FROM items WHERE open = 1 GROUP BY 1 ORDER BY 1"));
  assert.deepEqual(
    truth("SELECT project_id, mark, year, n FROM done_counts WHERE n > 0 ORDER BY 1, 2, 3"),
    truth("SELECT COALESCE(project_id, 0) AS project_id, COALESCE(mark, '') AS mark, substr(closed_at, 1, 4) AS year, count(*) AS n FROM items WHERE open = 0 AND closed_at IS NOT NULL GROUP BY 1, 2, 3 ORDER BY 1, 2, 3"),
  );
  assert.deepEqual(
    truth("SELECT email, project_id, open_n, unread_n, replied_n FROM follow_counts WHERE open_n + unread_n + replied_n > 0 ORDER BY 1, 2"),
    truth("SELECT email, COALESCE(project_id, 0) AS project_id, sum(open) AS open_n, sum(unread) AS unread_n, sum(replied) AS replied_n FROM follows GROUP BY 1, 2 HAVING sum(open) + sum(unread) + sum(replied) > 0 ORDER BY 1, 2"),
  );
  assert.deepEqual(truth("SELECT email, item_id, project_id FROM follows WHERE item_id = 8"), [{ email: GRACE.email, item_id: 8, project_id: 2 }]);
});

test("after the purge a backup and a restore bring back every card, its page and its files, with nothing about sites", async () => {
  const { db, env } = world();
  db.exec(readFileSync(join(root, "migrations", "0047_cards_by_project.sql"), "utf8"));
  await purgeAll(env);
  const purged = await snapshot(db, env);
  await backUp(env, db, new Date("2026-12-18T03:00:00.000Z"));
  db.prepare("DELETE FROM attachments WHERE item_id = 1").run();
  db.prepare("DELETE FROM comments WHERE item_id = 1").run();
  db.prepare("DELETE FROM events WHERE item_id = 1").run();
  db.prepare("DELETE FROM follows WHERE item_id = 1").run();
  db.prepare("DELETE FROM items WHERE id = 1").run();
  db.prepare("DELETE FROM project_hooks").run();
  const done = await restored(env, "2026-12-18", new Date("2026-12-18T12:00:00.000Z"));
  assert.equal(done.done, true);
  assert.equal(done.rows.items, 7);
  assert.equal(done.rows.project_hooks, 2);
  assert.equal(done.rows.project_github, 1);
  assert.deepEqual(await snapshot(db, env), purged);
  assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(), []);
  for (const object of env.BUCKET.objects.keys()) assert.equal(/\/(hosts|hooks|github)\//.test(object), false, object);
});

test("a backup taken before the purge restores into a space that already purged, and the reverse, without a site row", async () => {
  const old = world();
  old.db.exec(readFileSync(join(root, "migrations", "0047_cards_by_project.sql"), "utf8"));
  const kept = await snapshot(old.db, old.env);
  await backUp(old.env, old.db, new Date("2026-12-18T03:00:00.000Z"));
  await assert.doesNotReject(restored(old.env, "2026-12-18", new Date("2026-12-18T12:00:00.000Z")), "a restore before the purge clears the site tables first");
  assert.equal(old.db.prepare("SELECT count(*) AS n FROM hosts").get().n, 0);
  assert.deepEqual((await snapshot(old.db, old.env)).kept, kept.kept);
  await purgeAll(old.env);
  await assert.doesNotReject(restored(old.env, "2026-12-18", new Date("2026-12-18T13:00:00.000Z")));
  const after = await snapshot(old.db, old.env);
  assert.deepEqual(after.kept, kept.kept);
  assert.deepEqual(after.files, kept.files);
  assert.deepEqual(old.db.prepare("PRAGMA foreign_key_check").all(), []);
});

test("before 0047 the purge refuses and says to deploy first; cards whose site had a project join it in bounded batches", async () => {
  const { db, env } = world();
  await assert.rejects(dryRun(context(env, "/hosts/purge")), (e) => e.status === 409 && /0047/.test(e.message) && /p99 deploy/.test(e.message));
  await assert.rejects(runPurge(context(env, "/hosts/purge", ADA, { body: { yes: true } })), (e) => e.status === 409);
  const add = db.prepare(`INSERT INTO items (client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title, reporter_email, reporter_name,
    reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at, created_at, updated_at, project_id)
    VALUES (?, 'bug', (SELECT id FROM labels WHERE role = 'inbox'), 1, 'Late', '', 'docs.example.com', 'https://docs.example.com/late', '/late', 'Late', ?, 'Ada', '{}', '{}', '[]', 'late', ?, ?, ?, ?, NULL)`);
  for (let n = 0; n < 1205; n++) add.run(`late-${n}`, ADA.email, NOW, NOW, NOW, NOW);
  db.exec(readFileSync(join(root, "migrations", "0047_cards_by_project.sql"), "utf8"));
  assert.equal(db.prepare("SELECT count(*) AS n FROM items WHERE project_id IS NULL AND host = 'docs.example.com'").get().n, 0, "four batches of 500 carry 1,205 cards");
  db.prepare("UPDATE items SET project_id = NULL WHERE host = 'docs.example.com' AND client_uid LIKE 'late-%'").run();
  const done = await purgeAll(env);
  assert.equal(done.body.moved, 1205);
  assert.equal(done.did[1], "moved 1205 cards into their sites' projects");
  assert.equal(db.prepare("SELECT count(*) AS n FROM items WHERE project_id = 1 AND client_uid LIKE 'late-%'").get().n, 1205);
  assert.equal(db.prepare("SELECT project_id FROM items WHERE id = 6").get().project_id, null, "a card whose site had no project stays without one");
  assert.equal(db.prepare("SELECT page_url FROM items WHERE id = 6").get().page_url, "https://old.example.com/old");
});

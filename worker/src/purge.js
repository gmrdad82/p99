import { K } from "./kit.js";
import { LEGACY_TABLES } from "./backup.js";

export const PURGED_KEY = "hosts_purged";
const BATCH = 500;
const MOVE_BATCHES = 20;
const MOVE = BATCH * MOVE_BATCHES;
const PROGRESS_KEY = "hosts_purging";
const COUNT_TABLES = ["open_counts", "done_counts", "follow_counts"];
const DROPPED_COLUMNS = ["items", "follows", "boards"];
const OLD_INDEXES = ["items_host", "items_host_reporter", "boards_host"];
const NOTHING = "nothing to purge: the sites and their columns are already gone";
const NOT_READY = "migration 0047 is not applied here yet; deploy this Worker with p99 deploy (its plan included) first, then purge";
const ASK_YES = "the purge drops the site tables and columns for good; look at p99 hosts purge --dry-run, then send p99 hosts purge --yes";
const KEY_ONLY = "only the space's key purges";

const HOST_COLUMNS = ["items", "follows", "boards", "open_counts", "done_counts", "follow_counts"];
const HOST_INDEXES = ["items_host", "items_host_reporter", "items_label", "boards_owner", "boards_host", "hosts_project"];
const COUNT_TRIGGERS = ["done_counts_insert", "done_counts_update", "done_counts_delete", "open_counts_insert", "open_counts_update", "open_counts_delete", "follow_counts_insert", "follow_counts_update", "follow_counts_delete"];
const FOLLOW_TRIGGERS = ["follows_item_insert", "follows_item_owner", "follows_item_change", "follows_read_insert", "follows_read_update", "follows_read_delete", "follows_comment_insert", "follows_comment_update", "follows_comment_delete"];

const KEEPS = ["its project (a card filed through a site with no project stays without one; its page address still names the site)", "its page address (page_url, page_path, page_title)", "its screenshots, regions, pages and files as attachments", "its comments, events, marks and follows"];

const BACKFILL = `UPDATE items SET project_id = (SELECT h.project_id FROM hosts h WHERE h.host = items.host)
WHERE id IN (SELECT i.id FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL ORDER BY i.id LIMIT ${BATCH})`;

const CARRY_HOOKS = `INSERT INTO project_hooks (project_id, service, url_sealed, hint, events_json, created_at, created_by, updated_at, last_status, last_at)
SELECT h.project_id, k.service, k.url_sealed, k.hint, k.events_json, k.created_at, k.created_by, k.updated_at, k.last_status, k.last_at
FROM hooks k JOIN hosts h ON h.host = k.host
WHERE h.project_id IS NOT NULL
ORDER BY k.updated_at DESC, k.host
ON CONFLICT DO NOTHING`;

const CARRY_GITHUB = `INSERT INTO project_github (project_id, repo, seed, hook_id, created_at, updated_at)
SELECT h.project_id, g.repo, g.host, g.hook_id, g.created_at, g.updated_at
FROM github g JOIN hosts h ON h.host = g.host
WHERE h.project_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_github x WHERE lower(x.repo) = lower(g.repo))
ORDER BY g.updated_at DESC, g.host
ON CONFLICT DO NOTHING`;

const CARRY_SEEN = "INSERT INTO github_seen (id, at) SELECT id, at FROM github_deliveries WHERE true ON CONFLICT DO NOTHING";

const FOLLOWS_FRESH = `UPDATE follows SET project_id = (SELECT project_id FROM items WHERE id = follows.item_id), open = (SELECT open FROM items WHERE id = follows.item_id),
    unread = (SELECT activity_at FROM items WHERE id = follows.item_id) > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''),
    replied = EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = follows.item_id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(follows.email) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = follows.email AND r.item_id = follows.item_id), ''))`;

const FOLLOW_ROW = (email, at) => `SELECT ${email}, i.id, i.project_id, i.open,
    i.activity_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = ${email} AND r.item_id = i.id), ''),
    EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = i.id AND cm.to_agent IS NULL AND lower(cm.author_email) <> lower(${email}) AND cm.created_at > COALESCE((SELECT r.read_at FROM reads r WHERE r.actor_email = ${email} AND r.item_id = i.id), ''))
  FROM ${at}`;

const FOLLOW_INSERT = "INSERT OR IGNORE INTO follows (email, item_id, project_id, open, unread, replied)";

const COUNTS_REBUILT = [
  "CREATE INDEX items_label ON items (label_id)",
  "CREATE INDEX boards_owner ON boards (owner)",
  "DROP TABLE open_counts",
  "CREATE TABLE open_counts (project_id INTEGER PRIMARY KEY, n INTEGER NOT NULL)",
  "INSERT INTO open_counts (project_id, n) SELECT COALESCE(project_id, 0), count(*) FROM items WHERE open = 1 GROUP BY 1",
  "DROP TABLE done_counts",
  `CREATE TABLE done_counts (
  project_id INTEGER NOT NULL,
  mark TEXT NOT NULL,
  year TEXT NOT NULL,
  n INTEGER NOT NULL,
  UNIQUE (project_id, mark, year)
)`,
  `INSERT INTO done_counts (project_id, mark, year, n)
SELECT COALESCE(project_id, 0), COALESCE(mark, ''), substr(closed_at, 1, 4), count(*) FROM items
WHERE open = 0 AND closed_at IS NOT NULL GROUP BY 1, 2, 3`,
  "DROP TABLE follow_counts",
  `CREATE TABLE follow_counts (
  email TEXT NOT NULL,
  project_id INTEGER NOT NULL,
  open_n INTEGER NOT NULL DEFAULT 0,
  unread_n INTEGER NOT NULL DEFAULT 0,
  replied_n INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (email, project_id)
)`,
  `INSERT INTO follow_counts (email, project_id, open_n, unread_n, replied_n)
SELECT email, COALESCE(project_id, 0), sum(open), sum(unread), sum(replied) FROM follows GROUP BY 1, 2`,
  `CREATE TRIGGER done_counts_insert AFTER INSERT ON items
WHEN NEW.open = 0 AND NEW.closed_at IS NOT NULL
BEGIN
  INSERT INTO done_counts (project_id, mark, year, n)
  VALUES (COALESCE(NEW.project_id, 0), COALESCE(NEW.mark, ''), substr(NEW.closed_at, 1, 4), 1)
  ON CONFLICT (project_id, mark, year) DO UPDATE SET n = n + 1;
END`,
  `CREATE TRIGGER done_counts_update AFTER UPDATE OF open, closed_at, mark, project_id ON items
WHEN OLD.open IS NOT NEW.open OR substr(OLD.closed_at, 1, 4) IS NOT substr(NEW.closed_at, 1, 4) OR OLD.mark IS NOT NEW.mark
  OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE done_counts SET n = n - 1
  WHERE OLD.open = 0 AND OLD.closed_at IS NOT NULL
    AND project_id = COALESCE(OLD.project_id, 0) AND mark = COALESCE(OLD.mark, '') AND year = substr(OLD.closed_at, 1, 4);
  INSERT INTO done_counts (project_id, mark, year, n)
  SELECT COALESCE(NEW.project_id, 0), COALESCE(NEW.mark, ''), substr(NEW.closed_at, 1, 4), 1
  WHERE NEW.open = 0 AND NEW.closed_at IS NOT NULL
  ON CONFLICT (project_id, mark, year) DO UPDATE SET n = n + 1;
END`,
  `CREATE TRIGGER done_counts_delete AFTER DELETE ON items
WHEN OLD.open = 0 AND OLD.closed_at IS NOT NULL
BEGIN
  UPDATE done_counts SET n = n - 1
  WHERE project_id = COALESCE(OLD.project_id, 0) AND mark = COALESCE(OLD.mark, '') AND year = substr(OLD.closed_at, 1, 4);
END`,
  `CREATE TRIGGER open_counts_insert AFTER INSERT ON items
WHEN NEW.open = 1
BEGIN
  INSERT INTO open_counts (project_id, n) VALUES (COALESCE(NEW.project_id, 0), 1)
  ON CONFLICT (project_id) DO UPDATE SET n = n + 1;
END`,
  `CREATE TRIGGER open_counts_update AFTER UPDATE OF open, project_id ON items
WHEN OLD.open IS NOT NEW.open OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE open_counts SET n = n - 1
  WHERE OLD.open = 1 AND project_id = COALESCE(OLD.project_id, 0);
  INSERT INTO open_counts (project_id, n)
  SELECT COALESCE(NEW.project_id, 0), 1 WHERE NEW.open = 1
  ON CONFLICT (project_id) DO UPDATE SET n = n + 1;
END`,
  `CREATE TRIGGER open_counts_delete AFTER DELETE ON items
WHEN OLD.open = 1
BEGIN
  UPDATE open_counts SET n = n - 1 WHERE project_id = COALESCE(OLD.project_id, 0);
END`,
  `CREATE TRIGGER follow_counts_insert AFTER INSERT ON follows BEGIN
  INSERT INTO follow_counts (email, project_id, open_n, unread_n, replied_n)
  VALUES (NEW.email, COALESCE(NEW.project_id, 0), NEW.open, NEW.unread, NEW.replied)
  ON CONFLICT (email, project_id) DO UPDATE SET open_n = open_n + excluded.open_n, unread_n = unread_n + excluded.unread_n, replied_n = replied_n + excluded.replied_n;
END`,
  `CREATE TRIGGER follow_counts_update AFTER UPDATE ON follows
WHEN OLD.open IS NOT NEW.open OR OLD.unread IS NOT NEW.unread OR OLD.replied IS NOT NEW.replied OR OLD.project_id IS NOT NEW.project_id
BEGIN
  UPDATE follow_counts SET open_n = open_n - OLD.open, unread_n = unread_n - OLD.unread, replied_n = replied_n - OLD.replied
  WHERE email = OLD.email AND project_id = COALESCE(OLD.project_id, 0);
  INSERT INTO follow_counts (email, project_id, open_n, unread_n, replied_n)
  VALUES (NEW.email, COALESCE(NEW.project_id, 0), NEW.open, NEW.unread, NEW.replied)
  ON CONFLICT (email, project_id) DO UPDATE SET open_n = open_n + excluded.open_n, unread_n = unread_n + excluded.unread_n, replied_n = replied_n + excluded.replied_n;
END`,
  `CREATE TRIGGER follow_counts_delete AFTER DELETE ON follows BEGIN
  UPDATE follow_counts SET open_n = open_n - OLD.open, unread_n = unread_n - OLD.unread, replied_n = replied_n - OLD.replied
  WHERE email = OLD.email AND project_id = COALESCE(OLD.project_id, 0);
END`,
];

const FOLLOW_TRIGGERS_REBUILT = [
  `CREATE TRIGGER follows_item_insert AFTER INSERT ON items BEGIN
  ${FOLLOW_INSERT}
  ${FOLLOW_ROW("NEW.reporter_email", "items i WHERE i.id = NEW.id")};
  ${FOLLOW_INSERT}
  ${FOLLOW_ROW("NEW.reporter_email", "items i WHERE i.id = NEW.duplicate_of")};
  ${FOLLOW_INSERT}
  ${FOLLOW_ROW("d.reporter_email", "items i JOIN items d ON d.duplicate_of = i.id WHERE i.id = NEW.id")};
END`,
  `CREATE TRIGGER follows_item_owner AFTER UPDATE OF reporter_email, duplicate_of ON items
WHEN OLD.reporter_email IS NOT NEW.reporter_email OR OLD.duplicate_of IS NOT NEW.duplicate_of
BEGIN
  DELETE FROM follows WHERE email = OLD.reporter_email AND item_id IN (OLD.id, OLD.duplicate_of) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.id = follows.item_id AND x.reporter_email = follows.email) AND NOT EXISTS (SELECT 1 FROM items x WHERE x.duplicate_of = follows.item_id AND x.reporter_email = follows.email);
  ${FOLLOW_INSERT}
  ${FOLLOW_ROW("NEW.reporter_email", "items i WHERE i.id = NEW.id")};
  ${FOLLOW_INSERT}
  ${FOLLOW_ROW("NEW.reporter_email", "items i WHERE i.id = NEW.duplicate_of")};
END`,
  `CREATE TRIGGER follows_item_change AFTER UPDATE OF activity_at, open, project_id ON items
WHEN OLD.activity_at IS NOT NEW.activity_at OR OLD.open IS NOT NEW.open OR OLD.project_id IS NOT NEW.project_id
BEGIN
  ${FOLLOWS_FRESH}
  WHERE item_id = NEW.id;
END`,
  `CREATE TRIGGER follows_read_insert AFTER INSERT ON reads BEGIN
  ${FOLLOWS_FRESH}
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END`,
  `CREATE TRIGGER follows_read_update AFTER UPDATE ON reads BEGIN
  ${FOLLOWS_FRESH}
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
  ${FOLLOWS_FRESH}
  WHERE email = NEW.actor_email AND item_id = NEW.item_id;
END`,
  `CREATE TRIGGER follows_read_delete AFTER DELETE ON reads BEGIN
  ${FOLLOWS_FRESH}
  WHERE email = OLD.actor_email AND item_id = OLD.item_id;
END`,
  `CREATE TRIGGER follows_comment_insert AFTER INSERT ON comments BEGIN
  ${FOLLOWS_FRESH}
  WHERE item_id = NEW.item_id;
END`,
  `CREATE TRIGGER follows_comment_update AFTER UPDATE OF item_id, author_email, created_at ON comments BEGIN
  ${FOLLOWS_FRESH}
  WHERE item_id IN (OLD.item_id, NEW.item_id);
END`,
  `CREATE TRIGGER follows_comment_delete AFTER DELETE ON comments BEGIN
  ${FOLLOWS_FRESH}
  WHERE item_id = OLD.item_id;
END`,
];


async function shapeOf(DB) {
  const [objects, columns, progress] = await DB.batch([
    DB.prepare("SELECT type, name, sql FROM sqlite_master WHERE type IN ('table', 'index', 'trigger')"),
    DB.prepare(`SELECT m.name FROM sqlite_master m JOIN pragma_table_info(m.name) p WHERE m.type = 'table' AND m.name IN (${HOST_COLUMNS.map((t) => `'${t}'`).join(", ")}) AND p.name = 'host'`),
    DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(PROGRESS_KEY),
  ]);
  const of = (type) => objects.results.filter((r) => r.type === type);
  const names = new Set(of("table").map((r) => r.name));
  const indexed = new Set(of("index").map((r) => r.name));
  const triggers = { results: of("trigger") };
  const hosted = HOST_COLUMNS.filter((t) => columns.results.some((r) => r.name === t));
  return {
    ready: names.has("project_hooks") && names.has("project_github") && names.has("github_seen"),
    tables: LEGACY_TABLES.filter((t) => names.has(t)).reverse(),
    columns: hosted,
    counts: COUNT_TABLES.some((t) => hosted.includes(t)) || OLD_INDEXES.some((x) => indexed.has(x)),
    follows: triggers.results.some((r) => FOLLOW_TRIGGERS.includes(r.name) && /\bhost\b/i.test(r.sql || "")),
    progress: progress.results.length > 0 ? K.parseJson(progress.results[0].value, null) : null,
  };
}

const gone = (shape) => shape.tables.length === 0 && shape.columns.length === 0 && !shape.counts && !shape.follows;

async function waitingOf(DB, shape) {
  if (!shape.columns.includes("items") || !shape.tables.includes("hosts")) return 0;
  const row = await DB.prepare("SELECT count(*) AS n FROM items i JOIN hosts h ON h.host = i.host WHERE i.project_id IS NULL AND h.project_id IS NOT NULL").first();
  return row ? row.n : 0;
}

function stepsOf(shape, waiting) {
  return [
    ...(shape.progress ? [] : ["start"]),
    ...Array.from({ length: Math.ceil(waiting / MOVE) }, () => "move"),
    ...(shape.counts ? ["counts"] : []),
    ...(shape.follows ? ["triggers"] : []),
    ...DROPPED_COLUMNS.filter((t) => shape.columns.includes(t)),
    ...(shape.tables.length > 0 ? ["tables"] : []),
  ];
}

async function countsOf(DB, shape) {
  const has = (t) => shape.tables.includes(t);
  const hostOf = shape.columns.includes("items");
  const statements = [
    ...shape.tables.map((t) => DB.prepare(`SELECT count(*) AS n FROM "${t}"`)),
    ...shape.columns.map((t) => DB.prepare(`SELECT count(*) AS n FROM "${t}" WHERE host IS NOT NULL AND host <> ''`)),
    DB.prepare(
      `SELECT count(*) AS cards, COALESCE(sum(project_id IS NULL), 0) AS unplaced, COALESCE(sum(page_url <> ''), 0) AS pages,
         (SELECT count(*) FROM attachments) AS attachments, (SELECT count(*) FROM attachments WHERE role = 'screenshot') AS screenshots FROM items`,
    ),
  ];
  if (hostOf) {
    const sited = has("hosts");
    statements.push(
      DB.prepare(
        `WITH hosted AS (SELECT host FROM items WHERE host IS NOT NULL AND host <> ''${sited ? " UNION SELECT host FROM hosts" : ""})
         SELECT x.host,
           ${sited ? "(SELECT p.name FROM hosts h JOIN projects p ON p.id = h.project_id WHERE h.host = x.host)" : "NULL"} AS project,
           (SELECT count(*) FROM items i WHERE i.host = x.host) AS cards,
           (SELECT count(*) FROM items i WHERE i.host = x.host AND i.open = 1) AS open,
           (SELECT count(*) FROM items i WHERE i.host = x.host AND i.project_id IS NULL) AS unplaced,
           (SELECT count(*) FROM items i WHERE i.host = x.host AND i.page_url <> '') AS pages,
           (SELECT count(*) FROM attachments a JOIN items i ON i.id = a.item_id WHERE i.host = x.host) AS attachments,
           (SELECT count(*) FROM attachments a JOIN items i ON i.id = a.item_id WHERE i.host = x.host AND a.role = 'screenshot') AS screenshots,
           ${has("hooks") ? "(SELECT count(*) FROM hooks k WHERE k.host = x.host)" : "0"} AS hooks,
           ${has("hooks") && sited ? "(SELECT count(*) FROM hooks k WHERE k.host = x.host AND NOT EXISTS (SELECT 1 FROM hosts h JOIN project_hooks ph ON ph.project_id = h.project_id WHERE h.host = k.host AND ph.service = k.service AND ph.url_sealed = k.url_sealed))" : has("hooks") ? "(SELECT count(*) FROM hooks k WHERE k.host = x.host)" : "0"} AS hooks_lost,
           ${has("github") ? "(SELECT g.repo FROM github g WHERE g.host = x.host)" : "NULL"} AS github,
           ${has("github") && sited ? "(SELECT g.repo FROM github g WHERE g.host = x.host AND NOT EXISTS (SELECT 1 FROM hosts h JOIN project_github pg ON pg.project_id = h.project_id WHERE h.host = g.host AND lower(pg.repo) = lower(g.repo)))" : has("github") ? "(SELECT g.repo FROM github g WHERE g.host = x.host)" : "NULL"} AS github_lost
         FROM hosted x ORDER BY x.host`,
      ),
    );
  }
  const out = await DB.batch(statements);
  const tables = shape.tables.map((name, i) => ({ name, rows: out[i].results[0].n }));
  const columns = shape.columns.map((table, i) => ({ table, column: "host", filled: out[shape.tables.length + i].results[0].n }));
  const cards = out[shape.tables.length + shape.columns.length].results[0];
  const hosts = hostOf ? out[out.length - 1].results : [];
  return { tables, columns, cards, hosts };
}

function plan(shape, counts, steps) {
  return {
    tables: counts.tables,
    columns: counts.columns,
    indexes: HOST_INDEXES,
    rebuilt: COUNT_TABLES,
    hosts: counts.hosts.map((h) => ({
      host: h.host,
      project: h.project ?? null,
      without_project: h.unplaced,
      cards: h.cards,
      open: h.open,
      pages: h.pages,
      attachments: h.attachments,
      screenshots: h.screenshots,
      hooks: h.hooks,
      github: h.github ?? null,
      hooks_lost: h.hooks_lost,
      github_lost: h.github_lost ?? null,
      connections_kept: h.hooks_lost === 0 && (h.github_lost ?? null) === null,
    })),
    cards: { total: counts.cards.cards, without_project: counts.cards.unplaced, with_page: counts.cards.pages, attachments: counts.cards.attachments, screenshots: counts.cards.screenshots },
    keeps: KEEPS,
    steps: steps.length,
    step_names: steps,
  };
}

function requireKey(c) {
  if (c.keyId !== "p99") K.fail(403, KEY_ONLY);
}

async function purgeShape(c) {
  requireKey(c);
  const shape = await shapeOf(c.env.DB);
  if (gone(shape)) return { shape, done: true };
  if (!shape.ready) K.fail(409, NOT_READY);
  return { shape, done: false };
}

async function setting(DB, key) {
  const row = await DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(key).first();
  return row ? K.parseJson(row.value, null) : null;
}

const SAVE = "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at";
const save = (c, key, value) => c.env.DB.prepare(SAVE).bind(key, JSON.stringify(value), c.now);

async function dryRun(c) {
  K.requireEmptyBody(c);
  const { shape, done } = await purgeShape(c);
  if (done) return K.json(200, { purged: true, nothing: NOTHING, last: await setting(c.env.DB, PURGED_KEY) });
  const { DB } = c.env;
  const steps = stepsOf(shape, await waitingOf(DB, shape));
  const started = shape.progress;
  return K.json(200, {
    purged: false,
    dry_run: true,
    ...plan(shape, await countsOf(DB, shape), steps),
    ...(started ? { started: { at: started.at, by: started.by, steps_done: started.steps } } : {}),
  });
}

function carries(DB, shape) {
  const has = (t) => shape.tables.includes(t);
  return [
    ...(has("hooks") && has("hosts") ? [DB.prepare(CARRY_HOOKS)] : []),
    ...(has("github") && has("hosts") ? [DB.prepare(CARRY_GITHUB)] : []),
    ...(has("github_deliveries") ? [DB.prepare(CARRY_SEEN)] : []),
  ];
}

function statementsOf(DB, step, shape) {
  const bump = DB.prepare("UPDATE changes SET n = n + 1");
  if (step === "counts") {
    return [
      ...COUNT_TRIGGERS.map((t) => DB.prepare(`DROP TRIGGER IF EXISTS ${t}`)),
      ...HOST_INDEXES.map((x) => DB.prepare(`DROP INDEX IF EXISTS ${x}`)),
      ...COUNTS_REBUILT.map((sql) => DB.prepare(sql)),
      bump,
    ];
  }
  if (step === "triggers") return [...FOLLOW_TRIGGERS.map((t) => DB.prepare(`DROP TRIGGER IF EXISTS ${t}`)), ...FOLLOW_TRIGGERS_REBUILT.map((sql) => DB.prepare(sql))];
  if (DROPPED_COLUMNS.includes(step)) return [DB.prepare(`ALTER TABLE ${step} DROP COLUMN host`), bump];
  return [...carries(DB, shape), ...shape.tables.map((t) => DB.prepare(`DROP TABLE IF EXISTS "${t}"`)), bump];
}

function didOf(step, moved, shape) {
  if (step === "start") return "noted what the purge drops and moves";
  if (step === "move") return `moved ${moved} ${moved === 1 ? "card" : "cards"} into their sites' projects`;
  if (step === "counts") return `rebuilt ${COUNT_TABLES.join(", ")} per project and dropped the site indexes`;
  if (step === "triggers") return "rewrote the follow triggers without the site";
  if (DROPPED_COLUMNS.includes(step)) return `dropped ${step}.host`;
  return `carried the last hooks and GitHub links and dropped ${shape.tables.join(", ")}`;
}

async function runPurge(c) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const { shape, done } = await purgeShape(c);
  if (done) return K.json(200, { purged: true, nothing: NOTHING, last: await setting(c.env.DB, PURGED_KEY) });
  if (body.yes !== true) K.fail(400, ASK_YES);
  const { DB } = c.env;
  const steps = stepsOf(shape, await waitingOf(DB, shape));
  const step = steps[0];
  if (step === "start") {
    const begun = { at: c.now, by: c.actor ? c.actor.email : null, moved: 0, steps: 1, plan: plan(shape, await countsOf(DB, shape), steps) };
    await save(c, PROGRESS_KEY, begun).run();
    return K.json(200, { purged: false, step: 1, of: steps.length, did: "noted what the purge drops and moves" });
  }
  const progress = shape.progress;
  let moved = 0;
  if (step === "move") {
    const out = await DB.batch(Array.from({ length: MOVE_BATCHES }, () => DB.prepare(BACKFILL)));
    moved = out.reduce((n, r) => n + (r.meta?.changes ?? 0), 0);
  }
  const next = { ...progress, moved: progress.moved + moved, steps: progress.steps + 1 };
  const did = didOf(step, moved, shape);
  const last = step === "tables";
  const record = { at: next.at, finished_at: c.now, by: next.by, moved: next.moved, steps: next.steps, tables: next.plan.tables, columns: next.plan.columns, hosts: next.plan.hosts.map((h) => ({ host: h.host, cards: h.cards })) };
  await DB.batch([
    ...(step === "move" ? [] : statementsOf(DB, step, shape)),
    ...(last ? [save(c, PURGED_KEY, record), DB.prepare("DELETE FROM settings WHERE key = ?1").bind(PROGRESS_KEY)] : [save(c, PROGRESS_KEY, next)]),
  ]);
  if (step !== "move") K.forgetDirectory();
  console.log(`purge step ${next.steps} of ${progress.steps + steps.length}: ${did}`);
  if (!last) return K.json(200, { purged: false, step: next.steps, of: progress.steps + steps.length, did });
  return K.json(200, { purged: true, step: next.steps, of: next.steps, did, moved: next.moved, last: record, ...next.plan, steps: next.steps });
}

export const PURGE_ROUTES = [
  ["GET", /^\/hosts\/purge$/, dryRun, {}],
  ["POST", /^\/hosts\/purge$/, runPurge, {}],
];

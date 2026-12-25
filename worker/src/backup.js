export const BACKUP_PREFIX = "backups/";
export const BACKUP_TABLES = [
  { name: "labels", size: "length(name) + 100", lane: true },
  { name: "boards", size: "length(name) + 200", lane: true },
  { name: "board_columns", size: "50", refs: { board_id: "boards", label_id: "labels" } },
  { name: "projects", size: "length(name) + 100", cut: true },
  { name: "project_order", size: "length(email) + 60", cut: true },
  {
    name: "items",
    size: "length(title) + length(body) + length(search_text) + length(context_json) + length(marks_json) + length(reporter_json) + length(page_url) + coalesce(length(people), 0) + 500",
    cut: true,
    forward: "duplicate_of",
    refs: { label_id: "labels" },
  },
  { name: "comments", size: "length(body) + 300", cut: true, item: true },
  { name: "turns", size: "length(email) + 300", cut: true, item: true },
  { name: "talks", size: "length(email) + 200", cut: true, item: true },
  { name: "attachments", size: "length(name) + 400", cut: true, item: true },
  { name: "events", size: "length(detail_json) + 200", cut: true, item: true },
  { name: "reads", size: "150", cut: true, item: true },
  { name: "reactions", size: "length(email) + coalesce(length(giver_via), 0) + 80", cut: true },
  { name: "pins", size: "length(email) + 60", cut: true, item: true },
  { name: "seen", size: "length(email) + 60", cut: true, item: true },
  { name: "reports", size: "length(by_email) + length(note) + 200", cut: true, item: true },
  { name: "builds", size: "200", cut: true },
  { name: "build_items", size: "length(subject) + 150", cut: true, item: true },
  { name: "landings", size: "150", cut: true, item: true },
  { name: "codes", size: "length(grant_json) + 500", cut: true },
  { name: "code_devices", size: "length(token_hash) + 100", cut: true },
  { name: "board_positions", size: "length(key) + 50", cut: true, item: true, refs: { board_id: "boards", label_id: "labels" } },
  { name: "project_hooks", size: "length(url_sealed) + length(events_json) + 200", cut: true },
  { name: "project_github", size: "length(repo) + length(seed) + 200", cut: true },
  { name: "github_links", size: "length(repo) + coalesce(length(url), 0) + 200", cut: true, item: true },
  { name: "mail", size: "length(COALESCE(sender, '')) + length(COALESCE(note, '')) + 100", cut: true },
  { name: "mail_optouts", size: "length(email) + 100", cut: true, item: true },
  { name: "email_on", size: "length(email) + 100", cut: true },
  { name: "blocks", size: "length(email) + length(blocked) + 60", cut: true },
  { name: "set_up", size: "length(email) + 60", cut: true },
  { name: "people", size: "length(email) + length(username) + coalesce(length(avatar), 0) + coalesce(length(prefs), 0) + 100", cut: true },
  { name: "settings", size: "length(value) + 100", cut: true, only: "key NOT IN ('restore', 'link_sent', 'link_accepted')" },
  { name: "deletions", size: "length(r2_key) + 100", cut: true },
  { name: "sqlite_sequence", size: "length(name) + 50" },
];
export const STORE_TABLES = [
  { name: "profiles", size: "length(email) + length(name) + length(username) + coalesce(length(avatar), 0) + 100", rowid: true },
  { name: "seats", size: "length(space) + length(email) + 50" },
  { name: "prefs", size: "length(email) + length(value) + 100" },
  { name: "set_up", size: "length(email) + 60" },
  { name: "links", size: "length(handle) + length(host) + length(name) + length(url) + length(key_hash) + 200" },
  { name: "link_seats", size: "length(handle) + length(email) + 80" },
  { name: "link_gone", size: "length(handle) + length(host) + 60", merge: true },
  { name: "door_devices", size: "length(token_hash) + length(email) + length(session) + 120" },
];
export const STORE_LEFT_OUT = Object.freeze({
  spaces: "each deploy writes a space's link again",
  member_checks: "each deploy writes a space's link again",
  door_spaces: "each deploy writes the shared board's list again",
  hops: "a hand-off to a space lives one minute",
  door_codes: "it is no longer written, and a later release drops it",
  door_mailed: "a mailed code lives twelve hours at most",
  door_sessions: "sign-ins stay as they are through a restore",
  door_signins: "it goes with the sign-ins, which stay as they are",
  door_known: "the browsers a person signed in from stay as they are",
  door_record: "what happened stays on record through a restore",
  door_limits: "rate counters are deleted after a day",
  door_device_proofs: "a challenge hash lives ten minutes, and the app asks for a new one",
  forgotten: "a forgotten e-mail stays forgotten through a restore",
  connections: "a restore leaves the connections as they are; a person can connect again",
  connection_spaces: "it belongs to connections",
  settings: "it holds the restore's own record",
  backup_runs: "it is the list of backups itself",
});
const BACKUP_PAGE_ROWS = 1000;
const BACKUP_PAGE_BYTES = 128 * 1024;
const BACKUP_STEP_PAGES = 24;
const BACKUP_STEP_BYTES = 3 * 1024 * 1024;
const RESTORE_STEP_PAGES = 6;
const STORE_RESTORE_STEP_PAGES = 12;
const RESTORE_STEP_BYTES = 512 * 1024;
const LIST_LIMIT = 1000;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const BACKUP_HOUR = 3;
export const RESTORE_KEY = "restore";
export const BACKUPS_KEPT = 7;
export const STORE_BACKUPS_KEPT = 14;
const RESTORE_HOLD_MS = 86400000;
const USAGE_RETAIN_DAYS = 7;
const BRANCH_BUILD_RETAIN_DAYS = 30;
const UNSTARTED_CONNECTION_DAYS = 1;
const PAST_CONNECTION_DAYS = 90;

function marksOf(tables) {
  return `json_object(${tables
    .filter((t) => t.cut)
    .map((t) => `'${t.name}', (SELECT coalesce(max(rowid), 0) FROM ${t.name})`)
    .join(", ")})`;
}

function spaceChores(DB, nowDate) {
  const branchCutoff = new Date(nowDate.getTime() - BRANCH_BUILD_RETAIN_DAYS * 86400000).toISOString();
  const stale = `SELECT host, branch FROM builds WHERE branch <> 'main' AND announced_at < ?1`;
  return [
    DB.prepare("DELETE FROM usage WHERE day < ?1").bind(new Date(nowDate.getTime() - USAGE_RETAIN_DAYS * 86400000).toISOString().slice(0, 10)),
    DB.prepare(`DELETE FROM build_items WHERE (host, branch) IN (${stale})`).bind(branchCutoff),
    DB.prepare(`DELETE FROM builds WHERE (host, branch) IN (${stale})`).bind(branchCutoff),
    DB.prepare("DELETE FROM connections WHERE CASE WHEN started_at IS NULL THEN grant_until < ?1 ELSE COALESCE(ended_at, min(until, refresh_until)) < ?2 END").bind(
      new Date(nowDate.getTime() - UNSTARTED_CONNECTION_DAYS * 86400000).toISOString(),
      new Date(nowDate.getTime() - PAST_CONNECTION_DAYS * 86400000).toISOString(),
    ),
  ];
}

const STEP = { pages: BACKUP_STEP_PAGES, bytes: BACKUP_STEP_BYTES };
export const LEGACY_TABLES = ["github_deliveries", "github", "hooks", "hosts"];

async function legacyClears(DB) {
  const { results } = await DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify(LEGACY_TABLES))
    .all();
  const present = new Set(results.map((r) => r.name));
  return LEGACY_TABLES.filter((name) => present.has(name)).map((name) => DB.prepare(`DELETE FROM "${name}"`));
}

export const SPACE_BACKUP = { tables: BACKUP_TABLES, marks: marksOf(BACKUP_TABLES), chores: spaceChores, legacy: legacyClears, kept: BACKUPS_KEPT, ...STEP };
export const STORE_BACKUP = { tables: STORE_TABLES, marks: marksOf(STORE_TABLES), chores: () => [], kept: STORE_BACKUPS_KEPT, restorePages: STORE_RESTORE_STEP_PAGES, ...STEP };

function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function backupDue(last, nowDate) {
  if (!last) return true;
  const today = nowDate.toISOString().slice(0, 10);
  if (last.date >= today) return false;
  if (nowDate.getUTCHours() >= BACKUP_HOUR) return true;
  return last.date < new Date(nowDate.getTime() - 86400000).toISOString().slice(0, 10);
}

export function doomedDates(runs, kept = BACKUPS_KEPT) {
  return runs
    .filter((r) => r.finished_at)
    .map((r) => r.date)
    .sort()
    .reverse()
    .slice(kept);
}

export function restoreHolds(state, nowDate) {
  if (!state) return false;
  const at = Date.parse(state.at);
  return Number.isFinite(at) && nowDate.getTime() - at < RESTORE_HOLD_MS;
}

export async function restoreRecord(DB) {
  const row = await DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(RESTORE_KEY).first();
  return parseJson(row?.value ?? "null", null);
}

export function pageKey(date, table, page) {
  return `${BACKUP_PREFIX}${date}/${table}-${String(page).padStart(4, "0")}.json`;
}

export function pageQuery(table, marks, afterRowid, rows = BACKUP_PAGE_ROWS) {
  const binds = [afterRowid, rows];
  let within = "rowid > ?1";
  if (table.cut) {
    binds.push(marks[table.name] ?? 0);
    within += ` AND rowid <= ?${binds.length}`;
  }
  if (table.item) {
    binds.push(marks.items ?? 0);
    within += ` AND item_id <= ?${binds.length}`;
  }
  if (table.only) within += ` AND ${table.only}`;
  const sql = `SELECT rowid AS _rowid, *, (${table.size}) AS _size FROM ${table.name} WHERE ${within} ORDER BY rowid LIMIT ?2`;
  return { sql, binds };
}

export function pageRows(rows, bytes = BACKUP_PAGE_BYTES) {
  const kept = [];
  let running = 0;
  for (const { _size, ...row } of rows) {
    running += Number(_size) || 0;
    if (kept.length > 0 && running > bytes) break;
    kept.push(row);
  }
  return kept;
}

export function cutRows(table, marks, rows) {
  if (!table.forward) return rows;
  const mark = marks[table.name] ?? 0;
  return rows.map((row) => (row[table.forward] !== null && row[table.forward] > mark ? { ...row, [table.forward]: null } : row));
}

export function pullLanes(table, rows, held, snapshot) {
  const known = {};
  const live = {};
  const pulled = {};
  const dropped = [];
  const kept = [];
  for (const lane of new Set(Object.values(table.refs))) {
    known[lane] = new Set(held[lane] ?? []);
    live[lane] = new Map((snapshot[lane] ?? []).map((r) => [r.id, r]));
    pulled[lane] = [];
  }
  for (const row of rows) {
    let whole = true;
    for (const [column, lane] of Object.entries(table.refs)) {
      const id = row[column];
      if (known[lane].has(id)) continue;
      const found = live[lane].get(id);
      if (!found) {
        whole = false;
        continue;
      }
      known[lane].add(id);
      pulled[lane].push(found);
    }
    if (whole) kept.push(row);
    else dropped.push(row._rowid);
  }
  return { rows: kept, pulled, dropped };
}

export function forwardOf(table, rows, pending, page) {
  const found = new Set(rows.map((r) => r._rowid));
  const last = rows.length > 0 ? rows[rows.length - 1]._rowid : 0;
  return [
    ...pending.filter(([, target]) => !found.has(target)),
    ...rows.filter((r) => r[table.forward] !== null && r[table.forward] > last).map((r) => [r._rowid, r[table.forward], page]),
  ];
}

async function startRun(env, date, nowDate, kind) {
  const { DB } = env;
  const now = nowDate.toISOString();
  await DB.batch([
    DB.prepare("INSERT OR REPLACE INTO backup_runs (date, started_at) VALUES (?1, ?2)").bind(date, now),
    ...kind.chores(DB, nowDate),
    DB.prepare(`UPDATE backup_runs SET marks_json = ${kind.marks}, held_json = '{}' WHERE date = ?1`).bind(date),
  ]);
  return DB.prepare("SELECT * FROM backup_runs WHERE date = ?1").bind(date).first();
}

async function sweepRun(env, run) {
  let cursor;
  do {
    const listed = await env.BUCKET.list({ prefix: `${BACKUP_PREFIX}${run.date}/`, cursor, include: ["customMetadata"] });
    const stale = listed.objects.filter((o) => o.customMetadata?.run !== run.started_at).map((o) => o.key);
    if (stale.length > 0) await env.BUCKET.delete(stale);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
}

async function putPage(env, run, now, table, page, rows) {
  const text = JSON.stringify({ run: run.started_at, exported_at: now, table, page, rows });
  await env.BUCKET.put(pageKey(run.date, table, page), text, {
    httpMetadata: { contentType: "application/json" },
    customMetadata: { run: run.started_at },
  });
  return text.length;
}

async function clearForward(env, run, now, table, held) {
  const byPage = new Map();
  for (const [id, , page] of held.forward ?? []) byPage.set(page, [...(byPage.get(page) ?? []), id]);
  for (const [page, ids] of byPage) {
    const object = await env.BUCKET.get(pageKey(run.date, table.name, page));
    if (!object) continue;
    const body = JSON.parse(await object.text());
    const rows = body.rows.map((row) => (ids.includes(row._rowid) ? { ...row, [table.forward]: null } : row));
    await putPage(env, run, now, table.name, page, rows);
  }
  held.cleared = [...(held.cleared ?? []), ...(held.forward ?? []).map(([id]) => id)];
  held.forward = [];
}

export async function backupStep(env, nowDate = new Date(), kind = SPACE_BACKUP) {
  const tables = kind.tables;
  const { DB } = env;
  const now = nowDate.toISOString();
  if (restoreHolds(await restoreRecord(DB), nowDate)) return;
  let run = await DB.prepare("SELECT * FROM backup_runs WHERE finished_at IS NULL ORDER BY date DESC LIMIT 1").first();
  if (!run) {
    const last = await DB.prepare("SELECT date, started_at FROM backup_runs ORDER BY date DESC LIMIT 1").first();
    if (!backupDue(last, nowDate)) return;
    run = await startRun(env, now.slice(0, 10), nowDate, kind);
  } else if (run.marks_json === null || run.held_json === null) {
    run = await startRun(env, run.date, nowDate, kind);
  }
  const rows = parseJson(run.rows_json, {});
  const marks = parseJson(run.marks_json, {});
  const held = parseJson(run.held_json, {});
  held.pages ??= {};
  let { table_index: tableIndex, after_rowid: afterRowid, page, pages } = run;
  let written = 0;
  let want = BACKUP_PAGE_ROWS;
  for (let step = 0; step < kind.pages && written < kind.bytes && tableIndex < tables.length; step++) {
    const table = tables[tableIndex];
    const { sql, binds } = pageQuery(table, marks, afterRowid, want);
    const read = DB.prepare(sql).bind(...binds);
    const lanes = table.refs ? [...new Set(Object.values(table.refs))] : [];
    const [{ results: fetched }, ...snapshots] =
      lanes.length > 0 ? await DB.batch([read, ...lanes.map((lane) => DB.prepare(`SELECT rowid AS _rowid, * FROM ${lane}`))]) : [await read.all()];
    const results = pageRows(fetched);
    want = results.length < fetched.length ? results.length : fetched.length === want ? Math.min(BACKUP_PAGE_ROWS, want * 2) : BACKUP_PAGE_ROWS;
    let kept = cutRows(table, marks, results);
    if (table.refs) {
      const snapshot = Object.fromEntries(lanes.map((lane, i) => [lane, snapshots[i].results]));
      const pull = pullLanes(table, kept, held, snapshot);
      kept = pull.rows;
      if (pull.dropped.length > 0) {
        held.dropped ??= {};
        held.dropped[table.name] = [...(held.dropped[table.name] ?? []), ...pull.dropped];
      }
      for (const lane of lanes) {
        if (pull.pulled[lane].length === 0) continue;
        held.pages[lane] = (held.pages[lane] ?? 0) + 1;
        written += await putPage(env, run, now, lane, held.pages[lane], pull.pulled[lane]);
        pages += 1;
        held[lane] = [...(held[lane] ?? []), ...pull.pulled[lane].map((r) => r.id)];
        rows[lane] = (rows[lane] || 0) + pull.pulled[lane].length;
      }
    }
    if (results.length > 0 || page === 0) {
      page += 1;
      written += await putPage(env, run, now, table.name, page, kept);
      pages += 1;
      rows[table.name] = (rows[table.name] || 0) + kept.length;
      if (table.lane) {
        held[table.name] = [...(held[table.name] ?? []), ...kept.map((r) => r.id)];
        held.pages[table.name] = page;
      }
      if (table.forward) held.forward = forwardOf(table, kept, held.forward ?? [], page);
    }
    if (results.length === 0) {
      if (table.forward && (held.forward ?? []).length > 0) await clearForward(env, run, now, table, held);
      tableIndex += 1;
      afterRowid = 0;
      page = 0;
    } else {
      afterRowid = results[results.length - 1]._rowid;
    }
    await DB.prepare(
      `UPDATE backup_runs SET table_index = ?2, after_rowid = ?3, page = ?4, pages = ?5, rows_json = ?6, held_json = ?7
       WHERE date = ?1`,
    )
      .bind(run.date, tableIndex, afterRowid, page, pages, JSON.stringify(rows), JSON.stringify(held))
      .run();
  }
  if (tableIndex < tables.length) return;
  await sweepRun(env, run);
  await DB.prepare("UPDATE backup_runs SET finished_at = ?2 WHERE date = ?1").bind(run.date, now).run();
  await pruneBackups(env, kind.kept);
  const cleared = (held.cleared ?? []).length > 0 ? `; merge pointer cleared on cards ${held.cleared.join(", ")}, their target deleted mid-run` : "";
  const dropped = Object.entries(held.dropped ?? {})
    .map(([name, ids]) => `; ${name} rows ${ids.join(", ")} left out, their lane gone`)
    .join("");
  console.log(`backup ${run.date} finished: ${pages} pages${cleared}${dropped}`);
}

async function pruneBackups(env, kept) {
  const { results } = await env.DB.prepare("SELECT date, finished_at FROM backup_runs").all();
  for (const date of doomedDates(results, kept)) {
    let cursor;
    do {
      const listed = await env.BUCKET.list({ prefix: `${BACKUP_PREFIX}${date}/`, cursor });
      const keys = listed.objects.map((o) => o.key);
      if (keys.length > 0) await env.BUCKET.delete(keys);
      cursor = listed.truncated ? listed.cursor : undefined;
    } while (cursor);
    await env.DB.prepare("DELETE FROM backup_runs WHERE date = ?1").bind(date).run();
  }
}

export function isDate(raw) {
  return typeof raw === "string" && DATE.test(raw);
}

async function sizes(env) {
  const by = new Map();
  let cursor;
  do {
    const listed = await env.BUCKET.list({ prefix: BACKUP_PREFIX, cursor, limit: LIST_LIMIT, include: ["customMetadata"] });
    for (const o of listed.objects) {
      const date = o.key.slice(BACKUP_PREFIX.length, BACKUP_PREFIX.length + 10);
      const run = o.customMetadata?.run ?? null;
      const seen = by.get(date) ?? [];
      seen.push({ run, size: o.size ?? 0 });
      by.set(date, seen);
    }
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return by;
}

export async function backupsView(env) {
  const restoring = await restoreRecord(env.DB);
  const { results } = await env.DB.prepare("SELECT * FROM backup_runs ORDER BY date DESC").all();
  const held = await sizes(env);
  const backups = results.map((run) => {
    const done = run.finished_at !== null;
    const objects = (held.get(run.date) ?? []).filter((o) => !done || o.run === run.started_at);
    let rows = 0;
    for (const n of Object.values(parseJson(run.rows_json ?? "{}", {}))) rows += Number(n) || 0;
    return {
      date: run.date,
      done,
      started_at: run.started_at,
      finished_at: run.finished_at,
      pages: run.pages ?? 0,
      rows,
      bytes: objects.reduce((sum, o) => sum + o.size, 0),
    };
  });
  return {
    backups,
    restoring: restoring && typeof restoring.date === "string" ? { date: restoring.date, started_at: restoring.started_at ?? null, at: restoring.at ?? null } : null,
  };
}

function saveState(DB, state) {
  return DB.prepare(
    "INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
  ).bind(RESTORE_KEY, JSON.stringify(state), state.at);
}

async function heldPages(env, date, run) {
  let count = 0;
  let cursor;
  do {
    const listed = await env.BUCKET.list({ prefix: `${BACKUP_PREFIX}${date}/`, cursor, limit: LIST_LIMIT, include: ["customMetadata"] });
    count += listed.objects.filter((o) => o.customMetadata?.run === run).length;
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return count;
}

async function beginRestore(env, date, now, kind) {
  const { DB } = env;
  const run = await DB.prepare("SELECT * FROM backup_runs WHERE date = ?1").bind(date).first();
  if (!run || run.finished_at === null) kind.fail(404, `there is no finished backup of ${date}; ${kind.lists} lists them`);
  const held = await heldPages(env, date, run.started_at);
  if (held !== run.pages) kind.fail(409, `the backup of ${date} is missing pages (${held} of ${run.pages}); pick another date`);
  const kept = kind.keep ? await kind.keep(DB, now) : {};
  const state = { date, run: run.started_at, table: 0, page: 0, rows: {}, forward: [], ...kept, started_at: now, at: now };
  const legacy = kind.legacy ? await kind.legacy(DB) : [];
  const clears = [...kind.tables]
    .reverse()
    .filter((t) => t.name !== "sqlite_sequence" && !t.merge)
    .map((t) =>
      t.name === "settings" ? DB.prepare("DELETE FROM settings WHERE key <> ?1").bind(RESTORE_KEY) : DB.prepare(`DELETE FROM "${t.name}"`),
    );
  await DB.batch([
    saveState(DB, state),
    ...(kind.wipe ? kind.wipe(DB) : []),
    ...legacy,
    ...clears,
    DB.prepare("UPDATE backup_runs SET marks_json = NULL WHERE finished_at IS NULL"),
  ]);
  return state;
}

const field = (name) => `json_extract(value, '$."${name}"')`;

async function columnsOf(DB, table, rows) {
  const { results } = await DB.prepare(`PRAGMA table_info("${table}")`).all();
  const present = new Set(rows.flatMap((r) => Object.keys(r)));
  return results.map((r) => r.name).filter((n) => present.has(n));
}

export async function putRows(DB, table, rows, state) {
  let kept = rows;
  if (table.name === "settings") kept = rows.filter((r) => r.key !== RESTORE_KEY);
  if (kept.length === 0) return 0;
  const json = JSON.stringify(kept);
  if (table.name === "sqlite_sequence") {
    await DB.batch([
      DB.prepare(
        `UPDATE sqlite_sequence SET seq = max(seq, (SELECT ${field("seq")} FROM json_each(?1) WHERE ${field("name")} = sqlite_sequence.name))
         WHERE name IN (SELECT ${field("name")} FROM json_each(?1))`,
      ).bind(json),
      DB.prepare(
        `INSERT INTO sqlite_sequence (name, seq) SELECT ${field("name")}, ${field("seq")} FROM json_each(?1)
         WHERE ${field("name")} NOT IN (SELECT name FROM sqlite_sequence)`,
      ).bind(json),
    ]);
    return kept.length;
  }
  if (table.forward) {
    for (const row of kept) if (row[table.forward] !== null && row[table.forward] !== undefined) state.forward.push([row.id, row[table.forward]]);
  }
  const columns = await columnsOf(DB, table.name, kept);
  const names = columns.map((n) => `"${n}"`);
  const values = columns.map((n) => (n === table.forward ? "NULL" : field(n)));
  if (table.rowid) {
    names.unshift("rowid");
    values.unshift(field("_rowid"));
  }
  await DB.prepare(`INSERT${table.merge ? " OR IGNORE" : ""} INTO "${table.name}" (${names.join(", ")}) SELECT ${values.join(", ")} FROM json_each(?1)`)
    .bind(json)
    .run();
  return kept.length;
}

function progress(state, done, tables) {
  return { date: state.date, done, table: Math.min(state.table, tables.length), tables: tables.length, rows: state.rows };
}

export async function restoreRun(env, date, nowDate, kind) {
  const { DB } = env;
  const { tables } = kind;
  const now = nowDate.toISOString();
  let state = await restoreRecord(DB);
  if (!state || state.date !== date) state = await beginRestore(env, date, now, kind);
  state.forward ??= [];
  state.rows ??= {};
  let pages = 0;
  let read = 0;
  while (pages < (kind.restorePages ?? RESTORE_STEP_PAGES) && read < RESTORE_STEP_BYTES && state.table < tables.length) {
    const table = tables[state.table];
    const object = await env.BUCKET.get(pageKey(date, table.name, state.page + 1));
    if (!object) {
      state.table += 1;
      state.page = 0;
      continue;
    }
    const text = await object.text();
    const body = JSON.parse(text);
    if (body.run !== state.run) kind.fail(409, `the backup of ${date} changed while it was being restored; run ${kind.again} again`);
    const n = await putRows(DB, table, body.rows ?? [], state);
    state.rows[table.name] = (state.rows[table.name] ?? 0) + n;
    state.page += 1;
    pages += 1;
    read += text.length;
  }
  state.at = now;
  if (state.table < tables.length) {
    await saveState(DB, state).run();
    return progress(state, false, tables);
  }
  await DB.batch([...(kind.finish ? kind.finish(DB, state) : []), DB.prepare("DELETE FROM settings WHERE key = ?1").bind(RESTORE_KEY)]);
  if (kind.after) kind.after();
  return progress(state, true, tables);
}

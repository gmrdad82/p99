import { OPEN_TURN, asksAgent, footOut, settledStatement, talkOut } from "./turns.js";
import { EVENT_INSERT, K, actorBinds, handled, handlingOf } from "./kit.js";
import { CARDS_BOARD_SQL, LANES, laneIndex, laneOfSql, personOf, projectName } from "./cards.js";
import { LABEL_COLUMNS, LABEL_JOIN, LANE_ROWS, MOVED, RESOLUTIONS, boardView, inView, labelChangeStatements, placeBetween, placeIn, placeNear, pushOf } from "./boards.js";
import { cardsBoard, noteText, writeNote } from "./cards-write.js";
import { peopleOf } from "./people.js";
import { UNKNOWN, usernameSql } from "./usernames.js";
import { peopleOut, tookPart } from "./took-part.js";
import { findIds, findPhrase, namedBy, sameFolded } from "./text.js";
import { projectsAsked, requireEditorOf, viewSql } from "./grants.js";
import { avatarUrl } from "./avatars.js";
import { projectIcon, spaceIcon } from "./icons.js";
import { orderedProjects, projectActives, reachedProjects } from "./spaces.js";
import { shared } from "./etag.js";
import { watch } from "./waiters.js";
import { DUE_FOR, UNSHELVED, addDays, datedParts, dueFrom, spaceDay, unseenSql } from "./due.js";
import { GONE_SQL, SEQ_SQL, applyDelta, keepSnap, readSnap, shiftGroups, trimDone } from "./snapshot.js";
import { generateNKeysBetween } from "./order.js";
import { LANES_SQL, lastChangeSql, markSql, marksOf, sourceOf, statusesOf } from "./lanes.js";

export const BOARDS_GONE = "boards are one per space; see p99 board";

const DONE = LANES.length - 1;
const MAX_KEY_CHARS = 40;
export function laneOf(lanes, to) {
  const at = laneIndex(to);
  if (at >= 0) return lanes[at] ?? null;
  const named = namedBy(lanes, to, (l) => l.name);
  if (named.length === 0 && sameFolded(to, "landed")) return lanes[LANES.length - 1] ?? null;
  return named.length === 1 ? named[0] : null;
}

export function boardFilter(c, params) {
  const projects = [...new Set(projectsAsked(c, params.getAll("project").map(projectName)))];
  return { projects, source: sourceOf(params.get("source")), statuses: statusesOf(params), marks: marksOf(params) };
}

const DONE_DAYS = 35;
const MAX_FIND_CHARS = 200;
const LAST_EVENT = (column) => `(SELECT x.${column} FROM events x WHERE x.id = ${lastChangeSql("i")})`;

export function doneCut(params, now) {
  const raw = params.get("done");
  const q = (params.get("q") ?? "").trim();
  if (raw === null) {
    if (q !== "") K.fail(400, "q goes with done");
    return null;
  }
  if (!/^\d{1,6}$/.test(raw)) K.fail(400, "done must be a whole number of cards");
  if (q.length > MAX_FIND_CHARS) K.fail(400, `q must be at most ${MAX_FIND_CHARS} characters`);
  return { n: Number(raw), since: new Date(Date.parse(now) - DONE_DAYS * 864e5).toISOString(), q, words: q.toLowerCase().split(/\s+/).filter(Boolean) };
}

export function sinceOf(params, cut) {
  const raw = params.get("since");
  if (raw === null) return null;
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z)?\|(\d{1,15})(?:\|(\d{1,15}))?$/.exec(raw);
  if (!m) K.fail(400, "since must be the cursor a board answered");
  const at = m[1] ? new Date(Date.parse(m[1]) - SINCE_SLACK_MS).toISOString() : "";
  return { at, id: Number(m[2]), seq: Number(m[3] ?? 0) };
}

const SINCE_SLACK_MS = 60000;
const CURSOR_SQL = "SELECT (SELECT max(updated_at) FROM items) AS at, (SELECT max(id) FROM items) AS id";

function keySql() {
  const prefixes = Object.entries(K.KIND_PREFIXES ?? {}).map(([kind, prefix]) => `WHEN '${kind}' THEN '${prefix.toLowerCase()}'`);
  return `(CASE i.kind ${prefixes.join(" ")} ELSE 'bug' END || '-' || i.id)`;
}

function candidatesSql(w, at, bind) {
  const phrase = /[\d-]/.test(w) ? null : findPhrase(w);
  if (!phrase) return null;
  const kinds = Object.entries(K.KIND_PREFIXES ?? {})
    .filter(([kind, prefix]) => kind.includes(w) || prefix.toLowerCase().includes(w))
    .map(([kind]) => kind);
  return `i.id IN (${findIds(phrase, bind)}
      UNION SELECT id FROM items WHERE kind IN (SELECT value FROM json_each(${bind(JSON.stringify(kinds))}))
      UNION SELECT id FROM items WHERE project_id IN (SELECT id FROM projects WHERE instr(lower(name), ${at}) > 0)
      UNION SELECT id FROM items WHERE assignee IN (SELECT email FROM people WHERE instr(lower(username), ${at}) > 0)
      UNION SELECT id FROM items WHERE label_id IN (SELECT id FROM labels WHERE instr(lower(name), ${at}) > 0))`;
}

function findSql(words, bind) {
  if (words.length === 0) return null;
  const key = keySql();
  return words.map((w) => {
    const at = bind(w);
    const now = K.currentKey(w).toLowerCase();
    const fields = [
      `instr(${key}, ${now === w ? at : bind(now)}) > 0`,
      `instr(lower(i.title), ${at}) > 0`,
      `instr(i.kind, ${at}) > 0`,
      `i.project_id IN (SELECT id FROM projects WHERE instr(lower(name), ${at}) > 0)`,
      `i.assignee IN (SELECT email FROM people WHERE instr(lower(username), ${at}) > 0)`,
      `i.label_id IN (SELECT id FROM labels WHERE instr(lower(name), ${at}) > 0)`,
    ];
    const near = candidatesSql(w, at, bind);
    return near ? `${near} AND (${fields.join(" OR ")})` : `(${fields.join(" OR ")})`;
  }).join(" AND ");
}

const POOL_COLUMNS = "i.id, i.kind, i.project_id, i.title, i.created_at, i.assignee, i.mark, i.label_id, i.open, i.closed_at, i.reporter_email, i.reporter_name, i.reporter_agent, i.reporter_via, i.updated_at, i.due, i.due_set, i.people, i.comment_count";

const LIVE_PROJECT = "(i.project_id IS NULL OR i.project_id NOT IN (SELECT id FROM projects WHERE archived_at IS NOT NULL))";

function itemFilters(filter, bind) {
  const where = [];
  if (filter.projects.length > 0) where.push(`i.project_id IN (SELECT id FROM projects WHERE name IN (${filter.projects.map(bind).join(", ")}))`);
  if (filter.source !== null) where.push(`COALESCE(${LAST_EVENT("actor_agent")}, i.reporter_agent) = ${bind(filter.source)}`);
  const marked = markSql(filter.marks ?? [], bind);
  if (marked) where.push(marked);
  return where;
}

const LANED = laneOfSql("i.label_id");
const PICKED = `${LANED} AS laned,
      CASE WHEN ${LANED} IS NOT NULL THEN (SELECT bp.key FROM board_positions bp WHERE bp.board_id = ${CARDS_BOARD_SQL} AND bp.item_id = i.id AND bp.label_id = i.label_id) END AS ord,
      (SELECT json_array(x.at, x.actor_email, x.actor_agent, x.actor_via, x.kind, i.activity_at) FROM events x WHERE x.id = ${lastChangeSql("i")}) AS change`;

function poolSql(scope, done, bind, cut, since, keep) {
  const pick = `SELECT ${POOL_COLUMNS}, ${keep} AS keep, ${PICKED} FROM items i`;
  if (cut && since) {
    const at = bind(since.at);
    return `${pick} WHERE i.updated_at >= ${at} AND ${scope}
      UNION ALL ${pick} WHERE i.id > ${bind(since.id)} AND +i.updated_at < ${at} AND ${scope}`;
  }
  if (cut) {
    return `${pick} WHERE i.open = 1 AND ${scope}
      UNION ALL ${pick} WHERE i.open = 0 AND i.closed_at IS NULL AND ${done}
      UNION ALL SELECT * FROM (${pick} WHERE i.open = 0 AND i.closed_at IS NOT NULL AND ${done} ORDER BY i.closed_at DESC, i.id DESC
        LIMIT max(${bind(cut.n)}, (SELECT count(*) FROM items i WHERE i.open = 0 AND i.closed_at >= ${bind(cut.since)} AND ${done})))`;
  }
  if (since) {
    const at = bind(since.at);
    return `${pick} WHERE i.open = 1 AND ${scope}
      UNION ALL ${pick} WHERE +i.open = 0 AND i.updated_at >= ${at} AND ${done}
      UNION ALL ${pick} WHERE +i.open = 0 AND i.id > ${bind(since.id)} AND i.updated_at < ${at} AND ${done}`;
  }
  return `${pick} WHERE ${scope}`;
}

function keepSql(items, found) {
  const all = found ? [...items, `(i.open = 1 OR (${found}))`] : items;
  return all.length > 0 ? all.join(" AND ") : "1";
}

const LABEL_NAMES = "(SELECT json_group_object(CAST(id AS TEXT), name) FROM labels)";
const BOARD_COLUMNS = `COALESCE(r.laned, CASE WHEN r.open THEN 0 ELSE ${DONE} END) AS lane, r.ord, r.keep, r.id, r.kind, r.project_id, r.title, r.created_at,
      r.assignee, r.mark, json_extract(${LABEL_NAMES}, '$."' || r.label_id || '"') AS label_name,
      r.open, r.closed_at, r.reporter_email, r.reporter_name, r.reporter_agent, r.reporter_via, r.updated_at, r.due, r.due_set, r.people, r.comment_count, r.change`;

export function oneBoardSql(v, filter, cut = null, since = null) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const scope = viewSql(v, bind);
  const items = itemFilters(filter, bind);
  const found = cut ? findSql(cut.words, bind) : null;
  const done = [scope, ...items, ...(found ? [`(${found})`, ...(filter.projects.length > 0 ? [] : [LIVE_PROJECT])] : [])].join(" AND ");
  const keep = keepSql(items, cut && since ? found : null);
  const pool = poolSql(scope, done, bind, cut, since, keep);
  const where = filter.statuses.length > 0 ? `WHERE COALESCE(r.laned, CASE WHEN r.open THEN 0 ELSE ${DONE} END) IN (${filter.statuses.map(bind).join(", ")})` : "";
  const sql = `WITH pool AS (
      ${pool})
    SELECT ${BOARD_COLUMNS}
    FROM pool r
    ${where}`;
  return { sql, binds };
}

export function boardDeltaSql(v, filter, cut, since) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const scope = viewSql(v, bind);
  const items = itemFilters(filter, bind);
  const done = [scope, ...items].join(" AND ");
  const present = cut ? `((i.open = 1 AND ${scope}) OR (i.open = 0 AND ${done}))` : `(${scope})`;
  const pick = `SELECT ${POOL_COLUMNS}, ${keepSql(items, null)} AS keep, ${PICKED}, ${present} AS present FROM items i`;
  const at = bind(since.at);
  const sql = `${pick} WHERE i.updated_at >= ${at}
      UNION ALL ${pick} WHERE i.id > ${bind(since.id)} AND +i.updated_at < ${at}`;
  return { sql, binds };
}

const LABELS_SQL = "SELECT id, name FROM labels";

function projectRows(labels, rows) {
  const names = new Map(labels.map((l) => [l.id, l.name]));
  return rows.map((r) => {
    const { label_id, laned, ...row } = r;
    return { ...row, lane: laned ?? (r.open ? 0 : DONE), label_name: names.get(label_id) ?? null };
  });
}

export function oneBoardPoolSql(v, filter, cut) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const scope = viewSql(v, bind);
  const items = itemFilters(filter, bind);
  const done = [scope, ...items].join(" AND ");
  return { sql: poolSql(scope, done, bind, cut, null, keepSql(items, null)), binds };
}

function snapshotted(filter, cut, since) {
  return !since && filter.statuses.length === 0 && filter.source === null && (!cut || cut.words.length === 0);
}

export async function snapRows(c, v, filter, cut) {
  const part = [v, filter, cut ? cut.n : null];
  const at = await readSnap(c, part);
  return (at.snap && (await warmRows(c, v, filter, cut, at))) || coldRows(c, v, filter, cut, at);
}

async function coldRows(c, v, filter, cut, at) {
  const { DB } = c.env;
  const pool = oneBoardPoolSql(v, filter, cut);
  const statements = [DB.prepare(LANES_SQL), DB.prepare(LABELS_SQL), DB.prepare(pool.sql).bind(...pool.binds), DB.prepare(CURSOR_SQL), DB.prepare(SEQ_SQL)];
  if (cut) {
    const groups = doneGroupsSql(v, filter, cut);
    statements.push(DB.prepare(groups.sql).bind(...groups.binds));
  }
  const [lanes, labels, rows, mark, seq, groups] = await DB.batch(statements);
  const cursor = mark.results[0] ?? {};
  const made = { made: c.now, at: cursor.at ?? "", id: cursor.id ?? 0, seq: seq.results[0]?.seq ?? 0, rows: rows.results, groups: groups ? groups.results : null };
  keepSnap(c, at, made);
  return { lanes: lanes.results, rows: projectRows(labels.results, made.rows), groups: made.groups, cursor: { ...cursor, seq: made.seq } };
}

async function warmRows(c, v, filter, cut, at) {
  const { DB } = c.env;
  const snap = at.snap;
  const since = { at: new Date(Date.parse(snap.at || "1970-01-01T00:00:00Z") - SINCE_SLACK_MS).toISOString(), id: snap.id, seq: snap.seq };
  const d = boardDeltaSql(v, filter, cut, since);
  const [lanes, labels, delta, gone, mark, seq] = await DB.batch([
    DB.prepare(LANES_SQL),
    DB.prepare(LABELS_SQL),
    DB.prepare(d.sql).bind(...d.binds),
    DB.prepare(GONE_SQL).bind(snap.seq),
    DB.prepare(CURSOR_SQL),
    DB.prepare(SEQ_SQL),
  ]);
  const goneIds = gone.results.map((r) => r.item_id);
  const changed = delta.results.length > 0 || goneIds.length > 0;
  const cursor = mark.results[0] ?? {};
  let rows = applyDelta(snap.rows, delta.results, goneIds);
  let groups = snap.groups;
  if (cut) {
    const was = trimDone(snap.rows, cut).done;
    const trimmed = trimDone(rows, cut);
    if (was >= cut.n && trimmed.done < cut.n) return null;
    rows = trimmed.rows;
    const nameOf = (id) => (id === null || id === undefined ? null : (c.dir.projects.get(id)?.name ?? null));
    if (changed) groups = shiftGroups(snap.groups ?? [], new Map(snap.rows.map((r) => [r.id, r])), delta.results, goneIds, snap.id, nameOf);
    if (groups === null) {
      const g = doneGroupsSql(v, filter, cut);
      groups = (await DB.prepare(g.sql).bind(...g.binds).all()).results;
    }
  }
  const last = seq.results[0]?.seq ?? snap.seq;
  if (changed || cursor.at !== snap.at || cursor.id !== snap.id) {
    keepSnap(c, at, { made: snap.made, at: cursor.at ?? "", id: cursor.id ?? 0, seq: last, rows, groups });
  }
  return { lanes: lanes.results, rows: projectRows(labels.results, rows), groups, cursor: { ...cursor, seq: last } };
}

const YEAR = "substr(i.closed_at, 1, 4)";
const STORED_DONE = "SELECT NULLIF(d.project_id, 0) AS project_id, NULLIF(d.mark, '') AS mark, d.year, d.n FROM done_counts d WHERE d.n > 0";

export function doneGroupsSql(v, filter, cut) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const where = [viewSql(v, bind), ...itemFilters(filter, bind)];
  if (filter.statuses.length > 0 && !filter.statuses.includes(DONE)) where.push("0");
  const found = findSql(cut.words, bind);
  if (found) where.push(`(${found})`);
  if (found && filter.projects.length === 0) where.push(LIVE_PROJECT);
  const closed = found || filter.source !== null
    ? `SELECT i.project_id, i.mark, ${YEAR} AS year, count(*) AS n FROM items i
      WHERE i.open = 0 AND ${YEAR} IS NOT NULL AND ${where.join(" AND ")} GROUP BY i.project_id, i.mark, ${YEAR}`
    : `SELECT i.project_id, i.mark, i.year, sum(i.n) AS n FROM (${STORED_DONE}) i WHERE ${where.join(" AND ")} GROUP BY 1, 2, 3`;
  const sql = `SELECT (SELECT p.name FROM projects p WHERE p.id = g.project_id) AS project, g.mark, g.year, sum(g.n) AS n FROM (
      ${closed}
      UNION ALL
      SELECT i.project_id, i.mark, strftime('%Y', COALESCE(${LAST_EVENT("at")}, i.created_at)) AS year, count(*) AS n FROM items i
      WHERE i.id IN (SELECT id FROM items WHERE open = 0 AND closed_at IS NULL) AND ${where.join(" AND ")} GROUP BY 1, 2, 3) g
    GROUP BY g.project_id, g.mark, g.year ORDER BY project, g.mark, g.year`;
  return { sql, binds };
}

const byPlace = (a, b) => (a.ord !== null) - (b.ord !== null) || (a.ord === b.ord ? 0 : a.ord < b.ord ? -1 : 1) || b.id - a.id;

function changed(row) {
  const change = row.change ? JSON.parse(row.change) : null;
  const email = change ? change[1] : row.reporter_email;
  row.changed_at = change ? change[0] : row.created_at;
  row.done_at = row.open === 0 ? (row.closed_at ?? row.changed_at) : null;
  row.changed_email = email;
  row.changed_agent = change ? change[2] : row.reporter_agent;
  row.changed_via = change ? change[3] : row.reporter_via;
  row.changed_kind = change ? (change[4] ?? null) : null;
  row.handled_at = change && (change[4] === "ask" || change[4] === "handling") ? change[0] : null;
  row.activity_at = change ? (change[5] ?? null) : null;
  row.people = tookPart(row);
  row.kept_name = email === row.reporter_email ? row.reporter_name : null;
  row.filed_name = row.reporter_name;
  for (const key of ["change", "open", "closed_at", "reporter_name", "reporter_agent", "reporter_via"]) delete row[key];
  return row;
}

export function placeRows(rows) {
  rows.forEach(changed);
  const lanes = new Map();
  for (const row of rows) lanes.set(row.lane, [...(lanes.get(row.lane) ?? []), row]);
  for (const lane of lanes.values()) lane.sort(byPlace).forEach((row, at) => (row.place = at + 1));
  return rows.filter((row) => row.keep).sort((a, b) => a.lane - b.lane || a.place - b.place);
}

export function nameRows(rows, people, projects) {
  const username = (email) => (email === UNKNOWN.email ? UNKNOWN.username : (people.get(email)?.username ?? null));
  for (const row of rows) {
    row.project = row.project_id === null || row.project_id === undefined ? null : (projects.get(row.project_id)?.name ?? null);
    row.changed_name = row.changed_email === UNKNOWN.email ? UNKNOWN.name : people.get(row.changed_email)?.name || row.kept_name || null;
    row.changed_username = username(row.changed_email);
    for (const p of row.people) {
      p.name = people.get(p.email)?.name || (p.email === row.reporter_email ? row.filed_name : null) || null;
      p.username = username(p.email);
      p.avatar = avatarUrl(p.username, people.get(p.email)?.avatar ?? null);
    }
    row.assignee_username = row.assignee ? username(row.assignee) : null;
    row.reporter_username = row.reporter_email ? username(row.reporter_email) : null;
  }
  return rows;
}

async function boardRows(c, rows, people) {
  const kept = placeRows(rows);
  const emails = [...new Set(kept.flatMap((row) => [row.changed_email, row.assignee, row.reporter_email, ...row.people.map((p) => p.email)]).filter((email) => email && email !== UNKNOWN.email))];
  if (emails.length > 0) {
    const { results } = await c.env.DB.prepare("SELECT email, username, name, avatar FROM people WHERE email IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(emails)).all();
    for (const p of results) people.set(p.email, p);
  }
  return nameRows(kept, people, c.dir.projects);
}

export function doneOf(cut, rows) {
  const groups = rows.map((g) => ({ project: g.project ?? null, mark: g.mark ?? null, year: g.year === null || g.year === undefined ? null : Number(g.year), n: g.n }));
  return { count: groups.reduce((sum, g) => sum + g.n, 0), q: cut.q, groups };
}

export function lanesOf(rows) {
  return rows.map((l, at) => ({ word: LANES[at] ?? null, label: l.name, closes: Boolean(l.closes) }));
}

export function boardCardOf(row) {
  return {
    key: K.keyOf(row.kind, row.id),
    kind: row.kind,
    project: row.project ?? null,
    status: LANES[row.lane] ?? null,
    label: row.label_name,
    lane: row.lane === DONE ? null : row.place,
    title: row.title,
    mark: row.mark ?? null,
    assignee: row.assignee && row.assignee !== UNKNOWN.email ? (row.assignee_username ?? null) : null,
    reporter: row.reporter_username ?? null,
    order: row.ord ?? null,
    due: row.due ?? null,
    due_from: dueFrom(row),
    changed_at: row.changed_at,
    updated_at: row.updated_at ?? null,
    created_at: row.created_at ?? null,
    done_at: row.done_at ?? null,
    changed_by: row.changed_email === UNKNOWN.email ? null : personOf(row.changed_name, row.changed_username, row.changed_agent, row.changed_via),
    people: row.people.map(peopleOut),
    comments: row.comment_count ?? null,
    ...handled(handlingOf(row.changed_kind, row.handled_at, row.activity_at, row.changed_username)),
  };
}

async function settle(c, rows) {
  const wanted = [];
  for (const row of rows) {
    if (!row.changed_name && c.actor && row.changed_email === c.actor.email) row.changed_name = c.actor.name || null;
    if (row.changed_email && row.changed_username == null) wanted.push({ email: row.changed_email, name: row.changed_name });
    if (row.assignee && row.assignee_username == null) wanted.push({ email: row.assignee, name: "" });
    for (const p of row.people) {
      if (!p.name && c.actor && p.email === c.actor.email) p.name = c.actor.name || null;
      if (p.username == null) wanted.push({ email: p.email, name: p.name });
    }
  }
  if (wanted.length === 0) return;
  const handles = await peopleOf(c.env.DB, wanted, c.now);
  const handle = (email) => handles.get(String(email).toLowerCase()) ?? null;
  for (const row of rows) {
    if (!row.changed_name && c.actor && row.changed_email === c.actor.email) row.changed_name = c.actor.name || null;
    if (row.changed_email && row.changed_username == null) row.changed_username = handle(row.changed_email);
    if (row.assignee && row.assignee_username == null) row.assignee_username = handle(row.assignee);
    for (const p of row.people) p.username ??= handle(p.email);
  }
}

export async function freshRows(c, v, filter, cut, since) {
  const { sql, binds } = oneBoardSql(v, filter, cut, since);
  const { DB } = c.env;
  const statements = [DB.prepare(LANES_SQL), DB.prepare(sql).bind(...binds)];
  if (cut) {
    const groups = doneGroupsSql(v, filter, cut);
    statements.push(DB.prepare(groups.sql).bind(...groups.binds));
  }
  statements.push(DB.prepare(since ? GONE_SQL : SEQ_SQL).bind(...(since ? [since.seq] : [])), DB.prepare(CURSOR_SQL));
  const [lanes, rows, ...rest] = await DB.batch(statements);
  const ended = rest[rest.length - 2].results;
  const deleted = since ? ended.map((r) => r.item_id) : null;
  const seq = since ? Math.max(since.seq, ...ended.map((r) => r.seq)) : (ended[0]?.seq ?? 0);
  return { lanes: lanes.results, rows: rows.results, groups: cut ? rest[0].results : null, cursor: { ...(rest[rest.length - 1].results[0] ?? {}), seq }, deleted };
}

function openPoolSql(v, filter) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const scope = viewSql(v, bind);
  const keep = keepSql(itemFilters(filter, bind), null);
  return { sql: `SELECT ${POOL_COLUMNS}, ${keep} AS keep, ${PICKED} FROM items i WHERE i.open = 1 AND ${scope}`, binds };
}

function closedSinceSql(v, filter, since) {
  const binds = [];
  const bind = (value) => {
    binds.push(value);
    return `?${binds.length}`;
  };
  const scope = viewSql(v, bind);
  const items = itemFilters(filter, bind);
  const done = [scope, ...items].join(" AND ");
  const pick = `SELECT ${POOL_COLUMNS}, ${keepSql(items, null)} AS keep, ${PICKED} FROM items i`;
  const at = bind(since.at);
  return {
    sql: `${pick} WHERE +i.open = 0 AND i.updated_at >= ${at} AND ${done}
      UNION ALL ${pick} WHERE +i.open = 0 AND i.id > ${bind(since.id)} AND i.updated_at < ${at} AND ${done}`,
    binds,
  };
}

async function openRows(c, v, filter) {
  const { DB } = c.env;
  const at = await readSnap(c, [v, filter, "open"]);
  const snap = at.snap;
  if (!snap) {
    const pool = openPoolSql(v, filter);
    const [rows, mark, seq] = await DB.batch([DB.prepare(pool.sql).bind(...pool.binds), DB.prepare(CURSOR_SQL), DB.prepare(SEQ_SQL)]);
    const cursor = mark.results[0] ?? {};
    const made = { made: c.now, at: cursor.at ?? "", id: cursor.id ?? 0, seq: seq.results[0]?.seq ?? 0, rows: rows.results, groups: null };
    keepSnap(c, at, made);
    return made;
  }
  const since = { at: new Date(Date.parse(snap.at || "1970-01-01T00:00:00Z") - SINCE_SLACK_MS).toISOString(), id: snap.id };
  const d = boardDeltaSql(v, filter, null, since);
  const [delta, gone, mark, seq] = await DB.batch([DB.prepare(d.sql).bind(...d.binds), DB.prepare(GONE_SQL).bind(snap.seq), DB.prepare(CURSOR_SQL), DB.prepare(SEQ_SQL)]);
  const cursor = mark.results[0] ?? {};
  const changed = delta.results.map((r) => ({ ...r, present: r.present && r.open === 1 }));
  const rows = applyDelta(snap.rows, changed, gone.results.map((r) => r.item_id));
  const made = { made: snap.made, at: cursor.at ?? "", id: cursor.id ?? 0, seq: seq.results[0]?.seq ?? snap.seq, rows, groups: null };
  if (changed.length > 0 || gone.results.length > 0 || made.at !== snap.at || made.id !== snap.id) keepSnap(c, at, made);
  return made;
}

async function sinceRows(c, v, filter, since) {
  const { DB } = c.env;
  const open = await openRows(c, v, filter);
  const closed = closedSinceSql(v, filter, since);
  const [lanes, labels, done, gone] = await DB.batch([DB.prepare(LANES_SQL), DB.prepare(LABELS_SQL), DB.prepare(closed.sql).bind(...closed.binds), DB.prepare(GONE_SQL).bind(since.seq)]);
  const ended = gone.results;
  const seen = new Set(open.rows.map((r) => r.id));
  const rows = [...open.rows, ...done.results.filter((r) => !seen.has(r.id))];
  return {
    lanes: lanes.results,
    rows: projectRows(labels.results, rows),
    groups: null,
    cursor: { at: open.at, id: open.id, seq: Math.max(since.seq, open.seq, ...ended.map((r) => r.seq)) },
    deleted: ended.map((r) => r.item_id),
  };
}

function lean(filter, cut, since) {
  return Boolean(since) && !cut && filter.statuses.length === 0 && filter.source === null;
}

async function oneBoard(c) {
  const filter = boardFilter(c, c.url.searchParams);
  const cut = doneCut(c.url.searchParams, c.now);
  const since = sinceOf(c.url.searchParams, cut);
  const v = boardView(c);
  const { lanes, rows, groups, cursor, deleted } = lean(filter, cut, since)
    ? await sinceRows(c, v, filter, since)
    : snapshotted(filter, cut, since)
      ? await snapRows(c, v, filter, cut)
      : await freshRows(c, v, filter, cut, since);
  const gone = cut && since ? rows.filter((row) => !row.keep).map((row) => K.keyOf(row.kind, row.id)) : null;
  const people = new Map();
  const list = await boardRows(c, rows, people);
  await settle(c, list);
  const cards = list.map((row) => {
    const card = boardCardOf(row);
    if (card.changed_by) card.changed_by.avatar = avatarUrl(card.changed_by.username, people.get(row.changed_email)?.avatar ?? null);
    return card;
  });
  const out = { board: { lanes: lanesOf(lanes) }, cards, took_part: true, comment_counts: true };
  if (cut) out.done = doneOf(cut, groups);
  out.cursor = `${cursor.at ?? ""}|${cursor.id ?? 0}|${cursor.seq ?? 0}`;
  if (gone) out.gone = gone;
  if (deleted) out.deleted = deleted;
  return out;
}

export async function getOneBoard(c) {
  K.requireEmptyBody(c);
  const body = await shared(c, JSON.stringify([boardView(c)]), () => oneBoard(c));
  const today = spaceDay(c);
  const [projects, actives, mentioned, { due, dated }, pins, seen, turns] = await Promise.all([orderedProjects(c), projectActives(c, reachedProjects(c).map((p) => p.id)), mentionedKeys(c), datedKeys(c, today), pinnedKeys(c), seenKeys(c), turnKeys(c)]);
  const settled = await settledKeys(c, Object.keys(mentioned.asks));
  return K.json(200, { ...body, projects: projects.map((p) => p.name), tints: projects.map((p) => p.tint ?? 0), icon: spaceIcon(c.dir), icons: projects.map(projectIcon), actives: projects.map((p) => actives.get(p.id) ?? null), archived: projects.filter((p) => p.archived).map((p) => p.name), mentioned: mentioned.keys, asks: mentioned.asks, settled, turns, waits: mentioned.waits, today, due, dated, pins, seen });
}

async function datedKeys(c, today) {
  const email = c.actor && c.actor.email ? String(c.actor.email).toLowerCase() : "";
  if (!email) return { due: [], dated: [] };
  const q = K.query([email, addDays(today, 1)]);
  const view = viewSql(boardView(c), q.bind);
  const parts = datedParts("?1").map(({ from, where }) => `SELECT i.kind, i.id, i.due, i.due <= ?2 AND ${DUE_FOR} = ?1 AS soon, ${UNSHELVED} AS live FROM ${from} WHERE ${where} AND ${unseenSql("?1")} AND ${view}`);
  const { results } = await c.env.DB.prepare(`${parts.join(" UNION ALL ")} ORDER BY due, id`).bind(...q.binds).all();
  const keys = (rows) => rows.map((row) => K.keyOf(row.kind, row.id));
  return { due: keys(results.filter((row) => row.soon)), dated: keys(results.filter((row) => row.live)) };
}

export async function pinnedKeys(c) {
  const email = c.actor && c.actor.email ? String(c.actor.email).toLowerCase() : "";
  if (!email) return {};
  const q = K.query([email]);
  const { results } = await c.env.DB.prepare(`SELECT i.kind, i.id, p.at FROM pins p CROSS JOIN items i ON i.id = p.item_id WHERE p.email = ?1 AND ${viewSql(boardView(c), q.bind)} ORDER BY p.at, p.item_id`).bind(...q.binds).all();
  return Object.fromEntries(results.map((row) => [K.keyOf(row.kind, row.id), row.at]));
}

export async function seenKeys(c) {
  const email = c.actor && c.actor.email ? String(c.actor.email).toLowerCase() : "";
  if (!email) return [];
  const q = K.query([email]);
  const { results } = await c.env.DB.prepare(`SELECT i.kind, i.id FROM seen s CROSS JOIN items i ON i.id = s.item_id WHERE s.email = ?1 AND ${viewSql(boardView(c), q.bind)}`).bind(...q.binds).all();
  return results.map((row) => K.keyOf(row.kind, row.id));
}

export async function mentionedKeys(c) {
  const email = c.actor && c.actor.email ? String(c.actor.email).toLowerCase() : "";
  if (!email) return { keys: [], asks: {}, waits: {} };
  const q = K.query([email]);
  const { results } = await c.env.DB.prepare(`SELECT i.kind, i.id, m.reason, m.ask, m.at FROM mentions m CROSS JOIN items i ON i.id = m.item_id WHERE m.email = ?1 AND m.dismissed_at IS NULL AND ${unseenSql("?1")} AND ${viewSql(boardView(c), q.bind)}`).bind(...q.binds).all();
  const asks = {};
  for (const row of results) if (row.reason === "ask") asks[K.keyOf(row.kind, row.id)] = row.ask ?? "";
  const waits = Object.fromEntries(results.map((row) => [K.keyOf(row.kind, row.id), { reason: row.reason, at: row.at }]));
  return { keys: Object.keys(waits), asks, waits };
}

async function settledKeys(c, keys) {
  if (keys.length === 0) return {};
  const ids = new Map(keys.map((key) => [K.parseKey(key), key]));
  const { results } = await settledStatement(c, [...ids.keys()]).all();
  return Object.fromEntries(results.map((row) => [ids.get(row.item_id), talkOut(row)]));
}

async function turnKeys(c) {
  if (!c.actor || !c.actor.email) return {};
  const q = K.query([String(c.actor.email).toLowerCase()]);
  const { results } = await c.env.DB.prepare(`SELECT i.kind AS item_kind, i.id AS item, t.* FROM turns t INDEXED BY turns_open CROSS JOIN items i ON i.id = t.item_id WHERE t.email = ?1 AND ${OPEN_TURN} AND ${viewSql(boardView(c), q.bind)} ORDER BY t.id`).bind(...q.binds).all();
  return Object.fromEntries(results.filter(asksAgent).map((row) => [K.keyOf(row.item_kind, row.item), footOut(row)]));
}

export async function goneBoards(c) {
  K.fail(410, BOARDS_GONE);
}

export function anchorOf(body) {
  const before = body.before ?? null;
  const after = body.after ?? null;
  if (before !== null && after !== null) K.fail(400, "give before or after, not both");
  if (before === null && after === null) return null;
  const anchor = before !== null ? { side: "before", raw: String(before) } : { side: "after", raw: String(after) };
  const id = K.parseKey(anchor.raw);
  if (id === null) K.fail(400, `${anchor.raw} isn't a card key`);
  return { ...anchor, id };
}

export function sawLane(lanes, row, from) {
  const named = laneOf(lanes, from);
  return named ? named.id === row.label_id : sameFolded(row.label_name, from);
}

export async function moveByLane(c, body) {
  if (body.key.length > MAX_KEY_CHARS) K.fail(400, "key must be a card key");
  const id = K.parseKey(body.key);
  if (id === null) K.fail(404, `no card ${body.key}`);
  const anchor = anchorOf(body);
  const v = boardView(c);
  const { DB } = c.env;
  const { one, to } = await laneTarget(c, body.to);
  const row = await DB.prepare(
    `SELECT i.*, ${LABEL_COLUMNS}, ${usernameSql("i.assignee")} AS assignee_username,
       (SELECT key FROM board_positions WHERE board_id = ?2 AND item_id = i.id AND label_id = i.label_id) AS seen_key
     FROM items i ${LABEL_JOIN} WHERE i.id = ?1`,
  )
    .bind(id, one.board)
    .first();
  if (!row || !inView(v, row)) K.fail(404, `no card ${body.key}`);
  requireEditorOf(c, row);
  if (!sawLane(one.lanes, row, body.from)) K.fail(409, MOVED, "moved");
  const note = noteText(body.note);
  const resolution = body.resolution ?? null;
  if (resolution !== null && (!RESOLUTIONS.includes(resolution) || !to.closes)) K.fail(400, "a resolution goes with a label that closes");
  if (resolution === "duplicate" && row.duplicate_of === null) K.fail(400, "a duplicate needs duplicate_of; set it with p99 merge");
  await watch(c, [row]);
  const plan = labelChangeStatements(c, row, to, { resolution: resolution ?? undefined, said: note !== null, seen: { board: one.board, key: row.seen_key ?? null } });
  let place = to.closes ? null : placeBetween(row.id, body.over, body.under);
  if (place === null && (anchor !== null || (row.label_id !== to.id && !to.closes))) {
    const near = await placeNear(DB, one.board, to.id, row.id, anchor);
    if (anchor !== null && (!near.anchor || !inView(v, near.anchor))) K.fail(400, `${anchor.raw} isn't in that lane`);
    place = near.place ?? placeIn((await DB.prepare(LANE_ROWS).bind(one.board, to.id).all()).results, row.id, anchor, anchor?.id ?? null);
  }
  const statements = [...plan.statements];
  if (place) {
    statements.push(
      DB.prepare(
        `INSERT INTO board_positions (board_id, item_id, label_id, key)
         SELECT ?1, json_extract(j.value, '$.id'), ?2, json_extract(j.value, '$.key') FROM json_each(?3) j
         WHERE changes() > 0
         ON CONFLICT (board_id, item_id) DO UPDATE SET label_id = excluded.label_id, key = excluded.key`,
      ).bind(one.board, to.id, JSON.stringify(place.rows)),
    );
  }
  const results = await DB.batch(statements);
  if (!results[0].meta.changes) K.fail(409, MOVED, "moved");
  plan.after();
  if (note !== null) await writeNote(c, row, note);
  const key = K.keyOf(row.kind, row.id);
  if (place) pushOf(c, { type: "order", board: one.board, key, order: place.key, projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id], ...(place.rows.length > 1 ? { rebalanced: true } : {}) });
  return K.json(200, {
    card: {
      key,
      kind: row.kind,
      title: row.title,
      label: to.name,
      assignee: row.assignee ? { username: row.assignee_username ?? null } : null,
      order: place ? place.key : null,
    },
  });
}

const MAX_MOVE_KEYS = 25;

const LANE_TOP = `SELECT * FROM (SELECT 'first' AS part, NULL AS id, bp.key FROM board_positions bp JOIN items i ON i.id = bp.item_id AND i.label_id = bp.label_id
    WHERE bp.board_id = ?1 AND bp.label_id = ?2 AND bp.item_id NOT IN (SELECT value FROM json_each(?3)) ORDER BY bp.key, bp.item_id DESC LIMIT 1)
  UNION ALL SELECT * FROM (SELECT 'loose', i.id, NULL FROM items i WHERE i.label_id = ?2 AND i.id NOT IN (SELECT value FROM json_each(?3))
    AND NOT EXISTS (SELECT 1 FROM board_positions bp WHERE bp.board_id = ?1 AND bp.item_id = i.id AND bp.label_id = i.label_id) ORDER BY i.id DESC)`;

async function laneTarget(c, raw) {
  const one = await cardsBoard(c);
  if (!one || one.lanes.length !== LANES.length) K.fail(409, "this space's board has no six lanes yet; run p99 deploy");
  const target = laneOf(one.lanes, raw);
  if (!target && namedBy(one.lanes, raw, (l) => l.name).length > 1) K.fail(400, `${raw} names more than one lane; give its exact name`);
  if (!target) K.fail(400, `${raw} isn't a lane; give ${LANES.join(", ")} or a lane's name`);
  return { one, to: { id: target.id, name: target.name, role: target.role, closes: target.closes, at: one.lanes.indexOf(target) } };
}

export async function moveMany(c, body) {
  const { keys, lane } = body;
  if (!Array.isArray(keys) || keys.length === 0 || keys.length > MAX_MOVE_KEYS) K.fail(400, `keys lists 1 to ${MAX_MOVE_KEYS} card keys`);
  if (keys.some((raw) => typeof raw !== "string" || raw.length === 0 || raw.length > MAX_KEY_CHARS)) K.fail(400, "keys must be card keys");
  if (typeof lane !== "string" || lane.length === 0) K.fail(400, "lane is required");
  const v = boardView(c);
  const { DB } = c.env;
  const { one, to } = await laneTarget(c, lane);
  const asked = keys.map((raw) => ({ raw, id: K.parseKey(raw) }));
  const ids = [...new Set(asked.map((a) => a.id).filter((id) => id !== null))];
  const { results } = await DB.prepare(
    `SELECT i.*, ${LABEL_COLUMNS}, ${usernameSql("i.assignee")} AS assignee_username,
       (SELECT key FROM board_positions WHERE board_id = ?2 AND item_id = i.id AND label_id = i.label_id) AS seen_key
     FROM items i ${LABEL_JOIN} WHERE i.id IN (SELECT value FROM json_each(?1))`,
  )
    .bind(JSON.stringify(ids), one.board)
    .all();
  const rows = new Map(results.filter((row) => inView(v, row)).map((row) => [row.id, row]));
  const out = [];
  const plans = [];
  for (const a of asked) {
    const row = a.id === null ? null : rows.get(a.id);
    if (!row) {
      out.push({ key: a.raw, error: `no card ${a.raw}` });
      continue;
    }
    rows.delete(a.id);
    const key = K.keyOf(row.kind, row.id);
    try {
      requireEditorOf(c, row);
      plans.push({ row, key, at: out.length, plan: labelChangeStatements(c, row, to, { seen: { board: one.board, key: row.seen_key ?? null } }) });
      out.push(null);
    } catch (error) {
      if (!(error instanceof Error) || !error.status) throw error;
      out.push({ key, error: error.message });
    }
  }
  if (plans.length === 0) return K.json(200, { lane: to.name, cards: out });
  await watch(c, plans.map((p) => p.row));
  let place = null;
  if (!to.closes) {
    const moving = plans.map((p) => p.row.id);
    const top = (await DB.prepare(LANE_TOP).bind(one.board, to.id, JSON.stringify(moving)).all()).results;
    const loose = top.filter((r) => r.part === "loose").map((r) => r.id);
    const order = [...moving, ...loose];
    const made = generateNKeysBetween(null, top.find((r) => r.part === "first")?.key ?? null, order.length);
    place = order.map((id, i) => ({ id, key: made[i], m: i < moving.length ? 1 : null }));
  }
  const actor = c.actor ? c.actor.email ?? null : null;
  const [agent, via] = actorBinds(c);
  const events = plans.flatMap((p) => p.plan.events.map((e) => ({ item: p.row.id, kind: e.kind, detail: JSON.stringify(e.detail), internal: e.internal })));
  const statements = plans.map((p) => p.plan.statements[0]);
  if (events.length > 0) {
    statements.push(
      DB.prepare(
        `${EVENT_INSERT}
         SELECT json_extract(j.value, '$.item'), ?1, json_extract(j.value, '$.kind'), json_extract(j.value, '$.detail'), json_extract(j.value, '$.internal'), ?2, ?3, ?4
         FROM json_each(?5) j JOIN items i ON i.id = json_extract(j.value, '$.item') AND i.label_id = ?6 AND i.updated_at = ?2`,
      ).bind(actor, c.now, agent, via, JSON.stringify(events), to.id),
    );
  }
  if (place) {
    statements.push(
      DB.prepare(
        `INSERT INTO board_positions (board_id, item_id, label_id, key)
         SELECT ?1, json_extract(j.value, '$.id'), ?2, json_extract(j.value, '$.key') FROM json_each(?3) j
         JOIN items i ON i.id = json_extract(j.value, '$.id') AND i.label_id = ?2
         WHERE json_extract(j.value, '$.m') IS NULL OR i.updated_at = ?4
         ON CONFLICT (board_id, item_id) DO UPDATE SET label_id = excluded.label_id, key = excluded.key`,
      ).bind(one.board, to.id, JSON.stringify(place), c.now),
    );
  }
  const done = await DB.batch(statements);
  plans.forEach(({ row, key, at, plan }, i) => {
    if (!done[i].meta.changes) {
      out[at] = { key, error: MOVED };
      return;
    }
    plan.after();
    const order = place ? place[i].key : null;
    if (place) pushOf(c, { type: "order", board: one.board, key, order, projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id], ...(i === 0 && place.length > plans.length ? { rebalanced: true } : {}) });
    out[at] = { key, kind: row.kind, title: row.title, label: to.name, assignee: row.assignee ? { username: row.assignee_username ?? null } : null, order };
  });
  return K.json(200, { lane: to.name, cards: out });
}

export const ONE_BOARD_ROUTES = [
  ["GET", /^\/board$/, getOneBoard],
  ["GET", /^\/boards$/, goneBoards],
  ["POST", /^\/boards$/, goneBoards],
  ["GET", /^\/boards\/([^/]+)$/, goneBoards],
  ["PUT", /^\/boards\/([^/]+)$/, goneBoards],
  ["DELETE", /^\/boards\/([^/]+)$/, goneBoards],
];

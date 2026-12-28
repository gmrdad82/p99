import { boardView } from "./boards.js";
import { projectFilterSql, projectNames, projectsAsked, reachSql } from "./grants.js";
import { K, handled, handlingOf } from "./kit.js";
import { CARDS_BOARD_SQL, DEFAULT_CARDS_LIMIT, LANES, MAX_CARDS_LIMIT, WAITING_LANES, laneIndex, laneLabelsIn, laneLabelsSql, laneMapSql, laneOfIn, laneWord, personOf, projectName } from "./cards.js";
import { peopleOf, shownNameSql } from "./people.js";
import { UNKNOWN, usernameColumnSql, usernameSql } from "./usernames.js";
import { withAvatars } from "./avatars.js";
import { peopleOut, readPeople, tookPart } from "./took-part.js";
import { lastChangeSql, markSql, marksOf, sourceOf, statusesOf } from "./lanes.js";
import { mentionPeople, mentionsIn } from "./tallies.js";
import { voiceShown, voicesStatement } from "./voice.js";
import { reactionsByComment, reactionsStatement } from "./reactions.js";
import { DUE_FOR, UNSHELVED, datedParts, dueFields, dueWaitingSql, noMentionSql, spaceDay, unseenSql } from "./due.js";
import { shared, viewer } from "./etag.js";
import { answerOut, answerTo, askedOut, askedStatement, talkOut, talkStatement, turnOut, turnsStatement } from "./turns.js";

const DONE_LANE = LANES.length - 1;
const RFC3339 = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(\.\d{1,9})?(Z|[+-](\d{2}):(\d{2}))$/;
const SINCE_RULE = "since must be a time like 2026-10-22T08:00:00Z";
const MAX_SHOWN_KEY = 40;
const MAX_KNOWN = 50;
const EMAIL_FIELDS = { assignee: ["from", "to"], mail: ["to"] };
const HANDLES = [
  ["reporter_email", "reporter_username", "reporter_name"],
  ["changed_email", "changed_username", "changed_name"],
  ["by_email", "by_username", "by_name"],
  ["author_email", "author_username", "author_name"],
  ["mark_email", "mark_username", "mark_name"],
  ["email", "username", "name"],
];
const MOST = LANES.length;
const LANE_MAP = laneMapSql(MOST);
const KEPT_MAP = "(SELECT map FROM lane_map)";
const LANE_MAP_CTE = `lane_map AS MATERIALIZED (SELECT ${LANE_MAP} AS map)`;

function unlanedSql(map) {
  return `(SELECT l.id FROM labels l WHERE l.id NOT IN (SELECT CAST(j.key AS INTEGER) FROM json_each(${map}) j))`;
}

const UNLANED = unlanedSql(LANE_MAP);
const NAMES_SQL = `SELECT j.value AS email, COALESCE(
    (SELECT reporter_name FROM items WHERE reporter_email = j.value AND reporter_name <> '' ORDER BY id DESC LIMIT 1),
    (SELECT author_name FROM comments WHERE item_id IN (SELECT value FROM json_each(?2)) AND author_email = j.value AND author_name <> '' ORDER BY id DESC LIMIT 1)) AS name
  FROM json_each(?1) j`;

function lanedSql(item, map = LANE_MAP) {
  return laneOfIn(map, `${item}.label_id`);
}

export function laneSql(item, map = LANE_MAP) {
  return `COALESCE(${lanedSql(item, map)}, CASE WHEN ${item}.open THEN 0 ELSE ${DONE_LANE} END)`;
}

export const PINNED = "pinned";

function keyJoin(map = LANE_MAP) {
  return `LEFT JOIN board_positions bp ON ${lanedSql("i", map)} IS NOT NULL AND bp.board_id = ${CARDS_BOARD_SQL} AND bp.item_id = i.id AND bp.label_id = i.label_id`;
}

const KEY_JOIN = keyJoin();

function lastSourceSql(item) {
  return `COALESCE((SELECT actor_agent FROM events WHERE id = ${lastChangeSql(item)}), ${item}.reporter_agent)`;
}

const CHANGED_AT = "COALESCE(e.at, i.created_at)";
const CHANGED_AGENT = "CASE WHEN e.id IS NULL THEN i.reporter_agent ELSE e.actor_agent END";

function columnsSql(body) {
  return `i.id, i.kind, (SELECT p.name FROM projects p WHERE p.id = i.project_id) AS project, i.title, ${body ? "i.body," : ""} i.open, i.mark, i.due, i.due_set, i.created_at, i.comment_count,
      i.reporter_email, ${shownNameSql("i.reporter_email", "i.reporter_name")} AS reporter_name, i.reporter_agent, i.reporter_via, i.assignee, lb.name AS label_name,
      ${CHANGED_AT} AS changed_at, e.id AS changed_event,
      COALESCE(e.actor_email, i.reporter_email) AS changed_email,
      ${CHANGED_AGENT} AS changed_agent,
      CASE WHEN e.id IS NULL THEN i.reporter_via ELSE e.actor_via END AS changed_via,
      ${shownNameSql("COALESCE(e.actor_email, i.reporter_email)", "CASE WHEN COALESCE(e.actor_email, i.reporter_email) = i.reporter_email THEN i.reporter_name END")} AS changed_name,
      e.kind AS changed_kind, i.activity_at AS activity_at, i.people,
      mk.actor_email AS mark_email, mk.actor_agent AS mark_agent, mk.actor_via AS mark_via, json_extract(mk.detail_json, '$.auto') AS mark_auto,
      ${shownNameSql("mk.actor_email", "NULL")} AS mark_name`;
}

function heavyJoins(change = lastChangeSql("i")) {
  return `JOIN labels lb ON lb.id = i.label_id LEFT JOIN events e ON e.id = ${change}
  LEFT JOIN events mk ON i.mark IS NOT NULL AND mk.id = (SELECT max(m.id) FROM events m WHERE m.item_id = i.id AND m.kind = 'mark')`;
}

const HEAVY_JOINS = heavyJoins();
const HANDLE_COLUMNS = `${usernameSql("page.reporter_email")} AS reporter_username, ${usernameSql("page.changed_email")} AS changed_username, ${usernameSql("page.assignee")} AS assignee_username`;
const PAGE_ORDER = "ORDER BY lane, keyed, COALESCE(ord, ''), id DESC";
const LANE_ORDER = "r.lane, r.keyed, COALESCE(r.ord, ''), r.id DESC";
const WAITING_ORDER = "ORDER BY due IS NULL, due, changed_at DESC, changed_event DESC, id DESC";

function awaitsMarkSql(lanes, email) {
  return `(i.label_id IN ${lanes} AND i.mark IS NULL AND ${DUE_FOR} = ${email})`;
}

function poolSql(scope, wanted, q, mention = null) {
  const asked = wanted.map((lane) => q.bind(lane)).join(", ");
  const lanes = laneLabelsIn(KEPT_MAP, asked);
  const unlaned = unlanedSql(KEPT_MAP);
  const join = keyJoin(KEPT_MAP);
  const columns = `i.id, ${laneSql("i", KEPT_MAP)} AS lane, bp.key AS ord`;
  const pick = `SELECT ${columns}${mention === null ? "" : ", NULL AS why"} FROM items i ${join}`;
  const mine = mention === null ? null : q.bind(String(mention).toLowerCase());
  const unseen = mention === null ? "" : ` AND ${unseenSql(mine)}`;
  const parts = [`${pick} WHERE ${mention === null ? `i.label_id IN ${lanes}` : awaitsMarkSql(lanes, mine)} AND ${scope("i")}${unseen}`];
  if (wanted.includes(0)) parts.push(`${pick} WHERE +i.open = 1 AND i.label_id IN ${unlaned} AND ${scope("i")}`);
  if (wanted.includes(DONE_LANE)) parts.push(`${pick} WHERE +i.open = 0 AND i.label_id IN ${unlaned} AND ${scope("i")}`);
  if (mention !== null) {
    parts.push(`SELECT ${columns}, m.reason AS why FROM mentions m CROSS JOIN items i ON i.id = m.item_id ${join}
      WHERE m.email = ${q.bind(mention)} AND m.dismissed_at IS NULL AND NOT ${awaitsMarkSql(lanes, mine)} AND ${scope("i")}${unseen}`);
    parts.push(`SELECT ${columns}, '${PINNED}' AS why FROM pins p CROSS JOIN items i ON i.id = p.item_id ${join}
      WHERE p.email = ${mine} AND ${scope("i")}`);
    for (const { from, where } of datedParts(mine)) parts.push(`SELECT ${columns}, 'due' AS why FROM ${from} ${join}
      WHERE ${where} AND ${UNSHELVED} AND ${noMentionSql(mine)} AND NOT ${awaitsMarkSql(lanes, mine)} AND ${scope("i")}${unseen}`);
  }
  return parts.join("\n      UNION ALL ");
}

function listSql(scope, wanted, outer, limit, q, mention = null) {
  const waits = mention !== null;
  const changed = waits || outer.some((part) => /\be\./.test(part));
  const joined = changed || outer.length > 0;
  const rank = "ROW_NUMBER() OVER (PARTITION BY lane ORDER BY ord IS NOT NULL, ord, id DESC)";
  const why = mention === null ? "" : ", r.why";
  return `WITH ${LANE_MAP_CTE},
    pool AS (
      ${poolSql(scope, wanted, q, mention)}),
    ranked AS (
      SELECT id, lane, ord, ord IS NOT NULL AS keyed${mention === null ? `, ${rank}` : `, why, CASE WHEN why IS NULL THEN ${rank.replace("PARTITION BY lane", "PARTITION BY lane, why")} END`} AS place FROM pool),
    picked AS MATERIALIZED (
      SELECT r.lane, r.ord, r.keyed, r.place, r.id${why}${changed ? ", e.id AS changed" : ""} FROM ranked r ${joined ? "CROSS JOIN items i ON i.id = r.id" : ""}
      ${changed ? `LEFT JOIN events e ON e.id = ${lastChangeSql("i")}` : ""}
      ${outer.length ? `WHERE ${outer.join(" AND ")}` : ""}
      ORDER BY ${waits ? `r.why IS '${PINNED}' DESC, i.due IS NULL, i.due, ${CHANGED_AT} DESC, e.id DESC, r.id DESC` : LANE_ORDER} LIMIT ${limit}),
    page AS (
      SELECT r.lane, r.ord, r.keyed, r.place${why}, ${columnsSql(false)}
      FROM picked r CROSS JOIN items i ON i.id = r.id ${changed ? heavyJoins("r.changed") : HEAVY_JOINS})
    SELECT page.*, ${HANDLE_COLUMNS} FROM page ${waits ? WAITING_ORDER : PAGE_ORDER}`;
}

export function dueListSql(scope, outer, limit) {
  return `WITH picked AS MATERIALIZED (
      SELECT i.id, ${laneSql("i")} AS lane, NULL AS ord, 0 AS keyed, NULL AS place FROM items i
      ${outer.some((part) => /\be\./.test(part)) ? `LEFT JOIN events e ON e.id = ${lastChangeSql("i")}` : ""}
      WHERE i.open = 1 AND i.due IS NOT NULL AND ${[scope("i"), ...outer].join(" AND ")}
      ORDER BY i.due, i.id LIMIT ${limit}),
    page AS (
      SELECT r.lane, r.ord, r.keyed, r.place, ${columnsSql(false)}
      FROM picked r CROSS JOIN items i ON i.id = r.id ${HEAVY_JOINS})
    SELECT page.*, ${HANDLE_COLUMNS} FROM page ORDER BY due, id`;
}

const DUE_ALONE = "due lists the open cards with a date, soonest first; it takes project, mark, source and limit";

function listFilters(c, params, q) {
  const outer = [];
  const projects = projectsAsked(c, params.getAll("project").map(projectName));
  if (projects.length > 0) outer.push(projectFilterSql(projects, (p) => q.bind(p)));
  else outer.push(UNSHELVED);
  const source = params.get("source");
  if (source !== null) outer.push(`${CHANGED_AGENT} = ${q.bind(sourceOf(source))}`);
  const marked = markSql(marksOf(params), q.bind);
  if (marked) outer.push(marked);
  return outer;
}

async function listDue(c, params, scope, q) {
  if (["status", "since", "cursor"].some((name) => params.has(name))) K.fail(400, DUE_ALONE);
  const outer = listFilters(c, params, q);
  const limit = limitOf(params.get("limit"));
  const { results } = await c.env.DB.prepare(dueListSql(scope, outer, q.bind(limit))).bind(...q.binds).all();
  return K.json(200, { cards: await cardsOf(c, results), next_cursor: null });
}

function beforeSql(scope, where) {
  return `(SELECT count(*) FROM items o
          LEFT JOIN board_positions op ON op.board_id = ${CARDS_BOARD_SQL} AND op.item_id = o.id AND op.label_id = o.label_id
          WHERE ${where} AND ${scope("o")}
            AND (op.key IS NOT NULL, COALESCE(op.key, ''), -o.id) < (t.ord IS NOT NULL, COALESCE(t.ord, ''), -t.id))`;
}

function oneSql(scope, id, body) {
  const lane = `o.label_id = CASE WHEN t.laned IS NOT NULL THEN t.label_id ELSE ${laneLabelsSql("0", MOST)} END`;
  const unlaned = `+o.open = 1 AND o.label_id IN ${UNLANED}`;
  return `WITH t AS (
      SELECT i.id, i.label_id, ${lanedSql("i")} AS laned, ${laneSql("i")} AS lane, bp.key AS ord FROM items i ${KEY_JOIN}
      WHERE i.id = ${id} AND ${scope("i")}),
    page AS (
      SELECT t.lane, t.ord, t.ord IS NOT NULL AS keyed,
        CASE WHEN t.lane = ${DONE_LANE} THEN NULL ELSE 1 + ${beforeSql(scope, lane)}
          + CASE WHEN t.lane = 0 THEN ${beforeSql(scope, unlaned)} ELSE 0 END END AS place,
        ${columnsSql(body)}
      FROM t JOIN items i ON i.id = t.id ${HEAVY_JOINS})
    SELECT page.*, ${HANDLE_COLUMNS} FROM page`;
}

function linksSql() {
  return `SELECT e.item_id, e.detail_json, e.at, e.actor_email AS by_email, e.actor_agent AS by_agent, e.actor_via AS by_via,
      ${shownNameSql("e.actor_email")} AS by_name, ${usernameSql("e.actor_email")} AS by_username
    FROM events e WHERE e.item_id IN (SELECT value FROM json_each(?1)) AND e.kind = 'link' ORDER BY e.id`;
}

function scopeOf(v, q) {
  if (v.all) return () => "1";
  const project = v.projects ? q.bind(JSON.stringify(v.projects)) : null;
  return (item) => (project ? reachSql(item, project) : "1");
}

function shownKey(raw) {
  let text;
  try {
    text = decodeURIComponent(String(raw));
  } catch {
    text = String(raw);
  }
  return [...K.clean(text).trim()].slice(0, MAX_SHOWN_KEY).join("");
}

function detailOf(json) {
  try {
    const value = JSON.parse(json);
    return value !== null && typeof value === "object" ? value : {};
  } catch {
    return {};
  }
}

function addressesOf(value) {
  return (Array.isArray(value) ? value : [value]).filter((v) => typeof v === "string" && v.length > 0);
}

export function emailsIn(kind, detail, out = new Set()) {
  for (const field of EMAIL_FIELDS[kind] ?? []) for (const email of addressesOf(detail[field])) out.add(email.toLowerCase());
  return out;
}

export function scrubEmails(kind, detail, handles) {
  const fields = EMAIL_FIELDS[kind];
  if (!fields) return detail;
  const out = { ...detail };
  const handle = (email) => ({ username: handles.get(email.toLowerCase()) ?? null });
  for (const field of fields) {
    const value = out[field];
    if (Array.isArray(value)) out[field] = addressesOf(value).map(handle);
    else if (typeof value === "string" && value.length > 0) out[field] = handle(value);
    else if (value !== undefined && value !== null) out[field] = null;
  }
  return out;
}

async function settle(c, rows, ids = []) {
  const nameless = new Set();
  for (const row of rows) {
    for (const [email, , name] of HANDLES) {
      if (!row[email] || row[name]) continue;
      if (c.actor && row[email] === c.actor.email && c.actor.name) row[name] = c.actor.name;
      else nameless.add(row[email]);
    }
  }
  if (nameless.size > 0) {
    const { results } = await c.env.DB.prepare(NAMES_SQL).bind(JSON.stringify([...nameless]), JSON.stringify(ids)).all();
    const names = new Map(results.map((r) => [r.email, r.name]));
    for (const row of rows) for (const [email, , name] of HANDLES) if (row[email] && !row[name]) row[name] = names.get(row[email]) ?? null;
  }
  const wanted = [];
  for (const row of rows) {
    for (const [email, handle, name] of HANDLES) if (row[email] && row[handle] == null) wanted.push({ email: row[email], name: row[name] });
    if (row.assignee && row.assignee_username == null) wanted.push({ email: row.assignee, name: "" });
  }
  if (wanted.length === 0) return;
  const handles = await peopleOf(c.env.DB, wanted, c.now);
  for (const row of rows) {
    for (const [email, handle] of HANDLES) if (row[email] && row[handle] == null) row[handle] = handles.get(String(row[email]).toLowerCase()) ?? null;
    if (row.assignee && row.assignee_username == null) row.assignee_username = handles.get(String(row.assignee).toLowerCase()) ?? null;
  }
}

export function linkOf(row) {
  const detail = detailOf(row.detail_json);
  return {
    ref: typeof detail.ref === "string" ? detail.ref : null,
    note: typeof detail.note === "string" ? detail.note : null,
    by: personOf(row.by_name, row.by_username, row.by_agent, row.by_via),
    at: row.at,
  };
}

export function cardOf(row, links = [], today = null) {
  return {
    key: K.keyOf(row.kind, row.id),
    kind: row.kind,
    project: row.project,
    status: laneWord(row.lane),
    label: row.label_name,
    lane: row.lane === DONE_LANE ? null : row.place,
    title: row.title,
    assignee: row.assignee && row.assignee !== UNKNOWN.email ? (row.assignee_username ?? null) : null,
    mark: row.mark ?? null,
    mark_by: row.mark && row.mark_email ? { ...personOf(row.mark_name, row.mark_username, row.mark_agent, row.mark_via), auto: Boolean(row.mark_auto) } : null,
    reporter: personOf(row.reporter_name, row.reporter_username, row.reporter_agent, row.reporter_via),
    created_at: row.created_at,
    changed_at: row.changed_at,
    changed_by: personOf(row.changed_name, row.changed_username, row.changed_agent, row.changed_via),
    people: row.people.map(peopleOut),
    ...handled(handlingOf(row.changed_kind, row.changed_event ? row.changed_at : null, row.activity_at, row.changed_username)),
    comments: row.comment_count,
    links,
    ...dueFields(row, today, row.lane !== DONE_LANE),
    ...(row.why === undefined ? {} : { reason: row.why ?? laneWord(row.lane) }),
  };
}

async function tookPartIn(c, rows) {
  for (const row of rows) row.people = tookPart(row);
  const all = rows.flatMap((row) => row.people);
  await readPeople(c.env.DB, all);
  return all;
}

async function settledCards(c, rows) {
  const today = spaceDay(c);
  const ids = rows.map((row) => row.id);
  const linked = ids.length === 0 ? [] : (await c.env.DB.prepare(linksSql()).bind(JSON.stringify(ids)).all()).results;
  await settle(c, [...rows, ...linked, ...(await tookPartIn(c, rows))], ids);
  const byItem = new Map(ids.map((id) => [id, []]));
  for (const row of linked) {
    const link = linkOf(row);
    if (link.ref !== null) byItem.get(row.item_id).push(link);
  }
  return rows.map((row) => cardOf(row, byItem.get(row.id), today));
}

async function cardRow(c, raw, body = false) {
  const id = K.parseKey(raw);
  if (id === null) K.fail(404, `no card ${shownKey(raw)}`);
  const v = boardView(c);
  const q = K.query();
  const scope = scopeOf(v, q);
  const { DB } = c.env;
  const row = await DB.prepare(oneSql(scope, q.bind(id), body)).bind(...q.binds).first();
  if (!row) K.fail(404, `no card ${shownKey(raw)}`);
  return row;
}

function cardPeople(card) {
  return [card.reporter, card.changed_by, ...(card.mark_by ? [card.mark_by] : []), ...card.links.map((link) => link.by)];
}

export async function loadCard(c, raw) {
  const [card] = await settledCards(c, [await cardRow(c, raw)]);
  await withAvatars(c.env.DB, cardPeople(card), card.people);
  return card;
}

function encodeCursor(row) {
  return btoa(JSON.stringify([row.lane, row.keyed, row.ord ?? "", -row.id])).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(text) {
  let value;
  try {
    value = JSON.parse(atob(text.replace(/-/g, "+").replace(/_/g, "/")));
  } catch {
    K.fail(400, "cursor isn't valid");
  }
  const ok =
    Array.isArray(value) &&
    value.length === 4 &&
    Number.isInteger(value[0]) &&
    (value[1] === 0 || value[1] === 1) &&
    typeof value[2] === "string" &&
    value[2].length <= 200 &&
    Number.isSafeInteger(value[3]) &&
    value[3] < 0;
  if (!ok) K.fail(400, "cursor isn't valid");
  return value;
}

export function sinceOf(text) {
  const m = RFC3339.exec(text);
  if (!m) K.fail(400, SINCE_RULE);
  const [year, month, day, hour, minute, second] = m.slice(1, 7).map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  const real =
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day &&
    hour <= 23 &&
    minute <= 59 &&
    second <= 59 &&
    (m[8] === "Z" || (Number(m[9]) <= 23 && Number(m[10]) <= 59));
  const at = Date.parse(text);
  if (!real || !Number.isFinite(at)) K.fail(400, SINCE_RULE);
  return new Date(at).toISOString();
}

export function limitOf(text) {
  const limit = text === null ? DEFAULT_CARDS_LIMIT : Number(text);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_CARDS_LIMIT) K.fail(400, `limit must be 1 to ${MAX_CARDS_LIMIT}`);
  return limit;
}

export async function listCards(c) {
  K.requireEmptyBody(c);
  const params = c.url.searchParams;
  const v = boardView(c);
  const q = K.query();
  const scope = scopeOf(v, q);
  if (params.get("due") === "1") return listDue(c, params, scope, q);
  const outer = listFilters(c, params, q);
  const statuses = statusesOf(params);
  const wanted = statuses.length > 0 ? statuses : LANES.map((_, at) => at).filter((at) => at < DONE_LANE);
  const since = params.get("since");
  if (since !== null) outer.push(`${CHANGED_AT} >= ${q.bind(sinceOf(since))}`);
  const cursor = params.get("cursor");
  if (cursor) {
    const [lane, keyed, ord, id] = decodeCursor(cursor);
    outer.push(`(r.lane, r.keyed, COALESCE(r.ord, ''), -r.id) > (${q.bind(lane)}, ${q.bind(keyed)}, ${q.bind(ord)}, ${q.bind(id)})`);
  }
  const limit = limitOf(params.get("limit"));
  return K.json(200, await shared(c, JSON.stringify(["cards", viewer(c)]), async () => {
    const { results } = await c.env.DB.prepare(listSql(scope, wanted, outer, q.bind(limit + 1), q))
      .bind(...q.binds)
      .all();
    const page = results.slice(0, limit);
    return {
      cards: await cardsOf(c, page),
      next_cursor: results.length > limit ? encodeCursor(page[page.length - 1]) : null,
    };
  }));
}

function keysNamed(kind, detail) {
  if (kind === "merge") return ["into", "item"].filter((field) => typeof detail[field] === "string");
  return kind === "status" && typeof detail.deleted === "string" ? ["deleted"] : [];
}

export async function reachedDetails(c, kinds, details) {
  if (c.reach.all) return details;
  const names = new Set(projectNames(c.reach, c.dir));
  const ids = [...new Set(details.flatMap((detail, at) => keysNamed(kinds[at], detail).map((field) => K.parseKey(detail[field])).filter((id) => id !== null)))];
  const q = K.query([JSON.stringify(ids)]);
  const seen = ids.length === 0 ? [] : (await c.env.DB.prepare(`SELECT id FROM items WHERE id IN (SELECT value FROM json_each(?1)) AND ${reachSql("items", q.bind(JSON.stringify(c.reach.projects)))}`).bind(...q.binds).all()).results;
  const reached = new Set(seen.map((r) => r.id));
  return details.map((detail, at) => {
    const shown = { ...detail };
    if (kinds[at] === "project") for (const end of ["from", "to"]) if (end in shown && !names.has(shown[end])) shown[end] = null;
    for (const field of keysNamed(kinds[at], detail)) if (!reached.has(K.parseKey(detail[field]))) shown[field] = null;
    return shown;
  });
}

export async function knownCards(c) {
  K.requireEmptyBody(c);
  const asked = [...new Set((c.url.searchParams.get("keys") ?? "").split(",").map((key) => key.trim().toUpperCase()).filter(Boolean))];
  if (asked.length > MAX_KNOWN) K.fail(400, `ask for at most ${MAX_KNOWN} keys at a time`);
  const named = asked.flatMap((key) => {
    const kind = /^[A-Z]+-\d+$/.test(key) ? K.kindOfPrefix(key.split("-")[0]) : null;
    const id = kind ? K.parseKey(key) : null;
    return id === null ? [] : [{ key, id, kind }];
  });
  const cards = {};
  if (named.length === 0) return K.json(200, { cards });
  const q = K.query([JSON.stringify(named)]);
  const scope = scopeOf(boardView(c), q);
  const { results } = await c.env.DB.prepare(
    `SELECT json_extract(a.value, '$.key') AS asked, i.id, i.kind, i.title FROM json_each(?1) a CROSS JOIN items i ON i.id = json_extract(a.value, '$.id')
     WHERE ${scope("i")} AND CASE WHEN i.kind = json_extract(a.value, '$.kind') THEN 1
       ELSE EXISTS (SELECT 1 FROM events e WHERE e.item_id = i.id AND e.kind = 'kind' AND json_extract(e.detail_json, '$.from') = json_extract(a.value, '$.kind')) END`,
  ).bind(...q.binds).all();
  for (const row of results) cards[row.asked] = { key: K.keyOf(row.kind, row.id), title: row.title };
  return K.json(200, { cards });
}

export async function getCard(c, rawKey) {
  K.requireEmptyBody(c);
  const row = await cardRow(c, rawKey, true);
  const { DB } = c.env;
  const [linked, said, happened, reactedRows, turned, talked, waited, voiced] = await DB.batch([
    DB.prepare(linksSql()).bind(JSON.stringify([row.id])),
    DB.prepare(
      `SELECT id, author_email, ${shownNameSql("author_email", "author_name")} AS author_name, author_agent, author_via, ${usernameSql("author_email")} AS author_username, body, created_at, parent_id, revision, to_agent
       FROM comments WHERE item_id = ?1 ORDER BY id`,
    ).bind(row.id),
    DB.prepare(
      `SELECT e.kind, e.detail_json, e.at, e.actor_email AS by_email, e.actor_agent AS by_agent, e.actor_via AS by_via,
         ${shownNameSql("e.actor_email")} AS by_name, ${usernameSql("e.actor_email")} AS by_username
       FROM events e WHERE e.item_id = ?1 ORDER BY e.id`,
    ).bind(row.id),
    reactionsStatement(DB, row.id, c.actor.email),
    turnsStatement(c, row.id),
    talkStatement(c, row.id),
    askedStatement(c, row.id),
    voicesStatement(DB, row.id),
  ]);
  const [links, comments, events] = [linked.results, said.results, happened.results];
  const reacted = reactionsByComment(reactedRows.results);
  await settle(c, [row, ...links, ...comments, ...events, ...(await tookPartIn(c, [row]))], [row.id]);
  const details = await reachedDetails(c, events.map((ev) => ev.kind), events.map((ev) => K.detailToday(ev.kind, detailOf(ev.detail_json))));
  const mentioned = [...events.reduce((out, ev, at) => emailsIn(ev.kind, details[at], out), new Set())];
  const handles = new Map();
  if (mentioned.length > 0) {
    const { results } = await DB.prepare(`SELECT email, ${usernameColumnSql()} AS username FROM people WHERE email IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(mentioned)).all();
    for (const r of results) handles.set(r.email, r.username);
  }
  const people = await mentionPeople(c, comments.map((cm) => cm.body), [...c.dir.projects.values()].find((p) => p.name === row.project)?.id);
  const answer = {
    card: { ...cardOf(row, links.map(linkOf), spaceDay(c)), body: row.body },
    comments: comments.map((cm) => ({
      id: cm.id,
      parent_id: cm.parent_id ?? null,
      author: personOf(cm.author_name, cm.author_username, cm.author_agent, cm.author_via),
      body: cm.body,
      ...K.READ_BY_OLDER_P99,
      created_at: cm.created_at,
      revision: cm.revision ?? 1,
      to: cm.to_agent ?? null,
      mentions: mentionsIn(cm.body, people).map((m) => ({ username: m.username })),
      reactions: reacted.get(cm.id) ?? [],
      ...voiceShown(voiced.results.filter((f) => f.comment_id === cm.id)),
    })),
    events: events.map((ev, at) => ({
      kind: ev.kind,
      detail: scrubEmails(ev.kind, details[at], handles),
      by: ev.by_email ? personOf(ev.by_name, ev.by_username, ev.by_agent, ev.by_via) : null,
      at: ev.at,
    })),
    turns: turned.results.map((t) => turnOut(t, c.actor.email)),
    talk: talkOut(talked.results[0] ?? null),
    asked: askedOut(waited.results[0] ?? null),
  };
  answer.answer_to = answerOut(answerTo(row, comments, c.actor.email), (asked) => answer.comments.find((cm) => cm.id === asked.id)?.author ?? answer.card.reporter);
  await withAvatars(DB, [...cardPeople(answer.card), ...answer.comments.map((cm) => cm.author), ...answer.events.map((ev) => ev.by)], answer.card.people);
  return K.json(200, answer);
}

export function waitingListStatement(c) {
  const q = K.query();
  const scope = scopeOf(boardView(c), q);
  const wanted = WAITING_LANES.map((word) => laneIndex(word));
  return c.env.DB.prepare(listSql(scope, wanted, [], q.bind(MAX_CARDS_LIMIT), q, c.actor.email)).bind(...q.binds);
}

export function waitingCountStatement(c, words = WAITING_LANES) {
  const q = K.query();
  const scope = scopeOf(boardView(c), q);
  const lanes = laneLabelsIn(KEPT_MAP, words.map((word) => q.bind(laneIndex(word))).join(", "));
  const email = q.bind(c.actor.email);
  const mine = q.bind(String(c.actor.email).toLowerCase());
  const unseen = unseenSql(mine);
  const dated = datedParts(mine).map(({ from, where }) => `(SELECT count(*) FROM ${from} WHERE ${where} AND ${UNSHELVED} AND ${noMentionSql(mine)} AND NOT ${awaitsMarkSql(lanes, mine)} AND ${scope("i")} AND ${unseen})`);
  return c.env.DB.prepare(
    `WITH ${LANE_MAP_CTE}
     SELECT (SELECT count(*) FROM items i WHERE ${awaitsMarkSql(lanes, mine)} AND ${scope("i")} AND ${unseen})
      + (SELECT count(*) FROM mentions m CROSS JOIN items i ON i.id = m.item_id WHERE m.email = ${email} AND m.dismissed_at IS NULL AND NOT ${awaitsMarkSql(lanes, mine)} AND ${scope("i")} AND ${unseen})
      + ${dated.join("\n      + ")}
      + (SELECT count(*) FROM pins p CROSS JOIN items i ON i.id = p.item_id WHERE p.email = ${mine} AND ${scope("i")}
        AND (NOT ${unseen} OR (NOT ${awaitsMarkSql(lanes, mine)}
          AND ${noMentionSql(mine)}
          AND NOT (${dueWaitingSql(mine)})))) AS n`,
  ).bind(...q.binds);
}

export function waitReasonStatement(c, row) {
  const q = K.query();
  const lanes = laneLabelsSql(WAITING_LANES.map((word) => q.bind(laneIndex(word))).join(", "), MOST);
  const email = q.bind(String(c.actor.email).toLowerCase());
  const id = q.bind(row.id);
  return c.env.DB.prepare(
    `SELECT COALESCE((SELECT m.reason FROM mentions m WHERE m.email = ${email} AND m.item_id = i.id AND m.dismissed_at IS NULL),
        CASE WHEN ${awaitsMarkSql(lanes, email)} THEN 'validating' WHEN ${dueWaitingSql(email)} THEN 'due' END) AS reason,
      NOT ${unseenSql(email)} AS seen
     FROM items i WHERE i.id = ${id}`,
  ).bind(...q.binds);
}

export async function cardsOf(c, rows) {
  const cards = await settledCards(c, rows);
  await withAvatars(c.env.DB, cards.flatMap(cardPeople), cards.flatMap((card) => card.people));
  return cards;
}

export function cardFilters(c, params, q, where) {
  const source = params.get("source");
  if (source === null) return where;
  where.push(`${lastSourceSql("i")} = ${q.bind(sourceOf(source))}`);
  return where;
}

export const CARD_READS = [
  ["GET", /^\/known$/, knownCards],
  ["GET", /^\/cards$/, listCards],
  ["GET", /^\/cards\/([^/]+)$/, getCard],
];

import { EVENT_INSERT, K, OWNER_ONLY, actorBinds, byOf } from "./kit.js";
import { AUTO_MARK_SQL, CROSS_HOLDS, DONE_AT, LANES, LANE_AT_SQL, MARKS_WHERE, SAID_SQL, crossHolds, markAfter, marksAt } from "./cards.js";
import { EVERYWHERE, grantOf, ownReach, parked, reachesItem, unionReach } from "./grants.js";
import { moveByLane, moveMany } from "./one-board.js";
import { noteHook } from "./hooks.js";
import { laned, watch } from "./waiters.js";
import { LONG_KEY, generateKeyBetween, generateNKeysBetween } from "./order.js";
import { LANES_CTE, LANES_SQL } from "./lanes.js";

export const RESOLUTIONS = ["fixed", "abandoned", "duplicate"];
export const LEGACY_STATUSES = {
  inbox: ["inbox", null],
  doing: ["doing", null],
  review: ["done", "fixed"],
  done: ["done", "fixed"],
  landed: ["done", "fixed"],
  new: ["inbox", null],
  confirmed: ["doing", null],
  in_progress: ["doing", null],
  waiting: ["done", "fixed"],
  resolved: ["done", "fixed"],
  abandoned: ["done", "abandoned"],
  duplicate: ["done", "duplicate"],
};
export const START_LABEL = "(SELECT id FROM labels WHERE role = 'inbox')";
export const LABEL_COLUMNS = `lb.name AS label_name, lb.role AS label_role, lb.closes AS label_closes, ${AUTO_MARK_SQL("i")} AS mark_auto, ${LANE_AT_SQL("i")} AS lane_at, ${SAID_SQL("i")} AS said_since_mark`;
export const LABEL_JOIN = "JOIN labels lb ON lb.id = i.label_id";

const LABEL_NAME = /^[\p{L}\p{N}][\p{L}\p{N} ._:+-]{0,31}$/u;
export const MOVED = "this card moved; refreshed";
const CARD_REOPENS = { inbox: 0, doing: 2 };
const TICKET_TTL_MS = 60 * 1000;
const TICKET = /^[0-9a-f]{48}$/;
export const RESCOPED = "what this code reaches changed; reconnect";

export function boardView(c) {
  if (!c.browser || c.reach.all) return { all: true, projects: null };
  return { all: false, projects: c.reach.projects };
}

export function inView(v, row) {
  return reachesItem(v.all || !v.projects ? EVERYWHERE : { all: false, projects: v.projects }, row);
}

export function stageOf(row) {
  if (!row.open) return row.resolution === "abandoned" ? "dropped" : row.resolution === "duplicate" ? "duplicate" : "fixed";
  return row.label_role === "inbox" ? "received" : "in_progress";
}

export function statusOf(raw, resolution) {
  if (typeof raw !== "string") return null;
  if (resolution !== undefined && resolution !== null && !RESOLUTIONS.includes(resolution)) return null;
  const legacy = LEGACY_STATUSES[raw];
  if (!legacy) return null;
  return { role: legacy[0], resolution: legacy[0] === "done" ? (resolution ?? legacy[1]) : null };
}

function nameSql(column) {
  return `(SELECT username FROM people WHERE email = ${column})`;
}

export function pushOf(c, event) {
  const full = { by: byOf(c), at: c.now, ...event };
  noteHook(c, full);
  if (c.env.HUB) c.pushes.push(full);
}

function labelName(raw) {
  const name = typeof raw === "string" ? K.clean(raw).trim().replace(/\s+/g, " ") : "";
  if (!LABEL_NAME.test(name)) K.fail(400, "a label is 1 to 32 letters, digits, spaces or . _ : + -, starting with a letter or digit");
  return name;
}

function labelId(raw) {
  const text = String(raw);
  if (!/^\d{1,15}$/.test(text)) K.fail(404, "no such lane");
  return Number(text);
}

export async function listLabels(c) {
  K.requireEmptyBody(c);
  const { results } = await c.env.DB.prepare(
    `WITH ${LANES_CTE} SELECT ln.id, ln.name, ln.closes, ln.board AS board_id, ln.board_name, ${nameSql("ln.owner")} AS owner_username
     FROM lanes ln ORDER BY ln.position`,
  ).all();
  return K.json(200, {
    labels: results.map((l, at) => ({
      id: l.id,
      name: l.name,
      word: LANES[at] ?? null,
      closes: Boolean(l.closes),
      boards: [{ id: l.board_id, name: l.board_name, owner_username: l.owner_username ?? null }],
    })),
  });
}

export async function patchLabel(c, rawId) {
  K.requireManager(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const { DB } = c.env;
  const label = await DB.prepare(
    `WITH ${LANES_CTE} SELECT id, name, closes FROM lanes WHERE id = ?1`,
  )
    .bind(labelId(rawId))
    .first();
  if (!label) K.fail(404, "no such lane");
  const name = labelName(body.name);
  if (name === label.name) return K.json(200, { id: label.id, name, closes: Boolean(label.closes) });
  if (!ownReach(c).all) K.fail(403, c.browser && c.reach.all ? OWNER_ONLY : "the lanes are the space's; only a code of the whole space renames one");
  try {
    await DB.prepare("UPDATE labels SET name = ?2 WHERE id = ?1").bind(label.id, name).run();
  } catch (error) {
    if (K.isUniqueViolation(error)) K.fail(409, `a label called ${name} exists`);
    throw error;
  }
  pushOf(c, { type: "labels", wide: true, action: "renamed", names: [label.name, name] });
  return K.json(200, { id: label.id, name, closes: Boolean(label.closes) });
}

function labelStatements(c, row, to, opts = {}) {
  const { DB } = c.env;
  if (Number.isInteger(to.at)) laned(c, to.id, to.at);
  const closes = Boolean(to.closes);
  const wasOpen = Boolean(row.open);
  const resolution = closes ? (opts.resolution ?? (wasOpen ? "fixed" : row.resolution)) : null;
  const was = row.mark ?? null;
  const moved = row.label_id !== to.id || wasOpen === closes;
  const fromAt = wasOpen && !row.label_closes ? (row.lane_at ?? 0) : DONE_AT;
  const toAt = closes ? DONE_AT : (to.at ?? 0);
  if (opts.mark && !marksAt(toAt)) K.fail(400, MARKS_WHERE);
  if (moved && crossHolds({ mark: was, from: fromAt, to: toAt, said: Boolean(opts.said) || Boolean(row.said_since_mark) })) K.fail(400, CROSS_HOLDS);
  const marked = markAfter({ moved, done: closes, resolution, mark: was, auto: Boolean(row.mark_auto), asked: opts.mark });
  const next = { ...row, label_id: to.id, label_name: to.name, label_role: to.role ?? null, label_closes: to.closes, open: closes ? 0 : 1, resolution, mark: marked.mark, mark_auto: marked.auto ? 1 : 0 };
  const statusChanged = stageOf(row) !== stageOf(next);
  const openChanged = wasOpen === closes;
  const statements = [
    DB.prepare(
      `UPDATE items SET label_id = ?3, open = ?4, resolution = ?5, mark = ?11,
         duplicate_of = CASE WHEN ?5 = 'duplicate' THEN COALESCE(?8, duplicate_of) END,
         closed_at = CASE WHEN ?4 THEN NULL WHEN open = 1 THEN ?6 ELSE closed_at END,
         updated_at = ?6, activity_at = CASE WHEN ?14 THEN activity_at ELSE ?6 END,
         public_activity_at = CASE WHEN ?7 AND NOT ?14 THEN ?6 ELSE public_activity_at END
       WHERE id = ?1 AND label_id = ?2 AND mark IS ?12 AND COALESCE(${AUTO_MARK_SQL("items")}, 0) = ?13
         AND (?9 IS NULL OR (SELECT key FROM board_positions WHERE board_id = ?9 AND item_id = ?1 AND label_id = ?2) IS ?10)
         AND ${opts.guard?.sql ?? "1"}`,
    ).bind(row.id, row.label_id, to.id, closes ? 0 : 1, resolution, c.now, statusChanged ? 1 : 0, opts.duplicateOf ?? null, opts.seen ? opts.seen.board : null, opts.seen ? opts.seen.key : null, marked.mark, was, row.mark_auto ? 1 : 0, opts.quiet ? 1 : 0, ...(opts.guard?.binds ?? [])),
  ];
  const events = [];
  const actor = c.actor ? c.actor.email ?? null : null;
  const [agent, via] = actorBinds(c);
  if (row.label_id !== to.id) events.push({ kind: "label", detail: { from: row.label_name, to: to.name, ...(opts.quiet ? { auto: true } : {}) }, internal: 1 });
  if (statusChanged) {
    const detail = { from: stageOf(row), to: stageOf(next) };
    if (resolution) detail.resolution = resolution;
    events.push({ kind: "status", detail, internal: 0 });
  }
  if (marked.mark !== was) events.push({ kind: "mark", detail: { from: was, to: marked.mark, ...(marked.auto || opts.mark === undefined ? { auto: true } : {}) }, internal: 0 });
  if (events.length > 0) {
    statements.push(
      DB.prepare(
        `${EVENT_INSERT}
         SELECT ?1, ?2, json_extract(value, '$.kind'), json_extract(value, '$.detail'), json_extract(value, '$.internal'), ?3, ?4, ?6
         FROM json_each(?5) WHERE changes() > 0`,
      ).bind(row.id, actor, c.now, agent, JSON.stringify(events.map((e) => ({ ...e, detail: JSON.stringify(e.detail) }))), via),
    );
  }
  const after = () => {
    const key = K.keyOf(row.kind, row.id);
    if (row.label_id !== to.id || openChanged) {
      pushOf(c, {
        type: "label",
        key,
        projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id],
        title: row.title,
        from: row.label_name,
        to: to.name,
        ...(openChanged ? { done: closes ? "closed" : "reopened", resolution } : {}),
      });
    }
    if (row.label_id !== to.id || openChanged) {
      const merged = opts.mergedInto && resolution === "duplicate" ? { merged_into: opts.mergedInto.key, merged_project: opts.mergedInto.project } : {};
      K.sendMail(c, row, { what: "move", to: to.name, ...merged });
    }
  };
  return { statements, next, after, events };
}

export async function leaveNew(c, row, guard = null) {
  const inNew = row.open && !row.label_closes && row.lane_at === 0;
  const to = inNew ? await oneLane(c, 1) : null;
  if (!to) return { statements: [], tell: () => {} };
  const { statements } = labelStatements(c, row, { ...to, at: 1 }, { quiet: true, guard });
  const tell = (result) => {
    if (!result.meta.changes || !c.env.HUB) return;
    c.pushes.push({ type: "label", key: K.keyOf(row.kind, row.id), projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id], title: row.title, from: row.label_name, to: to.name, by: byOf(c), at: c.now });
  };
  return { statements, tell };
}

async function oneLane(c, index) {
  const { results } = await c.env.DB.prepare(LANES_SQL).all();
  const lane = results.at(index);
  return lane ? { ...lane, closes: index === -1 ? 1 : 0 } : null;
}

export async function closeItem(c, row, resolution, opts = {}) {
  const to = row.label_closes ? { id: row.label_id, name: row.label_name, role: row.label_role, closes: 1 } : await oneLane(c, -1);
  if (to) to.at = DONE_AT;
  if (!to) K.fail(409, "no lane closes cards; run p99 deploy");
  return applyLabel(c, row, to, { ...opts, resolution });
}

export async function reopenItem(c, row, role = "inbox", opts = {}) {
  const at = CARD_REOPENS[role] ?? 0;
  const to = (await oneLane(c, at)) ?? (await c.env.DB.prepare("SELECT id, name, role, closes FROM labels WHERE role = ?1").bind(role).first());
  return applyLabel(c, row, to ? { ...to, at } : to, opts);
}

async function applyLabel(c, row, to, opts) {
  const plan = labelStatements(c, row, to, opts);
  await watch(c, [row]);
  const results = await c.env.DB.batch(plan.statements);
  if (!results[0].meta.changes) K.fail(409, MOVED, "moved");
  plan.after();
  return plan.next;
}

export function labelChangeStatements(c, row, to, opts = {}) {
  return labelStatements(c, row, to, opts);
}

export const LANE_ROWS = `SELECT i.id, i.project_id, bp.key FROM items i
  LEFT JOIN board_positions bp ON bp.board_id = ?1 AND bp.item_id = i.id AND bp.label_id = i.label_id
  WHERE i.label_id = ?2 ORDER BY bp.key IS NOT NULL, bp.key, i.id DESC`;
const KEYED = "FROM board_positions bp JOIN items i ON i.id = bp.item_id AND i.label_id = bp.label_id WHERE bp.board_id = ?1 AND bp.label_id = ?2 AND bp.item_id <> ?3";
const ANCHOR_KEY = "(SELECT key FROM board_positions WHERE board_id = ?1 AND item_id = ?4 AND label_id = ?2)";
const NEAR = {
  anchor: `SELECT 'anchor' AS part, i.id, i.project_id, bp.key FROM items i
      LEFT JOIN board_positions bp ON bp.board_id = ?1 AND bp.item_id = i.id AND bp.label_id = i.label_id
      WHERE i.id = ?4 AND i.label_id = ?2 AND i.id <> ?3
    UNION ALL SELECT * FROM (SELECT 'prev', NULL, NULL, bp.key ${KEYED} AND bp.key <= ${ANCHOR_KEY} AND (bp.key < ${ANCHOR_KEY} OR bp.item_id > ?4)
      ORDER BY bp.key DESC, bp.item_id LIMIT 1)
    UNION ALL SELECT * FROM (SELECT 'next', NULL, NULL, bp.key ${KEYED} AND bp.key >= ${ANCHOR_KEY} AND (bp.key > ${ANCHOR_KEY} OR bp.item_id < ?4)
      ORDER BY bp.key, bp.item_id DESC LIMIT 1)`,
  top: `SELECT * FROM (SELECT 'first' AS part, NULL AS id, bp.key ${KEYED} ORDER BY bp.key, bp.item_id DESC LIMIT 1)
    UNION ALL SELECT * FROM (SELECT 'loose', i.id, NULL FROM items i WHERE i.label_id = ?2 AND i.id <> ?3
      AND NOT EXISTS (SELECT 1 FROM board_positions bp WHERE bp.board_id = ?1 AND bp.item_id = i.id AND bp.label_id = i.label_id) ORDER BY i.id DESC)`,
};

const TAG_DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

function tagged(prev, next) {
  const [a, b, c] = crypto.getRandomValues(new Uint8Array(3));
  const tag = TAG_DIGITS[a % 62] + TAG_DIGITS[b % 62] + TAG_DIGITS[1 + (c % 61)];
  const key = generateKeyBetween(prev, next);
  if (next === null || key + tag < next) return key + tag;
  const lower = generateKeyBetween(prev, key) + tag;
  return lower < next ? lower : key;
}

function between(selfId, prev, next) {
  if (prev !== null && next !== null && prev >= next) return null;
  const key = tagged(prev, next);
  return key.length <= LONG_KEY ? { key, rows: [{ id: selfId, key }] } : null;
}

const PLACE = /^[A-Za-z][0-9A-Za-z]{1,99}$/;

export function placeBetween(selfId, over, under) {
  const [prev, next] = [over ?? null, under ?? null];
  if (prev === null && next === null) return null;
  for (const key of [prev, next]) if (key !== null && (typeof key !== "string" || !PLACE.test(key))) return null;
  try {
    return between(selfId, prev, next);
  } catch {
    return null;
  }
}

export async function placeNear(DB, board, labelId, selfId, anchor = null) {
  const read = async (sql, ...more) => (await DB.prepare(sql).bind(board, labelId, selfId, ...more).all()).results;
  const keyOf = (rows, part) => rows.find((r) => r.part === part)?.key ?? null;
  let found = null;
  if (anchor) {
    const rows = await read(NEAR.anchor, anchor.id);
    found = rows.find((r) => r.part === "anchor") ?? null;
    if (!found) return { anchor: null, place: null };
    if (found.key !== null) {
      const prev = keyOf(rows, "prev");
      if (anchor.side === "after") return { anchor: found, place: between(selfId, found.key, keyOf(rows, "next")) };
      if (prev !== null) return { anchor: found, place: between(selfId, prev, found.key) };
    }
  }
  const rows = await read(NEAR.top);
  const loose = rows.filter((r) => r.part === "loose").map((r) => r.id).sort((a, b) => b - a);
  const first = keyOf(rows, "first");
  if (loose.length === 0) return { anchor: found, place: between(selfId, null, first) };
  const at = found && found.key === null ? loose.indexOf(found.id) : -1;
  const slot = !found ? 0 : at < 0 ? loose.length : anchor.side === "before" ? at : at + 1;
  const ordered = [...loose.slice(0, slot), selfId, ...loose.slice(slot)];
  const keys = generateNKeysBetween(null, first, ordered.length);
  return { anchor: found, place: { key: keys[slot], rows: ordered.map((id, i) => ({ id, key: keys[i] })) } };
}

export async function placeTop(DB, board, labelId, selfId) {
  const { place } = await placeNear(DB, board, labelId, selfId);
  return place ?? placeIn((await DB.prepare(LANE_ROWS).bind(board, labelId).all()).results, selfId, null, null);
}

export function placeIn(column, selfId, anchor, anchorId) {
  const list = column.filter((r) => r.id !== selfId);
  let slot = 0;
  if (anchor) {
    const at = list.findIndex((r) => r.id === anchorId);
    if (at < 0) K.fail(400, `${anchor.raw} isn't in that column of the board`);
    slot = anchor.side === "before" ? at : at + 1;
  }
  const unkeyed = list.filter((r) => r.key === null).length;
  if (unkeyed === 0 || slot > unkeyed) {
    const prev = slot > 0 ? list[slot - 1].key : null;
    const next = slot < list.length ? list[slot].key : null;
    if (prev === null || next === null || prev < next) {
      const key = generateKeyBetween(prev, next);
      if (key.length <= LONG_KEY) return { key, rows: [{ id: selfId, key }] };
    }
  }
  const ordered = [...list.slice(0, slot), { id: selfId }, ...list.slice(slot)];
  const keys = generateNKeysBetween(null, null, ordered.length);
  const rows = ordered.map((r, i) => ({ id: r.id, key: keys[i] }));
  return { key: keys[slot], rows };
}

export async function postMove(c) {
  K.requireEditor(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  if (body.keys !== undefined) return moveMany(c, body);
  for (const f of ["key", "from", "to"]) if (typeof body[f] !== "string" || body[f].length === 0) K.fail(400, `${f} is required`);
  for (const f of ["before", "after"]) if (body[f] !== undefined && body[f] !== null && typeof body[f] !== "string") K.fail(400, `${f} must be a card key`);
  return moveByLane(c, body);
}

export async function postStreamTicket(c) {
  if (!c.env.HUB) K.fail(404, "this Worker has no push yet; run p99 deploy");
  const v = boardView(c);
  const ticket = K.hex(crypto.getRandomValues(new Uint8Array(24)));
  const ttl = Math.min(TICKET_TTL_MS, Number(c.env.TICKET_TTL_MS) || TICKET_TTL_MS);
  const codes = c.code && Array.isArray(c.code.codes) ? c.code.codes : null;
  await K.hubOf(c.env).ticket(await K.sha256Hex(K.encoder.encode(ticket)), { projects: v.all ? null : v.projects, code: c.code ? c.code.id : null, codes, until: Date.now() + ttl });
  return K.json(201, { ticket, expires_in: Math.ceil(ttl / 1000), version: c.env.VERSION || "dev" });
}

export async function ticketStream(request, env, url) {
  if (request.method !== "GET") K.fail(404, "no such route");
  const ticket = url.searchParams.get("t") || "";
  if (!TICKET.test(ticket)) K.fail(401, "a valid stream ticket is required");
  if (!env.HUB) K.fail(404, "this Worker has no push yet; run p99 deploy");
  if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") K.fail(400, "the stream takes a WebSocket upgrade");
  const target = new URL("https://hub.p99/connect");
  target.searchParams.set("ticket", await K.sha256Hex(K.encoder.encode(ticket)));
  return K.hubOf(env).fetch(new Request(target, request));
}

export async function liveCodes(DB, ids) {
  const wanted = [...new Set(ids.filter((id) => id !== null && id !== undefined))];
  if (wanted.length === 0) return new Set();
  try {
    const { results } = await DB.prepare(
      `SELECT id FROM codes WHERE id IN (SELECT value FROM json_each(?1)) AND revoked_at IS NULL
         AND (grant_json IS NULL OR json_extract(grant_json, '$.space') IS 1 OR json_array_length(grant_json, '$.projects') > 0)`,
    )
      .bind(JSON.stringify(wanted))
      .all();
    return new Set(results.map((r) => r.id));
  } catch (error) {
    console.error(error && error.stack ? error.stack : String(error));
    return null;
  }
}

function codesOf(seen) {
  if (Array.isArray(seen.codes) && seen.codes.length > 0) return seen.codes;
  return seen.code === undefined || seen.code === null ? [] : [seen.code];
}

export async function liveSockets(DB, sockets) {
  const live = await liveCodes(DB, sockets.flatMap(([, seen]) => codesOf(seen)));
  return sockets.filter(([socket, seen]) => {
    const ids = codesOf(seen);
    if (ids.length === 0) return true;
    if (live === null) return false;
    if (ids.every((id) => live.has(id))) return true;
    try {
      socket.close(4001, "this code was revoked");
    } catch {}
    return false;
  });
}

export function closeRescoped(sockets, code = null) {
  return sockets.filter(([socket, seen]) => {
    const hit = code === null ? Array.isArray(seen.projects) : codesOf(seen).includes(code);
    if (!hit) return true;
    try {
      socket.close(4003, RESCOPED);
    } catch {}
    return false;
  });
}

export async function fanOut(DB, sockets, events) {
  const lines = events.map(({ projects, wide, ...event }) => {
    const line = JSON.stringify(event);
    const last = projects?.at(-1);
    return { projects: projects ?? [], every: !!wide, last, line, unnamed: last === undefined || typeof event.project !== "string" ? line : JSON.stringify({ ...event, project: null }) };
  });
  for (const [socket, seen] of await liveSockets(DB, sockets)) {
    const reached = Array.isArray(seen.projects) ? seen.projects : null;
    for (const { projects, every, last, line, unnamed } of lines) {
      const heard = reached === null || projects.some((p) => reached.includes(p));
      if (!every && !heard) continue;
      try {
        socket.send(reached === null || reached.includes(last) ? line : unnamed);
      } catch {}
    }
  }
}

export function publisher(DB, sockets) {
  let tail = Promise.resolve();
  return (events) => {
    const run = tail.then(() => fanOut(DB, sockets(), events));
    tail = run.catch(() => {});
    return run;
  };
}

export async function redeemTicket(storage, url, DB) {
  const hash = url.searchParams.get("ticket");
  const key = `ticket:${hash}`;
  const entry = await storage.get(key);
  if (entry) await storage.delete(key);
  if (!entry || entry.until < Date.now()) return null;
  const code = entry.code ?? null;
  const ids = codesOf(entry);
  const scope = ids.length === 0 ? { projects: entry.projects ?? null } : await codeScope(DB, ids);
  if (!scope || entry.fence) return null;
  return ids.length > 1 ? { ...scope, code, codes: ids } : { ...scope, code };
}

export async function codeScope(DB, ids) {
  try {
    const { results } = await DB.prepare(
      `SELECT k.id, k.grant_json FROM codes k WHERE k.id IN (SELECT value FROM json_each(?1)) AND k.revoked_at IS NULL`,
    )
      .bind(JSON.stringify(ids))
      .all();
    if (results.length !== new Set(ids).size) return null;
    if (results.every((row) => parked(grantOf(row)))) return null;
    const reach = unionReach(results);
    return reach.all ? { projects: null } : { projects: reach.projects };
  } catch (error) {
    console.error(error && error.stack ? error.stack : String(error));
    return null;
  }
}

export async function storeTicket(storage, hash, entry) {
  await storage.put(`ticket:${hash}`, entry);
  const now = Date.now();
  const stale = [];
  for (const [key, value] of await storage.list({ prefix: "ticket:", limit: 200 })) {
    if (!value || value.until < now) stale.push(key);
  }
  if (stale.length > 0) await storage.delete(stale);
}

export const BOARD_ROUTES = [
  ["GET", /^\/labels$/, listLabels],
  ["PATCH", /^\/labels\/(\d{1,15})$/, patchLabel],
  ["POST", /^\/move$/, postMove],
];

import { CARDS_BOARD_SQL, WAITING_LANES, laneIndex } from "./cards.js";
import { DUE_FOR, UNSHELVED, addDays } from "./due.js";
import { pushReady } from "./push-links.js";

const WAITING_AT = WAITING_LANES.map(laneIndex);
const SAID = "SELECT m.item_id, m.email, m.reason, m.comment_id, m.at, m.ask FROM mentions m WHERE m.dismissed_at IS NULL";
const LANES_NOW = `SELECT label_id FROM board_columns WHERE board_id = ${CARDS_BOARD_SQL} ORDER BY position`;

function among(column, ids, only) {
  const listed = ids.length === 1 ? `${column} = ?1` : `${column} IN (SELECT value FROM json_each(?1))`;
  return { sql: only ? `${listed} AND email = ?2` : listed, binds: [ids.length === 1 ? ids[0] : JSON.stringify(ids), ...(only ? [only] : [])] };
}

function saidStatements(DB, ids, only) {
  const said = among("m.item_id", ids, only);
  const seen = among("item_id", ids, only);
  return [DB.prepare(`${SAID} AND ${said.sql}`).bind(...said.binds), DB.prepare(`SELECT item_id, email FROM seen WHERE ${seen.sql}`).bind(...seen.binds)];
}

export function ownSaidStatement(c, id) {
  return c.env.DB.prepare(`${SAID} AND m.item_id = ?1 AND m.email = ?2 AND NOT EXISTS (SELECT 1 FROM seen s WHERE s.email = ?2 AND s.item_id = ?1)`).bind(id, mailOf(c));
}

function waitsOf(cards, said, seen, only) {
  const waits = [];
  for (const card of cards) {
    const holder = String(card.holder ?? "").toLowerCase();
    const mine = new Map(said.filter((m) => m.item_id === card.id).map((m) => [m.email, { reason: m.reason, comment: m.comment_id || null, at: m.at, ask: m.ask ?? "" }]));
    const held = holder && (card.awaits || card.due) ? [holder] : [];
    for (const email of new Set([...mine.keys(), ...held])) {
      if (only && email !== only) continue;
      const holds = email === holder;
      waits.push({ email, id: card.id, kind: card.kind, said: mine.get(email) ?? null, awaits: holds && card.awaits, due: holds ? card.due : null, seen: seen.some((s) => s.item_id === card.id && s.email === email) });
    }
  }
  return waits;
}

const awaitsAt = (at, mark) => WAITING_AT.includes(at) && (mark ?? null) === null;

function cardBefore(c, row) {
  const shelved = Boolean(c.dir?.projects?.get(row.project_id)?.archived);
  return { id: row.id, kind: row.kind, holder: row.assignee ?? row.reporter_email, awaits: awaitsAt(row.lane_at ?? 0, row.mark), due: row.open && row.due && !shelved ? row.due : null };
}

export function timeOf(c) {
  const at = Date.parse(c.now);
  return Number.isFinite(at) ? at : Date.now();
}

export async function watch(c, rows, { only = null, said = null } = {}) {
  if (!c.actor || !pushReady(c.env, timeOf(c))) return;
  const fresh = rows.filter((row) => !c.watched?.has(row.id));
  if (fresh.length === 0) return;
  const [says, sees] = said ? [said, []] : (await c.env.DB.batch(saidStatements(c.env.DB, fresh.map((row) => row.id), only))).map((r) => r.results);
  c.watched ??= new Map();
  for (const row of fresh) c.watched.set(row.id, { at: row.lane_at ?? 0, label: row.label_id, only, waits: waitsOf([cardBefore(c, row)], says, sees, only) });
}

const mailOf = (c) => String(c.actor.email).toLowerCase();

export function watchAnswer(c, row, asked) {
  return watch(c, [row], { only: mailOf(c), said: [{ item_id: row.id, email: mailOf(c), reason: "ask", ...asked }] });
}

export function watchMine(c, row) {
  return watch(c, [row], { only: mailOf(c) });
}

export async function watchByHand(c, row) {
  if (c.actor && !c.actor.agent) await watchMine(c, row);
}

export function laned(c, label, at) {
  (c.lanedAt ??= new Map()).set(label, at);
}

export async function waitersNow(DB, ids, { before = new Map(), lanes = new Map(), only = null } = {}) {
  if (ids.length === 0) return [];
  const { sql, binds } = among("i.id", ids, null);
  const [cards, said, seen] = (await DB.batch([
    DB.prepare(`SELECT i.id, i.kind, i.label_id, i.mark, ${DUE_FOR} AS holder, CASE WHEN i.due IS NOT NULL AND i.open = 1 AND ${UNSHELVED} THEN i.due END AS due FROM items i WHERE ${sql}`).bind(...binds),
    ...saidStatements(DB, ids, only),
  ])).map((r) => r.results);
  let now = null;
  const laneAt = async (card) => {
    const was = before.get(card.id);
    if (was && was.label === card.label_id) return was.at;
    if (lanes.has(card.label_id)) return lanes.get(card.label_id);
    now ??= (await DB.prepare(LANES_NOW).all()).results.map((r) => r.label_id);
    return now.indexOf(card.label_id);
  };
  for (const card of cards) card.awaits = (card.mark ?? null) === null && awaitsAt(await laneAt(card), null);
  return waitsOf(cards, said, seen, only);
}

export async function watchedNow(c) {
  const out = [];
  const groups = new Map();
  for (const [id, { only }] of c.watched) groups.set(only, [...(groups.get(only) ?? []), id]);
  for (const [only, ids] of groups) out.push(...(await waitersNow(c.env.DB, ids, { before: c.watched, lanes: c.lanedAt, only })));
  return out;
}

export function isListed(w) {
  return Boolean(w) && !w.seen && Boolean(w.said || w.awaits || w.due);
}

const dueSoon = (w, today) => Boolean(w?.due) && w.due <= addDays(today, 1);

export function isLoud(w, today) {
  return isListed(w) && Boolean(w.said || w.awaits || dueSoon(w, today));
}

function saidAnew(now, was) {
  if (!now?.said || now.seen) return null;
  if (now.said.reason === "ask" && (was?.said?.reason !== "ask" || (now.said.at > was.said.at && (was.seen || now.said.ask !== was.said.ask)))) return "ask";
  if (now.said.comment !== null && now.said.comment !== (was?.said?.comment ?? null)) return "comment";
  return null;
}

function begun(now, was, today) {
  if (now.awaits && !was?.awaits) return "awaits";
  return dueSoon(now, today) && was?.due !== now.due ? "due" : null;
}

export function changesOf(before, after, today) {
  const byMark = (waits) => new Map(waits.map((w) => [`${w.email} ${w.id}`, w]));
  const [then, since] = [byMark(before), byMark(after)];
  const out = [];
  for (const mark of new Set([...then.keys(), ...since.keys()])) {
    const was = then.get(mark) ?? null;
    const now = since.get(mark) ?? null;
    const { email, id, kind } = now ?? was;
    const [wasLoud, loud] = [isLoud(was, today), isLoud(now, today)];
    const why = saidAnew(now, was) ?? (loud && !wasLoud ? begun(now, was, today) : null);
    if (why) out.push({ email, id, kind, why, now });
    else if (wasLoud && !loud) out.push({ email, id, kind, why: "gone", now });
    else if (isListed(was) !== isListed(now)) out.push({ email, id, kind, why: "count", now });
  }
  return out;
}

import { K } from "./kit.js";
import { PINNED, cardsOf, waitReasonStatement, waitingCountStatement, waitingListStatement } from "./cards-read.js";
import { shared } from "./etag.js";
import { watchAnswer, watchMine } from "./waiters.js";
import { agentWord, goStatements, goStraight, goTo, samePlan, settledStatement, talkOut, toldGo } from "./turns.js";

export const ASK_CHARS = 2000;
const ASK_RULE = `text must be 1 to ${ASK_CHARS} characters`;
const NOTE_CHARS = 2000;
const ANSWER_RULE = `answer with go, true or false, or with the agent that gets the go, and note at most ${NOTE_CHARS} characters`;
const NO_ASK = "no question of yours waits on this card";
const AGENT_ANSWER = "only the person answers their own question; an agent can't";
const HANDLING_RULE = "state must be working";

function asksStatement(c, ids) {
  return c.env.DB.prepare(
    "SELECT item_id, ask FROM mentions WHERE email = ?1 AND reason = 'ask' AND item_id IN (SELECT value FROM json_each(?2))",
  ).bind(c.actor.email.toLowerCase(), JSON.stringify(ids));
}

function pinsStatement(c) {
  return c.env.DB.prepare("SELECT item_id, at FROM pins WHERE email = ?1").bind(c.actor.email.toLowerCase());
}

export function pinsFirst(rows, pins) {
  const waits = new Set(rows.filter((row) => row.why !== PINNED).map((row) => row.id));
  const kept = rows.filter((row) => row.why !== PINNED || !waits.has(row.id));
  const order = (row) => (pins.has(row.id) ? [0, pins.get(row.id), row.id] : [1, "", 0]);
  return kept
    .map((row, at) => ({ row, at, by: order(row) }))
    .sort((a, b) => a.by[0] - b.by[0] || a.by[1].localeCompare(b.by[1]) || a.by[2] - b.by[2] || a.at - b.at)
    .map(({ row }) => row);
}

export async function getWaiting(c) {
  K.requireEmptyBody(c);
  const { DB } = c.env;
  const body = await shared(c, JSON.stringify(["waiting", c.actor?.email ?? null, c.reach ?? null]), async () => {
    const [listed, counted, pinned] = await DB.batch([waitingListStatement(c), waitingCountStatement(c), pinsStatement(c)]);
    const pins = new Map(pinned.results.map((row) => [row.item_id, row.at]));
    const rows = pinsFirst(listed.results, pins);
    const asked = rows.filter((row) => row.why === "ask").map((row) => row.id);
    const asks = new Map();
    const talks = new Map();
    if (asked.length > 0) {
      const [said, settled] = await DB.batch([asksStatement(c, asked), settledStatement(c, asked)]);
      for (const row of said.results) asks.set(row.item_id, row.ask ?? "");
      for (const row of settled.results) talks.set(row.item_id, talkOut(row));
    }
    const cards = await cardsOf(c, rows);
    for (const [at, row] of rows.entries()) {
      if (asks.has(row.id)) cards[at].ask = asks.get(row.id);
      if (talks.has(row.id)) cards[at].settled = talks.get(row.id);
      if (pins.has(row.id)) Object.assign(cards[at], { pinned: true, pinned_at: pins.get(row.id) });
    }
    return { count: counted.results[0]?.n ?? 0, cards };
  });
  return K.json(200, body);
}

export async function postDismiss(c, rawKey) {
  K.requireEmptyBody(c);
  const row = await K.loadOwnItem(c, rawKey);
  const { DB } = c.env;
  const waits = await waitReasonStatement(c, row).first();
  const dismissed = Boolean(waits?.reason) && !waits.seen;
  if (dismissed) {
    await watchMine(c, row);
    await DB.prepare("INSERT INTO seen (email, item_id, at) VALUES (?1, ?2, ?3) ON CONFLICT (email, item_id) DO NOTHING").bind(c.actor.email.toLowerCase(), row.id, c.now).run();
  }
  return K.json(200, { key: K.keyOf(row.kind, row.id), dismissed, reason: dismissed ? waits.reason : null });
}

export async function deleteDismiss(c, rawKey) {
  K.requireEmptyBody(c);
  const row = await K.loadOwnItem(c, rawKey);
  const { DB } = c.env;
  const email = c.actor.email.toLowerCase();
  await watchMine(c, row);
  const [seen, said] = await DB.batch([
    DB.prepare("DELETE FROM seen WHERE email = ?1 AND item_id = ?2 RETURNING at").bind(email, row.id),
    DB.prepare("UPDATE mentions SET dismissed_at = NULL WHERE email = ?1 AND item_id = ?2 AND dismissed_at IS NOT NULL RETURNING reason").bind(email, row.id),
  ]);
  const restored = seen.results.length > 0 || said.results.length > 0;
  const waits = restored ? await waitReasonStatement(c, row).first() : null;
  return K.json(200, { key: K.keyOf(row.kind, row.id), dismissed: false, restored, reason: waits?.reason ?? null });
}

export async function putPin(c, rawKey) {
  K.requireEmptyBody(c);
  const row = await K.loadOwnItem(c, rawKey);
  const { DB } = c.env;
  const email = c.actor.email.toLowerCase();
  const [, { results }] = await DB.batch([
    DB.prepare("INSERT INTO pins (email, item_id, at) VALUES (?1, ?2, ?3) ON CONFLICT (email, item_id) DO NOTHING").bind(email, row.id, c.now),
    DB.prepare("SELECT at FROM pins WHERE email = ?1 AND item_id = ?2").bind(email, row.id),
  ]);
  return K.json(200, { key: K.keyOf(row.kind, row.id), pinned: true, pinned_at: results[0]?.at ?? c.now });
}

export async function deletePin(c, rawKey) {
  K.requireEmptyBody(c);
  const row = await K.loadOwnItem(c, rawKey);
  const { results } = await c.env.DB.prepare("DELETE FROM pins WHERE email = ?1 AND item_id = ?2 RETURNING at").bind(c.actor.email.toLowerCase(), row.id).all();
  return K.json(200, { key: K.keyOf(row.kind, row.id), pinned: false, unpinned: results.length > 0 });
}

function touched(c, row) {
  return c.env.DB.prepare("UPDATE items SET updated_at = ?2, activity_at = ?2 WHERE id = ?1").bind(row.id, c.now);
}

export function askStatements(c, itemId, text, plan = null) {
  const { DB } = c.env;
  const agreed = (email, item, at, comment) => `(${comment} IS NULL OR EXISTS (SELECT 1 FROM talks WHERE item_id = ${item} AND email = ${email} AND state = 'agreed' AND comment_id = ${comment} AND at = ${at}))`;
  return [
    DB.prepare(
      `INSERT INTO mentions (email, item_id, comment_id, at, reason, ask) SELECT ?1, ?2, 0, ?3, 'ask', ?4 WHERE ${agreed("?1", "?2", "?3", "?5")}
       ON CONFLICT (email, item_id) DO UPDATE SET reason = 'ask', ask = excluded.ask, at = excluded.at, dismissed_at = NULL`,
    ).bind(c.actor.email.toLowerCase(), itemId, c.now, text, plan),
    DB.prepare(`${K.EVENT_INSERT} SELECT ?1, ?2, 'ask', '{}', 0, ?3, ?4, ?5 WHERE ${agreed("lower(?2)", "?1", "?3", "?6")}`).bind(itemId, c.actor.email, c.now, ...K.actorBinds(c), plan),
    DB.prepare("UPDATE changes SET n = n + 1 WHERE what = 'reads'"),
  ];
}

export async function postAsk(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await K.loadOwnItem(c, rawKey);
  const text = typeof body.text === "string" ? K.clean(body.text).trim() : "";
  if (!K.isText(text, 1, ASK_CHARS)) K.fail(400, ASK_RULE);
  const { DB } = c.env;
  await watchMine(c, row);
  const move = await K.leaveNew(c, row);
  const [moved] = await DB.batch([
    ...move.statements,
    ...askStatements(c, row.id, text),
    touched(c, row),
  ]);
  move.tell(moved);
  K.push(c, "change", row, { what: ["ask"] });
  return K.json(201, { key: K.keyOf(row.kind, row.id), asked: true, text, at: c.now });
}

export function askEnds(c, email, itemId, at = null) {
  const { DB } = c.env;
  return [
    DB.prepare(
      `UPDATE mentions SET ask = NULL, at = cm.created_at,
         reason = CASE WHEN EXISTS (SELECT 1 FROM comments p WHERE p.id = cm.parent_id AND lower(p.author_email) = ?1) THEN 'reply' ELSE 'mention' END
       FROM comments cm
       WHERE mentions.email = ?1 AND mentions.item_id = ?2 AND mentions.reason = 'ask' AND (?4 IS NULL OR mentions.at = ?4) AND cm.id = mentions.comment_id
         AND cm.created_at > COALESCE((SELECT read_at FROM reads WHERE actor_email = ?3 AND item_id = ?2), '')`,
    ).bind(email, itemId, c.actor.email, at),
    DB.prepare("DELETE FROM mentions WHERE email = ?1 AND item_id = ?2 AND reason = 'ask' AND (?3 IS NULL OR at = ?3)").bind(email, itemId, at),
  ];
}

export async function postAnswer(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  if (c.actor.agent) K.fail(403, AGENT_ANSWER);
  const row = await K.loadOwnItem(c, rawKey);
  const note = body.note === undefined || body.note === null ? null : typeof body.note === "string" ? K.clean(body.note).trim() : undefined;
  const picked = body.with !== undefined && body.with !== null;
  const go = picked && body.go === undefined ? true : body.go;
  if (typeof go !== "boolean" || (picked && !go) || note === undefined || (note !== null && !K.isText(note, 0, NOTE_CHARS))) K.fail(400, ANSWER_RULE);
  const same = await samePlan(c, row.id, body.talk_at, go, picked ? agentWord(body.with) : null);
  if (same) return K.json(200, { key: K.keyOf(row.kind, row.id), go, ...(same.with ? { with: same.with } : {}), note: same.note ?? null, ask: "", already: true });
  if (picked && (body.talk_at === undefined || body.talk_at === null)) {
    const said = await goStraight(c, row, agentWord(body.with), note);
    if (said) return said;
  }
  const to = picked ? await goTo(c, row.id, body.with) : null;
  const { DB } = c.env;
  const email = c.actor.email.toLowerCase();
  const move = await K.leaveNew(c, row, { sql: "EXISTS (SELECT 1 FROM mentions WHERE email = ?15 AND item_id = ?1 AND reason = 'ask')", binds: [email] });
  const done = await DB.batch([
    ...move.statements,
    DB.prepare("SELECT ask, at, comment_id FROM mentions WHERE email = ?1 AND item_id = ?2 AND reason = 'ask'").bind(email, row.id),
    DB.prepare(`${K.EVENT_INSERT} SELECT ?1, ?2, 'answer', ?3, 0, ?4, ?5, ?6 WHERE EXISTS (SELECT 1 FROM mentions WHERE email = ?7 AND item_id = ?1 AND reason = 'ask')`).bind(
      row.id,
      c.actor.email,
      JSON.stringify({ go, ...(to ? { with: to } : {}), ...(note ? { note } : {}), ...(body.talk_at ? { talk_at: body.talk_at } : {}) }),
      c.now,
      ...K.actorBinds(c),
      email,
    ),
    DB.prepare("UPDATE items SET updated_at = ?2, activity_at = ?2 WHERE id = ?1 AND changes() > 0").bind(row.id, c.now),
    DB.prepare("UPDATE changes SET n = n + 1 WHERE what = 'reads' AND changes() > 0"),
    ...goStatements(c, row.id, go, to),
    ...askEnds(c, email, row.id),
  ]);
  const [{ results }, , , , , ...rest] = done.slice(move.statements.length);
  if (results.length === 0) K.fail(404, NO_ASK);
  await watchAnswer(c, row, results[0]);
  move.tell(done[0]);
  K.push(c, "change", row, { what: ["answer"] });
  toldGo(c, row, rest.slice(0, to ? 2 : 1).flatMap((r) => r.results));
  return K.json(200, { key: K.keyOf(row.kind, row.id), go, ...(to ? { with: to } : {}), note, ask: results[0].ask ?? "" });
}

export async function postHandling(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  if (body.state !== "working") K.fail(400, HANDLING_RULE);
  const row = await K.loadOwnItem(c, rawKey);
  await c.env.DB.batch([K.eventStatement(c, row.id, c.actor.email, "handling", { state: "working" }), touched(c, row)]);
  K.push(c, "change", row, { what: ["handling"] });
  return K.json(200, { key: K.keyOf(row.kind, row.id), state: "working" });
}

export const NEEDS_ROUTES = [
  ["GET", /^\/cards\/waiting$/, getWaiting],
  ["POST", /^\/cards\/([^/]+)\/dismiss$/, postDismiss],
  ["DELETE", /^\/cards\/([^/]+)\/dismiss$/, deleteDismiss],
  ["PUT", /^\/cards\/([^/]+)\/pin$/, putPin],
  ["DELETE", /^\/cards\/([^/]+)\/pin$/, deletePin],
  ["POST", /^\/cards\/([^/]+)\/ask$/, postAsk],
  ["POST", /^\/cards\/([^/]+)\/answer$/, postAnswer],
  ["POST", /^\/cards\/([^/]+)\/handling$/, postHandling],
];

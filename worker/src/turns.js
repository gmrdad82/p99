import { AGENTS, agentOf } from "./agents.js";
import { owns, reachesItem } from "./grants.js";
import { K, actorBinds, byOf, viaOf } from "./kit.js";
import { askEnds, askStatements } from "./needs-you.js";
import { watchAnswer, watchMine } from "./waiters.js";

export const MOST_TURNS = 8;
export const UNSEEN_MS = 30 * 60 * 1000;
export const OPEN_TURN = "t.state IN ('waiting', 'sent', 'taken')";
const SAME_QUESTION = 2;
const GIST_CHARS = 280;
const OPEN = "state IN ('waiting', 'sent', 'taken')";
const NAMES = [...new Set(AGENTS.flatMap((agent) => agent.words.map(([, name]) => name.toLowerCase())))];
const AGENT_ONLY = "only an agent settles a card with another agent; add --agent";
const ITSELF = "an agent doesn't settle a card with itself; leave the other agent out to work alone";
const CLOSED = "this card is closed; move it back to a lane first";
const SESSION_RULE = "session must be 8 to 64 letters, digits, dashes or underscores";
const COMMENT_RULE = "comment and revision must be whole numbers from 1";
const ANSWERS_RULE = "answers must be the comment the card's answer_to names, or 0 for the card itself";
const ASK_AGAIN = "read the card again";
const MOVED_ON = `that question isn't the open one any more: ${ASK_AGAIN}`;
const STOPPED = "the two agents don't agree on this card, so it waits for the person: nothing more goes to the other agent until they answer or comment";
const DECIDES = "this plan waits for the person, so a last note can't close it: p99 reader ask --done takes the question back once they have answered you";
const NO_MORE = `after ${MOST_TURNS} turns without the person not even a last note goes to the other agent, so nothing was said: bring it to the person with p99 reader ask`;
const NO_PLAN = "no plan waits for an agreement on this card";
const WAITS = "this plan waits for the person already: p99 reader ask --done takes the question back once they have answered you";
const ALONE = "you work on this card alone: bring your proposal to the person with p99 reader ask";
const NO_TURN = "no such turn";
const FILES_RULE = "files must list 1 to 30 files, each with its name, type, bytes and sha256";
const FILES_GONE = "a file of this comment isn't ready on this card any more, so nothing was said: send the comment again";
const CARD_MOVED = `the card moved on while the files were sent, so nothing was said: ${ASK_AGAIN}`;
const NOT_YOURS = "you didn't file this card, so nothing was said: only your own card goes straight to an agent";
const STRAIGHT = -1;
export const DONE_CHARS = 500;
const DONE_RULE = `done must say where the person allowed it and what, in 1 to ${DONE_CHARS} characters`;
const PLAN_MOVED = "what you read here changed meanwhile, so nothing was said: read the card again";

const mailOf = (c) => c.actor.email.toLowerCase();
const nameOf = (agent) => agentOf(agent).name;
const planOf = (t) => (t.comment_id > 0 ? t.comment_id : null);
const agentKey = (via) => agentOf(via).name.toLowerCase();

export function agentWord(raw) {
  const word = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  for (const agent of AGENTS) {
    const found = agent.words.find(([known]) => known === word);
    if (found) return found[1].toLowerCase();
  }
  return K.fail(400, `no agent is called ${K.clean(String(raw ?? "")).trim().slice(0, 40) || "that"}: name ${NAMES.slice(0, -1).join(", ")} or ${NAMES.at(-1)}`);
}

function actingAgent(c) {
  if (!c.actor.agent) K.fail(403, AGENT_ONLY);
  return agentKey(viaOf(c));
}

function sessionOf(raw, needed = false) {
  if ((raw === undefined || raw === null) && !needed) return null;
  if (typeof raw !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(raw)) K.fail(400, SESSION_RULE);
  return raw;
}

function whole(value) {
  if (!Number.isSafeInteger(value) || value < 1) K.fail(400, COMMENT_RULE);
  return value;
}

export function doneWords(raw) {
  const words = typeof raw === "string" ? K.clean(raw).replace(/\s+/g, " ").trim() : "";
  if (!K.isText(words, 1, DONE_CHARS)) K.fail(400, DONE_RULE);
  return words;
}

export function gist(text) {
  const line = String(text ?? "").replace(/\s+/g, " ").trim();
  const chars = [...line];
  return chars.length > GIST_CHARS ? `${chars.slice(0, GIST_CHARS - 1).join("")}…` : line;
}

export function questionsIn(text) {
  const plain = (part) => part.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const asked = (String(text ?? "").match(/[^.!?:;\n]+\?/g) ?? []).map(plain);
  return new Set([...asked, plain(String(text ?? ""))].filter(Boolean));
}

function cameBack(text, bodies) {
  const seen = bodies.map(questionsIn);
  return [...questionsIn(text)].some((question) => seen.filter((asked) => asked.has(question)).length >= SAME_QUESTION);
}

export function answerTo(row, comments, email) {
  const me = String(email).toLowerCase();
  const by = (raw) => String(raw ?? "").toLowerCase();
  const reporter = by(row.reporter_email);
  let pending = reporter && reporter !== me && !row.reporter_agent ? [{ id: null, email: reporter, at: row.created_at }] : [];
  const authors = new Map(comments.map((cm) => [cm.id, by(cm.author_email)]));
  for (const cm of comments) {
    if (cm.to_agent) continue;
    const author = by(cm.author_email);
    const parent = cm.parent_id ?? null;
    const asked = { id: cm.id, email: author, at: cm.created_at };
    if (author !== me) {
      if (parent !== null) pending = pending.filter((p) => p.id !== parent);
      if (!cm.author_agent) pending.push(asked);
      continue;
    }
    const others = pending.some((p) => p.email !== me);
    if (!cm.author_agent && !others) {
      pending = [asked];
      continue;
    }
    const whom = parent === null ? null : authors.get(parent);
    pending = whom && whom !== me ? pending.filter((p) => p.email !== whom || (p.id !== null && p.id > parent)) : [];
  }
  return pending.at(-1) ?? null;
}

export function answerOut(asked, authorOf) {
  return asked ? { comment: asked.id, author: authorOf(asked), at: asked.at } : null;
}

export function turnOut(t, email) {
  return {
    id: t.id,
    kind: t.kind,
    ...(t.comment_id === STRAIGHT ? { straight: true } : {}),
    comment: planOf(t),
    revision: t.revision || null,
    from: t.from_agent,
    to: t.to_agent,
    state: t.state,
    opened_at: t.opened_at,
    sent_at: t.sent_at,
    taken_at: t.taken_at,
    ended_at: t.ended_at,
    answered_by: t.answered_by,
    unseen_at: t.state === "waiting" || t.state === "sent" ? new Date(Date.parse(t.opened_at) + UNSEEN_MS).toISOString() : null,
    mine: t.email === String(email).toLowerCase(),
  };
}

export function footOut(t) {
  const { kind, from, to, state, unseen_at } = turnOut(t, t.email);
  return { kind, from, to, state, unseen_at };
}

export function talkOut(talk) {
  if (!talk) return null;
  return { state: shownState(talk), agent: talk.agent, other: talk.other, turns: talk.n, most: MOST_TURNS, comment: talk.comment_id, revision: talk.revision, at: talk.at, ...(isSettled(talk) ? { builders: [talk.agent, talk.other].filter(Boolean) } : {}) };
}

const shownState = (talk) => (talk.state === "closed" ? "ended" : talk.state);

export function asksAgent(t) {
  return t.kind !== "agreed" && t.kind !== "last" && !(t.kind === "no" && t.from_agent);
}

export function turnsStatement(c, itemId) {
  return c.env.DB.prepare("SELECT * FROM turns WHERE item_id = ?1 AND kind <> 'last' ORDER BY id").bind(itemId);
}

export function talkStatement(c, itemId) {
  return c.env.DB.prepare("SELECT * FROM talks WHERE item_id = ?1 AND email = ?2").bind(itemId, mailOf(c));
}

export function talkAskStatement(c, itemId) {
  return c.env.DB.prepare("SELECT t.*, (SELECT m.ask FROM mentions m WHERE m.email = t.email AND m.item_id = t.item_id AND m.reason = 'ask') AS ask FROM talks t WHERE t.item_id = ?1 AND t.email = ?2").bind(itemId, mailOf(c));
}

export function talkAskOut(talk) {
  return talk ? { ...talkOut(talk), ask: isSettled(talk) ? talk.ask ?? null : null } : null;
}

const isSettled = (talk) => talk.state === "agreed" || talk.state === "stopped";

export function settledStatement(c, ids) {
  return c.env.DB.prepare("SELECT * FROM talks WHERE email = ?1 AND state IN ('agreed', 'stopped') AND item_id IN (SELECT value FROM json_each(?2))").bind(mailOf(c), JSON.stringify(ids));
}

function told(c, row, turn, talk) {
  if (!c.env.HUB) return;
  c.pushes.push({
    type: "turn",
    key: K.keyOf(row.kind, row.id),
    title: row.title,
    by: byOf(c),
    at: c.now,
    projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id],
    turn: turn ? { id: turn.id, kind: turn.kind, comment: planOf(turn), revision: turn.revision || null, from: turn.from_agent, to: turn.to_agent, state: turn.state } : null,
    talk: talk ? shownState(talk) : null,
  });
}

function dropStatement(c, itemId, to = null, kept = "") {
  return c.env.DB.prepare(`UPDATE turns SET state = 'dropped', ended_at = ?3 WHERE item_id = ?1 AND email = ?2 AND (?4 IS NULL OR to_agent = ?4) AND ${OPEN} ${kept}`).bind(itemId, mailOf(c), c.now, to);
}

async function talkAt(c, itemId) {
  const [talk, open, said] = await c.env.DB.batch([
    talkStatement(c, itemId),
    c.env.DB.prepare(`SELECT * FROM turns WHERE item_id = ?1 AND email = ?2 AND ${OPEN}`).bind(itemId, mailOf(c)),
    c.env.DB.prepare("SELECT id, revision, body, author_via FROM comments WHERE item_id = ?1 AND to_agent IS NOT NULL AND lower(author_email) = ?2 ORDER BY id DESC LIMIT ?3").bind(itemId, mailOf(c), MOST_TURNS),
  ]);
  return { talk: talk.results[0] ?? null, open: open.results, said: said.results };
}

const agreedAsk = (talk, plan) => `${between(talk)} agreed, waits for your go (comment ${plan.id}).\n${gist(plan.body)}`;
const between = (talk) => (talk.other ? `${nameOf(talk.agent)} and ${nameOf(talk.other)}` : nameOf(talk.agent));
const isIn = (talk, agent) => talk.agent === agent || talk.other === agent;
const counterpart = (talk, agent) => (talk.agent === agent ? talk.other : talk.agent);
const isLive = (talk) => Boolean(talk) && talk.state !== "ended" && talk.state !== "closed";
const turnsUsed = (talk) => (talk && talk.state !== "ended" ? talk.n : 0);
const isAnswer = (t) => t.kind === "go" || t.kind === "no";

export function mayHold(c, row) {
  actingAgent(c);
  if (!row.open) K.fail(409, CLOSED);
}

const HELD = "stored_at IS NULL AND stored_token IS NOT NULL";
const NAMED = "client_uid IN (SELECT value FROM json_each(?1))";

function filesNamed(raw) {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw) || raw.length > K.maxFiles || !raw.every(K.isUid) || new Set(raw).size !== raw.length) K.fail(400, "files must list the uid of each file, once");
  return raw;
}

function filesAsked(raw) {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > K.maxFiles) K.fail(400, FILES_RULE);
  return raw.map((f) => {
    if (!K.isObject(f) || !K.isText(f.name, 1, 200) || f.name !== f.name.trim() || /[\u0000-\u001f\u007f/\\]/.test(f.name)) K.fail(400, "a file's name must be 1 to 200 characters, no slashes");
    if (!Number.isSafeInteger(f.bytes) || f.bytes < 0 || typeof f.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(f.sha256)) K.fail(400, FILES_RULE);
    if (f.bytes === 0) K.fail(400, `${f.name} is empty`);
    if (f.bytes > K.maxFileBytes) K.fail(413, `${f.name} is over 20 MB`);
    const type = K.fileKind(f.type);
    if (K.previews(type) && !K.looksLike(type, headOf(f.head))) K.fail(400, `${f.name} doesn't look like ${type}`);
    return { name: f.name, type, bytes: f.bytes, sha256: f.sha256 };
  });
}

function headOf(raw) {
  if (typeof raw !== "string" || raw.length > 2 * K.sniffBytes) K.fail(400, FILES_RULE);
  try {
    return Uint8Array.from(atob(raw), (ch) => ch.charCodeAt(0)).subarray(0, K.sniffBytes);
  } catch {
    return K.fail(400, FILES_RULE);
  }
}

function roomFor(row, count) {
  const left = Math.max(0, K.maxFiles - row.attachment_count);
  if (count > left) K.fail(409, `a card holds at most ${K.maxFiles} files and this one has room for ${left} more, not ${count}`);
}

const seenOf = (talk, mine) => [talk?.state ?? "", talk?.at ?? "", mine?.id ?? 0, mine?.revision ?? 0].join("|");

async function shown(c, row, uid, status, withFiles = false) {
  const { DB } = c.env;
  const [comment, turn, talk] = await K.firstRows(DB, [
    DB.prepare("SELECT * FROM comments WHERE client_uid = ?1").bind(uid),
    DB.prepare("SELECT * FROM turns WHERE item_id = ?1 AND comment_id = (SELECT id FROM comments WHERE client_uid = ?2) AND kind IN ('comment', 'last') ORDER BY id DESC LIMIT 1").bind(row.id, uid),
    talkStatement(c, row.id),
  ]);
  if (!comment || comment.author_email !== c.actor.email || comment.item_id !== row.id || !comment.to_agent) K.fail(409, "client_uid is already used");
  if (status === 201) told(c, row, turn, talk);
  const files = withFiles ? (await DB.prepare("SELECT * FROM attachments WHERE item_id = ?1 AND comment_id = ?2 AND stored_at IS NOT NULL ORDER BY id").bind(row.id, comment.id).all()).results : null;
  return K.json(status, {
    key: K.keyOf(row.kind, row.id),
    comment: { id: comment.id, revision: comment.revision, to: comment.to_agent, parent_id: comment.parent_id ?? null, body: comment.body, created_at: comment.created_at },
    turn: turn ? turnOut(turn, c.actor.email) : null,
    talk: talkOut(talk),
    ...(files ? { attachments: files.map(K.attachmentOf) } : {}),
  });
}

async function stop(c, row, { talk, said, me, to, text, again }) {
  const last = (agent) => gist(said.find((cm) => agentKey(cm.author_via) === agent)?.body ?? "") || "nothing yet";
  const why = again ? "the same question came back a third time" : `after ${talk.n} turns there is still no one plan`;
  const ask = [
    `${nameOf(me)} and ${nameOf(to)} don't agree: ${why}.`,
    `${nameOf(to)}: ${last(to)}`,
    `${nameOf(me)}: ${last(me)}`,
    `${nameOf(me)} recommends: ${gist(text)}`,
    `You decide: go with ${nameOf(me)}, go with ${nameOf(to)}, or say no and write what you want instead.`,
  ].join("\n");
  await watchMine(c, row);
  const move = await K.leaveNew(c, row);
  const [moved] = await c.env.DB.batch([
    ...move.statements,
    c.env.DB.prepare("UPDATE talks SET state = 'stopped', comment_id = NULL, revision = NULL, at = ?3 WHERE item_id = ?1 AND email = ?2").bind(row.id, mailOf(c), c.now),
    dropStatement(c, row.id),
    ...askStatements(c, row.id, ask),
  ]);
  move.tell(moved);
  K.push(c, "change", row, { what: ["ask"] });
  told(c, row, null, { state: "stopped" });
  const message = `${why}: this comment wasn't written. The card waits for the person with both positions and your recommendation; p99 reader ask puts better words there`;
  return K.json(409, { error: "stopped", message, said: message, ask });
}

async function asksTurn(c, rawKey, last) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await K.loadOwnItem(c, rawKey);
  K.requireUid(body.client_uid);
  const me = actingAgent(c);
  const to = agentWord(body.to);
  const session = sessionOf(body.session);
  if (to === me) K.fail(400, ITSELF);
  const { DB } = c.env;
  const [existing, used, bytes] = await K.firstRows(DB, [
    DB.prepare("SELECT id, item_id, author_email, to_agent FROM comments WHERE client_uid = ?1").bind(body.client_uid),
    K.usageQuery(c, "comments"),
    K.usageQuery(c, "bytes"),
  ]);
  const asked = { body, row, me, to, session, existing, used, bytes, last };
  if (existing) return asked;
  const text = K.clean(body.body);
  if (typeof text !== "string" || text.trim().length === 0 || !K.isChars(text, 0, K.MAX_BODY_CHARS)) K.fail(400, `body must be 1 to ${K.MAX_BODY_CHARS} characters`);
  if (!row.open) K.fail(409, CLOSED);
  const { talk, open, said } = await talkAt(c, row.id);
  const live = isLive(talk);
  if (live && talk.state === "stopped") K.fail(409, STOPPED);
  if (live && talk.other && !(isIn(talk, me) && isIn(talk, to))) K.fail(409, `${between(talk)} settle this card; p99 card settle --with ${to} changes who does`);
  const mine = open.find((t) => t.to_agent === me);
  if (mine && mine.state === "taken" && session && mine.session && mine.session !== session) K.fail(409, `another session of ${nameOf(me)} has this turn`);
  const n = turnsUsed(talk);
  if (last) {
    if (live && talk.state === "agreed") K.fail(409, DECIDES);
    if (open.some((t) => t.to_agent === to && isAnswer(t))) K.fail(409, `${nameOf(to)} hasn't read the person's answer yet, so nothing was said: write your note once it has`);
    if (n > MOST_TURNS || (n === MOST_TURNS && talk.state !== "talking")) K.fail(409, NO_MORE);
    return { ...asked, text, talk, said, live, mine: mine && !isAnswer(mine) ? mine : null, again: false, stops: false };
  }
  const again = n > 0 && cameBack(text, said.slice(0, n).map((cm) => cm.body));
  return { ...asked, text, talk, said, live, mine, again, stops: n >= MOST_TURNS || again };
}

export async function postTurnCheck(c, rawKey, last = false) {
  const asked = await asksTurn(c, rawKey, last);
  const { body, row } = asked;
  const files = filesAsked(body.files);
  if (asked.existing) {
    if (asked.existing.author_email !== c.actor.email || asked.existing.item_id !== row.id || !asked.existing.to_agent) K.fail(409, "client_uid is already used");
    return K.json(200, { said: true, stops: false, seen: null, files: files.map(() => null) });
  }
  const seen = seenOf(asked.talk, asked.mine);
  if (asked.stops) return K.json(200, { said: false, stops: true, seen, files: files.map(() => null) });
  roomFor(row, files.length);
  const { results } = await c.env.DB.prepare(`SELECT client_uid, name, type, bytes, sha256 FROM attachments WHERE item_id = ?1 AND actor_email = ?2 AND ${HELD} ORDER BY id`).bind(row.id, c.actor.email).all();
  const ready = files.map((f) => {
    const at = results.findIndex((r) => r.sha256 === f.sha256 && r.name === f.name && r.type === f.type && r.bytes === f.bytes);
    return at < 0 ? null : results.splice(at, 1)[0].client_uid;
  });
  K.checkUsage(c, "comments", 1, asked.used);
  const left = files.reduce((sum, f, at) => sum + (ready[at] ? 0 : f.bytes), 0);
  if (left > 0) K.checkUsage(c, "bytes", left, asked.bytes);
  return K.json(200, { said: false, stops: false, seen, files: ready });
}

function talkStatementOf(c, itemId, { me, to, last, talk }) {
  const { DB } = c.env;
  if (last && talk?.state === "alone") return DB.prepare("UPDATE talks SET n = n + 1 WHERE item_id = ?1 AND email = ?2").bind(itemId, mailOf(c));
  return DB.prepare(
    `INSERT INTO talks (item_id, email, agent, other, state, n, at) VALUES (?1, ?2, ?3, ?4, ?6, 1, ?5)
     ON CONFLICT (item_id, email) DO UPDATE SET
       n = CASE WHEN state = 'ended' THEN 1 ELSE n + 1 END,
       agent = CASE WHEN state = 'ended' OR agent NOT IN (excluded.agent, excluded.other) THEN excluded.agent ELSE agent END,
       other = CASE WHEN state <> 'ended' AND agent = excluded.other THEN excluded.agent ELSE excluded.other END,
       state = excluded.state, comment_id = NULL, revision = NULL, at = excluded.at`,
  ).bind(itemId, mailOf(c), me, to, c.now, last ? "closed" : "talking");
}

const UNDECIDED = "CASE WHEN EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND email = lower(?3) AND state IN ('agreed', 'stopped')) THEN NULL ELSE ?1 END";

export async function postTurn(c, rawKey, last = false) {
  const asked = await asksTurn(c, rawKey, last);
  const { body, row, me, to, session, used, text, talk, said, live, mine } = asked;
  const files = filesNamed(body.files);
  const withFiles = Array.isArray(body.files);
  const { DB } = c.env;
  if (asked.existing) return shown(c, row, body.client_uid, 200, withFiles);
  if (asked.stops) return stop(c, row, { talk, said, me, to, text, again: asked.again });
  if (body.seen !== undefined && body.seen !== null && body.seen !== seenOf(talk, mine)) K.fail(409, CARD_MOVED);
  if (files.length > 0) {
    roomFor(row, files.length);
    const { n } = await DB.prepare(`SELECT count(*) AS n FROM attachments WHERE ${NAMED} AND item_id = ?2 AND actor_email = ?3 AND ${HELD}`).bind(JSON.stringify(files), row.id, c.actor.email).first();
    if (n !== files.length) K.fail(409, FILES_GONE);
  }
  K.checkUsage(c, "comments", 1, used);
  if (live && talk.state === "agreed") await watchMine(c, row);
  const uid = body.client_uid;
  const fresh = "(SELECT id FROM comments WHERE client_uid = ?1)";
  const move = last ? { statements: [], tell: () => {} } : await K.leaveNew(c, row);
  const kept = last ? "AND kind NOT IN ('go', 'no')" : "";
  try {
    const [moved] = await DB.batch([
      ...move.statements,
      DB.prepare(
        `INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at, author_agent, author_via, parent_id, to_agent)
         VALUES (${last ? UNDECIDED : "?1"}, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?9, ?10, ?11)`,
      ).bind(row.id, uid, c.actor.email, c.actor.name, owns(c, row) ? 1 : 0, text, c.now, ...actorBinds(c), mine ? planOf(mine) : null, to),
      DB.prepare("UPDATE items SET comment_count = comment_count + 1, public_comment_count = public_comment_count + 1, updated_at = max(updated_at, ?2) WHERE id = ?1").bind(row.id, c.now),
      DB.prepare(`UPDATE turns SET state = 'answered', ended_at = ?3, taken_at = COALESCE(taken_at, ?3), session = COALESCE(session, ?4), answered_by = ${fresh} WHERE item_id = ?2 AND email = ?5 AND to_agent = ?6 AND ${OPEN} ${kept}`).bind(uid, row.id, c.now, session, mailOf(c), me),
      dropStatement(c, row.id, to, kept),
      DB.prepare(`INSERT INTO turns (item_id, comment_id, revision, email, kind, from_agent, to_agent, state, opened_at) SELECT item_id, id, revision, ?2, ?6, ?3, ?4, 'waiting', ?5 FROM comments WHERE client_uid = ?1`).bind(uid, mailOf(c), me, to, c.now, last ? "last" : "comment"),
      ...(live && talk.state === "agreed" ? askEnds(c, mailOf(c), row.id, talk.at) : []),
      talkStatementOf(c, row.id, asked),
      K.usageStatement(c, "comments", 1),
      ...(files.length > 0
        ? [
            DB.prepare(`UPDATE attachments SET comment_id = (SELECT id FROM comments WHERE client_uid = ?2), name = CASE WHEN ${HELD} THEN name END, stored_at = ?3 WHERE ${NAMED}`).bind(JSON.stringify(files), uid, c.now),
            DB.prepare("UPDATE items SET attachment_count = attachment_count + ?2, public_attachment_count = public_attachment_count + ?2 WHERE id = ?1").bind(row.id, files.length),
          ]
        : []),
    ]);
    move.tell(moved);
  } catch (error) {
    if (/NOT NULL constraint failed: attachments\.name/.test(String(error?.message))) K.fail(409, FILES_GONE);
    if (last && /NOT NULL constraint failed: comments\.item_id/.test(String(error?.message))) K.fail(409, DECIDES);
    if (!K.isUniqueViolation(error)) throw error;
    return shown(c, row, uid, 200, withFiles);
  }
  return shown(c, row, uid, 201, withFiles);
}

export async function postSettle(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await K.loadOwnItem(c, rawKey);
  const me = actingAgent(c);
  const asked = body.with === undefined || body.with === null ? null : agentWord(body.with);
  if (asked === me) K.fail(400, ITSELF);
  if (!row.open) K.fail(409, CLOSED);
  const { talk } = await talkAt(c, row.id);
  const other = asked ?? (talk && talk.state === "alone" && talk.agent !== me ? talk.agent : null);
  const live = isLive(talk);
  if (live && talk.state === "stopped") K.fail(409, STOPPED);
  const same = live && isIn(talk, me) && (other === null || counterpart(talk, me) === other);
  if (live && !same && other === null) K.fail(409, `${between(talk)} settle this card; ask the person which agent you settle it with`);
  if (!same) {
    if (live && talk.state === "agreed") await watchMine(c, row);
    const move = await K.leaveNew(c, row);
    const [moved] = await c.env.DB.batch([
      ...move.statements,
      ...(live ? [dropStatement(c, row.id)] : []),
      ...(live && talk.state === "agreed" ? askEnds(c, mailOf(c), row.id, talk.at) : []),
      c.env.DB.prepare(
        `INSERT INTO talks (item_id, email, agent, other, state, n, at) VALUES (?1, ?2, ?3, ?4, ?5, 0, ?6)
         ON CONFLICT (item_id, email) DO UPDATE SET n = CASE WHEN state = 'ended' THEN 0 ELSE n END, agent = excluded.agent, other = excluded.other, state = excluded.state,
           comment_id = NULL, revision = NULL, at = excluded.at`,
      ).bind(row.id, mailOf(c), me, other, other ? "talking" : "alone", c.now),
    ]);
    move.tell(moved);
  }
  const now = await talkStatement(c, row.id).first();
  if (!same) told(c, row, null, now);
  return K.json(same ? 200 : 201, { key: K.keyOf(row.kind, row.id), talk: talkOut(now) });
}

async function allowedBefore(c, itemId, comment, revision) {
  const last = await c.env.DB.prepare("SELECT detail_json, actor_via FROM events WHERE item_id = ?1 AND kind = 'already_allowed' AND actor_email = ?2 ORDER BY id DESC LIMIT 1").bind(itemId, c.actor.email).first();
  const said = last ? JSON.parse(last.detail_json) : null;
  return said && said.comment === comment && said.revision === revision && agentKey(last.actor_via) === actingAgent(c) ? said : null;
}

async function closeAgreed(c, row, plan, me, author, done) {
  const { DB } = c.env;
  const won = "EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND email = ?2 AND state = 'closed' AND comment_id = ?3 AND at = ?4)";
  const binds = [row.id, mailOf(c), plan.id, c.now];
  const [accepted, , , dropped] = await DB.batch([
    acceptStatement(c, row.id, plan, "closed"),
    DB.prepare(`${K.EVENT_INSERT} SELECT ?1, ?5, 'already_allowed', ?6, 0, ?4, ?7, ?8 WHERE ${won}`).bind(...binds, c.actor.email, JSON.stringify({ comment: plan.id, revision: plan.revision, done }), ...actorBinds(c)),
    DB.prepare(`UPDATE turns SET state = 'answered', ended_at = ?4, taken_at = COALESCE(taken_at, ?4) WHERE item_id = ?1 AND email = ?2 AND to_agent = ?5 AND ${OPEN} AND ${won}`).bind(...binds, me),
    DB.prepare(`UPDATE turns SET state = 'dropped', ended_at = ?4 WHERE item_id = ?1 AND email = ?2 AND to_agent = ?5 AND ${OPEN} AND ${won} RETURNING *`).bind(...binds, author),
    DB.prepare("UPDATE items SET updated_at = max(updated_at, ?2) WHERE id = ?1").bind(row.id, c.now),
  ]);
  if (accepted.results.length === 0) K.fail(409, `the card changed meanwhile: ${ASK_AGAIN}`);
  K.push(c, "change", row, { what: ["agreed"] });
  for (const turn of dropped.results) told(c, row, turn, { state: "ended" });
  told(c, row, null, { state: "ended" });
}

function acceptStatement(c, itemId, plan, state) {
  return c.env.DB.prepare(
    `UPDATE talks SET state = ?6, comment_id = ?3, revision = ?5, at = ?4 WHERE item_id = ?1 AND email = ?2 AND state = 'talking'
       AND (SELECT revision FROM comments WHERE id = ?3) = ?5
       AND ?3 = (SELECT max(id) FROM comments WHERE item_id = ?1 AND to_agent IS NOT NULL AND lower(author_email) = ?2)
     RETURNING state`,
  ).bind(itemId, mailOf(c), plan.id, c.now, plan.revision, state);
}

export async function postAgree(c, rawKey, allowed = false) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await K.loadOwnItem(c, rawKey);
  const me = actingAgent(c);
  const [comment, revision] = [whole(body.comment), whole(body.revision)];
  const done = allowed ? doneWords(body.done) : null;
  const { DB } = c.env;
  const { talk, said } = await talkAt(c, row.id);
  const key = K.keyOf(row.kind, row.id);
  if (allowed && talk?.state === "closed" && talk.comment_id === comment && talk.revision === revision) {
    const before = await allowedBefore(c, row.id, comment, revision);
    if (before) return K.json(200, { key, agreed: true, waits_for: null, done: before.done, already: true, talk: talkOut(talk) });
  }
  if (!isLive(talk) || said.length === 0) K.fail(409, talk && talk.state === "alone" ? ALONE : NO_PLAN);
  if (!talk.other) K.fail(409, ALONE);
  if (!isIn(talk, me)) K.fail(409, `${between(talk)} settle this card`);
  if (talk.state === "stopped") K.fail(409, STOPPED);
  const plan = said[0];
  if (plan.id !== comment) K.fail(409, `comment ${plan.id} is the newest between ${between(talk)}, not ${comment}: ${ASK_AGAIN}`);
  if (plan.revision !== revision) K.fail(409, `comment ${plan.id} is at revision ${plan.revision}, not ${revision}: ${ASK_AGAIN}`);
  if (await DB.prepare("SELECT 1 FROM turns WHERE item_id = ?1 AND comment_id = ?2 AND kind = 'last'").bind(row.id, plan.id).first()) K.fail(409, `comment ${plan.id} is a last note, not a plan: ${NO_PLAN}`);
  const author = agentKey(plan.author_via);
  const answer = async (agreed) => K.json(200, { key, agreed, waits_for: agreed ? null : counterpart(talk, me), ...(agreed && allowed ? { done, already: false } : {}), talk: talkOut(await talkStatement(c, row.id).first()) });
  if (talk.state === "agreed" && allowed) K.fail(409, WAITS);
  if (talk.state === "agreed") return answer(true);
  if (author === me) return answer(false);
  if (allowed) {
    await closeAgreed(c, row, plan, me, author, done);
    return answer(true);
  }
  await watchMine(c, row);
  const won = "EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND email = ?2 AND state = 'agreed' AND comment_id = ?3 AND at = ?4)";
  const ask = agreedAsk(talk, plan);
  const binds = [row.id, mailOf(c), plan.id, c.now];
  const move = await K.leaveNew(c, row, {
    sql: "EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND email = ?15 AND state = 'agreed' AND comment_id = ?16 AND at = ?6)",
    binds: [mailOf(c), plan.id],
  });
  const [accepted, , , , moved] = await DB.batch([
    acceptStatement(c, row.id, plan, "agreed"),
    DB.prepare(`UPDATE turns SET state = 'answered', ended_at = ?4, taken_at = COALESCE(taken_at, ?4) WHERE item_id = ?1 AND email = ?2 AND to_agent = ?5 AND ${OPEN} AND ${won}`).bind(...binds, me),
    DB.prepare(`UPDATE turns SET state = 'dropped', ended_at = ?4 WHERE item_id = ?1 AND email = ?2 AND to_agent = ?5 AND ${OPEN} AND ${won}`).bind(...binds, author),
    DB.prepare(`INSERT INTO turns (item_id, comment_id, revision, email, kind, from_agent, to_agent, state, opened_at) SELECT ?1, ?3, ?5, ?2, 'agreed', ?6, ?7, 'waiting', ?4 WHERE ${won}`).bind(...binds, revision, me, author),
    ...move.statements,
    ...askStatements(c, row.id, ask, plan.id),
  ]);
  if (accepted.results.length === 0) K.fail(409, `the card changed meanwhile: ${ASK_AGAIN}`);
  move.tell(moved);
  K.push(c, "change", row, { what: ["ask"] });
  const open = await DB.prepare(`SELECT * FROM turns WHERE item_id = ?1 AND email = ?2 AND to_agent = ?3 AND ${OPEN}`).bind(row.id, mailOf(c), author).first();
  told(c, row, open, { state: "agreed" });
  return answer(true);
}

export async function goTo(c, itemId, raw) {
  const to = agentWord(raw);
  const talk = await talkStatement(c, itemId).first();
  if (!isLive(talk) || !isIn(talk, to)) K.fail(409, `${nameOf(to)} doesn't settle this card, so nothing was said: ${ASK_AGAIN}`);
  return to;
}

export async function goStraight(c, row, to, note) {
  const { DB } = c.env;
  const email = mailOf(c);
  const free = `NOT EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND (email = ?2 OR state NOT IN ('ended', 'closed')))
    AND NOT EXISTS (SELECT 1 FROM mentions WHERE email = ?2 AND item_id = ?1 AND reason = 'ask')`;
  if (!(await DB.prepare(`SELECT 1 AS free WHERE ${free}`).bind(row.id, email).first())) return null;
  if (String(row.reporter_email ?? "").toLowerCase() !== email) K.fail(403, NOT_YOURS);
  if (!row.open) K.fail(409, CLOSED);
  const move = await K.leaveNew(c, row, { sql: "EXISTS (SELECT 1 FROM turns WHERE item_id = ?1 AND email = ?15 AND to_agent = ?16 AND opened_at = ?6)", binds: [email, to] });
  const [made, , , open, moved] = await DB.batch([
    DB.prepare(
      `INSERT OR IGNORE INTO turns (item_id, comment_id, revision, email, kind, from_agent, to_agent, state, opened_at)
       SELECT id, ${STRAIGHT}, 0, ?2, 'go', NULL, ?3, 'waiting', ?4 FROM items WHERE id = ?1 AND open = 1 AND ${free}
       RETURNING id`,
    ).bind(row.id, email, to, c.now),
    DB.prepare(`${K.EVENT_INSERT} SELECT ?1, ?2, 'answer', ?3, 0, ?4, ?5, ?6 WHERE changes() > 0`).bind(row.id, c.actor.email, JSON.stringify({ go: true, with: to, ...(note ? { note } : {}) }), c.now, ...K.actorBinds(c)),
    DB.prepare("UPDATE items SET updated_at = ?2, activity_at = ?2 WHERE id = ?1 AND changes() > 0").bind(row.id, c.now),
    DB.prepare(`SELECT * FROM turns WHERE item_id = ?1 AND email = ?2 AND to_agent = ?3 AND ${OPEN}`).bind(row.id, email, to),
    ...move.statements,
  ]);
  const turn = open.results[0];
  if (!turn) K.fail(409, `the card changed meanwhile: ${ASK_AGAIN}`);
  const already = made.results.length === 0;
  if (!already) {
    if (moved) move.tell(moved);
    K.push(c, "change", row, { what: ["answer"] });
    told(c, row, turn, null);
  }
  return K.json(200, { key: K.keyOf(row.kind, row.id), go: true, with: to, note: already ? null : note, already, turn: turnOut(turn, c.actor.email) });
}

export function goStatements(c, itemId, go, to = null) {
  const { DB } = c.env;
  const asked = "EXISTS (SELECT 1 FROM mentions WHERE email = ?2 AND item_id = ?1 AND reason = 'ask')";
  return [
    DB.prepare(`UPDATE turns SET state = 'dropped', ended_at = ?3 WHERE item_id = ?1 AND email = ?2 AND ${OPEN} AND ${asked}`).bind(itemId, mailOf(c), c.now),
    ...(to
      ? [
        DB.prepare(
          `INSERT INTO turns (item_id, comment_id, revision, email, kind, from_agent, to_agent, state, opened_at)
           SELECT item_id, COALESCE(comment_id, 0), COALESCE(revision, 0), email, 'no', ?4, CASE agent WHEN ?4 THEN other ELSE agent END, 'waiting', ?3 FROM talks
           WHERE item_id = ?1 AND email = ?2 AND state NOT IN ('ended', 'closed') AND other IS NOT NULL AND ?4 IN (agent, other) AND ${asked}
           RETURNING *`,
        ).bind(itemId, mailOf(c), c.now, to),
        ]
      : []),
    DB.prepare(
      `INSERT INTO turns (item_id, comment_id, revision, email, kind, from_agent, to_agent, state, opened_at)
       SELECT item_id, COALESCE(comment_id, 0), COALESCE(revision, 0), email, ?4, NULL, COALESCE(?5, agent), 'waiting', ?3 FROM talks
       WHERE item_id = ?1 AND email = ?2 AND state NOT IN ('ended', 'closed') AND (?5 IS NULL OR ?5 IN (agent, other)) AND ${asked}
       RETURNING *`,
    ).bind(itemId, mailOf(c), c.now, go ? "go" : "no", to),
    DB.prepare(`UPDATE talks SET state = 'ended', at = ?3 WHERE item_id = ?1 AND email = ?2 AND state <> 'ended' AND ${asked}`).bind(itemId, mailOf(c), c.now),
  ];
}

export async function samePlan(c, itemId, at, go, to) {
  if (at === undefined || at === null) return null;
  const talk = await talkStatement(c, itemId).first();
  if (talk && isSettled(talk) && talk.at === at) return null;
  const given = talk && talk.state === "ended" ? await givenStatement(c, itemId, talk.at).first() : null;
  const said = given ? JSON.parse(given.detail_json) : null;
  if (!said || said.talk_at !== at || said.go !== go || (to && said.with !== to)) K.fail(409, PLAN_MOVED);
  return said;
}

function givenStatement(c, itemId, at) {
  return c.env.DB.prepare("SELECT detail_json FROM events WHERE item_id = ?1 AND kind = 'answer' AND at = ?2 AND actor_email = ?3 ORDER BY id DESC LIMIT 1").bind(itemId, at, c.actor.email);
}

export function toldGo(c, row, turns) {
  for (const turn of turns) told(c, row, turn, { state: "ended" });
}

export async function getTurns(c) {
  K.requireEmptyBody(c);
  const { results } = await c.env.DB.prepare(
    `SELECT t.*, i.kind AS item_kind, i.title, i.project_id FROM turns t CROSS JOIN items i ON i.id = t.item_id WHERE t.email = ?1 AND t.${OPEN} ORDER BY t.id`,
  ).bind(mailOf(c)).all();
  return K.json(200, {
    turns: results
      .filter((t) => reachesItem(c.reach, t))
      .map((t) => ({ ...turnOut(t, c.actor.email), session: t.session, key: K.keyOf(t.item_kind, t.item_id), title: t.title, project: c.dir.projects.get(t.project_id)?.name ?? null })),
  });
}

async function turnAt(c, rawId) {
  const turn = await c.env.DB.prepare("SELECT * FROM turns WHERE id = ?1 AND email = ?2").bind(Number(rawId), mailOf(c)).first();
  if (!turn) K.fail(404, NO_TURN);
  return { turn, row: await K.loadOwnItem(c, String(turn.item_id)) };
}

async function change(c, row, id, sql, binds) {
  const turn = (await c.env.DB.prepare(`${sql} RETURNING *`).bind(id, ...binds).all()).results[0] ?? null;
  if (turn) told(c, row, turn, null);
  return turn;
}

function stale(turn, revision) {
  if ((turn.revision || 0) !== revision) K.fail(409, `this turn is at revision ${turn.revision}, not ${revision}: ${ASK_AGAIN}`);
}

function revisionOf(raw) {
  if (raw === null) return 0;
  if (!Number.isSafeInteger(raw) || raw < 0) K.fail(400, COMMENT_RULE);
  return raw;
}

export async function postSent(c, rawId) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const [revision, session] = [revisionOf(body.revision), sessionOf(body.session, true)];
  const { turn, row } = await turnAt(c, rawId);
  stale(turn, revision);
  const moved = await change(c, row, turn.id, "UPDATE turns SET state = CASE WHEN kind IN ('agreed', 'last') THEN 'answered' ELSE 'sent' END, sent_at = ?2, session = ?3, taken_at = CASE WHEN kind IN ('agreed', 'last') THEN ?2 ELSE taken_at END, ended_at = CASE WHEN kind IN ('agreed', 'last') THEN ?2 ELSE ended_at END WHERE id = ?1 AND revision = ?4 AND (state = 'waiting' OR (state = 'sent' AND (session = ?3 OR sent_at < ?5)))", [c.now, session, revision, new Date(Date.parse(c.now) - UNSEEN_MS).toISOString()]);
  return K.json(200, { turn: turnOut(moved ?? turn, c.actor.email), sent: Boolean(moved) });
}

export async function postTake(c, rawId) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const [revision, session, agent] = [revisionOf(body.revision), sessionOf(body.session, true), agentWord(body.agent)];
  const { turn, row } = await turnAt(c, rawId);
  if (turn.to_agent !== agent) K.fail(409, `this turn is for ${nameOf(turn.to_agent)}`);
  stale(turn, revision);
  const done = turn.kind === "comment" ? "taken" : "answered";
  const moved = await change(
    c,
    row,
    turn.id,
    `UPDATE turns SET state = ?2, taken_at = ?3, session = ?4, ended_at = CASE WHEN kind = 'comment' THEN NULL ELSE ?3 END WHERE id = ?1 AND revision = ?5 AND state IN ('waiting', 'sent')`,
    [done, c.now, session, revision],
  );
  if (moved) return K.json(200, { turn: turnOut(moved, c.actor.email), taken: true });
  const now = await c.env.DB.prepare("SELECT * FROM turns WHERE id = ?1").bind(turn.id).first();
  if (now.session === session && (now.state === "taken" || now.state === "answered")) return K.json(200, { turn: turnOut(now, c.actor.email), taken: true });
  if (now.state === "taken") K.fail(409, `another session of ${nameOf(turn.to_agent)} has this turn`);
  return K.fail(409, "this turn is over");
}

export async function postBack(c, rawId) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const session = sessionOf(body.session, true);
  const { turn, row } = await turnAt(c, rawId);
  const moved = await change(c, row, turn.id, "UPDATE turns SET state = 'waiting', opened_at = CASE WHEN state = 'taken' THEN ?2 ELSE opened_at END, sent_at = NULL, taken_at = NULL, session = NULL WHERE id = ?1 AND state IN ('sent', 'taken') AND session = ?3", [c.now, session]);
  return K.json(200, { turn: turnOut(moved ?? turn, c.actor.email), back: Boolean(moved) });
}

const ASKER_ONLY = "only an agent takes its own question back; the person answers it with p99 reader go or no, or takes it off their list with p99 dismiss";
const AT_RULE = "asked must be the time of the question you read: asked.at in p99 show --json";
const NOTHING_ASKED = `no question waits for the person on this card any more, so nothing was changed: ${ASK_AGAIN}`;
const NEWER_ASK = `a newer question waits for the person on this card now, so nothing was changed: ${ASK_AGAIN}`;

export function askedStatement(c, itemId) {
  return c.env.DB.prepare("SELECT at, ask, comment_id FROM mentions WHERE email = ?1 AND item_id = ?2 AND reason = 'ask'").bind(mailOf(c), itemId);
}

export function askedOut(row) {
  return row ? { at: row.at, text: row.ask ?? "" } : null;
}

export async function postAskDone(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await K.loadOwnItem(c, rawKey);
  if (!c.actor.agent) K.fail(403, ASKER_ONLY);
  const me = actingAgent(c);
  const done = doneWords(body.done);
  const at = body.asked;
  if (typeof at !== "string" || !Number.isFinite(Date.parse(at))) K.fail(400, AT_RULE);
  const { DB } = c.env;
  const email = mailOf(c);
  const key = K.keyOf(row.kind, row.id);
  const [asked, wrote, over, talk] = await K.firstRows(DB, [
    askedStatement(c, row.id),
    DB.prepare("SELECT actor_via FROM events WHERE item_id = ?1 AND kind = 'ask' AND at = ?2 AND lower(actor_email) = ?3 ORDER BY id DESC LIMIT 1").bind(row.id, at, email),
    DB.prepare("SELECT detail_json FROM events WHERE item_id = ?1 AND kind = 'already_answered' AND actor_email = ?2 AND COALESCE(actor_via, '') = ?3 AND json_extract(detail_json, '$.asked') = ?4 LIMIT 1").bind(row.id, c.actor.email, viaOf(c) ?? "", at),
    talkStatement(c, row.id),
  ]);
  const answer = async (words, already) => K.json(200, { key, withdrawn: true, already, done: words, talk: talkOut(await talkStatement(c, row.id).first()) });
  if (over) return answer(JSON.parse(over.detail_json).done, true);
  if (!asked) K.fail(409, NOTHING_ASKED);
  if (asked.at !== at) K.fail(409, NEWER_ASK);
  const author = wrote ? agentKey(wrote.actor_via) : null;
  const settled = talk && isSettled(talk) ? talk : null;
  const shared = Boolean(settled) && settled.state === "agreed" && settled.at === at;
  if (author !== me && !(shared && isIn(settled, me))) {
    K.fail(403, shared ? `${between(settled)} agreed on this plan, so only one of them takes the question back` : `${author ? nameOf(author) : "another agent"} asked this question, so only ${author ? nameOf(author) : "that agent"} takes it back`);
  }
  if (settled?.state === "stopped" && !isIn(settled, me)) K.fail(409, `the person also has to decide between ${between(settled)} here, so nothing was changed`);
  const keeps = settled?.state === "agreed" && !shared;
  const plan = keeps ? await DB.prepare("SELECT id, body FROM comments WHERE id = ?1").bind(settled.comment_id).first() : null;
  await watchAnswer(c, row, asked);
  const still = "EXISTS (SELECT 1 FROM mentions WHERE item_id = ?1 AND email = ?2 AND reason = 'ask' AND at = ?3)";
  const [written, , , dropped] = await DB.batch([
    DB.prepare(`${K.EVENT_INSERT} SELECT ?1, ?4, 'already_answered', ?5, 0, ?6, ?7, ?8 WHERE ${still} RETURNING id`).bind(row.id, email, at, c.actor.email, JSON.stringify({ asked: at, done }), c.now, ...actorBinds(c)),
    DB.prepare("UPDATE items SET updated_at = max(updated_at, ?2) WHERE id = ?1 AND changes() > 0").bind(row.id, c.now),
    DB.prepare("UPDATE changes SET n = n + 1 WHERE what = 'reads'"),
    DB.prepare(`UPDATE turns SET state = 'dropped', ended_at = ?4 WHERE item_id = ?1 AND email = ?2 AND kind = 'agreed' AND ${OPEN} AND ?5 = 0 AND ${still} RETURNING *`).bind(row.id, email, at, c.now, keeps ? 1 : 0),
    DB.prepare(`UPDATE talks SET state = 'ended', at = ?4 WHERE item_id = ?1 AND email = ?2 AND state IN ('agreed', 'stopped') AND ?5 = 0 AND ${still}`).bind(row.id, email, at, c.now, keeps ? 1 : 0),
    DB.prepare(
      `UPDATE mentions SET ask = ?4, at = ?5 WHERE item_id = ?1 AND email = ?2 AND reason = 'ask' AND at = ?3
         AND EXISTS (SELECT 1 FROM talks WHERE item_id = ?1 AND email = ?2 AND state = 'agreed' AND at = ?5)`,
    ).bind(row.id, email, at, plan ? agreedAsk(settled, plan) : null, keeps ? settled.at : ""),
    ...askEnds(c, email, row.id, at),
  ]);
  if (written.results.length === 0) K.fail(409, NOTHING_ASKED);
  for (const turn of dropped.results) told(c, row, turn, { state: "ended" });
  K.push(c, "change", row, { what: ["ask"] });
  const now = await answer(done, false);
  if (settled && !keeps) told(c, row, null, { state: "ended" });
  return now;
}

export async function mayComment(c, row, { answers = null }) {
  if (answers !== null && (!Number.isSafeInteger(answers) || answers < 0)) K.fail(400, ANSWERS_RULE);
  if (answers === null && !c.actor.agent) return;
  if (answers === null && !isLive(await talkStatement(c, row.id).first())) return;
  const { results } = await c.env.DB.prepare("SELECT id, parent_id, author_email, author_agent, to_agent, created_at FROM comments WHERE item_id = ?1 ORDER BY id").bind(row.id).all();
  const asked = answerTo(row, results, c.actor.email);
  if (answers !== null) {
    if (!asked || (asked.id ?? 0) !== answers) K.fail(409, MOVED_ON);
    return;
  }
  if (asked) K.fail(409, "this card is being settled and a person's question on it is still open: p99 card answer answers the person, on your person's word; p99 card comment --to writes to the other agent");
}

export const TURN_ROUTES = [
  ["GET", /^\/turns$/, getTurns],
  ["POST", /^\/turns\/(\d{1,15})\/sent$/, postSent],
  ["POST", /^\/turns\/(\d{1,15})\/take$/, postTake],
  ["POST", /^\/turns\/(\d{1,15})\/back$/, postBack],
  ["POST", /^\/cards\/([^/]+)\/turns$/, (c, key) => postTurn(c, key)],
  ["POST", /^\/cards\/([^/]+)\/turns\/check$/, (c, key) => postTurnCheck(c, key)],
  ["POST", /^\/cards\/([^/]+)\/settle$/, postSettle],
  ["POST", /^\/cards\/([^/]+)\/turns\/last$/, (c, key) => postTurn(c, key, true)],
  ["POST", /^\/cards\/([^/]+)\/turns\/last\/check$/, (c, key) => postTurnCheck(c, key, true)],
  ["POST", /^\/cards\/([^/]+)\/agree$/, (c, key) => postAgree(c, key)],
  ["POST", /^\/cards\/([^/]+)\/agree\/done$/, (c, key) => postAgree(c, key, true)],
  ["POST", /^\/cards\/([^/]+)\/ask\/done$/, postAskDone],
];

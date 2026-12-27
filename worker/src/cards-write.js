import { EVENT_INSERT, K, actorBinds, eventStatement, viaOf } from "./kit.js";
import { mentionPeople, mentionsIn, noteHeldBack, noteStatements } from "./tallies.js";
import { LANES, LANE_NAMES, MARKS, MARK_NEEDS_NOTE, MAX_NOTE_CHARS, MAX_REF_CHARS, PAGE_NEEDS_URL, laneIndex, newProjectName, personOf, projectName } from "./cards.js";
import { loadCard } from "./cards-read.js";
import { MOVED, labelChangeStatements, placeTop } from "./boards.js";
import { lookalike, ownReach, projectNamed, reachesProject, requireEditorOf } from "./grants.js";
import { shownNameSql } from "./people.js";
import { usernameSql } from "./usernames.js";
import { BOARD_LANES_SQL } from "./lanes.js";
import { watch, watchByHand } from "./waiters.js";

export const CARDS_BOARD = "Cards";
const LANE_COLORS = ["#539bf5", "#986ee2", "#c69026", "#e0823d", "#e5534b", "#39a5a0"];
const STATUS_RULE = `status must be ${LANES.slice(0, -1).join(", ")} or ${LANES.at(-1)}`;
const REF_RULE = `a link has 1 to ${MAX_REF_CHARS} characters`;
const NOTE_RULE = `a note has at most ${MAX_NOTE_CHARS} characters`;
export const PROJECT_MOVE = "project must name a project: a card moves to another project, never out of one";
const AUTHOR = `${usernameSql("cm.author_email")} AS author_username`;

export function lanesStatement(c) {
  return c.env.DB.prepare(BOARD_LANES_SQL);
}

export function lanesOf(results) {
  if (results.length === 0) return null;
  return { board: results[0].board, lanes: results.map((r) => ({ id: r.id, name: r.name, role: r.role ?? null, closes: r.closes })) };
}

export async function cardsBoard(c) {
  const { DB } = c.env;
  const found = lanesOf((await DB.prepare(BOARD_LANES_SQL).all()).results);
  if (found) return found;
  const fresh = JSON.stringify(LANE_NAMES.slice(0, -1).map((name, i) => ({ name, color: LANE_COLORS[i] })));
  const results = await DB.batch([
    DB.prepare(
      `INSERT INTO labels (name, color, created_at)
       SELECT json_extract(value, '$.name'), json_extract(value, '$.color'), ?2 FROM json_each(?1) WHERE true
       ON CONFLICT (name) DO NOTHING`,
    ).bind(fresh, c.now),
    DB.prepare(
      `INSERT OR IGNORE INTO boards (name, owner, created_at, updated_at, cards)
       SELECT ?1, ?2, ?3, ?3, 1 WHERE NOT EXISTS (SELECT 1 FROM boards WHERE cards = 1)`,
    ).bind(CARDS_BOARD, c.actor.email, c.now),
    DB.prepare(
      `INSERT OR IGNORE INTO board_columns (board_id, label_id, position)
       SELECT b.id, l.id, COALESCE(j.key, ?2) FROM boards b JOIN labels l LEFT JOIN json_each(?1) j ON l.name = j.value
       WHERE b.cards = 1 AND (j.key IS NOT NULL OR l.role = 'done')
         AND NOT EXISTS (SELECT 1 FROM board_columns bc WHERE bc.board_id = b.id)`,
    ).bind(JSON.stringify(LANE_NAMES.slice(0, -1)), LANES.length - 1),
    DB.prepare(BOARD_LANES_SQL),
  ]);
  return lanesOf(results[3].results);
}

export function laneAt(lanes, index) {
  if (lanes.lanes.length > LANES.length) K.fail(409, "this space's board has no six lanes yet; run p99 deploy");
  const lane = lanes.lanes[index];
  if (!lane) K.fail(409, `the Cards board has no ${LANES[index]} lane`);
  return lane;
}

export async function topOf(c, board, labelId, selfId) {
  return placeTop(c.env.DB, board, labelId, selfId);
}

export function placeStatement(c, board, labelId, place, uid, won = false) {
  return c.env.DB.prepare(
    `INSERT INTO board_positions (board_id, item_id, label_id, key)
     SELECT ?1, COALESCE(NULLIF(json_extract(j.value, '$.id'), 0), (SELECT id FROM items WHERE client_uid = ?4)), ?2, json_extract(j.value, '$.key')
     FROM json_each(?3) j WHERE CASE WHEN ?5 THEN changes() > 0 ELSE (SELECT label_id FROM items WHERE client_uid = ?4) = ?2 END
     ON CONFLICT (board_id, item_id) DO UPDATE SET label_id = excluded.label_id, key = excluded.key`,
  ).bind(board, labelId, JSON.stringify(place.rows), uid, won ? 1 : 0);
}

function projectEvent(c, itemId, detail) {
  return c.env.DB.prepare(
    `${EVENT_INSERT}
     SELECT ?1, ?2, 'project', ?3, 1, ?4, ?5, ?6 WHERE changes() > 0`,
  ).bind(itemId, c.actor.email, JSON.stringify(detail), c.now, ...actorBinds(c));
}

function projectStatement(c, itemId, from, project) {
  return c.env.DB.prepare("UPDATE items SET project_id = ?3, updated_at = ?4, activity_at = ?4 WHERE id = ?1 AND project_id IS ?2").bind(itemId, from, project.id, c.now);
}

function usernameStatement(c) {
  return c.env.DB.prepare("SELECT username FROM people WHERE email = ?1").bind(c.actor.email);
}

export function commentJson(row, people = row.people ?? new Map()) {
  return {
    id: row.id,
    parent_id: row.parent_id ?? null,
    author: personOf(row.author_name, row.author_username, row.author_agent, row.author_via),
    body: row.body,
    ...K.READ_BY_OLDER_P99,
    created_at: row.created_at,
    mentions: mentionsIn(row.body, people).map((m) => ({ username: m.username })),
  };
}

async function commentByUid(c, uid) {
  const row = await c.env.DB.prepare(`SELECT cm.*, ${shownNameSql("cm.author_email", "cm.author_name")} AS author_name, ${AUTHOR}, (SELECT it.project_id FROM items it WHERE it.id = cm.item_id) AS item_project FROM comments cm WHERE cm.client_uid = ?1`).bind(uid).first();
  if (row) row.people = await mentionPeople(c, [row.body], row.item_project);
  return row;
}

function shownKey(rawKey) {
  let text = String(rawKey);
  try {
    text = decodeURIComponent(text);
  } catch {}
  return [...K.clean(text).trim()].slice(0, 40).join("");
}

async function itemRow(c, rawKey) {
  try {
    return await K.loadItem(c, rawKey);
  } catch (error) {
    if (error && error.status === 404) K.fail(404, `no card ${shownKey(rawKey)}`);
    throw error;
  }
}

async function cardRow(c, rawKey) {
  return await itemRow(c, rawKey);
}

const PROJECT_BY_NAME = "SELECT id, name FROM projects WHERE name = ?1";

export async function projectLike(DB, name, own = null) {
  return lookalike((await DB.prepare("SELECT id, name FROM projects").all()).results, name, own);
}

export async function knownProject(c, raw) {
  const name = projectName(raw);
  const { DB } = c.env;
  let project = projectNamed(c.dir, name) ?? (await projectLike(DB, name));
  if (!project) {
    if (!ownReach(c).all || c.connector) K.fail(404, `no project is called ${name}`);
    const fresh = newProjectName(raw);
    const [, made] = await DB.batch([
      DB.prepare("INSERT INTO projects (name, created_at) VALUES (?1, ?2) ON CONFLICT DO NOTHING").bind(fresh, c.now),
      DB.prepare(PROJECT_BY_NAME).bind(fresh),
    ]);
    project = made.results[0];
    K.forgetDirectory();
  }
  if (!reachesProject(c.reach, project.id)) K.fail(404, `no project is called ${name}`);
  return { id: project.id, name: project.name };
}

function pageOf(raw) {
  if (K.pageless(raw)) return { url: "", path: "", title: null };
  if (!K.isObject(raw) || typeof raw.url !== "string" || !raw.url) K.fail(400, PAGE_NEEDS_URL);
  const page = K.validPage(raw);
  if (!page) K.fail(400, K.PAGE_RULE);
  return page;
}

function noteOf(raw) {
  if (raw === undefined || raw === null) return null;
  if (typeof raw !== "string") K.fail(400, `note must be text; ${NOTE_RULE}`);
  const text = K.clean(raw).trim();
  if (text.length === 0) return null;
  return text;
}

export function noteText(raw) {
  const note = noteOf(raw);
  if (note !== null && !K.isChars(note, 0, K.MAX_BODY_CHARS)) K.fail(400, `note must be at most ${K.MAX_BODY_CHARS} characters`);
  return note;
}

export function markAsked(body, note) {
  if (body.mark === undefined || body.mark === null) return undefined;
  if (!MARKS.includes(body.mark)) K.fail(400, "mark must be check or cross");
  if (body.mark === "cross" && note === null) K.fail(400, MARK_NEEDS_NOTE);
  return body.mark;
}

async function noteThere(c, row, uid) {
  const seen = await commentByUid(c, uid);
  if (seen && (seen.author_email !== c.actor.email || seen.item_id !== row.id)) K.fail(409, "client_uid is already used");
  return Boolean(seen);
}

export async function writeNote(c, row, note, given) {
  const uid = given ?? crypto.randomUUID();
  try {
    await c.env.DB.batch(noteStatements(c, row, uid, { body: note }));
  } catch (error) {
    if (!K.isUniqueViolation(error) || !given || !(await noteThere(c, row, uid))) throw error;
    return;
  }
  const said = await commentByUid(c, uid);
  K.push(c, "comment", row, commentEvent(said ? commentJson(said) : null));
}

function commentEvent(comment) {
  if (!comment) return {};
  return { comment: comment.id, parent_id: comment.parent_id, mentions: comment.mentions.map((m) => m.username) };
}

export async function postCard(c) {
  K.requireEditor(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  K.requireUid(body.client_uid);
  const { DB } = c.env;
  const replay = async (id) => K.json(200, { card: await loadCard(c, String(id)), already: true });
  const existing = await DB.prepare("SELECT id, reporter_email FROM items WHERE client_uid = ?1").bind(body.client_uid).first();
  if (existing) {
    if (existing.reporter_email !== c.actor.email) K.fail(409, "client_uid is already used");
    return replay(existing.id);
  }
  const project = await knownProject(c, body.project);
  requireEditorOf(c, { project_id: project.id });
  const kind = body.kind === undefined || body.kind === null ? "feature" : body.kind;
  if (typeof kind !== "string" || !Object.hasOwn(K.KIND_PREFIXES, kind)) K.fail(400, K.KIND_RULE);
  const title = K.validTitle(body.title);
  if (title === null) K.fail(400, `title must be 1 to ${K.MAX_TITLE_CHARS} characters`);
  const text = K.clean(body.body ?? "");
  if (!K.isChars(text, 0, K.MAX_BODY_CHARS)) K.fail(400, `body must be at most ${K.MAX_BODY_CHARS} characters`);
  const page = pageOf(body.page);
  const lanes = await cardsBoard(c);
  const lane = { ...laneAt(lanes, 0), closes: 0 };
  const place = await topOf(c, lanes.board, lane.id, 0);
  const uid = body.client_uid;
  const byUid = "FROM items WHERE client_uid = ?1";
  const reporter = JSON.stringify({ email: c.actor.email, name: c.actor.name, agent: Boolean(c.actor.agent) });
  let results;
  try {
    results = await DB.batch([
      DB.prepare(
        `INSERT INTO items (client_uid, kind, label_id, open, title, body, page_url, page_path, page_title,
           reporter_email, reporter_name, reporter_json, context_json, marks_json, activity_at, public_activity_at,
           created_at, updated_at, reporter_agent, search_text, reporter_via, project_id, assignee)
         VALUES (?1, ?2, ?3, 1, ?4, ?5, ?6, ?16, COALESCE(?17, ?4), ?7, ?8, ?9, '{}', '[]', ?10, ?10, ?10, ?10, ?12, ?13, ?14, ?15, ?18)
         RETURNING id`,
      ).bind(
        uid,
        kind,
        lane.id,
        title,
        text,
        page.url,
        c.actor.email,
        c.actor.name,
        reporter,
        c.now,
        null,
        actorBinds(c)[0],
        K.searchText(title, text),
        viaOf(c),
        project.id,
        page.path,
        page.title,
        c.actor.agent && !c.connector ? c.actor.email : null,
      ),
      DB.prepare(
        `${EVENT_INSERT}
         SELECT id, ?2, 'created', ?3, 0, ?4, ?5, ?6 ${byUid}`,
      ).bind(uid, c.actor.email, JSON.stringify({ kind, title }), c.now, ...actorBinds(c)),
      DB.prepare(
        `INSERT INTO reads (actor_email, item_id, read_at, agent) SELECT ?2, id, ?3, ?4 ${byUid}
         ON CONFLICT (actor_email, item_id) DO UPDATE SET read_at = excluded.read_at, agent = excluded.agent`,
      ).bind(uid, c.actor.email, c.now, actorBinds(c)[0]),
      placeStatement(c, lanes.board, lane.id, place, uid),
    ]);
  } catch (error) {
    if (!K.isUniqueViolation(error)) throw error;
    const raced = await DB.prepare(`SELECT id, reporter_email ${byUid}`).bind(uid).first();
    if (!raced || raced.reporter_email !== c.actor.email) K.fail(409, "client_uid is already used");
    return replay(raced.id);
  }
  const id = results[0].results[0].id;
  K.push(c, "item", { id, kind, title, project_id: project.id }, { label: lane.name, project: project.name });
  return K.json(201, { card: await loadCard(c, String(id)), already: false });
}

export async function postCardStatus(c, rawKey) {
  K.requireEditor(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await cardRow(c, rawKey);
  requireEditorOf(c, row);
  const index = typeof body.status === "string" ? laneIndex(body.status) : -1;
  if (index < 0) K.fail(400, STATUS_RULE);
  const note = noteText(body.note);
  if (note !== null) K.requireUid(body.client_uid);
  const mark = markAsked(body, note);
  const closing = index === LANES.length - 1;
  const key = K.keyOf(row.kind, row.id);
  const { DB } = c.env;
  if (note !== null) {
    const seen = await commentByUid(c, body.client_uid);
    if (seen) {
      if (seen.author_email !== c.actor.email || seen.item_id !== row.id) K.fail(409, "client_uid is already used");
      return K.json(200, { card: await loadCard(c, key), comment: commentJson(seen) });
    }
  }
  await watch(c, [row]);
  const lanes = await cardsBoard(c);
  const to = { ...laneAt(lanes, index), closes: closing ? 1 : 0, at: index };
  const moving = row.label_id !== to.id || Boolean(row.open) === closing;
  const opts = { said: note !== null, ...(mark ? { mark } : {}), ...(closing && moving ? { resolution: "fixed" } : {}) };
  const plan = moving || (mark && mark !== row.mark) ? labelChangeStatements(c, row, to, opts) : null;
  const statements = plan ? [...plan.statements] : [];
  let place = null;
  if (row.label_id !== to.id && !closing) {
    place = await topOf(c, lanes.board, to.id, row.id);
    statements.push(placeStatement(c, lanes.board, to.id, place, row.client_uid, true));
  }
  if (note !== null) {
    const guard = { sql: "CASE WHEN ?12 THEN changes() > 0 ELSE (SELECT label_id FROM items WHERE id = ?1) = ?11 END", binds: [to.id, plan ? 1 : 0] };
    statements.push(...noteStatements(c, row, body.client_uid, { body: note, guard }));
  }
  if (statements.length > 0) {
    let results;
    try {
      results = await DB.batch(statements);
    } catch (error) {
      if (noteHeldBack(error)) K.fail(409, MOVED, "moved");
      if (!K.isUniqueViolation(error)) throw error;
      K.fail(409, "client_uid is already used");
    }
    if (plan && !results[0].meta.changes) K.fail(409, "this card moved; refreshed", "moved");
  }
  if (plan) plan.after();
  if (place) K.push(c, "order", row, { board: lanes.board, order: place.key, ...(place.rows.length > 1 ? { rebalanced: true } : {}) });
  const answer = { card: await loadCard(c, key) };
  if (note !== null) {
    answer.comment = commentJson(await commentByUid(c, body.client_uid));
    K.push(c, "comment", row, commentEvent(answer.comment));
  }
  return K.json(200, answer);
}

export async function postCardLink(c, rawKey) {
  K.requireEditor(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const row = await cardRow(c, rawKey);
  requireEditorOf(c, row);
  const ref = typeof body.ref === "string" ? K.clean(body.ref).trim() : "";
  if (ref.length < 1 || [...ref].length > MAX_REF_CHARS) K.fail(400, REF_RULE);
  const note = noteOf(body.note);
  if (note !== null && [...note].length > MAX_NOTE_CHARS) K.fail(400, NOTE_RULE);
  const { DB } = c.env;
  await watchByHand(c, row);
  const results = await DB.batch([
    eventStatement(c, row.id, c.actor.email, "link", { ref, note }, true),
    K.readStatement(c, row.id),
    DB.prepare("UPDATE items SET updated_at = ?2, activity_at = ?2 WHERE id = ?1").bind(row.id, c.now),
    usernameStatement(c),
  ]);
  const username = results[3].results[0]?.username ?? null;
  K.push(c, "change", row, { what: ["link"] });
  return K.json(201, {
    key: K.keyOf(row.kind, row.id),
    link: { ref, note, by: personOf(c.actor.name, username, c.actor.agent, viaOf(c)), at: c.now },
  });
}

export async function postCardComment(c, rawKey) {
  const row = await cardRow(c, rawKey);
  const answer = await K.postComment(c, rawKey);
  const made = await answer.json();
  const stored = await commentByUid(c, made.client_uid);
  const voice = made.voice ? { voice: true, voice_seconds: made.voice_seconds, voice_file: made.voice_file } : {};
  return K.json(answer.status, { key: K.keyOf(row.kind, row.id), comment: { ...commentJson(stored), ...voice } });
}

export async function patchProject(c, row, body) {
  requireEditorOf(c, row);
  if (Object.keys(body).some((field) => field !== "project")) K.fail(400, "project is changed on its own");
  const from = c.dir.projects.get(row.project_id)?.name ?? null;
  if (body.project === null) K.fail(400, PROJECT_MOVE);
  const project = await knownProject(c, body.project);
  requireEditorOf(c, { project_id: project.id });
  const name = project.name;
  const answer = async () => K.json(200, { card: await loadCard(c, K.keyOf(row.kind, row.id)) });
  if (from === name) return answer();
  const { DB } = c.env;
  const [, moved] = await DB.batch([K.readStatement(c, row.id), projectStatement(c, row.id, row.project_id ?? null, project), projectEvent(c, row.id, { from, to: name })]);
  if (!moved.meta.changes) K.fail(409, MOVED, "moved");
  K.push(c, "change", row, { what: ["project"], projects: [...new Set([row.project_id, project.id].filter((id) => id !== null && id !== undefined))] });
  return answer();
}

export const CARD_WRITES = [
  ["POST", /^\/cards$/, postCard],
  ["POST", /^\/cards\/([^/]+)\/status$/, postCardStatus],
  ["POST", /^\/cards\/([^/]+)\/links$/, postCardLink],
  ["POST", /^\/cards\/([^/]+)\/comments$/, postCardComment],
];

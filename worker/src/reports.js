import { K, byOf } from "./kit.js";
import { noteHook } from "./hooks.js";
import { spaceOf } from "./spaces.js";
import { deleteComment, NO_COMMENT } from "./deletes.js";
import { USERNAME } from "./usernames.js";

export const REPORT_REASONS = ["spam", "abuse", "other"];
export const REASON_WORDS = { spam: "Spam", abuse: "Abuse or harassment", other: "Something else" };
export const NOTE_CHARS = 500;
const EXCERPT_CHARS = 140;
const OPEN_SHOWN = 200;
const CLOSED_SHOWN = 50;
const REPORT_RULE = `reason must be ${REPORT_REASONS.slice(0, -1).join(", ")} or ${REPORT_REASONS.at(-1)}; note at most ${NOTE_CHARS} characters; comment a comment id or null`;
const NO_REPORT = "no such report";
const NO_PERSON = "no such person";
const NOT_YOURSELF = "you can't block yourself";

const REPORT_COLUMNS = `r.id, r.item_id, r.comment_id, r.by_email, r.reason, r.note, r.at, r.state, i.kind, i.title, i.project_id,
  lower(i.reporter_email) AS filer_email, i.reporter_name AS filer_name, cm.body AS comment_body, lower(cm.author_email) AS writer_email, cm.author_name AS writer_name`;
const REPORT_FROM = "reports r JOIN items i ON i.id = r.item_id LEFT JOIN comments cm ON cm.id = r.comment_id";

function excerptOf(body) {
  if (typeof body !== "string") return null;
  const line = body.replace(/\s+/g, " ").trim();
  const chars = Array.from(line);
  return chars.length > EXCERPT_CHARS ? `${chars.slice(0, EXCERPT_CHARS - 1).join("")}…` : line;
}

async function peopleNamed(DB, emails) {
  const wanted = [...new Set(emails.filter(Boolean).map((e) => String(e).toLowerCase()))];
  if (wanted.length === 0) return new Map();
  const { results } = await DB.prepare("SELECT email, username, name FROM people WHERE email IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(wanted)).all();
  return new Map(results.map((r) => [String(r.email).toLowerCase(), r]));
}

function personOf(people, email, kept) {
  if (!email) return null;
  const p = people.get(String(email).toLowerCase());
  const name = (p && p.name) || kept || (p && p.username) || "";
  return { username: p ? p.username : null, name };
}

function reportOf(row, people, withBy) {
  const onComment = row.comment_id !== null && row.comment_id !== undefined;
  return {
    id: row.id,
    key: K.keyOf(row.kind, row.item_id),
    title: row.title,
    comment: onComment ? row.comment_id : null,
    excerpt: onComment ? excerptOf(row.comment_body) : null,
    author: onComment ? personOf(people, row.writer_email, row.writer_name) : personOf(people, row.filer_email, row.filer_name),
    reason: row.reason,
    note: row.note,
    at: row.at,
    state: row.state,
    ...(withBy ? { by: personOf(people, row.by_email, null) } : {}),
  };
}

async function shown(c, rows, withBy = true) {
  const people = await peopleNamed(c.env.DB, rows.flatMap((r) => [r.by_email, r.writer_email, r.filer_email]));
  return rows.map((r) => reportOf(r, people, withBy));
}

function reportStatement(c, id) {
  return c.env.DB.prepare(`SELECT ${REPORT_COLUMNS} FROM ${REPORT_FROM} WHERE r.id = ?1`).bind(id);
}

function askedReport(body) {
  const reason = body.reason;
  const note = body.note === undefined || body.note === null ? "" : typeof body.note === "string" ? K.clean(body.note).trim() : null;
  const comment = body.comment === undefined || body.comment === null ? null : body.comment;
  if (!REPORT_REASONS.includes(reason) || note === null || Array.from(note).length > NOTE_CHARS) K.fail(400, REPORT_RULE);
  if (comment !== null && (!Number.isSafeInteger(comment) || comment < 1)) K.fail(400, REPORT_RULE);
  return { reason, note, comment };
}

export function thanks(env) {
  const name = spaceOf(env).name || "this space";
  return `Thanks. The Owners of ${name} will look at it. Only they see that it came from you.`;
}

export async function postReport(c, rawKey) {
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const asked = askedReport(body);
  const row = await K.loadOwnItem(c, rawKey);
  const { DB } = c.env;
  const email = c.actor.email.toLowerCase();
  const [target, existing, used] = await K.firstRows(DB, [
    asked.comment === null ? null : DB.prepare("SELECT id, item_id, internal FROM comments WHERE id = ?1").bind(asked.comment),
    DB.prepare("SELECT id FROM reports WHERE item_id = ?1 AND comment_id IS ?2 AND by_email = ?3 AND state = 'open' ORDER BY id LIMIT 1").bind(row.id, asked.comment, email),
    K.usageQuery(c, "reports"),
  ]);
  if (asked.comment !== null && (!target || target.item_id !== row.id || (target.internal && K.outside(c, row)))) K.fail(404, NO_COMMENT);
  if (existing) {
    const again = await reportStatement(c, existing.id).first();
    return K.json(200, { report: (await shown(c, [again]))[0], said: thanks(c.env) });
  }
  K.checkUsage(c, "reports", 1, used);
  const [made] = await DB.batch([
    DB.prepare("INSERT INTO reports (item_id, comment_id, by_email, reason, note, at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) RETURNING id").bind(row.id, asked.comment, email, asked.reason, asked.note, c.now),
    K.usageStatement(c, "reports", 1),
  ]);
  const id = made.results[0].id;
  const fresh = await reportStatement(c, id).first();
  K.sendMail(c, row, { what: "report", comment: asked.comment, reason: asked.reason });
  noteHook(c, { type: "report", key: K.keyOf(row.kind, row.id), title: row.title, by: byOf(c), at: c.now, projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id], comment: asked.comment, reason: asked.reason });
  return K.json(201, { report: (await shown(c, [fresh]))[0], said: thanks(c.env) });
}

function reachable(c, rows) {
  return rows.filter((r) => !K.outside(c, r));
}

export async function listReports(c) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  const all = ["1", "true"].includes(c.url.searchParams.get("all") || "");
  const { DB } = c.env;
  const [open, closed] = await DB.batch([
    DB.prepare(`SELECT ${REPORT_COLUMNS} FROM ${REPORT_FROM} WHERE r.state = 'open' ORDER BY r.id DESC LIMIT ?1`).bind(OPEN_SHOWN),
    ...(all ? [DB.prepare(`SELECT ${REPORT_COLUMNS} FROM ${REPORT_FROM} WHERE r.state IN ('dismissed', 'removed') ORDER BY r.id DESC LIMIT ?1`).bind(CLOSED_SHOWN)] : []),
  ]);
  const rows = reachable(c, [...open.results, ...(closed ? closed.results : [])]);
  return K.json(200, { reports: await shown(c, rows) });
}

export async function dismissReport(c, rawId) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  const id = Number(rawId);
  const { DB } = c.env;
  const row = Number.isSafeInteger(id) ? await reportStatement(c, id).first() : null;
  if (!row || K.outside(c, row)) K.fail(404, NO_REPORT);
  if (row.state === "open") {
    await DB.prepare("UPDATE reports SET state = 'dismissed', closed_by = ?2, closed_at = ?3 WHERE id = ?1 AND state = 'open'").bind(id, c.actor ? c.actor.email.toLowerCase() : null, c.now).run();
  }
  const after = await reportStatement(c, id).first();
  return K.json(200, { report: (await shown(c, [after]))[0] });
}

function blockedOf(row) {
  return { username: row.username, name: row.name || row.username, at: row.at };
}

export async function listBlocks(c) {
  K.requireEmptyBody(c);
  const { results } = await c.env.DB.prepare(
    "SELECT p.username, p.name, b.at FROM blocks b JOIN people p ON p.email = b.blocked WHERE b.email = ?1 ORDER BY b.at, p.username",
  )
    .bind(c.actor.email.toLowerCase())
    .all();
  return K.json(200, { blocked: results.map(blockedOf) });
}

async function personNamed(c, raw) {
  const username = K.decodeURIComponentSafe(String(raw)).trim().replace(/^@/, "").toLowerCase();
  const found = USERNAME.test(username) ? await c.env.DB.prepare("SELECT lower(email) AS email, username, name FROM people WHERE username = ?1").bind(username).first() : null;
  if (!found) K.fail(404, NO_PERSON);
  return found;
}

export async function putBlock(c, raw) {
  K.requireEmptyBody(c);
  const person = await personNamed(c, raw);
  const email = c.actor.email.toLowerCase();
  if (person.email === email) K.fail(400, NOT_YOURSELF);
  const { DB } = c.env;
  const [, , kept] = await DB.batch([
    DB.prepare("INSERT INTO blocks (email, blocked, at) VALUES (?1, ?2, ?3) ON CONFLICT (email, blocked) DO NOTHING").bind(email, person.email, c.now),
    DB.prepare(
      `DELETE FROM mentions WHERE email = ?1 AND reason IN ('mention', 'reply')
         AND EXISTS (SELECT 1 FROM comments cm WHERE cm.id = mentions.comment_id AND lower(cm.author_email) = ?2)`,
    ).bind(email, person.email),
    DB.prepare("SELECT at FROM blocks WHERE email = ?1 AND blocked = ?2").bind(email, person.email),
  ]);
  return K.json(200, { blocked: blockedOf({ ...person, at: kept.results[0]?.at ?? c.now }) });
}

export async function deleteBlock(c, raw) {
  K.requireEmptyBody(c);
  const person = await personNamed(c, raw);
  await c.env.DB.prepare("DELETE FROM blocks WHERE email = ?1 AND blocked = ?2").bind(c.actor.email.toLowerCase(), person.email).run();
  return K.json(200, { unblocked: person.username });
}

export const REPORT_ROUTES = [
  ["POST", /^\/cards\/([^/]+)\/report$/, postReport],
  ["DELETE", /^\/cards\/([^/]+)\/comments\/(\d{1,15})$/, deleteComment],
  ["GET", /^\/reports$/, listReports],
  ["POST", /^\/reports\/(\d{1,15})\/dismiss$/, dismissReport],
  ["GET", /^\/blocks$/, listBlocks],
  ["PUT", /^\/blocks\/([^/]+)$/, putBlock],
  ["DELETE", /^\/blocks\/([^/]+)$/, deleteBlock],
];

import { EVENT_INSERT, actorBinds, managersOf, readStatement } from "./kit.js";
import { avatarUrl } from "./avatars.js";
import { owns } from "./grants.js";
import { memberClause } from "./people.js";
import { TOOK_PART_SQL } from "./took-part.js";

const STORED = "a.item_id = items.id AND a.stored_at IS NOT NULL";
const TOLD = "NOT EXISTS (SELECT 1 FROM comments c WHERE c.id = a.comment_id AND c.to_agent IS NOT NULL)";
const RECOUNT = `UPDATE items SET people = ${TOOK_PART_SQL},
    comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id),
    public_comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id AND c.internal = 0),
    attachment_count = (SELECT count(*) FROM attachments a WHERE ${STORED}),
    public_attachment_count = (SELECT count(*) FROM attachments a WHERE ${STORED} AND a.internal = 0),
    activity_at = max(activity_at,
      COALESCE((SELECT max(created_at) FROM comments c WHERE c.item_id = items.id AND c.to_agent IS NULL), ''),
      COALESCE((SELECT max(created_at) FROM attachments a WHERE ${STORED} AND ${TOLD}), '')),
    public_activity_at = max(public_activity_at,
      COALESCE((SELECT max(created_at) FROM comments c WHERE c.item_id = items.id AND c.internal = 0 AND c.to_agent IS NULL), ''),
      COALESCE((SELECT max(created_at) FROM attachments a WHERE ${STORED} AND ${TOLD} AND a.internal = 0), ''))
  WHERE id = ?1`;
const ADD_COMMENTS = `UPDATE items SET comment_count = comment_count + ?2, public_comment_count = public_comment_count + ?3,
    activity_at = max(activity_at, ?4), public_activity_at = max(public_activity_at, ?5)
  WHERE id = ?1`;
const ADD_FILE = `UPDATE items SET attachment_count = attachment_count + 1, public_attachment_count = public_attachment_count + ?2,
    activity_at = max(activity_at, ?3), public_activity_at = CASE WHEN ?2 = 1 THEN max(public_activity_at, ?3) ELSE public_activity_at END
  WHERE id = ?1 AND EXISTS (SELECT 1 FROM attachments WHERE id = ?4 AND stored_token = ?5)`;

export const RECOUNT_BATCH = 500;

export function recountStatements(DB, ids) {
  return [...new Set(ids)].map((id) => DB.prepare(RECOUNT).bind(id));
}

export function commentTallyStatements(DB, comments) {
  const byItem = new Map();
  for (const r of comments) {
    const t = byItem.get(r.item) ?? { n: 0, open: 0, last: "", lastOpen: "" };
    t.n += 1;
    if (r.createdAt > t.last) t.last = r.createdAt;
    if (!r.internal) {
      t.open += 1;
      if (r.createdAt > t.lastOpen) t.lastOpen = r.createdAt;
    }
    byItem.set(r.item, t);
  }
  return [...byItem].map(([id, t]) => DB.prepare(ADD_COMMENTS).bind(id, t.n, t.open, t.last, t.lastOpen));
}

export function fileTallyStatement(DB, itemId, file, token) {
  return DB.prepare(ADD_FILE).bind(itemId, file.internal ? 0 : 1, file.created_at, file.id, token);
}

const MENTION = /(?:^|[^a-z0-9_.@-])@([a-z0-9][a-z0-9._-]{1,28}[a-z0-9])(?![a-z0-9_-])/gi;
export const MAX_MENTIONS = 20;

export function mentionNames(text) {
  const names = new Set();
  for (const m of String(text ?? "").matchAll(MENTION)) {
    names.add(m[1].toLowerCase());
    if (names.size === MAX_MENTIONS) break;
  }
  return [...names];
}

function mentionedSql(names, project, managers) {
  return `p.username IN (SELECT value FROM json_each(${names})) AND ${memberClause("p.email", project, managers)}`;
}

export async function mentionPeople(c, texts, projectId) {
  const names = [...new Set(texts.flatMap(mentionNames))];
  if (names.length === 0) return new Map();
  const { results } = await c.env.DB.prepare(
    `SELECT p.email, p.username, COALESCE(NULLIF(p.name, ''), (SELECT k.name FROM codes k WHERE lower(k.email) = lower(p.email) AND k.revoked_at IS NULL AND k.name <> '' LIMIT 1), '') AS name, p.avatar
     FROM people p WHERE ${mentionedSql("?1", "?2", "?3")}`,
  )
    .bind(JSON.stringify(names), projectId ?? null, JSON.stringify(managersOf(c.env)))
    .all();
  return new Map(results.map((r) => [r.username, { username: r.username, email: r.email, name: r.name || "", avatar: avatarUrl(r.username, r.avatar ?? null) }]));
}

export function mentionsIn(text, people) {
  return mentionNames(text).flatMap((name) => (people.has(name) ? [people.get(name)] : []));
}

function waitsStatement(DB, reason, email, from) {
  return DB.prepare(
    `INSERT INTO mentions (email, item_id, comment_id, at, reason)
     SELECT lower(${email}), cm.item_id, cm.id, cm.created_at, '${reason}' FROM ${from}
     WHERE cm.client_uid = ?1 AND lower(${email}) <> lower(cm.author_email)
     ON CONFLICT (email, item_id) DO UPDATE SET comment_id = excluded.comment_id, dismissed_at = NULL,
       at = CASE WHEN mentions.reason = 'ask' THEN mentions.at ELSE excluded.at END,
       reason = CASE WHEN mentions.reason = 'ask' THEN 'ask' ELSE excluded.reason END`,
  );
}

function mentionStatement(DB, uid, names, managers) {
  return waitsStatement(DB, "mention", "p.email", `comments cm JOIN items it ON it.id = cm.item_id
     JOIN people p ON ${mentionedSql("?2", "it.project_id", "?3")}`).bind(uid, JSON.stringify(names), JSON.stringify(managers));
}

function replyStatement(DB, uid) {
  return waitsStatement(DB, "reply", "p.author_email", "comments cm CROSS JOIN comments p ON p.id = cm.parent_id").bind(uid);
}

export function noteHeldBack(error) {
  return /NOT NULL constraint failed: comments\.item_id/i.test(String(error && error.message));
}

export function noteStatements(c, row, uid, { body, internal = false, parent = null, guard = { sql: "1", binds: [] } }) {
  const { DB } = c.env;
  const open = internal ? 0 : 1;
  const names = mentionNames(body);
  return [
    DB.prepare(
      `INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at, author_agent, author_via, parent_id)
       SELECT CASE WHEN ${guard.sql} THEN ?1 END, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11
       RETURNING *`,
    ).bind(row.id, uid, c.actor.email, c.actor.name, owns(c, row) ? 1 : 0, body, internal ? 1 : 0, c.now, ...actorBinds(c), parent, ...guard.binds),
    readStatement(c, row.id),
    DB.prepare(
      `UPDATE items SET comment_count = comment_count + 1, public_comment_count = public_comment_count + ?2,
         activity_at = ?3, updated_at = ?3, public_activity_at = CASE WHEN ?2 THEN ?3 ELSE public_activity_at END
       WHERE id = ?1 AND EXISTS (SELECT 1 FROM comments WHERE client_uid = ?4 AND item_id = ?1)`,
    ).bind(row.id, open, c.now, uid),
    DB.prepare(
      `${EVENT_INSERT}
       SELECT ?1, ?2, 'comment', json_object('comment_id', id, 'internal', json(?3)), ?4, ?5, ?7, ?8
       FROM comments WHERE client_uid = ?6 AND item_id = ?1`,
    ).bind(row.id, c.actor.email, internal ? "true" : "false", internal ? 1 : 0, c.now, uid, ...actorBinds(c)),
    ...(parent !== null ? [replyStatement(DB, uid)] : []),
    ...(names.length > 0 ? [mentionStatement(DB, uid, names, managersOf(c.env))] : []),
  ];
}

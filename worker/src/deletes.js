import { EVENT_INSERT, K, actorBinds, byOf } from "./kit.js";
import { SPARK } from "./cards.js";
import { BACKUP_TABLES } from "./backup.js";
import { recountStatements } from "./tallies.js";

const R2_BATCH = 1000;
const UPLOAD_GRACE_MS = 15 * 60 * 1000;
const ITEM_TABLES = BACKUP_TABLES.filter((t) => t.item).map((t) => t.name).reverse();

async function dropObjects(env, keys) {
  for (let at = 0; at < keys.length; at += R2_BATCH) await env.BUCKET.delete(keys.slice(at, at + R2_BATCH));
}

export function actorWord(c) {
  if (!c.actor) return "P99";
  return c.actor.agent ? `${c.actor.name} ${SPARK}` : c.actor.name;
}

async function dropNow(c, itemId, keys) {
  if (keys.length === 0) return 0;
  try {
    await dropObjects(c.env, keys);
    const left = await c.env.DB.prepare("DELETE FROM deletions WHERE item_id = ?1 AND due_at <= ?2 AND r2_key IN (SELECT value FROM json_each(?3)) RETURNING r2_key")
      .bind(itemId, c.now, JSON.stringify(keys))
      .all();
    return keys.length - left.results.length;
  } catch (error) {
    console.error(error && error.stack ? error.stack : String(error));
    return keys.length;
  }
}

export const NO_COMMENT = "no such comment on this card";

export async function deleteComment(c, rawKey, rawId) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  const row = await K.loadOwnItem(c, rawKey);
  const id = Number(rawId);
  const { DB } = c.env;
  const found = Number.isSafeInteger(id) ? await DB.prepare("SELECT id, item_id FROM comments WHERE id = ?1").bind(id).first() : null;
  if (!found || found.item_id !== row.id) K.fail(404, NO_COMMENT);
  const later = new Date(Date.parse(c.now) + UPLOAD_GRACE_MS).toISOString();
  const closer = c.actor ? c.actor.email.toLowerCase() : null;
  const done = await DB.batch([
    DB.prepare(
      `INSERT INTO deletions (r2_key, item_id, due_at)
       SELECT r2_key, item_id, CASE WHEN stored_at IS NULL THEN ?3 ELSE ?4 END FROM attachments WHERE item_id = ?1 AND comment_id = ?2
       ON CONFLICT (r2_key) DO NOTHING
       RETURNING r2_key`,
    ).bind(row.id, id, later, c.now),
    DB.prepare("DELETE FROM attachments WHERE item_id = ?1 AND comment_id = ?2 RETURNING id").bind(row.id, id),
    DB.prepare("DELETE FROM events WHERE item_id = ?1 AND kind = 'comment' AND json_extract(detail_json, '$.comment_id') = ?2").bind(row.id, id),
    DB.prepare("DELETE FROM mentions WHERE item_id = ?1 AND comment_id = ?2 AND reason IN ('mention', 'reply')").bind(row.id, id),
    DB.prepare("UPDATE comments SET parent_id = NULL WHERE parent_id = ?1").bind(id),
    DB.prepare("UPDATE reports SET state = 'removed', closed_by = ?3, closed_at = ?4 WHERE item_id = ?1 AND comment_id = ?2 AND state = 'open' RETURNING id").bind(row.id, id, closer, c.now),
    DB.prepare("DELETE FROM comments WHERE id = ?2 AND item_id = ?1 RETURNING id").bind(row.id, id),
    ...recountStatements(DB, [row.id]),
  ]);
  if (done[6].results.length === 0) K.fail(404, NO_COMMENT);
  const keys = done[0].results.map((r) => r.r2_key);
  await dropNow(c, row.id, keys);
  K.push(c, "change", row, { what: ["comment"], comment: id, deleted: true });
  const key = K.keyOf(row.kind, row.id);
  console.log(`deleted a comment on ${key} by ${actorWord(c)}: ${done[1].results.length} files`);
  return K.json(200, { key, comment: id, files: done[1].results.length, reports: done[5].results.length });
}

export async function deleteIssue(c, rawKey) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  const row = await K.loadItem(c, rawKey);
  const { DB } = c.env;
  const key = K.keyOf(row.kind, row.id);
  const later = new Date(Date.parse(c.now) + UPLOAD_GRACE_MS).toISOString();
  const actor = c.actor ? c.actor.email : null;
  const [agent, via] = actorBinds(c);
  const done = await DB.batch([
    DB.prepare(
      `SELECT i.id, l.name FROM items i JOIN labels l ON l.id = i.label_id WHERE i.duplicate_of = ?1 AND i.open = 0`,
    ).bind(row.id),
    DB.prepare(
      `INSERT INTO deletions (r2_key, item_id, due_at)
       SELECT r2_key, item_id, CASE WHEN stored_at IS NULL THEN ?2 ELSE ?3 END FROM attachments WHERE item_id = ?1
       ON CONFLICT (r2_key) DO NOTHING
       RETURNING r2_key`,
    ).bind(row.id, later, c.now),
    DB.prepare(
      `${EVENT_INSERT}
       SELECT id, ?2, 'status', json_object('from', resolution, 'to', 'received', 'deleted', ?3), 0, ?4, ?5, ?6
       FROM items WHERE duplicate_of = ?1 AND open = 0
       RETURNING item_id`,
    ).bind(row.id, actor, key, c.now, agent, via),
    DB.prepare(
      `${EVENT_INSERT}
       SELECT id, ?2, 'mark', json_object('from', mark, 'to', NULL, 'auto', json('true')), 0, ?3, ?4, ?5
       FROM items WHERE duplicate_of = ?1 AND open = 0 AND mark IS NOT NULL`,
    ).bind(row.id, actor, c.now, agent, via),
    DB.prepare(
      `UPDATE items SET duplicate_of = NULL,
         mark = CASE WHEN open = 0 THEN NULL ELSE mark END,
         label_id = CASE WHEN open = 0 THEN (SELECT id FROM labels WHERE role = 'inbox') ELSE label_id END,
         open = 1, resolution = NULL, closed_at = NULL,
         updated_at = ?2, activity_at = ?2, public_activity_at = ?2
       WHERE duplicate_of = ?1
       RETURNING id, kind, title, project_id, (SELECT name FROM labels WHERE id = items.label_id) AS label`,
    ).bind(row.id, c.now),
    ...ITEM_TABLES.map((table) => DB.prepare(`DELETE FROM ${table} WHERE item_id = ?1${table === "comments" ? " RETURNING 1" : ""}`).bind(row.id)),
    DB.prepare("DELETE FROM items WHERE id = ?1 RETURNING id").bind(row.id),
  ]);
  if (done[done.length - 1].results.length === 0) K.fail(404, "no such card");
  const was = new Map(done[0].results.map((r) => [r.id, r.name]));
  const keys = done[1].results.map((r) => r.r2_key);
  const unlinked = done[4].results;
  const reopened = new Set(done[2].results.map((r) => r.item_id));
  const comments = done[5 + ITEM_TABLES.indexOf("comments")].results.length;
  const retrying = await dropNow(c, row.id, keys);
  K.push(c, "delete", row, { label: row.label_name ?? null });
  const by = byOf(c);
  for (const r of unlinked) {
    if (!reopened.has(r.id) || !c.env.HUB) continue;
    c.pushes.push({ type: "label", key: K.keyOf(r.kind, r.id), projects: r.project_id === null || r.project_id === undefined ? [] : [r.project_id], title: r.title, from: was.get(r.id) ?? null, to: r.label, by, at: c.now });
  }
  console.log(`deleted ${key} by ${actorWord(c)}: ${comments} comments, ${keys.length} files`);
  return K.json(200, {
    key,
    comments,
    files: keys.length,
    retrying,
    unlinked: unlinked.map((r) => K.keyOf(r.kind, r.id)),
  });
}

export async function sweepDeletions(env) {
  const now = new Date().toISOString();
  const { results } = await env.DB.prepare("SELECT r2_key FROM deletions WHERE due_at <= ?1 ORDER BY due_at LIMIT ?2").bind(now, R2_BATCH).all();
  if (results.length === 0) return;
  const keys = results.map((r) => r.r2_key);
  await dropObjects(env, keys);
  await env.DB.prepare("DELETE FROM deletions WHERE r2_key IN (SELECT value FROM json_each(?1)) AND due_at <= ?2").bind(JSON.stringify(keys), now).run();
}

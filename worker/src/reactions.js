import { K } from "./kit.js";
import { usernameSql } from "./usernames.js";
import { profileNameSql } from "./people.js";

export const REACTIONS = ["👍", "👎", "👀", "✅", "🎉"];
export const REACTION_RULE = `a reaction is one of ${REACTIONS.join(" ")}`;
const NO_COMMENT = "no such comment on this card";

export function reactionsStatement(DB, itemId, email, givers = false) {
  const name = `COALESCE(${profileNameSql("r.email")}, (SELECT NULLIF(cd.name, '') FROM codes cd WHERE lower(cd.email) = r.email ORDER BY cd.id DESC LIMIT 1), ${usernameSql("r.email")})`;
  const told = givers ? "'email', r.email, 'at', r.created_at, " : "";
  return DB.prepare(
    `SELECT r.comment_id, r.emoji, count(*) AS n, max(r.email = ?2) AS mine,
       json_group_array(json_object(${told}'name', ${name}, 'agent', r.giver_agent, 'via', r.giver_via)) AS givers
     FROM comments cm CROSS JOIN reactions r ON r.comment_id = cm.id
     WHERE cm.item_id = ?1 GROUP BY r.comment_id, r.emoji`,
  ).bind(itemId, String(email ?? "").toLowerCase());
}

function commentReactionsStatement(DB, commentId, email) {
  return DB.prepare("SELECT comment_id, emoji, count(*) AS n, max(email = ?2) AS mine FROM reactions WHERE comment_id = ?1 GROUP BY emoji").bind(commentId, email);
}

export function reactionsByComment(rows) {
  const out = new Map();
  for (const row of rows) {
    if (!out.has(row.comment_id)) out.set(row.comment_id, []);
    const one = { emoji: row.emoji, count: row.n, mine: Boolean(row.mine) };
    if (row.givers !== undefined) {
      one.by = JSON.parse(row.givers).map((g) => ({ ...g, agent: Boolean(g.agent), via: g.agent ? (g.via ?? null) : null }));
      one.who = one.by.map((g) => g.name).filter(Boolean);
    }
    out.get(row.comment_id).push(one);
  }
  for (const list of out.values()) list.sort((a, b) => REACTIONS.indexOf(a.emoji) - REACTIONS.indexOf(b.emoji));
  return out;
}

function emojiOf(raw) {
  const emoji = K.decodeURIComponentSafe(String(raw ?? ""));
  if (!REACTIONS.includes(emoji)) K.fail(400, REACTION_RULE);
  return emoji;
}

function commentIdOf(raw) {
  if (!/^\d{1,15}$/.test(String(raw))) K.fail(404, NO_COMMENT);
  return Number(raw);
}

async function react(c, rawKey, rawId, rawEmoji, on) {
  K.requireEmptyBody(c);
  const emoji = emojiOf(rawEmoji);
  const id = commentIdOf(rawId);
  const row = await K.loadOwnItem(c, rawKey);
  const { DB } = c.env;
  const email = c.actor.email.toLowerCase();
  const comment = await DB.prepare(`SELECT id, item_id, internal, ${usernameSql("lower(author_email)")} AS author, ${usernameSql("?2")} AS reactor FROM comments WHERE id = ?1`).bind(id, email).first();
  if (!comment || comment.item_id !== row.id || (comment.internal && K.outside(c, row))) K.fail(404, NO_COMMENT);
  const [changed, , counted] = await DB.batch([
    on
      ? DB.prepare("INSERT INTO reactions (comment_id, email, emoji, created_at, giver_agent, giver_via) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT DO NOTHING RETURNING 1").bind(id, email, emoji, c.now, ...K.actorBinds(c))
      : DB.prepare("DELETE FROM reactions WHERE comment_id = ?1 AND email = ?2 AND emoji = ?3 RETURNING 1").bind(id, email, emoji),
    DB.prepare("UPDATE items SET updated_at = ?2 WHERE id = ?1 AND changes() > 0").bind(row.id, c.now),
    commentReactionsStatement(DB, id, email),
  ]);
  const reactions = reactionsByComment(counted.results).get(id) ?? [];
  if (changed.results.length > 0) {
    const count = reactions.find((r) => r.emoji === emoji)?.count ?? 0;
    const shared = reactions.map((r) => ({ emoji: r.emoji, count: r.count }));
    K.push(c, "reaction", row, { internal: Boolean(comment.internal), comment: id, emoji, on, count, author: comment.author ?? null, reactor: comment.reactor ?? null, reactions: shared });
  }
  return K.json(200, { key: K.keyOf(row.kind, row.id), comment: id, emoji, on, reactions });
}

export const putReaction = (c, rawKey, rawId, rawEmoji) => react(c, rawKey, rawId, rawEmoji, true);
export const deleteReaction = (c, rawKey, rawId, rawEmoji) => react(c, rawKey, rawId, rawEmoji, false);

const REACTION_PATH = /^\/issues\/([^/]+)\/comments\/([^/]+)\/reactions\/([^/]+)$/;

export const REACTION_ROUTES = [
  ["PUT", REACTION_PATH, putReaction],
  ["DELETE", REACTION_PATH, deleteReaction],
];

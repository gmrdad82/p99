import { planPushes } from "../src/notify.js";
import { watch } from "../src/waiters.js";
import { LABEL_COLUMNS, LABEL_JOIN } from "../src/boards.js";

let made = 1000;

export const laneId = (db, name) => db.prepare("SELECT id FROM labels WHERE name = ?").get(name).id;

export async function after(c, id, act, events = []) {
  const asked = { ...c, watched: undefined };
  await watch(asked, [await c.env.DB.prepare(`SELECT i.*, ${LABEL_COLUMNS} FROM items i ${LABEL_JOIN} WHERE i.id = ?1`).bind(id).first()]);
  await act();
  return planPushes(asked, events);
}

export function mentioned(c, db, people, { id = 1, body = "", reason = "mention", parent = null } = {}) {
  return after(c, id, () => {
    const comment = ++made;
    db.prepare("INSERT INTO comments (id, item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at, parent_id) VALUES (?, ?, ?, ?, '', 0, ?, 0, ?, ?)").run(comment, id, `c${comment}`, c.actor.email, body, c.now, parent);
    for (const who of people) {
      db.prepare(`INSERT INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, ?, ?, ?)
        ON CONFLICT (email, item_id) DO UPDATE SET comment_id = excluded.comment_id, at = excluded.at, reason = excluded.reason`).run(who.email, id, comment, c.now, reason);
    }
  });
}

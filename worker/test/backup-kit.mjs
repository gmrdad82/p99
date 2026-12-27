import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";

export const AT = "2026-10-01T00:00:00.000Z";
export const LIST_PAGE = 3;

export const minutes = (from, n) => new Date(from.getTime() + n * 60000);

export function migrated(root, upTo = null, foreignKeys = false) {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: foreignKeys });
  const dir = join(root, "migrations");
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql") && (upTo === null || f < upTo)).sort()) db.exec(readFileSync(join(dir, file), "utf8"));
  return db;
}

function numbered(sql, args) {
  const order = [];
  const text = sql.replace(/\?(\d+)/g, (_, n) => {
    const value = args[Number(n) - 1];
    order.push(typeof value === "boolean" ? Number(value) : value);
    return "?";
  });
  return [text, order];
}

export function d1(db, { seam = null, seen = null } = {}) {
  let batches = 0;
  const statement = (sql, args) => {
    const exec = () => {
      const [text, order] = numbered(sql, args);
      if (seen) seen.push({ sql, args });
      const prepared = db.prepare(text);
      if (prepared.columns().length > 0) return { results: prepared.all(...order).map((r) => ({ ...r })), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(prepared.run(...order).changes) } };
    };
    return { sql, args, bind: (...next) => statement(sql, next), first: async () => exec().results[0] ?? null, all: async () => exec(), run: async () => exec(), exec };
  };
  return {
    prepare: (sql) => statement(sql, []),
    batch: async (list) => {
      batches += 1;
      if (seam) await seam(batches);
      db.exec("BEGIN IMMEDIATE");
      try {
        const out = list.map((s) => s.exec());
        db.exec("COMMIT");
        return out;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  };
}

export function r2() {
  const objects = new Map();
  const bucket = {
    objects,
    failDeletes: 0,
    async put(key, text, options = {}) {
      if (options.onlyIf?.etagDoesNotMatch === "*" && objects.has(key)) return null;
      const body = text instanceof Uint8Array ? text : String(text);
      objects.set(key, { text: String(text), body, size: body.length, customMetadata: { ...(options.customMetadata || {}) } });
      return { key, size: body.length };
    },
    async head(key) {
      const o = objects.get(key);
      return o ? { key, size: o.size } : null;
    },
    async get(key) {
      const o = objects.get(key);
      return o ? { text: async () => o.text, body: o.body, customMetadata: o.customMetadata } : null;
    },
    async list({ prefix = "", cursor, include = [] } = {}) {
      const keys = [...objects.keys()].filter((k) => k.startsWith(prefix) && (!cursor || k > cursor)).sort();
      const shown = keys.slice(0, LIST_PAGE);
      const truncated = keys.length > LIST_PAGE;
      return {
        objects: shown.map((key) => (include.includes("customMetadata") ? { key, size: objects.get(key).size, customMetadata: objects.get(key).customMetadata } : { key, size: objects.get(key).size })),
        truncated,
        cursor: truncated ? shown[shown.length - 1] : undefined,
      };
    },
    async delete(keys) {
      if (bucket.failDeletes > 0) {
        bucket.failDeletes -= 1;
        throw new Error("bucket unavailable");
      }
      for (const key of [].concat(keys)) objects.delete(key);
    },
  };
  return bucket;
}

export function setup(root) {
  const db = migrated(root);
  return { db, env: { DB: d1(db), BUCKET: r2() } };
}

export const inbox = (db) => db.prepare("SELECT id FROM labels WHERE role = 'inbox'").get().id;

export function fileItem(db, uid, label = inbox(db)) {
  const { id } = db
    .prepare(
      `INSERT INTO items (client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title,
         reporter_email, reporter_name, reporter_json, context_json, marks_json, search_text, activity_at, public_activity_at,
         created_at, updated_at)
       VALUES (?, 'bug', ?, 1, ?, '', 'example.com', 'https://example.com/', '/', 'Home', 'ada@example.com',
         'Ada Lovelace', '{}', '{}', '[]', ?, ?, ?, ?, ?) RETURNING id`,
    )
    .get(uid, label, `Item ${uid}`, uid, AT, AT, AT, AT);
  db.prepare("INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at) VALUES (?, 'ada@example.com', 'filed', '{}', 0, ?)").run(id, AT);
  return id;
}

export function comment(db, item, uid) {
  return db
    .prepare(
      `INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, created_at)
       VALUES (?, ?, 'grace@example.com', 'Grace Hopper', 0, 'Seen it too.', 0, ?) RETURNING id`,
    )
    .get(item, uid, AT).id;
}

export function deleteItem(db, id) {
  for (const table of ["events", "comments", "board_positions"]) db.prepare(`DELETE FROM ${table} WHERE item_id = ?`).run(id);
  db.prepare("DELETE FROM items WHERE id = ?").run(id);
}


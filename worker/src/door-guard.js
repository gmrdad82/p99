import { derived, encoder, hex } from "./bytes.js";
import { Failure } from "./kit.js";

export const SHUT_KEY = "shut";
export const SHUT = "shut";
export const SHUT_SAID = "the owner has switched this off for now; the shared board itself works as before";
export const RECORD_DAYS = 90;
export const RECORD_SHOWN = 200;
export const RECORD_KINDS = Object.freeze(["signed_in", "signed_out", "sign_in_ended", "space_linked", "space_unlinked", "space_lapsed", "connection_made", "connection_ended", "shut", "opened", "restored"]);
const MAX_WHAT = 80;
const DAY_MS = 24 * 60 * 60 * 1000;

export async function shutSince(DB) {
  const row = await DB.prepare("SELECT updated_at FROM settings WHERE key = ?1").bind(SHUT_KEY).first();
  return row ? row.updated_at : null;
}

export async function openOnly(DB) {
  if ((await shutSince(DB)) !== null) throw new Failure(503, SHUT_SAID, SHUT);
}

export async function markOf(env, email) {
  const key = await derived(env, "p99-store-record", { name: "HMAC", hash: "SHA-256" }, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(email))).slice(0, 12);
}

export function recorded(DB, now, kind, who = null, what = null) {
  if (!RECORD_KINDS.includes(kind)) throw new Error(`the record has no kind ${kind}`);
  return DB.prepare("INSERT INTO door_record (at, kind, who, what) VALUES (?1, ?2, ?3, ?4)").bind(now, kind, who, what === null ? null : String(what).slice(0, MAX_WHAT));
}

export function oldRecord(DB, nowMs) {
  return DB.prepare("DELETE FROM door_record WHERE at <= ?1").bind(new Date(nowMs - RECORD_DAYS * DAY_MS).toISOString());
}

export async function guardView(env, now, email = null) {
  const who = email === null ? null : await markOf(env, email);
  const [since, rows, open] = await Promise.all([
    shutSince(env.DB),
    (who === null
      ? env.DB.prepare("SELECT at, kind, who, what FROM door_record ORDER BY id DESC LIMIT ?1").bind(RECORD_SHOWN)
      : env.DB.prepare("SELECT at, kind, who, what FROM door_record WHERE who = ?2 ORDER BY id DESC LIMIT ?1").bind(RECORD_SHOWN, who)
    ).all(),
    env.DB.prepare("SELECT count(*) AS n FROM door_sessions WHERE expires_at > ?1").bind(now).first(),
  ]);
  return { shut: since !== null, since, sign_ins: open.n, record: rows.results };
}

export async function setShut(env, shut, now) {
  const was = (await shutSince(env.DB)) !== null;
  if (was === shut) return;
  await env.DB.batch([
    shut
      ? env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, '1', ?2) ON CONFLICT (key) DO NOTHING").bind(SHUT_KEY, now)
      : env.DB.prepare("DELETE FROM settings WHERE key = ?1").bind(SHUT_KEY),
    recorded(env.DB, now, shut ? "shut" : "opened"),
  ]);
}

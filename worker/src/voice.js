import { K } from "./kit.js";

export const MAX_VOICE_MS = 300_000;
export const MAX_VOICE_BYTES = 5 * 1024 * 1024;
export const VOICE_TYPES = ["audio/mp4", "audio/ogg"];
const OVERRUN_MS = 1000;
const HELD = "stored_at IS NULL AND stored_token IS NOT NULL";
const MINE = `item_id = ?1 AND lower(actor_email) = lower(?3) AND ${HELD}`;
const RULE = "voice must name its file and its length in ms, up to five minutes";
export const VOICE_GONE = "the sound of this voice note isn't ready on this card any more, so nothing was said: send it again";

export function voiceLabel(ms) {
  const seconds = Math.max(1, Math.round(ms / 1000));
  return `Voice note, ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

export function voiceAsked(raw) {
  if (raw === undefined || raw === null) return null;
  if (!K.isObject(raw) || !K.isUid(raw.file) || !Number.isSafeInteger(raw.ms) || raw.ms < 1) K.fail(400, RULE);
  if (raw.ms > MAX_VOICE_MS + OVERRUN_MS) K.fail(400, "a voice note is five minutes at most");
  return { file: raw.file, ms: Math.min(raw.ms, MAX_VOICE_MS) };
}

export function voiceFile(type, length) {
  if (!VOICE_TYPES.includes(type)) K.fail(400, "a voice note is an .m4a or .ogg sound file");
  if (length > MAX_VOICE_BYTES) K.fail(413, "a voice note may be at most 5 MB");
}

export function voiceShown(files) {
  const file = files.find((f) => f.voice_ms);
  return file ? { voice: true, voice_seconds: Math.max(1, Math.round(file.voice_ms / 1000)), voice_file: file.id } : {};
}

export function voiceGuard(c, row, voice) {
  return { sql: `EXISTS (SELECT 1 FROM attachments WHERE client_uid = ?11 AND item_id = ?1 AND lower(actor_email) = lower(?3) AND ${HELD})`, binds: [voice.file] };
}

export function voiceReady(c, row, voice) {
  return c.env.DB.prepare(`SELECT id FROM attachments WHERE client_uid = ?2 AND ${MINE}`).bind(row.id, voice.file, c.actor.email);
}

export function voiceStatements(c, row, uid, voice) {
  const { DB } = c.env;
  return [
    DB.prepare("UPDATE attachments SET comment_id = (SELECT id FROM comments WHERE client_uid = ?2), stored_at = ?3, voice_ms = ?4 WHERE client_uid = ?1").bind(voice.file, uid, c.now, voice.ms),
    DB.prepare("UPDATE items SET attachment_count = attachment_count + 1, public_attachment_count = public_attachment_count + 1 WHERE id = ?1").bind(row.id),
  ];
}

export function voicesStatement(DB, itemId) {
  return DB.prepare("SELECT id, comment_id, voice_ms FROM attachments WHERE item_id = ?1 AND voice_ms IS NOT NULL AND stored_at IS NOT NULL").bind(itemId);
}

import { K } from "./kit.js";
import { ownReach } from "./grants.js";
import { SPACE_BACKUP, backupsView, isDate, restoreRun } from "./backup.js";
import { storeCall } from "./profiles.js";
import { SIGN_SETTING } from "./link.js";
import { TOOK_PART_SQL } from "./took-part.js";

export const WHOLE_OWNER = "only an Owner of the whole space sees the backups";
export const SPACE_KEY_ONLY = "restoring a backup needs the space's key: run p99 restore where p99 setup ran";
export const GUARD_KEY_ONLY = "the shared board's switch and record need the space's key: run p99 shared where p99 setup ran";

const field = (name) => `json_extract(value, '$."${name}"')`;

const SPACE_RESTORE = {
  ...SPACE_BACKUP,
  lists: "p99 backups",
  again: "p99 restore",
  fail: (status, message) => K.fail(status, message),
  keep: async (DB, now) => ({
    sessions: (await DB.prepare("SELECT * FROM app_sessions WHERE expires_at > ?1").bind(now).all()).results,
    signer: (await DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(SIGN_SETTING).first())?.value ?? null,
  }),
  wipe: (DB) => [DB.prepare("DELETE FROM app_sessions"), DB.prepare("DELETE FROM connections")],
  finish: (DB, state) => [
    DB.prepare("DELETE FROM settings WHERE key = ?1").bind(SIGN_SETTING),
    DB.prepare("INSERT INTO settings (key, value, updated_at) SELECT ?1, ?2, ?3 WHERE ?2 IS NOT NULL").bind(SIGN_SETTING, state.signer ?? null, state.at),
    DB.prepare(`UPDATE items SET people = ${TOOK_PART_SQL}`),
    DB.prepare(
      `UPDATE items SET duplicate_of = f.target
       FROM (SELECT json_extract(value, '$[0]') AS id, json_extract(value, '$[1]') AS target FROM json_each(?1)) f
       WHERE items.id = f.id AND f.target IN (SELECT id FROM items)`,
    ).bind(JSON.stringify(state.forward)),
    DB.prepare(
      `INSERT OR IGNORE INTO app_sessions (token_hash, code_id, created_at, expires_at)
       SELECT ${field("token_hash")}, ${field("code_id")}, ${field("created_at")}, ${field("expires_at")} FROM json_each(?1)
       WHERE ${field("code_id")} IN (SELECT id FROM codes WHERE revoked_at IS NULL)`,
    ).bind(JSON.stringify(state.sessions ?? [])),
  ],
  after: () => {
    K.forgetCodes();
    K.forgetDirectory();
  },
};

export function restoreStep(env, date, nowDate = new Date()) {
  return restoreRun(env, date, nowDate, SPACE_RESTORE);
}

function wholeOwner(c) {
  if (!ownReach(c).all) K.fail(403, WHOLE_OWNER);
}

async function askedDate(c) {
  wholeOwner(c);
  if (c.browser || c.keyId !== "p99") K.fail(403, SPACE_KEY_ONLY);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const other = Object.keys(body).filter((k) => k !== "date");
  if (other.length > 0) K.fail(400, `only date is sent here, not ${other.join(", ")}`);
  if (!isDate(body.date)) K.fail(400, "date must be YYYY-MM-DD");
  return body.date;
}

async function getBackups(c) {
  K.requireEmptyBody(c);
  wholeOwner(c);
  return K.json(200, await backupsView(c.env));
}

async function postRestore(c) {
  const date = await askedDate(c);
  return K.json(200, { restore: await restoreStep(c.env, date, new Date(c.now)) });
}

async function getStoreBackups(c) {
  K.requireEmptyBody(c);
  wholeOwner(c);
  return K.json(200, await storeCall(c.env, "GET", "/backups"));
}

async function postStoreRestore(c) {
  const date = await askedDate(c);
  return K.json(200, await storeCall(c.env, "POST", "/backups/restore", { date }));
}

async function postGuard(c) {
  wholeOwner(c);
  if (c.browser || c.keyId !== "p99") K.fail(403, GUARD_KEY_ONLY);
  return K.json(200, await storeCall(c.env, "POST", "/guard", await K.readJson(c, K.MAX_JSON_BYTES)));
}

export const SIGNED_BACKUP_ROUTES = [
  ["POST", /^\/shared$/, postGuard],
  ["GET", /^\/backups$/, getBackups],
  ["POST", /^\/backups\/restore$/, postRestore],
  ["GET", /^\/backups\/store$/, getStoreBackups],
  ["POST", /^\/backups\/store\/restore$/, postStoreRestore],
];

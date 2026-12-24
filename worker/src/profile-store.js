import { STORE_BACKUP, backupStep, backupsView, isDate, restoreHolds, restoreRecord, restoreRun } from "./backup.js";
import { forgetConnections, leftSpace, sweepConnections } from "./connector-spaces.js";
import { doorId, forgotHash } from "./door-id.js";
import { base64Url, memberMessage, randomToken, same, sha256Hex } from "./bytes.js";
import { guardView, oldRecord, recorded, setShut } from "./door-guard.js";
import { oldCodes } from "./door-codes.js";
import { oldKnown } from "./door-signins.js";
import { LINK_PATH, linkStore, mendLinks, sweepLinks } from "./link-store.js";
import { PUSH_PATH, linkPush } from "./link-push.js";
import { Failure, emailOf as normalEmail, fail, isUniqueViolation, json, readBody, storeBody } from "./kit.js";
import { prefsMerged, prefsOf, prefsProblem } from "./prefs.js";
import { MAX_NAME_CHARS, NAME_RULE, taken, usernameProblem } from "./usernames.js";

export const MAX_AVATAR_BYTES = 256 * 1024;
const PICTURE_RULE = "an avatar is at most 256 KB";
const MAX_JSON_BYTES = 512 * 1024;
const MAX_READ = 2000;
const ASK_MS = 2500;
const HOP_MS = 60 * 1000;
const NO_TICKET = "no such ticket";
const FORGOTTEN = "this person deleted their profile";
export const BARE_RANK = 1000000;
const SPARE_DIGITS = 8;
const SPARE_TRIES = 20;
const unseated = (who) => `NOT EXISTS (SELECT 1 FROM seats z WHERE z.email = ${who}) AND NOT EXISTS (SELECT 1 FROM link_seats y WHERE y.email = ${who} AND y.state = 'accepted')`;
const UNSEATED = unseated("?1");
const UNINVITED = `${UNSEATED} AND NOT EXISTS (SELECT 1 FROM link_seats x WHERE x.email = ?1 AND x.state = 'pending')`;
const NO_PROFILE = "NOT EXISTS (SELECT 1 FROM profiles w WHERE w.email = ?1)";
let signing = { jwk: "", key: null };
export const ONLY_HOLDER = "only the space that holds the profile store may do this";
const TYPES = {
  "image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  "image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  "image/webp": (b) => String.fromCharCode(...b.subarray(0, 4)) === "RIFF" && String.fromCharCode(...b.subarray(8, 12)) === "WEBP",
};

function emailOf(raw) {
  return normalEmail(raw) ?? fail(400, "give an e-mail");
}

function nameOf(raw, empty = false) {
  const name = typeof raw === "string" ? raw.replace(/[\u0000-\u001f\u007f]/g, "").trim() : "";
  if ((name.length < 1 && !empty) || [...name].length > MAX_NAME_CHARS) fail(400, NAME_RULE);
  return name;
}

async function spaceOf(request, env) {
  const slug = request.headers.get("x-p99-space") || "";
  const key = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const row = slug && key ? await env.DB.prepare("SELECT slug, key_hash, rank FROM spaces WHERE slug = ?1").bind(slug).first() : null;
  if (!row || !same(row.key_hash, await sha256Hex(key))) fail(401, "unknown space or key");
  return row;
}

function shown(row) {
  return { email: row.email, name: row.name, username: row.username, avatar: row.avatar ? row.avatar.slice(row.avatar.lastIndexOf("/") + 1) : null, prefs: prefsOf(row.prefs) };
}

export async function keepPrefs(env, email, asked, now) {
  const problem = prefsProblem(asked);
  if (problem) fail(400, problem);
  const was = await env.DB.prepare("SELECT value FROM prefs WHERE email = ?1").bind(email).first();
  const next = prefsMerged(was && was.value, asked);
  await env.DB.prepare("INSERT INTO prefs (email, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (email) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(email, JSON.stringify(next), now)
    .run();
  return next;
}

async function seated(env, space, email) {
  const row = await env.DB.prepare("SELECT p.*, f.value AS prefs FROM profiles p JOIN seats s ON s.email = p.email AND s.space = ?1 LEFT JOIN prefs f ON f.email = p.email WHERE p.email = ?2").bind(space.slug, email).first();
  if (!row) fail(404, "no such person");
  return row;
}

async function profile(env, email) {
  return env.DB.prepare("SELECT p.rowid AS id, p.*, f.value AS prefs FROM profiles p LEFT JOIN prefs f ON f.email = p.email WHERE p.email = ?1").bind(email).first();
}

async function pictureOf(request) {
  try {
    return await readBody(request, MAX_AVATAR_BYTES);
  } catch (error) {
    if (error && error.status === 413) fail(413, PICTURE_RULE);
    throw error;
  }
}

function image(type, bytes) {
  if (!TYPES[type]) fail(400, "an avatar is a PNG, JPEG or WebP image");
  if (bytes.length === 0) fail(400, "the image is empty");
  if (bytes.length > MAX_AVATAR_BYTES) fail(413, PICTURE_RULE);
  if (!TYPES[type](bytes)) fail(400, `the content does not look like ${type}`);
}

async function signer(env) {
  const jwk = typeof env.SIGN_KEY === "string" ? env.SIGN_KEY : "";
  if (!jwk) return null;
  if (signing.jwk !== jwk) signing = { jwk, key: await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "Ed25519" }, false, ["sign"]) };
  return signing.key;
}

async function asked(env, ask, sent) {
  try {
    const key = await signer(env);
    if (!key) return null;
    const body = JSON.stringify({ ...sent, space: ask.slug });
    const time = String(Math.floor(Date.now() / 1000));
    const signature = base64Url(await crypto.subtle.sign("Ed25519", key, memberMessage(time, body)));
    const request = new Request(ask.url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-p99-time": time, "x-p99-sign": signature },
      body,
      signal: AbortSignal.timeout(ASK_MS),
    });
    const response = await (env.ASK ? env.ASK.fetch(request) : fetch(request));
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

export async function memberOf(env, ask, email, signedIn = false) {
  const answer = await asked(env, ask, signedIn ? { email, signedIn } : { email });
  return answer && typeof answer.member === "boolean" ? answer.member : null;
}

async function codeIn(env, ask, code) {
  const answer = await asked(env, ask, { code });
  return answer && answer.code === true;
}

async function announce(env, email, ctx, skip = null) {
  const job = env.DB.prepare("SELECT a.slug, a.url FROM member_checks a WHERE a.slug IS NOT ?2 AND EXISTS (SELECT 1 FROM seats s WHERE s.space = a.slug AND s.email = ?1)")
    .bind(email, skip)
    .all()
    .then(({ results }) => Promise.all(results.map((ask) => asked(env, ask, { email, changed: true }))));
  if (ctx) ctx.waitUntil(job.catch(() => {}));
  else await job;
}

async function proven(env, space, email, signedIn = false) {
  const ask = await env.DB.prepare("SELECT slug, url FROM member_checks WHERE slug = ?1").bind(space.slug).first();
  if (!ask) fail(403, "this space has no member check yet; deploy it again");
  const member = await memberOf(env, ask, email, signedIn);
  if (member === null) fail(503, "the space doesn't answer its member check");
  if (!member) fail(404, "no such person");
}

async function dropOrphan(env, row) {
  const gone = await env.DB.batch(["profiles", "prefs", "set_up", "door_devices", "door_device_proofs"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE email = ?1 AND ${UNSEATED}`).bind(row.email)));
  if (Number(gone[0].meta?.changes ?? 0) === 0) return;
  await forgetConnections(env, row.email);
  if (row.avatar) await env.BUCKET.delete(row.avatar);
}

async function dropOrphans(env, emails = null) {
  const only = Array.isArray(emails) ? "profiles.email IN (SELECT value FROM json_each(?1)) AND " : "";
  const found = env.DB.prepare(`SELECT email, avatar FROM profiles WHERE ${only}${unseated("profiles.email")}`);
  const { results } = await (only ? found.bind(JSON.stringify(emails)) : found).all();
  for (const row of results) await dropOrphan(env, row);
}

function usernameOf(email) {
  const local = email.split("@")[0].split("+")[0].normalize("NFKD").toLowerCase().replace(/[^a-z0-9._-]/g, "").slice(0, 30).replace(/^[._-]+|[._-]+$/g, "");
  return usernameProblem(local).username ?? "member";
}

async function seeded(env, email, name, wanted, rank, now) {
  for (let n = 1; n < 100; n++) {
    const username = n === 1 ? wanted : `${wanted.slice(0, 27)}${n}`;
    try {
      await env.DB.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(email, name, username, rank, now).run();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const row = await profile(env, email);
      if (row) return { row, wins: false };
      continue;
    }
    return { row: await profile(env, email), wins: true };
  }
  for (let n = 0; n < SPARE_TRIES; n++) {
    const digits = Array.from(crypto.getRandomValues(new Uint8Array(SPARE_DIGITS)), (b) => String(b % 10)).join("");
    try {
      await env.DB.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(email, name, `${wanted.slice(0, 30 - SPARE_DIGITS)}${digits}`, rank, now).run();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      const row = await profile(env, email);
      if (row) return { row, wins: false };
      continue;
    }
    return { row: await profile(env, email), wins: true };
  }
  return { row: null, wins: false };
}

async function storeAvatar(env, row, type, bytes) {
  image(type, bytes);
  const key = `avatars/${row.id}/${(await sha256Hex(bytes)).slice(0, 16)}`;
  await env.BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
  await env.DB.prepare("UPDATE profiles SET avatar = ?2 WHERE email = ?1").bind(row.email, key).run();
  if (row.avatar && row.avatar !== key) await env.BUCKET.delete(row.avatar);
}

async function read(env, space, request) {
  const { emails, all } = await storeBody(request, MAX_JSON_BYTES);
  if (!Array.isArray(emails) || emails.length > MAX_READ) fail(400, `give up to ${MAX_READ} emails`);
  const asked = [...new Set(emails.map(emailOf))];
  if (all === true) {
    const gone = await env.DB.prepare("DELETE FROM seats WHERE space = ?1 AND email NOT IN (SELECT value FROM json_each(?2))").bind(space.slug, JSON.stringify(asked)).run();
    if (Number(gone.meta?.changes ?? 0) > 0) await dropOrphans(env);
  }
  const { results } = await env.DB.prepare(
    "SELECT p.*, f.value AS prefs FROM profiles p JOIN seats s ON s.email = p.email AND s.space = ?1 LEFT JOIN prefs f ON f.email = p.email WHERE p.email IN (SELECT value FROM json_each(?2))",
  )
    .bind(space.slug, JSON.stringify(asked))
    .all();
  const found = new Set(results.map((r) => r.email));
  const missing = asked.filter((email) => !found.has(email));
  return json(200, { profiles: results.map(shown), forgotten: await forgottenOf(env, missing) });
}

async function forgottenOf(env, emails) {
  if (emails.length === 0) return [];
  const hashes = new Map(await Promise.all(emails.map(async (email) => [await forgotHash(env, email), email])));
  const { results } = await env.DB.prepare("SELECT hash FROM forgotten WHERE hash IN (SELECT value FROM json_each(?1))").bind(JSON.stringify([...hashes.keys()])).all();
  return results.map((r) => hashes.get(r.hash));
}

async function claim(env, space, request, now) {
  const given = await storeBody(request, MAX_JSON_BYTES);
  const email = emailOf(given.email);
  const name = nameOf(given.name, true);
  await proven(env, space, email);
  const tomb = await forgotHash(env, email);
  if (given.again === true) await env.DB.prepare("DELETE FROM forgotten WHERE hash = ?1").bind(tomb).run();
  else if (await env.DB.prepare("SELECT 1 FROM forgotten WHERE hash = ?1").bind(tomb).first()) fail(410, FORGOTTEN);
  const wanted = usernameProblem(given.username).username ?? "member";
  let row = await profile(env, email);
  let wins = false;
  if (!row) {
    ({ row, wins } = await seeded(env, email, name, wanted, space.rank, now));
    if (!row) fail(409, taken(wanted));
  } else if (row.source_rank !== null && space.rank < row.source_rank) {
    wins = true;
    await env.DB.prepare("UPDATE profiles SET name = CASE WHEN ?2 = '' THEN name ELSE ?2 END, source_rank = ?3, updated_at = ?4 WHERE email = ?1")
      .bind(email, name, space.rank, now)
      .run();
    try {
      await env.DB.prepare("UPDATE profiles SET username = ?2 WHERE email = ?1").bind(email, wanted).run();
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
    }
    row = await profile(env, email);
  }
  if (wins && given.avatar && typeof given.avatar.data === "string") {
    let bytes;
    try {
      bytes = Uint8Array.from(atob(given.avatar.data), (ch) => ch.charCodeAt(0));
    } catch {
      fail(400, "the avatar is not base64");
    }
    await storeAvatar(env, row, given.avatar.type, bytes);
    row = await profile(env, email);
  }
  await env.DB.prepare("INSERT OR IGNORE INTO seats (space, email) VALUES (?1, ?2)").bind(space.slug, email).run();
  return json(200, { profile: shown(row) });
}

async function set(env, space, request, now, ctx) {
  const given = await storeBody(request, MAX_JSON_BYTES);
  const email = emailOf(given.email);
  const other = Object.keys(given).filter((k) => !["email", "name", "username", "prefs"].includes(k));
  if (other.length > 0) fail(400, `only name, username and prefs change here, not ${other.join(", ")}`);
  if (given.prefs !== undefined && (!given.prefs || typeof given.prefs !== "object" || Array.isArray(given.prefs))) fail(400, "prefs is an object");
  await seated(env, space, email);
  if (given.prefs !== undefined) await keepPrefs(env, email, given.prefs, now);
  const profile = await renamed(env, email, given, now);
  await announce(env, email, ctx, space.slug);
  return json(200, { profile });
}

async function renamed(env, email, given, now) {
  if (given.name === undefined && given.username === undefined) return shown(await profile(env, email));
  const name = given.name === undefined ? null : nameOf(given.name);
  let username = null;
  if (given.username !== undefined) {
    const checked = usernameProblem(given.username);
    if (checked.problem) fail(400, checked.problem);
    username = checked.username;
  }
  try {
    await env.DB.prepare(
      "UPDATE profiles SET name = coalesce(?2, name), username = coalesce(?3, username), source_rank = NULL, updated_at = ?4 WHERE email = ?1",
    )
      .bind(email, name, username, now)
      .run();
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    fail(409, taken(username));
  }
  return shown(await profile(env, email));
}

async function held(env, email) {
  const row = await profile(env, email);
  if (!row) fail(404, "your profile isn't ready yet; try again in a minute");
  return row;
}

export const OWN = {
  left: leftSpace,
  read: async (env, email) => {
    const row = await held(env, email);
    return { profile: { ...shown(row), chosen: row.source_rank === null } };
  },
  write: async (env, email, given, now, ctx) => {
    const other = Object.keys(given).filter((k) => !["name", "username"].includes(k));
    if (other.length > 0) fail(400, `only name and username change here, not ${other.join(", ")}`);
    if (given.name === undefined && given.username === undefined) fail(400, "give name or username");
    await held(env, email);
    const out = { profile: await renamed(env, email, given, now) };
    await announce(env, email, ctx);
    return out;
  },
  put: async (env, email, request, now, ctx) => {
    const row = await held(env, email);
    const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    await storeAvatar(env, row, type, await pictureOf(request));
    await env.DB.prepare("UPDATE profiles SET source_rank = NULL, updated_at = ?2 WHERE email = ?1").bind(email, now).run();
    await announce(env, email, ctx);
    return { profile: shown(await profile(env, email)) };
  },
  drop: async (env, email, now, ctx) => {
    const row = await held(env, email);
    await env.DB.prepare("UPDATE profiles SET avatar = NULL, source_rank = NULL, updated_at = ?2 WHERE email = ?1").bind(email, now).run();
    if (row.avatar) await env.BUCKET.delete(row.avatar);
    await announce(env, email, ctx);
    return { profile: shown(await profile(env, email)) };
  },
  bare: async (env, email, now) => {
    if (await profile(env, email)) return true;
    return (await seeded(env, email, "", usernameOf(email), BARE_RANK, now)).row !== null;
  },
  unseated: async (env, email, alone) => {
    await env.DB.batch(["door_devices", "door_device_proofs"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE email = ?1 AND ${UNSEATED}`).bind(email)));
    const row = await env.DB.prepare(`SELECT email, avatar FROM profiles WHERE email = ?1 AND ${UNSEATED}`).bind(email).first();
    if (row) return dropOrphan(env, row);
    const loose = await env.DB.prepare(`SELECT 1 AS held FROM (SELECT email FROM prefs UNION SELECT email FROM set_up) WHERE email = ?1 AND ${NO_PROFILE} AND ${UNINVITED}`).bind(email).first();
    if (!loose || !(await alone())) return;
    await env.DB.batch(["prefs", "set_up"].map((table) => env.DB.prepare(`DELETE FROM ${table} WHERE email = ?1 AND ${NO_PROFILE} AND ${UNINVITED}`).bind(email)));
  },
  face: async (env, email) => {
    const row = await held(env, email);
    const object = row.avatar ? await env.BUCKET.get(row.avatar) : null;
    if (!object) fail(404, "no such avatar");
    return new Response(object.body, { status: 200, headers: { "content-type": object.httpMetadata?.contentType || "application/octet-stream", "cache-control": "private, no-cache", "x-content-type-options": "nosniff" } });
  },
};

async function putAvatar(env, space, request, now, ctx) {
  const email = emailOf(request.headers.get("x-p99-email"));
  await seated(env, space, email);
  const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  const bytes = await pictureOf(request);
  await storeAvatar(env, await profile(env, email), type, bytes);
  await env.DB.prepare("UPDATE profiles SET source_rank = NULL, updated_at = ?2 WHERE email = ?1").bind(email, now).run();
  await announce(env, email, ctx, space.slug);
  return json(200, { profile: shown(await profile(env, email)) });
}

async function deleteAvatar(env, space, request, now, ctx) {
  const email = emailOf(request.headers.get("x-p99-email"));
  const row = await seated(env, space, email);
  await env.DB.prepare("UPDATE profiles SET avatar = NULL, source_rank = NULL, updated_at = ?2 WHERE email = ?1").bind(email, now).run();
  if (row.avatar) await env.BUCKET.delete(row.avatar);
  await announce(env, email, ctx, space.slug);
  return json(200, { profile: shown(await profile(env, email)) });
}

async function readAvatar(env, space, request) {
  const row = await seated(env, space, emailOf((await storeBody(request, MAX_JSON_BYTES)).email));
  const object = row.avatar ? await env.BUCKET.get(row.avatar) : null;
  if (!object) fail(404, "no such avatar");
  return new Response(object.body, { status: 200, headers: { "content-type": object.httpMetadata?.contentType || "application/octet-stream" } });
}

async function seats(env, space, request) {
  const email = emailOf((await storeBody(request, MAX_JSON_BYTES)).email);
  await proven(env, space, email);
  const { results } = await env.DB.prepare("SELECT slug, url FROM member_checks WHERE slug <> ?1 ORDER BY slug").bind(space.slug).all();
  const answers = await Promise.all(results.map((ask) => memberOf(env, ask, email)));
  return json(200, { spaces: results.filter((_, i) => answers[i] === true).map((r) => r.slug) });
}

async function setUp(env, space, request, now) {
  const given = await storeBody(request, MAX_JSON_BYTES);
  const email = emailOf(given.email);
  await proven(env, space, email);
  if (given.mark === true) await env.DB.prepare("INSERT INTO set_up (email, at) VALUES (?1, ?2) ON CONFLICT (email) DO NOTHING").bind(email, now).run();
  const row = await env.DB.prepare("SELECT 1 AS held FROM set_up WHERE email = ?1").bind(email).first();
  return json(200, { set_up: Boolean(row) });
}

async function leave(env, space, request) {
  const email = emailOf((await storeBody(request, MAX_JSON_BYTES)).email);
  const gone = await env.DB.prepare("DELETE FROM seats WHERE space = ?1 AND email = ?2").bind(space.slug, email).run();
  if (Number(gone.meta?.changes ?? 0) > 0) await dropOrphans(env);
  return json(200, { left: true });
}

function hostOf(raw) {
  let host = "";
  try {
    host = new URL(String(raw)).hostname.toLowerCase();
  } catch {}
  if (!host || host.length > 253) fail(400, "give the address of the space");
  return host;
}

async function ticket(env, space, request, now) {
  const given = await storeBody(request, MAX_JSON_BYTES);
  const email = emailOf(given.email);
  const host = hostOf(given.to);
  await seated(env, space, email);
  await proven(env, space, email, true);
  const value = randomToken();
  const expires = new Date(Date.parse(now) + HOP_MS).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM hops WHERE expires_at <= ?1").bind(now),
    env.DB.prepare("INSERT INTO hops (hash, email, host, expires_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha256Hex(value), email, host, expires),
  ]);
  return json(201, { ticket: value, expires_at: expires });
}

async function redeem(env, space, request, now) {
  const given = await storeBody(request, MAX_JSON_BYTES);
  const value = typeof given.ticket === "string" && /^[A-Za-z0-9_-]{43}$/.test(given.ticket) ? given.ticket : fail(404, NO_TICKET);
  const host = hostOf(given.at);
  const row = await env.DB.prepare("DELETE FROM hops WHERE hash = ?1 RETURNING email, host, expires_at").bind(await sha256Hex(value)).first();
  if (!row || row.expires_at <= now || row.host !== host) fail(404, NO_TICKET);
  return json(200, { email: row.email });
}

async function declinedNow(DB) {
  return { declined: (await DB.prepare("SELECT handle, email FROM link_seats WHERE state = 'declined'").all()).results };
}

const STORE_RESTORE = { ...STORE_BACKUP, lists: "p99 backups --store", again: "p99 restore --store", fail, keep: declinedNow, finish: (DB, state) => [...mendLinks(DB, state.at, state.declined ?? []), recorded(DB, state.at, "restored", null, state.date)] };

function holder(env, space) {
  if (!env.HOLDER || space.slug !== env.HOLDER) fail(403, ONLY_HOLDER);
}

async function backups(env, space) {
  holder(env, space);
  return json(200, await backupsView(env));
}

async function restore(env, space, request, now) {
  holder(env, space);
  const given = await storeBody(request, MAX_JSON_BYTES);
  const other = Object.keys(given).filter((k) => k !== "date");
  if (other.length > 0) fail(400, `only date is sent here, not ${other.join(", ")}`);
  if (!isDate(given.date)) fail(400, "date must be YYYY-MM-DD");
  return json(200, { restore: await restoreRun(env, given.date, new Date(now), STORE_RESTORE) });
}

async function guard(env, space, request, now) {
  holder(env, space);
  const given = await storeBody(request, 4096);
  const other = Object.keys(given).filter((k) => !["shut", "email"].includes(k));
  if (other.length > 0) fail(400, `only shut and email are sent here, not ${other.join(", ")}`);
  if (given.shut !== undefined && typeof given.shut !== "boolean") fail(400, "shut is true or false");
  const email = given.email === undefined ? null : emailOf(given.email);
  if (given.shut !== undefined) await setShut(env, given.shut, now);
  return json(200, await guardView(env, now, email));
}

async function sweep(env, nowDate) {
  await env.DB.batch([...oldCodes(env.DB, nowDate.toISOString()), oldRecord(env.DB, nowDate.getTime()), oldKnown(env.DB, nowDate.getTime())]);
  if (restoreHolds(await restoreRecord(env.DB), nowDate)) return;
  await env.DB.prepare("DELETE FROM door_device_proofs WHERE expires_at <= ?1").bind(nowDate.toISOString()).run();
  await sweepConnections(env, nowDate).catch((error) => console.error(error && error.stack ? error.stack : String(error)));
  const lapsed = await sweepLinks(env, nowDate.toISOString());
  if (lapsed > 0) {
    console.log(`links lapsed: ${lapsed}`);
    await dropOrphans(env);
  }
}

export function scheduled(event, env, ctx) {
  const nowDate = new Date(event.scheduledTime ?? Date.now());
  const swept = sweep(env, nowDate).catch((error) => console.error(error && error.stack ? error.stack : String(error)));
  ctx.waitUntil(Promise.all([backupStep(env, nowDate, STORE_BACKUP), swept]));
}

export const ROUTES = {
  "GET /backups": backups,
  "POST /backups/restore": restore,
  "POST /guard": guard,
  "POST /ticket": ticket,
  "POST /seats": seats,
  "POST /setup": setUp,
  "POST /redeem": redeem,
  "POST /leave": leave,
  "POST /read": read,
  "POST /claim": claim,
  "POST /set": set,
  "PUT /avatar": putAvatar,
  "DELETE /avatar": deleteAvatar,
  "POST /avatar/read": readAvatar,
};

export const STORE_PATH = "/id/store";

export async function handle(request, env, now = new Date().toISOString(), ctx = null) {
  const url = new URL(request.url);
  if (url.pathname.startsWith("/id/api/")) return doorId(request, env, ctx, Date.parse(now), memberOf, keepPrefs, OWN, codeIn);
  if (url.pathname === PUSH_PATH) return linkPush(request, env, now);
  if (url.pathname.startsWith(`${LINK_PATH}/`)) return linkStore(request, env, now, ctx, (emails = null) => dropOrphans(env, emails));
  const path = url.pathname.startsWith(`${STORE_PATH}/`) ? url.pathname.slice(STORE_PATH.length) : url.pathname;
  if (request.method === "GET" && path === "/health") return json(200, { ok: true, version: env.VERSION || "dev" });
  const route = ROUTES[`${request.method} ${path}`];
  try {
    if (!route) fail(404, "no such route");
    const space = await spaceOf(request, env);
    return await route(env, space, request, now, ctx);
  } catch (error) {
    if (error instanceof Failure) return json(error.status, { error: error.message });
    console.error(error && error.stack ? error.stack : String(error));
    return json(500, { error: "internal error" });
  }
}

export default {
  fetch: (request, env, ctx) => handle(request, env, undefined, ctx),
  scheduled,
};

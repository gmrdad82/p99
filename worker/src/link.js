import { K, boardHandle, doorUrl, emailOf } from "./kit.js";
import { sha256Hex } from "./bytes.js";
import { CAPS } from "./caps.js";
import { spaceNamed } from "./text.js";

export const LINK_WIRE = 1;
export const LINK_SEATS = "/id/link/seats";
export const LINK_PUSH = "/id/link/push";
export const LINK_FRESH_MS = 60 * 1000;
export const LINK_RETRY_MS = 15 * 60 * 1000;
export const NOT_LINKED = "this space is not on the shared sign-in; run p99 spaces link";
const TIMEOUT_MS = 2500;
const SYNC_MS = 10 * 1000;
const SLOT_MS = 15 * 60 * 1000;
const SLOTS = (24 * 60 * 60 * 1000) / SLOT_MS;
const VERSION_RULE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;
const DOWN = "the shared sign-in doesn't answer; try again in a moment";
const SENT_KEY = "link_sent";
export const SIGN_SETTING = "link_sign";
const SIGN_RULE = /^[A-Za-z0-9_-]{43}$/;
const SIGN_HELD_MS = 60 * 1000;
export const ACCEPTED_KEY = "link_accepted";
export const ACCEPTED_FRESH_MS = 15 * 60 * 1000;
export const ACCEPTED_ASKS_PER_DAY = 200;
const DAY_MS = 24 * 60 * 60 * 1000;
const LOCAL_DOOR = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?$/;
const MAX_WHY_CHARS = 200;
export const MAILS_SPENT = "spent";

let lookedAt = -Infinity;
let heldUntil = -Infinity;
let sent = null;
let signer = null;

export function forgetLink() {
  signer = null;
  lookedAt = -Infinity;
  heldUntil = -Infinity;
  sent = null;
}

function keptAccepted(env, value, at) {
  return env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(ACCEPTED_KEY, JSON.stringify(value), new Date(at).toISOString())
    .run();
}

async function keepAccepted(env, list, told, at) {
  if (!Array.isArray(told)) {
    await env.DB.prepare("DELETE FROM settings WHERE key = ?1").bind(ACCEPTED_KEY).run();
    return;
  }
  const mine = new Set(list);
  const emails = [...new Set(told.map(emailOf).filter((email) => email && mine.has(email)))];
  const was = await linkAccepted(env);
  await keptAccepted(env, { at, emails, day: was ? was.day : 0, asks: was ? was.asks : 0, asked: was ? was.asked : 0 }, at);
}

export async function linkAccepted(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(ACCEPTED_KEY).first();
    const kept = row ? JSON.parse(row.value) : null;
    if (!kept || !Array.isArray(kept.emails) || !Number.isFinite(kept.at)) return null;
    const whole = (n) => (Number.isFinite(n) ? n : 0);
    return { at: kept.at, emails: new Set(kept.emails.filter((email) => typeof email === "string")), day: whole(kept.day), asks: whole(kept.asks), asked: whole(kept.asked) };
  } catch {
    return null;
  }
}

export async function acceptedAgain(env, nowMs) {
  const known = await linkAccepted(env);
  if (!known) return null;
  const day = Math.floor(nowMs / DAY_MS);
  const asks = known.day === day ? known.asks : 0;
  if (asks >= ACCEPTED_ASKS_PER_DAY && nowMs - Math.max(known.at, known.asked) < ACCEPTED_FRESH_MS) return known;
  try {
    await keptAccepted(env, { at: known.at, emails: [...known.emails], day, asks: asks + 1, asked: nowMs }, nowMs);
    await syncSeats(env, { at: nowMs });
  } catch (error) {
    kept(error);
  }
  return linkAccepted(env);
}

export function linkDoor(env) {
  const door = doorUrl(env);
  return door && (door.startsWith("https://") || LOCAL_DOOR.test(door)) ? door : null;
}

export function linkOn(env) {
  return env.PROFILES_LINK === "self" && typeof env.LINK_KEY === "string" && env.LINK_KEY.length > 0 && !env.PROFILES_KEY && linkDoor(env) !== null;
}

export function sharedLink(env) {
  const handle = boardHandle(env);
  const door = linkDoor(env);
  if (!handle || !door) return null;
  if (env.PROFILES_KEY) return env.PROFILES_SIGN_PUBLIC ? { handle, door, key: env.PROFILES_KEY, publicKey: env.PROFILES_SIGN_PUBLIC } : null;
  return linkOn(env) ? { handle, door, key: env.LINK_KEY } : null;
}

export async function linkMark(link) {
  if (!link) return "";
  return link.publicKey ? link.door : sha256Hex(link.key);
}

export async function doorSigner(env, link) {
  if (link.publicKey) return link.publicKey;
  if (signer?.key === link.key && signer.until > Date.now()) return signer.sign;
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(SIGN_SETTING).first();
  const sign = SIGN_RULE.test(row?.value ?? "") ? row.value : null;
  signer = sign ? { key: link.key, sign, until: Date.now() + SIGN_HELD_MS } : null;
  return sign;
}

async function keepSigner(env, sign) {
  if (typeof sign !== "string" || !SIGN_RULE.test(sign)) return;
  await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at WHERE value IS NOT excluded.value")
    .bind(SIGN_SETTING, sign, new Date().toISOString())
    .run();
  signer = { key: env.LINK_KEY, sign, until: Date.now() + SIGN_HELD_MS };
}

export async function linkProof(request, env) {
  const handle = boardHandle(env);
  if (request.method !== "GET" || !linkOn(env) || !handle) return K.json(404, { error: "no such route" });
  return K.json(200, { handle, key_hash: await sha256Hex(env.LINK_KEY) });
}

export async function seatList(env) {
  const { results } = await env.DB.prepare("SELECT lower(email) AS email FROM codes WHERE revoked_at IS NULL ORDER BY id").all();
  const emails = new Set();
  for (const raw of [...K.managersOf(env), ...results.map((r) => r.email)]) {
    const email = emailOf(raw);
    if (email && !email.endsWith(".invalid")) emails.add(email);
  }
  return [...emails].slice(0, CAPS.seats);
}

function versionOf(env) {
  return typeof env.VERSION === "string" && VERSION_RULE.test(env.VERSION) ? env.VERSION : undefined;
}

async function stampOf(env, emails) {
  return sha256Hex(JSON.stringify([[...emails].sort(), named(env) ?? null, versionOf(env) ?? null, boardHandle(env), linkDoor(env), await sha256Hex(env.LINK_KEY)]));
}

async function remembered(env) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(SENT_KEY).first();
  return row ? row.value : null;
}

async function remember(env, stamp) {
  await env.DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(SENT_KEY, stamp, new Date().toISOString())
    .run();
}

function named(env) {
  const name = (spaceNamed(env.SPACE_NAME) || "").replace(/\p{C}/gu, "").replace(/\s+/gu, " ").trim();
  return /[\p{L}\p{N}]/u.test(name) ? name : undefined;
}

export function linkPost(env, path, body, timeout) {
  const request = new Request(`${linkDoor(env)}${path}`, {
    method: "POST",
    redirect: "manual",
    headers: { authorization: `Bearer ${env.LINK_KEY}`, "x-p99-link": boardHandle(env), "content-type": "application/json" },
    body: JSON.stringify({ ...body, v: LINK_WIRE }),
    signal: AbortSignal.timeout(timeout),
  });
  return env.LINK ? env.LINK.fetch(request) : fetch(request);
}

export async function syncSeats(env, { emails = null, timeout = TIMEOUT_MS, at = Date.now() } = {}) {
  const handle = boardHandle(env);
  if (!linkOn(env) || !handle) K.fail(404, NOT_LINKED);
  const list = emails ?? (await seatList(env));
  let response;
  try {
    response = await linkPost(env, LINK_SEATS, { emails: list, name: named(env), version: versionOf(env) }, timeout);
  } catch {
    K.fail(503, DOWN);
  }
  const answer = (await response.json().catch(() => null)) ?? {};
  if (!response.ok) {
    if (response.status >= 500) K.fail(503, DOWN);
    const why = typeof answer.error === "string" && answer.error ? Array.from(answer.error).slice(0, MAX_WHY_CHARS).join("") : `it answered ${response.status}`;
    K.fail(response.status === 429 ? 429 : 409, `the shared sign-in refused this space's member list: ${why}`);
  }
  sent = await stampOf(env, list);
  await remember(env, sent).catch(() => {});
  await keepAccepted(env, list, answer.accepted, at).catch(() => {});
  await keepSigner(env, answer.sign).catch(() => {});
  return { handle, seats: Number.isInteger(answer.seats) ? answer.seats : list.length, ...(answer.sign_in_mails === MAILS_SPENT ? { sign_in_mails: MAILS_SPENT } : {}) };
}

export async function linkNow(env, at = Date.now()) {
  if (!linkOn(env) || !boardHandle(env) || at < heldUntil) return null;
  lookedAt = at;
  try {
    heldUntil = at + LINK_RETRY_MS;
    const told = await syncSeats(env);
    heldUntil = -Infinity;
    return told;
  } catch (error) {
    kept(error);
    return null;
  }
}

export async function withMails(env, response, at = Date.now()) {
  if (!response.ok) return response;
  const told = await linkNow(env, at);
  if (!told || told.sign_in_mails !== MAILS_SPENT) return response;
  const body = await response.clone().json().catch(() => null);
  if (!body || typeof body !== "object" || Array.isArray(body)) return response;
  return new Response(JSON.stringify({ ...body, sign_in_mails: MAILS_SPENT }), { status: response.status, headers: response.headers });
}

function kept(error) {
  console.warn(`link: the shared sign-in keeps the last member list (${error && error.message ? error.message : error})`);
}

export async function linkFreshen(env, at = Date.now(), changed = false) {
  if (!linkOn(env) || (!changed && at - lookedAt < LINK_FRESH_MS)) return;
  lookedAt = at;
  try {
    const emails = await seatList(env);
    const stamp = await stampOf(env, emails);
    if (stamp === sent || at < heldUntil) return;
    if ((await remembered(env)) === stamp) {
      sent = stamp;
      return;
    }
    heldUntil = at + LINK_RETRY_MS;
    await syncSeats(env, { emails });
    heldUntil = -Infinity;
  } catch (error) {
    kept(error);
  }
}

export function linkSlot(handle) {
  let n = 0;
  for (const ch of String(handle)) n = (n * 31 + ch.codePointAt(0)) % SLOTS;
  return n;
}

export async function linkDaily(env, at = Date.now()) {
  const handle = boardHandle(env);
  if (!linkOn(env) || !handle || Math.floor(at / SLOT_MS) % SLOTS !== linkSlot(handle)) return false;
  try {
    await syncSeats(env);
    return true;
  } catch (error) {
    kept(error);
    return false;
  }
}

async function postLinkSync(c) {
  K.requireEmptyBody(c);
  if (!c.signed) K.requireManager(c);
  return K.json(200, await syncSeats(c.env, { timeout: SYNC_MS }));
}

export const LINK_ROUTES = [["POST", /^\/link\/sync$/, postLinkSync]];

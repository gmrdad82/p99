import { K, boardHandle, doorUrl, emailOf } from "./kit.js";
import { sha256Hex } from "./bytes.js";
import { CAPS } from "./caps.js";
import { spaceNamed } from "./text.js";

export const LINK_WIRE = 1;
export const LINK_FRESH_MS = 60 * 1000;
export const LINK_RETRY_MS = 15 * 60 * 1000;
export const NOT_LINKED = "this space is not on the shared sign-in; run p99 spaces link";
const TIMEOUT_MS = 2500;
const SYNC_MS = 10 * 1000;
const SLOT_MS = 15 * 60 * 1000;
const SLOTS = (24 * 60 * 60 * 1000) / SLOT_MS;
const VERSION_RULE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;
const DOWN = "the shared sign-in doesn't answer; try again in a moment";

let lookedAt = -Infinity;
let heldUntil = -Infinity;
let sent = null;

export function forgetLink() {
  lookedAt = -Infinity;
  heldUntil = -Infinity;
  sent = null;
}

export function linkOn(env) {
  return env.PROFILES_LINK === "self" && typeof env.LINK_KEY === "string" && env.LINK_KEY.length > 0 && !env.PROFILES_KEY && doorUrl(env) !== null;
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

function listHash(emails) {
  return sha256Hex(JSON.stringify([...emails].sort()));
}

function named(env) {
  const name = (spaceNamed(env.SPACE_NAME) || "").replace(/\p{C}/gu, "").replace(/\s+/gu, " ").trim();
  return /[\p{L}\p{N}]/u.test(name) ? name : undefined;
}

async function post(env, handle, emails, timeout) {
  const version = typeof env.VERSION === "string" && VERSION_RULE.test(env.VERSION) ? env.VERSION : undefined;
  const request = new Request(`${doorUrl(env)}/id/link/seats`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.LINK_KEY}`, "x-p99-link": handle, "content-type": "application/json" },
    body: JSON.stringify({ emails, name: named(env), version, v: LINK_WIRE }),
    signal: AbortSignal.timeout(timeout),
  });
  return env.LINK ? env.LINK.fetch(request) : fetch(request);
}

export async function syncSeats(env, { emails = null, timeout = TIMEOUT_MS } = {}) {
  const handle = boardHandle(env);
  if (!linkOn(env) || !handle) K.fail(404, NOT_LINKED);
  const list = emails ?? (await seatList(env));
  let response;
  try {
    response = await post(env, handle, list, timeout);
  } catch {
    K.fail(503, DOWN);
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status >= 500) K.fail(503, DOWN);
    const why = typeof answer.error === "string" && answer.error ? answer.error : `it answered ${response.status}`;
    K.fail(response.status === 429 ? 429 : 409, `the shared sign-in refused this space's member list: ${why}`);
  }
  sent = await listHash(list);
  return { handle, seats: Number.isInteger(answer.seats) ? answer.seats : list.length };
}

function kept(error) {
  console.warn(`link: the shared sign-in keeps the last member list (${error && error.message ? error.message : error})`);
}

export async function linkFreshen(env, at = Date.now(), changed = false) {
  if (!linkOn(env) || (!changed && at - lookedAt < LINK_FRESH_MS)) return;
  lookedAt = at;
  try {
    const emails = await seatList(env);
    if ((await listHash(emails)) === sent || at < heldUntil) return;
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

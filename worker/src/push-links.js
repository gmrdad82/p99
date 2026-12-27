import { K, boardHandle } from "./kit.js";
import { base64Url, derived, encoder, fromBase64Url } from "./bytes.js";
import { waitReasonStatement, waitingCountStatement } from "./cards-read.js";
import { memberClause, reachesFor } from "./people.js";
import { TRANSPORTS } from "./devices.js";
import { AVATAR_TYPES } from "./avatars.js";
import { CAPS } from "./caps.js";
import { LINK_PUSH, acceptedAgain, linkAccepted, linkOn, linkPost } from "./link.js";

export const LINK_S = 24 * 60 * 60;
export const FACE_PREFIX = "/_p99/push/face/";
export const READ_PATH = "/_p99/push/read";
const FACE_KEY = /^avatars\/(\d{1,15})\/([0-9a-f]{16})$/;
const FACE_PATH = /^\/_p99\/push\/face\/(\d{1,15})\/([0-9a-f]{16})\/(\d{1,12})\/([A-Za-z0-9_-]{43})$/;
const READ_TOKEN = /^(\d{1,15})\.(\d{1,12})\.([A-Za-z0-9_-]{43})$/;
const MAX_READ_BYTES = 8 * 1024;
const MAX_DEVICE_TOKEN = 4096;
const COLLAPSE_BYTES = 64;
const RELAY_ROOM = 64;
const RELAY_MS = 8000;
const RELAY_STOPS = [401, 404, 429, 503];
const DEVICE_CAP = "device_cap";
export const RELAY_OFF_MS = 60 * 60 * 1000;

let relayOffUntil = -Infinity;

export function forgetRelay() {
  relayOffUntil = -Infinity;
}

export function relayOn(env, nowMs = Date.now()) {
  return linkOn(env) && Boolean(boardHandle(env)) && nowMs >= relayOffUntil;
}

export function pushReady(env, nowMs = Date.now()) {
  for (const transport of TRANSPORTS.values()) if (transport.ready(env)) return true;
  return relayOn(env, nowMs);
}

export function reaches(env, platform, nowMs = Date.now()) {
  const transport = TRANSPORTS.get(platform);
  return Boolean(transport) && (transport.ready(env) || relayOn(env, nowMs));
}
const NOT_YOURS = "this action isn't for this person or this card";
const EXPIRED = "this action has expired; open the card in P99";

export function collapseOf(handle, key) {
  const id = `${handle}/${key}`;
  return encoder.encode(id).length <= COLLAPSE_BYTES ? id : key;
}

function relayed(m) {
  const { id, token } = m.device;
  if (m.quiet) return { id, token, kind: m.kind, key: m.key, badge: m.badge, at: m.at };
  return { id, token, kind: m.kind, key: m.key, title: m.title, subtitle: m.subtitle, body: m.body, who: m.who, agent: m.agent, initials: m.initials, face: m.face, person: m.person, picture: m.picture, read: m.read, read_url: m.readUrl, badge: m.badge, at: m.at };
}

export function quietFor(env, device, key, badge, at) {
  const handle = boardHandle(env);
  return { device, quiet: true, kind: "read", key, space: handle, collapse: handle ? collapseOf(handle, key) : key, badge, at };
}

function chunksOf(banners) {
  const chunks = [];
  let chunk = [];
  let bytes = 0;
  for (const banner of banners) {
    const size = encoder.encode(JSON.stringify(banner)).length + 1;
    if (chunk.length === CAPS.bannersPerCall || (chunk.length > 0 && bytes + size > CAPS.bannerBytes - RELAY_ROOM)) {
      chunks.push(chunk);
      chunk = [];
      bytes = 0;
    }
    chunk.push(banner);
    bytes += size;
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

async function unaccepted(env, messages, nowMs) {
  let known = await linkAccepted(env);
  if (!known) return new Set();
  let holders;
  try {
    const { results } = await env.DB.prepare("SELECT id, lower(email) AS email FROM devices WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(messages.map((m) => m.device.id))).all();
    holders = new Map(results.map((r) => [r.id, r.email]));
  } catch {
    return new Set();
  }
  const out = (list) => new Set(messages.map((m) => m.device.id).filter((id) => holders.has(id) && !list.emails.has(holders.get(id))));
  let off = out(known);
  if (off.size > 0) {
    known = await acceptedAgain(env, nowMs);
    off = known ? out(known) : new Set();
  }
  return off;
}

async function relay(env, all, nowMs) {
  const outcomes = [];
  const left = (chunk, status) => outcomes.push(...chunk.map((b) => ({ id: b.id, gone: false, status })));
  let open = relayOn(env, nowMs);
  const off = open ? await unaccepted(env, all, nowMs) : new Set();
  const messages = all.filter((m) => !off.has(m.device.id));
  left(all.filter((m) => off.has(m.device.id)).map((m) => m.device), "unaccepted");
  for (const chunk of chunksOf(messages.map(relayed))) {
    if (!open) {
      left(chunk, "off");
      continue;
    }
    let response;
    try {
      response = await linkPost(env, LINK_PUSH, { messages: chunk }, RELAY_MS);
    } catch (error) {
      console.error(`relay: the shared sign-in didn't take ${chunk.length} banners: ${error && error.name === "TimeoutError" ? "timeout" : "error"}`);
      open = false;
      left(chunk, "error");
      continue;
    }
    const answer = (await response.json().catch(() => null)) ?? {};
    const told = Array.isArray(answer.results) ? answer.results : null;
    if (RELAY_STOPS.includes(response.status) && !(response.status === 429 && told && answer.code === DEVICE_CAP)) {
      relayOffUntil = nowMs + RELAY_OFF_MS;
      open = false;
      console.warn(`relay: the shared sign-in answered ${response.status}; no banner goes through it for an hour`);
      left(chunk, String(response.status));
      continue;
    }
    if (!told || (response.status !== 200 && response.status !== 429)) {
      console.error(`relay: the shared sign-in answered ${response.status} for ${chunk.length} banners`);
      left(chunk, String(response.status));
      continue;
    }
    const dead = new Set(told.filter((r) => r && r.gone === true).map((r) => r.id));
    const sent = new Set(told.filter((r) => r && r.gone === false).map((r) => r.id));
    for (const b of chunk) outcomes.push({ id: b.id, gone: dead.has(b.id), status: dead.has(b.id) || sent.has(b.id) ? "relayed" : "refused" });
  }
  return outcomes;
}

export async function sendAll(env, messages, nowMs) {
  const byPlatform = new Map();
  const keyless = [];
  for (const m of messages) {
    if (TRANSPORTS.get(m.device.platform).ready(env)) byPlatform.set(m.device.platform, [...(byPlatform.get(m.device.platform) ?? []), m]);
    else keyless.push(m);
  }
  const outcomes = (await Promise.all([...[...byPlatform].map(([platform, list]) => TRANSPORTS.get(platform).send(env, list, nowMs)), keyless.length > 0 ? relay(env, keyless, nowMs) : []])).flat();
  const gone = outcomes.filter((o) => o.gone).map((o) => o.id);
  if (gone.length > 0) await env.DB.prepare("DELETE FROM devices WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(gone)).run();
  return outcomes;
}

function keyFor(env, purpose) {
  return derived(env, `p99 push ${purpose}`, { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign", "verify"]);
}

async function signed(env, purpose, message) {
  return base64Url(await crypto.subtle.sign("HMAC", await keyFor(env, purpose), encoder.encode(message)));
}

async function verified(env, purpose, message, mac) {
  const bytes = fromBase64Url(mac);
  if (!bytes || bytes.length !== 32) return false;
  return crypto.subtle.verify("HMAC", await keyFor(env, purpose), bytes, encoder.encode(message));
}

const untilOf = (nowMs) => Math.floor(nowMs / 1000) + LINK_S;
const faceMessage = (person, version, until) => `p99 push face\n${person}\n${version}\n${until}`;
const readMessage = (email, item, until) => `p99 push read\n${String(email).toLowerCase()}\n${item}\n${until}`;

export function faceVersion(avatarKey) {
  const m = FACE_KEY.exec(String(avatarKey ?? ""));
  return m ? m[2] : null;
}

export async function faceLink(env, origin, avatarKey, nowMs) {
  const m = FACE_KEY.exec(String(avatarKey ?? ""));
  if (!m || typeof origin !== "string" || !/^https?:\/\/[^/]+$/.test(origin)) return null;
  const until = untilOf(nowMs);
  return `${origin}${FACE_PREFIX}${m[1]}/${m[2]}/${until}/${await signed(env, "face", faceMessage(m[1], m[2], until))}`;
}

export async function readToken(env, email, item, nowMs) {
  const until = untilOf(nowMs);
  return `${item}.${until}.${await signed(env, "read", readMessage(email, item, until))}`;
}

export function readLink(origin) {
  return typeof origin === "string" && /^https?:\/\/[^/]+$/.test(origin) ? `${origin}${READ_PATH}` : null;
}

export async function serveFace(request, env, path, nowMs = Date.now()) {
  if (request.method !== "GET" && request.method !== "HEAD") K.fail(404, "no such route");
  const m = FACE_PATH.exec(path);
  if (!m) K.fail(404, "no such picture");
  const [, person, version, until, mac] = m;
  if (Number(until) * 1000 < nowMs || Number(until) > untilOf(nowMs)) K.fail(404, "no such picture");
  if (!(await verified(env, "face", faceMessage(person, version, until), mac))) K.fail(404, "no such picture");
  const object = await env.BUCKET.get(`avatars/${person}/${version}`);
  if (!object) K.fail(404, "no such picture");
  const type = object.httpMetadata?.contentType;
  const left = Math.max(0, Number(until) - Math.floor(nowMs / 1000));
  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers: {
      "content-type": AVATAR_TYPES.includes(type) ? type : "application/octet-stream",
      "cache-control": `private, max-age=${left}, immutable`,
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
      "referrer-policy": "no-referrer",
    },
  });
}

function askedRead(body) {
  const key = typeof body?.key === "string" ? body.key.trim() : "";
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const device = typeof body?.device === "string" ? body.device.trim() : "";
  const id = K.parseKey(key);
  const m = READ_TOKEN.exec(token);
  if (id === null || !m || device.length === 0 || device.length > MAX_DEVICE_TOKEN) K.fail(400, "send key, token and device");
  return { id, item: Number(m[1]), until: Number(m[2]), mac: m[3], device };
}

export async function markRead(request, env, ctx, nowMs = Date.now()) {
  if (request.method !== "POST") K.fail(404, "no such route");
  const asked = askedRead(K.parseJson(new TextDecoder().decode(await K.readBody(request, MAX_READ_BYTES)), null));
  if (asked.until * 1000 < nowMs) K.fail(410, EXPIRED, "expired");
  if (asked.item !== asked.id || asked.until > untilOf(nowMs)) K.fail(403, NOT_YOURS);
  const { DB } = env;
  const holder = await DB.prepare("SELECT id, lower(email) AS email FROM devices WHERE token = ?1").bind(asked.device).first();
  if (!holder || !(await verified(env, "read", readMessage(holder.email, asked.item, asked.until), asked.mac))) K.fail(403, NOT_YOURS);
  const c = { env, actor: { email: holder.email }, browser: true, reach: (await reachesFor(env, [holder.email])).get(holder.email), now: new Date(nowMs).toISOString() };
  const [waits, member] = await DB.batch([
    waitReasonStatement(c, { id: asked.item }),
    DB.prepare(`SELECT i.kind FROM items i WHERE i.id = ?1 AND ${memberClause("?2", "i.project_id", "?3")}`).bind(asked.item, holder.email, JSON.stringify(K.managersOf(env))),
  ]);
  const card = member.results[0];
  if (!card) K.fail(403, NOT_YOURS);
  const wait = waits.results[0] ?? null;
  const marking = Boolean(wait?.reason) && !wait.seen;
  const [, counted, others] = await DB.batch([
    DB.prepare("INSERT INTO seen (email, item_id, at) SELECT ?1, ?2, ?3 WHERE ?4 ON CONFLICT (email, item_id) DO NOTHING").bind(holder.email, asked.item, c.now, marking ? 1 : 0),
    waitingCountStatement(c),
    DB.prepare("SELECT id, platform, token, environment, bundle FROM devices WHERE email = ?1 AND id <> ?2").bind(holder.email, holder.id),
  ]);
  const badge = Number(counted.results[0]?.n ?? 0);
  const key = K.keyOf(card.kind, asked.item);
  const quiet = others.results.filter((d) => reaches(env, d.platform, nowMs)).map((device) => quietFor(env, device, key, badge, nowMs));
  if (quiet.length > 0 && ctx) ctx.waitUntil(sendAll(env, quiet, nowMs).catch(() => {}));
  return K.json(200, { key, read: marking, badge, cleared: quiet.length });
}

export function pushLinkRoute(request, env, ctx, path) {
  if (path.startsWith(FACE_PREFIX)) return serveFace(request, env, path);
  if (path === READ_PATH) return markRead(request, env, ctx);
  return null;
}

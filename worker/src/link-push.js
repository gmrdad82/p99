import { AGENTS } from "./agents.js";
import { restoreHolds, restoreRecord } from "./backup.js";
import { encoder } from "./bytes.js";
import { CAPS } from "./caps.js";
import { openOnly } from "./door-guard.js";
import { RELAYS, counted, deviceHash } from "./door-id.js";
import { Failure, fail, json, parseKey, storeBody } from "./kit.js";
import { LINK_PATH, LINK_VERSION, RESTORING_RULE, linkOf } from "./link-store.js";

export const PUSH_PATH = `${LINK_PATH}/push`;
export const RELAY_BUNDLE = "com.pitomd.p99";
export const RELAY_KINDS = Object.freeze({ mention: "mentions", reply: "mentions", assigned: "assigned", reaction: "cards", update: "cards", due: "due" });
export const RELAY_QUIET = "read";
export const RELAY_URGENT = Object.freeze(["mention", "reply", "assigned"]);
export const RELAY_TEXT = Object.freeze({ title: 80, subtitle: 83, body: 480, who: 64, initials: 2, badge: 9999 });
export const RELAY_ROOT = "/_p99/push/";
export const SPACE_CAP = "space_cap";
export const DEVICE_CAP = "device_cap";
export const NO_KEYS = "the shared sign-in sends no banners";
export const CALL_RULE = `a call carries 1 to ${CAPS.bannersPerCall} banners`;
export const SPACE_RULE = "this space has sent as many banners through the shared sign-in as it may today; it goes on tomorrow";
export const DEVICE_RULE = "these phones have had as many banners as they take in an hour";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const MAX_TOKEN = 4096;
const COLLAPSE_BYTES = 64;
const KEY_RULE = /^[A-Za-z]{1,10}-\d{1,15}$/;
const FACE_PATH = /^\/_p99\/push\/face\/\d{1,15}\/([0-9a-f]{16})\/\d{1,12}\/[A-Za-z0-9_-]{43}$/;
const READ_PATH = "/_p99/push/read";
const READ_TOKEN = /^\d{1,15}\.\d{1,12}\.[A-Za-z0-9_-]{43}$/;
const COLOUR = /^#[0-9a-f]{6}$/;
const PERSON = /^[a-z0-9._-]{1,30}$/;

function lines(text, most) {
  const plain = String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029\u200e\u200f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
  const chars = Array.from(plain);
  return chars.length <= most ? plain : `${chars.slice(0, most - 1).join("").trimEnd()}…`;
}

function line(text, most) {
  return lines(String(text ?? "").replace(/\s+/g, " "), most);
}

function pathOf(raw) {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2048) return null;
  try {
    const url = new URL(raw, "https://space.invalid");
    return url.search || url.hash ? null : url.pathname;
  } catch {
    return null;
  }
}

function collapseOf(handle, key) {
  const id = `${handle}/${key}`;
  return encoder.encode(id).length <= COLLAPSE_BYTES ? id : key;
}

function idOf(raw) {
  if (Number.isSafeInteger(raw) && raw >= 0) return raw;
  fail(400, "every banner carries the id of its device, a whole number");
}

function asked(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(400, "every banner is a JSON object");
  const id = idOf(raw.id);
  const token = typeof raw.token === "string" ? raw.token.trim() : "";
  const kind = typeof raw.kind === "string" ? raw.kind : "";
  const key = typeof raw.key === "string" && KEY_RULE.test(raw.key.trim()) && parseKey(raw.key.trim()) !== null ? raw.key.trim().toUpperCase() : null;
  const known = kind === RELAY_QUIET || Object.hasOwn(RELAY_KINDS, kind);
  if (token.length === 0 || token.length > MAX_TOKEN || !known || !key) return { id, token: null };
  return { id, token, kind, key, raw };
}

function rebuilt(link, registered, one, index, nowMs) {
  const { raw, kind, key } = one;
  const device = { id: index, platform: registered.platform, token: one.token, environment: registered.environment, bundle: RELAY_BUNDLE };
  const badge = Number.isInteger(raw.badge) ? Math.min(Math.max(raw.badge, 0), RELAY_TEXT.badge) : 0;
  const collapse = collapseOf(link.handle, key);
  const at = Number.isSafeInteger(raw.at) && raw.at > 0 && raw.at <= nowMs + HOUR_MS ? raw.at : null;
  if (kind === RELAY_QUIET) return { device, quiet: true, kind, key, space: link.handle, collapse, badge, at };
  const face = pathOf(raw.picture);
  const pictured = face ? FACE_PATH.exec(face) : null;
  const read = typeof raw.read === "string" && READ_TOKEN.test(raw.read) && pathOf(raw.read_url) === READ_PATH ? raw.read : null;
  const who = line(raw.who, RELAY_TEXT.who) || null;
  const colour = typeof raw.face === "string" && COLOUR.test(raw.face.toLowerCase()) ? raw.face.toLowerCase() : null;
  return {
    device,
    kind,
    channel: RELAY_KINDS[kind],
    urgent: RELAY_URGENT.includes(kind),
    title: line(raw.title, RELAY_TEXT.title) || key,
    subtitle: line(raw.subtitle, RELAY_TEXT.subtitle),
    body: lines(raw.body, RELAY_TEXT.body),
    who,
    agent: AGENTS.some((a) => a.id === raw.agent) ? raw.agent : null,
    initials: who && (Array.from(line(raw.initials, 8)).slice(0, RELAY_TEXT.initials).join("") || "?"),
    face: who && (colour ?? "#8a8f98"),
    link: `p99://card/${link.handle}/${key}`,
    collapse,
    space: link.handle,
    spaceName: link.name,
    key,
    person: typeof raw.person === "string" && PERSON.test(raw.person) ? raw.person : null,
    picture: pictured ? `https://${link.host}${face}` : null,
    pictureVersion: pictured ? pictured[1] : null,
    badge,
    at,
    read,
    readUrl: read ? `https://${link.host}${READ_PATH}` : null,
  };
}

async function registeredOf(env, link, hashes, now) {
  const { results } = await env.DB.prepare(
    `SELECT d.token_hash, d.platform, d.environment FROM door_devices d
       JOIN link_seats s ON s.email = d.email AND s.handle = ?1 AND s.state = 'accepted'
      WHERE d.token_hash IN (SELECT value FROM json_each(?2))
        AND EXISTS (SELECT 1 FROM door_sessions x WHERE x.token_hash = d.session AND x.expires_at > ?3)
        AND NOT EXISTS (SELECT 1 FROM door_spaces o WHERE o.handle = ?1 OR o.slug = ?1)
        AND NOT EXISTS (SELECT 1 FROM spaces p WHERE p.slug = ?1)`,
  )
    .bind(link.handle, JSON.stringify(hashes), now)
    .all();
  return new Map(results.map((r) => [r.token_hash, r]));
}

async function within(env, key, slot, cap, by, nowMs) {
  const before = (await counted(env, key, slot, by, nowMs)) - by;
  return Math.max(0, Math.min(by, cap - before));
}

async function push(request, env, now) {
  if (restoreHolds(await restoreRecord(env.DB), new Date(now))) fail(503, RESTORING_RULE);
  const link = await linkOf(request, env);
  await openOnly(env.DB);
  if (![...RELAYS.values()].some((t) => t.ready(env))) fail(503, NO_KEYS);
  const nowMs = Date.parse(now);
  const day = Math.floor(nowMs / DAY_MS);
  if ((await counted(env, `link-push-calls:${link.handle}`, day, 1, nowMs)) > CAPS.bannersPerSpaceDay) fail(429, SPACE_RULE, SPACE_CAP);
  const given = await storeBody(request, CAPS.bannerBytes);
  if (given.v !== undefined && given.v !== LINK_VERSION) fail(400, "this space runs a P99 newer or older than the shared sign-in");
  if (!Array.isArray(given.messages) || given.messages.length === 0) fail(400, CALL_RULE);
  if (given.messages.length > CAPS.bannersPerCall) fail(429, CALL_RULE);
  const all = given.messages.map(asked);
  const results = all.map((one) => ({ id: one.id, refused: true }));
  const hashes = await Promise.all(all.map((one) => (one.token ? deviceHash(one.token) : null)));
  const registered = await registeredOf(env, link, [...new Set(hashes.filter(Boolean))], new Date(nowMs).toISOString());
  let chosen = all.map((one, i) => i).filter((i) => {
    const held = hashes[i] ? registered.get(hashes[i]) : null;
    const transport = held ? RELAYS.get(held.platform) : null;
    return Boolean(transport) && transport.ready(env) && transport.validToken(all[i].token) && transport.environments.includes(held.environment);
  });
  let capped = null;
  if (chosen.length > 0) {
    let room = await within(env, `link-push:${link.handle}`, day, CAPS.bannersPerSpaceDay, chosen.length, nowMs);
    if (room > 0) room = await within(env, "link-pushes", day, CAPS.bannersPerDay, room, nowMs);
    if (room < chosen.length) capped = SPACE_CAP;
    chosen = chosen.slice(0, room);
  }
  if (chosen.length > 0) {
    const hour = Math.floor(nowMs / HOUR_MS);
    const tallies = await env.DB.batch(
      chosen.map((i) => env.DB.prepare("UPDATE door_devices SET n = CASE WHEN slot = ?2 THEN n + 1 ELSE 1 END, slot = ?2 WHERE token_hash = ?1 RETURNING n").bind(hashes[i], hour)),
    );
    const told = chosen.map((_, n) => tallies[n].results[0]?.n ?? null);
    if (told.some((n) => n !== null && n > CAPS.bannersPerDeviceHour)) capped ??= DEVICE_CAP;
    chosen = chosen.filter((_, n) => told[n] !== null && told[n] <= CAPS.bannersPerDeviceHour);
  }
  if (chosen.length === 0 && capped) return json(429, { error: capped === SPACE_CAP ? SPACE_RULE : DEVICE_RULE, code: capped, results, v: LINK_VERSION });
  const byPlatform = new Map();
  for (const i of chosen) {
    const held = registered.get(hashes[i]);
    byPlatform.set(held.platform, [...(byPlatform.get(held.platform) ?? []), rebuilt(link, held, all[i], i, nowMs)]);
  }
  const outcomes = (await Promise.all([...byPlatform].map(([platform, list]) => RELAYS.get(platform).send(env, list, nowMs)))).flat();
  const dead = new Set(outcomes.filter((o) => o.gone).map((o) => o.id));
  for (const i of chosen) results[i] = { id: all[i].id, gone: dead.has(i) };
  if (dead.size > 0) await env.DB.prepare("DELETE FROM door_devices WHERE token_hash IN (SELECT value FROM json_each(?1))").bind(JSON.stringify([...dead].map((i) => hashes[i]))).run();
  console.log(`relay: ${all.length} asked, ${chosen.length} sent, ${dead.size} gone, ${all.length - chosen.length} refused`);
  return json(200, { results, v: LINK_VERSION });
}

export async function linkPush(request, env, now = new Date().toISOString()) {
  try {
    if (request.method !== "POST") fail(404, "no such route");
    return await push(request, env, now);
  } catch (error) {
    if (error instanceof Failure || (error && Number.isInteger(error.status) && error.status < 500)) return json(error.status, error.code ? { error: error.message, code: error.code } : { error: error.message });
    console.error(error && error.stack ? error.stack : String(error));
    return json(500, { error: "internal error" });
  }
}

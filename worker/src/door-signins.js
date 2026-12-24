import { sha256Hex } from "./bytes.js";
import { companionOf, fail } from "./kit.js";
import { markOf, recorded } from "./door-guard.js";

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const KNOWN_DAYS = 400;
const ID = /^[0-9a-f]{16}$/;
export const NO_SIGN_IN = "that sign-in has ended already";
const APPS = { android: "P99 on Android", ios: "P99 on an iPhone or iPad" };
const BROWSERS = [[/\bEdg(?:e|A|iOS)?\//, "Edge"], [/\bOPR\//, "Opera"], [/\b(?:Firefox|FxiOS)\//, "Firefox"], [/\b(?:Chrome|CriOS|Chromium)\//, "Chrome"], [/\bSafari\//, "Safari"]];
const SYSTEMS = [[/\biPhone\b/, "an iPhone"], [/\biPad\b/, "an iPad"], [/\bAndroid\b/, "Android"], [/\bWindows\b/, "Windows"], [/\bMac(?:intosh| OS X)\b/, "a Mac"], [/\b(?:Linux|X11|CrOS)\b/, "Linux"]];

const named = (list, text) => (list.find(([rule]) => rule.test(text)) ?? [])[1] ?? null;

export function deviceOf(request) {
  const client = companionOf(request);
  if (client === null) return "P99 on a computer";
  if (Object.hasOwn(APPS, client)) return APPS[client];
  if (client !== "web") return "P99 on another device";
  const agent = (request.headers.get("user-agent") || "").slice(0, 512);
  const system = named(SYSTEMS, agent);
  return `${named(BROWSERS, agent) ?? "A browser"}${system ? ` on ${system}` : ""}`;
}

export async function signInId(hash) {
  return (await sha256Hex(`sign-in:${hash}`)).slice(0, 16);
}

export function noteSignIn(DB, hash, device, known, now) {
  return [
    DB.prepare("INSERT INTO door_signins (token_hash, device, known, seen_at) VALUES (?1, ?2, ?3, ?4)").bind(hash, device, known, now),
    ...(known ? [DB.prepare("INSERT INTO door_known (key, at) VALUES (?1, ?2) ON CONFLICT (key) DO UPDATE SET at = excluded.at").bind(known, now)] : []),
  ];
}

export async function touch(DB, request, hash, seenAt, nowMs) {
  if (seenAt !== null && nowMs - Date.parse(seenAt) < HOUR_MS) return;
  await DB.prepare("INSERT INTO door_signins (token_hash, device, known, seen_at) SELECT token_hash, ?2, '', ?3 FROM door_sessions WHERE token_hash = ?1 ON CONFLICT (token_hash) DO UPDATE SET seen_at = excluded.seen_at")
    .bind(hash, deviceOf(request), new Date(nowMs).toISOString())
    .run();
}

export function lapsed(DB, now) {
  return [
    DB.prepare("DELETE FROM door_signins WHERE token_hash IN (SELECT token_hash FROM door_sessions WHERE expires_at <= ?1)").bind(now),
    DB.prepare("DELETE FROM door_sessions WHERE expires_at <= ?1").bind(now),
  ];
}

export function oldKnown(DB, nowMs) {
  return DB.prepare("DELETE FROM door_known WHERE at <= ?1").bind(new Date(nowMs - KNOWN_DAYS * DAY_MS).toISOString());
}

async function rowsOf(DB, email, now) {
  const { results } = await DB.prepare(
    `SELECT s.token_hash, s.created_at, s.expires_at, n.device, n.seen_at FROM door_sessions s LEFT JOIN door_signins n ON n.token_hash = s.token_hash
      WHERE s.email = ?1 AND s.expires_at > ?2 ORDER BY coalesce(n.seen_at, s.created_at) DESC, s.token_hash`,
  )
    .bind(email, now)
    .all();
  return Promise.all(results.map(async (row) => ({ ...row, id: await signInId(row.token_hash) })));
}

export async function signInsOf(DB, email, hash, now) {
  const rows = await rowsOf(DB, email, now);
  return rows.map((r) => ({ id: r.id, device: r.device ?? null, at: r.created_at, seen_at: r.seen_at ?? null, expires_at: r.expires_at, current: r.token_hash === hash }));
}

async function end(env, email, rows, kind, now) {
  const list = JSON.stringify(rows.map((r) => r.token_hash));
  const among = "IN (SELECT value FROM json_each(?1))";
  const who = await markOf(env, email);
  await env.DB.batch([
    ...(kind === "sign_in_ended" ? [`DELETE FROM door_known WHERE key IN (SELECT known FROM door_signins WHERE token_hash ${among})`] : []),
    `DELETE FROM door_devices WHERE session ${among}`,
    `DELETE FROM door_device_proofs WHERE session ${among}`,
    `DELETE FROM door_signins WHERE token_hash ${among}`,
    `DELETE FROM door_sessions WHERE token_hash ${among}`,
  ].map((sql) => env.DB.prepare(sql).bind(list)).concat(rows.map((r) => recorded(env.DB, now, kind, who, r.device ?? null))));
}

export async function signOut(env, email, hash, now) {
  const row = await env.DB.prepare("SELECT device FROM door_signins WHERE token_hash = ?1").bind(hash).first();
  await end(env, email, [{ token_hash: hash, device: row ? row.device : null }], "signed_out", now);
}

export async function endSignIns(env, email, hash, given, now) {
  const others = given.others === true;
  if (!others && !(typeof given.id === "string" && ID.test(given.id))) fail(400, "give the id of a sign-in, or others: true");
  const rows = (await rowsOf(env.DB, email, now)).filter((r) => (others ? r.token_hash !== hash : r.id === given.id));
  if (rows.length === 0 && !others) fail(404, NO_SIGN_IN);
  if (rows.length > 0) await end(env, email, rows, "sign_in_ended", now);
  return rows.length;
}

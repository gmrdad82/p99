import { apns } from "./apns.js";
import { restoreHolds, restoreRecord } from "./backup.js";
import { fcm } from "./fcm.js";
import { prefsAsked, prefsOf } from "./prefs.js";
import { derived, encoder, hex, randomToken, same, sha256Hex as sha } from "./bytes.js";
import { CAPS } from "./caps.js";
import { markOf, openOnly, recorded } from "./door-guard.js";
import { deviceOf, endSignIns, lapsed, noteSignIn, signInsOf, signOut, touch } from "./door-signins.js";
import { Failure, companionOf, desktopFirst, emailOf, fail, ipOf, json, storeBody } from "./kit.js";

const CODE_MS = 10 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const RENEW_MS = 7 * 24 * 60 * 60 * 1000;
const LONGEST_MS = 365 * 24 * 60 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SLOT_MS = 15 * 60 * 1000;
const LIMITS = { mailsPerHour: 5, codesPerIp: 10, checksPerIp: 30, wrong: 5 };
const WRONG = "that code is wrong or expired";
const NO_SECRET = "the profile store has no secret yet; deploy it again";
const NO_INVITE = "no such invitation";
const PENDING_TRIED = 20;
const PENDING_MAILS = "link-mails";
const LIST_SLOT_MS = 15 * 60 * 1000;
const MAX_SPACE_NAME = 64;
const MAX_VERSION = 32;
const MAX_URL = 2048;
const LINK_URL = /^https:\/\/[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?\/_p99\/$/;
export const ACCEPT_HELD = "the shared sign-in is being restored from a backup; try again in a minute";
export const DOMAIN_CAP = "domain_cap";
export const DOMAIN_FULL = "too many new people from this mail domain joined today; try again tomorrow";
export const MAIL_PROVIDERS = Object.freeze(["gmail.com", "googlemail.com", "outlook.com", "hotmail.com", "live.com", "msn.com", "yahoo.com", "icloud.com", "me.com", "mac.com", "aol.com", "proton.me", "protonmail.com", "pm.me", "gmx.com", "gmx.net", "gmx.de", "web.de", "mail.com", "yandex.com", "zoho.com", "fastmail.com", "hey.com", "tuta.com", "tutanota.com", "duck.com"]);
const SECOND_LEVELS = ["co", "com", "org", "net", "ac", "gov", "edu", "or", "ne"];
export const NO_PROFILE = "your profile couldn't be made just now; try again in a minute";
const MAX_DEVICE_TOKEN = 4096;
const MAX_DEVICE_BYTES = 16 * 1024;
const OWN_PAGE = "ask from the shared board's own page";
const BROWSER_KEY = /^[A-Za-z0-9_-]{43}$/;
const DEVICES_BUSY = "too many device changes; wait an hour and try again";
const PROOF_MS = CAPS.proofMinutes * 60 * 1000;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const NO_RELAY = "the shared sign-in sends no banners";
const PROOFS_BUSY = "this phone has been asked to prove itself as often as it may today; it goes on tomorrow";
const PROOF_RULE = "give the device token and the challenge the phone received";
export const NO_PROOF = "that proof is wrong or expired";
export const RELAYS = new Map([apns, fcm].map((t) => [t.platform, t]));
const PLATFORM_RULE = `platform must be ${[...RELAYS.keys()].join(" or ")}`;
const ADD = `INSERT INTO door_limits (key, slot, n, at) VALUES (?1, ?2, ?4, ?3)
       ON CONFLICT (key) DO UPDATE SET n = CASE WHEN slot = excluded.slot THEN n + excluded.n ELSE excluded.n END, at = CASE WHEN slot = excluded.slot THEN at ELSE excluded.at END, slot = excluded.slot
       RETURNING n`;
const BUMP = `INSERT INTO door_limits (key, slot, n, at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (key) DO UPDATE SET n = CASE WHEN slot = excluded.slot THEN n + 1 ELSE 1 END, at = CASE WHEN slot = excluded.slot THEN at ELSE excluded.at END, slot = excluded.slot
       RETURNING n`;

async function keyed(env, text) {
  if (!env.CODE_PEPPER) fail(503, NO_SECRET);
  const key = await derived(env, "p99-store-keyed", { name: "HMAC", hash: "SHA-256" }, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(text)));
}

export function forgotHash(env, email) {
  return keyed(env, `forgot:${email}`);
}

export async function tooMany(env, key, slot, limit, nowMs, sweep = true) {
  const now = new Date(nowMs).toISOString();
  const swept = sweep
    ? [
        env.DB.prepare("DELETE FROM door_codes WHERE expires_at <= ?1").bind(now),
        env.DB.prepare("DELETE FROM door_limits WHERE at <= ?1").bind(new Date(nowMs - DAY_MS).toISOString()),
      ]
    : [];
  const done = await env.DB.batch([
    ...swept,
    env.DB.prepare(BUMP).bind(await keyed(env, `try:${key}`), slot, now),
  ]);
  return done.at(-1).results[0].n > limit;
}

export async function counted(env, key, slot, by, nowMs) {
  const row = await env.DB.prepare(ADD).bind(await keyed(env, `try:${key}`), slot, new Date(nowMs).toISOString(), by).first();
  return row.n;
}

export async function seen(env, key, slot) {
  const row = await env.DB.prepare("SELECT n FROM door_limits WHERE key = ?1 AND slot = ?2").bind(await keyed(env, `try:${key}`), slot).first();
  return row ? Number(row.n) : 0;
}

export async function noted(env, key, slot, n, nowMs) {
  await env.DB.prepare("INSERT INTO door_limits (key, slot, n, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (key) DO UPDATE SET slot = excluded.slot, n = excluded.n, at = excluded.at")
    .bind(await keyed(env, `try:${key}`), slot, n, new Date(nowMs).toISOString())
    .run();
}

export async function limitOf(env, key) {
  const row = await env.DB.prepare("SELECT slot, n FROM door_limits WHERE key = ?1").bind(await keyed(env, `try:${key}`)).first();
  return row ? { slot: Number(row.slot), n: Number(row.n) } : null;
}

export function deviceHash(token) {
  return sha(`door-device:${token}`);
}

function deviceToken(raw) {
  const token = typeof raw === "string" ? raw.trim() : "";
  return token.length > 0 && token.length <= MAX_DEVICE_TOKEN ? token : null;
}

async function deviceChange(request, env, nowMs) {
  const { email, hash: session } = await signedIn(request, env, nowMs);
  const given = await storeBody(request, MAX_DEVICE_BYTES);
  if (await tooMany(env, `device:${email}`, Math.floor(nowMs / HOUR_MS), CAPS.deviceChangesPerHour, nowMs, false)) fail(429, DEVICES_BUSY);
  return { email, session, given };
}

async function proofHash(env, hash, session, challenge) {
  return keyed(env, `device-proof:${hash}:${session}:${challenge}`);
}

async function putDevice(request, env, nowMs) {
  const { email, session, given } = await deviceChange(request, env, nowMs);
  await openOnly(env.DB);
  const transport = RELAYS.get(given.platform);
  if (!transport) fail(400, PLATFORM_RULE);
  const token = deviceToken(given.token);
  if (!token || !transport.validToken(token)) fail(400, transport.tokenRule);
  if (!transport.environments.includes(given.environment)) fail(400, `environment must be ${transport.environments.join(" or ")}`);
  if (given.bundle !== undefined && !transport.bundles.includes(given.bundle)) fail(400, `bundle must be ${transport.bundles.join(" or ")}`);
  const old = given.replaces === undefined || given.replaces === null ? null : deviceToken(given.replaces);
  const hash = await deviceHash(token);
  const replaced = old && old !== token ? await deviceHash(old) : "";
  const at = new Date(nowMs).toISOString();
  const shown = { platform: given.platform, environment: given.environment };
  const mine = await env.DB.prepare("SELECT 1 AS held FROM door_devices WHERE token_hash = ?1 AND email = ?2").bind(hash, email).first();
  if (mine) {
    await env.DB.batch([
      env.DB.prepare("DELETE FROM door_devices WHERE token_hash = ?1 AND email = ?2").bind(replaced, email),
      env.DB.prepare("UPDATE door_devices SET platform = ?3, environment = ?4, at = ?5, session = ?6 WHERE token_hash = ?1 AND email = ?2").bind(hash, email, given.platform, given.environment, at, session),
      env.DB.prepare("DELETE FROM door_device_proofs WHERE (token_hash = ?1 AND session = ?2) OR expires_at <= ?3").bind(hash, session, at),
    ]);
    return json(200, { registered: true, ...shown });
  }
  if (!transport.ready(env)) fail(503, NO_RELAY);
  const waiting = await env.DB.prepare("SELECT platform, environment, replaces, at FROM door_device_proofs WHERE token_hash = ?1 AND session = ?2 AND expires_at > ?3").bind(hash, session, at).first();
  if (waiting && waiting.platform === given.platform && waiting.environment === given.environment && waiting.replaces === replaced && nowMs - Date.parse(waiting.at) < RESEND_MS) {
    return json(202, { registered: false, proving: true, ...shown });
  }
  const day = Math.floor(nowMs / DAY_MS);
  if ((await counted(env, `device-proof-pair:${email}:${hash}`, day, 1, nowMs)) > CAPS.proofsPerPairDay) fail(429, PROOFS_BUSY);
  if ((await counted(env, `device-proof:${email}`, day, 1, nowMs)) > CAPS.proofsPerPersonDay) fail(429, PROOFS_BUSY);
  const challenge = randomToken();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM door_device_proofs WHERE expires_at <= ?1").bind(at),
    env.DB.prepare(
      `INSERT INTO door_device_proofs (token_hash, session, email, platform, environment, challenge, replaces, at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)
       ON CONFLICT (token_hash, session) DO UPDATE SET email = excluded.email, platform = excluded.platform, environment = excluded.environment, challenge = excluded.challenge, replaces = excluded.replaces, at = excluded.at, expires_at = excluded.expires_at`,
    ).bind(hash, session, email, given.platform, given.environment, await proofHash(env, hash, session, challenge), replaced, at, new Date(nowMs + PROOF_MS).toISOString()),
  ]);
  const device = { id: 0, platform: given.platform, token, environment: given.environment, bundle: transport.bundles[0] };
  const [outcome] = await transport.send(env, [{ device, prove: true, challenge, seconds: PROOF_MS / 1000 }], nowMs);
  if (outcome && outcome.gone) await env.DB.prepare("DELETE FROM door_device_proofs WHERE token_hash = ?1 AND session = ?2").bind(hash, session).run();
  return json(202, { registered: false, proving: true, ...shown });
}

async function proveDevice(request, env, nowMs) {
  const { email, session, given } = await deviceChange(request, env, nowMs);
  await openOnly(env.DB);
  const token = deviceToken(given.token);
  const challenge = typeof given.challenge === "string" ? given.challenge.trim() : "";
  if (!token || !CHALLENGE.test(challenge)) fail(400, PROOF_RULE);
  const hash = await deviceHash(token);
  const at = new Date(nowMs).toISOString();
  const taken = await env.DB.prepare("DELETE FROM door_device_proofs WHERE token_hash = ?1 AND session = ?2 AND email = ?3 AND challenge = ?4 AND expires_at > ?5 RETURNING platform, environment, replaces")
    .bind(hash, session, email, await proofHash(env, hash, session, challenge), at)
    .first();
  if (!taken) fail(403, NO_PROOF);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM door_devices WHERE token_hash = ?1 AND email = ?2").bind(taken.replaces, email),
    env.DB.prepare(
      `INSERT INTO door_devices (token_hash, email, platform, environment, at, slot, n, session) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0, ?6)
       ON CONFLICT (token_hash) DO UPDATE SET email = excluded.email, platform = excluded.platform, environment = excluded.environment, at = excluded.at, session = excluded.session`,
    ).bind(hash, email, taken.platform, taken.environment, at, session),
    env.DB.prepare(`DELETE FROM door_devices WHERE email = ?1 AND token_hash NOT IN (SELECT token_hash FROM door_devices WHERE email = ?1 ORDER BY at DESC, token_hash LIMIT ${CAPS.devicesPerPerson})`).bind(email),
  ]);
  return json(200, { registered: true, platform: taken.platform, environment: taken.environment });
}

async function deleteDevice(request, env, nowMs) {
  const { email, given } = await deviceChange(request, env, nowMs);
  const token = deviceToken(given.token);
  if (!token) fail(400, "token must be the device token");
  const hash = await deviceHash(token);
  const done = await env.DB.batch([
    env.DB.prepare("DELETE FROM door_devices WHERE token_hash = ?1 AND email = ?2").bind(hash, email),
    env.DB.prepare("DELETE FROM door_device_proofs WHERE token_hash = ?1 AND email = ?2").bind(hash, email),
  ]);
  return json(200, { removed: Number(done[0].meta?.changes ?? 0) > 0 });
}

async function spent(env, key, slot) {
  const row = await env.DB.prepare("SELECT n FROM door_limits WHERE key = ?1 AND slot = ?2").bind(await keyed(env, `try:${key}`), slot).first();
  return row ? row.n : 0;
}

function codeHash(env, email, code) {
  return keyed(env, `code:${email}:${code}`);
}

function newCode() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 1000000).padStart(6, "0");
}

async function ownRows(env, email) {
  const { results } = await env.DB.prepare(
    `SELECT d.handle, d.slug, d.name, d.url, a.url AS ask_url,
            EXISTS (SELECT 1 FROM seats s WHERE s.space = d.slug AND s.email = ?1) AS seated
       FROM door_spaces d LEFT JOIN member_checks a ON a.slug = d.slug LEFT JOIN spaces p ON p.slug = d.slug
      ORDER BY coalesce(p.rank, 1000), d.name`,
  )
    .bind(email)
    .all();
  return results;
}

async function ownShown(env, results, email, memberOf) {
  const answers = await Promise.all(results.map((r) => (r.ask_url ? memberOf(env, { slug: r.slug, url: r.ask_url }, email) : null)));
  return results.filter((r, i) => answers[i] === true || (answers[i] === null && Boolean(r.seated))).map(shown);
}

export async function spacesOf(env, email, memberOf) {
  return ownShown(env, await ownRows(env, email), email, memberOf);
}

function cut(text, most) {
  return Array.from(String(text ?? "")).slice(0, most).join("").trim();
}

function shown({ handle, slug, name, url }) {
  return { handle, slug, name: cut(name, MAX_SPACE_NAME), url: String(url ?? "").slice(0, MAX_URL) };
}

function linkUrl(url) {
  return typeof url === "string" && url.length <= 267 && LINK_URL.test(url);
}

function linkShown(row) {
  return { ...shown({ ...row, slug: row.handle }), linked: true, version: typeof row.version === "string" ? row.version.slice(0, MAX_VERSION) : null };
}

function inviteShown({ handle, name, url }) {
  return { handle, name: cut(name, MAX_SPACE_NAME), url };
}

async function linkSeatsOf(env, email, nowMs) {
  const { results } = await env.DB.prepare(
    `SELECT l.handle, l.name, l.url, l.version, s.state, s.at
       FROM link_seats s JOIN links l ON l.handle = s.handle
      WHERE s.email = ?1 AND s.state IN ('pending', 'accepted', 'declined') AND l.state = 'live' AND coalesce(l.seen_at, l.linked_at) > ?2
        AND NOT EXISTS (SELECT 1 FROM door_spaces d WHERE d.handle = l.handle OR d.slug = l.handle)
        AND NOT EXISTS (SELECT 1 FROM spaces p WHERE p.slug = l.handle)
      ORDER BY l.name COLLATE NOCASE, l.handle`,
  )
    .bind(email, new Date(nowMs - CAPS.quietMs).toISOString())
    .all();
  const sound = results.filter((r) => linkUrl(r.url));
  return { accepted: sound.filter((r) => r.state === "accepted"), pending: sound.filter((r) => r.state === "pending"), declined: sound.filter((r) => r.state === "declined") };
}

function listedFrom(own, linked) {
  const out = { spaces: [...own, ...linked.accepted.map(linkShown)], invites: linked.pending.map(inviteShown) };
  if (linked.declined.length > 0) out.declined = linked.declined.map(inviteShown);
  return out;
}

export async function listedOf(env, email, nowMs, memberOf) {
  const [own, linked] = await Promise.all([spacesOf(env, email, memberOf), linkSeatsOf(env, email, nowMs)]);
  return listedFrom(own, linked);
}

function asksFor(request, etag) {
  const asked = request.headers.get("if-none-match");
  return Boolean(asked) && asked.split(",").some((part) => part.trim().replace(/^W\//, "") === etag);
}

async function list(request, env, nowMs, memberOf) {
  const { email } = await signedIn(request, env, nowMs);
  const [rows, linked] = await Promise.all([ownRows(env, email), linkSeatsOf(env, email, nowMs)]);
  const etag = `"${(await sha(JSON.stringify([email, Math.floor(nowMs / LIST_SLOT_MS), rows, linked]))).slice(0, 24)}"`;
  const headers = { etag, "cache-control": "no-store" };
  if (asksFor(request, etag)) return new Response(null, { status: 304, headers });
  return json(200, { email, ...listedFrom(await ownShown(env, rows, email, memberOf), linked) }, headers);
}

async function bumped(env, key, slot, now) {
  const row = await env.DB.prepare(BUMP).bind(await keyed(env, `try:${key}`), slot, now).first();
  return row.n;
}

function mailDay(nowMs) {
  return Math.floor(nowMs / DAY_MS);
}

async function mailsCapped(env, nowMs) {
  return (await spent(env, PENDING_MAILS, mailDay(nowMs))) >= CAPS.pendingMailsPerDay;
}

export async function mailsSpent(env, handle, nowMs) {
  if ((await spent(env, `link-mail-space:${handle}`, mailDay(nowMs))) >= CAPS.pendingMailsPerSpaceDay) return true;
  return mailsCapped(env, nowMs);
}

async function pendingMail(env, email, pending, nowMs) {
  const day = mailDay(nowMs);
  const mine = `link-mail:${email}`;
  const every = PENDING_MAILS;
  if ((await spent(env, mine, day)) >= CAPS.pendingMailsPerEmailDay) return false;
  if ((await spent(env, every, day)) >= CAPS.pendingMailsPerDay) return false;
  const oldest = [...pending].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, PENDING_TRIED);
  let from = null;
  for (const seat of oldest) {
    if ((await spent(env, `link-mail-space:${seat.handle}`, day)) >= CAPS.pendingMailsPerSpaceDay) continue;
    from = `link-mail-space:${seat.handle}`;
    break;
  }
  if (!from) return false;
  const now = new Date(nowMs).toISOString();
  if ((await bumped(env, mine, day, now)) > CAPS.pendingMailsPerEmailDay) return false;
  if ((await bumped(env, from, day, now)) > CAPS.pendingMailsPerSpaceDay) return false;
  return (await bumped(env, every, day, now)) <= CAPS.pendingMailsPerDay;
}

async function acceptedAnywhere(env, email) {
  const row = await env.DB.prepare(
    `SELECT 1 AS held FROM link_seats s JOIN links l ON l.handle = s.handle AND l.state = 'live'
      WHERE s.email = ?1 AND s.state = 'accepted'
        AND NOT EXISTS (SELECT 1 FROM door_spaces d WHERE d.handle = l.handle OR d.slug = l.handle)
        AND NOT EXISTS (SELECT 1 FROM spaces p WHERE p.slug = l.handle)
      LIMIT 1`,
  )
    .bind(email)
    .first();
  return Boolean(row);
}

async function mayMail(env, email, nowMs, memberOf) {
  if (await acceptedAnywhere(env, email)) return true;
  const linked = await linkSeatsOf(env, email, nowMs);
  if ((await spacesOf(env, email, memberOf)).length > 0) return true;
  if (linked.pending.length === 0) return false;
  return pendingMail(env, email, linked.pending, nowMs);
}

async function posted(env, email, { subject, text, html }) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  const request = new Request(`${env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to: [email], subject, text, html }),
  });
  const response = await (env.RESEND ? env.RESEND.fetch(request) : fetch(request));
  return response.ok;
}

function mail(env, email, code) {
  return posted(env, email, {
    subject: "Your P99 sign-in code",
    text: `Your P99 sign-in code is ${code}.\n\nIt works once, for 10 minutes. If you didn't ask for it, ignore this mail. Never give it to anyone: P99 never asks for it.\n`,
    html: `<p style="font:16px/1.5 system-ui,sans-serif">Your P99 sign-in code is</p><p style="font:700 32px/1.2 ui-monospace,monospace;letter-spacing:4px">${code}</p><p style="font:14px/1.5 system-ui,sans-serif;color:#555">It works once, for 10 minutes. If you didn't ask for it, ignore this mail. Never give it to anyone: P99 never asks for it.</p>`,
  });
}

function newDevice(env, email, device, nowMs) {
  const when = `${new Date(nowMs).toISOString().slice(0, 16).replace("T", " ")} UTC`;
  const page = typeof env.DOOR_HOST === "string" && env.DOOR_HOST.trim() ? `https://${env.DOOR_HOST.trim().toLowerCase()}/?view=me` : null;
  const lines = [
    `Someone signed in to P99 with your e-mail, from ${device}, at ${when}.`,
    "If it was you, there is nothing to do.",
    `If it was not you, end that sign-in now: ${page ? `open ${page} and look under Signed in on, or run` : "run"} p99 signins. Then change the password of your mailbox, because the sign-in used a code mailed to you, and ask the Owner of each of your spaces for a new P99 code.`,
  ];
  return posted(env, email, {
    subject: "New sign-in to P99",
    text: `${lines.join("\n\n")}\n`,
    html: lines.map((line) => `<p style="font:16px/1.5 system-ui,sans-serif">${page ? line.replace(page, `<a href="${page}">${page}</a>`) : line}</p>`).join(""),
  });
}

async function sendCode(env, email, nowMs, memberOf) {
  const held = await env.DB.prepare("SELECT sent_at FROM door_codes WHERE email = ?1").bind(email).first();
  if (held && nowMs - Date.parse(held.sent_at) < RESEND_MS) return;
  if (await tooMany(env, `mail:${email}`, Math.floor(nowMs / HOUR_MS), LIMITS.mailsPerHour, nowMs, false)) return;
  if (await tooMany(env, `mail-day:${email}`, mailDay(nowMs), CAPS.signInMailsPerEmailDay, nowMs, false)) return;
  if (!(await mayMail(env, email, nowMs, memberOf))) return;
  const code = newCode();
  await env.DB.prepare(
    `INSERT INTO door_codes (email, hash, expires_at, tries, sent_at) VALUES (?1, ?2, ?3, 0, ?4)
     ON CONFLICT (email) DO UPDATE SET hash = excluded.hash, expires_at = excluded.expires_at, tries = 0, sent_at = excluded.sent_at`,
  )
    .bind(email, await codeHash(env, email, code), new Date(nowMs + CODE_MS).toISOString(), new Date(nowMs).toISOString())
    .run();
  await mail(env, email, code);
}

async function askCode(request, env, ctx, nowMs, memberOf) {
  const email = emailOf((await storeBody(request, 4096)).email);
  if (!email) fail(400, "enter your e-mail");
  if (await tooMany(env, `code-ip:${ipOf(request)}`, Math.floor(nowMs / SLOT_MS), LIMITS.codesPerIp, nowMs)) fail(429, "too many tries; wait a few minutes and try again");
  const capped = await mailsCapped(env, nowMs);
  const work = sendCode(env, email, nowMs, memberOf).catch((error) => console.error(error && error.stack ? error.stack : String(error)));
  if (ctx && ctx.waitUntil) ctx.waitUntil(work);
  else await work;
  return json(202, capped ? { sent: true, capped: true } : { sent: true });
}

async function check(request, env, ctx, nowMs, memberOf) {
  const given = await storeBody(request, 4096);
  const email = emailOf(given.email);
  const code = typeof given.code === "string" ? given.code.replace(/\s/g, "") : "";
  if (!email || !/^\d{6}$/.test(code)) fail(400, "enter your e-mail and the 6-digit code");
  if (await tooMany(env, `check-ip:${ipOf(request)}`, Math.floor(nowMs / SLOT_MS), LIMITS.checksPerIp, nowMs)) fail(429, "too many tries; wait a few minutes and try again");
  const now = new Date(nowMs).toISOString();
  const right = await codeHash(env, email, code);
  const row = await env.DB.prepare("UPDATE door_codes SET tries = tries + 1 WHERE email = ?1 AND expires_at > ?2 AND tries < ?3 RETURNING hash").bind(email, now, LIMITS.wrong).first();
  if (!same(row ? row.hash : "", right)) {
    await env.DB.prepare("DELETE FROM door_codes WHERE email = ?1 AND tries >= ?2").bind(email, LIMITS.wrong).run();
    fail(401, WRONG);
  }
  const companion = companionOf(request);
  if (companion && !(await env.DB.prepare("SELECT 1 AS held FROM set_up WHERE email = ?1").bind(email).first())) {
    await env.DB.prepare("UPDATE door_codes SET tries = tries - 1 WHERE email = ?1 AND hash = ?2").bind(email, row.hash).run();
    desktopFirst();
  }
  const taken = await env.DB.prepare("DELETE FROM door_codes WHERE email = ?1 AND hash = ?2 RETURNING email").bind(email, row.hash).first();
  if (!taken) fail(401, WRONG);
  const token = randomToken();
  const hash = await sha(`door:${token}`);
  const device = deviceOf(request);
  const known = typeof given.browser === "string" && BROWSER_KEY.test(given.browser) ? await keyed(env, `known:${email}:${given.browser}`) : "";
  const before = known ? await env.DB.prepare("SELECT 1 AS held FROM door_known WHERE key = ?1").bind(known).first() : null;
  const expires = new Date(nowMs + SESSION_MS).toISOString();
  await env.DB.batch([
    ...lapsed(env.DB, now),
    env.DB.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)").bind(hash, email, now, expires),
    ...noteSignIn(env.DB, hash, device, known, now),
    recorded(env.DB, now, "signed_in", await markOf(env, email), device),
    env.DB.prepare("DELETE FROM forgotten WHERE hash = ?1").bind(await forgotHash(env, email)),
    ...(companion ? [] : [env.DB.prepare("INSERT INTO set_up (email, at) VALUES (?1, ?2) ON CONFLICT (email) DO NOTHING").bind(email, now)]),
  ]);
  if (!before) {
    const told = newDevice(env, email, device, nowMs).catch(() => console.error("a mail about a new sign-in did not leave"));
    if (ctx && ctx.waitUntil) ctx.waitUntil(told);
    else await told;
  }
  return json(200, { token, email, expires_at: expires, ...(await listedOf(env, email, nowMs, memberOf)) });
}

async function signedIn(request, env, nowMs) {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") || "");
  if (!m) fail(401, "sign in again");
  const hash = await sha(`door:${m[1]}`);
  const row = await env.DB.prepare("SELECT s.email, s.created_at, s.expires_at, n.seen_at FROM door_sessions s LEFT JOIN door_signins n ON n.token_hash = s.token_hash WHERE s.token_hash = ?1 AND s.expires_at > ?2").bind(hash, new Date(nowMs).toISOString()).first();
  if (!row) fail(401, "sign in again");
  await touch(env.DB, request, hash, row.seen_at, nowMs);
  return { email: row.email, hash, made: row.created_at, expires: row.expires_at };
}

async function renew(request, env, nowMs) {
  const { hash, made, expires } = await signedIn(request, env, nowMs);
  const last = Math.min(nowMs + SESSION_MS, Date.parse(made) + LONGEST_MS);
  if (Date.parse(expires) - nowMs > RENEW_MS || last <= Date.parse(expires)) return json(200, { renewed: false, expires_at: expires });
  const now = new Date(nowMs).toISOString();
  const until = new Date(last).toISOString();
  const kept = await env.DB.prepare("UPDATE door_sessions SET expires_at = ?3 WHERE token_hash = ?1 AND expires_at > ?2 RETURNING expires_at").bind(hash, now, until).first();
  if (!kept) fail(401, "sign in again");
  return json(200, { renewed: true, expires_at: kept.expires_at });
}

async function find(request, env, nowMs, codeIn) {
  const given = await storeBody(request, 4096);
  const code = typeof given.code === "string" ? given.code.trim().slice(0, 64) : "";
  if (!code) fail(400, "enter your P99 code or paste its link");
  if (await tooMany(env, `find-ip:${ipOf(request)}`, Math.floor(nowMs / SLOT_MS), LIMITS.checksPerIp, nowMs)) fail(429, "too many tries; wait a few minutes and try again");
  const { results } = await env.DB.prepare(
    `SELECT d.handle, d.slug, d.name, d.url, a.url AS ask_url FROM door_spaces d JOIN member_checks a ON a.slug = d.slug ORDER BY d.name`,
  ).all();
  const held = await Promise.all(results.map((r) => codeIn(env, { slug: r.slug, url: r.ask_url }, code)));
  const spaces = results.filter((_, i) => held[i]).map(shown);
  if (spaces.length === 0) fail(404, "no space knows that P99 code; check it against your invite mail");
  return json(200, { spaces });
}

async function seatOf(env, email, given) {
  const handle = typeof given.handle === "string" ? given.handle.trim().toLowerCase().slice(0, 63) : "";
  let host = "";
  if (!handle && typeof given.url === "string" && given.url.length <= 2048) {
    try {
      const url = new URL(given.url.trim());
      if (url.protocol === "https:" && !url.port) host = url.hostname.toLowerCase();
    } catch {}
  }
  if (!handle && !host) fail(400, "give the handle or the address of the space");
  const row = await env.DB.prepare(
    `SELECT l.handle, l.name, l.url, l.version, s.state FROM link_seats s JOIN links l ON l.handle = s.handle AND l.state = 'live'
      WHERE s.email = ?1 AND ((?2 <> '' AND l.handle = ?2) OR (?3 <> '' AND l.host = ?3))
        AND NOT EXISTS (SELECT 1 FROM door_spaces d WHERE d.handle = l.handle OR d.slug = l.handle)
        AND NOT EXISTS (SELECT 1 FROM spaces p WHERE p.slug = l.handle)`,
  )
    .bind(email, handle, host)
    .first();
  if (!row) fail(404, NO_INVITE);
  return row;
}

async function unheld(env, nowMs) {
  if (restoreHolds(await restoreRecord(env.DB), new Date(nowMs))) fail(503, ACCEPT_HELD);
}

export function mailDomain(email) {
  const labels = String(email).slice(String(email).lastIndexOf("@") + 1).toLowerCase().split(".").filter(Boolean);
  const wide = labels.length >= 3 && labels.at(-1).length === 2 && SECOND_LEVELS.includes(labels.at(-2));
  return labels.slice(wide ? -3 : -2).join(".");
}

async function roomFor(env, email, nowMs) {
  if (await env.DB.prepare("SELECT 1 AS held FROM profiles WHERE email = ?1").bind(email).first()) return;
  const domain = mailDomain(email);
  if (MAIL_PROVIDERS.includes(domain)) return;
  if ((await counted(env, `new-profiles:${domain}`, Math.floor(nowMs / DAY_MS), 1, nowMs)) > CAPS.newProfilesPerDomainDay) fail(429, DOMAIN_FULL, DOMAIN_CAP);
}

async function accept(request, env, nowMs, own) {
  const { email } = await signedIn(request, env, nowMs);
  await unheld(env, nowMs);
  const seat = await seatOf(env, email, await storeBody(request, 4096));
  const now = new Date(nowMs).toISOString();
  await roomFor(env, email, nowMs);
  await env.DB.prepare("UPDATE link_seats SET state = 'accepted', at = ?3 WHERE handle = ?1 AND email = ?2 AND state <> 'accepted'").bind(seat.handle, email, now).run();
  if (!(await env.DB.prepare("SELECT 1 AS held FROM link_seats WHERE handle = ?1 AND email = ?2 AND state = 'accepted'").bind(seat.handle, email).first())) fail(404, NO_INVITE);
  if (!(await own.bare(env, email, now))) fail(503, NO_PROFILE);
  return json(200, { accepted: true, space: linkShown(seat) });
}

async function decline(request, env, nowMs, memberOf, own) {
  const { email } = await signedIn(request, env, nowMs);
  await unheld(env, nowMs);
  const seat = await seatOf(env, email, await storeBody(request, 4096));
  await env.DB.prepare("UPDATE link_seats SET state = 'declined', at = ?3 WHERE handle = ?1 AND email = ?2 AND state <> 'declined'").bind(seat.handle, email, new Date(nowMs).toISOString()).run();
  await own.unseated(env, email, async () => (await spacesOf(env, email, memberOf)).length === 0);
  return json(200, { declined: true, handle: seat.handle });
}

const ROUTES = {
  "POST /id/api/find": (request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn) => find(request, env, nowMs, codeIn),
  "POST /id/api/code": (request, env, ctx, nowMs, memberOf) => askCode(request, env, ctx, nowMs, memberOf),
  "POST /id/api/check": (request, env, ctx, nowMs, memberOf) => check(request, env, ctx, nowMs, memberOf),
  "GET /id/api/spaces": (request, env, ctx, nowMs, memberOf) => list(request, env, nowMs, memberOf),
  "POST /id/api/renew": (request, env, ctx, nowMs) => renew(request, env, nowMs),
  "POST /id/api/accept": (request, env, ctx, nowMs, memberOf, keepPrefs, own) => accept(request, env, nowMs, own),
  "POST /id/api/decline": (request, env, ctx, nowMs, memberOf, keepPrefs, own) => decline(request, env, nowMs, memberOf, own),
  "PUT /id/api/device": (request, env, ctx, nowMs) => putDevice(request, env, nowMs),
  "DELETE /id/api/device": (request, env, ctx, nowMs) => deleteDevice(request, env, nowMs),
  "POST /id/api/device/prove": (request, env, ctx, nowMs) => proveDevice(request, env, nowMs),
  "GET /id/api/prefs": async (request, env, ctx, nowMs) => {
    const { email } = await signedIn(request, env, nowMs);
    const row = await env.DB.prepare("SELECT value FROM prefs WHERE email = ?1").bind(email).first();
    return json(200, { prefs: prefsOf(row && row.value) });
  },
  "PATCH /id/api/prefs": async (request, env, ctx, nowMs, memberOf, keepPrefs) => {
    const { email } = await signedIn(request, env, nowMs);
    const given = await storeBody(request, 4096);
    const asked = prefsAsked(given);
    const other = Object.keys(given).filter((k) => !(k in asked));
    if (other.length > 0 || !Object.keys(asked).length) fail(400, "give sort_spaces, sort_projects, space_order or space_colours");
    return json(200, { prefs: await keepPrefs(env, email, asked, new Date(nowMs).toISOString()) });
  },
  "GET /id/api/profile": async (request, env, ctx, nowMs, memberOf, keepPrefs, own) => {
    const { email } = await signedIn(request, env, nowMs);
    return json(200, await own.read(env, email));
  },
  "PATCH /id/api/profile": async (request, env, ctx, nowMs, memberOf, keepPrefs, own) => {
    const { email } = await signedIn(request, env, nowMs);
    return json(200, await own.write(env, email, await storeBody(request, 4096), new Date(nowMs).toISOString(), ctx));
  },
  "GET /id/api/avatar": async (request, env, ctx, nowMs, memberOf, keepPrefs, own) => {
    const { email } = await signedIn(request, env, nowMs);
    return own.face(env, email);
  },
  "PUT /id/api/avatar": async (request, env, ctx, nowMs, memberOf, keepPrefs, own) => {
    const { email } = await signedIn(request, env, nowMs);
    return json(200, await own.put(env, email, request, new Date(nowMs).toISOString(), ctx));
  },
  "DELETE /id/api/avatar": async (request, env, ctx, nowMs, memberOf, keepPrefs, own) => {
    const { email } = await signedIn(request, env, nowMs);
    return json(200, await own.drop(env, email, new Date(nowMs).toISOString(), ctx));
  },
  "POST /id/api/signout": async (request, env, ctx, nowMs) => {
    const { email, hash } = await signedIn(request, env, nowMs);
    await signOut(env, email, hash, new Date(nowMs).toISOString());
    return json(200, { ok: true });
  },
  "GET /id/api/signins": async (request, env, ctx, nowMs) => {
    const { email, hash } = await signedIn(request, env, nowMs);
    return json(200, { signins: await signInsOf(env.DB, email, hash, new Date(nowMs).toISOString()) });
  },
  "POST /id/api/signins/end": async (request, env, ctx, nowMs) => {
    const { email, hash } = await signedIn(request, env, nowMs);
    return json(200, { ended: await endSignIns(env, email, hash, await storeBody(request, 4096), new Date(nowMs).toISOString()) });
  },
};

function foreign(request, url) {
  const origin = request.headers.get("origin");
  return (origin !== null && origin !== url.origin) || request.headers.get("sec-fetch-site") === "cross-site";
}

export async function doorId(request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn) {
  const url = new URL(request.url);
  try {
    const route = ROUTES[`${request.method} ${url.pathname}`];
    if (!route) fail(404, "no such route");
    if (foreign(request, url)) fail(403, OWN_PAGE);
    return await route(request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn);
  } catch (error) {
    if (error instanceof Failure || (error && Number.isInteger(error.status) && error.status < 500)) return json(error.status, error.code ? { error: error.message, code: error.code } : { error: error.message });
    console.error(error && error.stack ? error.stack : String(error));
    return json(500, { error: "internal error" });
  }
}

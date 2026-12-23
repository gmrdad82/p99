import { prefsAsked, prefsOf } from "./prefs.js";
import { derived, encoder, hex, randomToken, same, sha256Hex as sha } from "./bytes.js";
import { Failure, companionOf, desktopFirst, emailOf, fail, ipOf, json, storeBody } from "./kit.js";

const CODE_MS = 10 * 60 * 1000;
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const SLOT_MS = 15 * 60 * 1000;
const LIMITS = { mailsPerHour: 5, codesPerIp: 10, checksPerIp: 30, wrong: 5 };
const WRONG = "that code is wrong or expired";
const NO_SECRET = "the profile store has no secret yet; deploy it again";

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
    env.DB.prepare(
      `INSERT INTO door_limits (key, slot, n, at) VALUES (?1, ?2, 1, ?3)
       ON CONFLICT (key) DO UPDATE SET n = CASE WHEN slot = excluded.slot THEN n + 1 ELSE 1 END, at = CASE WHEN slot = excluded.slot THEN at ELSE excluded.at END, slot = excluded.slot
       RETURNING n`,
    ).bind(await keyed(env, `try:${key}`), slot, now),
  ]);
  return done.at(-1).results[0].n > limit;
}

function codeHash(env, email, code) {
  return keyed(env, `code:${email}:${code}`);
}

function newCode() {
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 1000000).padStart(6, "0");
}

export async function spacesOf(env, email, memberOf) {
  const { results } = await env.DB.prepare(
    `SELECT d.handle, d.slug, d.name, d.url, a.url AS ask_url,
            EXISTS (SELECT 1 FROM seats s WHERE s.space = d.slug AND s.email = ?1) AS seated
       FROM door_spaces d LEFT JOIN member_checks a ON a.slug = d.slug LEFT JOIN spaces p ON p.slug = d.slug
      ORDER BY coalesce(p.rank, 1000), d.name`,
  )
    .bind(email)
    .all();
  const answers = await Promise.all(results.map((r) => (r.ask_url ? memberOf(env, { slug: r.slug, url: r.ask_url }, email) : null)));
  return results.filter((r, i) => answers[i] === true || (answers[i] === null && Boolean(r.seated))).map(shown);
}

function shown({ handle, slug, name, url }) {
  return { handle, slug, name: Array.from(String(name ?? "")).slice(0, 64).join("").trim(), url };
}

async function mail(env, email, code) {
  if (!env.RESEND_API_KEY || !env.MAIL_FROM) return false;
  const request = new Request(`${env.RESEND_API_URL || "https://api.resend.com"}/emails`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.MAIL_FROM,
      to: [email],
      subject: "Your P99 sign-in code",
      text: `Your P99 sign-in code is ${code}.\n\nIt works once, for 10 minutes. If you didn't ask for it, ignore this mail.\n`,
      html: `<p style="font:16px/1.5 system-ui,sans-serif">Your P99 sign-in code is</p><p style="font:700 32px/1.2 ui-monospace,monospace;letter-spacing:4px">${code}</p><p style="font:14px/1.5 system-ui,sans-serif;color:#555">It works once, for 10 minutes. If you didn't ask for it, ignore this mail.</p>`,
    }),
  });
  const response = await (env.RESEND ? env.RESEND.fetch(request) : fetch(request));
  return response.ok;
}

async function sendCode(env, email, nowMs, memberOf) {
  const held = await env.DB.prepare("SELECT sent_at FROM door_codes WHERE email = ?1").bind(email).first();
  if (held && nowMs - Date.parse(held.sent_at) < RESEND_MS) return;
  if (await tooMany(env, `mail:${email}`, Math.floor(nowMs / HOUR_MS), LIMITS.mailsPerHour, nowMs, false)) return;
  if ((await spacesOf(env, email, memberOf)).length === 0) return;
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
  const work = sendCode(env, email, nowMs, memberOf).catch((error) => console.error(error && error.stack ? error.stack : String(error)));
  if (ctx && ctx.waitUntil) ctx.waitUntil(work);
  else await work;
  return json(202, { sent: true });
}

async function check(request, env, nowMs, memberOf) {
  const given = await storeBody(request, 4096);
  const email = emailOf(given.email);
  const code = typeof given.code === "string" ? given.code.replace(/\s/g, "") : "";
  if (!email || !/^\d{6}$/.test(code)) fail(400, "enter your e-mail and the 6-digit code");
  if (await tooMany(env, `check-ip:${ipOf(request)}`, Math.floor(nowMs / SLOT_MS), LIMITS.checksPerIp, nowMs)) fail(429, "too many tries; wait a few minutes and try again");
  const now = new Date(nowMs).toISOString();
  const row = await env.DB.prepare("SELECT hash, tries FROM door_codes WHERE email = ?1 AND expires_at > ?2").bind(email, now).first();
  if (!row) fail(401, WRONG);
  if (!same(row.hash, await codeHash(env, email, code))) {
    await env.DB.prepare("UPDATE door_codes SET tries = tries + 1 WHERE email = ?1").bind(email).run();
    await env.DB.prepare("DELETE FROM door_codes WHERE email = ?1 AND tries >= ?2").bind(email, LIMITS.wrong).run();
    fail(401, WRONG);
  }
  const companion = companionOf(request);
  if (companion && !(await env.DB.prepare("SELECT 1 AS held FROM set_up WHERE email = ?1").bind(email).first())) desktopFirst();
  const taken = await env.DB.prepare("DELETE FROM door_codes WHERE email = ?1 AND hash = ?2 RETURNING email").bind(email, row.hash).first();
  if (!taken) fail(401, WRONG);
  const token = randomToken();
  const expires = new Date(nowMs + SESSION_MS).toISOString();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM door_sessions WHERE expires_at <= ?1").bind(now),
    env.DB.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha(`door:${token}`), email, now, expires),
    env.DB.prepare("DELETE FROM forgotten WHERE hash = ?1").bind(await forgotHash(env, email)),
    ...(companion ? [] : [env.DB.prepare("INSERT INTO set_up (email, at) VALUES (?1, ?2) ON CONFLICT (email) DO NOTHING").bind(email, now)]),
  ]);
  return json(200, { token, email, expires_at: expires, spaces: await spacesOf(env, email, memberOf) });
}

async function signedIn(request, env, nowMs) {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") || "");
  if (!m) fail(401, "sign in again");
  const hash = await sha(`door:${m[1]}`);
  const row = await env.DB.prepare("SELECT email FROM door_sessions WHERE token_hash = ?1 AND expires_at > ?2").bind(hash, new Date(nowMs).toISOString()).first();
  if (!row) fail(401, "sign in again");
  return { email: row.email, hash };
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

const ROUTES = {
  "POST /id/api/find": (request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn) => find(request, env, nowMs, codeIn),
  "POST /id/api/code": (request, env, ctx, nowMs, memberOf) => askCode(request, env, ctx, nowMs, memberOf),
  "POST /id/api/check": (request, env, ctx, nowMs, memberOf) => check(request, env, nowMs, memberOf),
  "GET /id/api/spaces": async (request, env, ctx, nowMs, memberOf) => {
    const { email } = await signedIn(request, env, nowMs);
    return json(200, { email, spaces: await spacesOf(env, email, memberOf) });
  },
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
    const { hash } = await signedIn(request, env, nowMs);
    await env.DB.prepare("DELETE FROM door_sessions WHERE token_hash = ?1").bind(hash).run();
    return json(200, { ok: true });
  },
};

export async function doorId(request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn) {
  const url = new URL(request.url);
  try {
    const route = ROUTES[`${request.method} ${url.pathname}`];
    if (!route) fail(404, "no such route");
    return await route(request, env, ctx, nowMs, memberOf, keepPrefs, own, codeIn);
  } catch (error) {
    if (error instanceof Failure || (error && Number.isInteger(error.status) && error.status < 500)) return json(error.status, error.code ? { error: error.message, code: error.code } : { error: error.message });
    console.error(error && error.stack ? error.stack : String(error));
    return json(500, { error: "internal error" });
  }
}

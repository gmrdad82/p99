import { ticketStream } from "./boards.js";
import appScript from "./web/app.js";
import appStyle from "./web/app.css";
import firstStyle from "./web/app-first.css";
import { base64, randomToken } from "./bytes.js";
import { K, TOO_OLD, clientTooOld, companionOf, doorUrl, ipOf, overLimit } from "./kit.js";
import { EARLY } from "./look.js";
import { DARK_CSS, JS_TYPE, SHARED_FILES, TOKENS, fileResponse, stampOf } from "./shell.js";
import { combinedCode, grantOf, parked, reachOf, reachesProject } from "./grants.js";
import { listedSpaces, spaceOf, switchFor } from "./spaces.js";
import { rankOf, roleOf } from "./roles.js";
import { CARD_PATH, claims } from "./mount.js";
import { companionMay, hopEmail, hopTicket, keepSetUp, seatsOf } from "./profiles.js";

const COOKIE = "__Host-p99";
const DEVICE_COOKIE = "__Host-p99-device";
const KEPT_COOKIE = "__Host-p99-kept";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;
const DEVICE_MS = 365 * 24 * 60 * 60 * 1000;
const TRY_SLOT_MS = 15 * 60 * 1000;
const TRY_LIMITS = { mail: 5, ip: 30 };
export const DENIED = "that e-mail and code don't match";
const SIGNED_OUT = "sign in again";
const NO_HOP = "that ticket is used, expired or not for you; sign in here";
const NO_CODE = "that code doesn't match";
const CORS_HEADERS = "authorization, content-type, x-p99-code, x-p99-app, x-p99-path, x-content-sha256";
const HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "strict-transport-security": "max-age=31536000",
};
const OWN_FILES = {
  "/_p99/app.js": { source: appScript, type: JS_TYPE },
  "/_p99/app.css": { source: appStyle, type: "text/css; charset=utf-8" },
};

export function isApp(env, url, request) {
  return claims(env, url, request) || viaDoor(env, url, request);
}

export function doorOf(env) {
  return doorUrl(env);
}

export function handleOf(env) {
  return typeof env.HANDLE === "string" && env.HANDLE ? env.HANDLE : spaceOf(env).slug;
}

function viaDoor(env, url, request) {
  const path = url.pathname;
  if (!path.startsWith("/_p99/app/") && !path.startsWith("/_p99/api/")) return false;
  if (path === "/_p99/app/session") return true;
  const origin = request.headers.get("origin");
  return bearerToken(request) !== null || (origin !== null && origin === doorOf(env));
}

function fromDoor(env, request) {
  const door = doorOf(env);
  return door !== null && request.headers.get("origin") === door;
}

export async function answered(run) {
  try {
    return await run();
  } catch (error) {
    if (!(error instanceof K.Failure)) throw error;
    return K.errorResponse(error.status, error.message, error.code);
  }
}

function allowed(response, origin) {
  if (!origin || response.status === 101) return response;
  const out = new Response(response.body, response);
  out.headers.set("access-control-allow-origin", origin);
  out.headers.set("vary", "origin");
  out.headers.set("cross-origin-resource-policy", "cross-origin");
  return out;
}

function preflight(origin) {
  return allowed(new Response(null, { status: 204, headers: { "access-control-allow-methods": "GET, POST, PUT, PATCH, DELETE", "access-control-allow-headers": CORS_HEADERS, "access-control-max-age": "86400" } }), origin);
}

export async function crossOrigin(request, origin, run) {
  if (request.method === "OPTIONS") return preflight(origin);
  return allowed(await answered(run), origin);
}

const HOP_SCRIPT = EARLY + 'if(/^#hop=/.test(location.hash))document.documentElement.classList.add("p99-hand")';

function siblings(env) {
  return [...new Set(listedSpaces(env).map((s) => s.url.origin))].map((o) => " " + o).join("");
}

function csp(hash, script, others) {
  return `default-src 'none'; script-src 'self' 'sha256-${script}'; style-src 'self' 'sha256-${hash}'; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self'; object-src 'none'; frame-src 'self'; connect-src 'self'${others}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;
}

let first = null;

async function inlineStyle(env) {
  const v = stampOf(env);
  if (!first || first.v !== v) {
    const css = (TOKENS + firstStyle + DARK_CSS).split("__P99_VERSION__").join(v).replace(/\r\n?/g, "\n");
    first = { v, css, csp: csp(await sha(css), await sha(HOP_SCRIPT), siblings(env)) };
  }
  return first;
}

async function sha(text) {
  return base64(await crypto.subtle.digest("SHA-256", K.encoder.encode(text)));
}

function secured(response, style) {
  if (response.status === 101) return response;
  const out = new Response(response.body, response);
  const own = response.headers.has("content-security-policy");
  for (const [name, value] of Object.entries(HEADERS)) out.headers.set(name, value);
  if (!own) out.headers.set("content-security-policy", style.csp);
  return out;
}

export async function appRequest(request, env, ctx, url) {
  const style = await inlineStyle(env);
  const door = fromDoor(env, request) ? doorOf(env) : null;
  if (door) return crossOrigin(request, door, async () => secured(await answered(() => route(request, env, ctx, url, style)), style));
  return secured(await answered(() => route(request, env, ctx, url, style)), style);
}

async function route(request, env, ctx, url, style) {
  const path = url.pathname;
  const method = request.method;
  if (path === "/_p99/api/stream") return stream(request, env, url);
  if (path.startsWith("/_p99/api/")) return api(request, env, ctx, url, path.slice("/_p99/api".length));
  if (method === "POST" && path === "/_p99/app/signin") return signIn(request, env, url);
  if (method === "POST" && path === "/_p99/app/session") return codeSession(request, env, url, ctx);
  if (method === "POST" && path === "/_p99/app/signout") return signOut(request, env, url);
  if (method === "GET" && path === "/_p99/app/spaces") return spaces(request, env, url);
  if (method === "POST" && path === "/_p99/app/ticket") return ticket(request, env, url);
  if (method === "POST" && path === "/_p99/app/hop") return hop(request, env, url);
  if (method !== "GET" && method !== "HEAD") K.fail(404, "no such route");
  if (path === "/" || path === "/_p99" || path === "/_p99/" || CARD_PATH.test(path)) return page(request, env, method, style);
  return files(request, env, url, method);
}

async function keptMark(env, held) {
  return (await K.codeHash(env, "kept:" + held)).slice(0, 43);
}

async function keptOf(request, env) {
  return cookieToken(request, KEPT_COOKIE) || keptMark(env, cookieToken(request));
}

async function page(request, env, method, style) {
  const v = stampOf(env);
  const known = cookieToken(request) !== null;
  const kept = known ? ` data-kept="${await keptOf(request, env)}"` : "";
  const body = known ? '<div class="app-wait" role="status" aria-busy="true" aria-label="Loading…"></div>' : signInMarkup(v);
  const html = `<!doctype html>
<html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="text-scale" content="scale">
<meta name="color-scheme" content="light dark">
<title>P99</title>
<link rel="icon" type="image/png" sizes="32x32" href="/_p99/art/p99-32.png?v=${v}">
<link rel="icon" type="image/png" sizes="64x64" href="/_p99/art/p99-64.png?v=${v}">
<style>${style.css}</style>
<script>${HOP_SCRIPT}</script>
<link rel="stylesheet" id="app-css" href="/_p99/app.css?v=${v}" media="print">
<script type="module" src="/_p99/app.js?v=${v}"></script>
${known ? ["board", "board-kit", "board-frame", "avatar"].map((n) => `<link rel="modulepreload" href="/_p99/${n}.js?v=${v}">`).join("\n") : ""}
</head>
<body>
<main id="app" class="app" data-screen="${known ? "spaces" : "signin"}"${kept}>${body}</main>
${handMarkup(spaceOf(env).name)}
</body>
</html>
`;
  return new Response(method === "HEAD" ? null : html, {
    status: 200,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
  });
}

function handMarkup(name) {
  const text = String(name || "P99").replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const mark = SHARED_FILES["art/p99.svg"].source.replace(/<!--[\s\S]*?-->\s*/g, "").replace(/ width="[^"]*" height="[^"]*"/, ` class="app-hand-mark" aria-hidden="true"`).trim();
  return `<div class="app-hand" id="app-hand" role="status" aria-live="polite"><div class="app-hand-card">${mark}<p class="app-hand-say">Switching to <b>${text}</b>…</p><span class="app-hand-line"></span></div></div>`;
}

function signInMarkup(v) {
  return `<form class="app-card app-signin" id="signin" method="post" action="/_p99/app/signin" novalidate>
<h1 class="app-brand"><picture><img class="app-logo" src="/_p99/art/p99.svg?v=${v}" alt="P99" width="269.5" height="124"></picture><span>Sign in</span></h1>
<p class="app-note">Use the e-mail your P99 link was sent to and the 6‑digit code your authenticator app shows for P99.</p>
<label class="app-field"><span>E-mail</span><input name="email" type="email" autocomplete="username" inputmode="email" required></label>
<label class="app-field"><span>Code</span><input name="totp" autocomplete="one-time-code" inputmode="numeric" maxlength="7" pattern="[0-9 ]*" required></label>
<p class="app-error" role="alert" hidden></p>
<button class="app-primary" type="submit">Sign in</button>
</form>`;
}

function files(request, env, url, method) {
  const path = url.pathname;
  const file = OWN_FILES[path] || (path.startsWith("/_p99/") ? SHARED_FILES[path.slice("/_p99/".length)] : null);
  if (!file) K.fail(404, "no such file");
  return fileResponse(file, env, method, url);
}

function guard(request, url, env, open = false) {
  if (request.headers.get("x-p99-app") !== "1") K.fail(403, "this request needs the X-P99-App header");
  if (request.method === "GET" || request.method === "HEAD") return;
  const origin = request.headers.get("origin");
  if ((open || bearerToken(request) !== null) && (origin === null || origin === doorOf(env))) return;
  if (origin !== url.origin) K.fail(403, "this request must come from the P99 page");
}

function fromBrowser(request) {
  return request.headers.has("sec-fetch-mode");
}

function bearerToken(request) {
  const m = /^Bearer ([A-Za-z0-9_-]{43})$/.exec(request.headers.get("authorization") || "");
  return m ? m[1] : null;
}

function sessionToken(request) {
  return bearerToken(request) ?? cookieToken(request);
}

function cookieToken(request, name = COOKIE) {
  for (const part of (request.headers.get("cookie") || "").split(";")) {
    const at = part.indexOf("=");
    if (at < 0 || part.slice(0, at).trim() !== name) continue;
    const token = part.slice(at + 1).trim();
    return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
  }
  return null;
}

function cookie(token, maxAge, name = COOKIE) {
  return `${name}=${token}; Max-Age=${maxAge}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

function tokenHash(env, token) {
  return K.codeHash(env, "session:" + token);
}

function deviceHash(env, token) {
  return K.codeHash(env, "app-device:" + token);
}

async function heldDevice(request, env) {
  const token = cookieToken(request, DEVICE_COOKIE);
  return token ? deviceHash(env, token) : "";
}

async function liveCodes(request, env, now) {
  const token = sessionToken(request);
  if (!token) return null;
  const { results } = await env.DB.prepare(
    `SELECT k.* FROM codes k
      WHERE k.revoked_at IS NULL AND k.email = (
        SELECT o.email FROM app_sessions s JOIN codes o ON o.id = s.code_id AND o.revoked_at IS NULL
         WHERE s.token_hash = ?1 AND s.expires_at > ?2)
      ORDER BY k.id DESC`,
  )
    .bind(await tokenHash(env, token), now)
    .all();
  if (results.length === 0) return null;
  return trustedCodes(results);
}

async function signedIn(request, env, url, now) {
  const codes = await liveCodes(request, env, now);
  if (!codes) K.fail(401, SIGNED_OUT);
  guard(request, url, env);
  if (bearerToken(request) !== null && !fromBrowser(request) && clientTooOld(request)) K.fail(426, TOO_OLD, "update_required");
  return codes;
}

export function admittedCode(codes, dir) {
  const admitted = codes.map((c) => ({ ...c, grant: grantOf(c, dir) })).filter((c) => !parked(c.grant));
  for (const c of admitted) c.reach = reachOf(c.grant);
  return combinedCode(admitted);
}

export function trustedCodes(rows) {
  return rows.map((row) => ({ ...row, trusted: true })).sort((a, b) => rankOf(roleOf(b)) - rankOf(roleOf(a)));
}

async function api(request, env, ctx, url, path) {
  const now = new Date().toISOString();
  const codes = await signedIn(request, env, url, now);
  if (path === "/verify") K.fail(404, "no such route");
  const dir = await K.loadDirectory(env);
  const code = admittedCode(codes, dir);
  if (!code) K.fail(404, "no such space");
  if (env.RATE) {
    const outcome = await env.RATE.limit({ key: `code:${code.id}` });
    if (!outcome.success) K.fail(429, "too many requests with this code; try again in a minute");
  }
  return K.browserRun(request, env, ctx, url, path, dir, code, now);
}

async function stream(request, env, url) {
  return ticketStream(request, env, url);
}

const TOO_MANY = "too many tries; wait a few minutes and try again";

async function ipTry(env, request, prefix, slot) {
  return { key: prefix + (await K.codeHash(env, "try-ip:" + ipOf(request))), limit: TRY_LIMITS.ip, slot };
}

async function tooMany(env, slot, first, second) {
  const tries = [{ ...first, slot }, await second];
  if (await overLimit(env.DB, "app_tries", tries, [env.DB.prepare("DELETE FROM app_tries WHERE slot < ?1").bind(slot - 1)])) K.fail(429, TOO_MANY);
}

let dummy = null;

async function dummySecret(env) {
  if (!dummy || dummy.pepper !== env.CODE_PEPPER) {
    dummy = { pepper: env.CODE_PEPPER, sealed: await K.sealTotp(env, crypto.getRandomValues(new Uint8Array(20))) };
  }
  return dummy.sealed;
}

export async function proven(request, env, given) {
  const email = typeof given.email === "string" ? given.email.trim().toLowerCase() : "";
  const typed = typeof given.totp === "string" ? given.totp.replace(/\s/g, "") : "";
  if (!K.isEmail(email) || !/^\d{6}$/.test(typed)) K.fail(400, "enter your e-mail and the 6-digit code");
  const { DB } = env;
  const nowMs = Date.now();
  const slot = Math.floor(nowMs / TRY_SLOT_MS);
  await tooMany(env, slot, { key: "mail:" + (await K.codeHash(env, "try-mail:" + email)), limit: TRY_LIMITS.mail }, ipTry(env, request, "ip:", slot));
  const { results } = await DB.prepare(
    "SELECT id, totp_secret, totp_step, totp_fails FROM codes WHERE email = ?1 AND revoked_at IS NULL AND totp_secret IS NOT NULL ORDER BY id",
  )
    .bind(email)
    .all();
  const rows = results.length > 0 ? results : [{ id: 0, totp_secret: await dummySecret(env), totp_step: 0, totp_fails: 0 }];
  const hit = await totpHit(env, rows, typed, nowMs);
  if (!hit) {
    await DB.prepare("UPDATE codes SET totp_fails = totp_fails + 1 WHERE email = ?1 AND revoked_at IS NULL AND totp_secret IS NOT NULL")
      .bind(email)
      .run();
    K.fail(401, DENIED);
  }
  const claim = DB.prepare("UPDATE codes SET totp_step = ?2, totp_fails = 0 WHERE id = ?1 AND totp_step < ?2 AND revoked_at IS NULL").bind(hit.row.id, hit.at);
  return { email, nowMs, id: hit.row.id, sealed: hit.row.totp_secret, claim };
}

async function signIn(request, env, url) {
  guard(request, url, env);
  const who = await proven(request, env, await K.readJson({ request, signed: false }, 4096));
  await companionMay(request, env, who.email, new Date(who.nowMs).toISOString());
  return session(request, env, who.id, who.nowMs, who.claim, DENIED, randomToken());
}

async function totpHit(env, rows, typed, nowMs) {
  let hit = null;
  for (const row of rows) {
    const at = await K.totpMatch(env, row, typed, nowMs);
    if (at !== null && !hit && row.id && row.totp_fails < K.totpMaxFails) hit = { row, at };
  }
  return hit;
}

async function codeSession(request, env, url, ctx = null) {
  guard(request, url, env, true);
  const body = await K.readJson({ request, signed: false }, 4096);
  const pasted = typeof body.code === "string" ? body.code.trim() : "";
  const secret = K.normaliseCode(/#p99=([^&\s]+)/.exec(pasted)?.[1] ?? pasted);
  const typed = typeof body.totp === "string" ? body.totp.replace(/\s/g, "") : "";
  if (!secret || (typed && !/^\d{6}$/.test(typed))) K.fail(400, "enter your P99 code or paste its link");
  const { DB } = env;
  const nowMs = Date.now();
  const slot = Math.floor(nowMs / TRY_SLOT_MS);
  const hash = await K.codeHash(env, secret);
  await tooMany(env, slot, { key: "code:" + (await K.codeHash(env, "try-code:" + hash)), limit: TRY_LIMITS.mail }, ipTry(env, request, "ip:", slot));
  const code = await DB.prepare("SELECT * FROM codes WHERE hash = ?1 AND revoked_at IS NULL").bind(hash).first();
  if (!code) K.fail(401, NO_CODE);
  const dir = await K.loadDirectory(env);
  if (parked(grantOf(code, dir))) K.fail(403, "this code reaches no project yet");
  let claim;
  if (code.totp_secret) {
    if (!typed) K.fail(401, "this code also needs the 6-digit code from your authenticator");
    const hit = await totpHit(env, [code], typed, nowMs);
    if (!hit) {
      await DB.prepare("UPDATE codes SET totp_fails = totp_fails + 1 WHERE id = ?1").bind(code.id).run();
      K.fail(401, NO_CODE);
    }
    claim = DB.prepare("UPDATE codes SET totp_step = ?2, totp_fails = 0 WHERE id = ?1 AND totp_step < ?2 AND revoked_at IS NULL").bind(code.id, hit.at);
  } else {
    claim = DB.prepare("UPDATE codes SET totp_fails = totp_fails WHERE id = ?1 AND revoked_at IS NULL").bind(code.id);
  }
  const email = code.email.toLowerCase();
  const now = new Date(nowMs).toISOString();
  await companionMay(request, env, email, now);
  const { slug, name } = spaceOf(env);
  const opened = await session(request, env, code.id, nowMs, claim, NO_CODE, null, {
    email,
    name: code.name,
    role: K.managersOf(env).includes(email) ? "owner" : roleOf(code),
    space: { slug, name, handle: handleOf(env) },
  });
  if (!companionOf(request)) await keepSetUp(env, email, now, ctx);
  return opened;
}

async function session(request, env, codeId, nowMs, claim, refusal, device = null, answer = null) {
  const { DB } = env;
  const now = new Date(nowMs).toISOString();
  const token = randomToken();
  const hash = await tokenHash(env, token);
  const old = sessionToken(request);
  const remembered = device
    ? [
        DB.prepare("DELETE FROM code_devices WHERE token_hash = ?1 AND EXISTS (SELECT 1 FROM app_sessions WHERE token_hash = ?2)").bind(await heldDevice(request, env), hash),
        DB.prepare("INSERT INTO code_devices (code_id, token_hash, created_at) SELECT ?1, ?2, ?3 WHERE EXISTS (SELECT 1 FROM app_sessions WHERE token_hash = ?4)").bind(
          codeId,
          await deviceHash(env, device),
          now,
          hash,
        ),
      ]
    : [];
  const [claimed] = await DB.batch([
    claim,
    DB.prepare("INSERT INTO app_sessions (token_hash, code_id, created_at, expires_at) SELECT ?1, ?2, ?3, ?4 WHERE changes() > 0").bind(
      hash,
      codeId,
      now,
      new Date(nowMs + SESSION_MS).toISOString(),
    ),
    DB.prepare(
      "DELETE FROM app_sessions WHERE (token_hash = ?1 OR expires_at <= ?2) AND EXISTS (SELECT 1 FROM app_sessions WHERE token_hash = ?3)",
    ).bind(old ? await tokenHash(env, old) : "", now, hash),
    ...remembered,
  ]);
  if (!claimed.meta || claimed.meta.changes !== 1) K.fail(401, refusal);
  if (answer) return K.json(200, { ...answer, token, expires_at: new Date(nowMs + SESSION_MS).toISOString() });
  const kept = await keptMark(env, codeId);
  const done = K.json(200, { ok: true, kept }, { "set-cookie": cookie(token, SESSION_MS / 1000) });
  done.headers.append("set-cookie", cookie(kept, SESSION_MS / 1000, KEPT_COOKIE));
  if (device) done.headers.append("set-cookie", cookie(device, DEVICE_MS / 1000, DEVICE_COOKIE));
  return done;
}

async function switchOf(env, email, owner) {
  return switchFor(env, owner, owner && env.SPACES ? await seatsOf(env, email) : []);
}

async function ticket(request, env, url) {
  const codes = await signedIn(request, env, url, new Date().toISOString());
  const body = await K.readJson({ request, signed: false }, 4096);
  const email = codes[0].email.toLowerCase();
  const owner = K.managersOf(env).includes(email) || codes.some((c) => roleOf(c) === "owner");
  const to = (await switchOf(env, email, owner)).find((s) => s.url === body.to);
  if (!to) K.fail(404, "no such space");
  const value = await hopTicket(env, email, codes[0].name, to.url);
  if (!value) K.fail(503, "the profile store doesn't answer; the space asks you to sign in");
  return K.json(201, { url: `${to.url}#hop=${value}` });
}

async function hop(request, env, url) {
  guard(request, url, env);
  const body = await K.readJson({ request, signed: false }, 4096);
  const value = typeof body.ticket === "string" && /^[A-Za-z0-9_-]{43}$/.test(body.ticket) ? body.ticket : null;
  if (!value) K.fail(401, NO_HOP);
  const { DB } = env;
  const nowMs = Date.now();
  const slot = Math.floor(nowMs / TRY_SLOT_MS);
  if (await overLimit(DB, "app_tries", [await ipTry(env, request, "hop:", slot)])) K.fail(429, TOO_MANY);
  const email = await hopEmail(env, value, url.href);
  if (!email) K.fail(401, NO_HOP);
  const held = await heldDevice(request, env);
  const known = await DB.prepare(
    `SELECT k.id FROM code_devices d JOIN codes k ON k.id = d.code_id
      WHERE d.token_hash = ?1 AND d.created_at > ?2 AND lower(k.email) = ?3 AND k.revoked_at IS NULL AND k.totp_secret IS NOT NULL`,
  )
    .bind(held, new Date(nowMs - DEVICE_MS).toISOString(), email.toLowerCase())
    .first();
  if (!known) K.fail(401, NO_HOP);
  const claim = DB.prepare(
    "UPDATE codes SET totp_fails = totp_fails WHERE id = ?1 AND revoked_at IS NULL AND EXISTS (SELECT 1 FROM code_devices WHERE code_id = ?1 AND token_hash = ?2)",
  ).bind(known.id, held);
  return session(request, env, known.id, nowMs, claim, NO_HOP);
}

async function signOut(request, env, url) {
  guard(request, url, env);
  const bearer = bearerToken(request);
  if (bearer) {
    await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?1").bind(await tokenHash(env, bearer)).run();
    return K.json(200, { ok: true });
  }
  const token = cookieToken(request);
  if (token) await env.DB.prepare("DELETE FROM app_sessions WHERE token_hash = ?1").bind(await tokenHash(env, token)).run();
  const held = await heldDevice(request, env);
  if (held) await env.DB.prepare("DELETE FROM code_devices WHERE token_hash = ?1").bind(held).run();
  const done = K.json(200, { ok: true }, { "set-cookie": cookie("", 0) });
  done.headers.append("set-cookie", cookie("", 0, DEVICE_COOKIE));
  done.headers.append("set-cookie", cookie("", 0, KEPT_COOKIE));
  return done;
}

async function spaces(request, env, url) {
  const codes = await signedIn(request, env, url, new Date().toISOString());
  const dir = await K.loadDirectory(env);
  const email = codes[0].email.toLowerCase();
  const managers = K.managersOf(env);
  const reached = new Set();
  for (const code of codes) {
    const reach = reachOf(grantOf(code, dir));
    for (const p of dir.projects.values()) if (reachesProject(reach, p.id)) reached.add(p.name);
  }
  return K.json(200, {
    name: codes[0].name,
    space: spaceOf(env),
    switch: await switchOf(env, email, managers.includes(email) || codes.some((c) => roleOf(c) === "owner")),
    projects: [...reached],
  });
}

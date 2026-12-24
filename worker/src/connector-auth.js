import { K, boardHandle, isLocal, ownBoard, readBody } from "./kit.js";
import { base64, base64Url, fromBase64Url, randomToken, same } from "./bytes.js";
import { escapeHtml } from "./mail.js";
import { ownReach, rolesIn, rolesNamed } from "./grants.js";
import { said } from "./said.js";
import { ROLE_WORDS, rights, roleOf } from "./roles.js";
import { SHARED_FILES } from "./shell.js";
import { DENIED, admittedCode, proven, trustedCodes } from "./standalone.js";
import { setUpHere } from "./profiles.js";
import { spaceOf } from "./spaces.js";

export const MCP = "/_p99/mcp";
export const FORM_BYTES = 8 * 1024;
export const SCOPE = "cards";
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
const REQUEST_MS = 10 * MINUTE;
const PASS_MS = 5 * MINUTE;
const GRANT_MS = MINUTE;
const ACCESS_MS = 30 * MINUTE;
const REFRESH_MS = 30 * DAY;
const CONNECTION_MS = 90 * DAY;
const REPEAT_MS = MINUTE;
const MAX_STATE_CHARS = 2000;
const MAX_CLIENT_ID_CHARS = 512;
const MAX_REDIRECTS = 5;
const RENEW_ROUNDS = 5;
const MOST_SHOWN = 5;
const MOST_NAMED = 10;
const MOST_LISTED = 500;
const PASS_COOKIE = "__Host-p99-connect";
const OLD_TOKEN = "old_token";
const CODE_CLIENT = "https://claude.ai/oauth/claude-code-client-metadata";
const LOOPBACK = /^(http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])):([1-9]\d{0,4})(\/callback)$/;

export const CLIENTS = {
  claude: { name: "Claude", via: null, addresses: ["https://claude.ai/api/mcp/auth_callback"], home: "https://claude.ai" },
  "claude-code": { name: "Claude Code", via: null, addresses: ["http://localhost/callback", "http://127.0.0.1/callback", "http://[::1]/callback"], own: CODE_CLIENT },
  chatgpt: { name: "ChatGPT", via: "chatgpt", addresses: ["https://chatgpt.com/connector_platform_oauth_redirect"], home: "https://chatgpt.com" },
};

const iso = (ms) => new Date(ms).toISOString();

export function connectorHome(env, url) {
  const board = ownBoard(env);
  const handle = boardHandle(env);
  if (!board || !handle) return null;
  const local = env.LOOP_TEST === "1" && isLocal(url);
  const origin = local ? url.origin : new URL(board).origin;
  const space = spaceOf(env).name;
  return { origin, handle, space, title: `P99 ${space}`, resource: origin + MCP, board: local ? `${origin}/_p99` : board };
}

export function placeOf(address) {
  if (typeof address !== "string") return null;
  const loop = LOOPBACK.exec(address);
  if (loop && Number(loop[2]) > 65535) return null;
  const bare = loop ? loop[1] + loop[3] : address;
  const name = Object.keys(CLIENTS).find((key) => CLIENTS[key].addresses.includes(bare) && (key === "claude-code") === Boolean(loop));
  return name ? { name, bare } : null;
}

function clientMac(env, name, bare) {
  return K.codeHash(env, `connector-client:${name}:${bare}`);
}

function ownAddress(name, id) {
  const client = CLIENTS[name];
  if (client.own) return id === client.own;
  return id !== CODE_CLIENT && id.startsWith(`${client.home}/`) && !id.includes("#") && URL.canParse(id) && new URL(id).href === id;
}

export async function clientOf(env, id, bare = null) {
  if (typeof id !== "string" || id.length > MAX_CLIENT_ID_CHARS) return null;
  if (id.startsWith("https://")) return Object.keys(CLIENTS).find((name) => ownAddress(name, id)) ?? null;
  const parts = /^p99\.(claude|claude-code|chatgpt)((?:\.[0-9a-f]{64}){1,5})$/.exec(id);
  if (!parts) return null;
  const macs = parts[2].slice(1).split(".");
  const known = await Promise.all(CLIENTS[parts[1]].addresses.map(async (address) => ({ address, mac: await clientMac(env, parts[1], address) })));
  if (!macs.every((mac) => known.some((k) => same(k.mac, mac)))) return null;
  if (bare !== null && !known.some((k) => k.address === bare && macs.some((mac) => same(k.mac, mac)))) return null;
  return parts[1];
}

async function askedClient(env, id, address) {
  const place = placeOf(address);
  if (!place) return null;
  return (await clientOf(env, id, place.bare)) === place.name ? place.name : null;
}

async function signedText(env, purpose, fields, bound = "") {
  const text = base64Url(K.encoder.encode(fields.join("\n")));
  return `${text}.${await K.codeHash(env, `${purpose}${text}.${bound}`)}`;
}

async function openedText(env, purpose, value, count, bound = "") {
  const parts = /^([A-Za-z0-9_-]{1,8000})\.([0-9a-f]{64})$/.exec(typeof value === "string" ? value : "");
  if (!parts || !same(await K.codeHash(env, `${purpose}${parts[1]}.${bound}`), parts[2])) return null;
  const bytes = fromBase64Url(parts[1]);
  const fields = bytes ? new TextDecoder().decode(bytes).split("\n") : [];
  return fields.length === count ? fields : null;
}

const REQUEST = "connector-request:";
const PASS = "connector-pass:";

async function minted(env, kind, tag, turn = null) {
  const head = `${kind}_${tag}.${turn === null ? "" : `${turn}.`}${randomToken()}`;
  const token = `${head}.${await K.codeHash(env, `connector-check:${head}`)}`;
  return { token, hash: await heldHash(env, token) };
}

function heldHash(env, token) {
  return K.codeHash(env, `connector-token:${token}`);
}

export async function genuine(env, token, kinds) {
  const parts = /^(p99[oar])_([A-Za-z0-9_-]{22})\.(?:(0|[1-9]\d{0,8})\.)?[A-Za-z0-9_-]{43}\.([0-9a-f]{64})$/.exec(typeof token === "string" && token.length < 200 ? token : "");
  if (!parts || !kinds.includes(parts[1]) || (parts[1] === "p99o") !== (parts[3] === undefined)) return null;
  const head = token.slice(0, token.lastIndexOf("."));
  if (!same(await K.codeHash(env, `connector-check:${head}`), parts[4])) return null;
  return { kind: parts[1], tag: parts[2], turn: parts[3] === undefined ? null : Number(parts[3]), hash: await heldHash(env, token) };
}

export async function rated(env, key) {
  return !env.RATE || (await env.RATE.limit({ key })).success;
}

const STYLE = `
:root { color-scheme: light dark; --ground: #f6f6f4; --panel: #ffffff; --ink: #1b1c1f; --soft: #4f545c; --hair: #c9cac5; --accent: #4b44d6; --on: #ffffff; --bad: #c8323c; }
@media (prefers-color-scheme: dark) { :root { --ground: #131417; --panel: #1a1c20; --ink: #edece8; --soft: #b4b8c0; --hair: #454a54; --accent: #8f8aff; --on: #14131f; --bad: #f0717a; } }
*, *::before, *::after { box-sizing: border-box; }
html { -webkit-text-size-adjust: 100%; }
body { display: grid; align-content: center; justify-items: center; min-height: 100vh; min-height: 100dvh; margin: 0; padding: 1.5rem 1rem; background: var(--ground); color: var(--ink); font: 400 1rem/1.5 Inter, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; }
main { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; width: min(30rem, 100%); padding: 1.75rem; border-radius: 0.75rem; background: var(--panel); overflow-wrap: anywhere; }
svg { display: block; width: auto; height: 3rem; }
h1 { margin: 0; font-size: 1.375rem; line-height: 1.25; }
h2 { margin: 0; font-size: 1rem; }
p, ul, dl, dd { margin: 0; }
ul { display: grid; gap: 0.25rem; padding-left: 1.25rem; }
dl { display: grid; gap: 0.5rem; }
dt, .soft { color: var(--soft); font-size: 0.875rem; }
form { display: grid; gap: 1rem; }
label { display: grid; gap: 0.25rem; font-weight: 600; }
input { width: 100%; min-height: 2.75rem; padding: 0.5rem 0.75rem; border: 1px solid var(--hair); border-radius: 0.5rem; background: var(--ground); color: var(--ink); font: inherit; }
button, .button { display: inline-flex; align-items: center; justify-content: center; min-height: 2.75rem; padding: 0.5rem 1.25rem; border: 1px solid var(--hair); border-radius: 999px; background: transparent; color: var(--ink); font: inherit; font-weight: 600; text-decoration: none; cursor: pointer; }
.main { border-color: var(--accent); background: var(--accent); color: var(--on); }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 0.75rem; }
.bad { color: var(--bad); }
.box { display: grid; gap: 0.5rem; padding: 0.75rem 1rem; border: 1px solid var(--hair); border-radius: 0.5rem; }
code { font-family: ui-monospace, "JetBrains Mono", monospace; font-size: 0.9375rem; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
`;

let policy = null;

async function pageHeaders() {
  policy ??= `default-src 'none'; style-src 'sha256-${base64(await crypto.subtle.digest("SHA-256", K.encoder.encode(STYLE)))}'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`;
  return {
    "content-type": "text/html; charset=utf-8",
    "cache-control": "no-store",
    "content-security-policy": policy,
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "same-origin",
    "cross-origin-resource-policy": "same-origin",
    "strict-transport-security": "max-age=31536000",
  };
}

const e = (text) => escapeHtml(K.clean(String(text ?? "")));

function markup() {
  return SHARED_FILES["art/p99.svg"].source.replace(/<!--[\s\S]*?-->\s*/g, "").replace(/ width="[^"]*" height="[^"]*"/, ' role="img" aria-label="P99"').replace('fill="#0B0C10"', 'fill="currentColor"').trim();
}

async function page(status, title, body, { refresh = null, headers = {} } = {}) {
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="text-scale" content="scale">
<meta name="color-scheme" content="light dark">
<meta name="robots" content="noindex">
${refresh ? `<meta http-equiv="refresh" content="0;url=${e(refresh)}">\n` : ""}<title>${e(title)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
${markup()}
${body}
</main>
</body>
</html>
`;
  return new Response(html, { status, headers: { ...(await pageHeaders()), ...headers } });
}

export function plainPage(status, title, text) {
  return page(status, title, `<h1>${e(title)}</h1>\n<p>${e(text)}</p>`);
}

const STOPPED = "This sign-in can't go on";
const AGAIN = "Go back to the assistant you came from and connect again.";

function stopped(text, status = 400) {
  return plainPage(status, STOPPED, `${text} ${AGAIN}`);
}

function backTo(at, address, fields) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...fields, iss: at.issuer })) if (value !== null && value !== undefined && value !== "") query.append(name, value);
  return `${address}?${query}`;
}

function repeated(params) {
  const names = [...params.keys()];
  return names.find((name, i) => names.indexOf(name) !== i) ?? null;
}

const only = (params, name) => (params.getAll(name).length === 1 ? params.get(name) : null);

function problemWith(params, at) {
  const twice = repeated(params);
  if (twice !== null) return ["invalid_request", "a parameter is given twice"];
  if (params.get("response_type") !== "code") return ["unsupported_response_type", "response_type must be code"];
  if (!/^[A-Za-z0-9_-]{43}$/.test(params.get("code_challenge") ?? "")) return ["invalid_request", "code_challenge must be 43 base64url characters"];
  if (params.get("code_challenge_method") !== "S256") return ["invalid_request", "code_challenge_method must be S256"];
  if (params.get("resource") !== at.resource) return ["invalid_target", `resource must be ${at.resource}`];
  return null;
}

export async function authorize(request, env, at, url) {
  const params = url.searchParams;
  const id = only(params, "client_id");
  const address = only(params, "redirect_uri");
  const name = await askedClient(env, id, address);
  if (!name) return stopped("P99 doesn't know the program that asked, or the address it wants the answer at.");
  const state = only(params, "state") ?? "";
  if (state.length > MAX_STATE_CHARS || !/^[\x20-\x7e]*$/.test(state)) {
    return sentBack(backTo(at, address, { error: "invalid_request", error_description: `state must be at most ${MAX_STATE_CHARS} plain characters` }));
  }
  const problem = problemWith(params, at);
  if (problem) return sentBack(backTo(at, address, { error: problem[0], error_description: problem[1], state }));
  const asked = await signedText(env, REQUEST, [name, id, address, params.get("code_challenge"), at.resource, String(Date.now() + REQUEST_MS), state]);
  return signInPage(at, name, asked);
}

function sentBack(location) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; frame-ancestors 'none'" } });
}

function signInPage(at, name, asked, status = 200, problem = null) {
  const client = CLIENTS[name].name;
  return page(
    status,
    `Sign in to ${at.title}`,
    `<h1>${e(client)} wants to connect to ${e(at.title)}</h1>
<p class="soft">${e(at.board)}</p>
${problem ? `<p class="bad" role="alert">${e(problem)}</p>\n` : ""}<form method="post" action="${at.path}/signin">
<input type="hidden" name="request" value="${e(asked)}">
<label>E-mail<input name="email" type="email" autocomplete="username" inputmode="email" maxlength="254" required></label>
<label>The 6-digit code your authenticator shows for ${e(at.title)} (${e(at.host)})<input name="totp" autocomplete="one-time-code" inputmode="numeric" maxlength="7" pattern="[0-9 ]*" required></label>
<button class="main" type="submit">Sign in</button>
</form>
<p class="soft">No authenticator for this space yet? An Owner can add one with <code>p99 invites totp</code>.</p>`,
  );
}

async function openedRequest(env, at, value) {
  const fields = await openedText(env, REQUEST, value, 7);
  if (!fields) return null;
  const [name, id, address, challenge, resource, end, state] = fields;
  if (resource !== at.resource || Number(end) <= Date.now()) return null;
  return { name, id, address, challenge, resource, state };
}

async function formOf(request) {
  if (!/^application\/x-www-form-urlencoded\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return null;
  const text = new TextDecoder().decode(await readBody(request, FORM_BYTES));
  const params = new URLSearchParams(text);
  return repeated(params) === null ? params : null;
}

function fromPage(request, at) {
  return request.headers.get("origin") === at.origin;
}

const NOT_OURS = "The form didn't come from this space's own page.";
const TOO_OLD = "This page is too old, or it was changed on the way.";

export async function signIn(request, env, at) {
  if (!fromPage(request, at)) return stopped(NOT_OURS, 403);
  const form = await formOf(request);
  const asked = form ? await openedRequest(env, at, form.get("request")) : null;
  if (!asked) return stopped(TOO_OLD);
  const again = (status, text) => signInPage(at, asked.name, form.get("request"), status, text);
  let who;
  try {
    who = await proven(request, env, { email: form.get("email"), totp: form.get("totp") });
  } catch (error) {
    if (!(error instanceof K.Failure)) throw error;
    return again(error.status, said(error.message));
  }
  if (!K.managersOf(env).includes(who.email) && !(await setUpHere(env, who.email))) return again(403, `Open this space's board once, at ${at.board}, then connect.`);
  const { results } = await env.DB.prepare("SELECT * FROM codes WHERE email = ?1 AND revoked_at IS NULL ORDER BY id DESC").bind(who.email).all();
  const dir = await K.loadDirectory(env);
  const code = admittedCode(trustedCodes(results), dir);
  if (!code) return again(403, `Your access to ${at.title} is parked: it opens no project. Ask an Owner of the space.`);
  const claimed = await who.claim.run();
  if (claimed.meta.changes !== 1) return again(401, said(DENIED));
  return consentPage(env, at, asked, who, code, dir);
}

function earlier(DB, email, name, now) {
  return DB.prepare(
    `SELECT c.id, c.started_at, c.last_used_at FROM connections c JOIN codes k ON k.id = c.code_id AND k.revoked_at IS NULL
      WHERE k.email = ?1 AND c.client = ?2 AND c.started_at IS NOT NULL AND c.ended_at IS NULL AND c.until > ?3 AND c.refresh_until > ?3
      ORDER BY c.id DESC LIMIT ?4`,
  )
    .bind(email, name, now, MOST_SHOWN)
    .all();
}

const day = (at) => (at ? `${at.slice(0, 10)} ${at.slice(11, 16)} UTC` : null);

function namesOf(projects) {
  const more = projects.length - MOST_NAMED;
  return `${projects.slice(0, MOST_NAMED).join(", ")}${more > 0 ? ` and ${more} more` : ""}`;
}

function rolesSaid(roles, role) {
  if (roles.length < 2) return { you: ROLE_WORDS[role], changes: role === "viewer" ? null : "" };
  const you = roles.map((r) => `${ROLE_WORDS[r.role]} in ${r.projects === null ? "every other project" : namesOf(r.projects)}`).join(", ");
  const where = roles.filter((r) => r.role !== "viewer");
  return { you, changes: where.length === roles.length ? "" : ` in ${namesOf(where.flatMap((r) => r.projects).sort())}, and nowhere else` };
}

async function consentPage(env, at, asked, who, code, dir) {
  const nowMs = Date.now();
  const client = CLIENTS[asked.name].name;
  const boss = K.managersOf(env).includes(who.email);
  const role = boss ? "owner" : roleOf(code);
  const held = rolesNamed(rolesIn({ ...rights(role), reach: code.reach, ...(boss ? {} : { edits: code.edits, owns: code.owns }) }), dir);
  const { you, changes } = rolesSaid(held, role);
  const cookie = randomToken();
  const pass = await signedText(
    env,
    PASS,
    [asked.name, asked.id, asked.address, asked.challenge, asked.resource, String(who.id), who.sealed.slice(0, 24), randomToken(16), String(nowMs + PASS_MS), asked.state],
    cookie,
  );
  const { results: open } = await earlier(env.DB, who.email, asked.name, iso(nowMs));
  const does = ["read the cards you can see", "comment on them", ...(changes === null ? [] : [`file, move, assign and mark cards${changes}`])];
  const goes = asked.name === "claude-code" ? "a program on this computer that says it is Claude Code" : new URL(asked.address).host;
  const body = `<h1>Let ${e(client)} into ${e(at.title)}?</h1>
<dl>
<div><dt>Space</dt><dd>${e(at.title)}, ${e(at.board)}</dd></div>
<div><dt>You</dt><dd>${e(code.name)}, ${e(who.email)}, ${e(you)}</dd></div>
<div><dt>The answer goes to</dt><dd>${e(goes)}</dd><dd><code>${e(asked.address)}</code></dd></div>
</dl>
<h2>${e(client)} can, as you</h2>
<ul>${does.map((text) => `<li>${e(text)}</li>`).join("")}</ul>
<h2>It can never</h2>
<ul><li>delete anything or invite anyone</li><li>change people, projects or settings</li></ul>
${open.length === 0 ? "" : `<div class="box">
<p>You already have ${open.length === 1 ? "a connection" : "connections"} from ${e(client)}. If you don't know one, end it.</p>
<ul>${open.map((c) => `<li>started ${e(day(c.started_at))}, ${c.last_used_at ? `last used ${e(day(c.last_used_at))}` : "not used yet"}: <code>p99 connections end ${Number(c.id)} --space ${e(at.handle)}</code></li>`).join("")}</ul>
</div>
`}<p><strong>Allow this only if you started it yourself, just now.</strong> P99's Settings, Connections, lists your connections and ends them; so does <code>p99 connections</code>.</p>
<p class="soft">${e(client)} reads what people wrote on cards and can be misled by it. Let it ask you before each change, and do not use the connectors of two spaces in one chat.</p>
<form method="post" action="${at.path}/allow">
<input type="hidden" name="pass" value="${e(pass)}">
<div class="row"><button type="submit" name="decision" value="cancel">Cancel</button><button class="main" type="submit" name="decision" value="allow">Allow</button></div>
</form>`;
  return page(200, `Let ${client} into ${at.title}?`, body, { headers: { "set-cookie": passCookie(cookie, PASS_MS / SECOND) } });
}

function passCookie(value, seconds) {
  return `${PASS_COOKIE}=${value}; Max-Age=${seconds}; Path=/; HttpOnly; Secure; SameSite=Strict`;
}

function heldCookie(request) {
  const found = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim()).filter((part) => part.startsWith(`${PASS_COOKIE}=`));
  const value = found.length === 1 ? found[0].slice(PASS_COOKIE.length + 1) : "";
  return /^[A-Za-z0-9_-]{43}$/.test(value) ? value : null;
}

export async function allow(request, env, at) {
  if (!fromPage(request, at)) return stopped(NOT_OURS, 403);
  const form = await formOf(request);
  const cookie = heldCookie(request);
  const fields = form && cookie ? await openedText(env, PASS, form.get("pass"), 10, cookie) : null;
  if (!fields) return stopped(TOO_OLD);
  const [name, id, address, challenge, resource, codeId, seal, tag, end, state] = fields;
  const nowMs = Date.now();
  if (resource !== at.resource || Number(end) <= nowMs) return stopped(TOO_OLD);
  const client = CLIENTS[name].name;
  const decision = form.get("decision");
  if (decision === "cancel") return goingBack(`${client} is not connected`, client, backTo(at, address, { error: "access_denied", state }));
  if (decision !== "allow") return stopped("Choose Cancel or Allow.");
  const grant = await minted(env, "p99o", tag);
  const made = await env.DB.prepare(
    `INSERT INTO connections (tag, code_id, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
      WHERE EXISTS (SELECT 1 FROM codes WHERE id = ?2 AND revoked_at IS NULL AND substr(totp_secret, 1, 24) = ?11)
     ON CONFLICT (tag) DO NOTHING`,
  )
    .bind(tag, Number(codeId), name, id, address, resource, challenge, grant.hash, iso(nowMs + GRANT_MS), iso(nowMs + CONNECTION_MS), seal)
    .run();
  if (made.meta.changes !== 1) return stopped("This page was used already, or your access changed since you signed in.", 409);
  return goingBack("You're connected", client, backTo(at, address, { code: grant.token, state }));
}

function goingBack(title, client, address) {
  return page(200, title, `<h1>${e(title)}. Going back to ${e(client)}</h1>\n<p><a class="button main" href="${e(address)}">Go back to ${e(client)}</a></p>`, { refresh: address, headers: { "set-cookie": passCookie("", 0) } });
}

const PRIVATE = { "cache-control": "no-store", pragma: "no-cache", "x-content-type-options": "nosniff" };

function refused(error, description, status = 400, headers = {}) {
  return K.json(status, { error, error_description: description }, { ...PRIVATE, ...headers });
}

const tooFast = () => refused("temporarily_unavailable", "too many requests for this connection; try again in a minute", 429, { "retry-after": "60" });
const badGrant = () => refused("invalid_grant", "sign in again");

export async function register(request, env) {
  let body;
  try {
    body = await K.readJson({ request, signed: false }, FORM_BYTES);
  } catch (error) {
    if (!(error instanceof K.Failure)) throw error;
    return refused("invalid_client_metadata", error.message, error.status);
  }
  const uris = body.redirect_uris;
  if (!Array.isArray(uris) || uris.length < 1 || uris.length > MAX_REDIRECTS) return refused("invalid_redirect_uri", `redirect_uris must hold 1 to ${MAX_REDIRECTS} addresses`);
  const places = uris.map(placeOf);
  const name = places[0]?.name;
  if (!name || places.some((place) => place?.name !== name)) return refused("invalid_redirect_uri", "only Claude, Claude Code and ChatGPT can connect, each at its own address");
  if (name === "claude-code" && !(typeof body.client_name === "string" && body.client_name.startsWith("Claude Code"))) return refused("invalid_client_metadata", "an address on this computer is only for Claude Code");
  const macs = await Promise.all([...new Set(places.map((place) => place.bare))].map((bare) => clientMac(env, name, bare)));
  return K.json(
    201,
    {
      client_id: `p99.${name}.${macs.join(".")}`,
      client_name: CLIENTS[name].name,
      redirect_uris: uris,
      token_endpoint_auth_method: "none",
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      scope: SCOPE,
    },
    PRIVATE,
  );
}

const LIVE_CODE = "EXISTS (SELECT 1 FROM codes k WHERE k.id = connections.code_id AND k.revoked_at IS NULL)";

function byTag(DB, tag) {
  return DB.prepare("SELECT c.* FROM connections c JOIN codes k ON k.id = c.code_id AND k.revoked_at IS NULL WHERE c.tag = ?1").bind(tag).first();
}

function endByTag(DB, tag, now, by) {
  return DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = ?3 WHERE tag = ?1 AND ended_at IS NULL").bind(tag, now, by).run();
}

export function endOfCode(DB, codeId, now) {
  return DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = 'authenticator' WHERE code_id = ?1 AND ended_at IS NULL").bind(codeId, now);
}

export async function token(request, env, at) {
  const form = await formOf(request);
  if (!form) return refused("invalid_request", "send a form, each field once");
  const kind = form.get("grant_type");
  if (kind === "authorization_code") return exchange(env, at, form);
  if (kind === "refresh_token") return renew(env, at, form);
  return refused("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
}

async function challengeOf(verifier) {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier ?? "")) return null;
  return base64Url(await crypto.subtle.digest("SHA-256", K.encoder.encode(verifier)));
}

async function exchange(env, at, form) {
  const clientId = form.get("client_id");
  if (!(await clientOf(env, clientId))) return refused("invalid_client", "register again");
  const grant = await genuine(env, form.get("code"), ["p99o"]);
  if (!grant) return badGrant();
  if (!(await rated(env, `connector-token:${grant.tag}`))) return tooFast();
  const row = await byTag(env.DB, grant.tag);
  if (!row || !same(row.grant_hash, grant.hash)) return badGrant();
  const nowMs = Date.now();
  const now = iso(nowMs);
  if (row.started_at !== null) {
    await endByTag(env.DB, grant.tag, now, "used_code");
    return badGrant();
  }
  const wrongTarget = form.get("resource") !== row.resource || row.resource !== at.resource;
  const challenge = await challengeOf(form.get("code_verifier"));
  if (wrongTarget || row.client_id !== clientId || row.return_to !== form.get("redirect_uri") || challenge === null || !same(challenge, row.challenge)) {
    await endByTag(env.DB, grant.tag, now, "wrong_request");
    return wrongTarget ? refused("invalid_target", `resource must be ${at.resource}`) : badGrant();
  }
  const pair = await newPair(env, row, 0, nowMs);
  const claimed = await env.DB.prepare(
    `UPDATE connections SET started_at = ?2, turned_at = ?2, access_hash = ?3, access_until = ?4, refresh_hash = ?5, refresh_until = ?6
      WHERE tag = ?1 AND started_at IS NULL AND ended_at IS NULL AND grant_until > ?2 AND ${LIVE_CODE}`,
  )
    .bind(grant.tag, now, pair.access.hash, pair.accessUntil, pair.refresh.hash, pair.refreshUntil)
    .run();
  if (claimed.meta.changes === 1) return paired(pair, nowMs);
  const since = await byTag(env.DB, grant.tag);
  if (since && since.started_at !== null) await endByTag(env.DB, grant.tag, now, "used_code");
  return badGrant();
}

async function newPair(env, row, turn, nowMs) {
  const end = Date.parse(row.until);
  return {
    access: await minted(env, "p99a", row.tag, turn),
    refresh: await minted(env, "p99r", row.tag, turn),
    accessUntil: iso(Math.min(nowMs + ACCESS_MS, end)),
    refreshUntil: iso(Math.min(nowMs + REFRESH_MS, end)),
  };
}

function paired(pair, nowMs) {
  return K.json(
    200,
    { access_token: pair.access.token, token_type: "Bearer", expires_in: Math.floor((Date.parse(pair.accessUntil) - nowMs) / SECOND), refresh_token: pair.refresh.token, scope: SCOPE },
    PRIVATE,
  );
}

async function renew(env, at, form) {
  const clientId = form.get("client_id");
  if (!(await clientOf(env, clientId))) return refused("invalid_client", "register again");
  const held = await genuine(env, form.get("refresh_token"), ["p99r"]);
  if (!held) return badGrant();
  if (!(await rated(env, `connector-token:${held.tag}`))) return tooFast();
  if (form.has("resource") && form.get("resource") !== at.resource) return refused("invalid_target", `resource must be ${at.resource}`);
  for (let round = 0; round < RENEW_ROUNDS; round++) {
    const nowMs = Date.now();
    const now = iso(nowMs);
    const row = await byTag(env.DB, held.tag);
    if (!row || row.started_at === null || row.ended_at !== null || row.until <= now || row.resource !== at.resource || row.client_id !== clientId || held.turn > row.turn) return badGrant();
    const current = held.turn === row.turn;
    const repeat = held.turn === row.before_turn && nowMs - Date.parse(row.turned_at) <= REPEAT_MS;
    if (!current && !repeat) {
      await endByTag(env.DB, held.tag, now, OLD_TOKEN);
      return badGrant();
    }
    if (current && (row.refresh_until <= now || !same(row.refresh_hash, held.hash))) return badGrant();
    const pair = await newPair(env, row, row.turn + 1, nowMs);
    const moved = await env.DB.prepare(
      `UPDATE connections SET turn = turn + 1, before_turn = ?3, turned_at = ?4, access_hash = ?5, access_until = ?6, refresh_hash = ?7, refresh_until = ?8
        WHERE tag = ?1 AND turn = ?2 AND ended_at IS NULL AND ${LIVE_CODE}`,
    )
      .bind(held.tag, row.turn, held.turn, current ? now : row.turned_at, pair.access.hash, pair.accessUntil, pair.refresh.hash, pair.refreshUntil)
      .run();
    if (moved.meta.changes === 1) return paired(pair, nowMs);
  }
  return tooFast();
}

export async function revoke(request, env) {
  const form = await formOf(request);
  if (!form || !form.get("token")) return refused("invalid_request", "send a form with the token");
  const held = await genuine(env, form.get("token"), ["p99a", "p99r"]);
  if (held) {
    if (!(await rated(env, `connector-token:${held.tag}`))) return tooFast();
    await endByTag(env.DB, held.tag, iso(Date.now()), "client");
  }
  return new Response(null, { status: 200, headers: PRIVATE });
}

export function connectionRows(DB, held, resource, now) {
  return DB.prepare(
    `SELECT k.*, c.id AS connection_id, c.client AS connection_client FROM connections c
       JOIN codes o ON o.id = c.code_id AND o.revoked_at IS NULL
       JOIN codes k ON k.email = o.email AND k.revoked_at IS NULL
      WHERE c.tag = ?1 AND c.turn = ?2 AND c.access_hash = ?3 AND c.access_until > ?4 AND c.until > ?4 AND c.started_at IS NOT NULL AND c.ended_at IS NULL AND c.resource = ?5
      ORDER BY k.id DESC`,
  ).bind(held.tag, held.turn, held.hash, now, resource);
}

const wholeOwner = (c) => ownReach(c).all;

const SIGN_IN_STEP = "This space's sign-in page opens. Enter your e-mail and the 6-digit code from your authenticator, then choose Allow.";

export function connectHelp(at) {
  if (!at) return null;
  const local = `p99-${at.handle}`;
  return {
    name: at.title,
    address: at.resource,
    ways: [
      {
        client: "Claude",
        via: null,
        note: "Add it in Claude on the web or in the desktop app; it then works on your phone too. On a Team plan an owner adds it first. The Free plan holds one custom connector.",
        steps: ["In Claude open Settings, then Connectors, and choose Add custom connector.", `Name it ${at.title}, paste the address and choose Add.`, `Choose Connect. ${SIGN_IN_STEP}`],
      },
      {
        client: "Claude Code",
        via: null,
        note: null,
        command: `claude mcp add --transport http ${local} ${at.resource}`,
        steps: ["Run this command in a terminal.", `In Claude Code type /mcp, pick ${local} and sign in. ${SIGN_IN_STEP}`],
      },
      {
        client: "ChatGPT",
        via: "chatgpt",
        note: "Use ChatGPT on the web. OpenAI's help page names the Business, Enterprise and Edu plans. An admin of your workspace may have to allow custom connectors first.",
        steps: ["In ChatGPT open Settings, find the connectors and create one.", `Name it ${at.title}, paste the address and choose OAuth for the sign-in.`, `Connect it. ${SIGN_IN_STEP}`],
      },
    ],
  };
}

async function listConnections(c) {
  K.requireEmptyBody(c);
  const email = String(c.actor.email).toLowerCase();
  const everyone = wholeOwner(c);
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.client, c.started_at, c.last_used_at, c.ended_at, k.email, COALESCE(NULLIF(p.name, ''), k.name) AS name, p.username
       FROM ${everyone ? "connections c JOIN codes k ON k.id = c.code_id" : "codes k JOIN connections c ON c.code_id = k.id"} LEFT JOIN people p ON p.email = k.email
      WHERE ${everyone ? "?1 IS NOT NULL" : "k.email = ?1"} AND c.started_at IS NOT NULL
        AND ((c.ended_at IS NULL AND k.revoked_at IS NULL AND c.until > ?2 AND c.refresh_until > ?2) OR c.ended_by = ?3)
      ORDER BY c.ended_at IS NOT NULL, c.id DESC LIMIT ?4`,
  )
    .bind(email, c.now, OLD_TOKEN, MOST_LISTED)
    .all();
  return K.json(200, {
    everyone,
    connect: connectHelp(connectorHome(c.env, c.url)),
    connections: results.map((r) => ({
      id: r.id,
      client: CLIENTS[r.client]?.name ?? r.client,
      via: CLIENTS[r.client]?.via ?? null,
      person: { name: r.name, username: r.username ?? null },
      yours: r.email === email,
      started_at: r.started_at,
      last_used_at: r.last_used_at,
      ended_at: r.ended_at,
      ...(r.ended_at ? { ended_by: OLD_TOKEN } : {}),
    })),
  });
}

export const NO_CONNECTION = "no such connection, or it has ended";
export const PERSON_ENDS = "only a person ends a connection";

async function endConnection(c, rawId) {
  if (!c.actor || c.actor.agent) K.fail(403, PERSON_ENDS);
  K.requireEmptyBody(c);
  const id = Number(rawId);
  const { results } = await c.env.DB.prepare(
    `UPDATE connections SET ended_at = ?2, ended_by = 'person'
      WHERE id = ?1 AND ended_at IS NULL AND (?3 OR code_id IN (SELECT id FROM codes WHERE email = ?4))
      RETURNING id`,
  )
    .bind(id, c.now, wholeOwner(c) ? 1 : 0, String(c.actor.email).toLowerCase())
    .all();
  if (results.length === 0) K.fail(404, NO_CONNECTION);
  return K.json(200, { id, ended: true });
}

export const CONNECTION_ROUTES = [
  ["GET", /^\/connections$/, listConnections],
  ["POST", /^\/connections\/(\d{1,15})\/end$/, endConnection],
];

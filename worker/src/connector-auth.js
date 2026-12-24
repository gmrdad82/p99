import { K, boardHandle, isLocal, ownBoard } from "./kit.js";
import { randomToken } from "./bytes.js";
import { connectHelp, sharedAt } from "./connector-help.js";
import { CLIENTS, LIFE, OLD_TOKEN, askedOf, backTo, formOf, fromPage, goesTo, iso, minted, openedText, sentBack, signedText, tokenDesk } from "./connector-oauth.js";
import { UNKNOWN_CLIENT, addressShown, e, page, stopped } from "./connector-page.js";
import { ownReach, rolesIn, rolesNamed } from "./grants.js";
import { said } from "./said.js";
import { ROLE_WORDS, rights, roleOf } from "./roles.js";
import { DENIED, admittedCode, proven, trustedCodes } from "./standalone.js";
import { setUpHere } from "./profiles.js";
import { spaceOf } from "./spaces.js";
import { linkMark, sharedLink } from "./link.js";

export const MCP = "/_p99/mcp";
const MOST_SHOWN = 5;
const MOST_NAMED = 10;
const MOST_LISTED = 500;
const PASS_COOKIE = "__Host-p99-connect";

export function connectorHome(env, url) {
  const board = ownBoard(env);
  const handle = boardHandle(env);
  if (!board || !handle) return null;
  const local = env.LOOP_TEST === "1" && isLocal(url);
  const origin = local ? url.origin : new URL(board).origin;
  const space = spaceOf(env).name;
  return { origin, handle, space, title: `P99 ${space}`, resource: origin + MCP, board: local ? `${origin}/_p99` : board };
}

const REQUEST = "connector-request:";
const PASS = "connector-pass:";
const PASS_MS = 5 * 60 * 1000;
const SEAL_CHARS = 24;
const END = /^end:(\d{1,15})$/;

export async function authorize(request, env, at, url) {
  const asked = await askedOf(env, at, url.searchParams);
  if (asked.unknown) return stopped(UNKNOWN_CLIENT);
  if (asked.back) return sentBack(asked.back);
  const { name, id, address, challenge, state } = asked;
  return signInPage(at, name, await signedText(env, REQUEST, [name, id, address, challenge, at.resource, String(Date.now() + LIFE.request), state]));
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
<label>Authenticator code<span class="way-six">${"<span></span>".repeat(6)}<input name="totp" autocomplete="one-time-code" inputmode="numeric" maxlength="7" pattern="[0-9 ]*" aria-describedby="totp-note" required></span></label>
<p class="way-note" id="totp-note">The 6 digits your authenticator shows for ${e(at.title)} (${e(at.host)}).</p>
<button class="main" type="submit">Sign in</button>
</form>
<p class="soft">No authenticator for this space yet? An Owner can add one with <code>p99 invites totp</code>.</p>`,
    { client: CLIENTS[name], state: "asks" },
  );
}

async function openedRequest(env, at, value) {
  const fields = await openedText(env, REQUEST, value, 7);
  if (!fields) return null;
  const [name, id, address, challenge, resource, end, state] = fields;
  if (resource !== at.resource || Number(end) <= Date.now()) return null;
  return { name, id, address, challenge, resource, state };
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
  const standing = await standingOf(env, who.email);
  if (!standing.code) return again(403, `Your access to ${at.title} is parked: it opens no project. Ask an Owner of the space.`);
  const claimed = await who.claim.run();
  if (claimed.meta.changes !== 1) return again(401, said(DENIED));
  const cookie = randomToken();
  const pass = await signedText(
    env,
    PASS,
    [asked.name, asked.id, asked.address, asked.challenge, asked.resource, String(who.id), who.sealed.slice(0, SEAL_CHARS), randomToken(16), String(Date.now() + PASS_MS), asked.state],
    cookie,
  );
  return consentPage(env, at, asked, who.email, standing, pass, { headers: { "set-cookie": passCookie(cookie, PASS_MS / 1000) } });
}

async function standingOf(env, email) {
  const { results } = await env.DB.prepare("SELECT * FROM codes WHERE email = ?1 AND revoked_at IS NULL ORDER BY id DESC").bind(email).all();
  const dir = await K.loadDirectory(env);
  return { dir, code: admittedCode(trustedCodes(results), dir) };
}

function earlier(DB, email, name, now) {
  return DB.prepare(
    `SELECT c.id, c.started_at, c.last_used_at FROM connections c JOIN codes k ON k.id = c.code_id AND k.revoked_at IS NULL
      WHERE k.email = ?1 AND c.client = ?2 AND c.link IS NULL AND c.started_at IS NOT NULL AND c.ended_at IS NULL AND c.until > ?3 AND c.refresh_until > ?3
      ORDER BY c.id DESC LIMIT ?4`,
  )
    .bind(email, name, now, MOST_SHOWN)
    .all();
}

const day = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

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

function earlierCards(open, client) {
  return `<section class="way-earlier" aria-labelledby="way-have">
<h2 id="way-have">${e(client)} is connected already</h2>
<p class="soft">End one you no longer use, or did not make.</p>
<ul class="way-list way-have">${open
    .map((c) => `<li><span class="way-name"><b>Since ${e(day(c.started_at))}</b><small>${c.last_used_at ? `last used ${e(day(c.last_used_at))}` : "not used yet"}</small></span><button type="submit" form="allow" name="decision" value="end:${Number(c.id)}" aria-label="End the connection of ${e(day(c.started_at))}">End</button></li>`)
    .join("")}</ul>
</section>
`;
}

async function consentPage(env, at, asked, email, { code, dir }, pass, { ended = false, headers = {} } = {}) {
  const client = CLIENTS[asked.name].name;
  const boss = K.managersOf(env).includes(email);
  const role = boss ? "owner" : roleOf(code);
  const held = rolesNamed(rolesIn({ ...rights(role), reach: code.reach, ...(boss ? {} : { edits: code.edits, owns: code.owns }) }), dir);
  const { you, changes } = rolesSaid(held, role);
  const { results: open } = await earlier(env.DB, email, asked.name, iso(Date.now()));
  const does = ["read the cards you can see", "comment on them", ...(changes === null ? [] : [`file, move, assign and mark cards${changes}`])];
  const body = `<h1>Let ${e(client)} into ${e(at.title)}?</h1>
<dl>
<div><dt>Space</dt><dd>${e(at.title)}, ${e(at.board)}</dd></div>
<div><dt>You</dt><dd>${e(code.name)}, ${e(email)}, ${e(you)}</dd></div>
<div><dt>The answer goes to</dt><dd>${e(goesTo(asked.name, asked.address))}</dd><dd><code>${addressShown(asked.address)}</code></dd></div>
</dl>
<h2>${e(client)} can, as you</h2>
<ul>${does.map((text) => `<li>${e(text)}</li>`).join("")}</ul>
<h2>It can never</h2>
<ul><li>delete anything or invite anyone</li><li>change people, projects or settings</li></ul>
${ended ? `<p class="box" role="status">That connection has ended.</p>\n` : ""}${open.length === 0 ? "" : earlierCards(open, client)}<p><strong>Allow this only if you started it yourself, just now.</strong> P99's Settings, Agents, lists your connections and ends them; so does <code>p99 connections</code>.</p>
<p class="soft">${e(client)} reads what people wrote on cards and can be misled by it. Let it ask you before each change, and do not use the connectors of two spaces in one chat.</p>
<form id="allow" method="post" action="${at.path}/allow">
<input type="hidden" name="pass" value="${e(pass)}">
<div class="row"><button type="submit" name="decision" value="cancel">Cancel</button><button class="main" type="submit" name="decision" value="allow">Allow</button></div>
</form>`;
  return page(200, `Let ${client} into ${at.title}?`, body, { client: CLIENTS[asked.name], headers });
}

async function endEarlier(env, at, asked, { id, codeId, seal, pass }) {
  const holder = await env.DB.prepare("SELECT email FROM codes WHERE id = ?1 AND revoked_at IS NULL AND substr(totp_secret, 1, ?3) = ?2").bind(codeId, seal, SEAL_CHARS).first();
  const standing = holder ? await standingOf(env, holder.email) : null;
  if (!standing?.code) return stopped("Your access changed since you signed in.", 409, CLIENTS[asked.name]);
  await env.DB.prepare(
    `UPDATE connections SET ended_at = ?2, ended_by = 'person'
      WHERE id = ?1 AND client = ?3 AND link IS NULL AND started_at IS NOT NULL AND ended_at IS NULL AND code_id IN (SELECT id FROM codes WHERE email = ?4)`,
  )
    .bind(id, iso(Date.now()), asked.name, holder.email)
    .run();
  return consentPage(env, at, asked, holder.email, standing, pass, { ended: true });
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
  const client = CLIENTS[name];
  const decision = form.get("decision");
  if (decision === "cancel") return goingBack(`${client.name} is not connected`, client, "stopped", backTo(at, address, { error: "access_denied", state }));
  const ending = END.exec(decision ?? "");
  if (ending) return endEarlier(env, at, { name, id, address, challenge, resource, state }, { id: Number(ending[1]), codeId: Number(codeId), seal, pass: form.get("pass") });
  if (decision !== "allow") return stopped("Choose Cancel or Allow.", 400, client);
  const grant = await minted(env, "p99o", tag);
  const made = await env.DB.prepare(
    `INSERT INTO connections (tag, code_id, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10
      WHERE EXISTS (SELECT 1 FROM codes WHERE id = ?2 AND revoked_at IS NULL AND substr(totp_secret, 1, 24) = ?11)
     ON CONFLICT (tag) DO NOTHING`,
  )
    .bind(tag, Number(codeId), name, id, address, resource, challenge, grant.hash, iso(nowMs + LIFE.code), iso(nowMs + LIFE.connection), seal)
    .run();
  if (made.meta.changes !== 1) return stopped("This page was used already, or your access changed since you signed in.", 409, client);
  return goingBack("You're connected", client, "done", backTo(at, address, { code: grant.token, state }));
}

function goingBack(title, client, state, address) {
  return page(200, title, `<h1>${e(title)}. Going back to ${e(client.name)}</h1>\n<a class="button main" href="${e(address)}">Go back to ${e(client.name)}</a>`, { client, state, refresh: address, headers: { "set-cookie": passCookie("", 0) } });
}

const LIVE_CODE = "EXISTS (SELECT 1 FROM codes k WHERE k.id = connections.code_id AND k.revoked_at IS NULL)";

export const { token, revoke } = tokenDesk(LIVE_CODE);

export function endOfCode(DB, codeId, now) {
  return DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = 'authenticator' WHERE code_id = ?1 AND ended_at IS NULL").bind(codeId, now);
}

export function liveRows(DB, found, ...binds) {
  return DB.prepare(
    `SELECT k.*, c.id AS connection_id, c.client AS connection_client FROM connections c
       JOIN codes o ON o.id = c.code_id AND o.revoked_at IS NULL
       JOIN codes k ON k.email = o.email AND k.revoked_at IS NULL
      WHERE c.tag = ?1 AND c.until > ?2 AND c.started_at IS NOT NULL AND c.ended_at IS NULL AND ${found}
      ORDER BY k.id DESC`,
  ).bind(...binds);
}

export function connectionRows(DB, held, resource, now) {
  return liveRows(DB, "c.turn = ?3 AND c.access_hash = ?4 AND c.access_until > ?2 AND c.resource = ?5", held.tag, now, held.turn, held.hash, resource);
}

const wholeOwner = (c) => ownReach(c).all;

async function listConnections(c) {
  K.requireEmptyBody(c);
  const email = String(c.actor.email).toLowerCase();
  const everyone = wholeOwner(c);
  const link = sharedLink(c.env);
  const { results } = await c.env.DB.prepare(
    `SELECT c.id, c.client, c.started_at, c.last_used_at, c.ended_at, c.link, k.email, COALESCE(NULLIF(p.name, ''), k.name) AS name, p.username
       FROM ${everyone ? "connections c JOIN codes k ON k.id = c.code_id" : "codes k JOIN connections c ON c.code_id = k.id"} LEFT JOIN people p ON p.email = k.email
      WHERE ${everyone ? "?1 IS NOT NULL" : "k.email = ?1"} AND c.started_at IS NOT NULL AND (c.link IS NULL OR c.link = ?5)
        AND ((c.ended_at IS NULL AND k.revoked_at IS NULL AND c.until > ?2 AND c.refresh_until > ?2) OR c.ended_by = ?3)
      ORDER BY c.ended_at IS NOT NULL, c.id DESC LIMIT ?4`,
  )
    .bind(email, c.now, OLD_TOKEN, MOST_LISTED, await linkMark(link))
    .all();
  return K.json(200, {
    everyone,
    connect: connectHelp(link ? sharedAt(link.door) : connectorHome(c.env, c.url)),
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
      ...(r.link ? { shared: true } : {}),
    })),
  });
}

export const NO_CONNECTION = "no such connection, or it has ended";
const PERSON_ENDS = "only a person ends a connection";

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

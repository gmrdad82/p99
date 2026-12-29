import { CAPS } from "./caps.js";
import { randomToken } from "./bytes.js";
import { connectHelp, sharedAt } from "./connector-help.js";
import { MAX_ANSWER_CHARS, NOTE, plainResult, routed, sharedToolList } from "./connector-list.js";
import { answered, bearerOf, failed, fromElsewhere, issuerPage, logged, messageOf, resourcePage, signInFirst, tooManyCalls, wrongMethod } from "./connector-mcp.js";
import { CLIENTS, LIFE, OLD_TOKEN, askedOf, backTo, fromPage, genuine, goesTo, iso, minted, openedText, rated, register, sentBack, signedText, tokenDesk } from "./connector-oauth.js";
import { UNKNOWN_CLIENT, e, page, stopped } from "./connector-page.js";
import { WHERE_NOW, asked, endAll, endIfEmpty, endedRecord, heldRow, later, madeRecord, nameOf, placesFor, sameLink, tell, toldRow } from "./connector-spaces.js";
import { doorPublic } from "./connector-wire.js";
import { openOnly } from "./door-guard.js";
import { listedOf, signedIn } from "./door-id.js";
import { K, isLocal, storeBody } from "./kit.js";
import { limitOf } from "./limits.js";
import { stampOf } from "./shell.js";

const REQUEST = "connector-request:";
const HOUR = 60 * 60 * 1000;
const MOST_SPACES = 20;
const MOST_LISTED = 100;
const LEAST_ROOM = 4000;
const SPARE_ROOM = 2000;
const MOST_SAID = 600;
const ALLOW_BYTES = 40 * 1024;
const API_BYTES = 4096;
const GRANT = /^p99g_([A-Za-z0-9_-]{22})\.[A-Za-z0-9_-]{43}\.[0-9a-f]{64}$/;
const OWN_KEY = /^([a-z0-9][a-z0-9-]{0,62})\/[A-Za-z]{1,10}-\d{1,15}$/;
const API = "/id/api/connections";
const NO_ANSWER = "It didn't answer.";
const NO_ROOM = "Its answer was too long.";
const NOT_READ = "Its answer wasn't one P99 can read.";
const NOT_YOURS = "It isn't in your list of spaces, or it can't be reached right now.";
const QUIET = "P99's shared board hasn't heard from it for days.";
const MOVED_ON = "It is no longer linked the way it was when you allowed it. Take it off and add it again in P99's Settings, Agents.";
const LEFT = "You are no longer in it on P99's shared board.";
const ENDED_THERE = "The connection was ended there. Add the space again in P99's Settings, Agents.";
const ALL_ENDED = "The connection was ended there. No space is left in it, so it has ended: connect P99 again from the assistant.";
const PAUSED = "P99's shared board reached its Cloudflare daily limit. It comes back at midnight UTC. Your spaces, the apps and p99 go on.";
const NOT_READY = "This shared board can't connect assistants yet: whoever runs it has to deploy it again.";
export const NO_CONNECTION = "no such connection, or it has ended";
const WORDS_FOR = { used_code: OLD_TOKEN, wrong_request: "unfinished" };

export function doorHost(env) {
  return typeof env.DOOR_HOST === "string" && env.DOOR_HOST.trim() ? env.DOOR_HOST.trim().toLowerCase() : null;
}

function homeOf(env, url) {
  const host = doorHost(env);
  if (!host) return null;
  const origin = env.LOOP_TEST === "1" && isLocal(url) ? url.origin : `https://${host}`;
  return { ...sharedAt(origin), origin, issuer: origin, path: "/connect", paper: "/.well-known/oauth-protected-resource/mcp", version: env.VERSION || "dev" };
}

const ROUTES = {
  "/mcp": { method: "POST", kind: "json", run: mcp },
  "/.well-known/oauth-protected-resource/mcp": { method: "GET", kind: "json", run: (request, env, at) => resourcePage(at) },
  "/.well-known/oauth-authorization-server": { method: "GET", kind: "json", run: (request, env, at) => issuerPage(at) },
  "/connect/authorize": { method: "GET", kind: "page", run: authorize },
  "/connect/allow": { method: "POST", kind: "json", run: allow },
  "/connect/token": { method: "POST", kind: "json", run: (request, env, at) => desk.token(request, env, at) },
  "/connect/register": { method: "POST", kind: "json", run: (request, env) => register(request, env) },
  "/connect/revoke": { method: "POST", kind: "json", run: (request, env, at) => desk.revoke(request, env, at) },
};

export function isSharedConnector(path) {
  return Object.hasOwn(ROUTES, path);
}

function plainly(error) {
  if (error instanceof K.Failure || !limitOf(error)) return error;
  logged("limit", error);
  return new K.Failure(503, PAUSED);
}

export async function sharedConnector(request, env, ctx, url) {
  const route = ROUTES[url.pathname];
  let response;
  try {
    await openOnly(env.DB);
    const at = { ...homeOf(env, url), ctx };
    if (request.method === route.method) response = await route.run(request, env, at, url);
    else response = url.pathname === "/mcp" && visited(request) ? await welcome(at) : wrongMethod(route.method);
  } catch (error) {
    response = await failed(plainly(error), route.kind, url.pathname);
  }
  const out = new Response(response.body, response);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("strict-transport-security", "max-age=31536000; includeSubDomains");
  return out;
}

function visited(request) {
  const wants = request.headers.get("accept") || "";
  return ["GET", "HEAD"].includes(request.method) && wants.includes("text/html") && !wants.includes("text/event-stream");
}

function welcome(at) {
  return page(
    200,
    "P99 for Claude and ChatGPT",
    `<h1>P99 for Claude and ChatGPT</h1>
<p>This address connects an assistant to your cards. Add it there, not here:</p>
<div class="box"><code>${e(at.resource)}</code></div>
<dl>
<div><dt>In Claude</dt><dd>Settings, Connectors, Add custom connector. Paste the address and press Connect.</dd></div>
<div><dt>In ChatGPT</dt><dd>Settings, the page for apps and connectors, add a new one. Paste the address and choose sign-in (OAuth) if it asks.</dd></div>
<div><dt>In Claude Code or Codex</dt><dd>P99, Settings, Agents has the one command to run.</dd></div>
</dl>
<p class="soft">P99 then asks you to sign in and to choose the spaces it may use. You can end a connection any time in P99, Settings, Agents.</p>`,
  );
}

async function authorize(request, env, at, url) {
  if (!doorPublic(env)) return stopped(NOT_READY, 503);
  const asked = await askedOf(env, at, url.searchParams);
  if (asked.unknown) return stopped(UNKNOWN_CLIENT);
  if (asked.back) return sentBack(asked.back);
  const { name, id, address, challenge, state } = asked;
  const client = CLIENTS[name];
  const end = Date.now() + LIFE.request;
  const signed = await signedText(env, REQUEST, [name, id, address, challenge, at.resource, randomToken(16), String(end), state]);
  const v = encodeURIComponent(stampOf(env));
  const fields = { request: signed, kind: name, name: client.name, goes: goesTo(name, address), address, cancel: backTo(at, address, { error: "access_denied", state }), lasts: LIFE.request };
  const data = Object.entries(fields).map(([key, value]) => ` data-${key}="${e(value)}"`).join("");
  return page(
    200,
    `Let ${client.name} into P99?`,
    `<div id="connect" class="way-body"${data}>
<h1>${e(client.name)} wants to connect to P99</h1>
<p class="soft" role="status" id="connect-wait">Looking for your sign-in…</p>
<noscript><p class="bad">This page needs JavaScript. Turn it on for ${e(new URL(at.origin).host)}, then connect again.</p></noscript>
</div>`,
    { client, live: { script: `/id/web/connect.js?v=${v}`, style: `/id/web/connect.css?v=${v}`, plain: at.origin.startsWith("http:") } },
  );
}

async function openedRequest(env, at, value) {
  const fields = await openedText(env, REQUEST, value, 8);
  if (!fields) return null;
  const [name, id, address, challenge, resource, tag, end, state] = fields;
  return resource === at.resource && Number(end) > Date.now() ? { name, id, address, challenge, tag, state } : null;
}

const refusal = (status, error, message, more = {}) => K.json(status, { error, message, ...more });

async function personOf(request, env, nowMs) {
  try {
    return (await signedIn(request, env, nowMs)).email;
  } catch (error) {
    if (error.status === 401) return null;
    throw error;
  }
}

const saidOf = (answer, otherwise) => (typeof answer.said === "string" ? Array.from(K.clean(answer.said).trim()).slice(0, MOST_SAID).join("") : "") || otherwise;

const opened = (DB, handle, ref) => DB.prepare("UPDATE connection_spaces SET ended_at = NULL, ended_by = NULL WHERE handle = ?1 AND ref = ?2").bind(handle, ref);
function chosenOf(raw) {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > MOST_SPACES) K.fail(400, `choose 1 to ${MOST_SPACES} spaces`);
  const list = raw.map((one) => ({ space: K.isObject(one) && typeof one.space === "string" ? one.space : "", grant: K.isObject(one) && typeof one.grant === "string" ? one.grant : "" }));
  if (new Set(list.map((one) => one.space)).size !== list.length || list.some((one) => !one.space || !GRANT.test(one.grant))) K.fail(400, "each space is sent once, with its grant");
  return list.map((one) => ({ ...one, ref: GRANT.exec(one.grant)[1] }));
}

async function allow(request, env, at) {
  if (!fromPage(request, at)) return refusal(403, "forbidden", "This request didn't come from P99's own page.");
  const nowMs = Date.now();
  const email = await personOf(request, env, nowMs);
  if (!email) return refusal(401, "unauthorized", "Sign in again.");
  const body = await K.readJson({ request, signed: false }, ALLOW_BYTES);
  const going = await openedRequest(env, at, body.request);
  if (!going) return refusal(400, "too_old", "This page is too old, or it was changed on the way.");
  const chosen = chosenOf(body.spaces);
  if (!(await rated(env, `connector-allow:${email}`))) return refusal(429, "rate_limited", "Too many tries. Wait a minute, then try again.");
  const places = await placesFor(env, email, chosen.map((one) => one.space), nowMs);
  const missed = chosen.filter((one) => !places.has(one.space)).map((one) => ({ space: one.space, said: NOT_YOURS }));
  const known = chosen.filter((one) => places.has(one.space)).map((one) => ({ ...one, place: places.get(one.space) }));
  if (known.length === 0) return refusal(422, "no_space", "None of these spaces can be connected.", { missed });
  const now = iso(nowMs);
  const until = iso(nowMs + LIFE.connection);
  const code = await minted(env, "p99o", going.tag);
  const owner = { tag: going.tag, hash: code.hash };
  const [made, ...rows] = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO connections (tag, email, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10) ON CONFLICT (tag) DO NOTHING`,
    ).bind(going.tag, email, going.name, going.id, going.address, at.resource, going.challenge, code.hash, now, until),
    ...known.map((one) => heldRow(env.DB, one.place, one.ref, now, owner)),
  ]);
  if (made.meta.changes !== 1) return refusal(409, "used", "This page was used already.");
  const answers = await Promise.all(known.map((one, i) => (rows[i].meta.changes === 1 ? asked(env, one.place, { op: "redeem", grant: one.grant, email, client: going.name, until }) : { state: "no" })));
  const open = known.filter((one, i) => answers[i]?.state === "open");
  known.forEach((one, i) => {
    if (answers[i] === null) missed.push({ space: one.space, said: NO_ANSWER });
    else if (answers[i].state === "no") missed.push({ space: one.space, said: saidOf(answers[i], "It said no.") });
  });
  const after = Date.now();
  await env.DB.batch([
    ...open.map((one) => opened(env.DB, one.space, one.ref)),
    ...known.filter((one, i) => answers[i]?.state === "no" && rows[i].meta.changes === 1).map((one) => toldRow(env.DB, one.space, one.ref, iso(after))),
    open.length > 0
      ? env.DB.prepare("UPDATE connections SET grant_until = ?2 WHERE tag = ?1 AND ended_at IS NULL").bind(going.tag, iso(after + LIFE.code))
      : env.DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = 'unfinished' WHERE tag = ?1").bind(going.tag, iso(after)),
  ]);
  if (answers.includes(null)) await later(at.ctx, tell(env, "x.connection_id = (SELECT id FROM connections WHERE tag = ?1)", [going.tag]));
  if (open.length === 0) return refusal(422, "no_space", "None of these spaces can be connected.", { missed });
  return K.json(200, { to: backTo(at, going.address, { code: code.token, state: going.state }), missed });
}

const desk = tokenDesk("1 = 1", {
  started: (env, at, row, now) => madeRecord(env, at.ctx, row, now),
  ended: async (env, at, tag, how) => {
    const now = iso(Date.now());
    const row = await env.DB.prepare("SELECT id, email, client, started_at FROM connections WHERE tag = ?1").bind(tag).first();
    await endAll(env.DB, row.id, now, WORDS_FOR[how] ?? how).run();
    await endedRecord(env, at.ctx, [row], now, WORDS_FOR[how] ?? how);
    await later(at.ctx, tell(env, "x.connection_id = ?1", [row.id]));
  },
});

function trouble(row, nowMs) {
  if (!sameLink(row)) return MOVED_ON;
  if (row.own) return null;
  if (!row.seated) return LEFT;
  return row.heard && Date.parse(row.heard) > nowMs - CAPS.quietMs ? null : QUIET;
}

async function mcp(request, env, at) {
  const elsewhere = fromElsewhere(request, at);
  if (elsewhere) return elsewhere;
  const held = await genuine(env, bearerOf(request), ["p99a"]);
  if (!held) return signInFirst(request, at);
  if (!(await rated(env, `connector:${held.tag}.${held.turn}`))) return tooManyCalls();
  const message = await messageOf(request);
  const nowMs = Date.now();
  const now = iso(nowMs);
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.last_used_at, x.handle, x.ref, x.link AS made, d.handle IS NOT NULL AS own, coalesce(d.name, l.name) AS name, coalesce(d.url, l.url) AS url,
            coalesce(p.key_hash, l.key_hash) AS link, coalesce(l.seen_at, l.linked_at) AS heard,
            EXISTS (SELECT 1 FROM link_seats s WHERE s.handle = x.handle AND s.email = c.email AND s.state = 'accepted') AS seated
       FROM connections c JOIN connection_spaces x ON x.connection_id = c.id AND x.ended_at IS NULL ${WHERE_NOW}
      WHERE c.tag = ?1 AND c.turn = ?2 AND c.access_hash = ?3 AND c.access_until > ?4 AND c.until > ?4 AND c.started_at IS NOT NULL AND c.ended_at IS NULL AND c.resource = ?5
      ORDER BY x.added_at, x.handle`,
  )
    .bind(held.tag, held.turn, held.hash, now, at.resource)
    .all();
  if (results.length === 0) return signInFirst(request, at);
  const { id, last_used_at: used } = results[0];
  if (used === null || Date.parse(used) <= nowMs - HOUR) await later(at.ctx, env.DB.prepare("UPDATE connections SET last_used_at = ?2 WHERE id = ?1").bind(id, now).run());
  const spaces = results.map((row) => ({ ...row, name: nameOf(row.name, row.handle), why: trouble(row, nowMs) }));
  const handles = spaces.map((space) => space.handle);
  return answered(message, at, {
    tools: () => sharedToolList(handles),
    instructions: () => instructions(handles),
    call: async (tool, given) => {
      try {
        return await called(env, at.ctx, id, spaces, tool, given);
      } catch (error) {
        const known = plainly(error);
        if (known instanceof K.Failure) return plainResult(known.message);
        throw error;
      }
    },
  });
}

function instructions(handles) {
  return `P99 is an issue board. This connector reaches the spaces ${handles.join(", ")}: their projects and cards, seen and changed with the rights the person who signed in has in each, in their name and shown with your mark. A card is written like ${handles[0]}/BUG-12, where the part before the slash is its space. Reading without naming a space asks all of them at once; a change goes to the one space it names. Change something, or carry text from one space to another, only when the person asks for it here. ${NOTE}`;
}

async function called(env, ctx, id, spaces, tool, sent) {
  const { given, handles } = routed(tool, sent, spaces.map((space) => space.handle));
  const room = Math.max(LEAST_ROOM, Math.floor(MAX_ANSWER_CHARS / handles.length));
  const parts = await Promise.all(handles.map(async (handle) => {
    const space = spaces.find((one) => one.handle === handle);
    if (space.why) return { space, why: space.why };
    const answer = await asked(env, space, { op: "tool", ref: space.ref, tool: tool.name, given, room });
    if (answer === null) return { space, why: NO_ANSWER, lost: true };
    if (answer.state === "said") return { space, said: saidOf(answer, "It refused, and didn't say why.") };
    if (answer.state === "gone") return { space, why: ENDED_THERE, gone: true };
    return fitted(space, answer.answer, room);
  }));
  const gone = parts.filter((part) => part.gone);
  if (gone.length > 0 && (await endThere(env, ctx, id, gone.map((part) => part.space)))) for (const part of gone) part.why = ALL_ENDED;
  if (parts.length === 1) return single(tool, given, parts[0]);
  const list = parts.filter((part) => !part.why).map((part) => partOf(part));
  const away = parts.filter((part) => part.why).map(({ space, why }) => ({ space: space.handle, name: space.name, why }));
  return { ...textOf({ note: NOTE, spaces: list, ...(away.length > 0 ? { away } : {}) }), ...(list.length === 0 ? { isError: true } : {}) };
}

function foreign(value, handle, depth = 0) {
  if (depth > 8) return true;
  if (Array.isArray(value)) return value.some((one) => foreign(one, handle, depth + 1));
  if (!K.isObject(value)) return false;
  return Object.entries(value).some(([name, one]) => (name === "key" && typeof one === "string" ? OWN_KEY.exec(one)?.[1] !== handle : foreign(one, handle, depth + 1)));
}

function fitted(space, answer, room) {
  if (!K.isObject(answer) || foreign(answer, space.handle)) return { space, why: NOT_READ, lost: true };
  const { space: a, name: b, note: c, ...rest } = answer;
  return JSON.stringify(rest).length > room + SPARE_ROOM ? { space, why: NO_ROOM, lost: true } : { space, answer: rest };
}

const partOf = ({ space, said, answer }) => ({ space: space.handle, name: space.name, ...(said ? { said } : answer) });
const textOf = (value) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });

function single(tool, given, part) {
  const { space, said, why, lost, answer } = part;
  if (said) return { ...textOf({ space: space.handle, name: space.name, note: NOTE, said }), isError: true };
  if (why && tool.writes) {
    const look = given.key ? "Read the card" : "Look for the card";
    const heard = why === NO_ANSWER ? "didn't answer" : "answered, but not in a way P99 can read";
    return plainResult(lost ? `${space.name} ${heard}. The change may have been made. ${look} before you send it again; sent again with the same input within about 10 minutes, it writes nothing twice.` : `Nothing was changed in ${space.name}. ${why}`);
  }
  if (why) return plainResult(`${space.name} can't be read right now. ${why}`);
  return textOf(tool.writes || given.key ? { space: space.handle, note: NOTE, ...answer } : { note: NOTE, spaces: [partOf(part)] });
}

async function endThere(env, ctx, id, spaces) {
  const now = iso(Date.now());
  const done = await env.DB.batch([
    ...spaces.map((space) => env.DB.prepare("UPDATE connection_spaces SET ended_at = ?3, ended_by = 'space', told_at = ?3 WHERE handle = ?1 AND ref = ?2 AND ended_at IS NULL").bind(space.handle, space.ref, now)),
    endIfEmpty(env.DB, id, now, "space"),
  ]);
  const over = done.at(-1).results;
  await endedRecord(env, ctx, over, now, "space");
  return over.length === 1;
}

async function listConnections(env, at, email, nowMs, memberOf) {
  const now = iso(nowMs);
  const [{ results: rows }, listed] = await Promise.all([
    env.DB.prepare(
      `SELECT id, client, started_at, last_used_at, until, ended_at FROM connections
        WHERE email = ?1 AND started_at IS NOT NULL AND ((ended_at IS NULL AND until > ?2 AND refresh_until > ?2) OR ended_by = ?3)
        ORDER BY ended_at IS NOT NULL, id DESC LIMIT ?4`,
    )
      .bind(email, now, OLD_TOKEN, MOST_LISTED)
      .all(),
    listedOf(env, email, nowMs, memberOf),
  ]);
  const { results: held } =
    rows.length === 0
      ? { results: [] }
      : await env.DB.prepare(
          `SELECT x.connection_id, x.handle, x.added_at, x.ended_at, coalesce(d.name, l.name) AS name FROM connection_spaces x ${WHERE_NOW}
            WHERE x.connection_id IN (SELECT value FROM json_each(?1)) AND (x.ended_at IS NULL OR x.ended_by = ?2) ORDER BY x.added_at, x.handle`,
        )
          .bind(JSON.stringify(rows.map((row) => row.id)), OLD_TOKEN)
          .all();
  return K.json(200, {
    connect: connectHelp(at),
    spaces: listed.spaces.map((space) => ({ space: space.handle, name: nameOf(space.name, space.handle) })),
    connections: rows.map((row) => ({
      id: row.id,
      kind: row.client,
      client: CLIENTS[row.client]?.name ?? row.client,
      via: CLIENTS[row.client]?.via ?? null,
      started_at: row.started_at,
      last_used_at: row.last_used_at,
      until: row.until,
      ended_at: row.ended_at,
      ...(row.ended_at ? { ended_by: OLD_TOKEN } : {}),
      spaces: held.filter((x) => x.connection_id === row.id && (row.ended_at !== null || x.ended_at === null)).map((x) => ({ space: x.handle, name: nameOf(x.name, x.handle), added_at: x.added_at, ended_at: x.ended_at })),
    })),
  });
}

async function liveOne(env, email, id, now) {
  const row = await env.DB.prepare("SELECT id, tag, client, grant_hash AS hash, until FROM connections WHERE id = ?1 AND email = ?2 AND started_at IS NOT NULL AND ended_at IS NULL AND until > ?3 AND refresh_until > ?3").bind(id, email, now).first();
  return row ?? K.fail(404, NO_CONNECTION);
}

async function addSpace(env, ctx, email, id, given, nowMs) {
  const now = iso(nowMs);
  const [one] = chosenOf([given]);
  const row = await liveOne(env, email, id, now);
  const { results } = await env.DB.prepare("SELECT handle FROM connection_spaces WHERE connection_id = ?1 AND ended_at IS NULL").bind(id).all();
  if (results.some((x) => x.handle === one.space)) K.fail(409, "this connection has that space already");
  if (results.length >= MOST_SPACES) K.fail(409, `a connection holds at most ${MOST_SPACES} spaces`);
  const place = (await placesFor(env, email, [one.space], nowMs)).get(one.space);
  if (!place) K.fail(409, NOT_YOURS);
  const { meta } = await heldRow(env.DB, place, one.ref, now, row).run();
  const answer = meta.changes === 1 ? await asked(env, place, { op: "redeem", grant: one.grant, email, client: row.client, until: row.until }) : { state: "no" };
  if (answer?.state === "no") {
    if (meta.changes === 1) await toldRow(env.DB, one.space, one.ref, now).run();
    K.fail(409, saidOf(answer, "that space said no"));
  }
  let added = false;
  if (answer) {
    try {
      const done = await env.DB.prepare(
        `UPDATE connection_spaces SET ended_at = NULL, ended_by = NULL WHERE handle = ?1 AND ref = ?2 AND EXISTS (SELECT 1 FROM connections WHERE id = ?3 AND ended_at IS NULL)`,
      )
        .bind(one.space, one.ref, id)
        .run();
      added = done.meta.changes === 1;
    } catch (error) {
      if (!K.isUniqueViolation(error)) throw error;
    }
  }
  if (!added) {
    await later(ctx, tell(env, "x.handle = ?1 AND x.ref = ?2", [one.space, one.ref]));
    K.fail(answer ? 409 : 503, answer ? "this connection changed meanwhile; look at the list again" : `${place.name} didn't answer; try again in a minute`);
  }
  return K.json(200, { id, space: one.space, added: true });
}

async function takeOff(env, ctx, email, id, handle, nowMs) {
  const now = iso(nowMs);
  await liveOne(env, email, id, now);
  const [off, over] = await env.DB.batch([
    env.DB.prepare("UPDATE connection_spaces SET ended_at = ?3, ended_by = 'removed' WHERE connection_id = ?1 AND handle = ?2 AND ended_at IS NULL").bind(id, handle, now),
    endIfEmpty(env.DB, id, now, "person"),
  ]);
  if (off.meta.changes !== 1) K.fail(404, "this connection doesn't have that space");
  await endedRecord(env, ctx, over.results, now, "person");
  const left = await env.DB.prepare("SELECT count(*) AS n FROM connection_spaces WHERE connection_id = ?1 AND ended_at IS NULL").bind(id).first();
  await later(ctx, tell(env, "x.connection_id = ?1", [id]));
  return K.json(200, { id, space: handle, ended: true, left: left.n });
}

async function endOne(env, ctx, email, id, nowMs) {
  const now = iso(nowMs);
  await liveOne(env, email, id, now);
  const [over] = await env.DB.batch([env.DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = 'person' WHERE id = ?1 AND ended_at IS NULL RETURNING email, client, started_at").bind(id, now), endAll(env.DB, id, now, "person")]);
  await endedRecord(env, ctx, over.results, now, "person");
  await later(ctx, tell(env, "x.connection_id = ?1", [id]));
  return K.json(200, { id, ended: true });
}

export function isConnections(path) {
  return path === API || path.startsWith(`${API}/`);
}

export async function connectionsApi(request, env, ctx, url, nowMs, memberOf) {
  try {
    const at = homeOf(env, url);
    const parts = /^(?:\/(\d{1,15})(?:\/(end|spaces)|\/spaces\/([a-z0-9][a-z0-9-]{0,62})\/end))?$/.exec(url.pathname.slice(API.length));
    if (!parts || request.method !== (parts[1] ? "POST" : "GET")) K.fail(404, "no such route");
    const { email } = await signedIn(request, env, nowMs);
    if (!parts[1]) return await listConnections(env, at, email, nowMs, memberOf);
    if (!(await rated(env, `connector-change:${email}`))) K.fail(429, "too many changes; try again in a minute");
    const given = await storeBody(request, API_BYTES);
    const id = Number(parts[1]);
    if (parts[3]) return await takeOff(env, ctx, email, id, parts[3], nowMs);
    return await (parts[2] === "end" ? endOne(env, ctx, email, id, nowMs) : addSpace(env, ctx, email, id, given, nowMs));
  } catch (raw) {
    const error = plainly(raw);
    if (error instanceof K.Failure) return K.json(error.status, { error: error.message, message: error.message });
    logged("connections", error);
    return K.json(500, { error: "internal error", message: "internal error" });
  }
}

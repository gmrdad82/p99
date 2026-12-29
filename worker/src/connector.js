import { K, remember } from "./kit.js";
import { sharedLink } from "./link.js";
import { admittedCode, trustedCodes } from "./standalone.js";
import { MCP, allow, authorize, connectionRows, connectorHome, revoke, signIn, token } from "./connector-auth.js";
import { NOTE, plainResult, toolList } from "./connector-list.js";
import { pageFont, plainPage } from "./connector-page.js";
import { TROUBLE, answered, bearerOf, failed, fromElsewhere, issuerPage, logged, messageOf, resourcePage, signInFirst, tooManyCalls, wrongMethod } from "./connector-mcp.js";
import { CLIENTS, askedClient, genuine, hashed, rated, register } from "./connector-oauth.js";
import { runTool } from "./connector-tools.js";
import { fileResponse } from "./shell.js";

const CONNECT = "/_p99/connect";
const RESOURCE_PAGE = `/.well-known/oauth-protected-resource${MCP}`;
const ISSUER_PAGE = "/.well-known/oauth-authorization-server/_p99";
const SPENT_MS = 60 * 1000;
const MOST_SPENT = 1000;

export const DAILY = {
  person: { calls: 1000, rows: 250000, writes: 100 },
  space: { calls: 4000, rows: 750000, writes: 300 },
};

const ROUTES = {
  [MCP]: { method: "POST", kind: "mcp", run: mcp },
  [RESOURCE_PAGE]: { method: "GET", kind: "json", run: (request, env, at) => resourcePage(at) },
  [ISSUER_PAGE]: { method: "GET", kind: "json", run: (request, env, at) => issuerPage(at) },
  [`${CONNECT}/authorize`]: { method: "GET", kind: "page", run: authorize },
  [`${CONNECT}/signin`]: { method: "POST", kind: "page", run: signIn },
  [`${CONNECT}/allow`]: { method: "POST", kind: "page", run: allow },
  [`${CONNECT}/token`]: { method: "POST", kind: "json", run: token },
  [`${CONNECT}/register`]: { method: "POST", kind: "json", run: register },
  [`${CONNECT}/revoke`]: { method: "POST", kind: "json", run: revoke },
};

export const CONNECTOR_PATHS = Object.keys(ROUTES);

export function isConnector(path) {
  return Object.hasOwn(ROUTES, path);
}

function connectorAt(env, url) {
  const at = connectorHome(env, url);
  if (!at || url.origin !== at.origin) return null;
  return { ...at, host: new URL(at.origin).host, issuer: `${at.origin}/_p99`, path: CONNECT, paper: RESOURCE_PAGE, version: env.VERSION || "dev" };
}

export function connectorFont(request, env, url) {
  const font = request.method === "GET" || request.method === "HEAD" ? pageFont(url.pathname) : null;
  return font && connectorAt(env, url) ? fileResponse(font, env, request.method, url) : null;
}

export async function connectorRequest(request, env, ctx, url) {
  const at = connectorAt(env, url);
  if (!at) K.fail(404, "no such route");
  const route = ROUTES[url.pathname];
  if (request.method !== route.method) return wrongMethod(route.method);
  const link = route.kind === "page" ? sharedLink(env) : null;
  if (link) return plainPage(410, "P99 has one connector now", `Add ${link.door}/mcp instead; it can use this space and your others.`, CLIENTS[await askedClient(env, url.searchParams.get("client_id"), url.searchParams.get("redirect_uri"))] ?? null);
  try {
    return await route.run(request, env, at, url, ctx);
  } catch (error) {
    return failed(error, route.kind, url.pathname);
  }
}

async function mcp(request, env, at, url, ctx) {
  const elsewhere = fromElsewhere(request, at);
  if (elsewhere) return elsewhere;
  const held = await genuine(env, bearerOf(request), ["p99a"]);
  if (!held) return signInFirst(request, at);
  const turn = `${held.tag}.${held.turn}`;
  if (!(await rated(env, `connector:${turn}`))) return tooManyCalls();
  const message = await messageOf(request);
  const { response, parked } = await asPerson(env, ctx, at, { turn, tag: held.tag, writes: Boolean(message.tool?.writes), rows: (DB, now) => connectionRows(DB, held, at.resource, now) }, async (edit, call) => ({
    response: await answered(message, at, { tools: () => toolList(at, edit), instructions: () => instructions(at), call }),
  }));
  return response ?? (parked ? K.json(403, { error: "forbidden", message: parked }) : signInFirst(request, at));
}

export async function asPerson(env, ctx, at, { turn, tag, writes, rows }, run) {
  const over = stillSpent(turn, writes);
  if (over) return run(over.edit, async () => plainResult(over.said));
  const tally = { reads: 0, writes: 0 };
  const counted = { ...env, DB: K.countedRows(env.DB, tally) };
  const now = new Date().toISOString();
  const [found, used] = await counted.DB.batch([rows(counted.DB, now), usedToday(counted.DB, tag, now)]);
  if (found.results.length === 0) return { gone: true };
  const dir = await K.loadDirectory(counted);
  const code = admittedCode(trustedCodes(found.results), dir);
  if (!code) return { parked: `your access to ${at.title} is parked` };
  const { connection_id: id, connection_client: client } = found.results[0];
  const context = (asked, to) =>
    K.personContext(asked, counted, ctx, to, dir, code, now, {
      connector: true,
      actor: { email: code.email.toLowerCase(), name: code.name, agent: true, via: CLIENTS[client]?.via ?? null },
    });
  const { edit } = context(new Request(at.issuer), new URL(at.issuer));
  const past = pastLimit(used.results[0], at, writes);
  if (past) {
    remember(spent, turn, { ...past, edit, until: Date.now() + SPENT_MS }, MOST_SPENT);
    return run(edit, async () => plainResult(past.said));
  }
  let reserved = false;
  const reserve = async () => {
    if (reserved) return;
    if (!(await reserveWrite(counted.DB, id, now))) {
      const [{ results }] = await counted.DB.batch([usedToday(counted.DB, tag, now)]);
      K.fail(429, (pastLimit(results[0], at, true) ?? { said: TROUBLE }).said);
    }
    reserved = true;
  };
  const archived = new Set([...dir.projects.values()].filter((p) => p.archived).map((p) => p.name));
  const how = { env: counted, archived, context, reserve, now, tag, hash: (text) => hashed(env, text) };
  try {
    return await run(edit, (tool, given, more = {}) => runTool(tool, given, at, { ...how, ...more }));
  } finally {
    await countCall(env.DB, id, now, tally.reads).catch((error) => logged("count", error));
  }
}

const spent = new Map();

export function forgetSpent() {
  spent.clear();
}

function stillSpent(turn, writes) {
  const hit = spent.get(turn);
  if (!hit || (hit.changes && !writes)) return null;
  if (hit.until > Date.now() && new Date(hit.until - SPENT_MS).toISOString().slice(0, 10) === new Date().toISOString().slice(0, 10)) return hit;
  spent.delete(turn);
  return null;
}

function usedToday(DB, tag, now) {
  return DB.prepare(
    `SELECT COALESCE(sum(c.calls), 0) AS calls, COALESCE(sum(c.rows_read), 0) AS rows, COALESCE(sum(c.writes), 0) AS writes,
            COALESCE(sum(c.calls) FILTER (WHERE o.email = me.email), 0) AS my_calls,
            COALESCE(sum(c.rows_read) FILTER (WHERE o.email = me.email), 0) AS my_rows,
            COALESCE(sum(c.writes) FILTER (WHERE o.email = me.email), 0) AS my_writes
       FROM (SELECT k.email FROM connections x JOIN codes k ON k.id = x.code_id WHERE x.tag = ?1) me
       JOIN connections c ON c.day = ?2 JOIN codes o ON o.id = c.code_id`,
  ).bind(tag, now.slice(0, 10));
}

function pastLimit(used, at, writes) {
  const { person, space } = DAILY;
  const again = "It starts again at midnight UTC.";
  const rest = `${again} The board, the apps and p99 go on.`;
  if (used.my_calls >= person.calls || used.my_rows >= person.rows) return { said: `You reached today's limit for assistants in ${at.title}. ${rest}` };
  if (used.calls >= space.calls || used.rows >= space.rows) return { said: `${at.title} reached today's limit for assistants. ${rest}` };
  if (!writes) return null;
  const reading = `${again} Reading here, the board, the apps and p99 go on.`;
  if (used.my_writes >= person.writes) return { changes: true, said: `You reached today's limit of ${person.writes} changes by assistants in ${at.title}. ${reading}` };
  if (used.writes >= space.writes) return { changes: true, said: `${at.title} reached today's limit of ${space.writes} changes by assistants. ${reading}` };
  return null;
}

async function reserveWrite(DB, id, now) {
  const { meta } = await DB.prepare(
    `UPDATE connections SET day = ?2, writes = CASE WHEN day IS ?2 THEN writes ELSE 0 END + 1,
        calls = CASE WHEN day IS ?2 THEN calls ELSE 0 END, rows_read = CASE WHEN day IS ?2 THEN rows_read ELSE 0 END
      WHERE id = ?1
        AND (SELECT COALESCE(sum(c.writes), 0) FROM connections c WHERE c.day = ?2) < ?4
        AND (SELECT COALESCE(sum(c.writes), 0) FROM connections c JOIN codes o ON o.id = c.code_id
              WHERE c.day = ?2 AND o.email = (SELECT k.email FROM codes k WHERE k.id = connections.code_id)) < ?3`,
  )
    .bind(id, now.slice(0, 10), DAILY.person.writes, DAILY.space.writes)
    .run();
  return meta.changes > 0;
}

function countCall(DB, id, now, rows) {
  const day = now.slice(0, 10);
  return DB.batch([
    DB.prepare("UPDATE connections SET day = ?2, calls = 0, rows_read = 0, writes = 0 WHERE id = ?1 AND day IS NOT ?2").bind(id, day),
    DB.prepare("UPDATE connections SET last_used_at = ?2, calls = calls + 1, rows_read = rows_read + ?3 WHERE id = ?1").bind(id, now, rows),
  ]);
}

function instructions(at) {
  return `${at.title} is the P99 space ${at.space} at ${at.board}: its projects and cards, seen and changed with the rights and in the name of the person who signed in, shown with your mark. Cards are written like ${at.handle}/BUG-12. Change something only when the person asks for it here. ${NOTE}`;
}

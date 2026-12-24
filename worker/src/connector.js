import { K, boardHandle, isLocal, ownBoard, readJsonValue, remember } from "./kit.js";
import { limitOf } from "./limits.js";
import { spaceOf } from "./spaces.js";
import { admittedCode, trustedCodes } from "./standalone.js";
import { CLIENTS, SCOPE, allow, authorize, connectionRows, genuine, plainPage, rated, register, revoke, signIn, token } from "./connector-auth.js";
import { NOTE, plainResult, runTool, toolList, toolNamed } from "./connector-tools.js";

const MCP = "/_p99/mcp";
const CONNECT = "/_p99/connect";
const RESOURCE_PAGE = `/.well-known/oauth-protected-resource${MCP}`;
const ISSUER_PAGE = "/.well-known/oauth-authorization-server/_p99";
const NEWEST = "2026-07-28";
const EARLIER = ["2025-11-25", "2025-06-18"];
const SERVED = [NEWEST, ...EARLIER];
const META = "io.modelcontextprotocol/";
const TOOLS_FRESH_MS = 5 * 60 * 1000;
const SPENT_MS = 60 * 1000;
const MOST_SPENT = 1000;

export const DAILY = {
  person: { calls: 1000, rows: 250000, writes: 100 },
  space: { calls: 4000, rows: 750000, writes: 300 },
};

const ROUTES = {
  [MCP]: { method: "POST", kind: "mcp", run: mcp },
  [RESOURCE_PAGE]: { method: "GET", kind: "json", run: (request, env, at) => document(resourcePage(at)) },
  [ISSUER_PAGE]: { method: "GET", kind: "json", run: (request, env, at) => document(issuerPage(at)) },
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

export function connectorAt(env, url) {
  const board = ownBoard(env);
  if (!board || !boardHandle(env)) return null;
  const local = env.LOOP_TEST === "1" && isLocal(url);
  const origin = local ? url.origin : new URL(board).origin;
  if (url.origin !== origin) return null;
  const space = spaceOf(env).name;
  return { origin, handle: boardHandle(env), host: new URL(origin).host, issuer: `${origin}/_p99`, resource: origin + MCP, path: CONNECT, board: local ? `${origin}/_p99` : board, space, title: `P99 ${space}`, version: env.VERSION || "dev" };
}

export async function connectorRequest(request, env, ctx, url) {
  const at = connectorAt(env, url);
  if (!at) K.fail(404, "no such route");
  const route = ROUTES[url.pathname];
  if (request.method !== route.method) return new Response(null, { status: 405, headers: { allow: route.method, "cache-control": "no-store" } });
  try {
    return await route.run(request, env, at, url, ctx);
  } catch (error) {
    return failed(error, route.kind, url.pathname);
  }
}

function failed(error, kind, name) {
  let status = 500;
  let text = "Something went wrong here. Try again in a minute.";
  if (error instanceof K.Failure) [status, text] = [error.status, error.message];
  else {
    const hit = limitOf(error);
    if (hit) [status, text] = [503, hit.said];
    logged(name, error);
  }
  if (kind === "page") return plainPage(status, "This page can't open", text);
  return K.json(status, { error: status >= 500 ? "server_error" : "invalid_request", error_description: text });
}

function logged(name, error) {
  console.error(`connector ${name}: ${error && error.message ? error.message : "failed"}`);
}

function document(body) {
  return K.json(200, body, { "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" });
}

function resourcePage(at) {
  return { resource: at.resource, resource_name: at.title, authorization_servers: [at.issuer], scopes_supported: [SCOPE], bearer_methods_supported: ["header"] };
}

function issuerPage(at) {
  const to = at.origin + CONNECT;
  return {
    issuer: at.issuer,
    authorization_endpoint: `${to}/authorize`,
    token_endpoint: `${to}/token`,
    registration_endpoint: `${to}/register`,
    revocation_endpoint: `${to}/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
    revocation_endpoint_auth_methods_supported: ["none"],
    client_id_metadata_document_supported: true,
    authorization_response_iss_parameter_supported: true,
    scopes_supported: [SCOPE],
  };
}

function signInFirst(request, at) {
  const sent = request.headers.has("authorization") ? 'error="invalid_token", ' : "";
  return K.json(401, { error: "unauthorized", message: "sign in to this connector" }, { "www-authenticate": `Bearer ${sent}resource_metadata="${at.origin}${RESOURCE_PAGE}", scope="${SCOPE}"` });
}

async function mcp(request, env, at, url, ctx) {
  const origin = request.headers.get("origin");
  if (origin !== null && origin !== at.origin) return K.json(403, { error: "forbidden", message: "another site can't call this address" });
  const bearer = /^Bearer +(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  const held = bearer ? await genuine(env, bearer[1], ["p99a"]) : null;
  if (!held) return signInFirst(request, at);
  const turn = `${held.tag}.${held.turn}`;
  if (!(await rated(env, `connector:${turn}`))) return K.json(429, { error: "rate_limited", message: "too many calls with this connection; try again in a minute" }, { "retry-after": "60" });
  const message = await messageOf(request);
  const writes = Boolean(message.tool?.writes);
  const over = stillSpent(turn, writes);
  if (over) return answered(message, at, over.edit, async () => plainResult(over.said));
  const tally = { reads: 0, writes: 0 };
  const counted = { ...env, DB: K.countedRows(env.DB, tally) };
  const now = new Date().toISOString();
  const [found, used] = await counted.DB.batch([connectionRows(counted.DB, held, at.resource, now), usedToday(counted.DB, held.tag, now)]);
  if (found.results.length === 0) return signInFirst(request, at);
  const dir = await K.loadDirectory(counted);
  const code = admittedCode(trustedCodes(found.results), dir);
  if (!code) return K.json(403, { error: "forbidden", message: `your access to ${at.title} is parked` });
  const { connection_id: id, connection_client: client } = found.results[0];
  const context = (asked, to) =>
    K.personContext(asked, counted, ctx, to, dir, code, now, {
      connector: true,
      actor: { email: code.email.toLowerCase(), name: code.name, agent: true, via: CLIENTS[client]?.via ?? null },
    });
  const { edit } = context(new Request(at.resource), new URL(at.resource));
  const past = pastLimit(used.results[0], at, writes);
  if (past) {
    remember(spent, turn, { ...past, edit, until: Date.now() + SPENT_MS }, MOST_SPENT);
    return answered(message, at, edit, async () => plainResult(past.said));
  }
  let reserved = false;
  const reserve = async () => {
    if (reserved) return;
    if (!(await reserveWrite(counted.DB, id, now))) {
      const [{ results }] = await counted.DB.batch([usedToday(counted.DB, held.tag, now)]);
      K.fail(429, (pastLimit(results[0], at, true) ?? { said: "Something went wrong here. Try again in a minute." }).said);
    }
    reserved = true;
  };
  const how = { env: counted, context, reserve, now, tag: held.tag, hash: (text) => K.codeHash(env, text) };
  try {
    return await answered(message, at, edit, (tool, given) => runTool(tool, given, at, how));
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

const PARSE = -32700;
const INVALID = -32600;
const NO_METHOD = -32601;
const PARAMS = -32602;
const INTERNAL = -32603;
const HEADERS = -32020;
const VERSION = -32022;

function wrong(status, code, message, id = null, data) {
  return { status, body: { jsonrpc: "2.0", id, error: { code, message, ...(data ? { data } : {}) } } };
}

async function messageOf(request) {
  const version = request.headers.get("mcp-protocol-version");
  let body;
  try {
    body = await readJsonValue({ request, signed: false }, K.MAX_JSON_BYTES);
  } catch (error) {
    if (!(error instanceof K.Failure)) throw error;
    return { wrong: wrong(error.status, error.status === 413 ? INVALID : PARSE, error.message) };
  }
  if (!K.isObject(body) || body.jsonrpc !== "2.0" || typeof body.method !== "string") return { wrong: wrong(400, INVALID, "send one JSON-RPC message") };
  const { id, method } = body;
  if (id === undefined && method.startsWith("notifications/")) return { silent: true };
  if (typeof id !== "string" && !Number.isSafeInteger(id)) return { wrong: wrong(400, INVALID, "a message needs an id that is text or a whole number") };
  const params = body.params ?? {};
  if (!K.isObject(params)) return { wrong: wrong(400, PARAMS, "params must be an object", id) };
  const meta = K.isObject(params._meta) ? params._meta : {};
  const told = meta[`${META}protocolVersion`];
  const versions = { supported: SERVED, requested: String(told ?? version).slice(0, 40) };
  if (told !== undefined && version !== told) return { wrong: wrong(400, HEADERS, "MCP-Protocol-Version and the message name different versions", id) };
  if (version !== null && !SERVED.includes(version) && method !== "initialize") return { wrong: wrong(400, VERSION, "this protocol version is not served", id, versions) };
  const modern = version === NEWEST && method !== "initialize";
  if (modern) {
    if (told === undefined || !K.isObject(meta[`${META}clientCapabilities`])) return { wrong: wrong(400, PARAMS, "_meta must carry the protocol version and the client's capabilities", id) };
    if (request.headers.get("mcp-method") !== method) return { wrong: wrong(400, HEADERS, "Mcp-Method and the message name different methods", id) };
    if (method === "tools/call" && request.headers.get("mcp-name") !== params.name) return { wrong: wrong(400, HEADERS, "Mcp-Name and the message name different tools", id) };
  }
  if (method !== "tools/call") return { id, method, params, modern };
  const tool = toolNamed(params.name);
  if (!tool) return { wrong: wrong(200, PARAMS, "there is no such tool", id) };
  const given = params.arguments ?? {};
  if (!K.isObject(given)) return { wrong: wrong(200, PARAMS, "arguments must be an object", id) };
  return { id, method, params, modern, tool, given };
}

function sent(reply) {
  return K.json(reply.status, reply.body, { "x-content-type-options": "nosniff" });
}

async function answered(message, at, edit, call) {
  if (message.silent) return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  if (message.wrong) return sent(message.wrong);
  const { id, modern } = message;
  let result;
  try {
    result = await resultOf(message, at, edit, call);
  } catch (error) {
    logged(message.tool?.name ?? message.method, error);
    return sent(wrong(500, INTERNAL, limitOf(error)?.said ?? "Something went wrong here. Try again in a minute.", id));
  }
  if (result === null) return sent(wrong(modern ? 404 : 200, NO_METHOD, "there is no such method", id));
  if (modern) result = { resultType: "complete", ...result, _meta: { [`${META}serverInfo`]: serverInfo(at) } };
  return sent({ status: 200, body: { jsonrpc: "2.0", id, result } });
}

function serverInfo(at) {
  return { name: "p99", title: at.title, version: at.version };
}

function instructions(at) {
  return `${at.title} is the P99 space ${at.space} at ${at.board}: its projects and cards, seen and changed with the rights and in the name of the person who signed in, shown with your mark. Cards are written like ${at.handle}/BUG-12. Change something only when the person asks for it here. ${NOTE}`;
}

async function resultOf({ method, params, modern, tool, given }, at, edit, call) {
  if (method === "tools/call") return call(tool, given);
  if (method === "tools/list") return { tools: toolList(at, edit), ...(modern ? { ttlMs: TOOLS_FRESH_MS, cacheScope: "private" } : {}) };
  if (method === "ping") return {};
  if (method === "initialize") return { protocolVersion: EARLIER.includes(params.protocolVersion) ? params.protocolVersion : EARLIER[0], capabilities: { tools: {} }, serverInfo: serverInfo(at), instructions: instructions(at) };
  if (method === "server/discover" && modern) return { supportedVersions: SERVED, capabilities: { tools: {} }, instructions: instructions(at), ttlMs: TOOLS_FRESH_MS, cacheScope: "private" };
  return null;
}

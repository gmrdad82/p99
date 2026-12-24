import { K, readJsonValue } from "./kit.js";
import { limitOf } from "./limits.js";
import { SCOPE } from "./connector-oauth.js";
import { toolNamed } from "./connector-list.js";
import { plainPage } from "./connector-page.js";

const NEWEST = "2026-07-28";
const EARLIER = ["2025-11-25", "2025-06-18"];
const SERVED = [NEWEST, ...EARLIER];
const META = "io.modelcontextprotocol/";
const TOOLS_FRESH_MS = 5 * 60 * 1000;
export const TROUBLE = "Something went wrong here. Try again in a minute.";

export function logged(name, error) {
  console.error(`connector ${name}: ${error && error.message ? error.message : "failed"}`);
}

const sentence = (text) => text[0].toUpperCase() + text.slice(1) + (/[.!?…]$/.test(text) ? "" : ".");

export function failed(error, kind, name) {
  let status = 500;
  let text = TROUBLE;
  let code;
  if (error instanceof K.Failure) [status, text, code] = [error.status, error.message, error.code];
  else {
    const hit = limitOf(error);
    if (hit) [status, text] = [503, hit.said];
    logged(name, error);
  }
  if (kind === "page") return plainPage(status, "This page can't open", sentence(text));
  return K.json(status, { error: status >= 500 ? "server_error" : "invalid_request", error_description: text, ...(code ? { code } : {}) });
}

export function wrongMethod(allow) {
  return new Response(null, { status: 405, headers: { allow, "cache-control": "no-store" } });
}

function document(body) {
  return K.json(200, body, { "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" });
}

export function resourcePage(at) {
  return document({ resource: at.resource, resource_name: at.title, authorization_servers: [at.issuer], scopes_supported: [SCOPE], bearer_methods_supported: ["header"] });
}

export function issuerPage(at) {
  const to = at.origin + at.path;
  return document({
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
  });
}

export function signInFirst(request, at) {
  const sent = request.headers.has("authorization") ? 'error="invalid_token", ' : "";
  return K.json(401, { error: "unauthorized", message: "sign in to this connector" }, { "www-authenticate": `Bearer ${sent}resource_metadata="${at.origin}${at.paper}", scope="${SCOPE}"` });
}

export function fromElsewhere(request, at) {
  const origin = request.headers.get("origin");
  return origin !== null && origin !== at.origin ? K.json(403, { error: "forbidden", message: "another site can't call this address" }) : null;
}

export function bearerOf(request) {
  return /^Bearer +(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1] ?? null;
}

export function tooManyCalls() {
  return K.json(429, { error: "rate_limited", message: "too many calls with this connection; try again in a minute" }, { "retry-after": "60" });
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

export async function messageOf(request) {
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

export async function answered(message, at, { tools, instructions, call }) {
  if (message.silent) return new Response(null, { status: 202, headers: { "cache-control": "no-store" } });
  if (message.wrong) return sent(message.wrong);
  const { id, modern } = message;
  let result;
  try {
    result = await resultOf(message, at, { tools, instructions, call });
  } catch (error) {
    logged(message.tool?.name ?? message.method, error);
    return sent(wrong(500, INTERNAL, limitOf(error)?.said ?? TROUBLE, id));
  }
  if (result === null) return sent(wrong(modern ? 404 : 200, NO_METHOD, "there is no such method", id));
  if (modern) result = { resultType: "complete", ...result, _meta: { [`${META}serverInfo`]: serverInfo(at) } };
  return sent({ status: 200, body: { jsonrpc: "2.0", id, result } });
}

function serverInfo(at) {
  return { name: "p99", title: at.title, version: at.version };
}

async function resultOf({ method, params, modern, tool, given }, at, { tools, instructions, call }) {
  if (method === "tools/call") return call(tool, given);
  if (method === "tools/list") return { tools: await tools(), ...(modern ? { ttlMs: TOOLS_FRESH_MS, cacheScope: "private" } : {}) };
  if (method === "ping") return {};
  if (method === "initialize") return { protocolVersion: EARLIER.includes(params.protocolVersion) ? params.protocolVersion : EARLIER[0], capabilities: { tools: {} }, serverInfo: serverInfo(at), instructions: await instructions() };
  if (method === "server/discover" && modern) return { supportedVersions: SERVED, capabilities: { tools: {} }, instructions: await instructions(), ttlMs: TOOLS_FRESH_MS, cacheScope: "private" };
  return null;
}

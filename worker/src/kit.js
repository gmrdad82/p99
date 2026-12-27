import { encoder, hex, hexBytes, joinChunks, sha256Hex } from "./bytes.js";
import { fold, isChars } from "./text.js";
import { ipKey } from "./tries.js";
import { said } from "./said.js";

export const ERROR_CODES = {
  400: "invalid",
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
  413: "too_large",
  428: "totp_required",
  429: "rate_limited",
  500: "internal",
};

export const MAX_JSON_BYTES = 256 * 1024;
export const MAX_TITLE_CHARS = 200;
export const MAX_BODY_CHARS = 20000;
export const PAGE_RULE = "page must have an http(s) url, a path starting with / and a title";
export const KIND_PREFIXES = { bug: "BUG", feature: "FTR", improvement: "IMP", question: "ASK", task: "TSK", video: "VID" };
const OLD_PREFIXES = { FEAT: "feature", Q: "question", TASK: "task" };
const KINDS = Object.keys(KIND_PREFIXES);
const PREFIX_KINDS = { ...Object.fromEntries(KINDS.map((kind) => [KIND_PREFIXES[kind], kind])), ...OLD_PREFIXES };
export const KIND_RULE = `kind must be ${KINDS.slice(0, -1).join(", ")} or ${KINDS.at(-1)}`;
export const EMPTY_SHA256 = "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";
export const EVENT_INSERT = "INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at, actor_agent, actor_via)";
export const PRIVATE_NOTES_GONE = "Private notes are gone. Send it as an ordinary comment.";
export const READ_BY_OLDER_P99 = Object.freeze({ internal: false });
export const OWNER_ONLY = "only an Owner may do this";
export const VIEWER_REFUSED = "a Viewer sees cards and comments on them; only an Editor or an Owner changes a card";
const HUB_NAME = "hub";
const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f‎‏‪-‮⁦-⁩]/g;

export class Failure extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function fail(status, message, code) {
  throw new Failure(status, message, code);
}

export function json(status, body, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers },
  });
}

export function errorResponse(status, message, code) {
  return json(status, { error: code || ERROR_CODES[status] || "internal", message, said: said(message) });
}

export function keyOf(kind, id) {
  return `${KIND_PREFIXES[kind] || "BUG"}-${id}`;
}

export function kindOfPrefix(prefix) {
  const word = String(prefix).toUpperCase();
  return Object.hasOwn(PREFIX_KINDS, word) ? PREFIX_KINDS[word] : null;
}

export function currentKey(text) {
  return String(text).replace(/^([A-Za-z]+)-(\d*)$/, (all, head, number) => {
    const word = head.toUpperCase();
    return Object.hasOwn(OLD_PREFIXES, word) ? `${KIND_PREFIXES[OLD_PREFIXES[word]]}-${number}` : all;
  });
}

export function detailToday(kind, detail) {
  if (kind !== "merge") return detail;
  for (const field of ["into", "item"]) {
    if (typeof detail[field] === "string") detail[field] = currentKey(detail[field]);
  }
  return detail;
}

export function parseKey(raw) {
  let text;
  try {
    text = decodeURIComponent(String(raw));
  } catch {
    return null;
  }
  const match = /^(?:([A-Za-z]{1,10})-)?(\d{1,15})$/.exec(text.trim());
  if (!match || (match[1] && !kindOfPrefix(match[1]))) return null;
  const id = Number(match[2]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

export function isUid(value) {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,64}$/.test(value);
}

export function requireUid(value, field = "client_uid") {
  if (!isUid(value)) fail(400, `${field} must be 1 to 64 letters, digits, dots, dashes or underscores`);
  return value;
}

export function remember(map, key, value, max) {
  map.delete(key);
  if (map.size >= max) map.delete(map.keys().next().value);
  map.set(key, value);
}

export function clean(value) {
  return typeof value === "string" ? value.replace(CONTROL_CHARS, "") : value;
}

export function isText(value, min, max) {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

export function isEmail(value) {
  return isText(value, 3, 254) && /^[^\s@]+@[^\s@]+$/.test(value);
}

export function isHostName(value) {
  return (
    typeof value === "string" &&
    value.length <= 253 &&
    /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)*$/.test(value)
  );
}

export function emailOf(raw) {
  const email = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

export function doorUrl(env) {
  const door = typeof env.DOOR === "string" ? env.DOOR.trim().replace(/\/+$/, "") : "";
  return /^https?:\/\/[^/\s]+$/.test(door) ? door : null;
}

export const SHARED_BOARD = "https://p99.pitomd.com";

export const OLDEST_CLIENT = 5;
export const TOO_OLD = "update P99: this space needs version 5 or newer";

export function clientTooOld(request) {
  const major = /^(\d+)\./.exec(request.headers.get("x-p99-version") || "");
  return !major || Number(major[1]) < OLDEST_CLIENT;
}

export function handled(handling) {
  return handling ? { handling } : {};
}

export function handlingOf(kind, at, activity, username) {
  if (!at || (activity && activity > at)) return null;
  if (kind === "ask") return { state: "waiting", on: username ?? null, at };
  if (kind === "handling") return { state: "working", at };
  return null;
}

export const HANDLE_RULE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function boardHandle(env) {
  const raw = [env.HANDLE, env.SPACE].map((v) => (typeof v === "string" ? v.trim() : "")).find((v) => v) || "";
  return HANDLE_RULE.test(raw) ? raw : null;
}

export function ownBoard(env) {
  const raw = typeof env.APP_HOST === "string" ? env.APP_HOST.trim().toLowerCase().replace(/\/+$/, "") : "";
  if (!raw || /[\s#?]/.test(raw)) return null;
  const cut = raw.indexOf("/");
  return cut < 0 ? `https://${raw}` : `https://${raw.slice(0, cut)}/_p99`;
}

export function directBoard(env) {
  return env.PROFILES_KEY ? null : ownBoard(env);
}

export function boardLinks(env) {
  const handle = boardHandle(env);
  const own = directBoard(env);
  if (own) return { url: `${own}/`, app_url: handle ? `p99://board?space=${handle}` : null };
  return handle ? { url: `${doorUrl(env) || SHARED_BOARD}/${handle}`, app_url: `p99://board?space=${handle}` } : null;
}

export function cardLinks(env, key) {
  const handle = boardHandle(env);
  const own = directBoard(env);
  if (own && key) return { url: `${own}/${key}`, app_url: handle ? `p99://card/${handle}/${key}` : null };
  if (!handle || !key) return null;
  return { url: `${doorUrl(env) || SHARED_BOARD}/${handle}/${key}`, app_url: `p99://card/${handle}/${key}` };
}

export function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function isLocal(url) {
  return url.hostname === "127.0.0.1" || url.hostname === "localhost";
}

export function managersOf(env) {
  return String(env.MANAGERS || "")
    .split(",")
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length > 0);
}

export function parseJson(text, fallback) {
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

export function decodeURIComponentSafe(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return "";
  }
}

export async function readBody(request, maxBytes) {
  const declared = request.headers.get("content-length");
  if (declared !== null && Number(declared) > maxBytes) fail(413, `the body is larger than ${maxBytes} bytes`);
  if (!request.body) return new Uint8Array(0);
  const reader = request.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => {});
      fail(413, `the body is larger than ${maxBytes} bytes`);
    }
    chunks.push(value);
  }
  return joinChunks(chunks, total);
}

export async function readJsonValue(c, maxBytes) {
  const bytes = await readBody(c.request, maxBytes);
  if (c.signed && (await sha256Hex(bytes)) !== c.bodyHash) fail(401, "the body does not match X-Content-SHA256");
  try {
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch {
    fail(400, "the body isn't valid JSON");
  }
}

export async function readJson(c, maxBytes) {
  const value = await readJsonValue(c, maxBytes);
  if (!isObject(value)) fail(400, "the body must be a JSON object");
  return value;
}

export async function storeBody(request, maxBytes) {
  const value = parseJson(new TextDecoder().decode(await readBody(request, maxBytes)), null);
  if (!isObject(value)) fail(400, "the body isn't a JSON object");
  return value;
}

export function isUniqueViolation(error) {
  return /UNIQUE constraint failed/i.test(String(error && error.message));
}

export function requireEmptyBody(c) {
  if (c.signed && c.bodyHash !== EMPTY_SHA256) fail(401, "the body does not match X-Content-SHA256");
}

export function requireManager(c) {
  if (!c.manager) fail(403, OWNER_ONLY);
}

export function requireEditor(c) {
  if (!c.edit) fail(403, VIEWER_REFUSED);
}

export function query(firstBinds = []) {
  const binds = [...firstBinds];
  return {
    binds,
    bind(value) {
      binds.push(value);
      return `?${binds.length}`;
    },
  };
}

export async function firstRows(DB, statements) {
  const live = statements.filter(Boolean);
  const results = live.length > 0 ? await DB.batch(live) : [];
  let next = 0;
  return statements.map((statement) => (statement ? (results[next++].results[0] ?? null) : null));
}

export function readStatement(c, itemId) {
  const [agent] = actorBinds(c);
  if (agent) {
    return c.env.DB.prepare(
      `UPDATE reads SET read_at = ?3, agent = 1
       WHERE actor_email = ?1 AND item_id = ?2 AND read_at >= (SELECT activity_at FROM items WHERE id = ?2)`,
    ).bind(c.actor.email, itemId, c.now);
  }
  return c.env.DB.prepare(
    `INSERT INTO reads (actor_email, item_id, read_at, agent) VALUES (?1, ?2, ?3, ?4)
     ON CONFLICT (actor_email, item_id) DO UPDATE SET read_at = excluded.read_at, agent = excluded.agent`,
  ).bind(c.actor.email, itemId, c.now, agent);
}

export function viaOf(c) {
  return c.actor && c.actor.agent ? (c.actor.via ?? null) : null;
}

export function actorBinds(c) {
  return [c.actor && c.actor.agent ? 1 : 0, viaOf(c)];
}

export function byOf(c) {
  return c.actor ? { name: c.actor.name, agent: Boolean(c.actor.agent), via: viaOf(c) } : null;
}

export function eventStatement(c, itemId, actorEmail, kind, detail, internal = false) {
  return c.env.DB.prepare(`${EVENT_INSERT} VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`).bind(
    itemId,
    actorEmail,
    kind,
    JSON.stringify(detail),
    internal ? 1 : 0,
    c.now,
    ...actorBinds(c),
  );
}

export function searchText(title, body) {
  return fold(`${title} ${body ?? ""}`);
}

export function hubOf(env) {
  return env.HUB.get(env.HUB.idFromName(HUB_NAME));
}

export function ipOf(request) {
  return ipKey(request.headers.get("cf-connecting-ip") || "?");
}

function tried(DB, table, key, slot) {
  return DB.prepare(
    `INSERT INTO ${table} (key, slot, n) VALUES (?1, ?2, 1)
     ON CONFLICT (key) DO UPDATE SET n = CASE WHEN slot = excluded.slot THEN n + 1 ELSE 1 END, slot = excluded.slot
     RETURNING n`,
  ).bind(key, slot);
}

export async function overLimit(DB, table, tries, extra = []) {
  const results = await DB.batch([...tries.map((t) => tried(DB, table, t.key, t.slot)), ...extra]);
  return tries.some((t, i) => results[i].results[0].n > t.limit);
}

export const codeCache = new Map();

export function forgetCodes() {
  codeCache.clear();
}

export const K = {
  Failure,
  KIND_PREFIXES,
  KIND_RULE,
  currentKey,
  detailToday,
  kindOfPrefix,
  MAX_BODY_CHARS,
  MAX_JSON_BYTES,
  MAX_TITLE_CHARS,
  PAGE_RULE,
  clean,
  decodeURIComponentSafe,
  encoder,
  errorResponse,
  EVENT_INSERT,
  actorBinds,
  eventStatement,
  cardLinks,
  fail,
  firstRows,
  forgetCodes,
  hex,
  hexBytes,
  hubOf,
  isChars,
  isEmail,
  isHostName,
  isLocal,
  isObject,
  isText,
  isUid,
  isUniqueViolation,
  json,
  keyOf,
  managersOf,
  parseJson,
  parseKey,
  query,
  readBody,
  readJson,
  readStatement,
  remember,
  requireEditor,
  requireEmptyBody,
  requireManager,
  requireUid,
  searchText,
  sha256Hex,
};

export function useKit(parts) {
  Object.assign(K, parts);
}

export const DESKTOP_FIRST = "Set up P99 on your computer first, then sign in here.";
export const DESKTOP_FIRST_CODE = "desktop_first";
export const DESKTOP_DOWNLOADS = Object.freeze([
  Object.freeze({ system: "macOS", url: "https://releases.pitomd.com/dl/p99-app/mac" }),
  Object.freeze({ system: "Linux", url: "https://releases.pitomd.com/p99/install.sh" }),
]);
const COMPANIONS = new Set(["android", "ios", "web"]);

export function companionOf(request) {
  if (request.headers.has("sec-fetch-mode") || request.headers.has("origin")) return "web";
  const said = (request.headers.get("x-p99-client") || "").trim().toLowerCase();
  if (said === "" || said === "desktop") return null;
  return COMPANIONS.has(said) ? said : "companion";
}

export function desktopFirst() {
  fail(403, DESKTOP_FIRST, DESKTOP_FIRST_CODE);
}

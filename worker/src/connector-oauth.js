import { K, readBody } from "./kit.js";
import { base64Url, derived, fromBase64Url, hex, randomToken, same } from "./bytes.js";

export const SCOPE = "cards";
const FORM_BYTES = 8 * 1024;
const SECOND = 1000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;
export const LIFE = Object.freeze({ request: 10 * MINUTE, code: MINUTE, access: 30 * MINUTE, refresh: 30 * DAY, connection: 90 * DAY, repeat: MINUTE });
const MAX_STATE_CHARS = 2000;
const MAX_CLIENT_ID_CHARS = 512;
const MAX_REDIRECTS = 5;
const RENEW_ROUNDS = 5;
export const OLD_TOKEN = "old_token";
const CODE_CLIENT = "https://claude.ai/oauth/claude-code-client-metadata";
const LOOPBACK = /^(http:\/\/(?:localhost|127\.0\.0\.1|\[::1\])):([1-9]\d{0,4})(\/callback)$/;
const CODEX_HOME = "https://chatgpt.com/oauth/codex/";

export const CLIENTS = {
  claude: { name: "Claude", via: null, addresses: ["https://claude.ai/api/mcp/auth_callback"], home: "https://claude.ai" },
  "claude-code": { name: "Claude Code", via: null, addresses: ["http://localhost/callback", "http://127.0.0.1/callback", "http://[::1]/callback"], own: CODE_CLIENT, here: true },
  chatgpt: { name: "ChatGPT", via: "chatgpt", addresses: ["https://chatgpt.com/connector_platform_oauth_redirect"], home: "https://chatgpt.com" },
  codex: { name: "Codex", via: "codex", addresses: ["http://localhost/callback", "http://127.0.0.1/callback"], own: `${CODEX_HOME}client.json`, here: true },
};

export const iso = (ms) => new Date(ms).toISOString();

export async function hashed(env, text) {
  const key = await derived(env, "p99 connector", { name: "HMAC", hash: "SHA-256" }, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, K.encoder.encode(text)));
}

export async function rated(env, key) {
  return !env.RATE || (await env.RATE.limit({ key })).success;
}

function placeOf(address) {
  if (typeof address !== "string") return null;
  const loop = LOOPBACK.exec(address);
  if (loop && Number(loop[2]) > 65535) return null;
  const bare = loop ? loop[1] + loop[3] : address;
  const names = Object.keys(CLIENTS).filter((key) => CLIENTS[key].addresses.includes(bare) && Boolean(CLIENTS[key].here) === Boolean(loop));
  return names.length ? { names, bare } : null;
}

export function goesTo(name, address) {
  return CLIENTS[name].here ? `a program on this computer that says it is ${CLIENTS[name].name}` : new URL(address).host;
}

function clientMac(env, name, bare) {
  return hashed(env, `connector-client:${name}:${bare}`);
}

function ownAddress(name, id) {
  const client = CLIENTS[name];
  if (client.own) return id === client.own;
  return id !== CODE_CLIENT && !id.startsWith(CODEX_HOME) && id.startsWith(`${client.home}/`) && !id.includes("#") && URL.canParse(id) && new URL(id).href === id;
}

async function clientOf(env, id, bare = null) {
  if (typeof id !== "string" || id.length > MAX_CLIENT_ID_CHARS) return null;
  if (id.startsWith("https://")) return Object.keys(CLIENTS).find((name) => ownAddress(name, id)) ?? null;
  const parts = /^p99\.(claude|claude-code|chatgpt|codex)((?:\.[0-9a-f]{64}){1,5})$/.exec(id);
  if (!parts) return null;
  const macs = parts[2].slice(1).split(".");
  const known = await Promise.all(CLIENTS[parts[1]].addresses.map(async (address) => ({ address, mac: await clientMac(env, parts[1], address) })));
  if (!macs.every((mac) => known.some((k) => same(k.mac, mac)))) return null;
  if (bare !== null && !known.some((k) => k.address === bare && macs.some((mac) => same(k.mac, mac)))) return null;
  return parts[1];
}

export async function askedClient(env, id, address) {
  const place = placeOf(address);
  if (!place) return null;
  const name = await clientOf(env, id, place.bare);
  return place.names.includes(name) ? name : null;
}

export async function signedText(env, purpose, fields, bound = "") {
  const text = base64Url(K.encoder.encode(fields.join("\n")));
  return `${text}.${await hashed(env, `${purpose}${text}.${bound}`)}`;
}

export async function openedText(env, purpose, value, count, bound = "") {
  const parts = /^([A-Za-z0-9_-]{1,8000})\.([0-9a-f]{64})$/.exec(typeof value === "string" ? value : "");
  if (!parts || !same(await hashed(env, `${purpose}${parts[1]}.${bound}`), parts[2])) return null;
  const bytes = fromBase64Url(parts[1]);
  const fields = bytes ? new TextDecoder().decode(bytes).split("\n") : [];
  return fields.length === count ? fields : null;
}

function heldHash(env, token) {
  return hashed(env, `connector-token:${token}`);
}

export async function minted(env, kind, tag, turn = null) {
  const head = `${kind}_${tag}.${turn === null ? "" : `${turn}.`}${randomToken()}`;
  const token = `${head}.${await hashed(env, `connector-check:${head}`)}`;
  return { token, hash: await heldHash(env, token) };
}

export async function genuine(env, token, kinds) {
  const parts = /^(p99[oarg])_([A-Za-z0-9_-]{22})\.(?:(0|[1-9]\d{0,8})\.)?[A-Za-z0-9_-]{43}\.([0-9a-f]{64})$/.exec(typeof token === "string" && token.length < 200 ? token : "");
  if (!parts || !kinds.includes(parts[1]) || ["p99o", "p99g"].includes(parts[1]) !== (parts[3] === undefined)) return null;
  const head = token.slice(0, token.lastIndexOf("."));
  if (!same(await hashed(env, `connector-check:${head}`), parts[4])) return null;
  return { kind: parts[1], tag: parts[2], turn: parts[3] === undefined ? null : Number(parts[3]), hash: await heldHash(env, token) };
}

export function backTo(at, address, fields) {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries({ ...fields, iss: at.issuer })) if (value !== null && value !== undefined && value !== "") query.append(name, value);
  return `${address}?${query}`;
}

export function sentBack(location) {
  return new Response(null, { status: 302, headers: { location, "cache-control": "no-store", "referrer-policy": "no-referrer", "x-content-type-options": "nosniff", "x-frame-options": "DENY", "content-security-policy": "default-src 'none'; frame-ancestors 'none'" } });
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

export async function askedOf(env, at, params) {
  const id = only(params, "client_id");
  const address = only(params, "redirect_uri");
  const name = await askedClient(env, id, address);
  if (!name) return { unknown: true };
  const state = only(params, "state") ?? "";
  if (state.length > MAX_STATE_CHARS || !/^[\x20-\x7e]*$/.test(state)) {
    return { back: backTo(at, address, { error: "invalid_request", error_description: `state must be at most ${MAX_STATE_CHARS} plain characters` }) };
  }
  const problem = problemWith(params, at);
  if (problem) return { back: backTo(at, address, { error: problem[0], error_description: problem[1], state }) };
  return { name, id, address, challenge: params.get("code_challenge"), state };
}

export async function formOf(request) {
  if (!/^application\/x-www-form-urlencoded\s*(;|$)/i.test(request.headers.get("content-type") ?? "")) return null;
  const text = new TextDecoder().decode(await readBody(request, FORM_BYTES));
  const params = new URLSearchParams(text);
  return repeated(params) === null ? params : null;
}

export function fromPage(request, at) {
  return request.headers.get("origin") === at.origin;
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
  const names = places[0]?.names.filter((name) => places.every((place) => place?.names.includes(name))) ?? [];
  if (!names.length) return refused("invalid_redirect_uri", "only Claude, Claude Code, ChatGPT and Codex can connect, each at its own address");
  const name = names.find((one) => !CLIENTS[one].here || (typeof body.client_name === "string" && body.client_name.startsWith(CLIENTS[one].name)));
  if (!name) return refused("invalid_client_metadata", "an address on this computer is only for Claude Code and Codex");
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

async function challengeOf(verifier) {
  if (!/^[A-Za-z0-9._~-]{43,128}$/.test(verifier ?? "")) return null;
  return base64Url(await crypto.subtle.digest("SHA-256", K.encoder.encode(verifier)));
}

async function newPair(env, row, turn, nowMs) {
  const end = Date.parse(row.until);
  return {
    access: await minted(env, "p99a", row.tag, turn),
    refresh: await minted(env, "p99r", row.tag, turn),
    accessUntil: iso(Math.min(nowMs + LIFE.access, end)),
    refreshUntil: iso(Math.min(nowMs + LIFE.refresh, end)),
  };
}

function paired(pair, nowMs) {
  return K.json(
    200,
    { access_token: pair.access.token, token_type: "Bearer", expires_in: Math.floor((Date.parse(pair.accessUntil) - nowMs) / SECOND), refresh_token: pair.refresh.token, scope: SCOPE },
    PRIVATE,
  );
}

function endByTag(DB, tag, now, by) {
  return DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = ?3 WHERE tag = ?1 AND ended_at IS NULL").bind(tag, now, by).run();
}

export function tokenDesk(live, { started = null, ended = null } = {}) {
  const end = async (env, at, tag, now, by) => {
    const { meta } = await endByTag(env.DB, tag, now, by);
    if (ended && meta.changes > 0) await ended(env, at, tag, by);
  };
  const byTag = (DB, tag) => DB.prepare(`SELECT * FROM connections WHERE tag = ?1 AND ${live}`).bind(tag).first();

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
      await end(env, at, grant.tag, now, "used_code");
      return badGrant();
    }
    const wrongTarget = form.get("resource") !== row.resource || row.resource !== at.resource;
    const challenge = await challengeOf(form.get("code_verifier"));
    if (wrongTarget || row.client_id !== clientId || row.return_to !== form.get("redirect_uri") || challenge === null || !same(challenge, row.challenge)) {
      await end(env, at, grant.tag, now, "wrong_request");
      return wrongTarget ? refused("invalid_target", `resource must be ${at.resource}`) : badGrant();
    }
    const pair = await newPair(env, row, 0, nowMs);
    const claimed = await env.DB.prepare(
      `UPDATE connections SET started_at = ?2, turned_at = ?2, access_hash = ?3, access_until = ?4, refresh_hash = ?5, refresh_until = ?6
        WHERE tag = ?1 AND started_at IS NULL AND ended_at IS NULL AND grant_until > ?2 AND ${live}`,
    )
      .bind(grant.tag, now, pair.access.hash, pair.accessUntil, pair.refresh.hash, pair.refreshUntil)
      .run();
    if (claimed.meta.changes === 1) {
      if (started) await started(env, at, row, now);
      return paired(pair, nowMs);
    }
    const since = await byTag(env.DB, grant.tag);
    if (since && since.started_at !== null) await end(env, at, grant.tag, now, "used_code");
    return badGrant();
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
      const repeat = held.turn === row.before_turn && nowMs - Date.parse(row.turned_at) <= LIFE.repeat;
      if (!current && !repeat) {
        await end(env, at, held.tag, now, OLD_TOKEN);
        return badGrant();
      }
      if (current && (row.refresh_until <= now || !same(row.refresh_hash, held.hash))) return badGrant();
      const pair = await newPair(env, row, row.turn + 1, nowMs);
      const moved = await env.DB.prepare(
        `UPDATE connections SET turn = turn + 1, before_turn = ?3, turned_at = ?4, access_hash = ?5, access_until = ?6, refresh_hash = ?7, refresh_until = ?8
          WHERE tag = ?1 AND turn = ?2 AND ended_at IS NULL AND ${live}`,
      )
        .bind(held.tag, row.turn, held.turn, current ? now : row.turned_at, pair.access.hash, pair.accessUntil, pair.refresh.hash, pair.refreshUntil)
        .run();
      if (moved.meta.changes === 1) return paired(pair, nowMs);
    }
    return tooFast();
  }

  async function token(request, env, at) {
    const form = await formOf(request);
    if (!form) return refused("invalid_request", "send a form, each field once");
    const kind = form.get("grant_type");
    if (kind === "authorization_code") return exchange(env, at, form);
    if (kind === "refresh_token") return renew(env, at, form);
    return refused("unsupported_grant_type", "grant_type must be authorization_code or refresh_token");
  }

  async function revoke(request, env, at) {
    const form = await formOf(request);
    if (!form || !form.get("token")) return refused("invalid_request", "send a form with the token");
    const held = await genuine(env, form.get("token"), ["p99a", "p99r"]);
    if (held) {
      if (!(await rated(env, `connector-token:${held.tag}`))) return tooFast();
      await end(env, at, held.tag, iso(Date.now()), "client");
    }
    return new Response(null, { status: 200, headers: PRIVATE });
  }

  return { token, revoke };
}

import { restoreHolds, restoreRecord } from "./backup.js";
import { CAPS } from "./caps.js";
import { droppedRows, unlinkedRows } from "./connector-spaces.js";
import { doorPublic } from "./connector-wire.js";
import { same, sha256Hex } from "./bytes.js";
import { recorded } from "./door-guard.js";
import { counted, limitOf, mailsSpent, noted, seen, tooMany } from "./door-id.js";
import { Failure, HANDLE_RULE, emailOf, fail, ipOf, isHostName, json, storeBody } from "./kit.js";
import { RESERVED, skeleton } from "./usernames.js";

export const LINK_PATH = "/id/link";
export const LINK_VERSION = 1;
export const PROOF_PATH = "/_p99/link";
export const MAX_LINK_NAME_CHARS = 64;
export const LINK_NAME_RULE = `a space's name has 1 to ${MAX_LINK_NAME_CHARS} characters, with a letter or a digit among them`;
export const RESERVED_HANDLES = Object.freeze([...new Set([...RESERVED, "main", "id", "api", "app", "www", "door", "store", "profiles", "link", "links", "spaces", "space", "join", "mcp", "connect", "new", "none", "self", "pitomd"])]);
export const NOT_YET = "not_yet";
export const STILL_LINKED = "still_linked";
export const ALREADY_LINKED = "already_linked";
export const BEING_LINKED = "being_linked";
export const UNFINISHED = "unfinished";

export const MAX_SEATS_BYTES = 64 * 1024;
export const SEATS_RULE = `a space sends at most ${CAPS.seats} e-mails`;
export const RESTORING_RULE = "the shared sign-in is being restored from a backup; try again later";
export const SPACES_ONLY = "a space or the p99 command asks here, not a web page";
export const CALLS_RULE = "this space has called the shared sign-in too often today; it goes on tomorrow";

const MAX_BODY_BYTES = 4096;
const SWEEP_ROWS = 50;
const MAX_VERSION_CHARS = 32;
const VERSION_RULE = /^[0-9A-Za-z][0-9A-Za-z.+-]{0,31}$/;
const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const KEY_HASH = /^[0-9a-f]{64}$/;
const PRIVATE_TAILS = ["localhost", "local", "internal", "invalid", "test", "example", "lan", "home", "corp", "onion", "arpa"];
const ALIKE = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p", с: "c", т: "t", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", ԁ: "d", ӏ: "l",
  α: "a", β: "b", ε: "e", ι: "i", κ: "k", ν: "v", ο: "o", ρ: "p", τ: "t", υ: "u", χ: "x",
};
const RESERVED_FOLDS = new Set(RESERVED_HANDLES.map(skeleton));

export function fold(text) {
  const plain = String(text ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\u0000-\u007f]/g, (ch) => ALIKE[ch] ?? ch)
    .replace(/[^\p{L}\p{N}]/gu, "");
  return skeleton(plain);
}

function versionOf(given) {
  if (given.v !== undefined && given.v !== LINK_VERSION) fail(400, "this p99 is newer or older than the shared sign-in; update p99");
}

export function linkHost(raw, request, env) {
  let host = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (host.includes("://")) {
    if (!host.startsWith("https://")) fail(400, "a space links by its https address");
    host = host.slice("https://".length).replace(/\/$/, "");
  }
  if (!host) fail(400, "give the host of the space");
  if (/[:/?#@\[\]\s]/.test(host)) fail(400, "give the host of the space alone: no port, path or sign-in");
  const labels = host.split(".");
  const tail = labels.at(-1);
  if (!isHostName(host) || labels.length < 2 || !/^[a-z][a-z0-9-]*[a-z0-9]$/.test(tail) || PRIVATE_TAILS.includes(tail)) fail(400, "a space links by a public host name, not an IP address or a private name");
  const own = [new URL(request.url).hostname.toLowerCase(), typeof env.DOOR_HOST === "string" ? env.DOOR_HOST.trim().toLowerCase() : ""];
  if (own.includes(host)) fail(400, "the shared sign-in doesn't link to itself");
  return host;
}

function nameOf(raw) {
  const name = typeof raw === "string" ? raw.replace(/\p{C}/gu, "").replace(/\s+/gu, " ").trim() : "";
  const length = [...name].length;
  if (length < 1 || length > MAX_LINK_NAME_CHARS || !/[\p{L}\p{N}]/u.test(name)) fail(400, LINK_NAME_RULE);
  return name;
}

function wantOf(raw) {
  const want = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!HANDLE_RULE.test(want)) fail(400, "a handle is 1 to 63 lowercase letters, digits or dashes, starting with a letter or digit");
  return want;
}

async function own(env) {
  const [spaces, doors] = await env.DB.batch([env.DB.prepare("SELECT slug FROM spaces"), env.DB.prepare("SELECT handle, slug, name, url FROM door_spaces")]);
  const words = new Set();
  const folds = new Set();
  const hosts = new Set();
  const add = (word) => {
    if (typeof word !== "string" || !word) return;
    words.add(word.toLowerCase());
    folds.add(fold(word));
  };
  for (const row of spaces.results) add(row.slug);
  for (const row of doors.results) {
    add(row.handle);
    add(row.slug);
    folds.add(fold(row.name));
    try {
      hosts.add(new URL(row.url).hostname.toLowerCase());
    } catch {}
  }
  folds.delete("");
  return { words, folds, hosts };
}

function refusedHandle(handle, mine) {
  if (RESERVED_HANDLES.includes(handle) || RESERVED_FOLDS.has(fold(handle))) return `${handle} is reserved`;
  if (mine.words.has(handle) || mine.folds.has(fold(handle))) return `${handle} is taken, or too close to another space's name`;
  return null;
}

function numbered(want, n) {
  if (n === 1) return want;
  const tail = `-${n}`;
  return `${want.slice(0, 63 - tail.length).replace(/-+$/, "")}${tail}`;
}

async function granted(env, want, host, mine) {
  const refused = refusedHandle(want, mine);
  if (refused) fail(409, refused);
  const { results: retired } = await env.DB.prepare("SELECT handle FROM link_gone WHERE host = ?1 ORDER BY at DESC, handle").bind(host).all();
  const back = retired.find((r) => r.handle === want) ?? retired[0];
  if (back && !(await env.DB.prepare("SELECT 1 AS held FROM links WHERE handle = ?1").bind(back.handle).first()) && !refusedHandle(back.handle, mine)) return back.handle;
  if (await env.DB.prepare("SELECT 1 AS held FROM link_gone WHERE handle = ?1 AND host <> ?2").bind(want, host).first()) fail(409, `${want} was another space's handle; choose another`);
  for (let n = 1; n <= CAPS.handleTries; n++) {
    const handle = numbered(want, n);
    if (refusedHandle(handle, mine)) continue;
    const used = await env.DB.prepare("SELECT 1 AS held FROM links WHERE handle = ?1 UNION ALL SELECT 1 FROM link_gone WHERE handle = ?1 AND host <> ?2").bind(handle, host).first();
    if (!used) return handle;
  }
  fail(409, `${want} is taken; choose another handle`);
}

async function proof(env, host) {
  const request = new Request(`https://${host}${PROOF_PATH}`, { method: "GET", redirect: "manual", headers: { accept: "application/json" }, signal: AbortSignal.timeout(CAPS.proofMs) });
  try {
    const response = await (env.PROOF ? env.PROOF.fetch(request) : fetch(request));
    if (response.status === 404) return { gone: true };
    if (response.status !== 200) return {};
    if (Number(response.headers.get("content-length") || 0) > CAPS.proofBytes) return {};
    const text = await capped(response, CAPS.proofBytes);
    const said = text === null ? null : JSON.parse(text);
    if (!said || typeof said !== "object" || typeof said.handle !== "string" || typeof said.key_hash !== "string" || !KEY_HASH.test(said.key_hash)) return {};
    return { handle: said.handle, key_hash: said.key_hash };
  } catch {
    return {};
  }
}

async function capped(response, max) {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > max) {
      await reader.cancel().catch(() => {});
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  return new TextDecoder().decode(bytes);
}

function proves(said, row) {
  return typeof said.key_hash === "string" && said.handle === row.handle && same(said.key_hash, row.key_hash);
}

function disproves(said, row) {
  return said.gone === true || (typeof said.key_hash === "string" && !proves(said, row));
}

const SILENT = 1;
const PROVES = 2;
const DISPROVES = 3;
export const CALLER_RULE = "too many tries from this address; try again in an hour";

async function reading(request, env, row, nowMs) {
  const hour = Math.floor(nowMs / HOUR_MS);
  const who = `link-miss:${ipOf(request)}`;
  const where = `link-reads:${row.host}`;
  if ((await seen(env, who, hour)) >= CAPS.proofFailsPerIpHour) fail(429, CALLER_RULE);
  const memo = `link-said:${row.host}:${row.handle}:${row.key_hash}`;
  const slot = Math.floor(nowMs / CAPS.proofPaceMs);
  const kept = (await seen(env, where, hour)) >= CAPS.proofReadsPerHostHour ? await seen(env, memo, slot) : 0;
  if ([SILENT, PROVES, DISPROVES].includes(kept)) {
    const wait = Math.max(1, Math.ceil(((slot + 1) * CAPS.proofPaceMs - nowMs) / 1000));
    return { verdict: kept, wait, missed: async () => {} };
  }
  const said = await proof(env, row.host);
  const verdict = proves(said, row) ? PROVES : disproves(said, row) ? DISPROVES : SILENT;
  if ((await counted(env, where, hour, 1, nowMs)) >= CAPS.proofReadsPerHostHour) await noted(env, memo, slot, verdict, nowMs);
  return { verdict, wait: 0, missed: () => counted(env, who, hour, 1, nowMs) };
}

function refuse(status, message, code, wait) {
  const failure = new Failure(status, message, code);
  if (wait > 0) failure.wait = wait;
  throw failure;
}

function retire(env, row, now, kind = "space_unlinked") {
  return [
    env.DB.prepare("DELETE FROM link_seats WHERE handle = ?1").bind(row.handle),
    unlinkedRows(env.DB, row.handle, now),
    env.DB.prepare("DELETE FROM links WHERE handle = ?1").bind(row.handle),
    ...(row.linked_at
      ? [env.DB.prepare("INSERT INTO link_gone (handle, host, at) VALUES (?1, ?2, ?3) ON CONFLICT (handle) DO UPDATE SET host = excluded.host, at = excluded.at").bind(row.handle, row.host, now), recorded(env.DB, now, kind, null, row.handle)]
      : []),
  ];
}

export async function dropLink(env, row, now) {
  const done = await env.DB.batch(retire(env, row, now));
  return Number(done[0].meta?.changes ?? 0);
}

function minutes(ms) {
  const n = Math.max(1, Math.ceil(ms / MINUTE_MS));
  if (n < 120) return n === 1 ? "a minute" : `${n} minutes`;
  const hours = Math.ceil(n / 60);
  return hours < 48 ? `${hours} hours` : `${Math.ceil(hours / 24)} days`;
}

function coolOf(n) {
  return n < 2 ? 0 : CAPS.holdMs * 2 ** Math.min(n - 2, CAPS.coolDoublings);
}

async function unfinished(env, request, nowMs) {
  const key = `link-cool:${ipOf(request)}`;
  const kept = (await limitOf(env, key)) ?? { slot: 0, n: 0 };
  return { key, n: kept.n, until: kept.slot * 1000 };
}

async function finished(env, request, nowMs) {
  const cool = await unfinished(env, request, nowMs);
  if (cool.n < 1) return;
  const n = cool.n - 1;
  const until = n < 2 ? 0 : cool.until;
  await noted(env, cool.key, Math.ceil(until / 1000), n, Math.max(nowMs, until));
}

async function reserve(request, env, now, ctx, tidy) {
  const given = await storeBody(request, MAX_BODY_BYTES);
  versionOf(given);
  const host = linkHost(given.host, request, env);
  const want = wantOf(given.want);
  const name = nameOf(given.name);
  const keyHash = typeof given.key_hash === "string" && KEY_HASH.test(given.key_hash) ? given.key_hash : fail(400, "key_hash is the SHA-256 of the link key, 64 lowercase hex digits");
  const nowMs = Date.parse(now);
  if (await tooMany(env, `link-reserve:${ipOf(request)}`, Math.floor(nowMs / DAY_MS), CAPS.reservesPerIpDay, nowMs, false)) fail(429, "too many spaces linked from this address today; try again tomorrow");
  const mine = await own(env);
  if (mine.hosts.has(host)) fail(409, "this address already holds a space of the shared sign-in");
  const named = fold(name);
  if (named === "p99" || mine.folds.has(named)) fail(409, "that name is too close to another space's name; choose another");
  await env.DB.prepare("DELETE FROM links WHERE state = 'held' AND held_until <= ?1").bind(now).run();
  const was = await env.DB.prepare("SELECT handle, host, key_hash, state, held_until, linked_at FROM links WHERE host = ?1").bind(host).first();
  const again = Boolean(was) && was.state === "held" && same(was.key_hash, keyHash);
  if (was && was.state === "held" && !again) {
    const left = Date.parse(was.held_until) - nowMs;
    refuse(409, `this address is being linked right now; try again in ${minutes(left)}`, BEING_LINKED, Math.max(1, Math.ceil(left / 1000)));
  }
  const cool = await unfinished(env, request, nowMs);
  if (!again && nowMs < cool.until) {
    refuse(429, `links started from this address were never finished; try again in ${minutes(cool.until - nowMs)}`, UNFINISHED, Math.max(1, Math.ceil((cool.until - nowMs) / 1000)));
  }
  const { n } = await env.DB.prepare("SELECT count(*) AS n FROM links WHERE host <> ?1").bind(host).first();
  if (n >= CAPS.links) fail(429, "the shared sign-in holds as many spaces as it takes for now");
  if (was && was.state === "live") {
    const said = await proof(env, host);
    if (!disproves(said, was)) fail(409, proves(said, was) ? `this address is already linked as ${was.handle}` : "this address is already linked, and it doesn't answer right now; try again later", ALREADY_LINKED);
    if ((await dropLink(env, was, now)) > 0) await tidy();
  } else if (was) {
    await dropLink(env, was, now);
  }
  const handle = await granted(env, want, host, mine);
  const until = new Date(nowMs + CAPS.holdMs).toISOString();
  await env.DB.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, held_until) VALUES (?1, ?2, ?3, ?4, ?5, 'held', ?6)")
    .bind(handle, host, name, `https://${host}/_p99/`, keyHash, until)
    .run();
  if (!again) {
    const n = cool.n + 1;
    const coolUntil = nowMs + coolOf(n);
    await noted(env, cool.key, coolOf(n) > 0 ? Math.ceil(coolUntil / 1000) : 0, n, coolUntil);
  }
  return json(201, { handle, held_until: until, v: LINK_VERSION });
}

async function confirm(request, env, now) {
  const given = await storeBody(request, MAX_BODY_BYTES);
  versionOf(given);
  const host = linkHost(given.host, request, env);
  const handle = wantOf(given.handle);
  const nowMs = Date.parse(now);
  const row = await env.DB.prepare("SELECT handle, host, url, key_hash, state, held_until FROM links WHERE handle = ?1 AND host = ?2").bind(handle, host).first();
  if (!row || (row.state === "held" && row.held_until <= now)) fail(404, "no such reservation; link the space again");
  const read = await reading(request, env, row, nowMs);
  if (read.verdict !== PROVES) {
    await read.missed();
    refuse(409, "the space doesn't prove its link yet; try again in a moment", NOT_YET, read.wait);
  }
  const url = `https://${host}/_p99/`;
  if (row.state === "live") return json(200, { handle, url, state: "live", v: LINK_VERSION });
  const done = await env.DB.batch([
    env.DB.prepare("DELETE FROM link_seats WHERE handle = ?1 AND EXISTS (SELECT 1 FROM links WHERE handle = ?1 AND state = 'held' AND key_hash = ?2)").bind(handle, row.key_hash),
    env.DB.prepare("DELETE FROM link_gone WHERE handle = ?1 AND EXISTS (SELECT 1 FROM links WHERE handle = ?1 AND state = 'held' AND key_hash = ?2)").bind(handle, row.key_hash),
    env.DB.prepare("UPDATE links SET state = 'live', url = ?2, held_until = NULL, linked_at = ?3, seen_at = ?3 WHERE handle = ?1 AND state = 'held' AND key_hash = ?4").bind(handle, url, now, row.key_hash),
  ]);
  if (Number(done.at(-1).meta?.changes ?? 0) === 0) fail(404, "no such reservation; link the space again");
  await recorded(env.DB, now, "space_linked", null, handle).run();
  await finished(env, request, nowMs);
  return json(200, { handle, url, state: "live", v: LINK_VERSION });
}

async function holderOf(request, env) {
  const slug = request.headers.get("x-p99-space") || "";
  const key = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!slug && !key) return false;
  const row = slug && key ? await env.DB.prepare("SELECT slug, key_hash FROM spaces WHERE slug = ?1").bind(slug).first() : null;
  if (!row || !same(row.key_hash, await sha256Hex(key))) fail(401, "unknown space or key");
  if (!env.HOLDER || row.slug !== env.HOLDER) fail(403, "only the space that holds the profile store unlinks another space");
  return true;
}

async function unlink(request, env, now, ctx, tidy) {
  const given = await storeBody(request, MAX_BODY_BYTES);
  versionOf(given);
  const handle = wantOf(given.handle);
  const holder = await holderOf(request, env);
  const row = await env.DB.prepare("SELECT handle, host, key_hash, state, linked_at FROM links WHERE handle = ?1").bind(handle).first();
  if (!row || (row.state !== "live" && !holder)) fail(404, "no such link");
  if (!holder) {
    const read = await reading(request, env, row, Date.parse(now));
    if (read.verdict !== DISPROVES) await read.missed();
    if (read.verdict === PROVES) refuse(409, "the space still proves its link; remove its link key first", STILL_LINKED, read.wait);
    if (read.verdict !== DISPROVES) refuse(503, "the space doesn't answer; its listing lapses by itself", NOT_YET, read.wait);
  }
  if ((await dropLink(env, row, now)) > 0) await tidy();
  return json(200, { unlinked: true, handle, v: LINK_VERSION });
}

export async function linkOf(request, env) {
  const handle = request.headers.get("x-p99-link") || "";
  const key = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  const row = handle && key ? await env.DB.prepare("SELECT handle, host, name, url, key_hash, version, linked_at, seen_at FROM links WHERE handle = ?1 AND state = 'live'").bind(handle).first() : null;
  if (!row || !same(row.key_hash, await sha256Hex(key))) fail(401, "unknown space or key");
  return row;
}

export async function linked(request, env, now) {
  const row = await linkOf(request, env);
  const nowMs = Date.parse(now);
  if (await tooMany(env, `link-calls:${row.handle}`, Math.floor(nowMs / DAY_MS), CAPS.callsPerSpaceDay, nowMs, false)) fail(429, CALLS_RULE);
  return row;
}

function emailsOf(raw) {
  if (!Array.isArray(raw)) fail(400, "emails is the list of the space's members");
  if (raw.length > CAPS.seats) fail(413, SEATS_RULE);
  const emails = new Set();
  for (const one of raw) emails.add(emailOf(one) ?? fail(400, "every entry of emails is an e-mail address"));
  return [...emails];
}

async function seats(request, env, now, ctx, tidy) {
  const link = await linked(request, env, now);
  const given = await storeBody(request, MAX_SEATS_BYTES);
  versionOf(given);
  const emails = emailsOf(given.emails);
  let name = given.name === undefined ? link.name : nameOf(typeof given.name === "string" ? Array.from(given.name.replace(/\p{C}/gu, "").replace(/\s+/gu, " ").trim()).slice(0, MAX_LINK_NAME_CHARS).join("") : given.name);
  if (name !== link.name) {
    const named = fold(name);
    if (named === "p99" || (await own(env)).folds.has(named)) name = link.name;
  }
  const version = given.version === undefined ? link.version : typeof given.version === "string" && VERSION_RULE.test(given.version.slice(0, MAX_VERSION_CHARS)) ? given.version.slice(0, MAX_VERSION_CHARS) : fail(400, "version is the space's P99 version");
  const list = JSON.stringify(emails);
  const live = "EXISTS (SELECT 1 FROM links WHERE handle = ?1 AND state = 'live' AND key_hash = ?2)";
  const done = await env.DB.batch([
    env.DB.prepare(`DELETE FROM link_seats WHERE handle = ?1 AND state <> 'declined' AND ${live} AND email NOT IN (SELECT value FROM json_each(?3)) RETURNING email`).bind(link.handle, link.key_hash, list),
    env.DB.prepare(`INSERT INTO link_seats (handle, email, state, at) SELECT ?1, value, 'pending', ?4 FROM json_each(?3) WHERE ${live} ON CONFLICT (handle, email) DO NOTHING`).bind(link.handle, link.key_hash, list, now),
    env.DB.prepare("UPDATE links SET name = ?3, version = ?4, seen_at = ?5 WHERE handle = ?1 AND state = 'live' AND key_hash = ?2").bind(link.handle, link.key_hash, name, version, now),
  ]);
  if (Number(done.at(-1).meta?.changes ?? 0) === 0) fail(401, "unknown space or key");
  const left = (done[0].results ?? []).map((r) => r.email);
  if (left.length > 0) {
    await droppedRows(env.DB, link.handle, left, now).run();
    await tidy(left);
  }
  const sign = doorPublic(env);
  const spent = await mailsSpent(env, link.handle, Date.parse(now));
  const { results: took } = await env.DB.prepare("SELECT email FROM link_seats WHERE handle = ?1 AND state = 'accepted' AND email IN (SELECT value FROM json_each(?2)) ORDER BY email").bind(link.handle, list).all();
  return json(200, { seats: emails.length, name, accepted: took.map((r) => r.email), v: LINK_VERSION, ...(sign ? { sign } : {}), ...(spent ? { sign_in_mails: "spent" } : {}) });
}

export async function sweepLinks(env, now) {
  const nowMs = Date.parse(now);
  const [, lapsed] = await env.DB.batch([
    env.DB.prepare("DELETE FROM links WHERE state = 'held' AND held_until <= ?1").bind(now),
    env.DB.prepare("SELECT handle, host, linked_at FROM links WHERE state = 'live' AND coalesce(seen_at, linked_at) <= ?1 ORDER BY coalesce(seen_at, linked_at) LIMIT ?2").bind(new Date(nowMs - CAPS.lapseMs).toISOString(), SWEEP_ROWS),
  ]);
  if (lapsed.results.length > 0) await env.DB.batch(lapsed.results.flatMap((row) => retire(env, row, now, "space_lapsed")));
  return lapsed.results.length;
}

export function mendLinks(DB, now, declined = []) {
  return [
    DB.prepare("DELETE FROM links WHERE state = 'live' AND handle IN (SELECT handle FROM link_gone)"),
    DB.prepare("DELETE FROM link_seats WHERE handle NOT IN (SELECT handle FROM links)"),
    DB.prepare("UPDATE link_seats SET state = 'declined' WHERE EXISTS (SELECT 1 FROM json_each(?1) d WHERE json_extract(d.value, '$.handle') = link_seats.handle AND json_extract(d.value, '$.email') = link_seats.email)").bind(JSON.stringify(declined)),
    DB.prepare("UPDATE links SET seen_at = ?1 WHERE state = 'live' AND coalesce(seen_at, linked_at) < ?1").bind(new Date(Date.parse(now) - CAPS.lapseMs + DAY_MS).toISOString()),
  ];
}

const ROUTES = {
  "POST /reserve": reserve,
  "POST /confirm": confirm,
  "POST /unlink": unlink,
  "POST /seats": seats,
};

export async function linkStore(request, env, now = new Date().toISOString(), ctx = null, tidy = async () => {}) {
  const url = new URL(request.url);
  try {
    const route = ROUTES[`${request.method} ${url.pathname.slice(LINK_PATH.length)}`];
    if (!route) fail(404, "no such route");
    if (request.headers.has("origin")) fail(403, SPACES_ONLY);
    if (restoreHolds(await restoreRecord(env.DB), new Date(now))) fail(503, RESTORING_RULE);
    return await route(request, env, now, ctx, tidy);
  } catch (error) {
    if (error instanceof Failure || (error && Number.isInteger(error.status) && error.status < 500)) return json(error.status, { error: error.message, ...(error.code ? { code: error.code } : {}), ...(error.wait ? { wait: error.wait } : {}) });
    console.error(error && error.stack ? error.stack : String(error));
    return json(500, { error: "internal error" });
  }
}

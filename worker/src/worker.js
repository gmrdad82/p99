import { DurableObject } from "cloudflare:workers";
import { encoder, fromBase64Url, hex, hexBytes, joinChunks, open, same, seal, sha256Hex } from "./bytes.js";
import { EVENT_INSERT, Failure, KIND_PREFIXES, TOO_OLD, clientTooOld, KIND_RULE, MAX_BODY_CHARS, MAX_JSON_BYTES, MAX_TITLE_CHARS, PRIVATE_NOTES_GONE, READ_BY_OLDER_P99, actorBinds, byOf, cardLinks, clean, codeCache, decodeURIComponentSafe, detailToday, doorUrl, errorResponse, eventStatement, fail, firstRows, forgetCodes, hubOf, isEmail, isHostName, isLocal, isObject, isText, isUniqueViolation, json, keyOf, managersOf, parseJson, kindOfPrefix, parseKey, query, readJson, readJsonValue, readStatement, requireEditor, requireEmptyBody, requireManager, requireUid, searchText, useKit, viaOf } from "./kit.js";
import { deliverDigests, nextDue, queueDigest } from "./digest.js";
import { imageToken, mailPage, mailSettings, offToken, openCode, sealCode } from "./mailer.js";
import {
  BOARD_ROUTES,
  RESOLUTIONS,
  LABEL_COLUMNS,
  LABEL_JOIN,
  closeItem,
  closeRescoped,
  publisher,
  redeemTicket,
  liveSockets,
  reopenItem,
  stageOf,
  statusOf,
  storeTicket,
  ticketStream,
  postStreamTicket,
  leaveNew,
} from "./boards.js";
import { flushHooks, hookRoutes, noteHook, noteLanded } from "./hooks.js";
import { DEVICE_ROUTES } from "./devices.js";
import { deliver, planDue, planPushes } from "./notify.js";
import { ownSaidStatement, watch, watchByHand } from "./waiters.js";
import { pushLinkRoute, pushReady } from "./push-links.js";
import { EVERYWHERE, edits, manages, ownReach, owns, requireEditorOf, within, projectFilterSql, grantFromBody, grantJson, grantOf, parked, projectNamed, projectNames, projectsAsked, reachOf, reachesItem, reachesProject, rolesIn, rolesTold, storedGrant, unionReach, viewSql } from "./grants.js";
import { CODE_GONE, LAST_OWNER, NOT_YOURS, PEOPLE_ROUTES, PROJECT_ROUTES, SIGNED_SPACE_ROUTES, SPACE_ROUTES, spaceOf } from "./spaces.js";
import { AVATAR_READS, AVATAR_ROUTES, withAvatars } from "./avatars.js";
import { ICON_ROUTES, SPACE_ICON, iconsNow } from "./icons.js";
import { askedShift, realNow, shiftClock } from "./clock.js";
import { deleteGithub, githubDelivery, githubLinks, githubLinksStatement, listGithub, openGithubIssue, putGithub } from "./github.js";
import { PURGE_ROUTES } from "./purge.js";
import { labelFilters, refuseGone } from "./labels.js";
import { deleteIssue, sweepDeletions } from "./deletes.js";
import { BACKUP_TABLES, backupStep } from "./backup.js";
import { SIGNED_BACKUP_ROUTES } from "./restore.js";
import { inviteLink, mailLink, mailTotp, relinkCode } from "./links.js";
import { assigneeColumn, assigneeEmail, assigneeOf, avatarsFrom, meOf, nameOf, peopleFor, peopleOf, peopleRoutes, personRow, personStatement, shownNameSql, signedPeopleRoutes } from "./people.js";
import { freshen, leave as leaveProfiles, memberCheck } from "./profiles.js";
import { LINK_ROUTES, linkDaily, linkFreshen, linkOn, linkProof, withMails } from "./link.js";
import { rootHop, toHttps } from "./mount.js";
import { appRequest, isApp } from "./standalone.js";
import { chars, isChars, searchMatch, spaceNamed } from "./text.js";
import { CROSS_HOLDS, DONE_AT, LANES, MARKS, MARKS_WHERE, actorVia, crossHolds, doneMark, marksAt, personOf, projectName } from "./cards.js";
import { CARD_READS, cardFilters, getCard, listCards, reachedDetails, waitingCountStatement } from "./cards-read.js";
import { CARD_WRITES, markAsked, noteText, patchProject, writeNote } from "./cards-write.js";
import { ONE_BOARD_ROUTES, getOneBoard } from "./one-board.js";
import { answerTag, notModified, unchanged, withTag } from "./etag.js";
import { limitMessage, limitOf } from "./limits.js";
import { RECOUNT_BATCH, commentTallyStatements, fileTallyStatement, mentionPeople, mentionsIn, noteHeldBack, noteStatements, recountStatements } from "./tallies.js";
import { NEEDS_ROUTES, getWaiting } from "./needs-you.js";
import { TURN_ROUTES, answerOut, answerTo, askedOut, askedStatement, mayComment, mayHold, talkAskOut, talkAskStatement, turnOut, turnsStatement } from "./turns.js";
import { VOICE_GONE, voiceAsked, voiceFile, voiceGuard, voiceLabel, voiceReady, voiceShown, voiceStatements } from "./voice.js";
import { dueAsked, dueFields, dueTurn, spaceDay } from "./due.js";
import { REACTION_ROUTES, reactionsByComment, reactionsStatement } from "./reactions.js";
import { deleteCode } from "./codes-delete.js";
import { connectorFont, connectorRequest, isConnector } from "./connector.js";
import { CONNECTION_ROUTES, endOfCode } from "./connector-auth.js";
import { GRANT_ROUTES, connectorCall } from "./connector-link.js";
import { WIRE_ROUTE } from "./connector-wire.js";
import { authorRole, rights, roleFromBody, roleOf } from "./roles.js";
import { writePatch } from "./patch.js";
import { RENAME_PEOPLE_SQL } from "./took-part.js";
import { FRAME_PATH, MAX_FRAME_BYTES, MEDIA_PATH, VIEW_PATH, contentDisposition, downloadHeaders, expiry, fileKind, frameOf, isFrame, isVideo, pageCounter, playable, previews, sealFor, served, viewable } from "./media.js";
import { UNKNOWN, UNKNOWN_REFUSED, knownOrUnknown, placeholder, usernameSql } from "./usernames.js";

const KEY_IDS = { p99: ["KEY_P99", "KEY_P99_NEXT"], test: ["KEY_TEST"] };

const MAX_SKEW_SECONDS = 60;
const MAX_BUILD_BYTES = 1024 * 1024;
const MAX_QUERY_CHARS = 200;
const MAX_CONTEXT_BYTES = 64 * 1024;
const MAX_MARKS = 10;
const MAX_MARK_ELEMENTS = 20;
const MAX_FILE_BYTES = 20 * 1024 * 1024;
const MAX_FILES_PER_ITEM = 30;
const MAX_BUILD_ITEMS = 5000;
const MAX_IMPORT_BYTES = 4 * 1024 * 1024;
const MAX_IMPORT_RECORDS = 500;
const MAX_FINISH_ITEMS = 5000;
const MAX_LIST_LIMIT = 100;
const DEFAULT_LIST_LIMIT = 50;
const SNIFF_BYTES = 1024;
const DAILY_LIMITS = { issues: 30, comments: 200, bytes: 100 * 1024 * 1024 };
const DAILY_PHRASES = { issues: "30 cards", comments: "200 comments", bytes: "100 MB of files" };
const CODE_ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
const CODE_LENGTH = 12;
const TOTP_STEP_SECONDS = 30;
const TOTP_MAX_FAILS = 10;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const DIRECTORY_TTL_MS = 30 * 1000;
const MAX_MERGE_ITEMS = 50;

const ATTACHMENT_ROLES = ["screenshot", "page", "region", "file"];
const IMAGE_TYPES = new Set(["image/webp", "image/png", "image/jpeg"]);
const FILE_SIGNATURES = {
  "image/png": (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  "image/jpeg": (h) => startsWith(h, [0xff, 0xd8, 0xff]),
  "image/webp": (h) => asciiAt(h, 0, "RIFF") && asciiAt(h, 8, "WEBP"),
  "image/gif": (h) => asciiAt(h, 0, "GIF87a") || asciiAt(h, 0, "GIF89a"),
  "image/avif": (h) => asciiAt(h, 4, "ftyp") && (asciiAt(h, 8, "avif") || asciiAt(h, 8, "avis")),
  "video/mp4": isBoxed,
  "video/quicktime": isBoxed,
  "video/webm": (h) => startsWith(h, [0x1a, 0x45, 0xdf, 0xa3]),
  "audio/mp4": isBoxed,
  "audio/mpeg": (h) => asciiAt(h, 0, "ID3") || (h.length > 1 && h[0] === 0xff && (h[1] & 0xe0) === 0xe0),
  "audio/wav": (h) => asciiAt(h, 0, "RIFF") && asciiAt(h, 8, "WAVE"),
  "audio/ogg": (h) => asciiAt(h, 0, "OggS"),
  "audio/opus": (h) => asciiAt(h, 0, "OggS"),
  "audio/flac": (h) => asciiAt(h, 0, "fLaC"),
  "application/pdf": (h) => asciiAt(h, 0, "%PDF-"),
  "text/html": (h) => !h.includes(0),
};

const MEDIA_COOKIE_EXTRA = 3600;
const MEDIA_REFUSED = "this file plays only for someone who can open its card; open the card again";

function startsWith(bytes, prefix) {
  if (bytes.length < prefix.length) return false;
  for (let i = 0; i < prefix.length; i++) if (bytes[i] !== prefix[i]) return false;
  return true;
}

function isBoxed(bytes) {
  return ["ftyp", "moov", "mdat", "wide", "free"].some((box) => asciiAt(bytes, 4, box));
}

function asciiAt(bytes, offset, text) {
  if (bytes.length < offset + text.length) return false;
  for (let i = 0; i < text.length; i++) if (bytes[offset + i] !== text.charCodeAt(i)) return false;
  return true;
}

let pepperKey = null;

async function codeHash(env, secret) {
  const pepper = env.CODE_PEPPER;
  if (typeof pepper !== "string" || pepper.length === 0) fail(500, "the Worker has no CODE_PEPPER secret; run p99 deploy");
  if (!pepperKey || pepperKey.pepper !== pepper) {
    const key = await crypto.subtle.importKey("raw", encoder.encode(pepper), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    pepperKey = { pepper, key };
  }
  return hex(await crypto.subtle.sign("HMAC", pepperKey.key, encoder.encode(secret)));
}

async function sealTotp(env, bytes) {
  await codeHash(env, "");
  return seal(env, "p99 totp", bytes);
}

async function openTotp(env, text) {
  await codeHash(env, "");
  return open(env, "p99 totp", text);
}

function base32(bytes) {
  let out = "";
  let bits = 0;
  let value = 0;
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

async function totpMatch(env, row, typed, nowMs) {
  const key = await crypto.subtle.importKey("raw", await openTotp(env, row.totp_secret), { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const now = Math.floor(nowMs / 1000 / TOTP_STEP_SECONDS);
  let matched = null;
  for (const step of [now - 1, now, now + 1]) {
    if (same(await totpAt(key, step), typed) && matched === null && step > row.totp_step) matched = step;
  }
  return matched;
}

async function totpAt(key, step) {
  const counter = new Uint8Array(8);
  let n = step;
  for (let i = 7; i >= 0; i--) {
    counter[i] = n & 255;
    n = Math.floor(n / 256);
  }
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, counter));
  const at = mac[mac.length - 1] & 15;
  const binary = ((mac[at] & 127) << 24) | (mac[at + 1] << 16) | (mac[at + 2] << 8) | mac[at + 3];
  return String(binary % 1000000).padStart(6, "0");
}

async function newTotp(env) {
  const secret = crypto.getRandomValues(new Uint8Array(20));
  return { sealed: await sealTotp(env, secret), key: base32(secret) };
}

function utf8Bytes(text) {
  return encoder.encode(text).byteLength;
}

function isNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

function today(now) {
  return now.slice(0, 10);
}

function decodeActor(header) {
  if (!/^[A-Za-z0-9_-]{1,8192}$/.test(header)) return null;
  let actor;
  try {
    actor = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(fromBase64Url(header)));
  } catch {
    return null;
  }
  if (!isObject(actor)) return null;
  if (!isEmail(actor.email)) return null;
  if (!isText(actor.name, 0, 200)) return null;
  if (actor.agent !== null && actor.agent !== undefined && typeof actor.agent !== "boolean") return null;
  if (actor.via !== null && actor.via !== undefined && typeof actor.via !== "string") return null;
  const email = actor.email.toLowerCase();
  const agent = actor.agent === true;
  return { email, name: actor.name || email, agent, via: agent ? actorVia(actor.via) : null };
}

function agentAsked(request) {
  const said = request.headers.get("x-p99-agent");
  if (said === null) return { agent: false, via: null };
  return { agent: true, via: said === "1" ? null : actorVia(decodeURIComponentSafe(said)) };
}

let directory = null;

async function loadDirectory(env) {
  if (directory && Date.now() - directory.at < DIRECTORY_TTL_MS) return directory;
  const [mail, projects, icon] = await env.DB.batch([
    env.DB.prepare("SELECT provider, sender FROM mail WHERE id = 1"),
    env.DB.prepare("SELECT id, name, created_at, archived_at, icon FROM projects ORDER BY name COLLATE NOCASE, id"),
    env.DB.prepare("SELECT value FROM settings WHERE key = ?1").bind(SPACE_ICON),
  ]);
  const at = Date.now();
  directory = {
    at,
    mail: mail.results[0] ?? null,
    icon: icon?.results?.[0]?.value ?? null,
    projects: new Map(projects.results.map((r) => [r.id, { id: r.id, name: r.name, created_at: r.created_at, archived: r.archived_at !== null && r.archived_at !== undefined, tint: 0, icon: r.icon ?? null }])),
  };
  [...directory.projects.values()].sort((a, b) => a.id - b.id).forEach((p, n) => { p.tint = n; });
  return directory;
}

function forgetDirectory() {
  directory = null;
}


async function verifySignature(request, env, url) {
  const keyId = request.headers.get("x-p99-key-id") || "";
  if (!Object.hasOwn(KEY_IDS, keyId)) fail(401, "unknown or missing X-P99-Key-Id");
  if (keyId === "test" && !isLocal(url)) fail(401, "the test key is accepted only on localhost");
  const secrets = KEY_IDS[keyId].map((name) => env[name]).filter((s) => typeof s === "string" && s.length > 0);
  if (secrets.length === 0) fail(401, "unknown or missing X-P99-Key-Id");
  const auth = /^v1 ts=(\d{1,12}),sig=([0-9a-f]{64})$/.exec(request.headers.get("x-p99-auth") || "");
  if (!auth) fail(401, "missing or malformed X-P99-Auth");
  const bodyHash = request.headers.get("x-content-sha256") || "";
  if (!/^[0-9a-f]{64}$/.test(bodyHash)) fail(401, "missing or malformed X-Content-SHA256");
  if (Math.abs(Math.floor(realNow() / 1000) - Number(auth[1])) > MAX_SKEW_SECONDS) {
    fail(401, "the signature's timestamp is more than a minute away from the Worker's clock; check this computer's clock");
  }
  const actorHeader = request.headers.get("x-p99-actor") ?? "";
  const message = encoder.encode(
    `v1\n${auth[1]}\n${request.method}\n${url.pathname}${url.search}\n${actorHeader}\n${bodyHash}`,
  );
  const signature = hexBytes(auth[2]);
  for (const secret of secrets) {
    let key = signingKeys.get(secret);
    if (!key) {
      key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]);
      signingKeys.set(secret, key);
    }
    if (await crypto.subtle.verify("HMAC", key, signature, message)) {
      return { bodyHash, actorHeader, keyId };
    }
  }
  fail(401, "the signature does not verify");
}

const signingKeys = new Map();

function normaliseCode(raw) {
  if (typeof raw !== "string" || raw.length > 64) return null;
  const text = raw
    .toLowerCase()
    .replace(/[\s-]/g, "")
    .replace(/[il]/g, "1")
    .replace(/o/g, "0");
  return /^[0-9a-hjkmnp-tv-z]{12}$/.test(text) ? text : null;
}

function newSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  let secret = "";
  for (const b of bytes) secret += CODE_ALPHABET[b & 31];
  return secret;
}

function scopeClause(c, q, alias = "i", wide = false, own = null) {
  const reach = c.reach;
  const sql = viewSql({ all: reach.all, projects: reach.projects }, (v) => q.bind(v), alias);
  return sql === "1" ? null : sql;
}

function inScope(c, row) {
  return reachesItem(c.reach, row);
}

function outside(c, row) {
  return !reachesItem(c.reach, row);
}

function usageQuery(c, field) {
  if (c.manager) return null;
  return c.env.DB.prepare(`SELECT ${field} AS used FROM usage WHERE actor_email = ?1 AND day = ?2`).bind(
    c.actor.email,
    today(c.now),
  );
}

function checkUsage(c, field, amount, row) {
  if (c.manager) return;
  if ((row ? row.used : 0) + amount > DAILY_LIMITS[field]) fail(429, `today's limit of ${DAILY_PHRASES[field]} is reached`);
}

function usageStatement(c, field, amount) {
  return c.env.DB.prepare(
    `INSERT INTO usage (actor_email, day, ${field}) VALUES (?1, ?2, ?3)
     ON CONFLICT (actor_email, day) DO UPDATE SET ${field} = ${field} + excluded.${field}`,
  ).bind(c.actor.email, today(c.now), amount);
}

const REPORTER_SHOWN = `${shownNameSql("i.reporter_email", "i.reporter_name")} AS reporter_shown`;
const AUTHOR_SHOWN = `${shownNameSql("comments.author_email", "comments.author_name")} AS author_shown`;
const ITEM_SELECT = `SELECT i.*, ${REPORTER_SHOWN}, d.kind AS duplicate_kind, d.project_id AS duplicate_project, ${LABEL_COLUMNS}, ${assigneeColumn()} FROM items i
  LEFT JOIN items d ON d.id = i.duplicate_of ${LABEL_JOIN}`;

function itemKeyId(raw) {
  const id = parseKey(raw);
  if (id === null) fail(404, "no such card");
  return id;
}

function mineClause(email, alias = "i") {
  return `(${alias}.reporter_email = ${email} OR ${alias}.id IN (SELECT duplicate_of FROM items WHERE reporter_email = ${email} AND duplicate_of IS NOT NULL))`;
}

function allowedItem(c, row) {
  if (!row || !inScope(c, row)) fail(404, "no such card");
  return row;
}

async function loadItem(c, raw) {
  const id = itemKeyId(raw);
  const row = await c.env.DB.prepare(`${ITEM_SELECT} WHERE i.id = ?1`).bind(id).first();
  if (!row || !inScope(c, row)) fail(404, "no such card");
  return row;
}

async function loadOwnItem(c, raw) {
  const id = itemKeyId(raw);
  const row = await c.env.DB.prepare(`${ITEM_SELECT} WHERE i.id = ?1`).bind(id).first();
  return allowedItem(c, row);
}

function landingStatements(env, ids) {
  const list = JSON.stringify(ids);
  return [
    env.DB.prepare(
      "SELECT host, branch, sha, version, dirty, announced_at FROM builds WHERE host IN (SELECT host FROM build_items WHERE item_id IN (SELECT value FROM json_each(?1)))",
    ).bind(list),
    env.DB.prepare(
      "SELECT item_id, host, branch, rel, sha, subject FROM build_items WHERE item_id IN (SELECT value FROM json_each(?1))",
    ).bind(list),
    env.DB.prepare("SELECT item_id, host, sha, at FROM landings WHERE item_id IN (SELECT value FROM json_each(?1))").bind(
      list,
    ),
  ];
}

function countedBuilds(builds) {
  const counted = Object.create(null);
  for (const b of builds) {
    if (!counted[b.host] || b.announced_at > counted[b.host].announced_at) counted[b.host] = b;
  }
  return counted;
}

function landingContext(results) {
  const [builds, rows, landings] = results.map((r) => r.results || []);
  const counted = countedBuilds(builds);
  return { counted, order: Object.keys(counted).sort(), rows, landings };
}

function emptyLandingContext() {
  return { counted: Object.create(null), order: [], rows: [], landings: [] };
}

function isCounted(counted, row) {
  const build = counted[row.host];
  return Boolean(build && build.branch === row.branch);
}

function landingOf(itemId, lc) {
  const landing = { branch: false, hosts: [] };
  const fixes = lc.rows.filter((r) => r.item_id === itemId && r.rel === "fixes");
  for (const name of lc.order) {
    const build = lc.counted[name];
    if (!build || !fixes.some((r) => r.host === name && r.branch === build.branch)) continue;
    const first = lc.landings.find((l) => l.item_id === itemId && l.host === name);
    const at = first ? first.at : build.announced_at;
    landing.hosts.push({ host: name, at, sha: build.sha, version: build.version });
  }
  for (const l of lc.landings) {
    if (l.item_id !== itemId || landing.hosts.some((e) => e.host === l.host)) continue;
    landing.hosts.push({ host: l.host, at: l.at, sha: l.sha, version: null });
  }
  landing.hosts.sort((a, b) => (a.host < b.host ? -1 : a.host > b.host ? 1 : 0));
  if (landing.hosts.length === 0) landing.branch = fixes.some((r) => !isCounted(lc.counted, r) && r.branch !== "main");
  return landing;
}

function commitsOf(itemId, lc) {
  const bySha = new Map();
  for (const row of lc.rows) {
    if (row.item_id !== itemId) continue;
    let commit = bySha.get(row.sha);
    if (!commit) {
      commit = { sha: row.sha, subject: row.subject, rel: row.rel, hosts: [] };
      bySha.set(row.sha, commit);
    }
    if (row.rel === "fixes") commit.rel = "fixes";
    if (isCounted(lc.counted, row) && !commit.hosts.includes(row.host)) commit.hosts.push(row.host);
  }
  return [...bySha.values()];
}

function summaryOf(row, c, lc) {
  return {
    id: row.id,
    key: keyOf(row.kind, row.id),
    kind: row.kind,
    stage: stageOf(row),
    label: row.label_name,
    resolution: row.resolution ?? null,
    project: c.dir.projects.get(row.project_id)?.name ?? null,
    title: row.title,
    page: { url: row.page_url, path: row.page_path, title: row.page_title },
    reporter: {
      email: row.reporter_email,
      name: row.reporter_shown ?? row.reporter_name,
      agent: Boolean(row.reporter_agent),
      via: row.reporter_agent ? (row.reporter_via ?? null) : null,
    },
    assignee: assigneeOf(row),
    mark: row.mark ?? null,
    ...dueFields(row, spaceDay(c), row.open),
    created_at: row.created_at,
    updated_at: row.updated_at,
    comments: row.comment_count,
    attachments: row.attachment_count,
    unread: Boolean(row.unread),
    landing: landingOf(row.id, lc),
  };
}

function duplicateSeen(c, row) {
  return row.duplicate_of !== null && Boolean(c.reach) && reachesProject(c.reach, row.duplicate_project);
}

function issueOf(row, c, lc) {
  return {
    ...summaryOf(row, c, lc),
    body: row.body,
    duplicate_of: duplicateSeen(c, row) ? keyOf(row.duplicate_kind, row.duplicate_of) : null,
    closed_at: row.closed_at,
    context: parseJson(row.context_json, {}),
    marks: parseJson(row.marks_json, []),
    commits: commitsOf(row.id, lc),
    editable: Boolean(c.reach) && edits(c, row),
    markable: marksAt(row.open && !row.label_closes ? (row.lane_at ?? 0) : DONE_AT),
  };
}

function commentOf(row, c, files = [], people = new Map(), reactions = []) {
  return {
    id: row.id,
    client_uid: row.client_uid,
    parent_id: row.parent_id ?? null,
    author: {
      email: row.author_email,
      name: row.author_shown ?? row.author_name,
      role: authorRole(row.author_manager),
      agent: Boolean(row.author_agent),
      via: row.author_agent ? (row.author_via ?? null) : null,
    },
    body: row.body,
    ...READ_BY_OLDER_P99,
    created_at: row.created_at,
    revision: row.revision ?? 1,
    to: row.to_agent ?? null,
    attachments: files.map((f) => f.id),
    ...voiceShown(files),
    mentions: mentionsIn(row.body, people),
    reactions,
  };
}

function attachmentOf(row) {
  return {
    id: row.id,
    client_uid: row.client_uid,
    role: row.role,
    mark: row.mark,
    name: row.name,
    type: row.type,
    bytes: row.bytes,
    sha256: row.sha256,
    pages: row.pages ?? null,
    ...(row.voice_ms ? { voice_ms: row.voice_ms } : {}),
    ...(isVideo(row.type) ? { frame: Boolean(row.frame), seconds: row.seconds ?? null } : {}),
    comment_id: row.comment_id,
    created_at: row.created_at,
  };
}

function eventOf(row, detail, names, handles) {
  const name = row.actor_email === null ? null : row.actor_name || names.get(row.actor_email) || null;
  if (row.kind === "assignee") {
    for (const end of ["from", "to"]) {
      if (detail[end]) detail[end] = { username: handles.get(String(detail[end]).toLowerCase()) ?? null };
    }
  }
  return {
    actor: row.actor_email,
    actor_name: name,
    agent: Boolean(row.actor_agent),
    via: row.actor_agent ? (row.actor_via ?? null) : null,
    by: row.actor_email === null ? null : personOf(name, handles.get(row.actor_email), row.actor_agent, row.actor_via),
    kind: row.kind,
    detail,
    at: row.at,
  };
}

function codeOf(row, dir) {
  const grant = grantOf(row, dir);
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    grant: grantJson(grant, dir),
    role: roleOf(row),
    manager: roleOf(row) === "owner",
    hint: row.hint,
    created_at: row.created_at,
    created_by: row.created_by,
    revoked_at: row.revoked_at,
    last_used_at: row.last_used_at,
    totp: Boolean(row.totp_secret),
  };
}

async function issueResponse(c, id, status) {
  const results = await c.env.DB.batch([
    c.env.DB.prepare(`${ITEM_SELECT} WHERE i.id = ?1`).bind(id),
    ...landingStatements(c.env, [id]),
  ]);
  const row = results[0].results[0];
  const issue = issueOf({ ...row, unread: 0 }, c, landingContext(results.slice(1, 4)));
  await withAvatars(c.env.DB, [issue.assignee]);
  return json(status, issue);
}

function mailOn(c) {
  return mailSettings(c.env, c.dir.mail) !== null;
}

function sendMail(c, row, detail) {
  if (!mailOn(c)) return;
  const actor = c.actor && detail.what !== "landed" ? { email: c.actor.email, name: c.actor.name, agent: Boolean(c.actor.agent), ...(c.actor.agent && c.actor.via ? { via: c.actor.via } : {}) } : null;
  c.outbox.push({ item_id: row.id, project: row.project_id ?? null, detail: { ...detail, actor } });
}

function projectsOf(row) {
  const id = row ? (row.project_id ?? null) : null;
  return id === null ? [] : [id];
}

function push(c, type, row, extra = {}) {
  const event = {
    type,
    key: row ? keyOf(row.kind, row.id) : null,
    title: row ? row.title : null,
    by: byOf(c),
    at: c.now,
    projects: projectsOf(row),
    ...extra,
  };
  noteHook(c, event);
  if (c.env.HUB) c.pushes.push(event);
}

function named(c, event) {
  const ids = Array.isArray(event.projects) ? event.projects.filter((id) => id !== null && id !== undefined) : [];
  const id = ids.length > 0 ? ids.at(-1) : null;
  const found = id === null ? null : (c.dir?.projects.get(id)?.name ?? null);
  return { ...event, project: typeof event.project === "string" ? event.project : found, space: spaceOf(c.env).slug };
}

async function hubCall(env, fn) {
  if (!env.HUB) return;
  try {
    await fn(hubOf(env));
  } catch (error) {
    console.error(error && error.stack ? error.stack : String(error));
  }
}

const flushPushes = (c) => hubCall(c.env, (hub) => hub.publish(c.pushes.splice(0).map((event) => named(c, event))));

const PEOPLE_EVENT = { type: "people", wide: true };

const peopleMoved = (env) => hubCall(env, (hub) => hub.publish([{ ...PEOPLE_EVENT, space: spaceOf(env).slug }]));
const codesRevoked = (env) => hubCall(env, (hub) => hub.revoked());
const socketsRescoped = (env, code = null) => hubCall(env, (hub) => hub.rescoped(code));

async function openStream(c) {
  if (!c.env.HUB) fail(404, "this Worker has no push yet; run p99 deploy");
  if ((c.request.headers.get("upgrade") || "").toLowerCase() !== "websocket") fail(400, "the stream takes a WebSocket upgrade");
  const target = new URL("https://hub.p99/connect");
  return hubOf(c.env).fetch(new Request(target, c.request));
}

export class P99Hub extends DurableObject {
  #publish;
  #env;

  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    this.#env = env;
    this.#publish = publisher(this.#env.DB, () => this.#sockets());
  }

  async fetch(request) {
    if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return new Response(null, { status: 400 });
    const url = new URL(request.url);
    let code = null;
    let projects = null;
    let codes = null;
    if (url.searchParams.has("ticket")) {
      const redeemed = await redeemTicket(this.ctx.storage, url, this.#env.DB);
      if (!redeemed) return errorResponse(401, "the stream ticket is unknown, used or expired");
      projects = redeemed.projects;
      code = redeemed.code;
      codes = redeemed.codes ?? null;
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(codes ? { projects, code, codes } : { projects, code });
    return new Response(null, { status: 101, webSocket: client });
  }

  async ticket(hash, entry) {
    await storeTicket(this.ctx.storage, hash, entry);
  }

  async revoked() {
    await liveSockets(this.#env.DB, this.#sockets());
  }

  async rescoped(code) {
    closeRescoped(this.#sockets(), code);
  }

  #sockets() {
    return this.ctx.getWebSockets().map((socket) => [socket, socket.deserializeAttachment() || {}]);
  }

  async publish(events) {
    await this.#publish(events);
  }

  async clock(shift) {
    shiftClock(shift);
  }

  async digestAt(ms) {
    const now = await this.ctx.storage.getAlarm();
    if (now === null || ms < now) await this.ctx.storage.setAlarm(ms);
  }

  async alarm() {
    await runDigests(this.#env);
    const next = await nextDue(this.#env);
    if (next !== null) await this.ctx.storage.setAlarm(Math.max(next, Date.now() + 1000));
  }

  async webSocketMessage() {}

  async webSocketClose(socket, code, reason) {
    try {
      socket.close(code, reason);
    } catch {}
  }

  async webSocketError(socket) {
    try {
      socket.close(1011, "error");
    } catch {}
  }
}

async function flushMail(c) {
  try {
    const due = await queueDigest(c.env, c.dir, c.outbox.splice(0), c.actor ? c.actor.email : null, Date.now(), managersOf(c.env));
    if (due !== null && c.env.HUB) c.ctx.waitUntil(hubOf(c.env).digestAt(due).catch((error) => console.error(`digest alarm failed: ${error.message}`)));
  } catch (error) {
    console.error(`mail queue failed: ${error.message}`);
  }
}

const DIGEST_KIT = {
  keyOf,
  cardLinks,
  appHost: (env) => (typeof env.APP_HOST === "string" && env.APP_HOST.trim() ? env.APP_HOST.trim().toLowerCase() : null),
  spaceName: (env) => spaceNamed(env.SPACE_NAME),
  imageToken,
  offToken,
  managers: managersOf,
  hash: async (text) => sha256Hex(encoder.encode(text)),
};

async function runDigests(env, all = false) {
  try {
    return await deliverDigests(env, await loadDirectory(env), Date.now(), DIGEST_KIT, { all });
  } catch (error) {
    console.error(`digests failed: ${error.message}`);
    return 0;
  }
}

function cleanPath(path) {
  return path.split(/[?#]/)[0];
}

function validPage(page) {
  if (!isObject(page)) return null;
  if (!isText(page.url, 1, 2048) || !/^https?:\/\//i.test(page.url)) return null;
  let url;
  try {
    const parsed = new URL(page.url);
    parsed.search = "";
    parsed.hash = "";
    url = parsed.toString();
  } catch {
    return null;
  }
  if (!isText(page.path, 1, 2048)) return null;
  const path = cleanPath(page.path);
  if (!isText(path, 1, 512) || !/^\/(?![\/\\])/.test(path) || /[\\\s\u0000-\u001f\u007f]/.test(path)) return null;
  const title = clean(page.title ?? "");
  if (!isText(title, 0, 300)) return null;
  return { url, path, title };
}

function pageless(page) {
  return page === undefined || page === null || (isObject(page) && page.path === "");
}

function validBox(box, keys) {
  if (!box || typeof box !== "object") return null;
  const out = {};
  for (const key of keys) {
    if (!isNumber(box[key])) return null;
    out[key] = box[key];
  }
  return out;
}

function validMarks(marks) {
  if (marks === undefined || marks === null) return [];
  if (!Array.isArray(marks) || marks.length > MAX_MARKS) return null;
  const out = [];
  for (const mark of marks) {
    if (!mark || typeof mark !== "object") return null;
    const rect = validBox(mark.rect, ["x", "y", "w", "h"]);
    const viewport = validBox(mark.viewport, ["w", "h", "scroll_x", "scroll_y", "dpr"]);
    if (!rect || !viewport) return null;
    const elements = mark.elements ?? [];
    if (!Array.isArray(elements) || elements.length > MAX_MARK_ELEMENTS) return null;
    const cleanElements = [];
    for (const element of elements) {
      if (!element || typeof element !== "object") return null;
      const box = validBox(element.box, ["x", "y", "w", "h"]);
      const selector = clean(element.selector ?? "");
      const label = clean(element.label ?? "");
      const text = clean(element.text ?? "");
      if (!box || !isText(selector, 0, 1000) || !isText(label, 0, 300) || !isText(text, 0, 1000)) return null;
      cleanElements.push({ selector, label, text, box });
    }
    out.push({ rect, viewport, elements: cleanElements });
  }
  return out;
}

function validTitle(value) {
  if (typeof value !== "string") return null;
  const title = clean(value).replace(/\s+/g, " ").trim();
  return isChars(title, 1, MAX_TITLE_CHARS) ? title : null;
}

async function health(env) {
  try {
    await env.DB.prepare("SELECT 1").first();
  } catch {
    return errorResponse(500, "the database is unreachable");
  }
  return json(200, { ok: true, version: env.VERSION || "dev" });
}

async function postBuilds(c) {
  const body = await readJson(c, MAX_BUILD_BYTES);
  const hostName = typeof body.host === "string" ? body.host.toLowerCase() : "";
  if (!isHostName(hostName)) fail(400, "host must name a host");
  if (!isText(body.sha, 7, 64) || !/^[0-9a-f]+$/.test(body.sha)) fail(400, "sha must be a lowercase hex commit id");
  if (!isText(body.branch, 1, 200)) fail(400, "branch must be 1 to 200 characters");
  if (!isText(body.version, 1, 100)) fail(400, "version must be 1 to 100 characters");
  if (typeof body.dirty !== "boolean") fail(400, "dirty must be a boolean");
  const listed = body.items ?? [];
  if (!Array.isArray(listed) || listed.length > MAX_BUILD_ITEMS) fail(400, `items must be at most ${MAX_BUILD_ITEMS}`);
  const seen = new Set();
  const items = [];
  for (const entry of listed) {
    if (!entry || typeof entry !== "object") fail(400, "every entry of items must be an object");
    const itemId = parseKey(entry.id);
    if (itemId === null) fail(400, "an entry's id isn't a card key or a number");
    if (entry.rel !== "fixes" && entry.rel !== "refs") fail(400, "rel must be fixes or refs");
    if (!isText(entry.sha, 7, 64) || !/^[0-9a-f]+$/.test(entry.sha)) fail(400, "an entry's sha isn't a commit id");
    const subject = typeof entry.subject === "string" ? clean(entry.subject).slice(0, 300) : "";
    const unique = `${itemId} ${entry.rel} ${entry.sha}`;
    if (seen.has(unique)) continue;
    seen.add(unique);
    items.push({ item_id: itemId, rel: entry.rel, sha: entry.sha, subject });
  }
  const { DB } = c.env;
  const previous = await DB.prepare("SELECT sha, dirty FROM builds WHERE host = ?1 AND branch = ?2")
    .bind(hostName, body.branch)
    .first();
  const unchanged = previous && previous.sha === body.sha && !previous.dirty && !body.dirty;
  const statements = [];
  if (!unchanged) {
    const list = JSON.stringify(items);
    statements.push(
      DB.prepare(
        `DELETE FROM build_items WHERE host = ?1 AND branch = ?2 AND (item_id, rel, sha) NOT IN (
           SELECT json_extract(value, '$.item_id'), json_extract(value, '$.rel'), json_extract(value, '$.sha')
           FROM json_each(?3))`,
      ).bind(hostName, body.branch, list),
      DB.prepare(
        `INSERT INTO build_items (host, branch, item_id, rel, sha, subject)
         SELECT ?1, ?2, json_extract(j.value, '$.item_id'), json_extract(j.value, '$.rel'),
                json_extract(j.value, '$.sha'), json_extract(j.value, '$.subject')
         FROM json_each(?3) j
         WHERE EXISTS (SELECT 1 FROM items WHERE id = json_extract(j.value, '$.item_id'))
         ON CONFLICT DO NOTHING`,
      ).bind(hostName, body.branch, list),
    );
  }
  statements.push(
    DB.prepare(
      `INSERT INTO builds (host, branch, sha, version, dirty, announced_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
       ON CONFLICT (host, branch) DO UPDATE SET sha = excluded.sha, version = excluded.version,
         dirty = excluded.dirty, announced_at = excluded.announced_at`,
    ).bind(hostName, body.branch, body.sha, body.version, body.dirty ? 1 : 0, c.now),
  );
  statements.push(
    DB.prepare(
      `INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at)
       SELECT DISTINCT b.item_id, NULL, 'landed', ?5, 0, ?4 FROM build_items b
       WHERE b.host = ?1 AND b.branch = ?2 AND b.rel = 'fixes'
         AND NOT EXISTS (SELECT 1 FROM landings l WHERE l.item_id = b.item_id AND l.host = ?1)`,
    ).bind(
      hostName,
      body.branch,
      body.sha,
      c.now,
      JSON.stringify({ host: hostName, branch: body.branch, sha: body.sha, version: body.version }),
    ),
    DB.prepare(
      `INSERT INTO landings (item_id, host, sha, at)
       SELECT DISTINCT item_id, ?1, ?3, ?4 FROM build_items WHERE host = ?1 AND branch = ?2 AND rel = 'fixes'
       ON CONFLICT DO NOTHING
       RETURNING item_id`,
    ).bind(hostName, body.branch, body.sha, c.now),
  );
  const results = await DB.batch(statements);
  const landed = results[results.length - 1].results.map((r) => r.item_id);
  if (landed.length > 0) await announceLandings(c, hostName, body, landed);
  noteLanded(c, landed, hostName, body.version);
  return new Response(null, { status: 204 });
}

async function announceLandings(c, hostName, body, landed) {
  if (!mailOn(c)) return;
  const { results } = await c.env.DB.prepare(
    "SELECT id, kind, title, page_url, page_path, project_id, reporter_email FROM items WHERE id IN (SELECT value FROM json_each(?1))",
  )
    .bind(JSON.stringify(landed))
    .all();
  for (const row of results) {
    sendMail(c, row, { what: "landed", host: hostName, version: body.version });
  }
}

async function countsFor(c, path) {
  const counted = countStatements(c, path);
  return counted.read(await c.env.DB.batch(counted.statements));
}

function countStatements(c, path) {
  if (path !== null && !isText(path, 1, 512)) fail(400, "path must be 1 to 512 characters");
  const { DB } = c.env;
  const email = c.actor.email;
  const scoped = (sqlOf, first = [], own = null) => {
    const q = query(first);
    const where = sqlOf(q);
    const scope = scopeClause(c, q, "i", false, own);
    if (scope) where.push(scope);
    return { where: where.join(" AND "), binds: q.binds };
  };
  const statement = (prefix, built) => DB.prepare(`${prefix} WHERE ${built.where}`).bind(...built.binds);
  const statements = [
    statement(
      `SELECT COALESCE(sum(i.open_n), 0) AS open, COALESCE(sum(i.unread_n), 0) AS unread, COALESCE(sum(i.replied_n), 0) AS replied
       FROM (SELECT NULLIF(project_id, 0) AS project_id, open_n, unread_n, replied_n FROM follow_counts WHERE email = ?1) i`,
      scoped(() => ["1"], [email], "1"),
    ),
  ];
  if (path !== null) {
    statements.push(
      statement(
        "SELECT count(*) AS n FROM items i",
        scoped((q) => [`i.page_path = ${q.bind(path)}`, "i.open = 1"]),
      ),
    );
  }
  statements.push(
    statement("SELECT COALESCE(sum(i.n), 0) AS n FROM (SELECT NULLIF(project_id, 0) AS project_id, n FROM open_counts) i", scoped(() => ["1"])),
  );
  const read = (batched) => {
    const mine = batched[0].results[0];
    const results = batched.map((r) => r.results[0].n);
    return {
      page_open: path !== null ? results[1] : null,
      mine_open: mine.open,
      mine_unread: mine.unread,
      replies: mine.replied,
      all_open: results[results.length - 1],
    };
  };
  return { statements, read };
}

function pagePath(c) {
  return c.request.headers.get("x-p99-path") ?? c.url.searchParams.get("path");
}

async function getCounts(c) {
  requireEmptyBody(c);
  return json(200, await countsFor(c, pagePath(c)));
}

async function getMe(c) {
  const { DB } = c.env;
  const counted = countStatements(c, pagePath(c));
  const batched = await DB.batch([
    ...counted.statements,
    waitingCountStatement(c),
    personStatement(DB, c.actor.email),
    DB.prepare("SELECT 1 AS on_ FROM email_on WHERE email = ?1").bind(String(c.actor.email).toLowerCase()),
  ]);
  const [waited, person, mailed] = batched.slice(counted.statements.length).map((r) => r.results[0]);
  const counts = counted.read(batched.slice(0, counted.statements.length));
  const me = person ? personRow(person) : await meOf(c);
  const { username } = me;
  const [waiting, on, prefs] = [waited ? waited.n : 0, mailed, me.prefs];
  const needs = waiting;
  return json(200, {
    name: c.actor.name,
    email: c.actor.email,
    username,
    role: c.role,
    manager: Boolean(c.manager),
    whole: Boolean(c.reach && c.reach.all),
    version: c.env.VERSION || "dev",
    counts: { ...counts, waiting, needs_you: needs },
    theme: {},
    strings: {},
    mask: [],
    capture: "off",
    space: spaceOf(c.env),
    projects: projectNames(c.reach, c.dir),
    ...rolesTold(rolesIn(c), c.dir),
    project: null,
    avatar: me.avatar,
    email_me: Boolean(on),
    ...prefs,
  });
}

async function listIssues(c) {
  requireEmptyBody(c);
  const params = c.url.searchParams;
  const scope = params.get("scope") || "mine";
  const where = [];
  const q = query([c.actor.email]);
  if (scope === "mine") {
    where.push(mineClause("?1"));
  } else if (scope === "page") {
    const path = params.get("path");
    if (!isText(path, 1, 512)) fail(400, "scope page needs a path");
    where.push(`i.page_path = ${q.bind(path)}`);
  } else if (scope !== "all") {
    fail(400, "scope must be mine, all or page");
  }
  const projects = params.getAll("project");
  const reached = scopeClause(c, q, "i");
  if (reached) where.push(reached);
  await labelFilters(c, params, q, where);
  cardFilters(c, params, q, where);
  if (projects.length > 0) {
    where.push(projectFilterSql(projectsAsked(c, projects.map(projectName)), (v) => q.bind(v)));
  }
  const status = params.get("status") || "any";
  const asked = status === "open" || status === "closed" || status === "any" ? null : statusOf(status);
  if (status === "open") where.push("i.open = 1");
  else if (status === "closed") where.push("i.open = 0");
  else if (asked && asked.role === "done") {
    where.push("i.open = 0");
    if (asked.resolution && status !== "done") where.push(`i.resolution = ${q.bind(asked.resolution)}`);
  } else if (asked) where.push(`i.open = 1 AND i.label_id = (SELECT id FROM labels WHERE role = ${q.bind(asked.role)})`);
  else if (status !== "any") fail(400, "status must be open, closed, any or a status key; label= keeps one label");
  if (params.has("board")) fail(400, "cards sit on no board; a board shows the cards whose label is one of its columns");
  const dueOnly = params.get("due") === "1";
  if (dueOnly) where.push("i.due IS NOT NULL");
  const kind = params.get("kind");
  if (kind) {
    if (!KIND_PREFIXES[kind]) fail(400, "kind is not known");
    where.push(`i.kind = ${q.bind(kind)}`);
  }
  const text = (params.get("q") || "").trim();
  if (chars(text) > MAX_QUERY_CHARS) fail(400, `q must be at most ${MAX_QUERY_CHARS} characters`);
  if (text.length > 0) {
    const match = searchMatch("i.search_text", text, (v) => q.bind(v));
    const id = parseKey(text);
    where.push(id !== null ? `(i.id = ${q.bind(id)} OR ${match})` : `(${match})`);
  }
  const joined = where.some((part) => /\b(lb|r)\./.test(part)) ? `${LABEL_JOIN} LEFT JOIN reads r ON r.actor_email = ?1 AND r.item_id = i.id` : "";
  const counting = {
    sql: `SELECT COUNT(*) AS n, ?1 AS asker FROM items i ${joined} ${where.length ? `WHERE ${where.join(" AND ")}` : ""}`,
    binds: [...q.binds],
  };
  const cursor = params.get("cursor");
  if (cursor && dueOnly) {
    const m = /^(\d{4}-\d{2}-\d{2})~(\d{1,15})$/.exec(cursor);
    if (!m) fail(400, "cursor isn't valid");
    where.push(`(i.due, i.id) > (${q.bind(m[1])}, ${q.bind(Number(m[2]))})`);
  } else if (cursor) {
    const after = parseKey(cursor);
    if (after === null) fail(400, "cursor isn't valid");
    where.push(`i.id < ${q.bind(after)}`);
  }
  const order = dueOnly ? "i.due, i.id" : "i.id DESC";
  const limitText = params.get("limit");
  const limit = limitText === null ? DEFAULT_LIST_LIMIT : Number(limitText);
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIST_LIMIT) fail(400, `limit must be 1 to ${MAX_LIST_LIMIT}`);
  const sql = `WITH page AS MATERIALIZED (
      SELECT i.id FROM items i ${joined} ${where.length ? `WHERE ${where.join(" AND ")}` : ""} ORDER BY ${order} LIMIT ${q.bind(limit + 1)})
    SELECT i.id, i.kind, i.open, i.resolution, i.project_id, i.title, i.page_url, i.page_path,
      i.page_title, i.reporter_email, i.reporter_name, ${REPORTER_SHOWN}, i.reporter_agent, i.reporter_via, i.assignee, i.mark, i.due, i.due_set, i.created_at, i.updated_at,
      i.comment_count, i.attachment_count, ${LABEL_COLUMNS},
      ${assigneeColumn()}, i.activity_at > COALESCE(r.read_at, '') AS unread
    FROM page CROSS JOIN items i ON i.id = page.id ${LABEL_JOIN} LEFT JOIN reads r ON r.actor_email = ?1 AND r.item_id = i.id
    ORDER BY ${order}`;
  const { results } = await c.env.DB.prepare(sql)
    .bind(...q.binds)
    .all();
  const page = results.slice(0, limit);
  const ids = page.map((row) => row.id);
  const extra = page.length > 0 ? await c.env.DB.batch(landingStatements(c.env, ids)) : [];
  const lc = page.length > 0 ? landingContext(extra.slice(0, 3)) : emptyLandingContext();
  const more = results.length > limit;
  const answer = {
    issues: page.map((row) => summaryOf(row, c, lc)),
    next_cursor: more ? (dueOnly ? `${page[page.length - 1].due}~${page[page.length - 1].id}` : String(page[page.length - 1].id)) : null,
  };
  await withAvatars(c.env.DB, answer.issues.map((issue) => issue.assignee));
  if (!cursor && !c.signed) answer.total = more ? (await c.env.DB.prepare(counting.sql).bind(...counting.binds).first()).n : page.length;
  return json(200, answer);
}

async function createIssue(c) {
  if (c.request.body) await c.request.body.cancel().catch(() => {});
  fail(410, "a card is filed into a project: POST /cards with its project", "gone");
}

async function getIssue(c, rawKey) {
  requireEmptyBody(c);
  const id = itemKeyId(rawKey);
  const { DB } = c.env;
  const landing = landingStatements(c.env, [id]);
  const reads = !c.actor.agent && pushReady(c.env, Date.parse(c.now));
  const parts = [
    ["item", DB.prepare(`${ITEM_SELECT} WHERE i.id = ?1`).bind(id)],
    ["comments", DB.prepare(`SELECT *, ${AUTHOR_SHOWN} FROM comments WHERE item_id = ?1 ORDER BY id`).bind(id)],
    ["files", DB.prepare("SELECT * FROM attachments WHERE item_id = ?1 AND stored_at IS NOT NULL ORDER BY id").bind(id)],
    [
      "events",
      DB.prepare(
        `SELECT *, ${shownNameSql("events.actor_email")} AS actor_name
         FROM events WHERE item_id = ?1 ORDER BY id`,
      ).bind(id),
    ],
    ...landing.map((statement, at) => [`landing${at}`, statement]),
    ...(reads ? [["waited", ownSaidStatement(c, id)]] : []),
    ...(c.actor.agent ? [] : [["read", readMark(c, id)]]),
    ["merged", mergedStatement(c, id)],
    ["github", githubLinksStatement(c, id)],
    ["reactions", reactionsStatement(DB, id, c.actor.email, true)],
    ["turns", turnsStatement(c, id)],
    ["talk", talkAskStatement(c, id)],
    ["asked", askedStatement(c, id)],
  ];
  const batched = await DB.batch(parts.map(([, statement]) => statement));
  const results = Object.fromEntries(parts.map(([name], at) => [name, batched[at]]));
  const mergedRows = results.merged.results;
  const row = allowedItem(c, results.item.results[0] ?? null);
  if (results.waited?.results.some((m) => m.reason !== "ask")) await watch(c, [row], { only: c.actor.email.toLowerCase(), said: results.waited.results });
  const comments = results.comments.results;
  const attachments = results.files.results;
  const events = outside(c, row) ? results.events.results.filter((ev) => !ev.internal) : results.events.results;
  const lc = landingContext(landing.map((_, at) => results[`landing${at}`]));
  const byComment = new Map();
  for (const a of attachments) {
    if (a.comment_id === null) continue;
    if (!byComment.has(a.comment_id)) byComment.set(a.comment_id, []);
    byComment.get(a.comment_id).push(a);
  }
  const names = new Map([[c.actor.email, c.actor.name]]);
  for (const [email, name] of [[row.reporter_email, row.reporter_shown], ...comments.map((cm) => [cm.author_email, cm.author_shown])]) if (name) names.set(email, name);
  const assigned = events.filter((ev) => ev.kind === "assignee").map((ev) => parseJson(ev.detail_json, {}));
  const reacted = reactionsByComment(results.reactions.results);
  const reactorEmails = comments.flatMap((cm) => (reacted.get(cm.id) || []).flatMap((r) => r.by.map((g) => g.email)));
  const authorEmails = [...new Set(comments.map((cm) => String(cm.author_email || "").toLowerCase()).concat(reactorEmails).filter(Boolean))];
  const found = await peopleFor(
    DB,
    [
      ...authorEmails.map((email) => ({ email, name: names.get(email) || "" })),
      ...(row.reporter_email ? [{ email: row.reporter_email, name: row.reporter_shown || row.reporter_name || "" }] : []),
      ...events.filter((ev) => ev.actor_email).map((ev) => ({ email: ev.actor_email, name: ev.actor_name || "" })),
      ...assigned.flatMap((d) => [d.from, d.to]).concat(row.assignee ? [row.assignee] : []).filter(Boolean).map((email) => ({ email })),
    ],
    c.now,
  );
  const handleOf = (email) => found.get(String(email || "").toLowerCase())?.username ?? null;
  const handles = { get: handleOf };
  if (row.assignee && !row.assignee_username) row.assignee_username = handleOf(row.assignee);
  const issue = {
    ...issueOf({ ...row, unread: 0 }, c, lc),
    github: githubLinks(results.github),
    merged: mergedOf(mergedRows),
  };
  const mentioned = await mentionPeople(c, comments.map((cm) => cm.body), row.project_id);
  const thread = comments.map((cm) => {
    const reactions = (reacted.get(cm.id) || []).map((r) => ({ ...r, by: r.by.map((g) => ({ ...g, username: handleOf(g.email) })) }));
    const shownComment = commentOf(cm, c, byComment.get(cm.id) || [], mentioned, reactions);
    shownComment.author.username = handleOf(cm.author_email);
    return shownComment;
  });
  if (issue.reporter && row.reporter_email) issue.reporter.username = handleOf(row.reporter_email);
  const details = await reachedDetails(c, events.map((ev) => ev.kind), events.map((ev) => detailToday(ev.kind, parseJson(ev.detail_json, {}))));
  const happened = events.map((ev, at) => eventOf(ev, details[at], names, handles));
  avatarsFrom(found, [issue.assignee, issue.reporter, ...thread.map((t) => t.author), ...happened.map((ev) => ev.by)]);
  const files = attachments.map(attachmentOf);
  const headers = {};
  if (c.browser) {
    const until = expiry(c.now);
    const bearer = /^Bearer /.test(c.request.headers.get("authorization") || "");
    const at = bearer ? c.url.origin : "";
    const s = bearer ? `?s=${await mediaValue(c.env, c.code.id, until)}` : "";
    await Promise.all(files.map(async (f) => {
      if (playable(f.type)) f.src = at + (await mediaPath(c.env, f.id, c.code.id, until)) + s;
      if (f.frame) f.frame_src = at + (await framePath(c.env, f.id, c.code.id, until)) + s;
      if (viewable(f.type)) f.view = at + (await viewPath(c.env, f.id, c.code.id, until));
    }));
    if (!bearer && files.some((f) => f.src || f.frame_src)) headers["set-cookie"] = await mediaCookie(c.env, c.code.id, until, c.now);
  }
  return json(200, {
    issue,
    comments: thread,
    attachments: files,
    events: happened,
    answer_to: answerOut(answerTo(row, comments, c.actor.email), (asked) => thread.find((t) => t.id === asked.id)?.author ?? issue.reporter),
    turns: results.turns.results.map((t) => turnOut(t, c.actor.email)),
    talk: talkAskOut(results.talk.results[0] ?? null),
    asked: askedOut(results.asked.results[0] ?? null),
    ...(cardLinks(c.env, issue.key) ?? {}),
  }, headers);
}

function readMark(c, id) {
  const q = query([c.actor.email, id, c.now]);
  const reach = c.reach;
  const v = { all: reach.all, projects: reach.projects };
  const seen = viewSql(v, (value) => q.bind(value), "items");
  return c.env.DB.prepare(
    `INSERT INTO reads (actor_email, item_id, read_at, agent)
     SELECT ?1, id, ?3, 0 FROM items WHERE id = ?2 AND ${seen}
     ON CONFLICT (actor_email, item_id) DO UPDATE SET read_at = excluded.read_at, agent = excluded.agent
     WHERE reads.read_at < (SELECT activity_at FROM items WHERE id = excluded.item_id)
       OR EXISTS (SELECT 1 FROM mentions WHERE email = lower(excluded.actor_email) AND item_id = excluded.item_id)`,
  ).bind(...q.binds);
}

function mergedStatement(c, id) {
  const q = query([id]);
  return c.env.DB.prepare(
    `SELECT id, kind, title, reporter_email, ${shownNameSql("reporter_email", "reporter_name")} AS reporter_name, reporter_agent, reporter_via FROM items
     WHERE duplicate_of = ?1 AND ${viewSql(c.reach, q.bind, "items")} ORDER BY id`,
  ).bind(...q.binds);
}

function mergedOf(rows) {
  return rows
    .map((r) => ({
      key: keyOf(r.kind, r.id),
      title: r.title,
      reporter: {
        email: r.reporter_email,
        name: r.reporter_name,
        agent: Boolean(r.reporter_agent),
        via: r.reporter_agent ? (r.reporter_via ?? null) : null,
      },
    }));
}

async function postMerge(c) {
  requireEditor(c);
  const body = await readJson(c, MAX_JSON_BYTES);
  const into = parseKey(body.into);
  if (into === null) fail(400, "into must name a card");
  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > MAX_MERGE_ITEMS) {
    fail(400, `items must list 1 to ${MAX_MERGE_ITEMS} cards`);
  }
  const named = new Map();
  for (const raw of body.items) {
    const id = parseKey(raw);
    if (id === null) fail(400, `${String(raw).slice(0, 40)} isn't a card key`);
    if (id === into) fail(400, "a card can't merge into itself");
    named.set(id, String(raw));
  }
  const { DB } = c.env;
  const { results } = await DB.prepare(`${ITEM_SELECT} WHERE i.id IN (SELECT value FROM json_each(?1))`)
    .bind(JSON.stringify([into, ...named.keys()]))
    .all();
  const byId = new Map(results.map((r) => [r.id, r]));
  const target = byId.get(into);
  if (!target || !inScope(c, target)) fail(404, `no such card ${String(body.into).slice(0, 40)}`);
  const targetKey = keyOf(target.kind, target.id);
  if (target.duplicate_of !== null) {
    if (!duplicateSeen(c, target)) fail(409, `${targetKey} is merged into another card; pick a different one`);
    fail(409, `${targetKey} is merged into ${keyOf(target.duplicate_kind, target.duplicate_of)}; merge into that one`);
  }
  const sources = [...named].map(([id, raw]) => {
    const row = byId.get(id);
    if (!row || !inScope(c, row)) fail(404, `no such card ${raw.slice(0, 40)}`);
    return row;
  });
  for (const row of [target, ...sources]) requireEditorOf(c, row);
  await watch(c, [target, ...sources]);
  const folded = (r) => r.duplicate_of === into && !r.open && r.resolution === "duplicate";
  const moving = sources.filter((r) => !folded(r));
  const actor = c.actor.email;
  const statements = [];
  for (const row of moving) {
    const key = keyOf(row.kind, row.id);
    statements.push(
      DB.prepare(
        `${EVENT_INSERT}
         SELECT id, ?2, 'merge', json_object('into', ?3), 0, ?4, ?5, ?6 FROM items WHERE duplicate_of = ?1`,
      ).bind(row.id, actor, targetKey, c.now, ...actorBinds(c)),
      DB.prepare("UPDATE items SET duplicate_of = ?2, updated_at = ?3 WHERE duplicate_of = ?1").bind(row.id, into, c.now),
      DB.prepare("UPDATE items SET duplicate_of = ?2 WHERE id = ?1").bind(row.id, into),
      eventStatement(c, row.id, actor, "merge", { into: targetKey }),
      eventStatement(c, into, actor, "merge", { item: key }),
    );
  }
  if (statements.length > 0) {
    statements.push(
      readStatement(c, into),
      DB.prepare("UPDATE items SET updated_at = ?2, activity_at = ?2, public_activity_at = ?2 WHERE id = ?1").bind(into, c.now),
    );
    await DB.batch(statements);
  }
  for (const row of moving) {
    await closeItem(c, { ...row, duplicate_of: into }, "duplicate", { duplicateOf: into, mergedInto: { key: targetKey, project: target.project_id }, said: true });
  }
  if (moving.length > 0) push(c, "change", target, { what: ["merged"] });
  return json(200, {
    into: targetKey,
    merged: moving.map((r) => keyOf(r.kind, r.id)),
    unchanged: sources.filter(folded).map((r) => keyOf(r.kind, r.id)),
  });
}

async function patchIssue(c, rawKey) {
  requireEditor(c);
  const body = await readJson(c, MAX_JSON_BYTES);
  refuseGone(body);
  const row = await loadItem(c, rawKey);
  requireEditorOf(c, row);
  await watch(c, [row]);
  if (Object.prototype.hasOwnProperty.call(body, "project")) return patchProject(c, row, body);
  const has = (field) => Object.prototype.hasOwnProperty.call(body, field);
  const next = { kind: row.kind, assignee: row.assignee, title: row.title, body: row.body, mark: row.mark ?? null, due: row.due ?? null };
  const note = noteText(body.note);
  const uid = body.client_uid === undefined || body.client_uid === null ? undefined : requireUid(body.client_uid);
  if (has("mark")) {
    if (body.mark !== null && !MARKS.includes(body.mark)) fail(400, "mark must be check, cross or null");
    markAsked(body, note);
    next.mark = body.mark;
  }
  if (has("title")) {
    next.title = validTitle(body.title);
    if (next.title === null) fail(400, `title must be 1 to ${MAX_TITLE_CHARS} characters`);
  }
  if (has("body")) {
    const text = clean(body.body);
    if (!isChars(text, 0, MAX_BODY_CHARS)) fail(400, `body must be at most ${MAX_BODY_CHARS} characters`);
    next.body = text;
  }
  if (has("kind")) {
    if (!KIND_PREFIXES[body.kind]) fail(400, "kind is not known");
    next.kind = body.kind;
  }
  if (has("assignee")) {
    next.assignee = await assigneeEmail(c, row, body.assignee);
  }
  if (has("due")) next.due = dueAsked(body.due, spaceDay(c));
  let duplicateOf = row.duplicate_of;
  if (has("duplicate_of")) {
    if (body.duplicate_of === null) {
      if (row.resolution === "duplicate" && !has("resolution")) fail(400, "a duplicate needs duplicate_of");
      duplicateOf = null;
    } else {
      const target = parseKey(body.duplicate_of);
      if (target === null || target === row.id) fail(400, "duplicate_of must name another card");
      const exists = await c.env.DB.prepare("SELECT id, host, project_id FROM items WHERE id = ?1").bind(target).first();
      if (!exists || !inScope(c, exists)) fail(400, "duplicate_of names no card");
      duplicateOf = target;
    }
  }
  let wanted;
  let role = null;
  if (has("status")) {
    const legacy = statusOf(body.status, body.resolution ?? undefined);
    if (!legacy) fail(400, "status isn't known; set the label with POST /move");
    if (legacy.role === "done") wanted = legacy.resolution;
    else {
      role = legacy.role;
      if (!row.open) wanted = null;
    }
  } else if (has("resolution")) wanted = body.resolution;
  else if (has("duplicate_of") && duplicateOf !== null) wanted = "duplicate";
  if (wanted === "fixed" && has("duplicate_of") && duplicateOf !== null && !has("resolution")) wanted = "duplicate";
  if (wanted !== undefined && wanted !== null && !RESOLUTIONS.includes(wanted)) fail(400, "resolution must be fixed, abandoned, duplicate or null");
  if (wanted === "duplicate" && duplicateOf === null) fail(400, "a duplicate needs duplicate_of");
  const reopening = wanted === null && !row.open;
  const closing = wanted !== undefined && wanted !== null && (row.open || wanted !== row.resolution || duplicateOf !== row.duplicate_of);

  const clearing = has("mark") && body.mark === null;
  const moves = closing || reopening || (role !== null && role !== row.label_role);
  const setting = has("mark") && body.mark !== null && body.mark !== (row.mark ?? null);
  const rowAt = row.open && !row.label_closes ? (row.lane_at ?? 0) : DONE_AT;
  if (setting && (closing ? false : moves || !marksAt(rowAt))) fail(400, MARKS_WHERE);
  if (closing && crossHolds({ mark: next.mark, from: rowAt, to: DONE_AT, said: note !== null || Boolean(row.said_since_mark) })) fail(400, CROSS_HOLDS);
  if (note !== null) await writeNote(c, row, note, uid);
  const clearsOnTheWay = clearing && moves;
  const fields = (field) => has(field) && !(field === "mark" && clearsOnTheWay);
  const carried = { said: note !== null || setting, ...(clearsOnTheWay ? { mark: null } : has("mark") && body.mark !== null ? { mark: body.mark } : {}) };
  const written = await writePatch(c, rawKey, row, fields, clearsOnTheWay ? { ...next, mark: row.mark ?? null } : next, { actor: c.actor.email, now: c.now, today: spaceDay(c), agent: actorBinds(c)[0], via: viaOf(c) });
  if (written.changed.length > 0) push(c, "change", written.row, { what: written.changed, ...(written.changed.includes("due") ? { due: written.row.due ?? null } : {}) });
  if (written.changed.includes("mark")) sendMail(c, written.row, { what: "mark", to: written.row.mark ?? null });
  if (written.changed.includes("assignee")) {
    const to = written.row.assignee ?? null;
    const person = to ? await c.env.DB.prepare("SELECT username FROM people WHERE email = ?1").bind(to).first() : null;
    sendMail(c, written.row, { what: "assigned", to_email: to, to_username: person ? person.username : null });
  }
  const current = written.changed.includes("mark") ? { ...written.row, mark_auto: 0 } : written.row;
  if (closing) await closeItem(c, current, wanted, { duplicateOf, ...carried });
  else if (reopening) await reopenItem(c, current, role ?? "inbox", carried);
  else if (role !== null && role !== row.label_role) await reopenItem(c, current, role, carried);
  return issueResponse(c, row.id, 200);
}

const PARENT_RULE = "parent must name a comment on this card";

function parentAsked(body) {
  const raw = body.parent ?? body.parent_id ?? null;
  if (raw === null) return null;
  if (!Number.isSafeInteger(raw) || raw < 1) fail(400, PARENT_RULE);
  return raw;
}

async function answered(c, row, existing) {
  const people = await mentionPeople(c, [existing.body], row.project_id);
  return commentOf(existing, c, await commentFiles(c, row.id, existing.id), people);
}

async function postComment(c, rawKey) {
  const body = await readJson(c, MAX_JSON_BYTES);
  const row = await loadOwnItem(c, rawKey);
  requireUid(body.client_uid);
  const asked = parentAsked(body);
  const voice = voiceAsked(body.voice);
  const { DB } = c.env;
  const [existing, used, parent, sound] = await firstRows(DB, [
    DB.prepare(`SELECT *, ${AUTHOR_SHOWN} FROM comments WHERE client_uid = ?1`).bind(body.client_uid),
    usageQuery(c, "comments"),
    asked === null ? null : DB.prepare(`SELECT id, item_id, ${usernameSql("lower(author_email)")} AS author, ${usernameSql("?2")} AS replier FROM comments WHERE id = ?1`).bind(asked, c.actor.email.toLowerCase()),
    voice === null ? null : voiceReady(c, row, voice),
  ]);
  if (existing) {
    if (existing.author_email !== c.actor.email || existing.item_id !== row.id) fail(409, "client_uid is already used");
    return json(200, await answered(c, row, existing));
  }
  const typed = clean(body.body);
  const text = voice !== null && String(typed ?? "").trim().length === 0 ? voiceLabel(voice.ms) : typed;
  if (typeof text !== "string" || text.trim().length === 0 || !isChars(text, 0, MAX_BODY_CHARS)) {
    fail(400, `body must be 1 to ${MAX_BODY_CHARS} characters`);
  }
  if (voice !== null && !sound) fail(409, VOICE_GONE);
  if (body.internal) fail(400, PRIVATE_NOTES_GONE);
  if (asked !== null && (!parent || parent.item_id !== row.id)) fail(400, PARENT_RULE);
  await mayComment(c, row, { answers: body.answers ?? null });
  checkUsage(c, "comments", 1, used);
  await watch(c, [row]);
  let results;
  try {
    results = await DB.batch([
      ...noteStatements(c, row, body.client_uid, { body: text, parent: asked, ...(voice ? { guard: voiceGuard(c, row, voice) } : {}) }),
      ...(voice ? voiceStatements(c, row, body.client_uid, voice) : []),
      usageStatement(c, "comments", 1),
    ]);
  } catch (error) {
    if (voice !== null && noteHeldBack(error)) fail(409, VOICE_GONE);
    if (!isUniqueViolation(error)) throw error;
    const raced = await DB.prepare(`SELECT *, ${AUTHOR_SHOWN} FROM comments WHERE client_uid = ?1`).bind(body.client_uid).first();
    if (!raced || raced.author_email !== c.actor.email || raced.item_id !== row.id) fail(409, "client_uid is already used");
    return json(200, await answered(c, row, raced));
  }
  const inserted = results[0].results[0];
  const people = await mentionPeople(c, [text], row.project_id);
  const shown = commentOf(inserted, c, voice ? [{ id: sound.id, voice_ms: voice.ms }] : [], people);
  const mentions = shown.mentions.map((m) => m.username);
  push(c, "comment", row, { comment: inserted.id, parent_id: shown.parent_id, reply_to: parent ? (parent.author ?? null) : null, ...(parent ? { from: parent.replier ?? null } : {}), mentions, ...(mentions.length > 0 || parent ? { said: text.replace(/\s+/g, " ").trim().slice(0, 120) } : {}) });
  sendMail(c, row, { what: "comment", body: text });
  return json(201, shown);
}

async function commentFiles(c, itemId, commentId) {
  const { results } = await c.env.DB.prepare(
    "SELECT id, voice_ms FROM attachments WHERE item_id = ?1 AND comment_id = ?2 AND stored_at IS NOT NULL ORDER BY id",
  )
    .bind(itemId, commentId)
    .all();
  return results;
}

function checkSignature(type, head) {
  const check = FILE_SIGNATURES[type];
  if (!check || !check(head)) fail(400, `the content doesn't look like ${type}`);
}

async function streamToBucket(c, key, length, type, name, mark) {
  const fixed = new FixedLengthStream(length);
  const writer = fixed.writable.getWriter();
  const options = {
    httpMetadata: { contentType: type },
    customMetadata: mark === null ? { name } : { name, mark: String(mark) },
  };
  if (c.bodyHash) options.sha256 = c.bodyHash;
  const put = c.env.BUCKET.put(key, fixed.readable, options);
  put.catch(() => {});
  const digest = c.bodyHash ? null : new crypto.DigestStream("SHA-256");
  const digestWriter = digest ? digest.getWriter() : null;
  const pages = type === "application/pdf" ? pageCounter() : null;
  const write = async (chunk) => {
    await writer.write(chunk);
    if (digestWriter) await digestWriter.write(chunk);
    if (pages) pages.feed(chunk);
  };
  const reader = c.request.body.getReader();
  const pending = [];
  let pendingBytes = 0;
  let sniffed = !previews(type);
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > length) fail(413, "the body is longer than its Content-Length");
      if (sniffed) {
        await write(value);
        continue;
      }
      pending.push(value);
      pendingBytes += value.byteLength;
      if (pendingBytes >= SNIFF_BYTES) {
        checkSignature(type, joinChunks(pending, pendingBytes).subarray(0, SNIFF_BYTES));
        sniffed = true;
        for (const chunk of pending.splice(0)) await write(chunk);
      }
    }
    if (total !== length) fail(400, "the body is shorter than its Content-Length");
    if (!sniffed) {
      checkSignature(type, joinChunks(pending, pendingBytes));
      for (const chunk of pending.splice(0)) await write(chunk);
    }
    await writer.close();
    if (digestWriter) await digestWriter.close();
  } catch (error) {
    await reader.cancel().catch(() => {});
    await writer.abort(error).catch(() => {});
    if (digestWriter) await digestWriter.abort(error).catch(() => {});
    await put.catch(() => {});
    throw error;
  }
  try {
    await put;
  } catch (error) {
    if (/sha-?256|checksum|digest|hash/i.test(String(error && error.message))) {
      fail(400, "the body does not match X-Content-SHA256");
    }
    throw error;
  }
  const sha256 = digest ? hex(await digest.digest) : c.bodyHash;
  return pages ? { sha256, pages: pages.count() } : { sha256, pages: null };
}

function attachmentType(c, role) {
  const raw = (c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (role === "file") return fileKind(raw);
  if (!IMAGE_TYPES.has(raw)) fail(400, `a ${role} must be a WebP, PNG or JPEG image, not ${raw || "a file with no type"}`);
  return raw;
}

async function storeReserved(c, reserved, made, length) {
  const { sha256, pages } = await storeStream(c, reserved, made, length);
  if (pages) {
    await c.env.DB.prepare("UPDATE attachments SET pages = ?2 WHERE id = ?1").bind(reserved.id, pages).run();
    reserved.pages = pages;
  }
  return sha256;
}

async function storeStream(c, reserved, made, length) {
  try {
    return await streamToBucket(c, reserved.r2_key, length, reserved.type, reserved.name, reserved.mark);
  } catch (error) {
    if (made) {
      await c.env.DB.prepare("DELETE FROM attachments WHERE id = ?1 AND stored_at IS NULL").bind(reserved.id).run().catch(() => {});
    }
    throw error;
  }
}

function attachmentAsk(c, row) {
  const params = c.url.searchParams;
  const role = params.get("role") || "file";
  if (!ATTACHMENT_ROLES.includes(role)) fail(400, "role must be screenshot, page, region or file");
  const markText = params.get("mark");
  let mark = null;
  if (role === "region") {
    const marks = parseJson(row.marks_json, []);
    mark = markText !== null && /^\d{1,2}$/.test(markText) ? Number(markText) : -1;
    if (mark < 0 || mark >= marks.length) fail(400, "a region needs mark, the index of one of the card's marks");
  } else if (markText !== null && markText !== "") {
    fail(400, "only a region carries a mark");
  }
  const name = (params.get("name") || "").trim();
  if (!isText(name, 1, 200) || /[\u0000-\u001f\u007f/\\]/.test(name)) fail(400, "name must be 1 to 200 characters, no slashes");
  return { role, mark, name, type: attachmentType(c, role) };
}

function fileLength(c, row) {
  const declared = c.request.headers.get("content-length");
  if (declared === null || !/^\d{1,12}$/.test(declared)) fail(400, "Content-Length is required");
  const length = Number(declared);
  if (length > MAX_FILE_BYTES) fail(413, "a file may be at most 20 MB");
  if (length === 0 || !c.request.body) fail(400, "the file is empty");
  if (row.attachment_count >= MAX_FILES_PER_ITEM) fail(409, `a card holds at most ${MAX_FILES_PER_ITEM} files`);
  return length;
}

function reserveAttachment(c, row, uid, f) {
  return c.env.DB.prepare(
    `INSERT INTO attachments (item_id, client_uid, comment_id, internal, role, name, type, bytes, sha256, r2_key,
       actor_email, created_at, mark)
     VALUES (?1, ?2, ?3, 0, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
     ON CONFLICT (client_uid) DO NOTHING
     RETURNING *`,
  )
    .bind(row.id, uid, f.commentId, f.role, f.name, f.type, f.length, f.sha256, `issues/${row.id}/${uid}`, f.actor, f.createdAt, f.mark)
    .first();
}

async function putAttachment(c, rawKey, rawUid) {
  const commented = Boolean(c.url.searchParams.get("comment"));
  const heldFor = c.url.searchParams.get("for");
  const held = heldFor === "turn" || heldFor === "voice";
  if (held && commented) fail(400, "a file held for a comment names no comment yet");
  const row = commented || held ? await loadOwnItem(c, rawKey) : await loadItem(c, rawKey);
  if (heldFor === "turn") mayHold(c, row);
  else if (heldFor === "voice") await mayComment(c, row, {});
  else if (!commented) requireEditorOf(c, row);
  const uid = requireUid(decodeURIComponentSafe(rawUid));
  const { DB } = c.env;
  const settled = async (found) => {
    const same =
      found.item_id === row.id && found.actor_email === c.actor.email && (!c.bodyHash || found.sha256 === c.bodyHash || !found.stored_at);
    if (same && !found.stored_at && !(held && found.stored_token)) return found;
    if (c.request.body) await c.request.body.cancel().catch(() => {});
    if (!same) fail(409, "client_uid is already used");
    return json(200, attachmentOf(found));
  };
  const byUid = DB.prepare("SELECT * FROM attachments WHERE client_uid = ?1").bind(uid);
  const params = c.url.searchParams;
  const commentParam = params.get("comment");
  const [found, comment, used] = await firstRows(DB, [
    byUid,
    commentParam
      ? DB.prepare("SELECT id, author_email FROM comments WHERE id = ?1 AND item_id = ?2").bind(
          Number(commentParam) || 0,
          row.id,
        )
      : null,
    usageQuery(c, "bytes"),
  ]);
  let reserved = found;
  let made = false;
  if (reserved) {
    reserved = await settled(reserved);
    if (reserved instanceof Response) return reserved;
  }
  const ask = attachmentAsk(c, row);
  let commentId = null;
  if (commentParam) {
    if (!comment || (!owns(c, row) && comment.author_email !== c.actor.email)) {
      fail(404, "no such comment on this card");
    }
    commentId = comment.id;
  }
  const length = fileLength(c, row);
  if (heldFor === "voice") voiceFile(ask.type, length);
  checkUsage(c, "bytes", length, used);
  if (!reserved) {
    reserved = await reserveAttachment(c, row, uid, { ...ask, commentId, length, sha256: c.bodyHash || "", actor: c.actor.email, createdAt: c.now });
    made = Boolean(reserved);
    if (!reserved) {
      const raced = await settled(await byUid.first());
      if (raced instanceof Response) return raced;
      reserved = raced;
    }
  }
  if (reserved.bytes !== length) fail(400, "Content-Length differs from the first attempt with this client_uid");
  const sha256 = await storeReserved(c, reserved, made, length);
  const token = crypto.randomUUID();
  const mine = "EXISTS (SELECT 1 FROM attachments WHERE id = ?1 AND stored_token = ?2)";
  if (held) {
    await DB.batch([
      DB.prepare("UPDATE attachments SET stored_token = ?2, sha256 = ?3 WHERE id = ?1 AND stored_at IS NULL").bind(reserved.id, token, sha256),
      DB.prepare(
        `INSERT INTO usage (actor_email, day, bytes) SELECT ?3, ?4, ?5 WHERE ${mine}
         ON CONFLICT (actor_email, day) DO UPDATE SET bytes = bytes + excluded.bytes`,
      ).bind(reserved.id, token, c.actor.email, today(c.now), length),
    ]);
    return json(201, attachmentOf({ ...reserved, sha256 }));
  }
  await watchByHand(c, row);
  const results = await DB.batch([
    DB.prepare("UPDATE attachments SET stored_at = ?3, stored_token = ?2, sha256 = ?4 WHERE id = ?1 AND stored_at IS NULL RETURNING id").bind(
      reserved.id,
      token,
      c.now,
      sha256,
    ),
    readStatement(c, row.id),
    DB.prepare(
      `UPDATE items SET attachment_count = attachment_count + 1,
         public_attachment_count = public_attachment_count + 1,
         activity_at = ?4, updated_at = ?4, public_activity_at = ?4
       WHERE id = ?3 AND ${mine}`,
    ).bind(reserved.id, token, row.id, c.now),
    DB.prepare(
      `${EVENT_INSERT}
       SELECT ?3, ?4, 'attachment', ?5, 0, ?6, ?7, ?8 WHERE ${mine}`,
    ).bind(
      reserved.id,
      token,
      row.id,
      c.actor.email,
      JSON.stringify({
        attachment_id: reserved.id,
        name: reserved.name,
        role: reserved.role,
        mark: reserved.mark,
        comment_id: reserved.comment_id,
      }),
      c.now,
      ...actorBinds(c),
    ),
    DB.prepare(
      `INSERT INTO usage (actor_email, day, bytes) SELECT ?3, ?4, ?5 WHERE ${mine}
       ON CONFLICT (actor_email, day) DO UPDATE SET bytes = bytes + excluded.bytes`,
    ).bind(reserved.id, token, c.actor.email, today(c.now), length),
  ]);
  const stored = results[0].results.length === 1;
  if (stored) push(c, "attachment", row);
  return json(stored ? 201 : 200, attachmentOf({ ...reserved, sha256 }));
}

async function fileRow(c, rawId) {
  requireEmptyBody(c);
  const row = await c.env.DB.prepare(
    `SELECT a.*, i.project_id, i.reporter_email,
       EXISTS (SELECT 1 FROM items d WHERE d.duplicate_of = i.id AND d.reporter_email = ?2) AS follows
     FROM attachments a JOIN items i ON i.id = a.item_id
     WHERE a.id = ?1 AND a.stored_at IS NOT NULL`,
  )
    .bind(Number(rawId), c.actor?.email ?? null)
    .first();
  if (!row || !inScope(c, row)) fail(404, "no such file");
  return row;
}

async function getFile(c, rawId) {
  const row = await fileRow(c, rawId);
  const response = await served(c.env.BUCKET, row, c.request, downloadHeaders(row));
  if (!response) fail(404, "no such file");
  return response;
}

async function getFrame(c, rawId) {
  const row = await fileRow(c, rawId);
  if (!row.frame) fail(404, "no such frame");
  const frame = frameOf(row);
  const { "x-content-sha256": _, ...headers } = downloadHeaders(frame);
  const response = await served(c.env.BUCKET, frame, c.request, headers);
  if (!response) fail(404, "no such frame");
  return response;
}

async function putFrame(c, rawId) {
  const { DB, BUCKET } = c.env;
  const stop = async (status, message) => {
    if (c.request.body) await c.request.body.cancel().catch(() => {});
    fail(status, message);
  };
  const row = await DB.prepare(
    `SELECT a.*, i.kind, i.title, i.project_id FROM attachments a JOIN items i ON i.id = a.item_id
     WHERE a.id = ?1 AND (a.stored_at IS NOT NULL OR (a.stored_token IS NOT NULL AND a.actor_email = ?2))`,
  )
    .bind(Number(rawId), c.actor.email)
    .first();
  if (!row || !inScope(c, row)) await stop(404, "no such file");
  if (row.actor_email !== c.actor.email) requireEditorOf(c, row);
  if (!isVideo(row.type)) await stop(400, "only a video has a frame");
  if (row.frame) {
    if (c.request.body) await c.request.body.cancel().catch(() => {});
    return json(200, attachmentOf(row));
  }
  const length = Number(c.request.headers.get("content-length") ?? NaN);
  if (!Number.isInteger(length) || length < 1) await stop(400, "Content-Length is required");
  if (length > MAX_FRAME_BYTES) await stop(413, "a frame may be at most 128 KB");
  const seconds = c.url.searchParams.get("seconds");
  if (seconds !== null && !/^[1-9]\d{0,5}$/.test(seconds)) await stop(400, "seconds must be a whole number from 1");
  const bytes = new Uint8Array(await c.request.arrayBuffer());
  if (c.signed && (await sha256Hex(bytes)) !== c.bodyHash) fail(401, "the body does not match X-Content-SHA256");
  if (bytes.length !== length || !isFrame(bytes)) fail(400, "a frame must be a JPEG of at most 1024 pixels a side");
  const frame = frameOf(row);
  const put = await BUCKET.put(frame.r2_key, bytes, { httpMetadata: { contentType: frame.type }, onlyIf: { etagDoesNotMatch: "*" } });
  const kept = put ?? (await BUCKET.head(frame.r2_key));
  if (!kept) fail(409, "the frame was not stored; try again");
  const [first, , left] = await DB.batch([
    DB.prepare("UPDATE attachments SET frame = ?2, seconds = ?3 WHERE id = ?1 AND frame IS NULL RETURNING id").bind(row.id, kept.size, seconds === null ? null : Number(seconds)),
    DB.prepare("UPDATE items SET updated_at = max(updated_at, ?2) WHERE id = ?1 AND changes() > 0").bind(row.item_id, c.now),
    DB.prepare("SELECT * FROM attachments WHERE id = ?1").bind(row.id),
  ]);
  const now = left.results[0];
  if (!now) {
    await BUCKET.delete(frame.r2_key);
    fail(404, "no such file");
  }
  const made = first.results.length === 1;
  if (made && row.stored_at) push(c, "change", { ...row, id: row.item_id }, { what: ["frame"] });
  return json(made ? 201 : 200, attachmentOf(now));
}

async function linkSig(env, kind, id, viewer, until) {
  return (await codeHash(env, `${kind}:${id}:${viewer}:${until}`)).slice(0, 32);
}

async function mediaPath(env, id, viewer, until) {
  return `/_p99/media/${id}/${viewer}/${until}/${await linkSig(env, "media", id, viewer, until)}`;
}

async function framePath(env, id, viewer, until) {
  return `/_p99/media/frame/${id}/${viewer}/${until}/${await linkSig(env, "frame", id, viewer, until)}`;
}

async function mediaValue(env, viewer, until) {
  return `${until + MEDIA_COOKIE_EXTRA}.${await linkSig(env, "media-session", 0, viewer, until + MEDIA_COOKIE_EXTRA)}`;
}

async function mediaCookie(env, viewer, until, now) {
  const life = until + MEDIA_COOKIE_EXTRA - Math.floor(Date.parse(now) / 1000);
  const value = await mediaValue(env, viewer, until);
  return `p99-media-${viewer}=${value}; Max-Age=${life}; Path=/_p99/media/; HttpOnly; Secure; SameSite=Strict`;
}

async function mediaSession(env, request, viewer) {
  const name = `p99-media-${viewer}`;
  const given = new URL(request.url).searchParams.get("s");
  const held = (request.headers.get("cookie") || "").split(";").map((part) => {
    const at = part.indexOf("=");
    return at < 0 || part.slice(0, at).trim() !== name ? null : part.slice(at + 1).trim();
  });
  for (const value of [given, ...held]) {
    if (!value) continue;
    const m = /^(\d{10,12})\.([0-9a-f]{32})$/.exec(value);
    if (m && Number(m[1]) * 1000 >= Date.now() && same(m[2], await linkSig(env, "media-session", 0, viewer, m[1]))) return true;
  }
  return false;
}

async function viewPath(env, id, viewer, until) {
  return `/_p99/view/${id}/${viewer}/${until}/${await linkSig(env, "view", id, viewer, until)}`;
}

function itemRead(id, email) {
  return `SELECT i.project_id, i.reporter_email,
       EXISTS (SELECT 1 FROM items d WHERE d.duplicate_of = i.id AND lower(d.reporter_email) = ${email}) AS follows
     FROM items i WHERE i.id = ${id}`;
}

async function viewerReads(env, id, viewer) {
  const { DB } = env;
  const file = DB.prepare("SELECT * FROM attachments WHERE id = ?1 AND stored_at IS NOT NULL").bind(id);
  if (viewer === 0) {
    const row = await file.first();
    return { row, allowed: Boolean(row) };
  }
  const [batched, dir] = await Promise.all([
    DB.batch([
      file,
      DB.prepare(
        `SELECT * FROM codes WHERE revoked_at IS NULL
           AND email IN (SELECT email FROM codes WHERE id = ?1 AND revoked_at IS NULL UNION SELECT lower(email) FROM codes WHERE id = ?1 AND revoked_at IS NULL)`,
      ).bind(viewer),
      DB.prepare(itemRead("(SELECT item_id FROM attachments WHERE id = ?1 AND stored_at IS NOT NULL)", "(SELECT lower(email) FROM codes WHERE id = ?2 AND revoked_at IS NULL)")).bind(id, viewer),
    ]),
    loadDirectory(env),
  ]);
  const [row, codes, item] = [batched[0].results[0] ?? null, batched[1].results, batched[2].results[0] ?? null];
  const held = codes.find((code) => code.id === viewer);
  if (!row || !held) return { row, allowed: false };
  return { row, allowed: fileReach(env, String(held.email).toLowerCase(), codes, item, row, dir) };
}

async function personReads(env, email, row) {
  const { DB } = env;
  const [[{ results: codes }, { results: items }], dir] = await Promise.all([
    DB.batch([
      DB.prepare("SELECT * FROM codes WHERE revoked_at IS NULL AND lower(email) = ?1").bind(email),
      DB.prepare(itemRead("?1", "?2")).bind(row.item_id, email),
    ]),
    loadDirectory(env),
  ]);
  return fileReach(env, email, codes, items[0] ?? null, row, dir);
}

function fileReach(env, email, codes, item, row, dir) {
  const boss = managersOf(env).includes(email);
  if ((codes.length === 0 && !boss) || !item) return false;
  const reach = boss ? EVERYWHERE : unionReach(codes, dir);
  return reachesItem(reach, item);
}

async function signedFile(env, pattern, kind, path, request = null) {
  const m = pattern.exec(path);
  if (!m) fail(404, "no such file");
  const [, id, viewer, until, sig] = m;
  if (Number(until) * 1000 < Date.now() || !same(sig, await linkSig(env, kind, id, viewer, until))) fail(404, "no such file");
  if (request && (Number(viewer) === 0 || !(await mediaSession(env, request, Number(viewer))))) fail(403, MEDIA_REFUSED);
  const { row, allowed } = await viewerReads(env, Number(id), Number(viewer));
  if (!row) fail(404, "no such file");
  if (!allowed) fail(request ? 403 : 404, request ? MEDIA_REFUSED : "no such file");
  return row;
}

async function getView(c, rawId) {
  const row = await fileRow(c, rawId);
  if (!viewable(row.type)) fail(400, "only HTML pages and PDFs open in the viewer");
  return json(200, { id: row.id, name: row.name, type: row.type, url: c.url.origin + (await viewPath(c.env, row.id, c.code ? c.code.id : 0, expiry(c.now))) });
}

const SIGNED_VIEW = {
  pattern: VIEW_PATH,
  kind: "view",
  session: false,
  ok: viewable,
  headers: (row, request, env) => ({
    "content-type": row.type === "text/html" ? "text/html; charset=utf-8" : row.type,
    "content-disposition": contentDisposition(row.name).replace(/^attachment/, "inline"),
    "x-content-type-options": "nosniff",
    "content-security-policy": sealFor(doorUrl(env)),
    "referrer-policy": "no-referrer",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "cache-control": "private, max-age=3600",
  }),
};

function sharedWith(request, env) {
  if (!new URL(request.url).searchParams.has("s")) return { "cross-origin-resource-policy": "same-origin" };
  const door = doorUrl(env);
  return { "cross-origin-resource-policy": "cross-origin", ...(door ? { "access-control-allow-origin": door, vary: "origin" } : {}) };
}

const SIGNED_MEDIA = {
  pattern: MEDIA_PATH,
  kind: "media",
  session: true,
  ok: playable,
  headers: (row, request, env) => ({
    "content-type": row.type,
    "content-disposition": "inline",
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    ...sharedWith(request, env),
    "referrer-policy": "no-referrer",
    "cache-control": "private, no-store",
  }),
};

const SIGNED_FRAME = {
  ...SIGNED_MEDIA,
  pattern: FRAME_PATH,
  kind: "frame",
  ok: isVideo,
  file: (row) => (row.frame ? frameOf(row) : fail(404, "no such frame")),
  headers: (row, request, env) => ({ ...SIGNED_MEDIA.headers(row, request, env), "cache-control": "private, max-age=3600" }),
};

async function serveSigned(request, env, path, { pattern, kind, session, ok, file = (row) => row, headers }) {
  if (request.method !== "GET" && request.method !== "HEAD") fail(404, "no such route");
  const row = await signedFile(env, pattern, kind, path, session ? request : null);
  if (!ok(row.type)) fail(404, "no such file");
  const shown = file(row);
  const response = await served(env.BUCKET, shown, request, headers(shown, request, env));
  if (!response) fail(404, "no such file");
  return request.method === "HEAD" ? new Response(null, response) : response;
}

const SITES_GONE = "sites and the widget were removed in 5.0; cards are filed into a project from the app, the web board and the CLI";

async function sitesGone(c) {
  if (c.request.body) await c.request.body.cancel().catch(() => {});
  fail(410, SITES_GONE, "gone");
}

const TODAY_GONE = "the daily usage meter was removed; when Cloudflare refuses a space for its daily limit, P99 says so";

async function todayGone(c) {
  if (c.request.body) await c.request.body.cancel().catch(() => {});
  fail(410, TODAY_GONE, "gone");
}

async function listCodes(c) {
  requireEmptyBody(c);
  const { results } = await c.env.DB.prepare("SELECT * FROM codes ORDER BY id DESC").all();
  return json(200, { codes: results.map((r) => ({ ...codeOf(r, c.dir), resend: Boolean(r.sealed_code) && !r.last_used_at && !r.revoked_at })) });
}

async function postCode(c, given) {
  const body = given ?? await readJson(c, MAX_JSON_BYTES);
  const uid = body.client_uid ?? null;
  if (uid !== null) requireUid(uid);
  const { DB } = c.env;
  const minted = async () => {
    const row = await DB.prepare("SELECT * FROM codes WHERE client_uid = ?1").bind(uid).first();
    if (row && row.created_by !== c.actor.email) fail(409, "client_uid is already used");
    return row && json(200, { code: codeOf(row, c.dir) });
  };
  if (uid !== null) {
    const done = await minted();
    if (done) return done;
  }
  const name = clean(body.name);
  if (!isText(name, 1, 200) || name.trim().length === 0) fail(400, "name must be 1 to 200 characters");
  if (!isEmail(body.email)) fail(400, "email must be an e-mail address");
  if (placeholder(body.email)) fail(400, UNKNOWN_REFUSED);
  const grant = codeGrant(c, body);
  const role = roleFromBody(body);
  const wantsTotp = body.totp ?? false;
  if (typeof wantsTotp !== "boolean") fail(400, "totp must be a boolean");
  const wantsMail = body.mail ?? true;
  if (typeof wantsMail !== "boolean") fail(400, "mail must be a boolean");
  const totp = wantsTotp ? await newTotp(c.env) : null;
  const secret = newSecret();
  const hash = await codeHash(c.env, secret);
  const sealed = await sealCode(c.env, secret);
  let row;
  try {
    row = await DB.prepare(
      `INSERT INTO codes (hash, hint, name, email, manager, role, created_at, created_by, client_uid, totp_secret, sealed_code, grant_json)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
       RETURNING *`,
    )
      .bind(hash, secret.slice(-4), name.trim(), body.email.toLowerCase(), role === "owner" ? 1 : 0, role, c.now, c.actor.email, uid, totp && totp.sealed, sealed, storedGrant(grant))
      .first();
  } catch (error) {
    if (uid === null || !isUniqueViolation(error)) throw error;
    const raced = await minted();
    if (!raced) throw error;
    return raced;
  }
  codeCache.delete(hash);
  await peopleOf(DB, [row], c.now);
  const sent = wantsMail ? await mailLink(c, row, secret, { totpKey: totp && totp.key }) : null;
  const board = inviteLink(c.env, secret);
  return json(201, {
    code: codeOf(row, c.dir),
    secret,
    ...(board ? { board } : {}),
    ...(totp ? { totp_key: totp.key } : {}),
    ...(sent ? sent : {}),
  });
}

const TEAM_PERSON = "only a person changes who is in the space";
const INVITE_FIELDS = new Set(["name", "email", "role", "grant", "client_uid"]);

function teamOwner(c) {
  if (!c.actor || c.actor.agent) fail(403, TEAM_PERSON);
  requireManager(c);
}

async function teamCode(c, rawId) {
  const row = await c.env.DB.prepare("SELECT * FROM codes WHERE id = ?1 AND revoked_at IS NULL").bind(Number(rawId)).first();
  if (!row || !manages(ownReach(c), grantOf(row, c.dir))) fail(404, CODE_GONE);
  return row;
}

async function told(response, keep) {
  const body = await response.json();
  const out = {};
  for (const k of keep) if (body[k] !== undefined) out[k] = body[k];
  return json(response.status, out);
}

async function teamInvite(c) {
  teamOwner(c);
  const body = await readJson(c, MAX_JSON_BYTES);
  const other = Object.keys(body).filter((k) => !INVITE_FIELDS.has(k));
  if (other.length > 0) fail(400, `an invite takes name, email, role and grant, not ${other.join(", ")}`);
  if (body.grant === undefined || body.grant === null) fail(400, 'grant must be {"space":true} or {"projects":[name, …]}');
  const grant = grantFromBody(body.grant, c, fail);
  if (!parked(grant) && !within(ownReach(c), grant)) fail(403, NOT_YOURS);
  return told(await postCode(c, { ...body, mail: true, totp: false }), ["code", "mail"]);
}

async function teamResend(c, rawId) {
  teamOwner(c);
  requireEmptyBody(c);
  const row = await teamCode(c, rawId);
  const secret = row.sealed_code ? await openCode(c.env, row.sealed_code) : null;
  if (!secret) fail(409, "this invite can't be sent again; send a new link instead");
  const sent = await mailLink(c, row, secret, { totpKey: null });
  return json(200, { code: codeOf(row, c.dir), mail: sent.mail });
}

async function teamRelink(c, rawId) {
  teamOwner(c);
  await teamCode(c, rawId);
  return told(await relinkCode(c, rawId, { mail: true }), ["code", "mail", "revoked"]);
}

async function teamStays(c, row) {
  if (c.code && c.code.id === row.id) fail(403, "nobody revokes their own code; another Owner can");
  if (roleOf(row) !== "owner" || managersOf(c.env).length > 0) return;
  const left = await c.env.DB.prepare("SELECT count(*) AS n FROM codes WHERE id != ?1 AND revoked_at IS NULL AND role = 'owner'").bind(row.id).first();
  if (!left || left.n === 0) fail(409, LAST_OWNER);
}

async function teamRevoke(c, rawId) {
  teamOwner(c);
  await teamStays(c, await teamCode(c, rawId));
  return revokeCode(c, rawId);
}

async function teamDrop(c, rawId) {
  teamOwner(c);
  requireEmptyBody(c);
  const row = await teamCode(c, rawId);
  if (row.last_used_at) fail(409, "this person has signed in; revoke the code instead");
  await teamStays(c, row);
  await revokeCode(c, rawId);
  return deleteCode(c, rawId);
}

function codeGrant(c, body) {
  if (body.hosts !== undefined && body.hosts !== null) fail(400, 'hosts are gone; grant must be {"space":true} or {"projects":[name, …]}');
  if (body.grant === undefined || body.grant === null) fail(400, 'grant must be {"space":true} or {"projects":[name, …]}');
  const grant = grantFromBody(body.grant, c, fail);
  if (parked(grant)) fail(400, "a new code needs the space or a project");
  return grant;
}

async function renamePerson(c) {
  const body = await readJson(c, MAX_JSON_BYTES);
  const from = typeof body.from === "string" ? body.from.trim().toLowerCase() : "";
  const to = typeof body.to === "string" ? body.to.trim().toLowerCase() : "";
  if (!isEmail(from) || !isEmail(to)) fail(400, "from and to must be e-mail addresses");
  if (from === to) fail(400, "from and to are the same e-mail");
  const { DB } = c.env;
  const run = (sql) => DB.prepare(sql).bind(from, to);
  const named = "COALESCE((SELECT k.name FROM codes k WHERE lower(k.email) = ?2 AND k.name <> '' ORDER BY k.revoked_at IS NOT NULL, k.id DESC LIMIT 1), ?2)";
  const placeholderNames = from === UNKNOWN.email
    ? [run(`UPDATE items SET reporter_name = ${named} WHERE reporter_email = ?1`), run(`UPDATE comments SET author_name = ${named} WHERE author_email = ?1`)]
    : [];
  const results = (await DB.batch([
    ...placeholderNames,
    run("UPDATE items SET reporter_email = ?2 WHERE reporter_email = ?1 RETURNING 1"),
    run("UPDATE items SET assignee = ?2 WHERE assignee = ?1 RETURNING 1"),
    run("UPDATE comments SET author_email = ?2 WHERE author_email = ?1 RETURNING 1"),
    run("UPDATE events SET actor_email = ?2 WHERE actor_email = ?1 RETURNING 1"),
    run("UPDATE attachments SET actor_email = ?2 WHERE actor_email = ?1 RETURNING 1"),
    run("UPDATE codes SET email = ?2 WHERE email = ?1 RETURNING 1"),
    run("UPDATE codes SET created_by = ?2 WHERE created_by = ?1"),
    run("UPDATE OR IGNORE reads SET actor_email = ?2 WHERE actor_email = ?1"),
    run("DELETE FROM reads WHERE actor_email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE usage SET actor_email = ?2 WHERE actor_email = ?1"),
    run("DELETE FROM usage WHERE actor_email = ?1 AND ?2 = ?2"),
    run(`UPDATE OR IGNORE people SET email = ?2 WHERE email = ?1 AND ?1 <> '${UNKNOWN.email}'`),
    run("DELETE FROM people WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE reactions SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM reactions WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE pins SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM pins WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE seen SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM seen WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE mentions SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM mentions WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE turns SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM turns WHERE email = ?1 AND ?2 = ?2"),
    run("UPDATE OR IGNORE talks SET email = ?2 WHERE email = ?1"),
    run("DELETE FROM talks WHERE email = ?1 AND ?2 = ?2"),
    run(RENAME_PEOPLE_SQL),
  ])).slice(placeholderNames.length);
  forgetCodes();
  const n = (i) => results[i].results.length;
  return json(200, { from, to, items: n(0), assigned: n(1), comments: n(2), events: n(3), attachments: n(4), codes: n(5) });
}

async function postCodeTotp(c, rawId) {
  requireEmptyBody(c);
  const wantsMail = c.url.searchParams.get("mail") === "1";
  const totp = await newTotp(c.env);
  const { DB } = c.env;
  const [updated] = await DB.batch([
    DB.prepare("UPDATE codes SET totp_secret = ?2, totp_step = 0, totp_fails = 0 WHERE id = ?1 AND revoked_at IS NULL RETURNING *").bind(
      Number(rawId),
      totp.sealed,
    ),
    DB.prepare("DELETE FROM code_devices WHERE code_id = ?1").bind(Number(rawId)),
    DB.prepare("DELETE FROM app_sessions WHERE code_id = ?1").bind(Number(rawId)),
    endOfCode(DB, Number(rawId), c.now),
  ]);
  const row = updated.results[0];
  forgetCodes();
  if (!row) fail(404, "no such code, or it is revoked");
  const mail = wantsMail ? await mailTotp(c, row, totp.key) : null;
  return json(200, { code: codeOf(row, c.dir), totp_key: totp.key, ...(mail ? { mail } : {}) });
}

async function revokeCode(c, rawId) {
  requireEmptyBody(c);
  const row = await c.env.DB.prepare(
    "UPDATE codes SET revoked_at = COALESCE(revoked_at, ?2) WHERE id = ?1 RETURNING *",
  )
    .bind(Number(rawId), c.now)
    .first();
  forgetCodes();
  if (!row) fail(404, "no such code");
  await codesRevoked(c.env);
  c.ctx.waitUntil(leaveProfiles(c.env, row.email));
  return json(200, codeOf(row, c.dir));
}

async function backupStatus(c) {
  requireEmptyBody(c);
  requireManager(c);
  const { results } = await c.env.DB.prepare("SELECT * FROM backup_runs ORDER BY date DESC LIMIT 8").all();
  const view = (run) =>
    run && {
      date: run.date,
      started_at: run.started_at,
      finished_at: run.finished_at,
      pages: run.pages,
      rows: parseJson(run.rows_json, {}),
    };
  return json(200, {
    last: view(results.find((r) => r.finished_at !== null)) || null,
    running: view(results.find((r) => r.finished_at === null)) || null,
  });
}

const IMPORT_TYPES = ["item", "comment", "attachment", "event", "landing", "read", "manager"];

function importProject(c) {
  if (c.keyId !== "p99") fail(403, "only the space's key imports");
  const projectName = c.url.searchParams.get("project");
  if (!projectName) fail(400, "project must name a project; cards are imported into a project");
  const project = projectNamed(c.dir, projectName.trim());
  if (!project) fail(400, "project must name a project; p99 projects add makes one");
  return { project_id: project.id, label: `project ${project.name}` };
}

function importOwns(scope, row) {
  return row.project_id === scope.project_id;
}

function importStamp(value, what) {
  const ms = typeof value === "string" && value.length <= 64 ? Date.parse(value) : NaN;
  if (!Number.isFinite(ms)) fail(400, `${what} must be a date and time`);
  return new Date(ms).toISOString();
}

function optionalStamp(value, what) {
  return value === undefined || value === null ? null : importStamp(value, what);
}

function importRef(value, what = "item") {
  const id = typeof value === "string" || typeof value === "number" ? parseKey(value) : null;
  if (id === null) fail(400, `${what} must be a key such as BUG-3`);
  return id;
}

function importUid(value) {
  requireUid(value, "uid");
  return value;
}

function importEmail(value, what) {
  if (!isEmail(value)) fail(400, `${what} must be an e-mail address`);
  return value.trim().toLowerCase();
}

function importFlag(value, what) {
  if (value === undefined || value === null) return false;
  if (typeof value !== "boolean") fail(400, `${what} must be a boolean`);
  return value;
}

function importVia(value, agent, what) {
  if (value !== undefined && value !== null && typeof value !== "string") fail(400, `${what} must be a string`);
  return agent ? actorVia(value) : null;
}

function importPerson(value, what) {
  if (value === undefined || value === null) return { email: UNKNOWN.email, name: UNKNOWN.name, agent: false, via: null, manager: false };
  if (!isObject(value)) fail(400, `${what} must be an object with an email`);
  const email = knownOrUnknown(value.email, isEmail);
  if (email === UNKNOWN.email) value = { ...value, name: UNKNOWN.name, manager: false };
  const name = value.name ?? "";
  if (!isText(name, 0, 200)) fail(400, `${what}.name must be at most 200 characters`);
  const agent = importFlag(value.agent, `${what}.agent`);
  return {
    email,
    name: name.trim() || email,
    agent,
    via: importVia(value.via, agent, `${what}.via`),
    manager: importFlag(value.manager, `${what}.manager`),
  };
}

function importPage(page) {
  if (pageless(page)) return { url: "", path: "", title: "" };
  if (!isObject(page)) fail(400, "page must be an object");
  if (!page.url) fail(400, "a page needs its url");
  let path = page.path;
  if (path === undefined || path === null) {
    try {
      path = page.url ? new URL(page.url).pathname : "/";
    } catch {
      path = "/";
    }
  }
  const valid = validPage({ url: page.url, path, title: page.title ?? "" });
  if (!valid) fail(400, "page must have an http(s) url, a path starting with / and a title of at most 300 characters");
  return valid;
}

function importItem(r) {
  const match = typeof r.key === "string" ? /^([A-Za-z]{1,10})-(\d{1,15})$/.exec(r.key.trim()) : null;
  const id = match ? Number(match[2]) : 0;
  if (!match || !Number.isSafeInteger(id) || id < 1) fail(400, "key must be a key such as BUG-3");
  if (!KIND_PREFIXES[r.kind]) fail(400, KIND_RULE);
  if (kindOfPrefix(match[1]) !== r.kind) fail(400, `a ${r.kind} is keyed ${KIND_PREFIXES[r.kind]}-<number>`);
  const lane = r.lane === undefined || r.lane === null ? null : LANES.indexOf(r.lane);
  if (lane === -1) fail(400, `lane must be one of ${LANES.join(", ")}`);
  const asked = statusOf(r.status ?? (lane === null ? "inbox" : lane === DONE_AT ? "done" : lane === 0 ? "inbox" : "doing"), r.resolution ?? null);
  if (!asked) fail(400, "status isn't known");
  const role = lane === null ? asked.role : lane === DONE_AT ? "done" : lane === 0 ? "inbox" : "doing";
  const resolution = role === "done" ? (asked.resolution ?? (r.duplicate_of ? "duplicate" : "fixed")) : null;
  const title = validTitle(r.title);
  if (title === null) fail(400, `title must be 1 to ${MAX_TITLE_CHARS} characters`);
  const body = clean(r.body ?? "");
  if (!isChars(body, 0, MAX_BODY_CHARS)) fail(400, `body must be at most ${MAX_BODY_CHARS} characters`);
  const context = r.context ?? {};
  if (!isObject(context)) fail(400, "context must be an object");
  const contextJson = JSON.stringify(context);
  if (utf8Bytes(contextJson) > MAX_CONTEXT_BYTES) fail(413, "context is larger than 64 KB");
  const marks = validMarks(r.marks);
  if (marks === null) fail(400, `marks must be at most ${MAX_MARKS} marks with rect, viewport and elements`);
  const createdAt = importStamp(r.created_at, "created_at");
  const updatedAt = optionalStamp(r.updated_at, "updated_at") ?? createdAt;
  const open = role !== "done";
  return {
    type: "item",
    ref: keyOf(r.kind, id),
    id,
    kind: r.kind,
    role,
    lane,
    resolution,
    open,
    title,
    body,
    reporter: importPerson(r.reporter, "reporter"),
    assignee: r.assignee === undefined || r.assignee === null || (typeof r.assignee === "string" && r.assignee.trim() === "") ? null : knownOrUnknown(r.assignee, isEmail),
    page: importPage(r.page),
    contextJson,
    marksJson: JSON.stringify(marks),
    createdAt,
    updatedAt,
    closedAt: open ? null : (optionalStamp(r.closed_at, "closed_at") ?? updatedAt),
    duplicateOf: r.duplicate_of === undefined || r.duplicate_of === null ? null : importRef(r.duplicate_of, "duplicate_of"),
  };
}

function importRecord(r) {
  if (!isObject(r) || !IMPORT_TYPES.includes(r.type)) fail(400, `type must be one of ${IMPORT_TYPES.join(", ")}`);
  if (r.type === "item") return importItem(r);
  if (r.type === "manager") {
    const email = importEmail(r.email, "email");
    return { type: "manager", ref: email, email };
  }
  const item = importRef(r.item);
  if (r.internal && (r.type === "comment" || r.type === "attachment")) fail(400, PRIVATE_NOTES_GONE);
  if (r.type === "comment") {
    const uid = importUid(r.uid);
    const body = clean(r.body);
    if (typeof body !== "string" || body.trim().length === 0 || !isChars(body, 0, MAX_BODY_CHARS)) {
      fail(400, `body must be 1 to ${MAX_BODY_CHARS} characters`);
    }
    return {
      type: "comment",
      ref: uid,
      item,
      uid,
      author: importPerson(r.author, "author"),
      body,
      createdAt: importStamp(r.created_at, "created_at"),
    };
  }
  if (r.type === "attachment") {
    const uid = importUid(r.uid);
    const comment = r.comment === undefined || r.comment === null ? null : importUid(r.comment);
    return { type: "attachment", ref: uid, item, uid, comment };
  }
  if (r.type === "event") {
    if (typeof r.kind !== "string" || !/^[a-z][a-z_]{0,39}$/.test(r.kind)) {
      fail(400, "kind must be 1 to 40 lowercase letters or underscores");
    }
    const actor = r.actor ?? null;
    if (actor !== null && !isObject(actor)) fail(400, "actor must be an object or null");
    const email = actor && actor.email !== undefined && actor.email !== null ? importEmail(actor.email, "actor.email") : null;
    const detail = r.detail ?? {};
    if (!isObject(detail)) fail(400, "detail must be an object");
    const detailJson = JSON.stringify(detail);
    if (utf8Bytes(detailJson) > MAX_CONTEXT_BYTES) fail(413, "detail is larger than 64 KB");
    const at = importStamp(r.at, "at");
    return {
      type: "event",
      ref: `${item} ${r.kind} ${at}`,
      item,
      email,
      agent: actor ? importFlag(actor.agent, "actor.agent") : false,
      via: actor ? importVia(actor.via, importFlag(actor.agent, "actor.agent"), "actor.via") : null,
      kind: r.kind,
      detailJson,
      internal: importFlag(r.internal, "internal"),
      at,
    };
  }
  if (r.type === "landing") {
    const landed = typeof r.host === "string" ? r.host.toLowerCase() : "";
    if (!isHostName(landed)) fail(400, "host must be a host name");
    if (!isText(r.sha, 7, 64) || !/^[0-9a-fA-F]+$/.test(r.sha)) fail(400, "sha must be a hex commit id");
    return { type: "landing", ref: `${item} ${landed}`, item, host: landed, sha: r.sha.toLowerCase(), at: importStamp(r.at, "at") };
  }
  const email = importEmail(r.email, "email");
  return { type: "read", ref: `${item} ${email}`, item, email, at: importStamp(r.at, "at") };
}

function importLookups(DB, records) {
  const of = (type) => records.filter((r) => r.type === type);
  const ids = records.flatMap((r) => (r.type === "item" ? [r.id, r.duplicateOf ?? r.id] : r.item ? [r.item] : []));
  const commentUids = [...of("comment").map((r) => r.uid), ...of("attachment").flatMap((r) => (r.comment ? [r.comment] : []))];
  const list = (values) => JSON.stringify([...new Set(values)]);
  const tuples = (type, fields) => JSON.stringify(of(type).map((r) => fields.map((f) => r[f])));
  const at = (i) => `json_extract(j.value, '$[${i}]')`;
  return DB.batch([
    DB.prepare("SELECT id, title, project_id FROM items WHERE id IN (SELECT value FROM json_each(?1))").bind(list(ids)),
    DB.prepare("SELECT client_uid, item_id FROM comments WHERE client_uid IN (SELECT value FROM json_each(?1))").bind(list(commentUids)),
    DB.prepare("SELECT client_uid, item_id, stored_at FROM attachments WHERE client_uid IN (SELECT value FROM json_each(?1))").bind(
      list(of("attachment").map((r) => r.uid)),
    ),
    DB.prepare(
      `SELECT DISTINCT e.item_id, e.kind, e.at FROM events e JOIN json_each(?1) j
       ON e.item_id = ${at(0)} AND e.kind = ${at(1)} AND e.at = ${at(2)}`,
    ).bind(tuples("event", ["item", "kind", "at"])),
    DB.prepare(`SELECT l.item_id, l.host FROM landings l JOIN json_each(?1) j ON l.item_id = ${at(0)} AND l.host = ${at(1)}`).bind(
      tuples("landing", ["item", "host"]),
    ),
    DB.prepare(`SELECT r.item_id, r.actor_email FROM reads r JOIN json_each(?1) j ON r.item_id = ${at(0)} AND r.actor_email = ${at(1)}`).bind(
      tuples("read", ["item", "email"]),
    ),
    DB.prepare(
      `SELECT DISTINCT lower(email) AS email FROM codes
       WHERE role = 'owner' AND revoked_at IS NULL AND lower(email) IN (SELECT value FROM json_each(?1))`,
    ).bind(list(of("manager").map((r) => r.email))),
  ]);
}

const IMPORT_LANE = `(SELECT bc.label_id FROM board_columns bc JOIN boards b ON b.id = bc.board_id WHERE b.cards = 1 ORDER BY bc.position LIMIT 1 OFFSET ?28)`;

function importItemStatement(DB, r, scope) {
  return DB.prepare(
    `INSERT INTO items (id, client_uid, kind, label_id, open, title, body, page_url, page_path, page_title,
       reporter_email, reporter_name, reporter_json, reporter_agent, assignee, duplicate_of, context_json, marks_json,
       search_text, activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, reporter_via, mark, project_id)
     VALUES (?1, ?2, ?3, CASE WHEN ?28 IS NULL THEN (SELECT id FROM labels WHERE role = ?4) ELSE ${IMPORT_LANE} END,
       ?5, ?6, ?7, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16,
       (SELECT id FROM items WHERE id = ?17), ?18, ?19, ?20, ?21, ?21, ?22, ?21, ?23, ?24, ?25, ?26, ?27)`,
  ).bind(
    r.id,
    `import-${r.id}`,
    r.kind,
    r.role,
    r.open ? 1 : 0,
    r.title,
    r.body,
    null,
    r.page.url,
    r.page.path,
    r.page.title,
    r.reporter.email,
    r.reporter.name,
    JSON.stringify({ email: r.reporter.email, name: r.reporter.name, agent: r.reporter.agent }),
    r.reporter.agent ? 1 : 0,
    r.assignee,
    r.duplicateOf,
    r.contextJson,
    r.marksJson,
    searchText(r.title, r.body),
    r.updatedAt,
    r.createdAt,
    r.closedAt,
    r.resolution,
    r.reporter.via,
    r.open ? null : doneMark(r.resolution),
    scope.project_id,
    r.lane,
  );
}

function importCommentStatement(DB, r) {
  return DB.prepare(
    `INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal,
       created_at, author_agent, author_via)
     SELECT id, ?2, ?3, ?4, ?5, ?6, 0, ?7, ?8, ?9 FROM items WHERE id = ?1`,
  ).bind(r.item, r.uid, r.author.email, r.author.name, r.author.manager ? 1 : 0, r.body, r.createdAt, r.author.agent ? 1 : 0, r.author.via);
}

function importRowStatement(DB, r) {
  if (r.type === "event") {
    return DB.prepare(
      "INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at, actor_via) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
    ).bind(r.item, r.email, r.agent ? 1 : 0, r.kind, r.detailJson, r.internal ? 1 : 0, r.at, r.via);
  }
  if (r.type === "landing") {
    return DB.prepare("INSERT INTO landings (item_id, host, sha, at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO NOTHING").bind(
      r.item,
      r.host,
      r.sha,
      r.at,
    );
  }
  return DB.prepare("INSERT INTO reads (actor_email, item_id, read_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING").bind(
    r.email,
    r.item,
    r.at,
  );
}

function naturalKey(r) {
  if (r.type === "event") return `event ${r.item} ${r.kind} ${r.at}`;
  if (r.type === "landing") return `landing ${r.item} ${r.host}`;
  return `read ${r.item} ${r.email}`;
}

async function postImport(c) {
  const scope = importProject(c);
  const host = scope.label;
  const dry = c.url.searchParams.get("dry_run") === "1";
  const raw = await readJsonValue(c, MAX_IMPORT_BYTES);
  if (!Array.isArray(raw) || raw.length > MAX_IMPORT_RECORDS) {
    fail(400, `the body must be an array of at most ${MAX_IMPORT_RECORDS} records`);
  }
  const records = raw.map((r, i) => {
    try {
      return importRecord(r);
    } catch (error) {
      if (!(error instanceof Failure)) throw error;
      fail(error.status, `record ${i + 1}${isObject(r) && typeof r.type === "string" ? ` (${r.type})` : ""}: ${error.message}`);
    }
  });
  const { DB } = c.env;
  const [items, comments, attachments, events, landings, reads, codes] = (await importLookups(DB, records)).map((r) => r.results);
  const known = new Map(items.map((r) => [r.id, { title: r.title, project_id: r.project_id }]));
  const commentItems = new Map(comments.map((r) => [r.client_uid, r.item_id]));
  const files = new Map(attachments.map((r) => [r.client_uid, r]));
  const seen = new Set([
    ...events.map((r) => `event ${r.item_id} ${r.kind} ${r.at}`),
    ...landings.map((r) => `landing ${r.item_id} ${r.host}`),
    ...reads.map((r) => `read ${r.item_id} ${r.actor_email}`),
  ]);
  const managers = new Set([...codes.map((r) => r.email), ...managersOf(c.env)]);
  const counts = Object.fromEntries(IMPORT_TYPES.map((t) => [t, { new: 0, existing: 0, conflicts: [] }]));
  const upload = [];
  const missing = [];
  const added = [];
  const statements = [];
  const conflict = (r, reason) => counts[r.type].conflicts.push({ ref: r.ref, reason });
  const itemReady = (r) => {
    const target = known.get(r.item);
    if (!target) {
      if (!dry) conflict(r, `no card ${r.item} on ${host}`);
      return dry;
    }
    if (!importOwns(scope, target)) {
      conflict(r, `card ${r.item} belongs to ${c.dir.projects.get(target.project_id)?.name ?? "another project"}`);
      return false;
    }
    return true;
  };
  for (const r of records) {
    const tally = counts[r.type];
    if (r.type === "item") {
      const found = known.get(r.id);
      if (found && found.title === r.title) tally.existing += 1;
      else if (found) conflict(r, `${r.ref} already exists with the title "${found.title}"`);
      else {
        known.set(r.id, { title: r.title, project_id: scope.project_id });
        tally.new += 1;
        statements.push(importItemStatement(DB, r, scope));
      }
    } else if (r.type === "manager") {
      if (managers.has(r.email)) tally.existing += 1;
      else {
        managers.add(r.email);
        missing.push(r.email);
        tally.new += 1;
      }
    } else if (!itemReady(r)) {
      continue;
    } else if (r.type === "comment") {
      const owner = commentItems.get(r.uid);
      if (owner === r.item) tally.existing += 1;
      else if (owner !== undefined) conflict(r, `uid ${r.uid} is a comment on card ${owner}`);
      else {
        commentItems.set(r.uid, r.item);
        tally.new += 1;
        added.push(r);
        statements.push(importCommentStatement(DB, r));
      }
    } else if (r.type === "attachment") {
      const found = files.get(r.uid);
      const onComment = r.comment ? commentItems.get(r.comment) : r.item;
      if (found && found.item_id !== r.item) conflict(r, `uid ${r.uid} is a file of card ${found.item_id}`);
      else if (onComment !== undefined && onComment !== r.item) conflict(r, `comment ${r.comment} is on card ${onComment}`);
      else if (onComment === undefined && !dry) conflict(r, `no comment ${r.comment}`);
      else if (found && found.stored_at) tally.existing += 1;
      else {
        tally.new += 1;
        upload.push(r.uid);
      }
    } else if (seen.has(naturalKey(r))) {
      tally.existing += 1;
    } else {
      seen.add(naturalKey(r));
      tally.new += 1;
      statements.push(importRowStatement(DB, r));
    }
  }
  if (!dry && statements.length > 0) {
    statements.push(...commentTallyStatements(DB, added));
    await DB.batch(statements);
    await peopleOf(DB, records.filter((r) => r.type === "item" && r.assignee).map((r) => ({ email: r.assignee })), c.now);
    push(c, "import", null, { projects: [scope.project_id], items: counts.item.new, comments: counts.comment.new });
  }
  return json(200, { dry_run: dry, counts, upload, managers: missing });
}

async function finishImport(c) {
  const scope = importProject(c);
  const host = scope.label;
  const body = await readJson(c, MAX_IMPORT_BYTES);
  const keys = body.items ?? [];
  const pairs = body.duplicates ?? [];
  if (!Array.isArray(keys) || keys.length > MAX_FINISH_ITEMS) fail(400, `items must list at most ${MAX_FINISH_ITEMS} keys`);
  if (!Array.isArray(pairs) || pairs.length > MAX_FINISH_ITEMS) fail(400, `duplicates must list at most ${MAX_FINISH_ITEMS} pairs`);
  const ids = keys.map((k) => importRef(k));
  const links = pairs.map((p) => {
    if (!isObject(p)) fail(400, "a duplicate is {item, duplicate_of}");
    return [importRef(p.item), importRef(p.duplicate_of, "duplicate_of")];
  });
  const { DB } = c.env;
  const { results } = await DB.prepare("SELECT id, project_id, duplicate_of FROM items WHERE id IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify([...new Set([...ids, ...links.flat()])]))
    .all();
  const rows = new Map(results.map((r) => [r.id, r]));
  const conflicts = [];
  const linked = [];
  for (const [item, target] of links) {
    const row = rows.get(item);
    if (!row || !importOwns(scope, row)) conflicts.push({ ref: String(item), reason: `no card ${item} on ${host}` });
    else if (!rows.has(target)) conflicts.push({ ref: String(item), reason: `duplicate_of names no card ${target}` });
    else if (row.duplicate_of === null) linked.push([item, target]);
  }
  const mine = ids.filter((id) => rows.has(id) && importOwns(scope, rows.get(id)));
  const statements = linked.map(([item, target]) =>
    DB.prepare("UPDATE items SET duplicate_of = ?2 WHERE id = ?1 AND duplicate_of IS NULL").bind(item, target),
  );
  const recounts = recountStatements(DB, mine);
  if (statements.length > 0 || recounts.length > 0) await DB.batch([...statements, ...recounts.slice(0, RECOUNT_BATCH)]);
  for (let at = RECOUNT_BATCH; at < recounts.length; at += RECOUNT_BATCH) await DB.batch(recounts.slice(at, at + RECOUNT_BATCH));
  return json(200, { recounted: mine.length, duplicates: { linked: linked.length, conflicts } });
}

async function putImportAttachment(c, rawUid) {
  const scope = importProject(c);
  const params = c.url.searchParams;
  const settle = async (status, found) => {
    if (c.request.body) await c.request.body.cancel().catch(() => {});
    if (status === 409) fail(409, "uid is already a file of another card");
    return json(200, attachmentOf(found));
  };
  const uid = requireUid(decodeURIComponentSafe(rawUid), "uid");
  const itemId = parseKey(params.get("item") || "");
  if (itemId === null) fail(400, "item must be a key such as BUG-3");
  const { DB } = c.env;
  const row = await DB.prepare("SELECT id, project_id, marks_json, reporter_email, attachment_count FROM items WHERE id = ?1").bind(itemId).first();
  if (!row || !importOwns(scope, row)) fail(404, "no such card");
  const byUid = DB.prepare("SELECT * FROM attachments WHERE client_uid = ?1").bind(uid);
  let reserved = await byUid.first();
  let made = false;
  if (reserved && reserved.item_id !== row.id) return settle(409);
  if (reserved && reserved.stored_at) return settle(200, reserved);
  const ask = attachmentAsk(c, row);
  let commentId = null;
  let actor = row.reporter_email;
  if (["1", "true"].includes(params.get("internal") || "")) fail(400, PRIVATE_NOTES_GONE);
  const commentUid = params.get("comment");
  if (commentUid) {
    const comment = await DB.prepare("SELECT id, author_email FROM comments WHERE client_uid = ?1 AND item_id = ?2")
      .bind(commentUid, row.id)
      .first();
    if (!comment) fail(404, "no such comment on this card");
    commentId = comment.id;
    actor = comment.author_email;
  }
  const createdAt = params.get("created_at") ? importStamp(params.get("created_at"), "created_at") : c.now;
  const length = fileLength(c, row);
  if (!reserved) {
    reserved = await reserveAttachment(c, row, uid, { ...ask, commentId, length, sha256: c.bodyHash, actor, createdAt });
    made = Boolean(reserved);
    if (!reserved) reserved = await byUid.first();
    if (!reserved || reserved.item_id !== row.id) return settle(409);
    if (reserved.stored_at) return settle(200, reserved);
  }
  if (reserved.bytes !== length) fail(400, "Content-Length differs from the first attempt with this uid");
  const sha256 = await storeReserved(c, reserved, made, length);
  const token = crypto.randomUUID();
  await DB.batch([
    DB.prepare("UPDATE attachments SET stored_at = ?2, stored_token = ?3, sha256 = ?4 WHERE id = ?1 AND stored_at IS NULL").bind(
      reserved.id,
      c.now,
      token,
      sha256,
    ),
    fileTallyStatement(DB, row.id, reserved, token),
  ]);
  return json(201, attachmentOf({ ...reserved, sha256 }));
}

const ITEM_ROUTES = [
  ["GET", /^\/issues$/, listIssues],
  ["POST", /^\/issues$/, createIssue],
  ["GET", /^\/issues\/([^/]+)$/, getIssue],
  ["PATCH", /^\/issues\/([^/]+)$/, patchIssue],
  ["DELETE", /^\/issues\/([^/]+)$/, deleteIssue],
  ["POST", /^\/issues\/([^/]+)\/comments$/, postComment],
  ...REACTION_ROUTES,
  ["PUT", /^\/issues\/([^/]+)\/attachments\/([^/]+)$/, putAttachment],
  ["GET", /^\/files\/(\d{1,15})$/, getFile],
  ["GET", /^\/files\/(\d{1,15})\/view$/, getView],
  ["GET", /^\/files\/(\d{1,15})\/frame$/, getFrame],
  ["PUT", /^\/files\/(\d{1,15})\/frame$/, putFrame],
  ["POST", /^\/merge$/, postMerge],
];

const CARD_ROUTES = [...NEEDS_ROUTES, ...TURN_ROUTES, ...CARD_READS, ...CARD_WRITES];

const BROWSER_ROUTES = [
  ["GET", /^\/me$/, getMe],
  ...ITEM_ROUTES,
  ...ONE_BOARD_ROUTES,
  ...BOARD_ROUTES,
  ...CARD_ROUTES,
  ["POST", /^\/stream-ticket$/, postStreamTicket],
  ...peopleRoutes(),
  ...PEOPLE_ROUTES,
  ["POST", /^\/codes$/, teamInvite],
  ["POST", /^\/codes\/(\d{1,15})\/resend$/, teamResend],
  ["POST", /^\/codes\/(\d{1,15})\/relink$/, teamRelink],
  ["POST", /^\/codes\/(\d{1,15})\/revoke$/, teamRevoke],
  ["DELETE", /^\/codes\/(\d{1,15})$/, teamDrop],
  ...SPACE_ROUTES,
  ["GET", /^\/today$/, todayGone],
  ["PUT", /^\/today$/, todayGone],
  ...PROJECT_ROUTES.map(([method, pattern, handler]) => [method, pattern, handler, { wholeSpace: method !== "PATCH" }]),
  ...AVATAR_ROUTES,
  ...AVATAR_READS,
  ...ICON_ROUTES,
  ...DEVICE_ROUTES,
  ...LINK_ROUTES,
  ...CONNECTION_ROUTES,
  ...GRANT_ROUTES,
];

function withOptions(routes, options) {
  return routes.map(([method, pattern, handler]) => [method, pattern, handler, options]);
}

const SIGNED_ROUTES = [
  ["POST", /^\/builds$/, postBuilds, { actor: false }],
  ["GET", /^\/counts$/, getCounts, { listed: true }],
  ["GET", /^\/stream$/, openStream, { listed: true }],
  ...ITEM_ROUTES.map(([method, pattern, handler]) => [method, pattern, handler, { listed: handler === listIssues }]),
  ...withOptions([...ONE_BOARD_ROUTES, ...BOARD_ROUTES, ...CARD_ROUTES], { listed: true }),
  ...withOptions([...SPACE_ROUTES, ...PROJECT_ROUTES, ...AVATAR_READS, ...AVATAR_ROUTES, ...ICON_ROUTES, ...SIGNED_SPACE_ROUTES], {}),
  ["GET", /^\/today$/, todayGone, {}],
  ["PUT", /^\/today$/, todayGone, {}],
  ...PURGE_ROUTES,
  ["GET", /^\/hosts$/, sitesGone, {}],
  ["PUT", /^\/hosts\/([^/]+)$/, sitesGone, {}],
  ["DELETE", /^\/hosts\/([^/]+)$/, sitesGone, {}],
  ["PATCH", /^\/hosts\/([^/]+)$/, sitesGone, {}],
  ["GET", /^\/codes$/, listCodes, {}],
  ["POST", /^\/codes$/, postCode, {}],
  ["POST", /^\/codes\/(\d{1,15})\/revoke$/, revokeCode, {}],
  ["POST", /^\/codes\/(\d{1,15})\/totp$/, postCodeTotp, {}],
  ["POST", /^\/codes\/(\d{1,15})\/relink$/, relinkCode, {}],
  ["POST", /^\/codes\/(\d{1,15})\/resend$/, teamResend, {}],
  ["DELETE", /^\/codes\/(\d{1,15})$/, deleteCode, {}],
  ["POST", /^\/people\/rename$/, renamePerson, {}],
  ...signedPeopleRoutes(),
  ["GET", /^\/admin\/backup-status$/, backupStatus, {}],
  ...withOptions(SIGNED_BACKUP_ROUTES, {}),
  ["POST", /^\/import$/, postImport, {}],
  ["POST", /^\/import\/finish$/, finishImport, {}],
  ["PUT", /^\/import\/attachments\/([^/]+)$/, putImportAttachment, {}],
  ...hookRoutes(),
  ...withOptions(DEVICE_ROUTES, {}),
  ...withOptions([...CONNECTION_ROUTES, ...GRANT_ROUTES], {}),
  ...withOptions(LINK_ROUTES, { actor: false }),
  ["GET", /^\/github$/, listGithub, {}],
  ["PUT", /^\/github\/([^/]+)$/, putGithub, {}],
  ["DELETE", /^\/github\/([^/]+)$/, deleteGithub, {}],
  ["POST", /^\/issues\/([^/]+)\/github$/, openGithubIssue, {}],
];

useKit({
  browserRun,
  codeHash,
  codeOf,
  checkUsage,
  codesRevoked,
  countedRows,
  forgetDirectory,
  leaveNew,
  listIssues,
  loadDirectory,
  loadItem,
  loadOwnItem,
  attachmentOf,
  fileKind,
  maxFileBytes: MAX_FILE_BYTES,
  maxFiles: MAX_FILES_PER_ITEM,
  previews,
  sniffBytes: SNIFF_BYTES,
  looksLike: (type, head) => Boolean(FILE_SIGNATURES[type]) && FILE_SIGNATURES[type](head),
  newSecret,
  newTotp,
  normaliseCode,
  pageless,
  patchIssue,
  peopleChanged: (c) => {
    if (c.env.HUB) c.pushes.push(PEOPLE_EVENT);
  },
  peopleMoved,
  personContext,
  postComment,
  push,
  runHandler,
  sealTotp,
  sendMail,
  socketsRescoped,
  totpMatch,
  totpMaxFails: TOTP_MAX_FAILS,
  usageQuery,
  usageStatement,
  validPage,
  validTitle,
});

function findRoute(routes, method, path) {
  for (const route of routes) {
    if (route[0] !== method) continue;
    const match = route[1].exec(path);
    if (match) return { route, args: match.slice(1) };
  }
  return null;
}

const TAGGED = new Map([
  [getOneBoard, ["cards", "mentions", "pins", "seen"]],
  [listCards, ["cards", "reads"]],
  [getCard, ["cards", "reads"]],
  [listIssues, ["cards", "reads"]],
  [getIssue, ["cards"]],
  [getWaiting, ["cards", "mentions", "pins", "seen"]],
]);

function unplanned(error) {
  console.error(`push: ${error && error.message ? error.message : String(error)}`);
  return [];
}

async function runHandler(c, handler, args) {
  const named = nameOf(c);
  if (c.request.method === "GET" && TAGGED.has(handler)) {
    const extra = handler === getOneBoard ? iconsNow(c.dir) : handler === getIssue && c.browser ? `${expiry(c.now)}|${c.code?.id ?? ""}` : null;
    [c.tag] = await Promise.all([answerTag(c, TAGGED.get(handler), extra), named]);
    if (unchanged(c.request, c.tag.etag)) return notModified(c.tag.etag);
  }
  if (!c.connector) c.ctx.waitUntil(freshen(c.env, c.now));
  const name = await named;
  if (name) c.actor.name = name;
  let response = await handler(c, ...args);
  if (c.request.method === "POST" && /\/codes$/.test(c.url.pathname) && response.ok && linkOn(c.env)) response = await withMails(c.env, response);
  else if (!c.connector) c.ctx.waitUntil(linkFreshen(c.env, Date.now(), c.request.method !== "GET" && /\/codes(\/|$)/.test(c.url.pathname)));
  if (c.outbox.length > 0) await flushMail(c);
  if (c.pushes.length > 0) c.ctx.waitUntil(flushPushes(c));
  if (c.watched) {
    const told = await planPushes(c, c.hooked ?? []).catch(unplanned);
    if (told.length > 0) c.ctx.waitUntil(deliver(c.env, told, Date.now()).catch(() => {}));
  }
  if (c.hooked && c.hooked.length > 0) c.ctx.waitUntil(flushHooks(c));
  return c.tag ? withTag(response, c.tag.etag) : response;
}

function browserRun(request, env, ctx, url, path, dir, code, now) {
  return browserRoute(findRoute(BROWSER_ROUTES, request.method, path), request, env, ctx, url, dir, code, now);
}

function browserRoute(found, request, env, ctx, url, dir, code, now) {
  if (!found) fail(404, "no such route");
  if (!code.trusted) fail(428, "enter the 6-digit code from your authenticator app");
  return runHandler(personContext(request, env, ctx, url, dir, code, now), found.route[2], found.args);
}

function personContext(request, env, ctx, url, dir, code, now, more = {}) {
  const declaredHash = request.headers.get("x-content-sha256");
  const boss = managersOf(env).includes(code.email.toLowerCase());
  return {
    request,
    env,
    ctx,
    url,
    dir,
    browser: true,
    signed: false,
    bodyHash: declaredHash && /^[0-9a-f]{64}$/.test(declaredHash) ? declaredHash : null,
    code,
    actor: { email: code.email.toLowerCase(), name: code.name, ...agentAsked(request) },
    ...rights(boss ? "owner" : roleOf(code)),
    ...(code.edits && !boss ? { edits: code.edits, owns: code.owns } : {}),
    reach: code.reach ?? reachOf(grantOf(code, dir)),
    now,
    outbox: [],
    pushes: [],
    ...more,
  };
}

async function signedRequest(request, env, ctx, url, path) {
  const signed = await verifySignature(request, env, url);
  if (clientTooOld(request)) fail(426, TOO_OLD, "update_required");
  let actor = null;
  if (signed.actorHeader !== "") {
    actor = decodeActor(signed.actorHeader);
    if (!actor) fail(400, "X-P99-Actor isn't a valid actor");
  }
  const found = findRoute(SIGNED_ROUTES, request.method, path);
  if (!found) fail(404, "no such route");
  const options = found.route[3];
  if (options.actor !== false && !actor) fail(401, "X-P99-Actor is required");
  const dir = await loadDirectory(env);
  const c = {
    request,
    env,
    ctx,
    url,
    dir,
    browser: false,
    signed: true,
    bodyHash: signed.bodyHash,
    keyId: signed.keyId,
    actor,
    ...rights(actor ? "owner" : null),
    reach: EVERYWHERE,
    now: new Date().toISOString(),
    outbox: [],
    pushes: [],
  };
  return runHandler(c, found.route[2], found.args);
}

async function setClock(request, env) {
  const shift = await askedShift(request);
  if (shift === null) fail(400, "send at (an ISO time), advance (milliseconds) or real: true");
  shiftClock(shift);
  await hubOf(env).clock(shift);
  forgetDirectory();
  forgetCodes();
  return json(200, { now: new Date().toISOString(), shift });
}

async function testCron(env) {
  const waiting = [];
  await scheduled({ cron: "*/15 * * * *", scheduledTime: Date.now() }, env, { waitUntil: (promise) => waiting.push(promise) });
  const settled = await Promise.allSettled(waiting);
  const failed = settled.filter((s) => s.status === "rejected").map((s) => String(s.reason?.message ?? s.reason));
  return json(200, { ran: waiting.length, failed });
}

async function testTables(env) {
  const tables = {};
  for (const { name } of BACKUP_TABLES) tables[name] = (await env.DB.prepare(`SELECT * FROM "${name}"`).all()).results;
  return json(200, { tables });
}

async function dueStep(env, at) {
  const events = await dueTurn(env, at);
  if (events.length === 0) return;
  const told = await planDue(env, events, at).catch(unplanned);
  await Promise.all([
    hubCall(env, (hub) => hub.publish(events.map((event) => ({ ...event, space: spaceOf(env).slug })))),
    deliver(env, told, Date.now()).catch(() => {}),
  ]);
}

async function chore(name, job) {
  try {
    await job;
  } catch (error) {
    const limit = limitMessage(error);
    console.error(limit ? `${name} waits: ${limit}` : `${name} failed: ${error && error.stack ? error.stack : String(error)}`);
  }
}

async function scheduled(event, env, ctx) {
  ctx.waitUntil(Promise.allSettled([runDigests(env), chore("the backup", backupStep(env)), chore("the file sweep", sweepDeletions(env)), chore("the due turn", dueStep(env, event.scheduledTime)), linkDaily(env, event.scheduledTime)]));
}

async function handle(request, env, ctx) {
  const secure = toHttps(env, request);
  if (secure) return secure;
  const url = new URL(request.url);
  const path = url.pathname;
  if (request.method === "GET" && path === "/_p99/health") return health(env);
  if (request.method === "POST" && path === "/_p99/test/clock" && env.LOOP_TEST === "1" && isLocal(url)) return setClock(request, env);
  if (request.method === "POST" && path === "/_p99/test/cron" && env.LOOP_TEST === "1" && isLocal(url)) return testCron(env);
  if (request.method === "POST" && path === "/_p99/test/tables" && env.LOOP_TEST === "1" && isLocal(url)) return testTables(env);
  if (request.method === "POST" && path === "/_p99/test/digest" && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(env.RESEND_API_URL || "") && isLocal(url)) return json(200, { sent: await runDigests(env, true) });
  if (isConnector(path)) return connectorRequest(request, env, ctx, url);
  if (request.method === "POST" && path === "/_p99/v1/github") return githubDelivery(request, env, ctx, url);
  if (path === "/_p99/profiles/member") return memberCheck(request, env, ctx);
  if (path === "/_p99/link") return linkProof(request, env);
  if (path === WIRE_ROUTE) return connectorCall(request, env, ctx, url);
  if (path.startsWith("/_p99/v1/")) return signedRequest(request, env, ctx, url, path.slice("/_p99/v1".length));
  if (path.startsWith("/_p99/media/frame/")) return serveSigned(request, env, path, SIGNED_FRAME);
  if (path.startsWith("/_p99/media/")) return serveSigned(request, env, path, SIGNED_MEDIA);
  if (path.startsWith("/_p99/view/")) return serveSigned(request, env, path, SIGNED_VIEW);
  if (path.startsWith("/_p99/push/")) return (await pushLinkRoute(request, env, ctx, path)) ?? fail(404, "no such route");
  if (isApp(env, url, request)) return appRequest(request, env, ctx, url);
  const font = connectorFont(request, env, url);
  if (font) return font;
  const hop = rootHop(env, url, request);
  if (hop) return new Response(null, { status: 302, headers: { location: hop, "cache-control": "no-store" } });
  if (path === "/_p99/mail") return mailPage(request, env, url, keyOf, (email, row) => personReads(env, email, row));
  fail(404, "no such route");
}

function overLimit(env, hit) {
  if (!hit.daily) return errorResponse(503, hit.said, "limit");
  return json(503, { error: "limit", message: hit.said, limit: true, space: spaceOf(env) });
}

function countedRows(db, tally) {
  const add = (result) => {
    tally.reads += Math.max(0, Number(result?.meta?.rows_read) || 0);
    tally.writes += Math.max(0, Number(result?.meta?.rows_written) || 0);
    return result;
  };
  const wrap = (stmt) => ({
    inner: stmt,
    bind: (...args) => wrap(stmt.bind(...args)),
    run: async () => add(await stmt.run()),
    all: async () => add(await stmt.all()),
    first: async (column) => {
      const row = add(await stmt.all()).results[0];
      if (row === undefined) return null;
      return column === undefined ? row : (row[column] ?? null);
    },
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (statements) => {
      const results = await db.batch(statements.map((s) => s.inner));
      for (const result of results) add(result);
      return results;
    },
  };
}

function counting(response, tally, env) {
  if (env.LOOP_TEST !== "1" || !response || response.status === 101 || response.webSocket) return response;
  const copy = new Response(response.body, response);
  copy.headers.set("x-p99-rows", `${tally.reads},${tally.writes}`);
  return copy;
}

export default {
  async fetch(request, raw, ctx) {
    const tally = { reads: 0, writes: 0 };
    const env = raw.LOOP_TEST === "1" ? { ...raw, DB: countedRows(raw.DB, tally) } : raw;
    let response;
    try {
      response = await handle(request, env, ctx);
    } catch (error) {
      if (error instanceof Failure) response = errorResponse(error.status, error.message, error.code);
      else {
        console.error(error && error.stack ? error.stack : String(error));
        const hit = limitOf(error);
        response = hit ? overLimit(env, hit) : errorResponse(500, "internal error");
      }
    }
    return counting(response, tally, env);
  },
  scheduled,
};

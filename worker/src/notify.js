import { K, byOf, boardHandle, ownBoard } from "./kit.js";
import { memberClause, reachesFor } from "./people.js";
import { actorName } from "./hooks.js";
import { agentOf } from "./agents.js";
import { spaceNamed } from "./text.js";
import { dayIn, zoneOf } from "./due.js";
import { waitingCountStatement } from "./cards-read.js";
import { changesOf, timeOf, waitersNow, watchedNow } from "./waiters.js";
import { collapseOf, faceLink, faceVersion, pushReady, quietFor, reaches, readLink, readToken, sendAll } from "./push-links.js";

const TITLE_CHARS = 80;
const PLACE_CHARS = 40;
const LANE_CHARS = 40;
const NAME_CHARS = 32;
const GIST_CHARS = 280;
const GIST_LINES = 4;
const MARKS = { check: "✅", cross: "❌" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FACES = [[4, 85, 58], [214, 90, 56], [45, 95, 58], [140, 60, 45], [280, 65, 58], [330, 80, 62], [190, 85, 50], [20, 90, 60], [260, 80, 62], [160, 70, 48]];
const STONE = "johndoe";

export const PUSH_TEXT = Object.freeze({ title: TITLE_CHARS, place: PLACE_CHARS, lane: LANE_CHARS, name: NAME_CHARS, gist: GIST_CHARS, lines: GIST_LINES });
export const PUSH_KINDS = ["mention", "reply", "assigned", "update", "due"];
export const CHANNEL_OF = { mention: "mentions", reply: "mentions", assigned: "assigned", update: "cards", due: "due" };
export const URGENT = new Set(["mention", "reply", "assigned"]);

export { pushReady };

function oneLine(text) {
  return String(text ?? "")
    .replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function cut(text, n) {
  const t = Array.from(oneLine(text));
  if (t.length <= n) return t.join("");
  const head = t.slice(0, n - 1).join("");
  const space = head.lastIndexOf(" ");
  return `${(space >= n * 0.6 ? head.slice(0, space) : head).replace(/[\s.,;:·-]+$/, "")}…`;
}

export function plainText(markdown) {
  let t = String(markdown ?? "").replace(/\r\n?/g, "\n");
  const quoted = /^\s{0,3}>/;
  const own = t.split("\n").filter((line) => line.trim() && !quoted.test(line));
  if (own.length > 0) t = t.split("\n").filter((line) => !quoted.test(line)).join("\n");
  t = t.replace(/^\s*(```|~~~)[^\n]*$/gm, "");
  t = t.replace(/!\[([^\]]*)\]\([^)]*\)/g, (_, alt) => `[${oneLine(alt) || "picture"}]`);
  t = t.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1");
  t = t.replace(/<(https?:\/\/[^>\s]+)>/g, "$1");
  t = t.replace(/<\/?[a-z][^>\n]*>/gi, "");
  t = t.replace(/^\s{0,3}#{1,6}\s+/gm, "");
  t = t.replace(/^\s{0,3}(>\s?)+/gm, "");
  t = t.replace(/^\s*[-*+]\s+\[[ xX]\]\s+/gm, "• ");
  t = t.replace(/^\s*[-*+]\s+/gm, "• ");
  t = t.replace(/^\s*([-*_]\s*){3,}$/gm, "");
  t = t.replace(/(\*\*|__)(?=\S)([^\n]+?)\1/g, "$2");
  t = t.replace(/(^|[^\w*])\*(?=\S)([^*\n]+?)\*(?!\w)/g, "$1$2");
  t = t.replace(/(^|[^\w_])_(?=\S)([^_\n]+?)_(?!\w)/g, "$1$2");
  t = t.replace(/~~(?=\S)([^\n]+?)~~/g, "$1");
  t = t.replace(/`+([^`\n]+)`+/g, "$1");
  return t
    .split("\n")
    .map(oneLine)
    .filter(Boolean)
    .join("\n");
}

export function gistOf(markdown) {
  const lines = plainText(markdown).split("\n").filter(Boolean);
  if (lines.length === 0) return "";
  const kept = [];
  let left = GIST_CHARS;
  for (const line of lines.slice(0, GIST_LINES)) {
    const n = Array.from(line).length;
    if (n > left) {
      kept.push(cut(line, Math.max(left, 2)));
      return kept.join("\n");
    }
    kept.push(line);
    left -= n + 1;
    if (left <= 1) break;
  }
  const whole = kept.length < lines.length;
  return whole ? `${kept.join("\n")}${kept.at(-1).endsWith("…") ? "" : " …"}` : kept.join("\n");
}

function dayNumber(day) {
  const [y, m, d] = String(day).split("-").map(Number);
  return Date.UTC(y, m - 1, d) / 86400000;
}

export function dueWords(due, today) {
  if (!due) return null;
  const n = dayNumber(due) - dayNumber(today);
  if (n === 0) return "today";
  if (n === 1) return "tomorrow";
  if (n === -1) return "yesterday";
  const [y, m, d] = due.split("-").map(Number);
  const weekday = WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${weekday} ${d} ${MONTHS[m - 1]}${String(y) === today.slice(0, 4) ? "" : ` ${y}`}`;
}

function firstName(name) {
  return String(name ?? "").trim().split(/\s+/)[0] || "";
}

function nameOfPerson(person) {
  if (!person) return null;
  return cut(firstName(person.name) || person.username || null, NAME_CHARS) || null;
}

function said(what, ev, today) {
  switch (what) {
    case "ask":
      return "asks you";
    case "mention":
      return "mentioned you";
    case "reply":
      return "replied to you";
    case "assigned":
      return ev.due ? `assigned it to you, due ${dueWords(ev.due, today)}` : `assigned it to you in ${cut(ev.lane, LANE_CHARS)}`;
    case "move": {
      const to = cut(ev.to || ev.lane, LANE_CHARS);
      const from = ev.from && ev.from !== ev.to ? cut(ev.from, LANE_CHARS) : null;
      return from ? `moved it from ${from} to ${to}` : `moved it to ${to}`;
    }
    case "mark":
      return "cleared the mark";
    default:
      return `set it due ${dueWords(ev.due, today)}`;
  }
}

function kindOf(what) {
  if (what === "ask" || what === "mention") return "mention";
  if (what === "reply" || what === "assigned") return what;
  if (what === "due" || what === "turned") return "due";
  return "update";
}

export function pushContent({ what, who, key, title, space, project = null, gist = "", today, ...ev }) {
  const kind = kindOf(what);
  const named = oneLine(who) || "P99";
  const shown = gistOf(gist);
  const place = [cut(space, PLACE_CHARS), project ? cut(project, PLACE_CHARS) : ""].filter(Boolean).join(" · ");
  const body = what === "turned" ? `Due ${dueWords(ev.due, today)}` : `${named} ${said(what, ev, today)}${shown ? `: ${shown}` : ""}`;
  return {
    kind,
    channel: CHANNEL_OF[kind],
    urgent: URGENT.has(kind),
    title: cut(`${key} · ${oneLine(title) || "Untitled"}`, TITLE_CHARS),
    subtitle: place,
    body,
  };
}

function seedOf(person) {
  return String(person?.username || person?.name || "").trim().toLowerCase();
}

function hashOf(seed) {
  let h = 2166136261;
  for (const b of new TextEncoder().encode(seed)) {
    h ^= b;
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function hexOf([hue, sat, light]) {
  const s = sat / 100;
  const l = light / 100;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${f(0)}${f(8)}${f(4)}`;
}

export function faceOf(person) {
  const seed = seedOf(person);
  const shown = String(person?.name || "").trim() || String(person?.username || "").replace(/[._-]+/g, " ");
  const words = shown.split(/\s+/).filter(Boolean);
  const initials = seed === STONE || words.length === 0 ? "?" : (words.length > 1 ? [...words[0]][0] + [...words.at(-1)][0] : [...words[0]][0]).toUpperCase();
  return { initials, colour: seed === STONE || !seed ? "#8a8f98" : hexOf(FACES[(hashOf(seed) >>> 8) % FACES.length]) };
}

function toldBy(events) {
  const by = new Map();
  for (const e of events) {
    const id = typeof e?.key === "string" ? K.parseKey(e.key) : null;
    if (id === null) continue;
    const at = by.get(id) ?? { move: null, assigned: false, mark: false, due: false, comment: null };
    if (e.type === "label") at.move = { from: e.from ?? null, to: e.to ?? null };
    else if (e.type === "comment" && Number.isInteger(e.comment)) at.comment = e.comment;
    else if (e.type === "change" && Array.isArray(e.what)) {
      at.assigned ||= e.what.includes("assignee");
      at.mark ||= e.what.includes("mark");
      at.due ||= e.what.includes("due");
    }
    by.set(id, at);
  }
  return by;
}

function told({ why, now, email }, did, notes) {
  if (why === "ask") return { what: "ask", gist: now.said.ask };
  if (why === "comment") {
    const note = notes.get(now.said.comment);
    return { what: note?.answers === email ? "reply" : "mention", gist: note?.body ?? "" };
  }
  const gist = notes.get(did?.comment)?.body ?? "";
  if (why === "awaits") {
    if (did?.assigned && !did.move) return { what: "assigned", gist };
    if (did?.mark && !did.move) return { what: "mark", gist };
    return { what: "move", ...did?.move, gist };
  }
  if (did?.due) return { what: "due", due: now.due };
  if (did?.assigned) return { what: "assigned", due: now.due };
  return { what: "turned", due: now.due };
}

export async function planPushes(c, events) {
  if (!c.actor || !c.watched || !pushReady(c.env, timeOf(c))) return [];
  const before = [...c.watched.values()].flatMap((w) => w.waits);
  const at = Date.now();
  const after = await watchedNow(c);
  const today = dayIn(zoneOf(c.env), c.now ?? at);
  const own = c.actor.agent ? null : String(c.actor.email ?? "").toLowerCase();
  const changes = changesOf(before, after, today).map((change) => (change.why !== "gone" && change.email === own ? { ...change, why: "count" } : change));
  return messagesOf(c, changes, { by: toldBy(events), today, at });
}

export async function planDue(env, events, now) {
  if (events.length === 0 || !pushReady(env, now)) return [];
  const at = Date.now();
  const today = dayIn(zoneOf(env), now);
  const waits = await waitersNow(env.DB, events.filter((e) => !e.today).map((e) => K.parseKey(e.key)));
  const changes = waits.filter((w) => w.due && !w.seen && !w.said && !w.awaits).map((w) => ({ email: w.email, id: w.id, kind: w.kind, why: "due", now: w }));
  const own = ownBoard(env);
  return messagesOf({ env, actor: null, now: new Date(now).toISOString(), url: own ? new URL(own) : null }, changes, { by: new Map(), today, at });
}

async function messagesOf(c, changes, { by, today, at }) {
  const handle = boardHandle(c.env);
  if (changes.length === 0 || !handle) return [];
  const nowMs = timeOf(c);
  const { DB } = c.env;
  const { results: holders } = await DB.prepare(
    `SELECT d.id, d.email, d.platform, d.token, d.environment, d.bundle, j.key AS at,
       ${memberClause("d.email", "(SELECT i.project_id FROM items i WHERE i.id = json_extract(j.value, '$.id'))", "?2")} AS member
     FROM json_each(?1) j CROSS JOIN devices d ON d.email = json_extract(j.value, '$.email')`,
  ).bind(JSON.stringify(changes.map(({ email, id }) => ({ email, id }))), JSON.stringify(K.managersOf(c.env))).all();
  const sends = holders
    .map((device) => ({ device, change: changes[device.at] }))
    .filter(({ device, change }) => {
      if (!reaches(c.env, device.platform, nowMs)) return false;
      if (change.why === "count") return device.platform === "ios";
      return change.why === "gone" || device.member;
    });
  if (sends.length === 0) return [];
  const quoted = new Set(changes.flatMap((x) => [x.now?.said?.comment, by.get(x.id)?.comment]).filter(Number.isInteger));
  const [listed, self, commented] = await DB.batch([
    DB.prepare(
      `SELECT i.id, i.kind, i.title, i.project_id, (SELECT p.name FROM projects p WHERE p.id = i.project_id) AS project, (SELECT l.name FROM labels l WHERE l.id = i.label_id) AS lane
       FROM items i WHERE i.id IN (SELECT value FROM json_each(?1))`,
    ).bind(JSON.stringify([...new Set(sends.map(({ change }) => change.id))])),
    DB.prepare("SELECT username, name, avatar FROM people WHERE email = ?1").bind(String(c.actor?.email ?? "").toLowerCase()),
    DB.prepare(
      `SELECT c.id, c.body, (SELECT lower(p.author_email) FROM comments p WHERE p.id = c.parent_id) AS answers
       FROM comments c WHERE c.id IN (SELECT value FROM json_each(?1))`,
    ).bind(JSON.stringify([...quoted])),
  ]);
  const items = new Map(listed.results.map((r) => [r.id, r]));
  const notes = new Map(commented.results.map((r) => [r.id, r]));
  const listening = [...new Set(sends.map(({ device }) => device.email))];
  const reach = await reachesFor(c.env, listening);
  const counted = await DB.batch(listening.map((email) => waitingCountStatement({ env: c.env, actor: { email }, browser: true, reach: reach.get(email), now: c.now, today })));
  const badges = new Map(listening.map((email, n) => [email, Number(counted[n].results[0]?.n ?? 0)]));
  const actedBy = byOf(c);
  const first = actorName(actedBy && typeof actedBy.name === "string" ? { ...actedBy, name: actedBy.name.trim().split(/\s+/)[0] } : actedBy);
  const agent = actedBy?.agent ? agentOf(actedBy.via).id : null;
  const actor = self.results[0] ?? null;
  const face = faceOf({ username: actor?.username ?? null, name: (actor?.name || c.actor?.name || "").replace(/@.*$/, "") });
  const space = spaceNamed(c.env.SPACE_NAME) || handle;
  const origin = c.url?.origin ?? null;
  const picture = await faceLink(c.env, origin, actor?.avatar, nowMs);
  const readUrl = readLink(origin);
  const tokens = new Map();
  const tokenFor = async (email, id) => {
    const mark = `${email} ${id}`;
    if (!tokens.has(mark)) tokens.set(mark, await readToken(c.env, email, id, nowMs));
    return tokens.get(mark);
  };
  const messages = [];
  for (const { device: d, change } of sends) {
    const device = { id: d.id, platform: d.platform, token: d.token, environment: d.environment, bundle: d.bundle };
    const badge = badges.get(d.email) ?? 0;
    const row = items.get(change.id);
    const key = K.keyOf(row?.kind ?? change.kind, change.id);
    if (change.why === "gone" || change.why === "count" || !row) {
      messages.push(quietFor(c.env, device, key, badge, at));
      continue;
    }
    messages.push({
      device,
      ...pushContent({ ...told(change, by.get(change.id), notes), lane: row.lane, who: first, key, title: row.title, space, project: row.project ?? null, today }),
      who: first,
      agent,
      initials: face.initials,
      face: face.colour,
      link: `p99://card/${handle}/${key}`,
      collapse: collapseOf(handle, key),
      space: handle,
      spaceName: space,
      key,
      person: actor?.username ?? null,
      picture,
      pictureVersion: picture ? faceVersion(actor?.avatar) : null,
      badge,
      at,
      read: readUrl ? await tokenFor(d.email, change.id) : null,
      readUrl,
    });
  }
  return messages;
}

export function deliver(env, messages, nowMs) {
  return sendAll(env, messages, nowMs);
}

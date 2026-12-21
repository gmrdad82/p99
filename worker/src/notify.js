import { K, byOf, boardHandle } from "./kit.js";
import { TRANSPORTS } from "./devices.js";
import { memberClause } from "./people.js";
import { mentionNames } from "./tallies.js";
import { actorName } from "./hooks.js";
import { spaceNamed } from "./text.js";
import { dayIn, zoneOf } from "./due.js";
import { waitingCountStatement } from "./cards-read.js";
import { collapseOf, faceLink, faceVersion, readLink, readToken, sendAll } from "./push-links.js";

const RANK = ["report", "mention", "reply", "assigned", "reaction", "card"];
const CARD_ORDER = ["mark", "move", "reassigned", "due", "comment", "edit", "attach"];
const EDITED = ["title", "body", "kind"];
const TITLE_CHARS = 80;
const PLACE_CHARS = 40;
const LANE_CHARS = 40;
const NAME_CHARS = 32;
const GIST_CHARS = 280;
const GIST_LINES = 4;
const MARKS = { check: "✓ check", cross: "✗ cross" };
const REASONS = { spam: "spam", abuse: "abuse or harassment" };
const KIND_WORDS = { bug: "a bug", feature: "a feature", improvement: "an improvement", question: "a question", task: "a task", video: "a video" };
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FACES = [[4, 85, 58], [214, 90, 56], [45, 95, 58], [140, 60, 45], [280, 65, 58], [330, 80, 62], [190, 85, 50], [20, 90, 60], [260, 80, 62], [160, 70, 48]];
const STONE = "johndoe";

export const PUSH_KINDS = ["mention", "reply", "assigned", "reaction", "update", "due", "report"];
export const CHANNELS = { mentions: "Mentions and replies", assigned: "Assigned to you", cards: "Card updates", due: "Due" };
const CHANNEL_OF = { mention: "mentions", reply: "mentions", assigned: "assigned", reaction: "cards", update: "cards", due: "due", report: "cards" };
const URGENT = new Set(["mention", "reply", "assigned"]);

export function pushReady(env) {
  for (const transport of TRANSPORTS.values()) if (transport.ready(env)) return true;
  return false;
}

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
    case "report":
      return `flagged ${ev.comment ? "a comment" : "the card"}${REASONS[ev.reason] ? ` as ${REASONS[ev.reason]}` : ""}`;
    case "mention":
      return "mentioned you";
    case "mention-card":
      return "mentioned you in a new card";
    case "reply":
      return "replied to you";
    case "filed":
      return "filed it for you";
    case "assigned":
      return "assigned it to you";
    case "reaction":
      return `reacted ${cut(ev.emoji, 8)} to your comment`;
    case "comment":
      return "commented";
    case "attach":
      return "attached a file";
    case "move": {
      const to = cut(ev.to || "another lane", LANE_CHARS);
      const from = ev.from && ev.from !== ev.to ? cut(ev.from, LANE_CHARS) : null;
      const how = ev.done === "closed" && ev.resolution ? ` as ${ev.resolution}` : "";
      return `${from ? `moved it from ${from} to ${to}` : `moved it to ${to}`}${how}`;
    }
    case "mark":
      return MARKS[ev.mark] ? `marked it ${MARKS[ev.mark]}` : "cleared the mark";
    case "reassigned":
      return ev.assignee ? `assigned it to ${ev.assignee}` : "unassigned it";
    case "due": {
      const words = dueWords(ev.due, today);
      return words ? `set it due ${words}` : "cleared the due day";
    }
    case "edit":
      if (ev.field === "title") return "renamed it";
      if (ev.field === "kind") return `made it ${KIND_WORDS[ev.kind] ?? "another kind"}`;
      return "changed the details";
    default:
      return "changed it";
  }
}

function kindOf(what) {
  if (what === "mention" || what === "mention-card") return "mention";
  if (what === "reply") return "reply";
  if (what === "filed" || what === "assigned") return "assigned";
  if (what === "reaction") return "reaction";
  if (what === "due") return "due";
  if (what === "report") return "report";
  return "update";
}

export function pushContent({ what, who, key, title, space, project = null, gist = "", today, ...ev }) {
  const kind = kindOf(what);
  const named = oneLine(who) || "P99";
  const shown = gistOf(gist);
  const place = [cut(space, PLACE_CHARS), project ? cut(project, PLACE_CHARS) : ""].filter(Boolean).join(" · ");
  return {
    kind,
    channel: CHANNEL_OF[kind],
    urgent: URGENT.has(kind),
    title: cut(`${key} · ${oneLine(title) || "Untitled"}`, TITLE_CHARS),
    subtitle: place,
    body: `${named} ${said(what, ev, today)}${shown ? `: ${shown}` : ""}`,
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

function wants(events) {
  const out = [];
  for (const e of events) {
    if (!e || e.internal || typeof e.key !== "string") continue;
    const id = K.parseKey(e.key);
    if (id === null) continue;
    if (e.type === "comment" || e.type === "item" || e.type === "label" || e.type === "attachment" || e.type === "report") out.push({ e, id });
    else if (e.type === "reaction" && e.on === true) out.push({ e, id });
    else if (e.type === "change" && Array.isArray(e.what) && e.what.some((w) => w === "assignee" || w === "mark" || w === "due" || EDITED.includes(w))) out.push({ e, id });
  }
  return out;
}

function namesOf(noted, items) {
  const names = new Set();
  for (const { e, id } of noted) {
    if (e.type === "comment") {
      for (const n of e.mentions ?? []) if (typeof n === "string") names.add(n.toLowerCase());
      if (typeof e.reply_to === "string") names.add(e.reply_to.toLowerCase());
    } else if (e.type === "reaction" && typeof e.author === "string") names.add(e.author.toLowerCase());
    else if (e.type === "item") for (const n of mentionNames(items.get(id)?.body ?? "")) names.add(n);
  }
  return [...names];
}

function commentIds(noted) {
  const ids = new Set();
  for (const { e } of noted) if ((e.type === "comment" || e.type === "reaction") && Number.isInteger(e.comment)) ids.add(e.comment);
  return [...ids];
}

function better(next, was) {
  const a = RANK.indexOf(next.why);
  const b = RANK.indexOf(was.why);
  if (a !== b) return a < b;
  if (next.why !== "card") return false;
  return CARD_ORDER.indexOf(next.ev.what) < CARD_ORDER.indexOf(was.ev.what);
}

function tells(noted, items, nearby, emailOf, owners) {
  const told = new Map();
  const notes = new Map();
  const tell = (email, id, why, ev) => {
    if (!email) return;
    const mark = `${email} ${id}`;
    const next = { email, id, why, ev };
    const was = told.get(mark);
    if (was && !better(next, was)) return;
    told.set(mark, next);
  };
  const cardPeople = (id, row) => new Set([row.reporter, row.assignee, ...(nearby.get(id) ?? [])].filter(Boolean));
  for (const { e, id } of noted) {
    const row = items.get(id);
    if (!row) continue;
    const card = (ev) => {
      for (const email of cardPeople(id, row)) tell(email, id, "card", ev);
    };
    if (e.type === "report") {
      for (const email of owners) tell(email, id, "report", { what: "report", comment: Boolean(e.comment), reason: e.reason ?? null });
    } else if (e.type === "comment") {
      if (Number.isInteger(e.comment)) notes.set(id, e.comment);
      for (const n of e.mentions ?? []) tell(emailOf(n), id, "mention", { what: "mention", comment: e.comment });
      if (typeof e.reply_to === "string") tell(emailOf(e.reply_to), id, "reply", { what: "reply", comment: e.comment });
      card({ what: "comment", comment: e.comment });
    } else if (e.type === "item") {
      for (const n of mentionNames(row.body)) tell(emailOf(n), id, "mention", { what: "mention-card", body: true });
      tell(row.assignee, id, "assigned", { what: "filed", body: true });
    } else if (e.type === "label") {
      card({ what: "move", from: e.from ?? null, to: e.to ?? null, done: e.done ?? null, resolution: e.resolution ?? null });
    } else if (e.type === "attachment") {
      card({ what: "attach" });
    } else if (e.type === "reaction") {
      tell(emailOf(e.author), id, "reaction", { what: "reaction", emoji: e.emoji, comment: e.comment });
    } else if (e.type === "change") {
      if (e.what.includes("assignee")) {
        tell(row.assignee, id, "assigned", { what: "assigned" });
        card({ what: "reassigned" });
      }
      if (e.what.includes("mark")) card({ what: "mark" });
      if (e.what.includes("due")) card({ what: "due", due: e.due === undefined ? (row.due ?? null) : e.due });
      for (const w of e.what) if (EDITED.includes(w)) card({ what: "edit", field: w });
    }
  }
  return { told: [...told.values()], notes };
}

function gistFor(ev, row, notes, texts) {
  if (ev.body) return row.body ?? "";
  if (ev.what === "mark" || ev.what === "move") return texts.get(notes.get(row.id)) ?? "";
  if (ev.comment !== undefined) return texts.get(ev.comment) ?? "";
  return "";
}

export async function planPushes(c, events) {
  if (!c.actor || !pushReady(c.env)) return [];
  const noted = wants(events);
  const handle = boardHandle(c.env);
  if (noted.length === 0 || !handle) return [];
  const ids = JSON.stringify([...new Set(noted.map((n) => n.id))]);
  const { DB } = c.env;
  const me = c.actor.email.toLowerCase();
  const reported = noted.some((n) => n.e.type === "report");
  const quoted = commentIds(noted);
  const [listed, near, blockers, self, commented, owning] = await DB.batch([
    DB.prepare(
      `SELECT i.id, i.kind, i.title, i.body, i.mark, i.due, lower(i.assignee) AS assignee, lower(i.reporter_email) AS reporter, i.project_id,
        (SELECT p.name FROM projects p WHERE p.id = i.project_id) AS project, pe.name AS assignee_name, pe.username AS assignee_username
       FROM items i LEFT JOIN people pe ON pe.email = lower(i.assignee) WHERE i.id IN (SELECT value FROM json_each(?1))`,
    ).bind(ids),
    DB.prepare(
      `SELECT ids.value AS item, h.email FROM json_each(?1) ids CROSS JOIN (SELECT DISTINCT email FROM devices) h
       WHERE EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = ids.value AND cm.internal = 0 AND lower(cm.author_email) = h.email)
          OR EXISTS (SELECT 1 FROM events ev WHERE ev.item_id = ids.value AND ev.kind = 'label' AND lower(ev.actor_email) = h.email)`,
    ).bind(ids),
    DB.prepare("SELECT email FROM blocks WHERE blocked = ?1").bind(me),
    DB.prepare("SELECT username, name, avatar FROM people WHERE email = ?1").bind(me),
    DB.prepare("SELECT id, body FROM comments WHERE internal = 0 AND id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(quoted)),
    ...(reported ? [DB.prepare("SELECT DISTINCT lower(email) AS email FROM codes WHERE revoked_at IS NULL AND role = 'owner'")] : []),
  ]);
  const blocked = new Set(blockers.results.map((r) => r.email));
  const owners = [...new Set([...(owning ? owning.results.map((r) => r.email) : []), ...(reported ? K.managersOf(c.env) : [])])];
  const items = new Map(listed.results.map((r) => [r.id, r]));
  const texts = new Map(commented.results.map((r) => [r.id, r.body]));
  const nearby = new Map();
  for (const r of near.results) nearby.set(r.item, [...(nearby.get(r.item) ?? []), r.email]);
  const names = namesOf(noted, items);
  const people = new Map();
  if (names.length > 0) {
    const { results } = await DB.prepare("SELECT username, lower(email) AS email FROM people WHERE username IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(names)).all();
    for (const r of results) people.set(String(r.username).toLowerCase(), r.email);
  }
  const { told: all, notes } = tells(noted, items, nearby, (name) => (typeof name === "string" ? (people.get(name.toLowerCase()) ?? null) : null), owners);
  const told = all.filter((t) => t.email !== me && !blocked.has(t.email));
  if (told.length === 0) return [];
  const pairs = told.map((t) => ({ email: t.email, item: t.id, project: items.get(t.id)?.project_id ?? null }));
  const { results } = await DB.prepare(
    `SELECT d.id, d.email, d.platform, d.token, d.environment, d.bundle, json_extract(p.value, '$.item') AS item
     FROM json_each(?1) p CROSS JOIN devices d ON d.email = json_extract(p.value, '$.email')
     WHERE ${memberClause("d.email", "json_extract(p.value, '$.project')", "?2")}`,
  )
    .bind(JSON.stringify(pairs), JSON.stringify(K.managersOf(c.env)))
    .all();
  const by = byOf(c);
  const first = actorName(by && typeof by.name === "string" ? { ...by, name: by.name.trim().split(/\s+/)[0] } : by);
  const actor = self.results[0] ?? null;
  const face = faceOf({ username: actor?.username ?? null, name: (actor?.name || c.actor.name || "").replace(/@.*$/, "") });
  const space = spaceNamed(c.env.SPACE_NAME) || handle;
  const today = dayIn(zoneOf(c.env), c.now ?? Date.now());
  const nowMs = Number.isFinite(Date.parse(c.now)) ? Date.parse(c.now) : Date.now();
  const origin = c.url?.origin ?? null;
  const picture = await faceLink(c.env, origin, actor?.avatar, nowMs);
  const readUrl = readLink(origin);
  const listening = [...new Set(results.filter((d) => TRANSPORTS.get(d.platform)?.ready(c.env)).map((d) => d.email))];
  const badges = new Map();
  if (listening.length > 0) {
    const counted = await DB.batch(listening.map((email) => waitingCountStatement({ env: c.env, actor: { email }, browser: false, now: c.now, today })));
    listening.forEach((email, n) => badges.set(email, Number(counted[n].results[0]?.n ?? 0)));
  }
  const tokens = new Map();
  const messages = [];
  for (const device of results) {
    const transport = TRANSPORTS.get(device.platform);
    const t = told.find((x) => x.email === device.email && x.id === device.item);
    const row = items.get(device.item);
    if (!transport || !transport.ready(c.env) || !t || !row) continue;
    const key = K.keyOf(row.kind, row.id);
    const ev = { ...t.ev, mark: row.mark ?? null, kind: row.kind, assignee: t.ev.what === "reassigned" ? nameOfPerson({ name: row.assignee_name, username: row.assignee_username }) || (row.assignee ? row.assignee.split("@")[0] : null) : undefined };
    const content = pushContent({ ...ev, who: first, key, title: row.title, space, project: row.project ?? null, gist: gistFor(t.ev, row, notes, texts), today });
    messages.push({
      device: { id: device.id, platform: device.platform, token: device.token, environment: device.environment, bundle: device.bundle },
      ...content,
      who: first,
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
      badge: badges.get(device.email) ?? 0,
      read: readUrl ? await tokenFor(device.email, row.id) : null,
      readUrl,
    });
  }
  return messages;

  async function tokenFor(email, id) {
    const mark = `${email} ${id}`;
    if (!tokens.has(mark)) tokens.set(mark, await readToken(c.env, email, id, nowMs));
    return tokens.get(mark);
  }
}

export function deliver(env, messages, nowMs) {
  return sendAll(env, messages, nowMs);
}

import { K, byOf, boardHandle } from "./kit.js";
import { TRANSPORTS } from "./devices.js";
import { memberClause } from "./people.js";
import { mentionNames } from "./tallies.js";
import { actorName } from "./hooks.js";

const RANK = ["report", "mention", "reply", "assigned", "reaction", "card"];
const TITLE_CHARS = 200;
const COLLAPSE_BYTES = 64;
const EDITS = { title: "changed the title of", body: "changed the details of", due: "changed the due day of", kind: "changed the kind of" };

export function pushReady(env) {
  for (const transport of TRANSPORTS.values()) if (transport.ready(env)) return true;
  return false;
}

function cut(text, n) {
  const t = String(text ?? "").replace(/\s+/g, " ").trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

function wants(events) {
  const out = [];
  for (const e of events) {
    if (!e || e.internal || typeof e.key !== "string") continue;
    const id = K.parseKey(e.key);
    if (id === null) continue;
    if (e.type === "comment" || e.type === "item" || e.type === "label" || e.type === "attachment" || e.type === "report") out.push({ e, id });
    else if (e.type === "reaction" && e.on === true) out.push({ e, id });
    else if (e.type === "change" && Array.isArray(e.what) && e.what.some((w) => w === "assignee" || w === "mark" || EDITS[w])) out.push({ e, id });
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

function markDid(mark) {
  return mark ? `set a ${mark} mark on` : "cleared the mark on";
}

function tells(noted, items, nearby, emailOf, owners) {
  const told = new Map();
  const tell = (email, id, why, did) => {
    if (!email) return;
    const mark = `${email} ${id}`;
    const was = told.get(mark);
    if (was && RANK.indexOf(was.why) <= RANK.indexOf(why)) return;
    told.set(mark, { email, id, why, did });
  };
  const cardPeople = (id, row) => new Set([row.reporter, row.assignee, ...(nearby.get(id) ?? [])].filter(Boolean));
  for (const { e, id } of noted) {
    const row = items.get(id);
    if (!row) continue;
    const card = (did) => {
      for (const email of cardPeople(id, row)) tell(email, id, "card", did);
    };
    if (e.type === "report") {
      for (const email of owners) tell(email, id, "report", e.comment ? "flagged a comment" : "flagged a card");
    } else if (e.type === "comment") {
      for (const n of e.mentions ?? []) tell(emailOf(n), id, "mention", "mentioned you");
      if (typeof e.reply_to === "string") tell(emailOf(e.reply_to), id, "reply", "replied to you");
      card("commented");
    } else if (e.type === "item") {
      for (const n of mentionNames(row.body)) tell(emailOf(n), id, "mention", "mentioned you in a new card");
      tell(row.assignee, id, "assigned", "filed a card for you");
    } else if (e.type === "label") {
      card(`moved it to ${cut(e.to ?? "another lane", 60)}`);
    } else if (e.type === "attachment") {
      card("attached a file");
    } else if (e.type === "reaction") {
      tell(emailOf(e.author), id, "reaction", `reacted ${e.emoji} to your comment`);
    } else if (e.type === "change") {
      if (e.what.includes("assignee")) {
        tell(row.assignee, id, "assigned", "assigned you a card");
        card("reassigned a card");
      }
      if (e.what.includes("mark")) card(`${markDid(row.mark)} a card`);
      for (const w of e.what) if (EDITS[w]) card(`${EDITS[w]} a card`);
    }
  }
  return [...told.values()];
}

function collapseOf(handle, key) {
  const id = `${handle}/${key}`;
  return new TextEncoder().encode(id).length <= COLLAPSE_BYTES ? id : key;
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
  const [listed, near, blockers, owning] = await DB.batch([
    DB.prepare(
      "SELECT id, kind, title, body, mark, lower(assignee) AS assignee, lower(reporter_email) AS reporter, project_id FROM items WHERE id IN (SELECT value FROM json_each(?1))",
    ).bind(ids),
    DB.prepare(
      `SELECT ids.value AS item, h.email FROM json_each(?1) ids CROSS JOIN (SELECT DISTINCT email FROM devices) h
       WHERE EXISTS (SELECT 1 FROM comments cm WHERE cm.item_id = ids.value AND cm.internal = 0 AND lower(cm.author_email) = h.email)
          OR EXISTS (SELECT 1 FROM events ev WHERE ev.item_id = ids.value AND ev.kind = 'label' AND lower(ev.actor_email) = h.email)`,
    ).bind(ids),
    DB.prepare("SELECT email FROM blocks WHERE blocked = ?1").bind(me),
    ...(reported ? [DB.prepare("SELECT DISTINCT lower(email) AS email FROM codes WHERE revoked_at IS NULL AND role = 'owner'")] : []),
  ]);
  const blocked = new Set(blockers.results.map((r) => r.email));
  const owners = [...new Set([...(owning ? owning.results.map((r) => r.email) : []), ...(reported ? K.managersOf(c.env) : [])])];
  const items = new Map(listed.results.map((r) => [r.id, r]));
  const nearby = new Map();
  for (const r of near.results) nearby.set(r.item, [...(nearby.get(r.item) ?? []), r.email]);
  const names = namesOf(noted, items);
  const people = new Map();
  if (names.length > 0) {
    const { results } = await DB.prepare("SELECT username, lower(email) AS email FROM people WHERE username IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(names)).all();
    for (const r of results) people.set(String(r.username).toLowerCase(), r.email);
  }
  const told = tells(noted, items, nearby, (name) => (typeof name === "string" ? (people.get(name.toLowerCase()) ?? null) : null), owners).filter((t) => t.email !== me && !blocked.has(t.email));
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
  const messages = [];
  for (const device of results) {
    const transport = TRANSPORTS.get(device.platform);
    const t = told.find((x) => x.email === device.email && x.id === device.item);
    const row = items.get(device.item);
    if (!transport || !transport.ready(c.env) || !t || !row) continue;
    const key = K.keyOf(row.kind, row.id);
    messages.push({
      device: { id: device.id, platform: device.platform, token: device.token, environment: device.environment, bundle: device.bundle },
      title: `${first} ${t.did}`,
      body: `${key} · ${cut(row.title, TITLE_CHARS)}`,
      link: `p99://card/${handle}/${key}`,
      collapse: collapseOf(handle, key),
      space: handle,
      key,
    });
  }
  return messages;
}

export async function deliver(env, messages, nowMs) {
  const byPlatform = new Map();
  for (const m of messages) byPlatform.set(m.device.platform, [...(byPlatform.get(m.device.platform) ?? []), m]);
  const outcomes = (await Promise.all([...byPlatform].map(([platform, list]) => TRANSPORTS.get(platform).send(env, list, nowMs)))).flat();
  const gone = outcomes.filter((o) => o.gone).map((o) => o.id);
  if (gone.length > 0) await env.DB.prepare("DELETE FROM devices WHERE id IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(gone)).run();
  return outcomes;
}

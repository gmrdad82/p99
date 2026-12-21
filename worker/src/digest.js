import { grantOf, reachOf, reachesItem } from "./grants.js";
import { SPARK } from "./cards.js";
import { escapeHtml, palette } from "./mail.js";
import { mailer, mailSettings } from "./mailer.js";
import { profileNames } from "./people.js";

const MINUTE = 60000;

export const DIGEST = Object.freeze({
  firstWait: 30 * MINUTE,
  soonWait: 60 * MINUTE,
  busyWait: 120 * MINUTE,
  soonWithin: 120 * MINUTE,
  busyAfter: 3,
  retry: 15 * MINUTE,
  quietFrom: 22,
  quietUntil: 8,
  zone: "Europe/Madrid",
  fewUpTo: 5,
  perRun: 50,
});

const GLYPH = { check: "✓", cross: "✗" };
const REASONS = { spam: "Spam", abuse: "Abuse or harassment", other: "Something else" };
const COMMENT_CHARS = 5000;
const LINE_CHARS = 140;

const zoned = new Intl.DateTimeFormat("en-GB", {
  timeZone: DIGEST.zone,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

function local(ms) {
  const p = Object.fromEntries(zoned.formatToParts(new Date(ms)).map((x) => [x.type, x.value]));
  return { y: Number(p.year), m: Number(p.month), d: Number(p.day), h: Number(p.hour), min: Number(p.minute), s: Number(p.second) };
}

function offsetAt(ms) {
  const t = local(ms);
  return Date.UTC(t.y, t.m - 1, t.d, t.h, t.min, t.s) - Math.floor(ms / 1000) * 1000;
}

export function localDay(ms) {
  const t = local(ms);
  return `${t.y}-${String(t.m).padStart(2, "0")}-${String(t.d).padStart(2, "0")}`;
}

export function awake(ms) {
  const t = local(ms);
  if (t.h >= DIGEST.quietUntil && t.h < DIGEST.quietFrom) return ms;
  const day = t.h >= DIGEST.quietFrom ? t.d + 1 : t.d;
  const wall = Date.UTC(t.y, t.m - 1, day, DIGEST.quietUntil, 0, 0);
  const guess = wall - offsetAt(ms);
  return wall - offsetAt(guess);
}

export function dueFor(state, now) {
  const day = localDay(now);
  const sent = state && state.day === day ? state.sent : 0;
  const recent = Boolean(state && state.last_at) && now - Date.parse(state.last_at) < DIGEST.soonWithin;
  const wait = sent >= DIGEST.busyAfter ? DIGEST.busyWait : recent ? DIGEST.soonWait : DIGEST.firstWait;
  return awake(now + wait);
}

function list(values) {
  return JSON.stringify([...new Set(values)]);
}

export function reachesOf(codes, dir) {
  const reaches = new Map();
  for (const r of codes) {
    if (!reaches.has(r.email)) reaches.set(r.email, []);
    reaches.get(r.email).push({ reach: reachOf(grantOf(r)), owner: r.role === "owner" });
  }
  return reaches;
}

export function mayHear(boss, codes, card, internal) {
  return boss || (codes || []).some((c) => reachesItem(c.reach, card) && (!internal || c.owner));
}

async function stillHeard(env, dir, email, events, cards, managers) {
  const { results } = await env.DB.prepare("SELECT lower(email) AS email, grant_json, role FROM codes WHERE revoked_at IS NULL AND lower(email) = ?1").bind(email).all();
  const codes = reachesOf(results, dir).get(email);
  const boss = managers.some((m) => m.toLowerCase() === email);
  return events.filter((e) => cards.has(e.item_id) && mayHear(boss, codes, cards.get(e.item_id), Boolean(e.detail.internal)));
}

export async function queueDigest(env, dir, outbox, actorEmail, now, managers = []) {
  if (outbox.length === 0) return null;
  const ids = outbox.map((e) => e.item_id);
  const created = outbox.some((e) => e.detail.what === "created");
  const actor = actorEmail ? actorEmail.toLowerCase() : null;
  const [involved, codes, on, optouts, blockers] = await env.DB.batch([
    env.DB.prepare(
      `SELECT id AS item_id, lower(reporter_email) AS email FROM items WHERE id IN (SELECT value FROM json_each(?1))
       UNION SELECT duplicate_of, lower(reporter_email) FROM items WHERE duplicate_of IN (SELECT value FROM json_each(?1))
       UNION SELECT item_id, lower(author_email) FROM comments WHERE item_id IN (SELECT value FROM json_each(?1))
       UNION SELECT id, lower(assignee) FROM items WHERE assignee IS NOT NULL AND id IN (SELECT value FROM json_each(?1))`,
    ).bind(list(ids)),
    env.DB.prepare("SELECT lower(email) AS email, grant_json, role FROM codes WHERE revoked_at IS NULL"),
    env.DB.prepare("SELECT email FROM email_on"),
    env.DB.prepare("SELECT item_id, email FROM mail_optouts WHERE item_id IN (SELECT value FROM json_each(?1))").bind(list(ids)),
    env.DB.prepare("SELECT email FROM blocks WHERE blocked = ?1").bind(actor),
  ]);
  const onSet = new Set(on.results.map((r) => r.email));
  if (onSet.size === 0) return null;
  const byItem = new Map();
  for (const r of involved.results) {
    if (!r.email) continue;
    if (!byItem.has(r.item_id)) byItem.set(r.item_id, new Set());
    byItem.get(r.item_id).add(r.email);
  }
  const reaches = reachesOf(codes.results, dir);
  const bosses = new Set(managers.map((m) => m.toLowerCase()));
  const skipped = new Set(optouts.results.map((r) => `${r.item_id} ${r.email}`));
  const blocked = new Set(blockers.results.map((r) => r.email));
  const owners = [...reaches].filter(([, list]) => list.some((x) => x.owner)).map(([email]) => email);
  const rows = [];
  for (const event of outbox) {
    const card = { project_id: event.project ?? null };
    const flagged = event.detail.what === "report";
    const wanted = new Set(flagged ? [...owners, ...bosses] : byItem.get(event.item_id) || []);
    if (event.detail.what === "assigned" && event.detail.to_email) wanted.add(event.detail.to_email.toLowerCase());
    if (event.detail.what === "created") {
      for (const email of reaches.keys()) wanted.add(email);
      for (const email of bosses) wanted.add(email);
    }
    for (const email of wanted) {
      if (!onSet.has(email) || email === actor || email.endsWith(".invalid") || blocked.has(email) || (!flagged && skipped.has(`${event.item_id} ${email}`))) continue;
      if (mayHear(bosses.has(email), reaches.get(email), card, event.internal)) {
        rows.push({ email, item_id: event.item_id, detail: JSON.stringify(event.internal ? { ...event.detail, internal: true } : event.detail) });
      }
    }
  }
  if (rows.length === 0) return null;
  const emails = [...new Set(rows.map((r) => r.email))];
  const states = await env.DB.prepare("SELECT * FROM digest_state WHERE email IN (SELECT value FROM json_each(?1))").bind(list(emails)).all();
  const known = new Map(states.results.map((s) => [s.email, s]));
  const at = new Date(now).toISOString();
  const due = emails.map((email) => {
    const s = known.get(email);
    return { email, due: s && s.due_at ? s.due_at : new Date(dueFor(s, now)).toISOString() };
  });
  await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO digest_events (email, item_id, detail_json, at)
       SELECT json_extract(value, '$.email'), json_extract(value, '$.item_id'), json_extract(value, '$.detail'), ?2 FROM json_each(?1)`,
    ).bind(JSON.stringify(rows), at),
    env.DB.prepare(
      `INSERT INTO digest_state (email, due_at) SELECT json_extract(value, '$.email'), json_extract(value, '$.due') FROM json_each(?1) WHERE true
       ON CONFLICT (email) DO UPDATE SET due_at = COALESCE(digest_state.due_at, excluded.due_at)`,
    ).bind(JSON.stringify(due)),
  ]);
  return Math.min(...due.map((d) => Date.parse(d.due)));
}

function who(actor) {
  if (!actor || !actor.name) return "P99";
  const first = String(actor.name).trim().split(/\s+/)[0] || "P99";
  return actor.agent ? `${first} ${SPARK}` : first;
}

function sparkHtml(base) {
  return base
    ? `<img src="${escapeHtml(base)}/_p99/art/claude-code-64.png" width="14" height="14" alt="${SPARK}" title="via Claude Code" aria-label="via Claude Code" style="display:inline-block;width:0.9em;height:0.9em;margin:0 0.3em 0 0.05em;border:0;vertical-align:-0.1em">`
    : `<span style="color:#d97757" title="via Claude Code" aria-label="via Claude Code">${SPARK}</span>`;
}

function sparked(c, text) {
  return escapeHtml(text).replaceAll(SPARK, c.spark);
}

function firstLine(text) {
  const line = String(text || "").split("\n").map((l) => l.trim()).find((l) => l.length > 0) || "";
  const chars = Array.from(line);
  return chars.length > LINE_CHARS ? `${chars.slice(0, LINE_CHARS).join("")}…` : line;
}

function whole(text) {
  const chars = Array.from(String(text || "").trim());
  return chars.length > COMMENT_CHARS ? `${chars.slice(0, COMMENT_CHARS).join("")}…` : chars.join("");
}

export function mergeCards(events, cards) {
  const out = new Map();
  for (const e of events) {
    const card = cards.get(e.item_id);
    if (!card) continue;
    if (!out.has(e.item_id)) out.set(e.item_id, { card, created: null, comments: [], flags: [], move: null, mark: null, assigned: null, landed: null, last: e.id, steps: [] });
    const entry = out.get(e.item_id);
    const d = e.detail;
    entry.last = Math.max(entry.last, e.id);
    entry.steps.push(d);
    if (d.what === "created") entry.created = d;
    else if (d.what === "comment") entry.comments.push(d);
    else if (d.what === "report") entry.flags.push(d);
    else if (d.what === "move") entry.move = d;
    else if (d.what === "mark") entry.mark = d;
    else if (d.what === "assigned") entry.assigned = d;
    else if (d.what === "landed") entry.landed = d;
  }
  return [...out.values()].sort((a, b) => b.last - a.last);
}

function glyph(mark) {
  return GLYPH[mark] ? ` ${GLYPH[mark]}` : "";
}

function assignedWords(d, me) {
  if (!d.to_email) return "unassigned";
  if (d.to_email.toLowerCase() === me) return "assigned to you";
  return d.to_username ? `assigned to @${d.to_username}` : "assigned to someone else";
}

function changes(entry, me) {
  const parts = [];
  if (entry.created) parts.push(`new card from ${who(entry.created.actor)}`);
  const n = entry.comments.length;
  if (n === 1) parts.push(`${who(entry.comments[0].actor)} commented`);
  if (n > 1) parts.push(`${n} new comments`);
  const flags = entry.flags || [];
  const f = flags.length;
  if (f === 1) parts.push(`${who(flags[0].actor)} flagged ${flags[0].comment ? "a comment" : "the card"}${reasonWords(flags[0])}`);
  if (f > 1) parts.push(`${f} flags`);
  const mark = entry.card.mark;
  if (entry.move) {
    if (entry.move.merged_into) parts.push(`merged into ${entry.move.merged_into}`);
    else parts.push(`moved to ${entry.move.to}${glyph(mark)}`);
  } else if (entry.mark) {
    parts.push(entry.mark.to ? `marked ${GLYPH[entry.mark.to] || entry.mark.to}` : "mark cleared");
  }
  if (entry.assigned) parts.push(assignedWords(entry.assigned, me));
  if (entry.landed) parts.push(`shipped to ${entry.landed.host}${entry.landed.version ? ` in ${entry.landed.version}` : ""}`);
  const line = parts.join(", ");
  return line.charAt(0).toUpperCase() + line.slice(1);
}

function reasonWords(d) {
  return REASONS[d.reason] ? ` (${REASONS[d.reason]})` : "";
}

function step(d, key, me) {
  const by = who(d.actor);
  switch (d.what) {
    case "created":
      return `${by} filed ${key}`;
    case "comment":
      return `${by} commented on ${key}`;
    case "report":
      return `${by} flagged ${d.comment ? `a comment on ${key}` : key}${reasonWords(d)}`;
    case "move":
      return d.merged_into ? `${by} merged ${key} into ${d.merged_into}` : `${by} moved ${key} to ${d.to}`;
    case "mark":
      return d.to ? `${by} marked ${key} ${GLYPH[d.to] || d.to}` : `${by} cleared the mark on ${key}`;
    case "assigned":
      if (!d.to_email) return `${by} unassigned ${key}`;
      if (d.to_email.toLowerCase() === me) return `${by} assigned ${key} to you`;
      return `${by} assigned ${key} to ${d.to_username ? `@${d.to_username}` : "someone else"}`;
    case "landed":
      return `${key === "it" ? "It" : key} shipped to ${d.host}${d.version ? ` in ${d.version}` : ""}`;
    default:
      return `${by} changed ${key}`;
  }
}

function names(projects) {
  if (projects.length === 1) return projects[0];
  if (projects.length === 2) return `${projects[0]} and ${projects[1]}`;
  return `${projects.length} projects`;
}

function projectOf(entry) {
  return entry.card.project || "No project";
}

export function digestSubject(entries, me) {
  const keys = entries.map((e) => e.card.key);
  if (entries.length === 1) {
    const e = entries[0];
    if (e.steps.length === 1) return `${step(e.steps[0], e.card.key, me)}: ${e.card.title}`;
    return `${e.card.key}: ${e.card.title} · ${changes(e, me)}`;
  }
  const tally = new Map();
  for (const e of entries) tally.set(projectOf(e), (tally.get(projectOf(e)) ?? 0) + 1);
  const projects = [...tally.keys()].sort((a, b) => tally.get(b) - tally.get(a));
  if (entries.length <= DIGEST.fewUpTo) {
    const shown = keys.slice(0, 3).join(", ");
    return `${entries.length} updates in ${names(projects)}: ${shown}${keys.length > 3 ? " …" : ""}`;
  }
  return `${entries.length} updates ${projects.length === 1 ? "in" : "across"} ${names(projects)}`;
}

function counts(entries) {
  const sum = (f) => entries.reduce((n, e) => n + f(e), 0);
  const parts = [];
  const add = (n, one, many) => n > 0 && parts.push(`${n} ${n === 1 ? one : many}`);
  add(sum((e) => (e.created ? 1 : 0)), "new card", "new cards");
  add(sum((e) => e.comments.length), "new comment", "new comments");
  add(sum((e) => (e.flags || []).length), "flag", "flags");
  add(sum((e) => (e.move ? 1 : 0)), "move", "moves");
  add(sum((e) => (e.mark && !e.move ? 1 : 0)), "mark", "marks");
  add(sum((e) => (e.assigned ? 1 : 0)), "assignment", "assignments");
  add(sum((e) => (e.landed ? 1 : 0)), "shipped fix", "shipped fixes");
  return `${entries.length} cards: ${parts.join(", ")}`;
}

function laneWords(card) {
  return `${card.lane || ""}${glyph(card.mark)}`.trim();
}

const FONT = "font-family:system-ui,-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

function shell(c, inner, footer) {
  return [
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>`,
    `<body style="margin:0;padding:0;background:#ffffff">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#ffffff"><tr><td align="center" style="padding:16px 12px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;${FONT};font-size:15px;line-height:1.5;color:${c.ink}">`,
    inner,
    `<tr><td style="padding:20px 0 0;border-top:1px solid ${c.rule};font-size:13px;line-height:1.5;color:${c.muted}">${footer}</td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");
}

function button(c, href, label) {
  return `<a href="${escapeHtml(href)}" style="display:inline-block;padding:10px 18px;border-radius:6px;background:${c.accent};color:${c["on-accent"]};font-weight:600;text-decoration:none">${escapeHtml(label)}</a>`;
}

function inApp(c, card) {
  return card.app ? `<a href="${escapeHtml(card.app)}" style="color:${c.muted};font-size:13px;text-decoration:underline">Open in the P99 app</a>` : "";
}

function appLine(card) {
  return card.app ? `Open in the P99 app: ${card.app}` : "";
}

function paragraphs(text) {
  return escapeHtml(text).replace(/\n{2,}/g, "</p><p style=\"margin:0 0 10px\">").replace(/\n/g, "<br>");
}

function newest(entry) {
  return entry.comments.length > 0 ? entry.comments[entry.comments.length - 1] : entry.created && entry.created.body ? entry.created : null;
}

function oneCard(c, entry, me) {
  const card = entry.card;
  const latest = newest(entry);
  const meta = [card.project, laneWords(card)].filter(Boolean).join(" · ");
  const html = [
    `<tr><td style="padding:0 0 4px;font-size:13px;color:${c.muted}">${escapeHtml(meta)}</td></tr>`,
    `<tr><td style="padding:0 0 12px"><a href="${escapeHtml(card.link)}" style="color:${c.ink};text-decoration:none;font-size:20px;line-height:1.3;font-weight:700">${escapeHtml(card.key)} · ${escapeHtml(card.title)}</a></td></tr>`,
    `<tr><td style="padding:0 0 12px">${entry.steps.map((d) => sparked(c, step(d, "it", me))).join("<br>")}</td></tr>`,
    latest
      ? `<tr><td style="padding:0 0 16px"><div style="font-size:13px;color:${c.muted};margin:0 0 4px">${sparked(c, who(latest.actor))} wrote:</div><div style="padding:2px 0 2px 12px;border-left:3px solid ${c.accent}"><p style="margin:0 0 10px">${paragraphs(whole(latest.body))}</p></div></td></tr>`
      : "",
    card.thumb
      ? `<tr><td style="padding:0 0 16px"><a href="${escapeHtml(card.link)}"><img src="${escapeHtml(card.thumb)}" width="560" alt="Screenshot of ${escapeHtml(card.key)}" style="display:block;width:100%;max-width:560px;height:auto;border:1px solid ${c.rule};border-radius:6px"></a></td></tr>`
      : "",
    `<tr><td style="padding:0 0 20px">${button(c, card.link, "Open the card")}${card.app ? `<span style="padding:0 0 0 14px">${inApp(c, card)}</span>` : ""}</td></tr>`,
  ].join("");
  const text = [
    meta,
    `${card.key} · ${card.title}`,
    entry.steps.map((d) => step(d, "it", me)).join("\n"),
    latest ? `${who(latest.actor)} wrote:\n${whole(latest.body)}` : "",
    [`Open the card: ${card.link}`, appLine(card)].filter(Boolean).join("\n"),
  ];
  return { html, text };
}

function fewCards(c, entries, me) {
  const html = entries
    .map((entry) => {
      const card = entry.card;
      const latest = newest(entry);
      const thumb = card.thumb
        ? `<td width="96" valign="top" style="padding:0 0 0 12px"><a href="${escapeHtml(card.link)}"><img src="${escapeHtml(card.thumb)}" width="96" alt="" style="display:block;width:96px;height:auto;border:1px solid ${c.rule};border-radius:4px"></a></td>`
        : "";
      return `<tr><td style="padding:14px 0;border-top:1px solid ${c.rule}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr><td valign="top">
<a href="${escapeHtml(card.link)}" style="color:${c.ink};text-decoration:none;font-weight:700">${escapeHtml(card.key)} · ${escapeHtml(card.title)}</a>
<div style="font-size:13px;color:${c.muted};margin:2px 0 0">${escapeHtml([card.project, laneWords(card)].filter(Boolean).join(" · "))}</div>
<div style="margin:6px 0 0">${sparked(c, changes(entry, me))}</div>
${latest ? `<div style="margin:4px 0 0;color:${c.muted}">${sparked(c, who(latest.actor))}: “${escapeHtml(firstLine(latest.body))}”</div>` : ""}
${card.app ? `<div style="margin:4px 0 0">${inApp(c, card)}</div>` : ""}
</td>${thumb}</tr></table></td></tr>`;
    })
    .join("");
  const text = entries.map((entry) => {
    const latest = newest(entry);
    return [`${entry.card.key} · ${entry.card.title}`, changes(entry, me), latest ? `${who(latest.actor)}: “${firstLine(latest.body)}”` : "", entry.card.link, appLine(entry.card)]
      .filter(Boolean)
      .join("\n");
  });
  return { html, text };
}

function manyCards(c, entries, me) {
  const groups = new Map();
  for (const e of entries) {
    const p = projectOf(e);
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(e);
  }
  const sorted = [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const top = counts(entries);
  const html = [`<tr><td style="padding:0 0 12px;font-weight:600">${escapeHtml(top)}</td></tr>`];
  const text = [top];
  for (const [project, list] of sorted) {
    html.push(`<tr><td style="padding:12px 0 4px;font-size:13px;font-weight:700;color:${c.muted};text-transform:uppercase;letter-spacing:.04em">${escapeHtml(project)}</td></tr>`);
    html.push(
      `<tr><td style="padding:0 0 4px">${list
        .map(
          (e) =>
            `<div style="padding:4px 0"><a href="${escapeHtml(e.card.link)}" style="color:${c.accent};font-weight:600;text-decoration:none">${escapeHtml(e.card.key)}</a> ${escapeHtml(e.card.title)} <span style="color:${c.muted}">— ${sparked(c, changes(e, me))}</span>${e.card.app ? ` · ${inApp(c, e.card)}` : ""}</div>`,
        )
        .join("")}</td></tr>`,
    );
    text.push(`${project}\n${list.map((e) => `${e.card.key} ${e.card.title} — ${changes(e, me)}\n  ${e.card.link}${e.card.app ? `\n  ${appLine(e.card)}` : ""}`).join("\n")}`);
  }
  return { html: html.join(""), text };
}

export function composeDigest({ to, entries, space, offLink, theme, base = null }) {
  const c = { ...palette(theme), spark: sparkHtml(base) };
  const me = String(to).toLowerCase();
  const subject = digestSubject(entries, me);
  const body = entries.length === 1 ? oneCard(c, entries[0], me) : entries.length <= DIGEST.fewUpTo ? fewCards(c, entries, me) : manyCards(c, entries, me);
  const where = space ? `in ${space}` : "in this space";
  const footerText = offLink ? `You get this because Email me is on for you ${where}. Turn it off: ${offLink}` : `You get this because Email me is on for you ${where}.`;
  const footer = `— P99<br>You get this because Email me is on for you ${escapeHtml(where)}.${offLink ? ` <a href="${escapeHtml(offLink)}" style="color:${c.muted}">Turn off Email me ${escapeHtml(where)}</a>` : ""}`;
  const html = shell(c, body.html, footer);
  const text = [...body.text, `— P99\n${footerText}`].filter((t) => t.length > 0).join("\n\n") + "\n";
  return { subject, text, html };
}

async function cardsOf(env, ids, keyOf) {
  const { results } = await env.DB.prepare(
    `SELECT i.id, i.kind, i.title, i.page_path, i.project_id, i.mark, i.open, l.name AS lane, p.name AS project,
       (SELECT a.id FROM attachments a WHERE a.item_id = i.id AND a.comment_id IS NULL AND a.internal = 0 AND a.stored_at IS NOT NULL
          AND a.role IN ('screenshot', 'region', 'page') ORDER BY a.role = 'screenshot' DESC, a.id LIMIT 1) AS shot
     FROM items i LEFT JOIN labels l ON l.id = i.label_id LEFT JOIN projects p ON p.id = i.project_id
     WHERE i.id IN (SELECT value FROM json_each(?1))`,
  )
    .bind(list(ids))
    .all();
  return new Map(results.map((r) => [r.id, { ...r, key: keyOf(r.kind, r.id) }]));
}

export async function deliverDigests(env, dir, now, kit, { all = false } = {}) {
  const at = new Date(now).toISOString();
  const due = await (all
    ? env.DB.prepare("SELECT email, due_at FROM digest_state WHERE due_at IS NOT NULL ORDER BY due_at LIMIT ?1").bind(DIGEST.perRun)
    : env.DB.prepare("SELECT email, due_at FROM digest_state WHERE due_at IS NOT NULL AND due_at <= ?1 ORDER BY due_at LIMIT ?2").bind(at, DIGEST.perRun)
  ).all();
  const provider = mailer(env, mailSettings(env, dir.mail));
  let sent = 0;
  for (const row of due.results) {
    const top = (await env.DB.prepare("SELECT max(id) AS top FROM digest_events WHERE email = ?1").bind(row.email).first())?.top ?? null;
    const claim = await env.DB.prepare("UPDATE digest_state SET due_at = NULL WHERE email = ?1 AND due_at = ?2").bind(row.email, row.due_at).run();
    if (!claim.meta.changes || top === null) continue;
    const drop = env.DB.prepare("DELETE FROM digest_events WHERE email = ?1 AND id <= ?2").bind(row.email, top);
    const on = await env.DB.prepare("SELECT 1 AS on_ FROM email_on WHERE email = ?1").bind(row.email).first();
    if (!on || !provider) {
      await drop.run();
      continue;
    }
    const { results } = await env.DB.prepare("SELECT id, item_id, detail_json FROM digest_events WHERE email = ?1 AND id <= ?2 ORDER BY id").bind(row.email, top).all();
    const events = results.map((r) => ({ id: r.id, item_id: r.item_id, detail: JSON.parse(r.detail_json) }));
    const named = await profileNames(env.DB, events.map((e) => e.detail.actor && e.detail.actor.email));
    for (const e of events) if (e.detail.actor && named.has(String(e.detail.actor.email).toLowerCase())) e.detail.actor.name = named.get(String(e.detail.actor.email).toLowerCase());
    const cards = await cardsOf(env, events.map((e) => e.item_id), kit.keyOf);
    const entries = mergeCards(await stillHeard(env, dir, row.email, events, cards, kit.managers(env)), cards);
    if (entries.length === 0) {
      await drop.run();
      continue;
    }
    const home = kit.appHost(env);
    const base = home ? `https://${home}` : null;
    for (const e of entries) {
      const links = kit.cardLinks(env, e.card.key);
      e.card.link = links ? links.url : base || "";
      e.card.app = links ? links.app_url : null;
      e.card.thumb = e.card.shot && base ? `${base}/_p99/mail?i=${await kit.imageToken(env, e.card.shot, row.email)}` : null;
    }
    const offLink = base ? `${base}/_p99/mail?off=${await kit.offToken(env, row.email)}` : null;
    const theme = null;
    const message = {
      to: row.email,
      ...composeDigest({ to: row.email, entries, space: kit.spaceName(env), offLink, theme, base }),
      ...(offLink ? { headers: { "List-Unsubscribe": `<${offLink}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } } : {}),
    };
    let outcome;
    try {
      outcome = await provider.send([message], `p99-digest-${await kit.hash(`${row.email}\n${top}`)}`);
    } catch (error) {
      outcome = { ok: false, status: "error" };
      console.error(`a digest failed: ${error.message}`);
    }
    if (!outcome.ok) {
      const retry = new Date(now + DIGEST.retry).toISOString();
      await env.DB.prepare("UPDATE digest_state SET due_at = CASE WHEN due_at IS NULL OR due_at > ?2 THEN ?2 ELSE due_at END WHERE email = ?1").bind(row.email, retry).run();
      console.error(`a digest of ${entries.length} cards failed with ${outcome.status}`);
      continue;
    }
    sent += 1;
    const day = localDay(now);
    const log = entries.map((e) => ({ item_id: e.card.id, detail: JSON.stringify({ to: row.email, template: "digest", cards: entries.length, ok: true }) }));
    await env.DB.batch([
      drop,
      env.DB.prepare("UPDATE digest_state SET last_at = ?2, sent = CASE WHEN day = ?3 THEN sent + 1 ELSE 1 END, day = ?3 WHERE email = ?1").bind(row.email, at, day),
      env.DB.prepare(
        `INSERT INTO events (item_id, actor_email, kind, detail_json, internal, at)
         SELECT json_extract(value, '$.item_id'), NULL, 'mail', json_extract(value, '$.detail'), 1, ?2 FROM json_each(?1)`,
      ).bind(JSON.stringify(log), at),
    ]);
  }
  return sent;
}

export async function nextDue(env) {
  const row = await env.DB.prepare("SELECT min(due_at) AS due FROM digest_state WHERE due_at IS NOT NULL").first();
  return row && row.due ? Date.parse(row.due) : null;
}

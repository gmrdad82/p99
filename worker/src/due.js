import { K } from "./kit.js";

export const DUE_RULE = "due must be a day like 2026-12-24, today, tomorrow, a weekday such as fri, or none";
export const DUE_FOR = "lower(COALESCE(i.assignee, i.reporter_email))";

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
const SHORT = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
const LONG = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
const TURN_MINUTES = 15;
const formats = new Map();

export function zoneOf(env) {
  const asked = typeof env?.TIME_ZONE === "string" ? env.TIME_ZONE.trim() : "";
  if (!asked) return "UTC";
  try {
    clockIn(asked);
    return asked;
  } catch {
    return "UTC";
  }
}

function clockIn(zone) {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-GB", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    formats.set(zone, format);
  }
  return format;
}

function partsIn(zone, at) {
  return Object.fromEntries(clockIn(zone).formatToParts(new Date(at)).map((p) => [p.type, p.value]));
}

export function dayIn(zone, at) {
  const p = partsIn(zone, at);
  return `${p.year}-${p.month}-${p.day}`;
}

export function spaceDay(c) {
  c.today ??= dayIn(zoneOf(c.env), c.now);
  return c.today;
}

export function addDays(day, n) {
  const [y, m, d] = day.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

function realDay(text) {
  const m = DAY.exec(text);
  if (!m) return false;
  const [y, mo, d] = m.slice(1).map(Number);
  const date = new Date(Date.UTC(y, mo - 1, d));
  return y >= 2000 && date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

export function dueAsked(raw, today) {
  if (raw === null) return null;
  if (typeof raw !== "string") K.fail(400, DUE_RULE);
  const word = raw.trim().toLowerCase();
  if (word === "none") return null;
  if (word === "today") return today;
  if (word === "tomorrow") return addDays(today, 1);
  const named = SHORT.includes(word) ? SHORT.indexOf(word) : LONG.indexOf(word);
  if (named >= 0) {
    const [y, m, d] = today.split("-").map(Number);
    const now = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return addDays(today, (named - now + 7) % 7);
  }
  if (realDay(word)) return word;
  return K.fail(400, DUE_RULE);
}

export function isOverdue(due, today, open = true) {
  return Boolean(due) && Boolean(open) && due < today;
}

export function dueFields(row, today, open) {
  return { due: row.due ?? null, due_from: dueFrom(row), overdue: isOverdue(row.due, today, open) };
}

export function dueFrom(row) {
  return row.due ? (row.due_set ?? String(row.created_at ?? "").slice(0, 10)) || null : null;
}

export function unseenSql(email) {
  return `NOT EXISTS (SELECT 1 FROM seen s WHERE s.email = ${email} AND s.item_id = i.id)`;
}

const DATED = "i.due IS NOT NULL AND i.open = 1";
const FILED_BY = "lower(i.reporter_email)";
export const UNSHELVED = "(i.project_id IS NULL OR i.project_id NOT IN (SELECT id FROM projects WHERE archived_at IS NOT NULL))";

export function datedParts(email) {
  return [
    { from: "items i INDEXED BY items_due_for", where: `${DUE_FOR} = ${email} AND ${DATED}` },
    { from: "items i INDEXED BY items_due_filed", where: `${FILED_BY} = ${email} AND i.assignee IS NOT NULL AND lower(i.assignee) <> ${email} AND ${DATED}` },
  ];
}

export function dueWaitingSql(email) {
  return `(${DUE_FOR} = ${email} OR ${FILED_BY} = ${email}) AND ${DATED} AND ${UNSHELVED}`;
}

export function noMentionSql(email) {
  return `NOT EXISTS (SELECT 1 FROM mentions m WHERE m.email = ${email} AND m.item_id = i.id AND m.dismissed_at IS NULL)`;
}

export function turned(zone, at) {
  const p = partsIn(zone, at);
  return Number(p.hour) === 0 && Number(p.minute) < TURN_MINUTES;
}

export const DUE_TURN_SQL = `SELECT i.id, i.kind, i.title, i.project_id, i.due,
    (SELECT p.name FROM projects p WHERE p.id = i.project_id) AS project,
    (SELECT pe.username FROM people pe WHERE pe.email = ${DUE_FOR}) AS username
  FROM items i WHERE i.open = 1 AND i.due IS NOT NULL AND i.due IN (?1, ?2) ORDER BY i.due, i.id`;

export async function dueTurn(env, at) {
  const zone = zoneOf(env);
  if (!turned(zone, at)) return [];
  const today = dayIn(zone, at);
  const { results } = await env.DB.prepare(DUE_TURN_SQL).bind(today, addDays(today, 1)).all();
  const now = new Date(at).toISOString();
  return results.map((row) => ({
    type: "due",
    key: K.keyOf(row.kind, row.id),
    title: row.title,
    by: null,
    at: now,
    projects: row.project_id === null || row.project_id === undefined ? [] : [row.project_id],
    project: row.project ?? null,
    due: row.due,
    today: row.due === today,
    to: row.username ?? null,
  }));
}

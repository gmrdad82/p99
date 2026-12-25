import { agentOf } from "./agents.js";
import { avatarUrl } from "./avatars.js";
import { personOf } from "./cards.js";
import { UNKNOWN } from "./usernames.js";

export const TOOK_PART_SQL = `(SELECT json_group_array(json(p.v)) FROM (
    SELECT json_array(max(t.id), t.at, t.email, t.agent, t.via) AS v FROM (
      SELECT e.id, e.at, lower(e.actor_email) AS email, e.actor_agent AS agent, e.actor_via AS via FROM events e
      WHERE e.item_id = items.id AND e.actor_email IS NOT NULL AND e.kind <> 'mail'
      UNION ALL
      SELECT cm.id - 1000000000000, cm.created_at, lower(cm.author_email), cm.author_agent, cm.author_via FROM comments cm
      WHERE cm.item_id = items.id AND cm.to_agent IS NULL
    ) t GROUP BY t.email, t.agent, t.via ORDER BY max(t.id) DESC LIMIT 100) p)`;

export const RENAME_PEOPLE_SQL = "UPDATE items SET people = replace(people, json_quote(?1), json_quote(?2)) WHERE instr(people, json_quote(?1)) > 0";

function stored(text) {
  try {
    const rows = JSON.parse(text ?? "[]");
    return Array.isArray(rows) ? rows.filter(Array.isArray) : [];
  } catch {
    return [];
  }
}

export function tookPart(row) {
  const rows = stored(row.people).sort((a, b) => b[0] - a[0]);
  const filed = [0, row.created_at, String(row.reporter_email ?? "").toLowerCase(), row.reporter_agent, row.reporter_via];
  const all = rows.length > 0 && rows[0][0] > 0 ? [...rows, filed] : [filed, ...rows];
  const seen = new Set();
  const out = [];
  for (const [, at, email, agent, via] of all) {
    if (!email || email === UNKNOWN.email) continue;
    const who = JSON.stringify([email, agent ? agentOf(via).id : null]);
    if (seen.has(who)) continue;
    seen.add(who);
    out.push({ at, email, agent: agent ? 1 : 0, via: agent ? (via ?? null) : null });
  }
  return out;
}

export function peopleOut(p) {
  return { ...personOf(p.name, p.username, p.agent, p.via), avatar: p.avatar ?? null, at: p.at };
}

export async function readPeople(DB, people) {
  const emails = [...new Set(people.map((p) => p.email))];
  if (emails.length === 0) return;
  const { results } = await DB.prepare("SELECT email, username, name, avatar FROM people WHERE email IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(emails)).all();
  const known = new Map(results.map((r) => [r.email, r]));
  for (const p of people) {
    const found = known.get(p.email);
    if (found) Object.assign(p, { name: found.name || null, username: found.username, avatar: avatarUrl(found.username, found.avatar ?? null) });
  }
}

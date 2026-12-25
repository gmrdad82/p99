import { hashOf } from "./etag.js";

const VERSION = 3;
const HOURS = 6;
export const GONE_SQL = "SELECT seq, item_id FROM gone_items WHERE seq > ?1 ORDER BY seq";
export const SEQ_SQL = "SELECT COALESCE(max(seq), 0) AS seq FROM gone_items";

function store() {
  return typeof caches === "undefined" ? null : caches.default;
}

async function keyOf(c, part) {
  return new Request(`https://${c.url.hostname}/_p99/snap/${await hashOf(JSON.stringify([VERSION, part]))}`);
}

export async function readSnap(c, part) {
  const cache = c.ctx ? store() : null;
  if (!cache) return { cache: null, key: null, snap: null };
  const key = await keyOf(c, part);
  const hit = await cache.match(key).catch(() => null);
  const snap = hit ? await hit.json().catch(() => null) : null;
  const fresh = snap && snap.v === VERSION && Date.parse(c.now) - Date.parse(snap.made) < HOURS * 36e5 && Date.parse(c.now) >= Date.parse(snap.made);
  return { cache, key, snap: fresh ? snap : null };
}

export function keepSnap(c, at, snap) {
  if (!at.cache) return;
  const kept = new Response(JSON.stringify({ v: VERSION, ...snap }), {
    headers: { "content-type": "application/json", "cache-control": `public, max-age=${HOURS * 3600}` },
  });
  c.ctx.waitUntil(at.cache.put(at.key, kept).catch(() => {}));
}

export function applyDelta(rows, delta, gone) {
  const byId = new Map(rows.map((r) => [r.id, r]));
  for (const id of gone) byId.delete(id);
  for (const r of delta) {
    const { present, ...row } = r;
    if (present) byId.set(row.id, row);
    else byId.delete(row.id);
  }
  return [...byId.values()];
}

const dated = (r) => r.open === 0 && r.closed_at !== null && r.closed_at !== undefined;

export function shiftGroups(groups, before, delta, gone, newer, nameOf) {
  const n = new Map(groups.map((g) => [JSON.stringify([g.project ?? null, g.mark ?? null, String(g.year)]), { ...g }]));
  const bump = (r, by) => {
    const k = JSON.stringify([nameOf(r.project_id), r.mark ?? null, String(r.closed_at).slice(0, 4)]);
    const g = n.get(k) ?? { project: nameOf(r.project_id), mark: r.mark ?? null, year: String(r.closed_at).slice(0, 4), n: 0 };
    g.n += by;
    n.set(k, g);
  };
  const leave = (was) => {
    if (was.open === 0 && !dated(was)) return false;
    if (dated(was)) bump(was, -1);
    return true;
  };
  const seen = new Set();
  for (const id of gone) {
    const was = before.get(id);
    if (!was || !leave(was)) return null;
    seen.add(id);
  }
  for (const r of delta) {
    if (seen.has(r.id)) return null;
    const was = before.get(r.id);
    if (!was && r.id <= newer) return null;
    if (was && !leave(was)) return null;
    if (r.present && r.open === 0 && !dated(r)) return null;
    if (r.present && dated(r)) bump(r, 1);
  }
  const order = (a, b) => (a === b ? 0 : a === null ? -1 : b === null ? 1 : a < b ? -1 : 1);
  return [...n.values()].filter((g) => g.n > 0).sort((a, b) => order(a.project, b.project) || order(a.mark, b.mark) || order(String(a.year), String(b.year)));
}

const closedFirst = (a, b) => (a.closed_at < b.closed_at ? 1 : a.closed_at > b.closed_at ? -1 : b.id - a.id);

export function trimDone(rows, cut) {
  const done = rows.filter(dated).sort(closedFirst);
  const recent = done.filter((r) => r.closed_at >= cut.since).length;
  const kept = new Set(done.slice(0, Math.max(cut.n, recent)).map((r) => r.id));
  return { rows: rows.filter((r) => !dated(r) || kept.has(r.id)), done: kept.size };
}

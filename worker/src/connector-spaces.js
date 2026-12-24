import { CAPS } from "./caps.js";
import { CLIENTS, OLD_TOKEN, iso } from "./connector-oauth.js";
import { WIRE_MS, answerOf, signedCall } from "./connector-wire.js";
import { markOf, recorded } from "./door-guard.js";
import { K } from "./kit.js";

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const MOST_SWEPT = 200;
const DAILY_HOUR = 4;
const MOST_TOLD = 40;
const NAME_CHARS = 64;

export function later(ctx, job) {
  const quiet = job.catch((error) => console.error(`connector later: ${error && error.message ? error.message : "failed"}`));
  if (ctx?.waitUntil) ctx.waitUntil(quiet);
  else return quiet;
}

const WHY = {
  [OLD_TOKEN]: "an old token was used again",
  client: "by the assistant",
  idle: "not used for too long",
  forgotten: "its person is in no space any more",
  removed: "no space was left in it",
  space: "no space was left in it",
};
const assistant = (row) => CLIENTS[row.client]?.name ?? row.client;

export function madeRecord(env, ctx, row, now) {
  return later(ctx, (async () => recorded(env.DB, now, "connection_made", await markOf(env, row.email), assistant(row)).run())());
}

export function endedRecord(env, ctx, rows, now, by) {
  const real = rows.filter((row) => row.started_at !== null);
  if (real.length === 0) return;
  const line = async (row) => {
    const why = WHY[by ?? row.ended_by];
    return recorded(env.DB, now, "connection_ended", await markOf(env, row.email), assistant(row) + (why ? `: ${why}` : ""));
  };
  return later(ctx, Promise.all(real.map(line)).then((lines) => env.DB.batch(lines)));
}

export const nameOf = (name, handle) => Array.from(K.clean(String(name ?? "")).replace(/\s+/g, " ").trim()).slice(0, NAME_CHARS).join("") || handle;

const NOT_OWN = "NOT EXISTS (SELECT 1 FROM door_spaces o WHERE o.handle = l.handle OR o.slug = l.handle) AND NOT EXISTS (SELECT 1 FROM spaces q WHERE q.slug = l.handle)";

export async function placesFor(env, email, handles, nowMs) {
  const { results } = await env.DB.prepare(
    `SELECT d.handle, d.name, d.url, p.key_hash AS link FROM door_spaces d JOIN spaces p ON p.slug = d.slug WHERE d.handle IN (SELECT value FROM json_each(?1))
     UNION ALL
     SELECT l.handle, l.name, l.url, l.key_hash FROM links l JOIN link_seats s ON s.handle = l.handle AND s.email = ?2 AND s.state = 'accepted'
      WHERE l.handle IN (SELECT value FROM json_each(?1)) AND l.state = 'live' AND coalesce(l.seen_at, l.linked_at) > ?3 AND ${NOT_OWN}`,
  )
    .bind(JSON.stringify(handles), email, iso(nowMs - CAPS.quietMs))
    .all();
  return new Map(results.map((row) => [row.handle, { ...row, name: nameOf(row.name, row.handle) }]));
}

export async function asked(env, place, call) {
  let timer;
  const late = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), WIRE_MS + 500);
  });
  const run = async () => {
    const request = await signedCall(env, place, call);
    return answerOf(await (env.ASK ? env.ASK.fetch(request) : fetch(request)), call.op);
  };
  try {
    return await Promise.race([run().catch(() => null), late]);
  } finally {
    clearTimeout(timer);
  }
}

export function heldRow(DB, place, ref, now, owner) {
  return DB.prepare(
    `INSERT INTO connection_spaces (handle, ref, connection_id, link, added_at, ended_at, ended_by)
     SELECT ?1, ?2, id, ?3, ?4, ?4, 'unfinished' FROM connections WHERE tag = ?5 AND grant_hash = ?6 AND ended_at IS NULL
     ON CONFLICT DO NOTHING`,
  ).bind(place.handle, ref, place.link, now, owner.tag, owner.hash);
}

export const toldRow = (DB, handle, ref, now) => DB.prepare("UPDATE connection_spaces SET told_at = ?3 WHERE handle = ?1 AND ref = ?2 AND ended_at IS NOT NULL").bind(handle, ref, now);

export const WHERE_NOW = `LEFT JOIN door_spaces d ON d.handle = x.handle LEFT JOIN spaces p ON p.slug = d.slug
       LEFT JOIN links l ON d.handle IS NULL AND l.handle = x.handle AND l.state = 'live'`;

export const sameLink = (row) => Boolean(row.link) && (Boolean(row.own) || row.link === row.made);

export async function tell(env, which, binds, most = MOST_TOLD) {
  const { results } = await env.DB.prepare(
    `SELECT x.handle, x.ref, x.link AS made, x.ended_by AS by, d.handle IS NOT NULL AS own, coalesce(d.url, l.url) AS url, coalesce(p.key_hash, l.key_hash) AS link FROM connection_spaces x ${WHERE_NOW}
      WHERE x.ended_at IS NOT NULL AND x.told_at IS NULL AND ${which} LIMIT ${most}`,
  )
    .bind(...binds)
    .all();
  if (results.length === 0) return;
  const answers = await Promise.all(results.map((row) => (sameLink(row) ? asked(env, row, { op: "end", ref: row.ref, by: row.by }) : true)));
  const done = results.filter((_, i) => answers[i] !== null);
  const now = iso(Date.now());
  if (done.length > 0) await env.DB.batch(done.map((row) => toldRow(env.DB, row.handle, row.ref, now)));
}

export const endAll = (DB, id, now, by) => DB.prepare("UPDATE connection_spaces SET ended_at = ?2, ended_by = ?3 WHERE connection_id = ?1 AND ended_at IS NULL").bind(id, now, by);
export const endIfEmpty = (DB, id, now, by) =>
  DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = ?3 WHERE id = ?1 AND ended_at IS NULL AND NOT EXISTS (SELECT 1 FROM connection_spaces x WHERE x.connection_id = ?1 AND x.ended_at IS NULL) RETURNING email, client, started_at").bind(id, now, by);

export function unlinkedRows(DB, handle, now) {
  return DB.prepare("UPDATE connection_spaces SET ended_at = ?2, ended_by = 'unlinked', told_at = ?2 WHERE handle = ?1 AND ended_at IS NULL").bind(handle, now);
}

const OF_PEOPLE = "handle = ?1 AND ended_at IS NULL AND connection_id IN (SELECT id FROM connections WHERE email IN (SELECT value FROM json_each(?2)))";

export function droppedRows(DB, handle, emails, now) {
  return DB.prepare(`UPDATE connection_spaces SET ended_at = ?3, ended_by = 'removed', told_at = ?3 WHERE ${OF_PEOPLE}`).bind(handle, JSON.stringify(emails), now);
}

export async function leftSpace(env, ctx, email, handle, nowMs) {
  const now = iso(nowMs);
  const { meta } = await env.DB.prepare(`UPDATE connection_spaces SET ended_at = ?3, ended_by = 'removed' WHERE ${OF_PEOPLE}`).bind(handle, JSON.stringify([email]), now).run();
  if (meta.changes > 0) await later(ctx, tell(env, "x.handle = ?1 AND x.ended_at = ?2", [handle, now]));
}

export async function forgetConnections(env, email, now = iso(Date.now())) {
  const [{ results: ending }] = await env.DB.batch([
    env.DB.prepare("SELECT email, client, started_at FROM connections WHERE email = ?1 AND ended_at IS NULL").bind(email),
    env.DB.prepare("UPDATE connection_spaces SET ended_at = ?2, ended_by = 'forgotten' WHERE ended_at IS NULL AND connection_id IN (SELECT id FROM connections WHERE email = ?1)").bind(email, now),
    env.DB.prepare("DELETE FROM connection_spaces WHERE told_at IS NOT NULL AND connection_id IN (SELECT id FROM connections WHERE email = ?1)").bind(email),
    env.DB.prepare("DELETE FROM connections WHERE email = ?1 AND NOT EXISTS (SELECT 1 FROM connection_spaces x WHERE x.connection_id = connections.id)").bind(email),
    env.DB.prepare("UPDATE connections SET email = '', return_to = '', access_hash = NULL, refresh_hash = NULL, ended_at = coalesce(ended_at, ?2), ended_by = coalesce(ended_by, 'forgotten') WHERE email = ?1").bind(email, now),
  ]);
  await endedRecord(env, null, ending, now, "forgotten");
}

export async function sweepConnections(env, nowDate) {
  if (nowDate.getUTCMinutes() >= 15) return;
  const nowMs = nowDate.getTime();
  const now = iso(nowMs);
  const past = iso(nowMs - 90 * DAY);
  const { DB } = env;
  const daily = nowDate.getUTCHours() === DAILY_HOUR;
  const [quiet, ...rest] = await DB.batch([
    DB.prepare(
      `UPDATE connections SET ended_at = ?1, ended_by = CASE WHEN started_at IS NULL THEN 'unfinished' ELSE 'idle' END
        WHERE id IN (SELECT id FROM connections WHERE ended_at IS NULL AND (until <= ?1 OR (started_at IS NULL AND grant_until <= ?2) OR (started_at IS NOT NULL AND refresh_until <= ?1)) LIMIT ${MOST_SWEPT})
        RETURNING email, client, started_at, ended_by`,
    ).bind(now, iso(nowMs - 15 * MINUTE)),
    ...(daily ? dailyRows(DB, now) : []),
    DB.prepare(
      `UPDATE connection_spaces SET ended_at = ?1, ended_by = (SELECT CASE WHEN c.ended_by IN ('idle', 'unfinished') THEN c.ended_by ELSE 'person' END FROM connections c WHERE c.id = connection_id)
        WHERE ended_at IS NULL AND connection_id IN (SELECT id FROM connections WHERE ended_at IS NOT NULL)`,
    ).bind(now),
    DB.prepare("UPDATE connection_spaces SET told_at = ?1 WHERE ended_at IS NOT NULL AND told_at IS NULL AND connection_id IN (SELECT id FROM connections WHERE until <= ?1)").bind(now),
    DB.prepare("DELETE FROM connection_spaces WHERE told_at IS NOT NULL AND connection_id IN (SELECT id FROM connections WHERE ended_at <= ?1 OR email = '')").bind(past),
    DB.prepare("DELETE FROM connections WHERE (ended_at <= ?1 OR email = '') AND NOT EXISTS (SELECT 1 FROM connection_spaces x WHERE x.connection_id = connections.id)").bind(past),
  ]);
  await endedRecord(env, null, [...quiet.results, ...(daily ? rest[1].results : [])], now);
  await tell(env, "(x.ended_at = ?1 OR x.ended_at <= ?2) ORDER BY random()", [now, iso(nowMs - 10 * MINUTE)]);
}

function dailyRows(DB, now) {
  return [
    DB.prepare(
      `UPDATE connection_spaces SET ended_at = ?1, ended_by = 'unlinked', told_at = ?1
        WHERE ended_at IS NULL AND NOT EXISTS (SELECT 1 FROM door_spaces d JOIN spaces p ON p.slug = d.slug WHERE d.handle = connection_spaces.handle)
          AND NOT EXISTS (SELECT 1 FROM links l WHERE l.handle = connection_spaces.handle AND l.state = 'live' AND l.key_hash = connection_spaces.link)`,
    ).bind(now),
    DB.prepare(
      `UPDATE connections SET ended_at = ?1, ended_by = 'removed'
        WHERE ended_at IS NULL AND started_at IS NOT NULL AND NOT EXISTS (SELECT 1 FROM connection_spaces x WHERE x.connection_id = connections.id AND x.ended_at IS NULL)
        RETURNING email, client, started_at, ended_by`,
    ).bind(now),
  ];
}

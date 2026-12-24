import { same } from "./bytes.js";
import { CAPS } from "./caps.js";
import { BUMP, keyed, seen } from "./door-id.js";
import { ipOf } from "./kit.js";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const CODE_MS = 10 * MINUTE_MS;
const LONG_MS = 12 * HOUR_MS;
const LONG = "long";
const LETTERS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const SHORT_RULE = /^\d{6}$/;
const LONG_RULE = /^[0-9A-HJKMNP-TV-Z]{16}$/;
const BROWSER_KEY = /^[A-Za-z0-9_-]{43}$/;
const TRIES = { own: 5, others: 3 };

export function typed(raw) {
  const code = typeof raw === "string" ? raw.slice(0, 64).replace(/[\s-]/g, "").toUpperCase() : "";
  return SHORT_RULE.test(code) || LONG_RULE.test(code) ? code : null;
}

function newCode(long) {
  if (long) return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => LETTERS[b % LETTERS.length]).join("");
  const [n] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 1000000).padStart(6, "0");
}

export function codeHash(env, email, code) {
  return keyed(env, `code:${email}:${code}`);
}

export async function askerOf(env, request, email, given) {
  const caller = `c:${await keyed(env, `asker:${email}:${ipOf(request)}`)}`;
  const mark = typeof given === "string" && BROWSER_KEY.test(given) ? await keyed(env, `known:${email}:${given}`) : "";
  const row = await env.DB.prepare("SELECT 1 AS held FROM door_known WHERE key = ?1").bind(mark).first();
  const known = row !== null;
  return { caller, mark, known, lane: known ? `k:${mark}` : caller };
}

async function bumps(env, pairs, nowMs) {
  const now = new Date(nowMs).toISOString();
  const keys = await Promise.all(pairs.map(([key]) => keyed(env, `try:${key}`)));
  const done = await env.DB.batch(pairs.map(([, slot], i) => env.DB.prepare(BUMP).bind(keys[i], slot, now)));
  return done.map((r) => Number(r.results[0].n));
}

export async function share(env, email, asker, nowMs) {
  const [minute, hour, day] = [MINUTE_MS, HOUR_MS, DAY_MS].map((ms) => Math.floor(nowMs / ms));
  const { lane, known } = asker;
  const [now] = await bumps(env, [[`ask-now:${lane}`, minute]], nowMs);
  if (now > 1) return { send: false, over: false, longer: (await seen(env, `mail-day:${known ? lane : email}`, day)) > 1 };
  const most = known ? [CAPS.signInMailsPerEmailHour, CAPS.signInMailsPerEmailDay] : [CAPS.signInMailsPerCallerHour, CAPS.signInMailsPerCallerDay];
  const [inHour, inDay] = await bumps(env, [[`mail:${lane}`, hour], [`mail-day:${lane}`, day]], nowMs);
  let over = inHour > most[0] || inDay > most[1];
  let longer = over || (known && inDay > 1);
  if (!over && !known) {
    const [everyHour, everyDay] = await bumps(env, [[`mail:${email}`, hour], [`mail-day:${email}`, day]], nowMs);
    over = everyHour > CAPS.signInMailsPerEmailHour || everyDay > CAPS.signInMailsPerEmailDay;
    longer = everyDay > 1;
  }
  return { send: true, over, longer };
}

export async function madeCode(env, email, asker, over, nowMs, mayMail) {
  const now = new Date(nowMs).toISOString();
  const { results: held } = await env.DB.prepare("SELECT lane, expires_at, sent_at FROM door_mailed WHERE email = ?1").bind(email).all();
  if (held.some((r) => r.lane === asker.lane && nowMs - Date.parse(r.sent_at) < MINUTE_MS)) return null;
  const [mailing] = await bumps(env, [[`mail-now:${email}`, Math.floor(nowMs / MINUTE_MS)]], nowMs);
  const mayBeLong = mailing === 1 && !held.some((r) => r.lane === LONG && r.expires_at > now);
  if (over && !mayBeLong) return null;
  const may = await mayMail(mayBeLong);
  if (!may) return null;
  const long = over || may === LONG;
  const code = newCode(long);
  await env.DB.prepare(
    `INSERT INTO door_mailed (email, lane, hash, expires_at, sent_at, own, others) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)
     ON CONFLICT (email, lane) DO UPDATE SET hash = excluded.hash, expires_at = excluded.expires_at, sent_at = excluded.sent_at, own = 0, others = 0`,
  )
    .bind(email, long ? LONG : asker.lane, await codeHash(env, email, code), new Date(nowMs + (long ? LONG_MS : CODE_MS)).toISOString(), now)
    .run();
  return { code: long ? code.match(/.{4}/g).join("-") : code, long };
}

export async function matched(env, email, asker, code, now) {
  const right = await codeHash(env, email, code);
  const among = (rows) => rows.reduce((found, r) => (same(r.hash, right) ? r : found), null);
  if (LONG_RULE.test(code)) {
    const { results } = await env.DB.prepare("SELECT lane, hash FROM door_mailed WHERE email = ?1 AND lane = ?2 AND expires_at > ?3").bind(email, LONG, now).all();
    return among(results);
  }
  const own = await env.DB.prepare("UPDATE door_mailed SET own = own + 1 WHERE email = ?1 AND lane IN (?2, ?3) AND expires_at > ?4 AND own < ?5 RETURNING lane, hash")
    .bind(email, asker.caller, `k:${asker.mark}`, now, TRIES.own)
    .all();
  const mine = among(own.results);
  if (mine) return mine;
  const others = await env.DB.prepare("UPDATE door_mailed SET others = others + 1 WHERE email = ?1 AND lane LIKE 'c:%' AND lane <> ?2 AND expires_at > ?3 AND others < ?4 RETURNING lane, hash")
    .bind(email, asker.caller, now, TRIES.others)
    .all();
  const theirs = among(others.results);
  if (theirs) return theirs;
  await env.DB.prepare("DELETE FROM door_mailed WHERE email = ?1 AND own >= ?2").bind(email, TRIES.own).run();
  return null;
}

export function givenBack(env, email, row) {
  return env.DB.prepare("UPDATE door_mailed SET own = max(own - 1, 0), others = max(others - 1, 0) WHERE email = ?1 AND lane = ?2").bind(email, row.lane).run();
}

export async function taken(env, email, row) {
  const [gone] = await env.DB.batch([
    env.DB.prepare("DELETE FROM door_mailed WHERE email = ?1 AND lane = ?2 AND hash = ?3 RETURNING email").bind(email, row.lane, row.hash),
  ]);
  if (gone.results.length === 0) return false;
  await env.DB.prepare("DELETE FROM door_mailed WHERE email = ?1").bind(email).run();
  return true;
}

export function oldCodes(DB, now) {
  return [DB.prepare("DELETE FROM door_codes WHERE expires_at <= ?1").bind(now), DB.prepare("DELETE FROM door_mailed WHERE expires_at <= ?1").bind(now)];
}

export function codeMail({ code, long }) {
  const never = "Never give it to anyone: P99 never asks for it.";
  const body = (first, said) => ({
    text: `${first} ${code}.\n\n${said}\n`,
    html: `<p style="font:16px/1.5 system-ui,sans-serif">${first}</p><p style="font:700 ${long ? 22 : 32}px/1.3 ui-monospace,monospace;letter-spacing:${long ? 1 : 4}px">${code}</p><p style="font:14px/1.5 system-ui,sans-serif;color:#555">${said}</p>`,
  });
  if (!long) return { subject: "Your P99 sign-in code", ...body("Your P99 sign-in code is", `It works once, for 10 minutes. If you didn't ask for it, ignore this mail. ${never}`) };
  return {
    subject: "Your longer P99 sign-in code",
    ...body("Your longer P99 sign-in code is", `Codes were asked for with your e-mail several times, so this one stays good for 12 hours, whoever else asks. It works once. On the sign-in page, press "I have a longer code" and enter it; in a terminal, give it after --code. If you didn't ask for it, ignore this mail: nobody gets in without it. ${never}`),
  };
}

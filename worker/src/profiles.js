import { K, companionOf, desktopFirst, json } from "./kit.js";
import { base64, fromBase64Url, memberMessage } from "./bytes.js";
import { realNow } from "./clock.js";
import { peopleOf } from "./people.js";
import { avatarVersion } from "./avatars.js";
import { prefsOf } from "./prefs.js";

export const FRESH_MS = 30 * 1000;
const TIMEOUT_MS = 2500;
const CLAIMS_PER_PULL = 5;
const STORE_MS = 25 * 1000;
const DOWN = "the profile store doesn't answer; try again in a moment";
export const NO_STORE = "this space is linked to no profile store";
const SKEW_S = 60;
let verifying = { x: "", key: null };

let pulledAt = -Infinity;

export function forgetPull() {
  pulledAt = -Infinity;
}

export function profilesOn(env) {
  return Boolean(env.PROFILES_KEY && (env.PROFILES_URL || env.PROFILES));
}

async function ask(env, method, path, { body, bytes, type, email, timeout = TIMEOUT_MS } = {}) {
  const headers = { authorization: `Bearer ${env.PROFILES_KEY}`, "x-p99-space": env.SPACE || "main" };
  if (email) headers["x-p99-email"] = email;
  if (body !== undefined) headers["content-type"] = "application/json";
  if (bytes) headers["content-type"] = type;
  const request = new Request(new URL(`/id/store${path}`, env.PROFILES_URL || "https://profiles.invalid"), {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : bytes,
    signal: AbortSignal.timeout(timeout),
  });
  return env.PROFILES ? env.PROFILES.fetch(request) : fetch(request);
}

export async function storeCall(env, method, path, body) {
  if (!profilesOn(env)) K.fail(404, NO_STORE);
  let response;
  try {
    response = await ask(env, method, path, { body, timeout: STORE_MS });
  } catch {
    K.fail(503, DOWN);
  }
  const answer = await response.json().catch(() => ({}));
  if (!response.ok) K.fail(response.status, answer.error || DOWN);
  return answer;
}

async function claim(env, email, name, again = false) {
  const local = await env.DB.prepare("SELECT username, avatar FROM people WHERE email = ?1").bind(email).first();
  if (!local) return null;
  const body = { email, name: name || "", username: local.username };
  if (again) body.again = true;
  const object = local.avatar ? await env.BUCKET.get(local.avatar) : null;
  if (object) body.avatar = { type: object.httpMetadata?.contentType, data: base64(new Uint8Array(await object.arrayBuffer())) };
  const response = await ask(env, "POST", "/claim", { body });
  if (!response.ok) throw new Error(`profile claim: ${response.status}`);
  return (await response.json()).profile;
}

async function apply(env, p) {
  let renamed = false;
  let moved = false;
  if (p.name) {
    const [done] = await env.DB.batch([
      env.DB.prepare("UPDATE codes SET name = ?2 WHERE lower(email) = ?1 AND revoked_at IS NULL AND name IS NOT ?2").bind(p.email, p.name),
      env.DB.prepare("UPDATE people SET name = ?2 WHERE email = ?1 AND name IS NOT ?2").bind(p.email, p.name),
    ]);
    renamed = Number(done.meta?.changes ?? 0) > 0;
  }
  try {
    const done = await env.DB.prepare("UPDATE people SET username = ?2 WHERE email = ?1 AND username <> ?2").bind(p.email, p.username).run();
    moved = Number(done.meta?.changes ?? 0) > 0;
  } catch (error) {
    if (!K.isUniqueViolation(error)) throw error;
  }
  if (p.prefs) await env.DB.prepare("UPDATE people SET prefs = ?2 WHERE email = ?1 AND prefs IS NOT ?2").bind(p.email, JSON.stringify(prefsOf(p.prefs))).run();
  const local = await env.DB.prepare("SELECT rowid AS id, avatar FROM people WHERE email = ?1").bind(p.email).first();
  if (local && avatarVersion(local.avatar) !== p.avatar) {
    if (!p.avatar) {
      await env.DB.prepare("UPDATE people SET avatar = NULL WHERE email = ?1").bind(p.email).run();
      if (local.avatar) await env.BUCKET.delete(local.avatar);
      moved = true;
    } else {
      const response = await ask(env, "POST", "/avatar/read", { body: { email: p.email } });
      if (response.ok) {
        const key = `avatars/${local.id}/${p.avatar}`;
        await env.BUCKET.put(key, new Uint8Array(await response.arrayBuffer()), { httpMetadata: { contentType: response.headers.get("content-type") } });
        await env.DB.prepare("UPDATE people SET avatar = ?2 WHERE email = ?1").bind(p.email, key).run();
        if (local.avatar) await env.BUCKET.delete(local.avatar);
        moved = true;
      }
    }
  }
  return { renamed, changed: renamed || moved };
}

export async function pull(env, now) {
  const { results } = await env.DB.prepare("SELECT lower(email) AS email, name FROM codes WHERE revoked_at IS NULL ORDER BY id").all();
  const members = new Map(results.map((r) => [r.email, r.name || ""]));
  for (const email of K.managersOf(env)) if (!members.has(email)) members.set(email, "");
  if (members.size > 0) await peopleOf(env.DB, [...members].map(([email, name]) => ({ email, name })), now);
  const response = await ask(env, "POST", "/read", { body: { emails: [...members.keys()], all: true } });
  if (!response.ok) throw new Error(`profile read: ${response.status}`);
  const { profiles, forgotten } = await response.json();
  const gone = Array.isArray(forgotten) ? forgotten.filter((email) => members.has(email)) : [];
  for (const email of gone) await forgetPicture(env, email);
  const seen = new Set(gone);
  let renamed = false;
  let changed = false;
  const took = (got) => {
    renamed = got.renamed || renamed;
    changed = got.changed || changed;
  };
  for (const p of profiles) {
    if (!members.has(p.email)) continue;
    seen.add(p.email);
    took(await apply(env, p));
  }
  const unclaimed = [...members.keys()].filter((email) => !seen.has(email)).slice(0, CLAIMS_PER_PULL);
  for (const email of unclaimed) {
    const p = await claim(env, email, members.get(email));
    if (p) took(await apply(env, p));
  }
  if (renamed) K.forgetCodes();
  if (changed && K.peopleMoved) await K.peopleMoved(env);
}

export async function freshen(env, now, at = Date.now()) {
  if (!profilesOn(env) || at - pulledAt < FRESH_MS) return;
  pulledAt = at;
  try {
    await pull(env, now);
  } catch (error) {
    console.warn(`profiles: kept the last copy (${error && error.message ? error.message : error})`);
  }
}

async function written(c, response) {
  if (response.ok) return (await response.json()).profile;
  if (response.status === 400 || response.status === 409 || response.status === 413) {
    const { error } = await response.json().catch(() => ({}));
    K.fail(response.status, error || DOWN);
  }
  return undefined;
}

async function send(c, make) {
  const email = String(c.actor.email).toLowerCase();
  try {
    let response = await make(email);
    if (response.status === 404) {
      await peopleOf(c.env.DB, [{ email, name: c.actor.name }], c.now);
      await claim(c.env, email, c.actor.name, true);
      response = await make(email);
    }
    const profile = await written(c, response);
    if (profile !== undefined) return profile;
  } catch (error) {
    if (error instanceof K.Failure) throw error;
  }
  K.fail(503, DOWN);
}

export async function pushProfile(c, asked) {
  if (!profilesOn(c.env)) return null;
  return send(c, (email) => ask(c.env, "POST", "/set", { body: { email, ...asked } }));
}

export async function pushAvatar(c, type, bytes) {
  if (!profilesOn(c.env)) return null;
  return send(c, (email) => ask(c.env, "PUT", "/avatar", { bytes, type, email }));
}

export async function dropAvatar(c) {
  if (!profilesOn(c.env)) return null;
  return send(c, (email) => ask(c.env, "DELETE", "/avatar", { email }));
}

async function isMember(env, email) {
  if (K.managersOf(env).includes(email)) return true;
  return Boolean(await env.DB.prepare("SELECT 1 FROM codes WHERE lower(email) = ?1 AND revoked_at IS NULL LIMIT 1").bind(email).first());
}

async function isSignedIn(env, email) {
  return Boolean(
    await env.DB.prepare(
      "SELECT 1 FROM app_sessions s JOIN codes c ON c.id = s.code_id AND c.revoked_at IS NULL WHERE lower(c.email) = ?1 AND s.expires_at > ?2 LIMIT 1",
    )
      .bind(email, new Date().toISOString())
      .first(),
  );
}

async function refresh(env, email) {
  const response = await ask(env, "POST", "/read", { body: { emails: [email] } });
  if (!response.ok) throw new Error(`profile read: ${response.status}`);
  const { profiles } = await response.json();
  let renamed = false;
  let changed = false;
  for (const p of profiles) {
    if (p.email !== email) continue;
    const got = await apply(env, p);
    renamed = got.renamed || renamed;
    changed = got.changed || changed;
  }
  if (renamed) K.forgetCodes();
  if (changed && K.peopleMoved) await K.peopleMoved(env);
}

async function verifier(env) {
  const x = String(env.PROFILES_SIGN_PUBLIC || "");
  if (!x) return null;
  if (verifying.x !== x) verifying = { x, key: await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", x }, { name: "Ed25519" }, false, ["verify"]) };
  return verifying.key;
}

async function storeSigned(request, env) {
  if (request.method !== "POST") return null;
  const time = request.headers.get("x-p99-time") || "";
  const signature = fromBase64Url(request.headers.get("x-p99-sign") || "");
  const body = await request.text();
  if (!/^\d{1,12}$/.test(time) || Math.abs(realNow() / 1000 - Number(time)) > SKEW_S || !signature || body.length > 4096) return null;
  const key = await verifier(env).catch(() => null);
  if (!key || !(await crypto.subtle.verify("Ed25519", key, signature, memberMessage(time, body)).catch(() => false))) return null;
  try {
    const given = JSON.parse(body);
    return given && given.space === (env.SPACE || "main") ? given : null;
  } catch {
    return null;
  }
}

async function forgetPicture(env, email) {
  const local = await env.DB.prepare("SELECT avatar FROM people WHERE email = ?1").bind(email).first();
  if (!local || !local.avatar) return;
  await env.DB.prepare("UPDATE people SET avatar = NULL WHERE email = ?1").bind(email).run();
  await env.BUCKET.delete(local.avatar);
  if (K.peopleMoved) await K.peopleMoved(env);
}

async function holdsCode(env, raw) {
  const secret = K.normaliseCode(raw);
  if (!secret) return false;
  const row = await env.DB.prepare("SELECT 1 AS held FROM codes WHERE hash = ?1 AND revoked_at IS NULL").bind(await K.codeHash(env, secret)).first();
  return Boolean(row);
}

export async function memberCheck(request, env, ctx = null) {
  const given = await storeSigned(request, env);
  if (!given) return json(404, { error: "no such route" });
  if (typeof given.code === "string") return json(200, { code: await holdsCode(env, given.code) });
  const email = typeof given.email === "string" ? given.email.trim().toLowerCase() : "";
  const signedIn = given.signedIn === true;
  const changed = given.changed === true;
  if (!email) return json(400, { error: "give an e-mail" });
  const member = await (signedIn ? isSignedIn : isMember)(env, email);
  if (changed && member && profilesOn(env)) {
    const job = refresh(env, email).catch((error) => console.warn(`profiles: the change shows at the next read (${error && error.message ? error.message : error})`));
    if (ctx) ctx.waitUntil(job);
    else await job;
  }
  return json(200, { member });
}

export async function leave(env, email) {
  if (!profilesOn(env) || !email) return;
  const lower = String(email).toLowerCase();
  try {
    if (await isMember(env, lower)) return;
    await ask(env, "POST", "/leave", { body: { email: lower } });
  } catch (error) {
    console.warn(`profiles: the seat goes at the next read (${error && error.message ? error.message : error})`);
  }
}

async function textOf(response, field) {
  if (!response.ok) return null;
  const value = (await response.json())[field];
  return typeof value === "string" ? value : null;
}

export async function hopTicket(env, email, name, to) {
  if (!profilesOn(env)) return null;
  const mint = () => ask(env, "POST", "/ticket", { body: { email, to } });
  try {
    let response = await mint();
    if (response.status === 404) {
      await peopleOf(env.DB, [{ email, name }], new Date().toISOString());
      await claim(env, email, name, true);
      response = await mint();
    }
    return await textOf(response, "ticket");
  } catch {
    return null;
  }
}

export async function seatsOf(env, email) {
  if (!profilesOn(env)) return [];
  try {
    const response = await ask(env, "POST", "/seats", { body: { email } });
    if (!response.ok) return [];
    const { spaces } = await response.json();
    return Array.isArray(spaces) ? spaces.filter((s) => typeof s === "string") : [];
  } catch {
    return [];
  }
}

export async function hopEmail(env, ticket, at) {
  if (!profilesOn(env)) return null;
  try {
    return await textOf(await ask(env, "POST", "/redeem", { body: { ticket, at } }), "email");
  } catch {
    return null;
  }
}

export async function setUpHere(env, email) {
  return Boolean(await env.DB.prepare("SELECT 1 AS held FROM set_up WHERE email = ?1").bind(email).first());
}

export async function setUpInStore(env, email, mark = false) {
  if (!profilesOn(env)) return false;
  try {
    const response = await ask(env, "POST", "/setup", { body: mark ? { email, mark } : { email } });
    if (!response.ok) return null;
    const { set_up } = await response.json();
    return typeof set_up === "boolean" ? set_up : null;
  } catch {
    return null;
  }
}

export async function keepSetUp(env, email, now, ctx = null, tell = true) {
  await env.DB.prepare("INSERT INTO set_up (email, at) VALUES (?1, ?2) ON CONFLICT (email) DO NOTHING").bind(email, now).run();
  if (!tell || !profilesOn(env)) return;
  const job = setUpInStore(env, email, true);
  if (ctx && ctx.waitUntil) ctx.waitUntil(job);
  else await job;
}

export async function companionMay(request, env, email, now) {
  if (!companionOf(request) || (await setUpHere(env, email))) return;
  if (K.managersOf(env).includes(email)) return keepSetUp(env, email, now);
  const known = await setUpInStore(env, email);
  if (known === true) return keepSetUp(env, email, now, null, false);
  if (known === null && profilesOn(env)) K.fail(503, DOWN);
  desktopFirst();
}

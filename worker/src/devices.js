import { K } from "./kit.js";
import { apns } from "./apns.js";

export const TRANSPORTS = new Map([[apns.platform, apns]]);
export const ENVIRONMENTS = ["sandbox", "production"];
const MAX_NAME = 64;
const MAX_TOKEN = 4096;
export const MAX_DEVICES = 10;
const PLATFORM_RULE = `platform must be ${[...TRANSPORTS.keys()].join(" or ")}`;
const ENVIRONMENT_RULE = "environment must be sandbox or production";
const NAME_RULE = `name must be at most ${MAX_NAME} characters`;
const NO_DEVICE = "you have no device with that id";
const COLUMNS = "id, platform, environment, bundle, name, substr(token, -6) AS token_end, created_at, last_seen";

function deviceOf(row) {
  return {
    id: row.id,
    platform: row.platform,
    environment: row.environment,
    bundle: row.bundle,
    name: row.name ?? "",
    token_end: row.token_end ?? "",
    created_at: row.created_at,
    last_seen: row.last_seen,
  };
}

function emailOf(c) {
  return c.actor.email.toLowerCase();
}

export function deviceAsked(body) {
  if (!K.isObject(body)) K.fail(400, "send a JSON object");
  const transport = TRANSPORTS.get(body.platform);
  if (!transport) K.fail(400, PLATFORM_RULE);
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (token.length === 0 || token.length > MAX_TOKEN || !transport.validToken(token)) K.fail(400, transport.tokenRule);
  if (!ENVIRONMENTS.includes(body.environment)) K.fail(400, ENVIRONMENT_RULE);
  if (!transport.bundles.includes(body.bundle)) K.fail(400, `bundle must be ${transport.bundles.join(" or ")}`);
  const name = body.name === undefined || body.name === null ? "" : typeof body.name === "string" ? K.clean(body.name).trim() : null;
  if (name === null || name.length > MAX_NAME) K.fail(400, NAME_RULE);
  const replaces = typeof body.replaces === "string" && body.replaces.trim().length > 0 ? body.replaces.trim() : null;
  return { platform: body.platform, token, environment: body.environment, bundle: body.bundle, name, replaces };
}

export async function listDevices(c) {
  K.requireEmptyBody(c);
  const { results } = await c.env.DB.prepare(`SELECT ${COLUMNS} FROM devices WHERE email = ?1 ORDER BY id`).bind(emailOf(c)).all();
  return K.json(200, { devices: results.map(deviceOf) });
}

export async function putDevice(c) {
  const asked = deviceAsked(await K.readJson(c, 16 * 1024));
  const email = emailOf(c);
  const { DB } = c.env;
  const results = await DB.batch([
    DB.prepare("DELETE FROM devices WHERE token = ?1 AND email = ?2 AND token <> ?3").bind(asked.replaces, email, asked.token),
    DB.prepare(
      `INSERT INTO devices (email, platform, token, environment, bundle, name, created_at, last_seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
       ON CONFLICT (token) DO UPDATE SET email = excluded.email, platform = excluded.platform, environment = excluded.environment,
         bundle = excluded.bundle, name = excluded.name, last_seen = excluded.last_seen
       RETURNING ${COLUMNS}`,
    ).bind(email, asked.platform, asked.token, asked.environment, asked.bundle, asked.name, c.now),
    DB.prepare(`DELETE FROM devices WHERE email = ?1 AND id NOT IN (SELECT id FROM devices WHERE email = ?1 ORDER BY last_seen DESC, id DESC LIMIT ${MAX_DEVICES})`).bind(email),
  ]);
  return K.json(200, { device: deviceOf(results[1].results[0]) });
}

export async function deleteDevice(c, rawId) {
  K.requireEmptyBody(c);
  const id = Number(rawId);
  const { results } = await c.env.DB.prepare("DELETE FROM devices WHERE id = ?1 AND email = ?2 RETURNING id").bind(id, emailOf(c)).all();
  if (results.length === 0) K.fail(404, NO_DEVICE);
  return K.json(200, { id, removed: true });
}

export async function forgetDevice(c) {
  const body = await K.readJson(c, 16 * 1024);
  const token = K.isObject(body) && typeof body.token === "string" ? body.token.trim() : "";
  if (token.length === 0 || token.length > MAX_TOKEN) K.fail(400, "token must be the device token");
  const { results } = await c.env.DB.prepare("DELETE FROM devices WHERE token = ?1 AND email = ?2 RETURNING id").bind(token, emailOf(c)).all();
  return K.json(200, { removed: results.length > 0 });
}

export const DEVICE_ROUTES = [
  ["GET", /^\/devices$/, listDevices],
  ["PUT", /^\/devices$/, putDevice],
  ["POST", /^\/devices\/forget$/, forgetDevice],
  ["DELETE", /^\/devices\/(\d{1,15})$/, deleteDevice],
];

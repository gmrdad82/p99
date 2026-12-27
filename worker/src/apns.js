const HOSTS = { production: "https://api.push.apple.com", sandbox: "https://api.sandbox.push.apple.com" };
export const TOPIC = "com.pitomd.p99";
export const CATEGORY = "p99.";
export const SECRETS = ["APNS_KEY", "APNS_KEY_ID", "APNS_TEAM_ID"];
export const KEY_FAULTS = ["BadEnvironmentKeyInToken", "BadEnvironmentKeyIdInToken", "TopicDisallowed", "InvalidProviderToken"];
const TOKEN = /^[0-9a-f]{64,200}$/;
const JWT_MS = 50 * 60 * 1000;
const SEND_MS = 5000;
const DAY_S = 86400;
let held = null;

export const apns = {
  platform: "ios",
  bundles: [TOPIC],
  environments: ["sandbox", "production"],
  tokenRule: "token must be the device token in hex",
  validToken: (token) => TOKEN.test(token),
  ready: (env) => SECRETS.every((name) => typeof env[name] === "string" && env[name].trim().length > 0),
  send,
};

function base64url(bytes) {
  let text = "";
  for (const b of new Uint8Array(bytes)) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

const textOf = (value) => base64url(new TextEncoder().encode(JSON.stringify(value)));

function derOf(pem) {
  const body = String(pem)
    .replace(/-----(BEGIN|END) [A-Z ]+-----/g, "")
    .replace(/\\n/g, "")
    .replace(/\s+/g, "");
  const raw = atob(body);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export async function providerToken(env, nowMs) {
  const kid = env.APNS_KEY_ID.trim();
  const iss = env.APNS_TEAM_ID.trim();
  if (held && held.kid === kid && held.iss === iss && nowMs - held.at < JWT_MS) return held.jwt;
  const key = await crypto.subtle.importKey("pkcs8", derOf(env.APNS_KEY), { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const unsigned = `${textOf({ alg: "ES256", kid })}.${textOf({ iss, iat: Math.floor(nowMs / 1000) })}`;
  const signature = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, new TextEncoder().encode(unsigned));
  const jwt = `${unsigned}.${base64url(signature)}`;
  held = { kid, iss, at: nowMs, jwt };
  return jwt;
}

export function forgetProviderToken() {
  held = null;
}

function present(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined && v !== ""));
}

const MOST_BYTES = 4000;

function fitted(p, size) {
  let b = p.aps.alert.body;
  while (size(p) > MOST_BYTES && b.length > 1) {
    const over = size(p) - MOST_BYTES;
    const chars = Array.from(b);
    b = `${chars.slice(0, Math.max(1, chars.length - Math.ceil(over / 4) - 1)).join("").trimEnd()}…`;
    p.aps.alert.body = b;
  }
  return p;
}

export function payloadOf(message) {
  if (message.prove) return { aps: { "content-available": 1 }, type: "prove", challenge: message.challenge };
  if (message.quiet) return { aps: { badge: message.badge, "content-available": 1 }, type: message.kind, tag: message.collapse, space: message.space, key: message.key, ...present({ at: message.at }) };
  return fitted({
    aps: {
      alert: { title: message.title, subtitle: message.subtitle, body: message.body },
      badge: message.badge ?? 0,
      "thread-id": message.collapse,
      category: `${CATEGORY}${message.kind}`,
      "interruption-level": message.urgent ? "time-sensitive" : "active",
      "mutable-content": 1,
    },
    link: message.link,
    space: message.space,
    key: message.key,
    kind: message.kind,
    ...present({
      who: message.who,
      agent: message.agent,
      initials: message.initials,
      face: message.face,
      person: message.person,
      picture: message.picture,
      picture_v: message.pictureVersion,
      read: message.read,
      read_url: message.readUrl,
      at: message.at,
    }),
  }, (p) => new TextEncoder().encode(JSON.stringify(p)).length);
}

function originOf(env, environment) {
  const test = env.PUSH_TEST_ORIGIN;
  if (typeof test === "string" && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(test) && env.LOOP_TEST === "1") return `${test}/apns/${environment}`;
  return HOSTS[environment];
}

async function sendOne(env, jwt, message, nowMs) {
  const { device } = message;
  let response;
  try {
    response = await fetch(`${originOf(env, device.environment)}/3/device/${device.token}`, {
      method: "POST",
      headers: {
        authorization: `bearer ${jwt}`,
        "apns-topic": device.bundle,
        "apns-push-type": message.prove ? "background" : "alert",
        "apns-priority": message.quiet || message.prove ? "5" : "10",
        "apns-expiration": String(Math.floor(nowMs / 1000) + (message.prove ? message.seconds : DAY_S)),
        ...(message.quiet || message.prove ? {} : { "apns-collapse-id": message.collapse }),
        "content-type": "application/json",
      },
      body: JSON.stringify(payloadOf(message)),
      signal: AbortSignal.timeout(SEND_MS),
    });
  } catch (error) {
    console.error(`a push to device ${device.id} failed: ${error && error.name === "TimeoutError" ? "timeout" : "error"}`);
    return { id: device.id, gone: false, status: "error" };
  }
  let reason = "";
  try {
    reason = response.status === 200 ? "" : String((await response.json())?.reason ?? "");
  } catch {}
  if (response.status !== 200) console.error(`a push to device ${device.id} answered ${response.status} ${reason}`.trim());
  const fault = KEY_FAULTS.includes(reason);
  if (fault) console.error(`Apple refused the push key for ${device.environment} and ${device.bundle}: a set-up fault, so device ${device.id} stays`);
  return { id: device.id, gone: response.status === 410 && !fault, status: String(response.status) };
}

async function send(env, messages, nowMs) {
  if (messages.length === 0) return [];
  let jwt;
  try {
    jwt = await providerToken(env, nowMs);
  } catch (error) {
    console.error(`the push key couldn't sign: ${error && error.message ? error.message : String(error)}`);
    return [];
  }
  return Promise.all(messages.map((m) => sendOne(env, jwt, m, nowMs)));
}

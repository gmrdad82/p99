export const PACKAGE = "com.pitomd.p99";
export const SECRETS = ["FCM_KEY", "FCM_PROJECT_ID", "FCM_CLIENT_EMAIL"];
export const SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const OAUTH_HOST = "https://oauth2.googleapis.com";
const OAUTH = `${OAUTH_HOST}/token`;
const SEND = "https://fcm.googleapis.com";
const TOKEN = /^[A-Za-z0-9_:-]{32,1024}$/;
const JWT_S = 3600;
const EARLY_MS = 5 * 60 * 1000;
const SEND_MS = 5000;
const DAY_S = 86400;
let held = null;

export const fcm = {
  platform: "android",
  bundles: [PACKAGE],
  environments: ["production"],
  tokenRule: "token must be the registration token Firebase handed the app",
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

function originOf(env, real, path) {
  const test = env.PUSH_TEST_ORIGIN;
  if (typeof test === "string" && /^http:\/\/127\.0\.0\.1:\d{1,5}$/.test(test) && env.LOOP_TEST === "1") return `${test}/fcm${path}`;
  return `${real}${path}`;
}

export async function assertionOf(env, nowMs) {
  const iat = Math.floor(nowMs / 1000);
  const claims = { iss: env.FCM_CLIENT_EMAIL.trim(), scope: SCOPE, aud: OAUTH, iat, exp: iat + JWT_S };
  const key = await crypto.subtle.importKey("pkcs8", derOf(env.FCM_KEY), { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const unsigned = `${textOf({ alg: "RS256", typ: "JWT" })}.${textOf(claims)}`;
  const signature = await crypto.subtle.sign({ name: "RSASSA-PKCS1-v1_5" }, key, new TextEncoder().encode(unsigned));
  return `${unsigned}.${base64url(signature)}`;
}

export async function accessToken(env, nowMs) {
  const email = env.FCM_CLIENT_EMAIL.trim();
  if (held && held.email === email && nowMs < held.until) return held.token;
  const response = await fetch(originOf(env, OAUTH_HOST, "/token"), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: await assertionOf(env, nowMs) }).toString(),
    signal: AbortSignal.timeout(SEND_MS),
  });
  let answer = {};
  try {
    answer = await response.json();
  } catch {}
  if (response.status !== 200 || typeof answer.access_token !== "string") throw new Error(`Google answered ${response.status} ${String(answer.error ?? "")}`.trim());
  const life = Number(answer.expires_in) > 0 ? Number(answer.expires_in) * 1000 : JWT_S * 1000;
  held = { email, token: answer.access_token, until: nowMs + Math.max(0, life - EARLY_MS) };
  return held.token;
}

export function forgetAccessToken() {
  held = null;
}

function strings(fields) {
  return Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== null && v !== undefined && v !== "").map(([k, v]) => [k, String(v)]));
}

const MOST_BYTES = 4000;

function fitted(p, size) {
  let b = p.message.data.body;
  while (size(p) > MOST_BYTES && b.length > 1) {
    const over = size(p) - MOST_BYTES;
    const chars = Array.from(b);
    b = `${chars.slice(0, Math.max(1, chars.length - Math.ceil(over / 4) - 1)).join("").trimEnd()}…`;
    p.message.data.body = b;
  }
  return p;
}

export function payloadOf(message) {
  if (message.prove) {
    return {
      message: {
        token: message.device.token,
        data: { type: "prove", challenge: message.challenge },
        android: { priority: "NORMAL", ttl: `${message.seconds}s` },
      },
    };
  }
  if (message.quiet) {
    return {
      message: {
        token: message.device.token,
        data: strings({ type: message.kind, tag: message.collapse, badge: message.badge, space: message.space, key: message.key, at: message.at }),
        android: { priority: "NORMAL", ttl: `${DAY_S}s` },
      },
    };
  }
  return fitted({
    message: {
      token: message.device.token,
      data: {
        title: message.title,
        subtitle: message.subtitle,
        body: message.body,
        kind: message.kind,
        channel: message.channel,
        tag: message.collapse,
        group: message.space,
        space_name: message.spaceName,
        link: message.link,
        space: message.space,
        key: message.key,
        badge: String(message.badge ?? 0),
        ...strings({
          who: message.who,
          initials: message.initials,
          face: message.face,
          agent: message.agent,
          person: message.person,
          picture: message.picture,
          picture_v: message.pictureVersion,
          read: message.read,
          read_url: message.readUrl,
          at: message.at,
        }),
      },
      android: { priority: "HIGH", ttl: `${DAY_S}s` },
    },
  }, (p) => new TextEncoder().encode(JSON.stringify(p.message.data)).length);
}

function goneOf(status, answer) {
  if (status === 404) return true;
  const details = Array.isArray(answer?.error?.details) ? answer.error.details : [];
  return details.some((d) => d && d.errorCode === "UNREGISTERED") || answer?.error?.status === "UNREGISTERED";
}

async function sendOne(env, access, message) {
  const { device } = message;
  let response;
  try {
    response = await fetch(originOf(env, SEND, `/v1/projects/${encodeURIComponent(env.FCM_PROJECT_ID.trim())}/messages:send`), {
      method: "POST",
      headers: { authorization: `Bearer ${access}`, "content-type": "application/json" },
      body: JSON.stringify(payloadOf(message)),
      signal: AbortSignal.timeout(SEND_MS),
    });
  } catch (error) {
    console.error(`a push to device ${device.id} failed: ${error && error.name === "TimeoutError" ? "timeout" : "error"}`);
    return { id: device.id, gone: false, status: "error" };
  }
  let answer = null;
  if (response.status !== 200) {
    try {
      answer = await response.json();
    } catch {}
    const reason = String(answer?.error?.status ?? "");
    console.error(`a push to device ${device.id} answered ${response.status} ${reason}`.trim());
    if (response.status === 401) forgetAccessToken();
  }
  return { id: device.id, gone: response.status !== 200 && goneOf(response.status, answer), status: String(response.status) };
}

async function send(env, messages, nowMs) {
  if (messages.length === 0) return [];
  let access;
  try {
    access = await accessToken(env, nowMs);
  } catch (error) {
    console.error(`the Firebase key couldn't sign in: ${error && error.message ? error.message : String(error)}`);
    return [];
  }
  return Promise.all(messages.map((m) => sendOne(env, access, m)));
}

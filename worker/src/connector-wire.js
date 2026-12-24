import { K, readBody } from "./kit.js";
import { base64Url, fromBase64Url, sha256Hex } from "./bytes.js";
import { realNow } from "./clock.js";

export const WIRE = 1;
export const WIRE_ROUTE = "/_p99/link/connector";
export const WIRE_MS = 10 * 1000;
export const CALL_BYTES = 128 * 1024;
export const ANSWER_BYTES = 512 * 1024;
export const GRANT_MS = 2 * 60 * 1000;
export const OPS = Object.freeze(["redeem", "tool", "end"]);
export const STATES = Object.freeze({ redeem: ["open", "no"], tool: ["ok", "said", "gone"], end: ["ended"] });
export const REF = /^[A-Za-z0-9_-]{22}$/;
const PREFIX = "p99-connector-v1";
const SKEW_S = 60;
const PUBLIC = /^[A-Za-z0-9_-]{43}$/;

let signing = { from: null, key: null };
let checking = { from: null, key: null };

const signedBytes = (time, body) => K.encoder.encode(`${PREFIX}\n${time}\n${body}`);

export function wireUrl(space) {
  return new URL(WIRE_ROUTE, space.url).href;
}

export function doorPublic(env) {
  const x = typeof env.SIGN_KEY === "string" && env.SIGN_KEY ? K.parseJson(env.SIGN_KEY, null)?.x : null;
  return PUBLIC.test(x ?? "") ? x : null;
}

async function signKey(jwk) {
  if (signing.from !== jwk) signing = { from: jwk, key: await crypto.subtle.importKey("jwk", JSON.parse(jwk), { name: "Ed25519" }, false, ["sign"]) };
  return signing.key;
}

async function checkKey(x) {
  if (checking.from !== x) checking = { from: x, key: await crypto.subtle.importKey("raw", fromBase64Url(x), { name: "Ed25519" }, false, ["verify"]) };
  return checking.key;
}

export async function signedCall(env, space, call) {
  if (!OPS.includes(call.op)) throw new Error("no such op");
  const body = JSON.stringify({ ...call, v: WIRE, space: space.handle, link: space.link });
  const time = String(Math.floor(realNow() / 1000));
  const sign = base64Url(await crypto.subtle.sign("Ed25519", await signKey(env.SIGN_KEY), signedBytes(time, body)));
  return new Request(wireUrl(space), {
    method: "POST",
    redirect: "manual",
    headers: { "content-type": "application/json", "x-p99-time": time, "x-p99-sign": sign },
    body,
    signal: AbortSignal.timeout(WIRE_MS),
  });
}

export async function openedCall(request, { publicKey, key, handle }) {
  if (request.method !== "POST" || !PUBLIC.test(publicKey ?? "") || !key || !handle) return null;
  const time = request.headers.get("x-p99-time") ?? "";
  const sign = fromBase64Url(request.headers.get("x-p99-sign") ?? "");
  if (!/^\d{1,12}$/.test(time) || Math.abs(realNow() / 1000 - Number(time)) > SKEW_S || sign?.length !== 64) return null;
  const body = new TextDecoder().decode(await readBody(request, CALL_BYTES));
  const good = await crypto.subtle.verify("Ed25519", await checkKey(publicKey), sign, signedBytes(time, body)).catch(() => false);
  const call = good ? K.parseJson(body, null) : null;
  if (!K.isObject(call) || call.v !== WIRE || !OPS.includes(call.op) || call.space !== handle) return null;
  return call.link === (await sha256Hex(key)) ? call : null;
}

export async function answerOf(response, op) {
  if (response.status !== 200) {
    await response.body?.cancel().catch(() => {});
    return null;
  }
  try {
    const answer = K.parseJson(new TextDecoder().decode(await readBody(response, ANSWER_BYTES)), null);
    return K.isObject(answer) && answer.v === WIRE && STATES[op].includes(answer.state) ? answer : null;
  } catch {
    return null;
  }
}

export function wireAnswer(state, more = {}) {
  return K.json(200, { v: WIRE, state, ...more });
}

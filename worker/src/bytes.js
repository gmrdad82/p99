export const encoder = new TextEncoder();

const derivedKeys = new Map();

export function hex(buffer) {
  return [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function hexBytes(text) {
  if (!/^(?:[0-9a-f]{2})*$/.test(text)) throw new Error("not hex");
  const bytes = new Uint8Array(text.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return bytes;
}

export async function sha256Hex(data) {
  return hex(await crypto.subtle.digest("SHA-256", typeof data === "string" ? encoder.encode(data) : data));
}

export function base64(bytes) {
  const all = new Uint8Array(bytes);
  let text = "";
  for (let i = 0; i < all.length; i += 0x8000) text += String.fromCharCode(...all.subarray(i, i + 0x8000));
  return btoa(text);
}

export function base64Url(bytes) {
  return base64(bytes).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text) {
  if (typeof text !== "string" || !/^[A-Za-z0-9_-]*$/.test(text)) return null;
  try {
    const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4));
    return Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
  } catch {
    return null;
  }
}

export function randomToken(size = 32) {
  return base64Url(crypto.getRandomValues(new Uint8Array(size)));
}

export function same(a, b) {
  const x = encoder.encode(String(a));
  const y = encoder.encode(String(b));
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

export function joinChunks(chunks, total) {
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

export async function derived(env, salt, algorithm, usages) {
  const pepper = env.CODE_PEPPER;
  if (typeof pepper !== "string" || pepper.length === 0) throw new Error("the Worker has no CODE_PEPPER secret");
  const hit = derivedKeys.get(salt);
  if (hit && hit.pepper === pepper) return hit.key;
  const base = await crypto.subtle.importKey("raw", encoder.encode(pepper), "HKDF", false, ["deriveKey"]);
  const key = await crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: encoder.encode(salt), info: new Uint8Array(0) },
    base,
    algorithm,
    false,
    usages,
  );
  derivedKeys.set(salt, { pepper, key });
  return key;
}

function cipher(env, salt) {
  return derived(env, salt, { name: "AES-GCM", length: 256 }, ["encrypt", "decrypt"]);
}

export async function seal(env, salt, bytes) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await cipher(env, salt), typeof bytes === "string" ? encoder.encode(bytes) : bytes);
  return hex(iv) + "." + hex(sealed);
}

export async function open(env, salt, text) {
  const [iv, sealed] = String(text).split(".");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: hexBytes(iv) }, await cipher(env, salt), hexBytes(sealed ?? "")));
}

const MEMBER_CHECK = "p99-member-v1";

export function memberMessage(time, body) {
  return encoder.encode(`${MEMBER_CHECK}\n${time}\n${body}`);
}

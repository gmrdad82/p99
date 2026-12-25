import { sha256Hex } from "./bytes.js";
import { spaceDay } from "./due.js";

const SHARED_HOURS = 24;
const SHAPE = "people+comments+dated+turns+mine";

export async function hashOf(text) {
  return (await sha256Hex(text)).slice(0, 24);
}

export async function generation(DB, counters = ["cards", "reads"]) {
  const { results } = await DB.prepare(`SELECT what, n FROM changes WHERE what IN (${counters.map((_, n) => `?${n + 1}`).join(", ")})`).bind(...counters).all();
  return counters.map((what) => results.find((r) => r.what === what)?.n ?? 0).join(".");
}

export function viewer(c) {
  return JSON.stringify([
    c.browser,
    null,
    c.keyId ?? null,
    c.actor ? [c.actor.email, c.actor.name, Boolean(c.actor.agent), c.actor.via ?? null] : null,
    c.role ?? null,
    c.reach ?? null,
    c.edits ?? null,
    c.owns ?? null,
  ]);
}

export async function answerTag(c, counters, extra = null) {
  const gen = await generation(c.env.DB, counters);
  const day = spaceDay(c);
  const etag = `"${gen}-${day}-${await hashOf(`${c.url.pathname}${c.url.search}|${viewer(c)}|${extra ?? ""}|${SHAPE}`)}"`;
  return { gen, day, etag };
}

export function unchanged(request, etag) {
  const asked = request.headers.get("if-none-match");
  if (!asked) return false;
  return asked.split(",").some((part) => part.trim().replace(/^W\//, "") === etag);
}

export function notModified(etag) {
  return new Response(null, { status: 304, headers: { etag, "cache-control": "private, no-cache" } });
}

export function withTag(response, etag) {
  if (response.status !== 200) return response;
  const headers = new Headers(response.headers);
  headers.set("etag", etag);
  headers.set("cache-control", "private, no-cache");
  return new Response(response.body, { status: response.status, headers });
}

function store() {
  return typeof caches === "undefined" ? null : caches.default;
}

async function sharedKey(c, part) {
  const host = c.url.hostname;
  return new Request(`https://${host}/_p99/shared/${await hashOf(`${c.tag.gen}|${c.tag.day}|${c.url.pathname}${c.url.search}|${part}|${SHAPE}`)}`);
}

export async function shared(c, part, compute) {
  const cache = c.tag ? store() : null;
  if (!cache) return compute();
  const key = await sharedKey(c, part);
  const hit = await cache.match(key).catch(() => null);
  if (hit) return hit.json();
  const body = await compute();
  const kept = new Response(JSON.stringify(body), {
    headers: { "content-type": "application/json", "cache-control": `public, max-age=${SHARED_HOURS * 3600}` },
  });
  c.ctx.waitUntil(cache.put(key, kept).catch(() => {}));
  return body;
}

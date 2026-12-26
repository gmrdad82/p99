import { createHash, createHmac, randomBytes } from "node:crypto";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { d1, migrated, r2 } from "./backup-kit.mjs";
import { digitsOf, visitor } from "./connector-client.mjs";
import { webAsText } from "./web-text.mjs";

webAsText();
registerHooks({
  resolve(spec, context, next) {
    if (spec !== "cloudflare:workers") return next(spec, context);
    return { url: "data:text/javascript,export class DurableObject{constructor(state,env){this.ctx=state;this.env=env}}", shortCircuit: true };
  },
});
export const { default: worker } = await import("../src/worker.js");
export const { K } = await import("../src/kit.js");
export const { shiftClock } = await import("../src/clock.js");
export const { CONNECTOR_PATHS, DAILY, forgetSpent } = await import("../src/connector.js");

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const SECOND = 1000;
export const MINUTE = 60 * SECOND;
export const DAY = 24 * 60 * MINUTE;
const RealDate = globalThis.Date;
const sha = (value) => createHash("sha256").update(value).digest("hex");

export const PEOPLE = {
  ada: { name: "Ada Lovelace", role: "owner", grant: { space: true } },
  grace: { name: "Grace Hopper", role: "editor", grant: { space: true } },
  alan: { name: "Alan Turing", role: "viewer", grant: { space: true } },
  edsger: { name: "Edsger Dijkstra", role: "editor", grant: { projects: [1] } },
  barbara: { name: "Barbara Liskov", role: "owner", grant: { projects: [1] } },
  mary: { name: "Mary Shaw", role: "editor", grant: { projects: [] } },
  donald: { name: "Donald Knuth", role: "editor", grant: { space: true }, totp: false },
  radia: { name: "Radia Perlman", role: "editor", grant: { space: true }, setUp: false },
};

let shift = 0;
export function later(ms) {
  shift += ms;
  shiftClock(shift);
}
export function realTime() {
  shift = 0;
  shiftClock(0);
}

export function throwing() {
  const no = () => {
    throw new Error("D1 was asked");
  };
  return { prepare: no, batch: no };
}

export async function world({ handle = "example", name = "Example", host = "board.example.com", more = {}, people = PEOPLE } = {}) {
  const db = migrated(root, null, true);
  const waits = [];
  const ctx = { waitUntil: (job) => waits.push(Promise.resolve(job).catch(() => {})), passThroughOnException: () => {} };
  const signingKey = randomBytes(24).toString("hex");
  const seen = [];
  const env = { DB: d1(db, { seen }), BUCKET: r2(), SPACE: handle, HANDLE: handle, SPACE_NAME: name, VERSION: "9.9.9", APP_HOST: host, KEY_P99: signingKey, CODE_PEPPER: randomBytes(24).toString("hex"), ...more };
  const origin = `https://${host.split("/")[0]}`;
  const send = async (url, init) => {
    const response = await worker.fetch(new Request(url, init), env, ctx);
    while (waits.length > 0) await Promise.all(waits.splice(0));
    return response;
  };
  const now = new Date().toISOString();
  ["Checkout", "Catalog"].forEach((project, i) => db.prepare("INSERT INTO projects (id, name, created_at) VALUES (?, ?, ?)").run(i + 1, project, now));
  const secrets = {};
  for (const [who, p] of Object.entries(people)) {
    const email = `${who}@example.com`;
    secrets[who] = randomBytes(20);
    const sealed = p.totp === false ? null : await K.sealTotp(env, new Uint8Array(secrets[who]));
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(email, who, now, p.name);
    db.prepare("INSERT INTO codes (hash, hint, name, email, manager, role, created_at, created_by, grant_json, totp_secret) VALUES (?, 'abcd', ?, ?, ?, ?, ?, 'ada@example.com', ?, ?)").run(sha(`${handle} ${who}`), p.name, email, p.role === "owner" ? 1 : 0, p.role, now, JSON.stringify(p.grant), sealed);
    if (p.setUp !== false) db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(email, now);
  }
  let ips = 0;
  const w = {
    db,
    env,
    seen,
    origin,
    send,
    secrets,
    email: (who) => `${who}@example.com`,
    digits: (who, steps = 0) => digitsOf(secrets[who], Date.now(), steps),
    visit: (options = {}) => visitor(origin, send, { ip: `198.51.100.${(ips = (ips % 250) + 1)}`, ...options }),
    one: (sql, ...args) => ({ ...db.prepare(sql).get(...args) }),
    all: (sql, ...args) => db.prepare(sql).all(...args).map((r) => ({ ...r })),
    connections: () => w.all("SELECT * FROM connections ORDER BY id"),
    codeId: (who) => w.one("SELECT id FROM codes WHERE email = ? AND revoked_at IS NULL", w.email(who)).id,
  };
  w.connect = async (who = "ada", options = {}) => w.visit(options).connect(w.email(who), w.digits(who));
  w.signed = async (method, path, { body, actor } = {}) => w.bytes(method, path, body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body)), "application/json", actor);
  w.bytes = async (method, path, bytes, type, actor = { email: "ada@example.com", name: "Ada Lovelace" }) => {
    const actorText = Buffer.from(JSON.stringify(actor)).toString("base64url");
    const ts = Math.floor(RealDate.now() / 1000);
    const sig = createHmac("sha256", signingKey).update(`v1\n${ts}\n${method}\n${path}\n${actorText}\n${sha(bytes)}`).digest("hex");
    const response = await send(`${origin}${path}`, { method, headers: { "x-p99-version": "9.9.9", "x-p99-key-id": "p99", "x-p99-auth": `v1 ts=${ts},sig=${sig}`, "x-content-sha256": sha(bytes), "x-p99-actor": actorText, "content-type": type, ...(type === "application/json" ? {} : { "content-length": String(bytes.length) }) }, body: bytes.length ? bytes : undefined });
    const text = await response.text();
    return { status: response.status, json: text ? JSON.parse(text) : null };
  };
  w.boardSignIn = async (who, totp) => {
    const response = await send(`${origin}/_p99/app/signin`, { method: "POST", headers: { origin, "x-p99-app": "1", "content-type": "application/json", "cf-connecting-ip": "192.0.2.200" }, body: JSON.stringify({ email: w.email(who), totp }) });
    return { status: response.status, cookie: /^(__Host-p99=[^;]+)/.exec(response.headers.get("set-cookie") ?? "")?.[1] ?? null };
  };
  w.board = async (method, path, cookie, body) => {
    const response = await send(`${origin}/_p99/api${path}`, { method, headers: { origin, "x-p99-app": "1", cookie, ...(body === undefined ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await response.text();
    return { status: response.status, json: /json/.test(response.headers.get("content-type") ?? "") ? JSON.parse(text) : null, text };
  };
  return w;
}

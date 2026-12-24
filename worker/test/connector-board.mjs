import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { d1, r2 } from "./backup-kit.mjs";
import { boardVisitor } from "./connector-client.mjs";
import { signKeys } from "./store-keys.mjs";
import { doorModule } from "./web-text.mjs";

const { default: door } = await doorModule();
const { openedCall, wireAnswer } = await import("../src/connector-wire.js");
const root = join(dirname(fileURLToPath(import.meta.url)), "..");

export const BOARD = "https://p99.example.org";
export const PEOPLE = ["ada", "grace"];
export const mail = (who) => `${who}@example.com`;
export const sha = (text) => createHash("sha256").update(text).digest("hex");
const made = (kind, tag) => `${kind}_${tag}.${randomBytes(32).toString("base64url")}.${randomBytes(32).toString("hex")}`;

export function standIn({ handle, name = handle, host = `${handle}.example.com`, key = randomBytes(24).toString("hex") }) {
  const space = { handle, name, url: `https://${host}/_p99/`, host, key, calls: [], grants: new Map(), rows: new Map(), mode: "up", cards: [`Card of ${name}`], member: () => true, answer: null };
  space.grant = (who, client = "claude") => {
    const tag = randomBytes(16).toString("base64url");
    const token = made("p99g", tag);
    space.grants.set(token, { email: mail(who), client, tag });
    return token;
  };
  space.serve = async (request, publicKey) => {
    const path = new URL(request.url).pathname;
    if (space.mode === "down") throw new Error("connection refused");
    if (path === "/_p99/profiles/member") {
      const { email, code } = await request.json();
      return Response.json(code === undefined ? { member: space.member(email) } : { code: false });
    }
    if (space.mode === "slow") return new Promise(() => {});
    if (space.mode === "moved") return new Response(null, { status: 302, headers: { location: "https://elsewhere.example.net/" } });
    if (space.mode === "junk") return new Response("<html>", { status: 200 });
    const call = await openedCall(request, { publicKey, key: space.key, handle });
    if (!call) return Response.json({ error: "no such route" }, { status: 404 });
    space.calls.push(call);
    if (call.op === "redeem") {
      const held = space.grants.get(call.grant);
      if (!held || held.email !== call.email || held.client !== call.client) return wireAnswer("no", { said: "This space's permission was used already." });
      space.grants.delete(call.grant);
      space.rows.set(held.tag, { email: call.email, ended: null });
      if (space.mode === "lost") return new Response("", { status: 500 });
      return wireAnswer("open");
    }
    const row = space.rows.get(call.ref);
    if (call.op === "end") {
      if (row) row.ended ??= call.by;
      return wireAnswer("ended");
    }
    if (!row || row.ended) return wireAnswer("gone");
    if (space.answer) return space.answer(call, wireAnswer);
    if (call.given.key) return wireAnswer("ok", { answer: { key: call.given.key, title: space.cards[0] } });
    if (call.tool === "create_card") return wireAnswer("ok", { answer: { key: `${handle}/BUG-9`, title: call.given.title } });
    return wireAnswer("ok", { answer: { cards: space.cards.map((title, i) => ({ key: `${handle}/BUG-${i + 1}`, title })), next_cursor: null } });
  };
  return space;
}

export async function board({ own = [], linked = [], more = {}, people = PEOPLE, now = Date.now() } = {}) {
  const db = new DatabaseSync(":memory:", { enableForeignKeyConstraints: true });
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const keys = signKeys();
  const at = new Date(now).toISOString();
  const seen = [];
  const spaces = new Map([...own, ...linked].map((space) => [space.host, space]));
  const env = {
    DB: d1(db, { seen }),
    BUCKET: r2(),
    CODE_PEPPER: randomBytes(24).toString("hex"),
    SIGN_KEY: keys.SIGN_KEY,
    DOOR_HOST: new URL(BOARD).host,
    VERSION: "9.9.9",
    ASK: {
      fetch: async (request) => {
        const space = spaces.get(new URL(request.url).host);
        if (!space) throw new Error("no such host");
        return space.serve(request, keys.PROFILES_SIGN_PUBLIC);
      },
    },
    ...more,
  };
  const waits = [];
  const ctx = { waitUntil: (job) => waits.push(Promise.resolve(job).catch(() => {})), passThroughOnException: () => {} };
  const settle = async () => {
    while (waits.length > 0) await Promise.all(waits.splice(0));
  };
  own.forEach((space, i) => {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(space.handle, sha(space.key), i);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(space.handle, `${space.url}profiles/member`);
    db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, ?)").run(space.handle, space.handle, space.name, space.url, at);
  });
  for (const space of linked) {
    db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, 'live', ?, ?)").run(space.handle, space.host, space.name, space.url, sha(space.key), at, at);
    for (const who of people) db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES (?, ?, 'accepted', ?)").run(space.handle, mail(who), at);
  }
  const sessions = {};
  for (const who of people) {
    sessions[who] = randomBytes(32).toString("base64url");
    db.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)").run(sha(`door:${sessions[who]}`), mail(who), at, new Date(now + 200 * 86400000).toISOString());
  }
  const b = {
    db,
    env,
    keys,
    seen,
    spaces,
    sessions,
    settle,
    all: (sql, ...args) => db.prepare(sql).all(...args).map((row) => ({ ...row })),
    connections: () => b.all("SELECT * FROM connections ORDER BY id"),
    rows: () => b.all("SELECT * FROM connection_spaces ORDER BY rowid"),
  };
  b.raw = async (path, init = {}) => {
    const response = await door.fetch(new Request(`${BOARD}${path}`, { redirect: "manual", ...init }), env, ctx);
    await settle();
    return response;
  };
  b.send = async (path, init = {}) => {
    const response = await b.raw(path, init);
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, headers: response.headers, text, json };
  };
  b.api = (method, path, who, body = method === "POST" ? {} : undefined) =>
    b.send(`/id/api${path}`, { method, headers: { ...(who ? { authorization: `Bearer ${sessions[who] ?? who}` } : {}), "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  b.sweep = async (when = Date.now()) => {
    door.scheduled({ scheduledTime: when }, env, ctx);
    await settle();
  };
  b.visit = (options = {}) => boardVisitor(BOARD, b.send, { sessionOf: (who) => sessions[who] ?? who, ...options });
  b.connect = async (who, spaces, options = {}) => b.visit(options).connect(who, spaces.map((space) => ({ space: space.handle, grant: space.grant(who, options.client ?? "claude") })));
  return b;
}

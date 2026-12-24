import { spawn, spawnSync } from "node:child_process";
import { createHash, generateKeyPairSync } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, openSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { minted } from "../src/connector-oauth.js";
import { signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const work = join(root, ".wrangler", "store-reads");
const persist = join(work, "state");
const config = join(work, "wrangler.toml");
const PEPPER = "store-reads-pepper-that-is-long-enough-0123456789";
const PUSH_KEY = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "");
const sha = (text) => createHash("sha256").update(text).digest("hex");

export const LINKS = 199;
export const SEATS = 5000;
const PER_LINK = Math.ceil(SEATS / LINKS);
export const DEVICES = 1500;
export const PEOPLE = 1000;
const ADA = "ada@example.com";
const SESSION = "a".repeat(43);
const LONE = "lone@example.org";
const LONE_SESSION = "b".repeat(43);
const TAG = "a".repeat(22);
const CLIENT = "https://claude.ai/oauth/mcp-oauth-client-metadata";
const CONNECTED = 5;
const resourceAt = (port) => `http://127.0.0.1:${port}/mcp`;
const linkKey = (n) => `link-key-of-space-${n}`;
const handleOf = (n) => `space${String(n).padStart(3, "0")}`;
const person = (n) => (n === 0 ? ADA : `person${n}@example${n % 40}.org`);
const phone = (n) => sha(`phone ${n}`);

export const BOUNDS = {
  "list my spaces (GET /id/api/spaces)": 100,
  "list my spaces again (304)": 100,
  "accept an invitation (POST /id/api/accept)": 40,
  "decline a space (POST /id/api/decline)": 40,
  "decline an only space, and the profile goes (POST /id/api/decline)": 80,
  "relay 3 banners (POST /id/link/push)": 60,
  "send a member list of 26 (POST /id/link/seats)": 400,
  "send a member list that drops one person (POST /id/link/seats)": 400,
  "reserve a handle (POST /id/link/reserve)": 400,
  "ask for a sign-in code (POST /id/api/code)": 20,
  "cron, the run that takes the daily backup": 20000,
  "cron, a run with nothing to do": 30,
  "renew a sign-in (POST /id/api/renew)": 10,
  "refresh a proven phone (PUT /id/api/device)": 30,
  "list my connections (GET /id/api/connections)": 160,
  "a connector call to 5 spaces, the first in an hour (POST /mcp)": 60,
  "a connector call to 5 spaces (POST /mcp)": 60,
  "a connector call to 1 space (POST /mcp)": 60,
  "renew a connection (POST /connect/token)": 10,
  "take a space off a connection (POST /id/api/connections/1/spaces/space000/end)": 60,
  "end a connection (POST /id/api/connections/1/end)": 60,
  "cron, the hourly look at 1,000 connections": 9000,
  "cron, the daily look at 1,000 connections": 30000,
};

function wranglerSync(args) {
  const r = spawnSync(wrangler, args, { cwd: root, env: { ...process.env, CI: "1" }, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`wrangler ${args.join(" ")} failed:\n${r.stdout}\n${r.stderr}`);
}

function dbFile() {
  const dir = join(persist, "v3", "d1", "miniflare-D1DatabaseObject");
  const file = readdirSync(dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  return join(dir, file);
}

export async function seed(port) {
  rmSync(work, { recursive: true, force: true });
  mkdirSync(persist, { recursive: true });
  writeFileSync(
    config,
    [
      'name = "p99-store-reads"',
      `main = ${JSON.stringify(join(root, "test", "store-entry.js"))}`,
      'compatibility_date = "2026-09-15"',
      "workers_dev = false",
      "",
      "[[rules]]",
      'type = "Text"',
      'globs = ["**/web/*.js", "**/web/*.css", "**/web/*.svg"]',
      "fallthrough = false",
      "",
      "[[rules]]",
      'type = "Data"',
      'globs = ["**/web/art/*.webp", "**/web/art/*.png", "**/web/art/*.woff2"]',
      "fallthrough = false",
      "",
      "[[d1_databases]]",
      'binding = "DB"',
      'database_name = "p99-store-reads"',
      'database_id = "00000000-0000-0000-0000-000000000001"',
      "",
      "[[r2_buckets]]",
      'binding = "BUCKET"',
      'bucket_name = "p99-store-reads"',
      "",
    ].join("\n"),
  );
  wranglerSync(["d1", "execute", "DB", "--local", "-c", config, "--persist-to", persist, "--file", join(root, "profiles.sql"), "--yes"]);
  const db = new DatabaseSync(dbFile());
  const now = new Date().toISOString();
  const far = new Date(Date.now() + 20 * 864e5).toISOString();
  db.exec("BEGIN");
  for (const [rank, slug] of ["acme", "abbey", "initech"].entries()) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank);
    db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, ?)").run(slug, slug, `Own ${slug}`, `https://p99.${slug}.example.com/_p99/`, now);
  }
  const link = db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, 'live', '1.8.11', ?, ?)");
  for (let n = 0; n < LINKS; n++) link.run(handleOf(n), `board${n}.example.net`, `Space ${n}`, `https://board${n}.example.net/_p99/`, sha(linkKey(n)), now, now);
  const seat = db.prepare("INSERT OR IGNORE INTO link_seats (handle, email, state, at) VALUES (?, ?, ?, ?)");
  const states = ["accepted", "accepted", "pending", "declined", "accepted"];
  let seats = 0;
  for (let n = 0; n < LINKS; n++) {
    for (let k = 0; k < PER_LINK; k++) {
      const who = n < 12 && k === 0 ? 0 : 1 + ((n * 37 + k * 11) % (PEOPLE - 1));
      const state = who === 0 ? (n < 5 ? "accepted" : n < 9 ? "pending" : "declined") : states[(n + k) % states.length];
      seats += Number(seat.run(handleOf(n), person(who), state, now).changes);
    }
  }
  seat.run(handleOf(40), LONE, "accepted", now);
  const own = db.prepare("INSERT OR IGNORE INTO seats (space, email) VALUES (?, ?)");
  for (let n = 0; n < 600; n++) own.run(["acme", "abbey", "initech"][n % 3], person(n % 400));
  const profile = db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?, ?, ?, 0, ?)");
  const seated = new Set(db.prepare("SELECT email FROM seats UNION SELECT email FROM link_seats WHERE state = 'accepted'").all().map((r) => r.email));
  for (let n = 0; n < PEOPLE; n++) if (seated.has(person(n))) profile.run(person(n), `Person ${n}`, n === 0 ? "ada" : `zz${n.toString(36)}q${(n * 7919).toString(36)}`, now);
  const session = db.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)");
  session.run(sha(`door:${SESSION}`), ADA, now, far);
  session.run(sha(`door:${LONE_SESSION}`), LONE, now, far);
  profile.run(LONE, "Lone", "lone", now);
  db.prepare("INSERT INTO prefs (email, value, updated_at) VALUES (?, '{}', ?)").run(LONE, now);
  db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(LONE, now);
  db.prepare("INSERT INTO door_devices (token_hash, email, platform, environment, at, session) VALUES (?, ?, 'ios', 'sandbox', ?, ?)").run(sha("door-device:lone"), LONE, now, sha(`door:${LONE_SESSION}`));
  for (let n = 1; n < PEOPLE; n++) session.run(sha(`door:session ${n}`), person(n), now, far);
  const device = db.prepare("INSERT INTO door_devices (token_hash, email, platform, environment, at, session) VALUES (?, ?, 'ios', 'sandbox', ?, ?)");
  for (let n = 0; n < 3; n++) device.run(sha(`door-device:${phone(n)}`), ADA, now, sha(`door:${SESSION}`));
  for (let n = 3; n < DEVICES; n++) device.run(sha(`door-device:${phone(n)}`), person(1 + (n % (PEOPLE - 1))), now, sha(`door:session ${1 + (n % (PEOPLE - 1))}`));
  const limit = db.prepare("INSERT INTO door_limits (key, slot, n, at) VALUES (?, 1, 1, ?)");
  for (let n = 0; n < 3000; n++) limit.run(sha(`limit ${n}`), now);
  const connection = db.prepare("INSERT INTO connections (id, tag, email, client, client_id, return_to, resource, challenge, grant_hash, grant_until, started_at, until, turned_at, access_hash, access_until, refresh_hash, refresh_until) VALUES (?, ?, ?, 'claude', ?, '', ?, '', '', ?, ?, ?, ?, ?, ?, ?, ?)");
  const part = db.prepare("INSERT INTO connection_spaces (handle, ref, connection_id, link, added_at) VALUES (?, ?, ?, ?, ?)");
  const [access, refresh] = await Promise.all(["p99a", "p99r"].map((kind) => minted({ CODE_PEPPER: PEPPER }, kind, TAG, 0)));
  for (let n = 0; n < PEOPLE; n++) {
    connection.run(n + 1, n === 0 ? TAG : `tag-${n}`, person(n), CLIENT, resourceAt(port), now, now, far, now, n === 0 ? access.hash : "", far, n === 0 ? refresh.hash : "", far);
    for (let k = 0; k < CONNECTED; k++) part.run(handleOf(n === 0 ? k : (n + k) % LINKS), `ref-${n}-${k}`, n + 1, sha(linkKey(n === 0 ? k : (n + k) % LINKS)), now);
  }
  db.exec("COMMIT");
  const counts = Object.fromEntries(["links", "link_seats", "door_devices", "door_sessions", "profiles", "seats", "door_limits"].map((t) => [t, db.prepare(`SELECT count(*) AS n FROM ${t}`).get().n]));
  db.close();
  return { ...counts, placed: seats, access: access.token, refresh: refresh.token };
}

async function freePort() {
  return new Promise((resolve) => {
    const s = createServer();
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });
}

async function startPushStub() {
  const pushed = [];
  const server = createServer((req, res) => {
    req.on("data", () => {});
    req.on("end", () => {
      pushed.push(req.url);
      res.writeHead(200);
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return { server, pushed, origin: `http://127.0.0.1:${server.address().port}` };
}

async function startDev(port, pushOrigin) {
  const log = openSync(join(work, "dev.log"), "w");
  const vars = [`CODE_PEPPER:${PEPPER}`, "LOOP_TEST:1", "HOLDER:acme", `APNS_KEY:${PUSH_KEY}`, "APNS_KEY_ID:READSKEY01", "APNS_TEAM_ID:READSTEAM1", `PUSH_TEST_ORIGIN:${pushOrigin}`, "DOOR_HOST:p99.localhost", `SIGN_KEY_64:${btoa(signKeys().SIGN_KEY)}`];
  const child = spawn(wrangler, ["dev", "-c", config, "--local", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", persist, "--show-interactive-dev-session=false", "--var", ...vars], {
    cwd: root,
    env: { ...process.env, CI: "1" },
    stdio: ["ignore", log, log],
    detached: true,
  });
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const stop = async () => {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
    const late = setTimeout(() => {
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {}
    }, 10000);
    await exited;
    clearTimeout(late);
  };
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error("wrangler dev exited; see .wrangler/store-reads/dev.log");
    try {
      if ((await fetch(`http://127.0.0.1:${port}/health`)).ok) return { stop };
    } catch {}
    await new Promise((res) => setTimeout(res, 200));
  }
  await stop();
  throw new Error("wrangler dev did not answer");
}

function rowsOf(header) {
  const [reads, writes] = String(header ?? "").split(",").map(Number);
  return { reads: reads || 0, writes: writes || 0 };
}

export async function measure(port, pushed, { access, refresh }) {
  const call = async (method, path, { body, form, token, link, headers = {} } = {}) => {
    const sent = { "cf-connecting-ip": "203.0.113.7", ...headers };
    if (body !== undefined) sent["content-type"] = "application/json";
    if (token) sent.authorization = `Bearer ${token}`;
    if (link !== undefined) Object.assign(sent, { authorization: `Bearer ${linkKey(link)}`, "x-p99-link": handleOf(link) });
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: sent, body: form ?? (body === undefined ? undefined : JSON.stringify(body)) });
    const text = await res.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: res.status, rows: rowsOf(res.headers.get("x-p99-rows")), etag: res.headers.get("etag"), json, text };
  };
  const out = [];
  const checks = [];
  const check = (name, ok, detail = "") => checks.push({ name, ok: Boolean(ok), detail });
  const note = async (name, run, want = 200) => {
    const r = await run();
    if (r.status !== want) throw new Error(`${name}: ${r.status} ${r.text.slice(0, 300)}`);
    out.push({ name, reads: r.rows.reads, writes: r.rows.writes });
    return r;
  };
  const listed = await note("list my spaces (GET /id/api/spaces)", () => call("GET", "/id/api/spaces", { token: SESSION }));
  check("the list holds the 2 own spaces she is seated in and her 5 accepted ones, with 4 invitations and 3 declined", listed.json.spaces.length === 7 && listed.json.invites.length === 4 && listed.json.declined.length === 3, JSON.stringify([listed.json.spaces.length, listed.json.invites.length, listed.json.declined?.length]));
  await note("list my spaces again (304)", () => call("GET", "/id/api/spaces", { token: SESSION, headers: { "if-none-match": listed.etag ?? "" } }), 304);
  const accepted = await note("accept an invitation (POST /id/api/accept)", () => call("POST", "/id/api/accept", { token: SESSION, body: { handle: handleOf(5) } }));
  check("the accept is answered with the space", accepted.json.accepted === true && accepted.json.space.handle === handleOf(5));
  const declined = await note("decline a space (POST /id/api/decline)", () => call("POST", "/id/api/decline", { token: SESSION, body: { handle: handleOf(6) } }));
  check("the decline is answered with the handle", declined.json.declined === true);
  const alone = await note("decline an only space, and the profile goes (POST /id/api/decline)", () => call("POST", "/id/api/decline", { token: LONE_SESSION, body: { handle: handleOf(40) } }));
  check("the lone decline is answered", alone.json.declined === true, alone.text.slice(0, 200));
  const banner = (id, token) => ({ id, token, kind: "mention", key: "BUG-12", title: "BUG-12 · Checkout button does nothing", subtitle: "Space 0 · Checkout", body: "Grace mentioned you", who: "Grace", initials: "GH", badge: 1 });
  const relayed = await note("relay 3 banners (POST /id/link/push)", () => call("POST", "/id/link/push", { link: 0, body: { messages: [0, 1, 2].map((n) => banner(n, phone(n))), v: 1 } }));
  check("all 3 banners went out to the stand-in for Apple", relayed.json.results.every((r) => r.gone === false) && pushed.length === 3, `${relayed.text.slice(0, 200)} ${pushed.length}`);
  const emails = Array.from({ length: PER_LINK }, (_, k) => (k === 0 ? ADA : person(1 + ((1 * 37 + k * 11) % (PEOPLE - 1)))));
  const synced = await note("send a member list of 26 (POST /id/link/seats)", () => call("POST", "/id/link/seats", { link: 1, body: { emails, v: 1 } }));
  check("the member list answers who accepted", synced.json.seats === PER_LINK && Array.isArray(synced.json.accepted) && synced.json.accepted.includes(ADA), synced.text.slice(0, 200));
  const fewer = await note("send a member list that drops one person (POST /id/link/seats)", () => call("POST", "/id/link/seats", { link: 1, body: { emails: emails.slice(0, PER_LINK - 1), v: 1 } }));
  check("the shorter list lands", fewer.json.seats === PER_LINK - 1, fewer.text.slice(0, 200));
  const held = await note("reserve a handle (POST /id/link/reserve)", () => call("POST", "/id/link/reserve", { body: { host: "newboard.example.net", want: "newboard", name: "New Board", key_hash: sha("a new link key"), v: 1 } }), 201);
  check("the reservation is granted", held.json.handle === "newboard", held.text.slice(0, 200));
  await note("ask for a sign-in code (POST /id/api/code)", () => call("POST", "/id/api/code", { body: { email: ADA } }), 202);
  const noon = Date.parse(`${new Date().toISOString().slice(0, 10)}T12:00:00.000Z`);
  await note("cron, the run that takes the daily backup", () => call("GET", `/__reads/cron?at=${noon}`));
  await note("cron, a run with nothing to do", () => call("GET", `/__reads/cron?at=${noon + 15 * 60 * 1000}`));
  await note("renew a sign-in (POST /id/api/renew)", () => call("POST", "/id/api/renew", { token: SESSION, body: {} }));
  await note("refresh a proven phone (PUT /id/api/device)", () => call("PUT", "/id/api/device", { token: SESSION, body: { platform: "ios", token: phone(0), environment: "sandbox" } }));
  const mine = await note("list my connections (GET /id/api/connections)", () => call("GET", "/id/api/connections", { token: SESSION }));
  check("the list holds her connection with its 5 spaces", mine.json.connections.length === 1 && mine.json.connections[0].spaces.length === CONNECTED, mine.text.slice(0, 300));
  const ask = (given) => call("POST", "/mcp", { token: access, body: { jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "list_cards", arguments: given } } });
  const first = await note("a connector call to 5 spaces, the first in an hour (POST /mcp)", () => ask({}));
  check("5 spaces answered", JSON.parse(first.json.result.content[0].text).spaces.length === CONNECTED, first.text.slice(0, 300));
  const again = await note("a connector call to 5 spaces (POST /mcp)", () => ask({}));
  check("the time of use is written once an hour", again.rows.writes === 0, String(again.rows.writes));
  await note("a connector call to 1 space (POST /mcp)", () => ask({ space: handleOf(1) }));
  await note("cron, the hourly look at 1,000 connections", () => call("GET", `/__reads/cron?at=${noon + 60 * 60 * 1000}`));
  await note("cron, the daily look at 1,000 connections", () => call("GET", `/__reads/cron?at=${noon + 16 * 60 * 60 * 1000}`));
  const off = await note("take a space off a connection (POST /id/api/connections/1/spaces/space000/end)", () => call("POST", "/id/api/connections/1/spaces/space000/end", { token: SESSION, body: {} }));
  check("4 spaces are left", off.json.left === CONNECTED - 1, off.text.slice(0, 200));
  const form = new URLSearchParams({ grant_type: "refresh_token", refresh_token: refresh, client_id: CLIENT, resource: resourceAt(port) });
  await note("renew a connection (POST /connect/token)", () => call("POST", "/connect/token", { form }));
  await note("end a connection (POST /id/api/connections/1/end)", () => call("POST", "/id/api/connections/1/end", { token: SESSION, body: {} }));
  return { out, checks };
}

async function main() {
  const report = process.env.P99_READS_REPORT === "1";
  if (!existsSync(wrangler)) throw new Error("run npm ci first");
  const port = Number(process.env.P99_STORE_READS_PORT) || (await freePort());
  const seeded = await seed(port);
  const stub = await startPushStub();
  const dev = await startDev(port, stub.origin);
  let failed = 0;
  try {
    const enough = seeded.links === LINKS && seeded.link_seats >= SEATS && seeded.door_devices === DEVICES + 1;
    if (!enough) failed++;
    console.log(`${enough ? "ok" : "not ok"} - the store is seeded with ${seeded.links} links, ${seeded.link_seats} seats, ${seeded.door_devices} phones, ${seeded.door_sessions} sign-ins and ${seeded.profiles} profiles`);
    const { out, checks } = await measure(port, stub.pushed, seeded);
    for (const c of checks) {
      if (!c.ok) failed++;
      console.log(`${c.ok ? "ok" : "not ok"} - ${c.name}${c.ok ? "" : `: ${c.detail}`}`);
    }
    for (const r of out) {
      const bound = BOUNDS[r.name];
      const over = bound === undefined || r.reads > bound;
      if (over) failed++;
      console.log(`${over ? "not ok" : "ok"} - store: ${r.name}: ${r.reads} rows read, ${r.writes} written (bound ${bound})`);
    }
  } finally {
    await dev.stop();
    stub.server.close();
  }
  if (failed > 0 && !report) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();

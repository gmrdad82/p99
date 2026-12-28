import { spawn } from "node:child_process";
import { createHash, createHmac, generateKeyPairSync, randomBytes, randomUUID } from "node:crypto";
import { createServer, request } from "node:http";
import { cpSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { digitsOf, visitor } from "./connector-client.mjs";
import { doorPublic, signedCall } from "../src/connector-wire.js";
import { cspChecks, getter } from "./csp.mjs";
import { emptySpace } from "./empty-space.mjs";
import { endGroup, leash } from "./leash.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const wrangler = join(root, "node_modules", ".bin", "wrangler");
const work = join(root, ".wrangler");
const half = process.argv[2] ?? "";
const persist = join(work, `reads-${half || "state"}`);
const KEY = randomBytes(24).toString("hex");
const PEPPER = "reads-pepper";
const APP_HOST = "app.localhost";
const CARDS = 3500;
const COMMENTS = 15000;
const WAITING = 42;
const PROJECTS = ["Alpha", "Beta", "Gamma"];
const PEOPLE = [
  ["ada@example.com", "ada", "Ada Lovelace"],
  ["grace@example.com", "grace", "Grace Hopper"],
  ["alan@example.com", "alan", "Alan Turing"],
  ["edsger@example.com", "edsger", "Edsger Dijkstra"],
  ["barbara@example.com", "barbara", "Barbara Liskov"],
];
const SESSION = "s".repeat(43);
const EDITOR_SESSION = "e".repeat(43);
const codeOf = (i) => `abcdefgh000${i}`;
const NEWCOMERS = [[7, "radia.newcomer@example.com", "Radia Perlman"], [8, "frances.newcomer@example.com", "Frances Allen"]];
const DESKTOP_FIRST = "Set up P99 on your computer first, then sign in here.";

const STEP_MS = 5000;
const PUSH_KEY = generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }).replace(/\n/g, "");
const pushed = [];
let pushOrigin = null;

async function startPushStub() {
  const server = createServer((req, res) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      pushed.push({ path: req.url, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") });
      res.writeHead(200);
      res.end();
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  pushOrigin = `http://127.0.0.1:${server.address().port}`;
  return server;
}

export const BOUNDS = {
  "idle sync (hub board, 304)": 10,
  "idle sync (hub board since cursor, 304)": 10,
  "idle sync after someone read a card (hub since, if-none-match)": 10,
  "read the same card again (issues, if-none-match)": 10,
  "open the board (web, warm)": 400,
  "open a card (CLI)": 600,
  "find 1 key of a text (CLI)": 6,
  "find 10 keys of a text (CLI)": 30,
  "find 10 keys under another kind (CLI)": 80,
  "find 10 keys nobody has (CLI)": 30,
  "find 10 keys of a text (web)": 40,
  "read a card (hub, issues)": 120,
  "open a card (web)": 600,
  "search (board done q)": 9000,
  "search one project (web)": 9000,
  "search two projects (web)": 9000,
  "search three projects (web)": 9000,
  "search (CLI list q)": 800,
  "waiting list (CLI)": 3200,
  "waiting list again (CLI, warm)": 20,
  "list open cards again (CLI cards, warm)": 20,
  "list open cards again (CLI cards, 304)": 10,
  "waiting list again (CLI, 304)": 10,
  "waiting list (web)": 3200,
  "ask the person on a card in New (CLI)": 120,
  "ask the person (CLI)": 80,
  "waiting list with an ask (CLI)": 3250,
  "pin a card (CLI)": 50,
  "waiting list with 5 pins (CLI)": 3400,
  "unpin a card (CLI)": 50,
  "take back a seen (CLI)": 50,
  "seen a Validating card (CLI)": 80,
  "waiting list with 5 seen (CLI)": 3200,
  "answer the ask (CLI)": 80,
  "two agents settle a card (CLI)": 50,
  "an agent writes to another (CLI)": 90,
  "an agent's files are checked (CLI)": 90,
  "a file for a turn goes up (CLI)": 60,
  "a voice note's sound goes up (CLI)": 60,
  "the comment of a voice note (CLI)": 160,
  "a video's frame is stored (CLI)": 20,
  "a video's frame is sent again (CLI)": 10,
  "a video's frame is read (CLI)": 10,
  "an agent writes to another with a file (CLI)": 130,
  "the open turns (sync)": 20,
  "a turn is sent (sync)": 50,
  "a turn is taken (CLI)": 50,
  "board after a turn (hub since)": 300,
  "an agent accepts the plan (CLI)": 100,
  "read a card two agents settle (hub, issues)": 120,
  "waiting list with an agreed plan (CLI)": 3250,
  "go on an agreed plan (CLI)": 110,
  "an agent accepts a plan the person had allowed (CLI)": 100,
  "a last note to an agent (CLI)": 90,
  "an agent takes its question back (CLI)": 100,
  "a go straight to an agent (CLI)": 140,
  "the same go again (CLI)": 65,
  "an agent says it works on a card (CLI)": 60,
  "web me": 330,
  "web profile": 250,
  "old session accepted": 60,
  "hub catch-up after a write (board since)": 300,
  "the space's people (web Owner)": 80,
  "invite by mail (web Owner)": 80,
  "resend an invite (web Owner)": 20,
  "delete a pending invite (web Owner)": 30,
  "mail a new link (web Owner)": 50,
  "revoke a code (web Owner)": 20,
  "register a device (web)": 30,
  "list my devices (CLI)": 10,
  "comment that tells a device (CLI)": 700,
  "mark a push read (phone)": 250,
  "remove a device (CLI)": 10,
  "an assistant lists the projects (connector)": 80,
  "an assistant lists cards (connector, cold)": 7500,
  "an assistant lists cards again (connector, warm)": 40,
  "an assistant lists one short lane (connector)": 1500,
  "an assistant lists Done (connector)": 21000,
  "an assistant asks what waits (connector, cold)": 2500,
  "an assistant asks what waits again (connector, warm)": 40,
  "an assistant searches (connector)": 800,
  "an assistant searches a word on every card (connector)": 16000,
  "an assistant reads a card (connector)": 700,
  "an assistant lists the people (connector)": 100,
  "an assistant files the first card into a lane with no places (connector)": 5500,
  "an assistant files a card (connector)": 2000,
  "an assistant files the same card again (connector)": 80,
  "an assistant comments (connector)": 300,
  "an assistant moves a card with a comment (connector)": 1000,
  "an assistant assigns a card (connector)": 300,
  "an assistant marks a card with a comment (connector)": 450,
  "an assistant renews its token (connector)": 10,
  "a person's grant for the one connector": 40,
  "the shared board redeems a grant": 5,
  "the shared board lists the projects": 80,
  "the shared board lists cards (cold)": 7500,
  "the shared board lists cards again (warm)": 40,
  "the shared board reads a card": 900,
  "the shared board files a card": 2000,
  "the shared board comments": 300,
  "the shared board asks under an ended connection": 20,
  "the shared board ends a connection": 5,
  "list the connections (web Owner)": 20,
  "list my connections (web Editor)": 20,
};

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = "total cart checkout invoice export button page login search filter report chart upload avatar mail board lane title colour font sidebar menu modal date price order customer refund shipping tax label sync".split(" ");
const SYLLABLES = ["ka", "lo", "mi", "nu", "pe", "ri", "so", "ta", "ve", "zo"];
const RARE = Array.from({ length: 100 }, (_, n) => SYLLABLES[n % 10] + SYLLABLES[Math.floor(n / 10)] + "mi");

function dbFile() {
  const dir = join(persist, "v3", "d1", "miniflare-D1DatabaseObject");
  const file = readdirSync(dir).find((f) => f.endsWith(".sqlite") && f !== "metadata.sqlite");
  return join(dir, file);
}

const hmac = (text) => createHmac("sha256", PEPPER).update(text).digest("hex");

export function seed() {
  rmSync(persist, { recursive: true, force: true });
  mkdirSync(persist, { recursive: true });
  emptySpace(persist);
  const db = new DatabaseSync(dbFile());
  const r = rng(99);
  const pick = (list) => list[Math.floor(r() * list.length)];
  const day = (n) => new Date(Date.UTC(2025, 0, 1) + n * 864e5).toISOString();
  const now = new Date().toISOString();
  const today = Date.parse(`${now.slice(0, 10)}T00:00:00.000Z`);
  const dueDay = (n) => new Date(today + (n < 5 ? -1 - n : 3 + n) * 864e5).toISOString().slice(0, 10);
  db.exec("BEGIN");
  const lanes = db.prepare("SELECT id, role FROM labels ORDER BY id").all();
  const done = lanes.find((l) => l.role === "done").id;
  const open = lanes.filter((l) => l.role !== "done").map((l) => l.id);
  const weights = [35, 40, 12, 8, 5];
  const openLane = () => {
    let at = r() * 100;
    for (let i = 0; i < open.length; i++) if ((at -= weights[i] ?? 0) < 0) return open[i];
    return open[0];
  };
  PROJECTS.forEach((name, i) => {
    db.prepare("INSERT INTO projects (name, created_at) VALUES (?, ?)").run(name, day(i));
    db.prepare("INSERT INTO hosts (host, config_json, created_at, project_id) VALUES (?, '{}', ?, ?)").run(`${name.toLowerCase()}.example.com`, day(i), i + 1);
    db.prepare(`INSERT INTO hooks (host, service, url_sealed, hint, events_json, created_at, created_by, updated_at) VALUES (?, 'slack', 'sealed', 'abcd', '["created"]', ?, 'ada@example.com', ?)`).run(`${name.toLowerCase()}.example.com`, day(i), day(i));
  });
  db.prepare("INSERT INTO github (host, repo, hook_id, created_at, updated_at) VALUES ('alpha.example.com', 'example/alpha', 1, ?, ?)").run(day(0), day(0));
  const code = db.prepare(
    "INSERT INTO codes (hash, hint, name, email, manager, created_at, created_by, grant_json, role, totp_secret) VALUES (?, 'abcd', ?, ?, 0, ?, 'ada@example.com', ?, ?, NULL)",
  );
  PEOPLE.forEach(([email, username, name], i) => {
    db.prepare("INSERT INTO people (email, username, created_at, name) VALUES (?, ?, ?, ?)").run(email, username, day(i), name);
    code.run(hmac(codeOf(i)), name, email, day(i), i < 3 ? '{"space":true}' : `{"projects":[${(i % 3) + 1}]}`, i === 0 ? "owner" : "editor");
    db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(email, day(i));
  });
  for (const [n, email, name] of NEWCOMERS) code.run(hmac(codeOf(n)), name, email, now, '{"space":true}', "viewer");
  db.prepare("INSERT INTO app_sessions (token_hash, code_id, created_at, expires_at) VALUES (?, 1, ?, ?)").run(hmac(`session:${SESSION}`), now, new Date(Date.now() + 864e5 * 20).toISOString());
  db.prepare("INSERT INTO app_sessions (token_hash, code_id, created_at, expires_at) VALUES (?, 2, ?, ?)").run(hmac(`session:${EDITOR_SESSION}`), now, new Date(Date.now() + 864e5 * 20).toISOString());
  const item = db.prepare(
    `INSERT INTO items (client_uid, kind, label_id, open, title, body, host, page_url, page_path, page_title, reporter_email, reporter_name,
      reporter_json, reporter_agent, assignee, context_json, marks_json, search_text, comment_count, public_comment_count,
      activity_at, public_activity_at, created_at, updated_at, closed_at, resolution, project_id, mark, due)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?, '{}', ?, ?, '{}', '[]', ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const event = db.prepare("INSERT INTO events (item_id, actor_email, actor_agent, kind, detail_json, internal, at) VALUES (?, ?, ?, ?, ?, 0, ?)");
  const kinds = ["bug", "feature", "improvement", "task"];
  for (let id = 1; id <= CARDS; id++) {
    const isOpen = id > CARDS - 600 || r() < 0.05;
    const project = 1 + Math.floor(r() * 3);
    const who = pick(PEOPLE);
    const title = `${pick(WORDS)} ${pick(WORDS)} ${pick(RARE)} breaks on ${pick(WORDS)} ${id}`;
    const created = day(Math.floor((id / CARDS) * 700));
    const closed = isOpen ? null : day(Math.floor((id / CARDS) * 700) + 3);
    const host = `${PROJECTS[project - 1].toLowerCase()}.example.com`;
    item.run(
      `seed-${id}`, pick(kinds), isOpen ? openLane() : done, isOpen ? 1 : 0, title, `Steps for ${title}.`, host, `https://${host}/`, "/",
      who[0], who[2], r() < 0.3 ? 1 : 0, r() < 0.6 ? pick(PEOPLE)[0] : null, title.toLowerCase(), closed ?? created, closed ?? created,
      created, closed ?? created, closed, isOpen ? null : "fixed", project, isOpen ? null : r() < 0.5 ? "check" : null, isOpen && r() < 0.1 ? dueDay(Math.floor(r() * 30)) : null,
    );
    event.run(id, who[0], 0, "created", JSON.stringify({ kind: "bug", title }), created);
    if (!isOpen) event.run(id, pick(PEOPLE)[0], 0, "label", JSON.stringify({ from: "New", to: "Done" }), closed);
  }
  const comment = db.prepare(
    "INSERT INTO comments (item_id, client_uid, author_email, author_name, author_manager, body, internal, author_agent, created_at) VALUES (?, ?, ?, ?, 0, ?, 0, ?, ?)",
  );
  for (let n = 1; n <= COMMENTS; n++) {
    const id = 1 + Math.floor(r() * CARDS);
    const who = pick(PEOPLE);
    comment.run(id, `seed-comment-${n}`, who[0], who[2], `Looked at ${pick(WORDS)} again (${n}).`, r() < 0.3 ? 1 : 0, day(Math.floor((id / CARDS) * 700) + 1));
  }
  db.exec("UPDATE items SET comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id), public_comment_count = (SELECT count(*) FROM comments c WHERE c.item_id = items.id)");
  const read = db.prepare("INSERT OR IGNORE INTO reads (actor_email, item_id, read_at) VALUES (?, ?, ?)");
  for (const [email] of PEOPLE.slice(0, 3)) for (let id = 1; id <= CARDS; id++) if (r() < 0.6) read.run(email, id, now);
  db.prepare(
    `INSERT INTO attachments (item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at)
     VALUES (1, 'shot-1', 0, 'screenshot', 'screenshot.png', 'image/png', 1024, ?, 'items/1/shot-1', 'ada@example.com', ?, ?)`,
  ).run("0".repeat(64), now, now);
  db.prepare(
    `INSERT INTO attachments (item_id, client_uid, internal, role, name, type, bytes, sha256, r2_key, actor_email, created_at, stored_at)
     VALUES (1, 'page-1', 0, 'page', 'page.png', 'image/png', 2048, ?, 'items/1/page-1', 'ada@example.com', ?, ?)`,
  ).run("1".repeat(64), now, now);
  const mention = db.prepare("INSERT OR IGNORE INTO mentions (email, item_id, comment_id, at, reason) VALUES (?, ?, 1, ?, 'mention')");
  for (let n = 0; n < 12; n++) mention.run("ada@example.com", CARDS - Math.floor(r() * 600), now);
  db.exec("COMMIT");
  db.close();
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

export async function startDev(port, more = []) {
  mkdirSync(work, { recursive: true });
  const log = openSync(join(work, `reads-dev${half && `-${half}`}.log`), "w");
  const vars = [`KEY_P99:${KEY}`, `CODE_PEPPER:${PEPPER}`, `APP_HOST:${APP_HOST}`, "LOOP_TEST:1", ...more];
  if (pushOrigin) vars.push(`APNS_KEY:${PUSH_KEY}`, "APNS_KEY_ID:READSKEY01", "APNS_TEAM_ID:READSTEAM1", `PUSH_TEST_ORIGIN:${pushOrigin}`, "HANDLE:reads");
  const child = spawn(wrangler, ["dev", "--local", "--inspector-port", "0", "--port", String(port), "--ip", "127.0.0.1", "--persist-to", persist, "--show-interactive-dev-session=false", "--var", ...vars], {
    cwd: root,
    env: { ...process.env, CI: "1" },
    stdio: ["ignore", log, log],
    detached: true,
  });
  leash(child);
  const exited = new Promise((resolve) => child.once("exit", resolve));
  const stop = async () => {
    endGroup(child);
    const late = setTimeout(() => endGroup(child, "SIGKILL"), 10000);
    await exited;
    clearTimeout(late);
  };
  for (let i = 0; i < 300; i++) {
    if (child.exitCode !== null) throw new Error("wrangler dev exited; see .wrangler/reads-dev*.log");
    try {
      if ((await fetch(`http://127.0.0.1:${port}/_p99/health`)).ok) return { stop, pid: child.pid };
    } catch {}
    await new Promise((res) => setTimeout(res, 200));
  }
  await stop();
  throw new Error("wrangler dev didn't answer");
}

const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");

export function client(port) {
  const signed = async (method, path, { body, file, type = "text/plain", actor = { email: "ada@example.com", name: "Ada Lovelace", agent: true }, headers = {} } = {}) => {
    const bytes = file ? file : body === undefined ? Buffer.alloc(0) : Buffer.from(JSON.stringify(body));
    const hash = sha256(bytes);
    const actorText = Buffer.from(JSON.stringify(actor)).toString("base64url");
    const ts = Math.floor(Date.now() / 1000);
    const sig = createHmac("sha256", KEY).update(`v1\n${ts}\n${method}\n${path}\n${actorText}\n${hash}`).digest("hex");
    const sent = { "x-p99-version": "5.0.0", "x-p99-key-id": "p99", "x-p99-auth": `v1 ts=${ts},sig=${sig}`, "x-content-sha256": hash, "x-p99-actor": actorText, ...headers };
    if (bytes.length) sent["content-type"] = file ? type : "application/json";
    const res = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: sent, body: bytes.length ? bytes : undefined });
    return answer(res);
  };
  const web = (method, path, { body, headers = {}, token = SESSION } = {}) =>
    new Promise((resolve, reject) => {
      const bytes = body === undefined ? null : Buffer.from(JSON.stringify(body));
      const sent = { host: `${APP_HOST}:${port}`, "x-p99-app": "1", origin: `http://${APP_HOST}:${port}`, cookie: `__Host-p99=${token}`, ...headers };
      if (bytes) Object.assign(sent, { "content-type": "application/json", "content-length": bytes.length });
      const req = request({ host: "127.0.0.1", port, path, method, headers: sent }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {}
          resolve({ status: res.statusCode, rows: rowsOf(res.headers["x-p99-rows"]), etag: res.headers.etag ?? null, cookie: String(res.headers["set-cookie"] ?? ""), json, text });
        });
      });
      req.on("error", reject);
      if (bytes) req.write(bytes);
      req.end();
    });
  return { signed, web };
}

function rowsOf(header) {
  const [reads, writes] = String(header ?? "").split(",").map(Number);
  return { reads: reads || 0, writes: writes || 0 };
}

async function answer(res) {
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  return { status: res.status, rows: rowsOf(res.headers.get("x-p99-rows")), etag: res.headers.get("etag"), json, text };
}

export async function measure(port) {
  const { signed, web } = client(port);
  const out = [];
  const note = async (name, run) => {
    const r = await run();
    if (r.status >= 400) throw new Error(`${name}: ${r.status} ${r.text.slice(0, 300)}`);
    out.push({ name, status: r.status, reads: r.rows.reads, writes: r.rows.writes });
    return r;
  };
  const key = "BUG-3400";
  const cli = await note("open the board (hub, cold)", () => signed("GET", "/_p99/v1/board"));
  await note("open the board (hub, warm)", () => signed("GET", "/_p99/v1/board"));
  await note("idle sync (hub board, 304)", () => signed("GET", "/_p99/v1/board", { headers: { "if-none-match": cli.etag ?? "" } }));
  const cursor = cli.json?.cursor ?? null;
  const since = `/_p99/v1/board?since=${encodeURIComponent(cursor)}`;
  const idle = await note("idle sync (hub board since cursor)", () => signed("GET", since));
  await note("idle sync (hub board since cursor, 304)", () => signed("GET", since, { headers: { "if-none-match": idle.etag ?? "" } }));
  const web50 = await note("open the board (done=50, cold)", () => signed("GET", "/_p99/v1/board?done=50"));
  const real = cli.json?.cards?.find?.((c) => c.lane < 5)?.key ?? key;
  await note("open a card (CLI)", () => signed("GET", `/_p99/v1/cards/${real}`));
  const tenth = (n) => `/_p99/v1/known?keys=${(cli.json?.cards ?? []).slice(0, n).map((c) => c.key).join(",")}`;
  await note("find 1 key of a text (CLI)", () => signed("GET", tenth(1)));
  await note("find 10 keys of a text (CLI)", () => signed("GET", tenth(10)));
  await note("find 10 keys under another kind (CLI)", () => signed("GET", `/_p99/v1/known?keys=${(cli.json?.cards ?? []).slice(0, 10).map((c) => `VID-${c.key.split("-")[1]}`).join(",")}`));
  await note("find 10 keys nobody has (CLI)", () => signed("GET", `/_p99/v1/known?keys=${Array.from({ length: 10 }, (_, i) => `BUG-${900001 + i}`).join(",")}`));
  await note("find 10 keys of a text (web)", () => web("GET", tenth(10).replace("/v1/", "/api/")));
  const issue = await note("read a card (hub, issues)", () => signed("GET", `/_p99/v1/issues/${real}`));
  const filer = issue.json?.issue?.reporter;
  if (!filer || typeof filer.username !== "string" || !filer.username || !("avatar" in filer)) throw new Error(`the card names who filed it without a username and picture: ${JSON.stringify(filer)}`);
  await note("read the same card again (issues, if-none-match)", () => signed("GET", `/_p99/v1/issues/${real}`, { headers: { "if-none-match": issue.etag ?? "" } }));
  await note("another person reads a card (web issues)", () => web("GET", `/_p99/api/issues/BUG-3300`));
  await note("idle sync after someone read a card (hub since, if-none-match)", () => signed("GET", since, { headers: { "if-none-match": idle.etag ?? "" } }));
  const listed = await note("list open cards (CLI cards)", () => signed("GET", "/_p99/v1/cards"));
  await note("list open cards again (CLI cards, warm)", () => signed("GET", "/_p99/v1/cards"));
  await note("list open cards again (CLI cards, 304)", () => signed("GET", "/_p99/v1/cards", { headers: { "if-none-match": listed.etag ?? "" } }));
  await note("search (CLI list q)", () => signed("GET", "/_p99/v1/issues?scope=all&q=kalomi"));
  await note("search (board done q)", () => signed("GET", "/_p99/v1/board?done=50&q=kalomi"));
  const waited = await note("waiting list (CLI)", () => signed("GET", "/_p99/v1/cards/waiting"));
  if (waited.json?.count !== WAITING || waited.json?.cards?.length !== WAITING) throw new Error(`the seed's waiting list holds ${waited.json?.count} cards, not ${WAITING}: its size must not follow the calendar`);
  await note("waiting list again (CLI, warm)", () => signed("GET", "/_p99/v1/cards/waiting"));
  await note("waiting list again (CLI, 304)", () => signed("GET", "/_p99/v1/cards/waiting", { headers: { "if-none-match": waited.etag ?? "" } }));
  await note("ask the person on a card in New (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/ask`, { body: { text: "Grace wants a CSV export; I propose --csv" } }));
  await note("ask the person (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/ask`, { body: { text: "Grace wants a CSV export; I propose --csv" } }));
  await note("waiting list with an ask (CLI)", () => signed("GET", "/_p99/v1/cards/waiting"));
  const pinned = (cli.json?.cards ?? []).filter((c) => c.lane < 5 && c.key !== real).slice(0, 5).map((c) => c.key);
  await note("pin a card (CLI)", () => signed("PUT", `/_p99/v1/cards/${pinned[0]}/pin`));
  for (const k of pinned.slice(1)) await signed("PUT", `/_p99/v1/cards/${k}/pin`);
  await note("waiting list with 5 pins (CLI)", () => signed("GET", "/_p99/v1/cards/waiting"));
  await note("unpin a card (CLI)", () => signed("DELETE", `/_p99/v1/cards/${pinned[0]}/pin`));
  for (const k of pinned.slice(1)) await signed("DELETE", `/_p99/v1/cards/${k}/pin`);
  await note("take back a seen (CLI)", () => signed("DELETE", `/_p99/v1/cards/${real}/dismiss`));
  const seen = (cli.json?.cards ?? []).filter((c) => c.status === "validating").slice(0, 5).map((c) => c.key);
  await note("seen a Validating card (CLI)", () => signed("POST", `/_p99/v1/cards/${seen[0]}/dismiss`));
  for (const k of seen.slice(1)) await signed("POST", `/_p99/v1/cards/${k}/dismiss`);
  await note("waiting list with 5 seen (CLI)", () => signed("GET", "/_p99/v1/cards/waiting"));
  for (const k of seen) await signed("DELETE", `/_p99/v1/cards/${k}/dismiss`);
  await note("answer the ask (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/answer`, { body: { go: true }, actor: { email: "ada@example.com", name: "Ada Lovelace" } }));
  const by = (via) => ({ email: "ada@example.com", name: "Ada Lovelace", agent: true, via });
  await note("two agents settle a card (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/settle`, { body: { with: "codex" }, actor: by("claude") }));
  const said = await note("an agent writes to another (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/turns`, { body: { client_uid: randomUUID(), body: "Cache the total per cart.", to: "codex" }, actor: by("claude") }));
  await note("the open turns (sync)", () => signed("GET", "/_p99/v1/turns"));
  await note("a turn is sent (sync)", () => signed("POST", `/_p99/v1/turns/${said.json.turn.id}/sent`, { body: { revision: 1, session: "session-one" } }));
  await note("a turn is taken (CLI)", () => signed("POST", `/_p99/v1/turns/${said.json.turn.id}/take`, { body: { revision: 1, session: "session-one", agent: "codex" }, actor: by("codex") }));
  await note("board after a turn (hub since)", () => signed("GET", since));
  const words = Buffer.from("the measured totals");
  const files = [{ name: "totals.txt", type: "text/plain", bytes: words.length, sha256: sha256(words), head: words.toString("base64") }];
  const turned = { client_uid: randomUUID(), body: "The totals are in the file.", to: "claude" };
  const check = await note("an agent's files are checked (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/turns/check`, { body: { ...turned, files }, actor: by("codex") }));
  const held = randomUUID();
  await note("a file for a turn goes up (CLI)", () => signed("PUT", `/_p99/v1/issues/${real}/attachments/${held}?name=totals.txt&role=file&for=turn`, { file: words, actor: by("codex") }));
  const film = await signed("PUT", `/_p99/v1/issues/${real}/attachments/${randomUUID()}?name=checkout.webm&role=file`, { file: readFileSync(new URL("./fixtures/clip.webm", import.meta.url)), type: "video/webm" });
  const still = { file: readFileSync(new URL("./fixtures/frame.jpg", import.meta.url)), type: "image/jpeg" };
  const framed = await note("a video's frame is stored (CLI)", () => signed("PUT", `/_p99/v1/files/${film.json.id}/frame?seconds=3`, still));
  if (framed.status !== 201 || framed.json.frame !== true) throw new Error(`the frame was not stored: ${framed.status} ${framed.text}`);
  const kept = await note("a video's frame is sent again (CLI)", () => signed("PUT", `/_p99/v1/files/${film.json.id}/frame?seconds=9`, still));
  if (kept.status !== 200 || kept.json.seconds !== 3) throw new Error(`the first frame did not stay: ${kept.status} ${kept.text}`);
  await note("a video's frame is read (CLI)", () => signed("GET", `/_p99/v1/files/${film.json.id}/frame`));
  const plans = await note("an agent writes to another with a file (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/turns`, { body: { ...turned, files: [held], seen: check.json.seen }, actor: by("codex") }));
  await note("an agent accepts the plan (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/agree`, { body: { comment: plans.json.comment.id, revision: 1 }, actor: by("claude") }));
  await note("read a card two agents settle (hub, issues)", () => signed("GET", `/_p99/v1/issues/${real}`));
  const plan = await note("waiting list with an agreed plan (CLI)", () => signed("GET", "/_p99/v1/cards/waiting"));
  const talk = plan.json.cards.find((c) => c.key === real)?.settled;
  await note("go on an agreed plan (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/answer`, { body: { with: "codex", talk_at: talk?.at }, actor: { email: "ada@example.com", name: "Ada Lovelace" } }));
  const again = await signed("POST", `/_p99/v1/cards/${real}/turns`, { body: { client_uid: randomUUID(), body: "And one total per currency.", to: "codex" }, actor: by("claude") });
  await note("an agent accepts a plan the person had allowed (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/agree/done`, { body: { comment: again.json.comment.id, revision: 1, done: "In our chat: one total per currency." }, actor: by("codex") }));
  await note("a last note to an agent (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/turns/last`, { body: { client_uid: randomUUID(), body: "Nothing more is needed.", to: "claude" }, actor: by("codex") }));
  const question = await signed("POST", `/_p99/v1/cards/${real}/ask`, { body: { text: "Shall I round it?" }, actor: by("claude") });
  await note("an agent takes its question back (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/ask/done`, { body: { asked: question.json.at, done: "In our chat: yes, round it." }, actor: by("claude") }));
  await note("an agent says it works on a card (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/handling`, { body: { state: "working" } }));
  await note("CLI me/profile", () => signed("GET", "/_p99/v1/me/profile"));
  await note("CLI space", () => signed("GET", "/_p99/v1/space"));
  await note("CLI people", () => signed("GET", "/_p99/v1/people"));
  await note("CLI projects", () => signed("GET", "/_p99/v1/projects"));
  await note("old session accepted", () => web("GET", "/_p99/app/spaces"));
  await note("web me", () => web("GET", "/_p99/api/me"));
  await note("web profile", () => web("GET", "/_p99/api/me/profile"));
  const wb = await note("open the board (web, cold)", () => web("GET", "/_p99/api/board?done=50"));
  await note("open the board (web, warm)", () => web("GET", "/_p99/api/board?done=50"));
  await note("idle sync (web board, 304)", () => web("GET", "/_p99/api/board?done=50", { headers: { "if-none-match": wb.etag ?? "" } }));
  for (const [names, many] of [[["Alpha"], "one project"], [["Alpha", "Beta"], "two projects"], [PROJECTS, "three projects"]]) {
    await note(`search ${many} (web)`, () => web("GET", "/_p99/api/board?done=200&q=kalomi" + names.map((name) => `&project=${name}`).join("")));
  }
  await note("open a card (web)", () => web("GET", `/_p99/api/cards/${real}`));
  await note("waiting list (web)", () => web("GET", "/_p99/api/cards/waiting"));
  await note("stream ticket (web)", () => web("POST", "/_p99/api/stream-ticket", { body: {} }));
  await note("the space's people (web Owner)", () => web("GET", "/_p99/api/codes"));
  const invited = await note("invite by mail (web Owner)", () => web("POST", "/_p99/api/codes", { body: { name: "Frances Allen", email: "frances@example.com", role: "viewer", grant: { projects: ["Alpha"] } } }));
  const pending = invited.json?.code?.id;
  await note("resend an invite (web Owner)", () => web("POST", `/_p99/api/codes/${pending}/resend`, { body: {} }));
  await note("delete a pending invite (web Owner)", () => web("DELETE", `/_p99/api/codes/${pending}`));
  const other = await note("invite another (web Owner)", () => web("POST", "/_p99/api/codes", { body: { name: "Hedy Lamarr", email: "hedy@example.com", role: "editor", grant: { space: true } } }));
  const fresh = await note("mail a new link (web Owner)", () => web("POST", `/_p99/api/codes/${other.json?.code?.id}/relink`, { body: {} }));
  await note("revoke a code (web Owner)", () => web("POST", `/_p99/api/codes/${fresh.json?.code?.id}/revoke`, { body: {} }));
  await note("comment (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/comments`, { body: { body: "Measured.", client_uid: "6f0a4a52-6b1c-4f7e-9d1e-1a2b3c4d5e6f" } }));
  const heard = randomUUID();
  await note("a voice note's sound goes up (CLI)", () => signed("PUT", `/_p99/v1/issues/${real}/attachments/${heard}?name=voice.ogg&role=file&for=voice`, { file: readFileSync(new URL("./fixtures/voice.ogg", import.meta.url)), type: "audio/ogg" }));
  await note("the comment of a voice note (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/comments`, { body: { body: "", client_uid: randomUUID(), voice: { file: heard, ms: 3000 } } }));
  const device = (n) => ({ platform: "ios", token: String(n).repeat(64), environment: "sandbox", bundle: "com.pitomd.p99", name: "iPhone" });
  const mine = await note("register a device (web)", () => web("PUT", "/_p99/api/devices", { body: device(1) }));
  await note("register a device (web Editor)", () => web("PUT", "/_p99/api/devices", { token: EDITOR_SESSION, body: device(2) }));
  await note("list my devices (CLI)", () => signed("GET", "/_p99/v1/devices"));
  const before = pushed.length;
  await note("comment that tells a device (CLI)", () => signed("POST", `/_p99/v1/cards/${real}/comments`, { body: { body: "Over to you, @grace.", client_uid: randomUUID() }, actor: { email: "alan@example.com", name: "Alan Turing" } }));
  for (let i = 0; i < 50 && pushed.length === before; i++) await new Promise((res) => setTimeout(res, 100));
  const sent = pushed.slice(before);
  if (!sent.some((p) => p.path === `/apns/sandbox/3/device/${"2".repeat(64)}` && JSON.parse(p.body).aps?.alert?.body === "Alan mentioned you: Over to you, @grace." && JSON.parse(p.body).aps?.alert?.title?.startsWith(real + " · "))) {
    throw new Error(`the comment did not reach Grace's device through the APNs stand-in: ${JSON.stringify(sent.map((p) => p.path))}`);
  }
  const told = JSON.parse(sent.find((p) => p.path === `/apns/sandbox/3/device/${"2".repeat(64)}`).body);
  if (typeof told.aps?.badge !== "number" || told.aps.badge < 1 || typeof told.read !== "string" || !String(told.read_url).endsWith("/_p99/push/read")) {
    throw new Error(`Grace's push carries no badge or read action: ${JSON.stringify(told)}`);
  }
  const read = await note("mark a push read (phone)", () =>
    fetch(told.read_url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: told.key, token: told.read, device: "2".repeat(64) }) }).then(answer),
  );
  if (read.json?.read !== true || read.json?.badge !== told.aps.badge - 1) throw new Error(`the read action did not mark the card: ${read.text.slice(0, 200)}`);
  await note("remove a device (CLI)", () => signed("DELETE", `/_p99/v1/devices/${mine.json?.device?.id}`));
  await note("board after a write (done=50)", () => signed("GET", "/_p99/v1/board?done=50", { headers: { "if-none-match": web50.etag ?? "" } }));
  await note("hub catch-up after a write (board since)", () => signed("GET", `/_p99/v1/board?since=${encodeURIComponent(cursor)}`));
  await note("hub reads the changed card (issues)", () => signed("GET", `/_p99/v1/issues/${real}`));
  await note("cron (first run, starts the daily backup)", () => fetch(`http://127.0.0.1:${port}/_p99/test/cron`, { method: "POST" }).then(answer));
  for (let n = 2; n <= 4; n++) await note(`cron (run ${n})`, () => fetch(`http://127.0.0.1:${port}/_p99/test/cron`, { method: "POST" }).then(answer));
  if (pushOrigin) {
    const assistant = await signedInAssistant(port);
    await assistant.call();
    await note("an assistant lists the projects (connector)", async () => counted(await assistant.call()));
    const tool = toolOf(assistant);
    const listing = await note("an assistant lists cards (connector, cold)", () => tool("list_cards"));
    await note("an assistant lists cards again (connector, warm)", () => tool("list_cards"));
    await note("an assistant lists one short lane (connector)", () => tool("list_cards", { lanes: ["releasing"] }));
    await note("an assistant lists Done (connector)", () => tool("list_cards", { lanes: ["done"] }));
    await note("an assistant asks what waits (connector, cold)", () => tool("waiting_cards"));
    await note("an assistant asks what waits again (connector, warm)", () => tool("waiting_cards"));
    await note("an assistant searches (connector)", () => tool("search_cards", { text: "kalomi" }));
    await note("an assistant searches a word on every card (connector)", () => tool("search_cards", { text: "breaks", state: "any" }));
    await note("an assistant reads a card (connector)", () => tool("read_card", { key: listing.answer.cards[0].key }));
    await note("an assistant lists the people (connector)", () => tool("list_people"));
    await note("an assistant renews its token (connector)", async () => counted(await assistant.renew()));
    await note("list the connections (web Owner)", () => web("GET", "/_p99/api/connections"));
    await note("list my connections (web Editor)", () => web("GET", "/_p99/api/connections", { token: EDITOR_SESSION }));
  }
  const untouched = (await signed("GET", "/_p99/v1/cards?status=new")).json.cards.find((card) => card.key !== real && card.reporter.name === "Ada Lovelace" && !card.reporter.agent);
  const straight = () => signed("POST", `/_p99/v1/cards/${untouched.key}/answer`, { body: { with: "codex" }, actor: { email: "ada@example.com", name: "Ada Lovelace" } });
  await note("a go straight to an agent (CLI)", straight);
  await note("the same go again (CLI)", straight);
  return out;
}

const counted = (r) => ({ ...r, rows: rowsOf(r.headers.get("x-p99-rows")) });

function toolOf(assistant) {
  return async (name, given = {}) => {
    const r = counted(await assistant.call(name, given));
    if (!r.json?.result || r.json.result.isError) throw new Error(`${name}: ${r.text.slice(0, 300)}`);
    return { ...r, answer: JSON.parse(r.json.result.content[0].text) };
  };
}

async function signedInAssistant(port) {
  const { totp_key: totp } = (await client(port).signed("POST", "/_p99/v1/codes/3/totp")).json;
  return visitor(`http://127.0.0.1:${port}`, fetch).connect(PEOPLE[2][0], digitsOf(totp, Date.now()));
}

export async function assistantWrites(port) {
  const out = [];
  const tool = toolOf(await signedInAssistant(port));
  const note = async (name, run) => {
    const r = await run();
    out.push({ name, status: r.status, reads: r.rows.reads, writes: r.rows.writes });
    return r;
  };
  const { answer: made } = await note("an assistant files the first card into a lane with no places (connector)", () => tool("create_card", { project: "Alpha", title: "Measured by an assistant", text: "Made up." }));
  await note("an assistant files the same card again (connector)", () => tool("create_card", { project: "Alpha", title: "Measured by an assistant", text: "Made up." }));
  await note("an assistant comments (connector)", () => tool("comment_on_card", { key: made.key, text: "Measured." }));
  await note("an assistant files a card (connector)", () => tool("create_card", { project: "Alpha", title: "Another one" }));
  await tool("move_card", { key: made.key, lane: "validating" });
  await tool("move_card", { key: made.key, lane: "planned" });
  await note("an assistant moves a card with a comment (connector)", () => tool("move_card", { key: made.key, lane: "validating", comment: "Ready." }));
  await note("an assistant assigns a card (connector)", () => tool("assign_card", { key: made.key, person: "me" }));
  await note("an assistant marks a card with a comment (connector)", () => tool("mark_card", { key: made.key, mark: "cross", comment: "Not yet." }));
  return out;
}

const DOOR_KEY = JSON.stringify(generateKeyPairSync("ed25519").privateKey.export({ format: "jwk" }));
const STORE_KEY = "a store key of the tests";
const LINKED = ["DOOR:https://door.example.org", `PROFILES_KEY:${STORE_KEY}`, `PROFILES_SIGN_PUBLIC:${doorPublic({ SIGN_KEY: DOOR_KEY })}`];

export async function sharedCalls(port) {
  const { signed } = client(port);
  const out = [];
  const note = async (name, run) => {
    const r = await run();
    if (r.status !== 200) throw new Error(`${name}: ${r.status} ${r.text.slice(0, 300)}`);
    out.push({ name, status: r.status, reads: r.rows.reads, writes: r.rows.writes });
    return r.json;
  };
  const ask = async (call, state) => {
    const r = await answer(await fetch(await signedCall({ SIGN_KEY: DOOR_KEY }, { handle: "reads", link: sha256(STORE_KEY), url: `http://127.0.0.1:${port}/_p99/` }, call)));
    if (r.json?.state !== state) throw new Error(`${call.tool ?? call.op}: ${r.status} ${r.text.slice(0, 300)}`);
    return r;
  };
  const [email, , name] = PEOPLE[2];
  await signed("POST", "/_p99/v1/codes/3/totp");
  const { grant } = await note("a person's grant for the one connector", () => signed("POST", "/_p99/v1/connections/grant", { body: { client: "claude" }, actor: { email, name } }));
  const ref = grant.slice(5, 27);
  const tool = (named, given = {}) => ask({ op: "tool", ref, tool: named, given, room: 60000 }, "ok");
  await note("the shared board redeems a grant", () => ask({ op: "redeem", grant, email, client: "claude", until: new Date(Date.now() + 864e5).toISOString() }, "open"));
  await tool("list_projects");
  await note("the shared board lists the projects", () => tool("list_projects"));
  const { answer: listed } = await note("the shared board lists cards (cold)", () => tool("list_cards"));
  await note("the shared board lists cards again (warm)", () => tool("list_cards"));
  await note("the shared board reads a card", () => tool("read_card", { key: listed.cards[0].key }));
  const { answer: made } = await note("the shared board files a card", () => tool("create_card", { project: "Alpha", title: "Filed through the shared board" }));
  await note("the shared board comments", () => tool("comment_on_card", { key: made.key, text: "Measured." }));
  await note("the shared board ends a connection", () => ask({ op: "end", ref, by: "person" }, "ended"));
  await note("the shared board asks under an ended connection", () => ask({ op: "tool", ref, tool: "list_cards", given: {}, room: 60000 }, "gone"));
  return out;
}

export async function compat(port) {
  const { signed, web } = client(port);
  const out = [];
  const expect = async (name, run, test) => {
    let r = null;
    try {
      r = await run();
      out.push({ name, ok: test(r), detail: `${r.status} ${String(r.text ?? "").slice(0, 160)}` });
    } catch (error) {
      out.push({ name, ok: false, detail: String(error) });
    }
    return r;
  };
  await expect("a session cookie written by today's code opens the space list", () => web("GET", "/_p99/app/spaces"), (r) => r.status === 200 && Array.isArray(r.json?.projects));
  await expect("a session cookie written by today's code reads the board's me", () => web("GET", "/_p99/api/me"), (r) => r.status === 200 && r.json?.email === "ada@example.com");
  await expect("the same session as a Bearer token reads me", () => web("GET", "/_p99/api/me", { token: "", headers: { cookie: "", authorization: `Bearer ${SESSION}`, "x-p99-version": "5.0.0" } }), (r) => r.status === 200);
  await expect("an app session older than 5.0.0 is told to update, in one line", () => web("GET", "/_p99/api/me", { token: "", headers: { cookie: "", authorization: `Bearer ${SESSION}`, "x-p99-version": "4.2.16" } }), (r) => r.status === 426 && r.json?.message === "update P99: this space needs version 5 or newer");
  await expect("an app session that names no version is told the same", () => web("GET", "/_p99/api/me", { token: "", headers: { cookie: "", authorization: `Bearer ${SESSION}` } }), (r) => r.status === 426);
  await expect("the web board in a browser reads a space with its Bearer session and names no version", () => web("GET", "/_p99/api/me", { token: "", headers: { cookie: "", authorization: `Bearer ${SESSION}`, "sec-fetch-mode": "cors" } }), (r) => r.status === 200);
  await expect("an unknown session is refused", () => web("GET", "/_p99/api/me", { token: "t".repeat(43) }), (r) => r.status === 401);
  const minted = await expect("an Owner's browser invites by mail and is never shown the link or the code", () => web("POST", "/_p99/api/codes", { body: { name: "Radia Perlman", email: "radia@example.com", role: "viewer", grant: { space: true } } }), (r) => r.status === 201 && r.json?.code?.email === "radia@example.com" && !/secret|links|board|#p99=|https?:/.test(r.text));
  await expect("an Owner's key resends a pending invite, as the web board's Resend does", () => signed("POST", `/_p99/v1/codes/${minted?.json?.code?.id ?? 1}/resend`, { actor: { email: "ada@example.com", name: "Ada Lovelace" } }), (r) => r.status === 200 && r.json?.code?.email === "radia@example.com" && typeof r.json?.mail === "string");
  await expect("an Owner's key lists which pending invites can be mailed again", () => signed("GET", "/_p99/v1/codes"), (r) => r.status === 200 && r.json?.codes?.some((code) => code.email === "radia@example.com" && code.resend === true));
  await expect("an agent's key can't resend an invite", () => signed("POST", `/_p99/v1/codes/${minted?.json?.code?.id ?? 1}/resend`), (r) => r.status === 403);
  await expect("an Editor's browser can't list, invite, resend, relink, revoke or delete", async () => {
    const id = minted?.json?.code?.id ?? 1;
    const tries = await Promise.all([
      web("GET", "/_p99/api/codes", { token: EDITOR_SESSION }),
      web("POST", "/_p99/api/codes", { token: EDITOR_SESSION, body: { name: "Mallory", email: "mallory@example.com", role: "owner", grant: { space: true } } }),
      web("POST", `/_p99/api/codes/${id}/resend`, { token: EDITOR_SESSION, body: {} }),
      web("POST", `/_p99/api/codes/${id}/relink`, { token: EDITOR_SESSION, body: {} }),
      web("POST", `/_p99/api/codes/${id}/revoke`, { token: EDITOR_SESSION, body: {} }),
      web("DELETE", `/_p99/api/codes/${id}`, { token: EDITOR_SESSION }),
    ]);
    return { status: tries.map((r) => r.status).join(","), text: tries.map((r) => r.status).join(",") };
  }, (r) => r.status === "403,403,403,403,403,403");
  await expect("an Owner can't revoke their own code from the browser", () => web("POST", "/_p99/api/codes/1/revoke", { body: {} }), (r) => r.status === 403);
  await expect("an invite from the browser takes no mail switch or authenticator", () => web("POST", "/_p99/api/codes", { body: { name: "Ada Two", email: "ada2@example.com", role: "viewer", grant: { space: true }, mail: false } }), (r) => r.status === 400);
  const made = await expect("a personal code made by today's code still signs in", () => web("POST", "/_p99/app/session", { token: "", headers: { cookie: "" }, body: { code: codeOf(1).toUpperCase() } }), (r) => r.status === 200);
  const cookie = made?.json?.token ?? null;
  const join = (n, headers) =>
    new Promise((resolve, reject) => {
      const bytes = Buffer.from(JSON.stringify({ code: codeOf(n) }));
      const sent = { host: `${APP_HOST}:${port}`, "x-p99-app": "1", "x-p99-version": "5.0.0", "content-type": "application/json", "content-length": bytes.length, ...headers };
      const req = request({ host: "127.0.0.1", port, path: "/_p99/app/session", method: "POST", headers: sent }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => {
          const text = Buffer.concat(chunks).toString("utf8");
          let json = null;
          try {
            json = JSON.parse(text);
          } catch {}
          resolve({ status: res.statusCode, json, text });
        });
      });
      req.on("error", reject);
      req.end(bytes);
    });
  const refused = (r) => r.status === 403 && r.json?.error === "desktop_first" && r.json?.message === DESKTOP_FIRST;
  await expect("a newcomer's first join from the Android app is refused with the desktop sentence", () => join(7, { "x-p99-client": "android" }), refused);
  await expect("a newcomer's first join from the iPhone app is refused the same way", () => join(7, { "x-p99-client": "ios" }), refused);
  await expect("a newcomer's first join from a browser is refused, whatever client it claims", () => join(7, { "x-p99-client": "desktop", "sec-fetch-mode": "cors", origin: `http://${APP_HOST}:${port}` }), refused);
  await expect("a newcomer's first join from the desktop app or the CLI opens a session", () => join(8, { "x-p99-client": "desktop" }), (r) => r.status === 200 && r.json?.email === NEWCOMERS[1][1]);
  await expect("a client that names no kind, as before 1.7, counts as a desktop", () => join(7, {}), (r) => r.status === 200);
  await expect("once set up on the desktop, the person joins from the phone", () => join(8, { "x-p99-client": "android" }), (r) => r.status === 200);
  await expect("a person who was a member before the rule joins from the phone", () => join(2, { "x-p99-client": "ios" }), (r) => r.status === 200);
  await expect("the session it gives opens the board", () => web("GET", "/_p99/api/board?done=5", { token: cookie ?? "missing" }), (r) => r.status === 200 && Array.isArray(r.json?.cards));
  await expect("a CLI key signs every agent command as before", () => signed("GET", "/_p99/v1/cards?limit=1"), (r) => r.status === 200 && Array.isArray(r.json?.cards));
  for (const method of ["GET", "PUT", "DELETE", "PATCH"]) {
    await expect(`${method} a host says sites and the widget were removed`, () => signed(method, method === "GET" ? "/_p99/v1/hosts" : "/_p99/v1/hosts/alpha.example.com", method === "DELETE" || method === "GET" ? {} : { body: { project: "Alpha" } }), (r) => r.status === 410 && /removed in 5\.0/.test(r.json?.message ?? ""));
  }
  const raw = (path, headers) => fetch(`http://127.0.0.1:${port}${path}`, { headers }).then(answer);
  const empty = sha256(Buffer.alloc(0));
  const actorText = Buffer.from(JSON.stringify({ email: "ada@example.com", name: "Ada Lovelace" })).toString("base64url");
  const auth = (secret, ts, path, method = "GET") => `v1 ts=${ts},sig=${createHmac("sha256", secret).update(`v1\n${ts}\n${method}\n${path}\n${actorText}\n${empty}`).digest("hex")}`;
  const now = () => Math.floor(Date.now() / 1000);
  const head = (keyId, value) => ({ "x-p99-version": "5.0.0", "x-p99-key-id": keyId, "x-p99-actor": actorText, "x-content-sha256": empty, "x-p99-auth": value });
  await expect("health answers unsigned with the Worker's version", () => raw("/_p99/health"), (r) => r.status === 200 && r.json?.ok === true && typeof r.json?.version === "string");
  await expect("a request with no signature is refused", () => raw("/_p99/v1/space"), (r) => r.status === 401 && r.json?.error === "unauthorized");
  await expect("a signature older than a minute is refused", () => raw("/_p99/v1/space", head("p99", auth(KEY, now() - 600, "/_p99/v1/space"))), (r) => r.status === 401);
  await expect("a signature made with another secret is refused", () => raw("/_p99/v1/space", head("p99", auth("not-the-key", now(), "/_p99/v1/space"))), (r) => r.status === 401);
  await expect("a signature for another path is refused", () => raw("/_p99/v1/space", head("p99", auth(KEY, now(), "/_p99/v1/codes"))), (r) => r.status === 401);
  await expect("an unknown key id is refused", () => raw("/_p99/v1/space", head("nokey", auth(KEY, now(), "/_p99/v1/space"))), (r) => r.status === 401);
  await expect("the test key works only for its own tests, never with another secret", () => raw("/_p99/v1/space", head("test", auth(KEY, now(), "/_p99/v1/space"))), (r) => r.status === 401);
  await expect("a body that doesn't match its signed hash is refused", () => fetch(`http://127.0.0.1:${port}/_p99/v1/cards/BUG-1/comments`, { method: "POST", headers: { ...head("p99", auth(KEY, now(), "/_p99/v1/cards/BUG-1/comments", "POST")), "content-type": "application/json" }, body: JSON.stringify({ body: "Swapped." }) }).then(answer), (r) => r.status === 401 || r.status === 400);
  const aged = (version) => ({ ...head("p99", auth(KEY, now(), "/_p99/v1/space")), "x-p99-version": version });
  await expect("a signed client older than 5.0.0 is told to update, in one line", () => raw("/_p99/v1/space", aged("4.2.16")), (r) => r.status === 426 && r.json?.error === "update_required" && r.json?.message === "update P99: this space needs version 5 or newer");
  await expect("a signed client that names no version is told the same", () => raw("/_p99/v1/space", { ...aged("") }), (r) => r.status === 426);
  await expect("the capture library is gone", () => fetch(`http://127.0.0.1:${port}/_p99/capture.js`).then(answer), (r) => r.status === 404);
  await expect("an older app or CLI asking for the removed usage meter hears it is gone, not an error", () => signed("GET", "/_p99/v1/today"), (r) => r.status === 410 && r.json?.error === "gone");
  await expect("the web app's old usage read is gone the same way", () => web("GET", "/_p99/api/today"), (r) => r.status === 410 && r.json?.error === "gone");
  const get = getter(`${APP_HOST}:${port}`, port);
  await cspChecks({
    check: (name, fn) => expect(name, async () => { await fn(); return { status: 200, text: "" }; }, () => true),
    get,
  });
  await expect("the loader is gone", () => fetch(`http://127.0.0.1:${port}/p99.js`).then(answer), (r) => r.status === 404);
  await expect("a site's widget API is gone", () => fetch(`http://127.0.0.1:${port}/_p99/api/me`, { headers: { "x-p99-code": codeOf(0) } }).then(answer), (r) => r.status === 404);
  await expect("an old widget card with a page and a screenshot still reads", () => signed("GET", "/_p99/v1/issues/BUG-1"), (r) => r.status === 200 && /^https:\/\/\w+\.example\.com\//.test(r.json?.issue?.page?.url ?? "") && JSON.stringify(r.json?.attachments ?? []).includes("screenshot"));
  return out;
}

const cardsOf = (r) => (r.json?.cards ?? []).map((c) => [c.key, c.project ?? null, c.status ?? null, c.title, c.mark ?? null, c.assignee ?? null, c.due ?? null]).sort();

export async function looks(port) {
  const { signed, web } = client(port);
  const ok = async (run) => {
    const r = await run();
    if (r.status >= 400) throw new Error(`${r.status} ${r.text.slice(0, 300)}`);
    return r;
  };
  const board = await ok(() => signed("GET", "/_p99/v1/board?done=50"));
  const webBoard = await ok(() => web("GET", "/_p99/api/board?done=50"));
  const search = await ok(() => signed("GET", "/_p99/v1/issues?scope=all&q=kalomi"));
  const found = await ok(() => signed("GET", "/_p99/v1/board?done=50&q=kalomi"));
  const waiting = await ok(() => signed("GET", "/_p99/v1/cards/waiting"));
  const webWaiting = await ok(() => web("GET", "/_p99/api/cards/waiting"));
  const counts = await ok(() => signed("GET", "/_p99/v1/counts"));
  const projects = await ok(() => signed("GET", "/_p99/v1/projects"));
  const me = await ok(() => web("GET", "/_p99/api/me"));
  const one = await ok(() => signed("GET", "/_p99/v1/issues/BUG-1"));
  return {
    board: cardsOf(board),
    done: board.json?.done ?? null,
    web: cardsOf(webBoard),
    search: (search.json?.issues ?? []).map((i) => i.key).sort(),
    found: cardsOf(found).map((c) => c[0]),
    waiting: [waiting.json?.count ?? null, cardsOf(waiting).map((c) => c[0])],
    webWaiting: [webWaiting.json?.count ?? null, cardsOf(webWaiting).map((c) => c[0])],
    counts: counts.json,
    projects: projects.json,
    me: [me.json?.counts ?? null, me.json?.waiting ?? null],
    page: one.json?.issue?.page ?? null,
    files: (one.json?.attachments ?? []).map((a) => [a.role, a.name]),
  };
}

export async function purgeChecks(port, report) {
  const { signed } = client(port);
  const out = [];
  const check = (name, ok, detail = "") => out.push({ name, ok: Boolean(ok), detail });
  const before = await looks(port);
  const dry = await signed("GET", "/_p99/v1/hosts/purge");
  if (report) console.log(JSON.stringify(dry.json, null, 2));
  check("the dry run lists the site tables and each host's cards", dry.status === 200 && dry.json?.purged === false && dry.json?.hosts?.length === 3 && dry.json?.tables?.some((t) => t.name === "hosts" && t.rows === 3), `${dry.status} ${dry.text.slice(0, 200)}`);
  const refused = await signed("POST", "/_p99/v1/hosts/purge", { body: {} });
  check("the purge refuses without yes", refused.status === 400, `${refused.status}`);
  check("the refused purge changed nothing", JSON.stringify(await looks(port)) === JSON.stringify(before));
  const steps = [];
  let purged;
  for (let n = 0; n < 50; n++) {
    const started = performance.now();
    purged = await signed("POST", "/_p99/v1/hosts/purge", { body: { yes: true } });
    steps.push({ did: purged.json?.did ?? purged.text.slice(0, 120), ms: Math.round(performance.now() - started), rows: purged.rows });
    if (purged.status !== 200 || purged.json?.purged === true) break;
    const between = await looks(port);
    check(`after purge step ${steps.length} (${steps.at(-1).did}) the board reads the same`, JSON.stringify(between) === JSON.stringify(before));
  }
  check("the purge drops the site tables and columns", purged.status === 200 && purged.json?.purged === true, `${purged.status} ${purged.text.slice(0, 200)}`);
  check(`the purge ran in the ${dry.json?.steps} steps the dry run named`, steps.length === dry.json?.steps, `${steps.length}`);
  const total = steps.reduce((n, s) => n + s.ms, 0);
  const slowest = steps.reduce((a, s) => (s.ms > a.ms ? s : a), steps[0]);
  check(`the purge took ${total} ms in ${steps.length} steps; the longest, ${slowest.did}, ${slowest.ms} ms`, steps.every((s) => s.ms < STEP_MS), JSON.stringify(steps));
  if (report) for (const [i, s] of steps.entries()) console.log(`  step ${i + 1}: ${s.ms} ms, ${s.rows?.reads ?? "?"} rows read, ${s.rows?.writes ?? "?"} written: ${s.did}`);
  const after = await looks(port);
  for (const part of Object.keys(before)) check(`after the purge ${part} reads the same`, JSON.stringify(after[part]) === JSON.stringify(before[part]), `${JSON.stringify(before[part]).slice(0, 200)} → ${JSON.stringify(after[part]).slice(0, 200)}`);
  const again = await signed("POST", "/_p99/v1/hosts/purge", { body: { yes: true } });
  check("a second purge says nothing to purge", again.status === 200 && /nothing to purge/.test(again.json?.nothing ?? ""), `${again.status} ${again.text.slice(0, 200)}`);
  return out;
}

export function schemaChecks() {
  const db = new DatabaseSync(dbFile());
  const out = [];
  const check = (name, ok, detail = "") => out.push({ name, ok: Boolean(ok), detail });
  try {
    check("PRAGMA foreign_key_check is clean after the purge", db.prepare("PRAGMA foreign_key_check").all().length === 0);
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((r) => r.name);
    check("the hosts, hooks, github and github_deliveries tables are gone", !["hosts", "hooks", "github", "github_deliveries"].some((t) => tables.includes(t)), tables.join(" "));
    for (const table of ["items", "follows", "boards", "open_counts", "done_counts", "follow_counts"]) {
      check(`${table} has no host column`, !db.prepare(`SELECT name FROM pragma_table_info('${table}')`).all().some((r) => r.name === "host"));
    }
  } finally {
    db.close();
  }
  return out;
}

async function main() {
  const report = process.env.P99_READS_REPORT === "1";
  const stub = await startPushStub();
  const port = Number(process.env.P99_READS_PORT) + (half === "after" ? 1 : 0) || (await freePort());
  let dev = await startDev(port);
  let failed = 0;
  const say = (checks) => {
    for (const c of checks) {
      if (!c.ok) failed++;
      console.log(`${c.ok ? "ok" : "not ok"} - ${c.name}${c.ok ? "" : `: ${c.detail}`}`);
    }
  };
  const bounded = (rows, when) => {
    for (const r of rows) {
      const bound = BOUNDS[r.name];
      const over = bound !== undefined && r.reads > bound;
      if (over) failed++;
      console.log(`${over ? "not ok" : "ok"} - ${r.name}${when}: ${r.reads} rows read, ${r.writes} written${bound !== undefined ? ` (bound ${bound})` : ""}`);
    }
  };
  try {
    if (half === "before") {
      say(await compat(port));
      bounded(await measure(port), "");
    } else {
      say(await purgeChecks(port, report));
      await dev.stop();
      rmSync(join(persist, "v3", "cache"), { recursive: true, force: true });
      dev = await startDev(port);
      bounded(await measure(port), " (after the purge)");
      bounded(await assistantWrites(port), "");
      await dev.stop();
      dev = await startDev(port, LINKED);
      bounded(await sharedCalls(port), "");
    }
  } finally {
    await dev.stop();
    stub.close();
  }
  if (half === "after") say(schemaChecks());
  if (failed > 0 && !report) process.exitCode = 1;
}

async function halves() {
  if (!existsSync(wrangler)) throw new Error("run npm ci first");
  seed();
  const codes = await Promise.all(["before", "after"].map((name) => {
    const state = join(work, `reads-${name}`);
    rmSync(state, { recursive: true, force: true });
    cpSync(persist, state, { recursive: true });
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), name], { cwd: root, stdio: "inherit" });
    return new Promise((resolve) => child.once("exit", (code, signal) => resolve(signal ? 1 : code)));
  }));
  if (codes.some((code) => code !== 0)) process.exitCode = 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await (half ? main() : halves());

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handle, scheduled } from "../src/profile-store.js";
import { CAPS } from "../src/caps.js";
import { SHUT_SAID } from "../src/door-guard.js";
import { PUSH_PATH } from "../src/link-push.js";
import { GUARD_KEY_ONLY, SIGNED_BACKUP_ROUTES } from "../src/restore.js";
import { STORE_BACKUP, backupStep } from "../src/backup.js";
import { doorModule } from "./web-text.mjs";
import { d1, r2 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const { serve } = await doorModule();
const START = Date.parse("2026-12-04T09:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const DOOR = "p99.example.com";
const ADA = "ada@example.com";
const GRACE = "grace@example.com";
const sha = (text) => createHash("sha256").update(text).digest("hex");
const CHROME = { "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36", origin: `https://${DOOR}`, "sec-fetch-mode": "cors", "sec-fetch-site": "same-origin" };
const BROWSER = "b".repeat(43);
const OLD = "o".repeat(43);

function world() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const mails = [];
  const seen = [];
  const env = {
    DB: d1(db, { seen }),
    BUCKET: r2(),
    DOOR_HOST: DOOR,
    HOLDER: "acme",
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: signKeys().SIGN_KEY,
    MAIL_FROM: "P99 <p99@example.com>",
    RESEND_API_KEY: "re_test",
    ASK: { fetch: async (request) => Response.json({ member: [ADA, GRACE].includes((await request.json()).email) }) },
    PROOF: { fetch: async () => new Response("not found", { status: 404 }) },
    RESEND: { fetch: async (request) => (mails.push(await request.json()), new Response("{}", { status: 200 })) },
  };
  for (const [slug, rank] of [["acme", 0], ["abbey", 1]]) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, sha(`key-${slug}`), rank);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
    db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, 'x')").run(slug, slug, `Space ${slug}`, `https://${slug}.example.com/_p99/`);
  }
  for (const email of [ADA, GRACE]) db.prepare("INSERT INTO set_up (email, at) VALUES (?, 'x')").run(email);
  let clock = START;
  let ips = 0;
  const raw = (method, path, { body, token, ip = `198.51.100.${(ips += 1) % 250}`, headers = {} } = {}) => {
    const all = { "cf-connecting-ip": ip, ...headers };
    if (body !== undefined && !all["content-type"]) all["content-type"] = "application/json";
    if (token) all.authorization = `Bearer ${token}`;
    return new Request(`https://${DOOR}${path}`, { method, headers: all, body: body === undefined ? undefined : typeof body === "string" || body instanceof ReadableStream ? body : JSON.stringify(body), ...(body instanceof ReadableStream ? { duplex: "half" } : {}) });
  };
  const call = async (...args) => {
    const response = await serve(raw(...args), env, new Date(clock).toISOString());
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, headers: response.headers, text, json };
  };
  const code = async (email, extra = {}) => {
    await call("POST", "/id/api/code", { body: { email }, ...extra });
    return /code is (\d{6})\./.exec(mails.at(-1).text)[1];
  };
  const signIn = async (email, headers = {}, extra = {}) => {
    const signed = await call("POST", "/id/api/check", { body: { email, code: await code(email), ...extra }, headers });
    assert.equal(signed.status, 200, signed.text);
    clock += 61 * 1000;
    return signed.json.token;
  };
  const store = (path, slug, body) => call("POST", `/id/store${path}`, { body, headers: { authorization: `Bearer key-${slug}`, "x-p99-space": slug } });
  const count = (table) => db.prepare(`SELECT count(*) AS n FROM ${table}`).get().n;
  return { db, env, mails, seen, raw, call, code, signIn, store, count, later: (ms) => (clock += ms), at: () => new Date(clock).toISOString() };
}

const notices = (w) => w.mails.filter((m) => m.subject === "New sign-in to P99");

test("strangers who guess all at once get three tries at a code and leave its owner's five, and the owner's own fifth wrong try burns it", async () => {
  const w = world();
  const home = "203.0.113.7";
  const code = await w.code(ADA, { ip: home });
  const wrong = Array.from({ length: 40 }, (_, i) => String((Number(code) + 1 + i) % 1000000).padStart(6, "0"));
  w.seen.length = 0;
  const answers = await Promise.all(wrong.map((guess) => w.call("POST", "/id/api/check", { body: { email: ADA, code: guess } })));
  assert.deepEqual([...new Set(answers.map((a) => a.status))], [401]);
  assert.equal(w.seen.some((s) => /^SELECT[^;]*FROM door_mailed/.test(s.sql)), false, "a try is taken in the same statement that reads the code, never after it");
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code } })).status, 401, "a stranger's tries are used up, the right code included");
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code }, ip: home })).status, 200, "whoever asked for it still signs in");
  w.later(61 * 1000);
  const next = await w.code(ADA, { ip: home });
  await Promise.all(wrong.filter((g) => g !== next).map((guess) => w.call("POST", "/id/api/check", { body: { email: ADA, code: guess }, ip: home })));
  assert.equal(w.count("door_mailed"), 0);
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code: next }, ip: home })).status, 429, "one address gets 30 tries in 15 minutes");
});

test("a code asked for at home still works when the phone has moved to another network", async () => {
  const w = world();
  const code = await w.code(ADA, { ip: "203.0.113.7" });
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code }, ip: "198.51.100.77" })).status, 200);
});

test("a wrong code costs the same steps for an e-mail with a live code as for one without", async () => {
  const w = world();
  const code = await w.code(ADA);
  const wrong = String((Number(code) + 1) % 1000000).padStart(6, "0");
  const steps = async (email) => {
    w.seen.length = 0;
    assert.equal((await w.call("POST", "/id/api/check", { body: { email, code: wrong } })).status, 401);
    return w.seen.map((s) => s.sql);
  };
  assert.deepEqual(await steps(ADA), await steps("nobody@example.com"));
});

const shorts = (w) => w.mails.filter((m) => m.subject === "Your P99 sign-in code");
const longs = (w) => w.mails.filter((m) => m.subject === "Your longer P99 sign-in code");
const longIn = (mail) => /code is ([0-9A-Z]{4}(?:-[0-9A-Z]{4}){3})\./.exec(mail.text)[1];

test("strangers on many networks who ask all day put at most 17 mails in an inbox, and one ask for an unknown e-mail reads the same", async () => {
  const w = world();
  w.later(-9 * 60 * 60 * 1000);
  const said = { [ADA]: [], "nobody@example.com": [] };
  for (let i = 0; i < 280; i++) {
    for (const email of Object.keys(said)) said[email].push((await w.call("POST", "/id/api/code", { body: { email }, ip: `198.51.${i % 100}.${1 + Math.floor(i / 100)}` })).json);
    w.later(5 * 60 * 1000);
  }
  assert.deepEqual(said[ADA], said["nobody@example.com"]);
  assert.ok(shorts(w).length <= CAPS.signInMailsPerEmailDay && longs(w).length <= 2 && longs(w).length > 0, `${shorts(w).length} and ${longs(w).length}`);
  assert.ok(w.mails.every((m) => m.to[0] === ADA));
});

test("a stranger on one network takes at most 3 of an e-mail's 5 mails an hour and never its owner's", async () => {
  const w = world();
  for (let i = 0; i < 20; i++) {
    await w.call("POST", "/id/api/code", { body: { email: ADA }, ip: "198.51.100.66" });
    w.later(61 * 1000);
  }
  assert.deepEqual([shorts(w).length, longs(w).length], [CAPS.signInMailsPerCallerHour, 1]);
  await w.signIn(ADA);
});

test("strangers who use up an e-mail's day and burn every code still can't keep out its owner: a browser known for it, or the longer code", async () => {
  const w = world();
  const known = await w.signIn(ADA, CHROME, { browser: BROWSER });
  assert.ok(known);
  const siege = async (rounds) => {
    for (let i = 0; i < rounds; i++) {
      const from = `198.18.${i % 200}.9`;
      await w.call("POST", "/id/api/code", { body: { email: ADA }, ip: from });
      for (let g = 0; g < 6; g++) await w.call("POST", "/id/api/check", { body: { email: ADA, code: String(100000 + i * 6 + g) }, ip: from });
      w.later(5 * 60 * 1000);
    }
  };
  await siege(60);
  const before = shorts(w).length;
  const asked = await w.call("POST", "/id/api/code", { body: { email: ADA, browser: BROWSER }, headers: CHROME });
  assert.deepEqual(asked.json, { sent: true });
  assert.equal(shorts(w).length, before + 1, "her own browser has a share no stranger touches");
  const code = /code is (\d{6})\./.exec(shorts(w).at(-1).text)[1];
  for (let i = 0; i < 20; i++) await w.call("POST", "/id/api/check", { body: { email: ADA, code: code === "000000" ? "111111" : "000000" }, ip: `198.19.${i}.9` });
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code, browser: BROWSER }, headers: CHROME })).status, 200);

  await siege(60);
  const fresh = await w.call("POST", "/id/api/code", { body: { email: ADA } });
  assert.deepEqual(fresh.json, { sent: true, longer: true });
  const long = longIn(longs(w).at(-1));
  for (let i = 0; i < 50; i++) await w.call("POST", "/id/api/check", { body: { email: ADA, code: "A".repeat(16) }, ip: `198.19.${i}.8` });
  const signed = await w.call("POST", "/id/api/check", { body: { email: ADA, code: long.toLowerCase().replaceAll("-", " ") } });
  assert.equal(signed.status, 200, "a new device gets in with the longer code, however many tried to burn it");
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code: long } })).status, 401, "it works once");
});

test("one address asks for at most 60 codes a day, and another still can", async () => {
  const w = world();
  const statuses = [];
  for (let i = 0; i < CAPS.signInAsksPerCallerDay + 1; i++) {
    statuses.push((await w.call("POST", "/id/api/code", { body: { email: `p${i}@example.com` }, ip: "198.51.100.66" })).status);
    w.later(2 * 60 * 1000);
  }
  assert.deepEqual([statuses.filter((s) => s === 202).length, statuses.at(-1)], [CAPS.signInAsksPerCallerDay, 429]);
  assert.equal((await w.call("POST", "/id/api/code", { body: { email: ADA }, ip: "203.0.113.7" })).status, 202);
});

test("a longer code ends after 12 hours, and only its hash is kept", async () => {
  const w = world();
  for (let i = 0; i < 4; i++) {
    await w.call("POST", "/id/api/code", { body: { email: ADA }, ip: "198.51.100.66" });
    w.later(61 * 1000);
  }
  const long = longIn(longs(w)[0]);
  assert.equal(JSON.stringify(w.db.prepare("SELECT * FROM door_mailed").all()).includes(long.replaceAll("-", "")), false);
  w.later(12 * 60 * 60 * 1000);
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code: long } })).status, 401);
});

test("someone only invited, whose one mail a stranger used up, gets the longer code the same day", async () => {
  const w = world();
  w.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES ('globex', 'board.globex.com', 'Globex', 'https://board.globex.com/_p99/', 'k', 'live', '1.9.0', ?, ?)").run(w.at(), w.at());
  w.db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES ('globex', 'eve@example.net', 'pending', ?)").run(w.at());
  const ask = (ip) => w.call("POST", "/id/api/code", { body: { email: "eve@example.net" }, ip });
  await ask("198.51.100.66");
  w.later(30 * 60 * 1000);
  assert.deepEqual((await ask("203.0.113.7")).json, { sent: true, longer: true });
  assert.equal(w.mails.length, 2);
  w.later(30 * 60 * 1000);
  await ask("203.0.113.8");
  assert.equal(w.mails.length, 2, "and no third");
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: "eve@example.net", code: longIn(w.mails[1]) }, ip: "203.0.113.7" })).status, 200);
});

test("a body with no end is dropped once it is past the limit, on a route without a sign-in and for a picture", async () => {
  const w = world();
  const token = await w.signIn(ADA);
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?, 'Ada Lovelace', 'ada', 0, 'x')").run(ADA);
  for (const [method, path, headers, auth] of [["POST", "/id/api/code", {}, null], ["POST", "/id/link/reserve", {}, null], ["PUT", "/id/api/avatar", { "content-type": "image/png" }, token]]) {
    let given = 0;
    const endless = new ReadableStream({
      pull(c) {
        given += 1;
        if (given > 200) return c.close();
        c.enqueue(new Uint8Array(64 * 1024).fill(32));
      },
    });
    const answer = await w.call(method, path, { body: endless, headers, token: auth });
    assert.equal(answer.status, 413, `${path} ${answer.text}`);
    assert.ok(given < 40, `${path} read ${given} pieces`);
  }
});

test("another site's page can't use the sign-in or the link routes from a visitor's browser", async () => {
  const w = world();
  for (const headers of [{ origin: "https://evil.example.net" }, { origin: "null" }, { "sec-fetch-site": "cross-site", "sec-fetch-mode": "no-cors" }]) {
    assert.equal((await w.call("POST", "/id/api/code", { body: { email: ADA }, headers })).status, 403);
  }
  assert.equal(w.mails.length, 0);
  assert.equal((await w.call("POST", "/id/api/code", { body: { email: ADA }, headers: CHROME })).status, 202);
  assert.equal(w.mails.length, 1);
  assert.equal((await w.call("POST", "/id/link/confirm", { body: {}, headers: { origin: "https://evil.example.net" } })).status, 403);
});

test("a person sees every sign-in of theirs with its device and dates, ends one, and ends all others", async () => {
  const w = world();
  const web = await w.signIn(ADA, CHROME);
  const phone = await w.signIn(ADA, { "x-p99-client": "android" });
  const desk = await w.signIn(ADA);
  const grace = await w.signIn(GRACE, { "x-p99-client": "ios" });
  w.later(2 * 60 * 60 * 1000);
  const listed = await w.call("GET", "/id/api/signins", { token: web, headers: CHROME });
  assert.equal(listed.status, 200, listed.text);
  assert.deepEqual(listed.json.signins.map((s) => [s.device, s.current]), [["Chrome on Linux", true], ["P99 on a computer", false], ["P99 on Android", false]]);
  for (const s of listed.json.signins) {
    assert.match(s.id, /^[0-9a-f]{16}$/);
    assert.ok(s.at.startsWith("2026-12-04") && s.seen_at >= s.at && s.expires_at.startsWith("2027-01-03"));
  }
  assert.equal(listed.text.includes(sha(`door:${web}`)), false, "no hash of a sign-in leaves the store");
  const theirs = (await w.call("GET", "/id/api/signins", { token: grace })).json.signins;
  assert.equal(theirs.length, 1);
  assert.equal((await w.call("POST", "/id/api/signins/end", { token: web, body: { id: theirs[0].id } })).status, 404, "nobody ends another person's sign-in");
  const session = sha(`door:${phone}`);
  w.db.prepare("INSERT INTO door_devices (token_hash, email, platform, environment, session, at) VALUES ('d1', ?, 'android', 'production', ?, 'x')").run(ADA, session);
  const ended = await w.call("POST", "/id/api/signins/end", { token: web, body: { id: listed.json.signins[2].id } });
  assert.deepEqual([ended.status, ended.json], [200, { ended: 1 }]);
  assert.equal((await w.call("GET", "/id/api/spaces", { token: phone })).status, 401);
  assert.equal(w.count("door_devices"), 0, "its phone gets no more banners");
  assert.deepEqual((await w.call("POST", "/id/api/signins/end", { token: web, body: { others: true } })).json, { ended: 1 });
  assert.deepEqual([(await w.call("GET", "/id/api/spaces", { token: desk })).status, (await w.call("GET", "/id/api/spaces", { token: web })).status, (await w.call("GET", "/id/api/spaces", { token: grace })).status], [401, 200, 200]);
  assert.equal((await w.call("POST", "/id/api/signins/end", { token: web, body: {} })).status, 400);
  assert.equal((await w.call("GET", "/id/api/signins")).status, 401);
});

test("a sign-in made before the list existed goes on working and gets its device at its next use", async () => {
  const w = world();
  w.db.prepare("INSERT INTO door_sessions (token_hash, email, created_at, expires_at) VALUES (?, ?, ?, ?)").run(sha(`door:${OLD}`), ADA, new Date(START - DAY).toISOString(), new Date(START + DAY).toISOString());
  const listed = await w.call("GET", "/id/api/signins", { token: OLD, headers: { "x-p99-client": "ios" } });
  assert.equal(listed.status, 200);
  assert.deepEqual(listed.json.signins.map((s) => [s.device, s.at, s.seen_at, s.current]), [["P99 on an iPhone or iPad", new Date(START - DAY).toISOString(), w.at(), true]]);
});

test("a new device is told by mail, the same browser is not told twice, and a mail that fails never stops a sign-in", async () => {
  const w = world();
  await w.signIn(ADA, CHROME, { browser: BROWSER });
  assert.equal(notices(w).length, 1);
  const [mail] = notices(w);
  assert.deepEqual(mail.to, [ADA]);
  assert.match(mail.text, /from Chrome on Linux, at 2026-12-04 09:00 UTC\./);
  assert.match(mail.text, /https:\/\/p99\.example\.com\/\?view=me/);
  assert.doesNotMatch(mail.text, /198\.51\.100|\b\d{6}\b/, "no address and no code");
  await w.signIn(ADA, CHROME, { browser: BROWSER });
  assert.equal(notices(w).length, 1, "a browser she signed in from before");
  await w.signIn(GRACE, CHROME, { browser: BROWSER });
  assert.equal(notices(w).length, 2, "known for one person isn't known for another");
  await w.signIn(ADA, CHROME, { browser: "c".repeat(43) });
  await w.signIn(ADA, { "x-p99-client": "android" });
  assert.equal(notices(w).length, 4);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_known WHERE key LIKE '%' || ? || '%'").get(BROWSER).n, 0, "the browser's mark is kept only as a keyed hash");
  const code = await w.code(ADA);
  w.env.RESEND = { fetch: async () => { throw new Error("down"); } };
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: ADA, code } })).status, 200);
});

test("a browser whose sign-in the person ended is a new device again", async () => {
  const w = world();
  await w.signIn(ADA, CHROME, { browser: BROWSER });
  const phone = await w.signIn(ADA, { "x-p99-client": "android" });
  await w.call("POST", "/id/api/signins/end", { token: phone, body: { others: true } });
  const before = notices(w).length;
  await w.signIn(ADA, CHROME, { browser: BROWSER });
  assert.equal(notices(w).length, before + 1);
});

test("a sign-in that is used is renewed for a year at most, and an unused one ends after 30 days", async () => {
  const w = world();
  const token = await w.signIn(ADA);
  const idle = await w.signIn(GRACE);
  let last = null;
  for (let day = 0; day < 400; day += 5) {
    const renewed = await w.call("POST", "/id/api/renew", { token });
    if (renewed.status !== 200) break;
    last = renewed.json.expires_at;
    w.later(5 * DAY);
  }
  assert.equal(last, new Date(START + 365 * DAY).toISOString());
  assert.equal((await w.call("GET", "/id/api/spaces", { token })).status, 401);
  assert.equal((await w.call("GET", "/id/api/spaces", { token: idle })).status, 401);
});

test("the owner's switch stops relaying and every other door path at once, keeps the board and sign-ins open, and opens again", async () => {
  const w = world();
  const token = await w.signIn(ADA, CHROME);
  assert.equal((await w.call("POST", "/id/link/push", { body: { messages: [] } })).status, 401);
  assert.equal((await w.call("GET", "/mcp/extra", {})).status, 404);
  const shut = await w.store("/guard", "acme", { shut: true });
  assert.equal(shut.status, 200, shut.text);
  assert.equal(shut.json.shut, true);
  for (const [method, path] of [["GET", "/mcp"], ["POST", "/mcp"], ["POST", "/_p99/mcp"], ["GET", "/_p99/connect/claude"], ["GET", "/oauth/authorize"], ["GET", "/connect"], ["GET", "/connect/authorize"], ["POST", "/connect/token"], ["POST", "/id/api/connections/7/spaces"], ["POST", "/token"], ["POST", "/register"], ["GET", "/.well-known/oauth-protected-resource"], ["GET", "/.well-known/oauth-authorization-server"], ["GET", "/anything/new/here"]]) {
    const answer = await w.call(method, path);
    assert.equal(answer.status, 503, path);
    if (path === "/connect/authorize") assert.match(answer.text, /The owner has switched this off for now; the shared board itself works as before\.</);
    else assert.deepEqual([answer.json.error_description ?? answer.json.error, answer.json.code], [SHUT_SAID, "shut"], path);
  }
  for (const [method, path] of [["PUT", "/id/api/device"], ["POST", "/id/api/device/prove"]]) assert.equal((await w.call(method, path, { token, body: { platform: "ios", token: sha("phone"), environment: "sandbox" } })).status, 503, path);
  w.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES ('globex', 'board.globex.com', 'Globex', 'https://board.globex.com/_p99/', ?, 'live', '1.9.0', ?, ?)").run(sha("link-key"), w.at(), w.at());
  const relay = () => w.call("POST", PUSH_PATH, { body: { messages: [] }, headers: { authorization: "Bearer link-key", "x-p99-link": "globex" } });
  assert.deepEqual([(await relay()).status, (await relay()).json.code], [503, "shut"]);
  for (const path of ["/", "/acme", "/acme/BUG-12", "/id/web/front.js", "/_p99/board.js", "/.well-known/assetlinks.json"]) assert.equal((await w.call("GET", path)).status, 200, path);
  assert.equal((await w.call("GET", "/id/api/spaces", { token })).status, 200);
  await w.signIn(GRACE);
  const open = await w.store("/guard", "acme", { shut: false });
  assert.deepEqual([open.json.shut, open.json.since], [false, null]);
  assert.notEqual((await relay()).json.code, "shut");
  assert.equal((await w.call("GET", "/mcp/extra")).status, 404);
  assert.deepEqual(open.json.record.map((r) => r.kind), ["opened", "signed_in", "shut", "signed_in"]);
});

test("only the space that holds the store turns the switch or reads the record, by its own key and never from a page", async () => {
  const w = world();
  assert.equal((await w.store("/guard", "abbey", { shut: true })).status, 403);
  assert.equal((await w.store("/guard", "acme", { shut: "yes" })).status, 400);
  assert.equal((await w.store("/guard", "acme", { open: true })).status, 400);
  assert.equal((await w.store("/guard", "acme", {})).json.shut, false, "off by default, and a look changes nothing");
  const space = { SPACE: "acme", PROFILES_KEY: "key-acme", PROFILES_URL: "https://profiles.example.com", PROFILES: { fetch: (request) => handle(request, w.env, w.at()) } };
  const { useKit } = await import("../src/kit.js");
  const refused = (status, message) => {
    throw Object.assign(new Error(message), { status });
  };
  useKit({ MAX_JSON_BYTES: 64 * 1024, fail: refused, json: (status, body) => ({ status, body }), readJson: async (c) => c.body });
  const route = SIGNED_BACKUP_ROUTES.find(([m, p]) => m === "POST" && p.test("/shared"))[2];
  const owner = { env: space, now: w.at(), manager: true, reach: { all: true }, browser: false, keyId: "p99", body: { shut: true } };
  await assert.rejects(route({ ...owner, manager: false }), (e) => e.status === 403);
  await assert.rejects(route({ ...owner, browser: true, keyId: null }), (e) => e.status === 403 && e.message === GUARD_KEY_ONLY);
  await assert.rejects(route({ ...owner, keyId: "personal" }), (e) => e.status === 403);
  assert.equal((await route(owner)).body.shut, true);
});

test("the record says what happened and when, holds no address, and is gone after 90 days", async () => {
  const w = world();
  const token = await w.signIn(ADA, CHROME);
  await w.signIn(GRACE);
  await w.call("POST", "/id/api/signout", { token });
  const all = await w.store("/guard", "acme", {});
  assert.deepEqual(all.json.record.map((r) => [r.kind, r.what]), [["signed_out", "Chrome on Linux"], ["signed_in", "P99 on a computer"], ["signed_in", "Chrome on Linux"]]);
  assert.equal(all.json.sign_ins, 1);
  assert.doesNotMatch(JSON.stringify(w.db.prepare("SELECT * FROM door_record").all()), /example\.com|198\.51|ada|grace/i);
  const hers = await w.store("/guard", "acme", { email: "Ada@Example.com" });
  assert.deepEqual(hers.json.record.map((r) => r.kind), ["signed_out", "signed_in"]);
  const cron = async (ms) => {
    const waiting = [];
    scheduled({ cron: "*/15 * * * *", scheduledTime: ms }, w.env, { waitUntil: (p) => waiting.push(p) });
    await Promise.all(waiting);
  };
  await cron(START + 89 * DAY);
  assert.equal(w.count("door_record"), 3);
  await cron(START + 91 * DAY);
  assert.equal(w.count("door_record"), 0);
});

test("a restore brings back no space a person has declined since the backup", async () => {
  const w = world();
  const seat = (handle, email, state) => w.db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES (?, ?, ?, 'x') ON CONFLICT (handle, email) DO UPDATE SET state = excluded.state").run(handle, email, state);
  w.db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES ('globex', 'board.globex.com', 'Globex', 'https://board.globex.com/_p99/', 'k', 'live', '1.9.0', ?, ?)").run(w.at(), w.at());
  seat("globex", ADA, "accepted");
  seat("globex", GRACE, "accepted");
  await backupStep(w.env, new Date("2026-12-04T03:00:00.000Z"), STORE_BACKUP);
  seat("globex", ADA, "declined");
  const done = await w.store("/backups/restore", "acme", { date: "2026-12-04" });
  assert.equal(done.json.restore.done, true, done.text);
  assert.deepEqual(w.db.prepare("SELECT email, state FROM link_seats ORDER BY email").all().map((r) => [r.email, r.state]), [[ADA, "declined"], [GRACE, "accepted"]]);
  assert.deepEqual((await w.store("/guard", "acme", {})).json.record.map((r) => [r.kind, r.what]), [["restored", "2026-12-04"]]);
});

test("the page may frame only a space's signed files, post no form, start no worker and use no camera or place, and only its own microphone", async () => {
  const w = world();
  const page = await w.call("GET", "/");
  const csp = page.headers.get("content-security-policy");
  for (const rule of ["frame-src https://*/_p99/view/;", "form-action 'none'", "worker-src 'none'", "object-src 'none'", "base-uri 'none'", "default-src 'none'"]) assert.ok(csp.includes(rule), rule);
  assert.match(page.headers.get("permissions-policy"), /camera=\(\).*geolocation=\(\).*microphone=\(self\)/);
  assert.equal(page.headers.get("x-robots-tag"), "noindex, nofollow");
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { handle } from "../src/profile-store.js";
import { DESKTOP_FIRST } from "../src/kit.js";
import { d1 } from "./backup-kit.mjs";
import { STORE_PEPPER, signKeys } from "./store-keys.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const START = Date.parse("2026-12-04T09:00:00.000Z");

function world() {
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(root, "profiles.sql"), "utf8"));
  const members = { acme: new Set(), abbey: new Set(), "ini": new Set() };
  const codes = { acme: new Set(), abbey: new Set(), "ini": new Set() };
  const down = new Set();
  const mails = [];
  const env = {
    DB: d1(db),
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: signKeys().SIGN_KEY,
    MAIL_FROM: "P99 <p99@example.com>",
    RESEND_API_KEY: "re_test",
    ASK: {
      fetch: async (request) => {
        const slug = new URL(request.url).hostname.split(".")[0];
        if (down.has(slug)) throw new Error("connection refused");
        const { email, code } = await request.json();
        const answer = code === undefined ? { member: members[slug].has(email) } : { code: codes[slug].has(code) };
        return new Response(JSON.stringify(answer), { headers: { "content-type": "application/json" } });
      },
    },
    RESEND: {
      fetch: async (request) => {
        mails.push(await request.json());
        return new Response("{}", { status: 200 });
      },
    },
  };
  for (const [rank, slug, handle, name] of [[0, "acme", "acme", "Acme Co"], [1, "abbey", "abbey", "Abbey"], [2, "ini", "initech", "Initech"]]) {
    db.prepare("INSERT INTO spaces (slug, key_hash, rank) VALUES (?, ?, ?)").run(slug, "x", rank);
    db.prepare("INSERT INTO member_checks (slug, url) VALUES (?, ?)").run(slug, `https://${slug}.example.com/_p99/profiles/member`);
    db.prepare("INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?, ?, ?, ?, ?)").run(handle, slug, name, `https://p99.${slug}.example.com/_p99/`, "2026-12-04T00:00:00Z");
  }
  let clock = START;
  const call = async (method, path, { body, token, ip = "203.0.113.7", client = {} } = {}) => {
    const headers = { "cf-connecting-ip": ip, ...client };
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = `Bearer ${token}`;
    const response = await handle(new Request(`https://p99.example.com${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined }), env, new Date(clock).toISOString());
    return { status: response.status, json: await response.json() };
  };
  const codeIn = (mail) => {
    assert.equal(mail.subject, "Your P99 sign-in code");
    const code = /code is (\d{6})\./.exec(mail.text)[1];
    assert.ok(!mail.subject.includes(code) && !/\d{6}/.test(mail.subject), "the subject holds no code");
    return code;
  };
  return { db, env, members, codes, down, mails, call, codeIn, later: (ms) => (clock += ms) };
}

test("an e-mail gets a code by mail and the code lists the spaces it belongs to", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.members["ini"].add("ada@example.com");
  const asked = await w.call("POST", "/id/api/code", { body: { email: " Ada@Example.com " } });
  assert.deepEqual([asked.status, asked.json], [202, { sent: true }]);
  assert.equal(w.mails.length, 1);
  assert.deepEqual(w.mails[0].to, ["ada@example.com"]);
  const signed = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails[0]) } });
  assert.equal(signed.status, 200, JSON.stringify(signed.json));
  assert.deepEqual(signed.json.spaces.map((s) => s.handle), ["acme", "initech"]);
  assert.equal(signed.json.spaces[1].url, "https://p99.ini.example.com/_p99/");
  const listed = await w.call("GET", "/id/api/spaces", { token: signed.json.token });
  assert.deepEqual(listed.json.spaces.map((s) => s.name), ["Acme Co", "Initech"]);
  const reused = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails[0]) } });
  assert.equal(reused.status, 401, "a code works once");
});

test("an e-mail no space holds gets the same answer and no mail", async () => {
  const w = world();
  const asked = await w.call("POST", "/id/api/code", { body: { email: "nobody@example.com" } });
  assert.deepEqual([asked.status, asked.json], [202, { sent: true }]);
  assert.equal(w.mails.length, 0);
});

test("a wrong code five times burns it, and an old code expires", async () => {
  const w = world();
  w.members.abbey.add("grace@example.com");
  await w.call("POST", "/id/api/code", { body: { email: "grace@example.com" } });
  const code = w.codeIn(w.mails[0]);
  const wrong = code === "000000" ? "111111" : "000000";
  for (let i = 0; i < 5; i++) assert.equal((await w.call("POST", "/id/api/check", { body: { email: "grace@example.com", code: wrong } })).status, 401);
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: "grace@example.com", code } })).status, 401, "the right code is gone after five wrong ones");
  w.later(61 * 1000);
  await w.call("POST", "/id/api/code", { body: { email: "grace@example.com" } });
  w.later(11 * 60 * 1000);
  assert.equal((await w.call("POST", "/id/api/check", { body: { email: "grace@example.com", code: w.codeIn(w.mails[1]) } })).status, 401);
});

test("codes are mailed at most once a minute and five times an hour", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  assert.equal(w.mails.length, 1);
  for (let i = 0; i < 6; i++) {
    w.later(61 * 1000);
    await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" }, ip: `198.51.100.${i}` });
  }
  assert.equal(w.mails.length, 5);
});

test("a space that doesn't answer stays listed only for someone it seated", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.db.prepare("INSERT INTO seats (space, email) VALUES ('abbey', 'ada@example.com')").run();
  w.down.add("abbey");
  w.down.add("ini");
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  const signed = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails[0]) } });
  assert.deepEqual(signed.json.spaces.map((s) => s.handle), ["acme", "abbey"]);
});

test("signing out ends the token, and a made-up token gets nothing", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  const { json } = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails[0]) } });
  assert.equal((await w.call("GET", "/id/api/spaces", { token: "x".repeat(43) })).status, 401);
  assert.equal((await w.call("POST", "/id/api/signout", { token: json.token })).status, 200);
  assert.equal((await w.call("GET", "/id/api/spaces", { token: json.token })).status, 401);
});

test("a signed-in person reads and sets their name, username and picture at the store", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  const kept = new Map();
  w.env.BUCKET = {
    put: async (key, bytes, o) => void kept.set(key, { bytes: new Uint8Array(bytes), httpMetadata: o.httpMetadata }),
    get: async (key) => (kept.has(key) ? { body: kept.get(key).bytes, httpMetadata: kept.get(key).httpMetadata } : null),
    delete: async (key) => void kept.delete(key),
  };
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  const { token } = (await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails.at(-1)) } })).json;
  assert.equal((await w.call("GET", "/id/api/profile", { token })).status, 404, "no space has handed her profile over yet");
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?, ?, ?, ?, ?)").run("ada@example.com", "Ada Lovelace", "ada", 0, "2026-12-04T00:00:00Z");
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES (?, ?, ?, ?, ?)").run("grace@example.com", "Grace Hopper", "grace", 0, "2026-12-04T00:00:00Z");
  assert.deepEqual((await w.call("GET", "/id/api/profile", { token })).json.profile, { email: "ada@example.com", name: "Ada Lovelace", username: "ada", avatar: null, prefs: { sort_spaces: "manual", sort_projects: "manual", space_order: [], space_colours: {} }, chosen: false });
  assert.equal((await w.call("GET", "/id/api/profile")).status, 401);
  const set = await w.call("PATCH", "/id/api/profile", { token, body: { name: "Ada King", username: "countess" } });
  assert.equal(set.status, 200, JSON.stringify(set.json));
  assert.deepEqual([set.json.profile.name, set.json.profile.username], ["Ada King", "countess"]);
  assert.equal(w.db.prepare("SELECT source_rank FROM profiles WHERE email = 'ada@example.com'").get().source_rank, null, "her own word wins over any space's copy");
  assert.equal((await w.call("GET", "/id/api/profile", { token })).json.profile.chosen, true, "a username she saved is never offered again");
  assert.equal((await w.call("PATCH", "/id/api/profile", { token, body: { username: "grace" } })).status, 409);
  assert.equal((await w.call("PATCH", "/id/api/profile", { token, body: { email: "eve@example.com" } })).status, 400);
  const png = Uint8Array.from(Buffer.from("89504e470d0a1a0a0000000d4948445200000001000000010806000000", "hex"));
  const put = (bytes, type) => handle(new Request("https://p99.example.com/id/api/avatar", { method: "PUT", headers: { authorization: `Bearer ${token}`, "content-type": type }, body: bytes }), w.env, new Date(START).toISOString());
  assert.equal((await put(png, "image/gif")).status, 400);
  assert.equal((await put(new Uint8Array(256 * 1024 + 1).fill(1), "image/png")).status, 413);
  const up = await put(png, "image/png");
  assert.equal(up.status, 200);
  assert.match((await up.json()).profile.avatar, /^[0-9a-f]{16}$/);
  const face = await handle(new Request("https://p99.example.com/id/api/avatar", { headers: { authorization: `Bearer ${token}` } }), w.env, new Date(START).toISOString());
  assert.equal(face.headers.get("content-type"), "image/png");
  assert.deepEqual(new Uint8Array(await face.arrayBuffer()), png);
  const gone = await w.call("DELETE", "/id/api/avatar", { token });
  assert.equal(gone.json.profile.avatar, null);
  assert.equal(kept.size, 0, "the picture leaves the bucket");
});

test("a P99 code alone finds the space it belongs to, with no sign-in", async () => {
  const w = world();
  w.codes.abbey.add("abcdefghjkmn");
  w.down.add("acme");
  const found = await w.call("POST", "/id/api/find", { body: { code: "abcdefghjkmn" } });
  assert.equal(found.status, 200, JSON.stringify(found.json));
  assert.deepEqual(found.json.spaces, [{ handle: "abbey", slug: "abbey", name: "Abbey", url: "https://p99.abbey.example.com/_p99/" }]);
  const missed = await w.call("POST", "/id/api/find", { body: { code: "zzzzzzzzzzzz" } });
  assert.equal(missed.status, 404);
  assert.match(missed.json.error, /no space knows that P99 code/);
  const empty = await w.call("POST", "/id/api/find", { body: { code: " " } });
  assert.equal(empty.status, 400);
});

test("deleting a profile is no route: a signed-in person's DELETE answers 404 and the profile stays", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  const signed = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: w.codeIn(w.mails[0]) } });
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES ('ada@example.com', 'Ada', 'ada', 0, '2026-12-04T00:00:00Z')").run();
  const gone = await w.call("DELETE", "/id/api/profile", { token: signed.json.token });
  assert.deepEqual([gone.status, gone.json], [404, { error: "no such route" }]);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 1);
});

test("a phone or a browser signs in by mail only once the e-mail was set up on a desktop, and the refusal says so in one sentence", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  const ask = async () => {
    await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
    return w.codeIn(w.mails.at(-1));
  };
  const code = await ask();
  for (const client of [{ "x-p99-client": "android" }, { "x-p99-client": "ios" }, { "sec-fetch-mode": "cors", origin: "https://p99.example.com" }]) {
    const refused = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code }, client });
    assert.deepEqual([refused.status, refused.json], [403, { error: DESKTOP_FIRST, code: "desktop_first" }], JSON.stringify(client));
  }
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_sessions").get().n, 0, "no session opens");
  const desk = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code }, client: { "x-p99-client": "desktop" } });
  assert.equal(desk.status, 200, "the refused code still works on the desktop");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM set_up WHERE email = 'ada@example.com'").get().n, 1);
  w.later(61 * 1000);
  const phone = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: await ask() }, client: { "x-p99-client": "ios" } });
  assert.equal(phone.status, 200, "then the phone signs in to the profile that exists");
  assert.deepEqual(phone.json.spaces.map((s) => s.handle), ["acme"]);
});

test("a wrong code from a phone is the same wrong code: the desktop rule is said only to whoever holds the mailed code", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  const other = String((Number(w.codeIn(w.mails[0])) + 1) % 1000000).padStart(6, "0");
  const wrong = await w.call("POST", "/id/api/check", { body: { email: "ada@example.com", code: other }, client: { "x-p99-client": "android" } });
  assert.deepEqual([wrong.status, wrong.json], [401, { error: "that code is wrong or expired" }]);
});

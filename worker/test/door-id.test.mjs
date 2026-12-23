import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { BARE_RANK, handle, handle as handleStore } from "../src/profile-store.js";
import { DESKTOP_FIRST } from "../src/kit.js";
import { CAPS } from "../src/caps.js";
import { forgetProviderToken } from "../src/apns.js";
import { PUSH_PATH } from "../src/link-push.js";
import { d1, r2 } from "./backup-kit.mjs";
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
  const asked = [];
  const proofs = [];
  const env = {
    DB: d1(db),
    BUCKET: r2(),
    PROOF: {
      fetch: async (request) => {
        proofs.push(request.url);
        return new Response("not found", { status: 404 });
      },
    },
    CODE_PEPPER: STORE_PEPPER,
    SIGN_KEY: signKeys().SIGN_KEY,
    MAIL_FROM: "P99 <p99@example.com>",
    RESEND_API_KEY: "re_test",
    ASK: {
      fetch: async (request) => {
        const slug = new URL(request.url).hostname.split(".")[0];
        asked.push(new URL(request.url).hostname);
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
  const sha = (value) => createHash("sha256").update(value).digest("hex");
  const link = (handle, host, name, { seen = START, state = "live", version = "4.3.0" } = {}) =>
    db.prepare("INSERT INTO links (handle, host, name, url, key_hash, state, version, linked_at, seen_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(handle, host, name, `https://${host}/_p99/`, sha(`link-key-${host}`), state, version, new Date(seen).toISOString(), new Date(seen).toISOString());
  const sync = async (handle, emails) => {
    const host = db.prepare("SELECT host FROM links WHERE handle = ?").get(handle).host;
    const response = await handleStore(
      new Request("https://p99.example.com/id/link/seats", { method: "POST", headers: { "content-type": "application/json", "x-p99-link": handle, authorization: `Bearer link-key-${host}` }, body: JSON.stringify({ emails, v: 1 }) }),
      env,
      new Date(clock).toISOString(),
    );
    assert.equal(response.status, 200, `sync ${handle}`);
  };
  const seat = (handle, email, state = "pending") => db.prepare("INSERT INTO link_seats (handle, email, state, at) VALUES (?, ?, ?, ?)").run(handle, email, state, new Date(clock).toISOString());
  const seatOf = (handle, email) => db.prepare("SELECT state FROM link_seats WHERE handle = ? AND email = ?").get(handle, email)?.state ?? null;
  const signIn = async (email, client = {}) => {
    const before = mails.length;
    await call("POST", "/id/api/code", { body: { email } });
    assert.equal(mails.length, before + 1, `a code is mailed to ${email}`);
    const signed = await call("POST", "/id/api/check", { body: { email, code: codeIn(mails.at(-1)) }, client });
    assert.equal(signed.status, 200, JSON.stringify(signed.json));
    return signed.json;
  };
  return { db, env, members, codes, down, mails, asked, proofs, call, codeIn, link, sync, seat, seatOf, signIn, later: (ms) => (clock += ms) };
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
  w.link("globex", "board.globex.net", "Globex");
  w.seat("globex", "ada@example.com", "accepted");
  const found = await w.call("POST", "/id/api/find", { body: { code: "abcdefghjkmn" } });
  assert.equal(found.status, 200, JSON.stringify(found.json));
  assert.deepEqual([...w.asked].sort(), ["abbey.example.com", "acme.example.com", "ini.example.com"], "a pasted code goes to own spaces only");
  assert.equal(w.proofs.length, 0);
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

const DAY = 24 * 60 * 60 * 1000;
const GLOBEX = { handle: "globex", slug: "globex", name: "Globex", url: "https://board.globex.net/_p99/", linked: true, version: "4.3.0" };
const INVITE = { handle: "globex", name: "Globex", url: "https://board.globex.net/_p99/" };

test("a self-linked space that seats an e-mail is only an invitation until the person accepts it, and a declined one never comes back by a sync", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.link("globex", "board.globex.net", "Globex");
  await w.sync("globex", ["ada@example.com", "grace@example.com"]);
  const signed = await w.signIn("ada@example.com");
  assert.deepEqual(signed.spaces, [{ handle: "acme", slug: "acme", name: "Acme Co", url: "https://p99.acme.example.com/_p99/" }], "the own space reads as it always did");
  assert.deepEqual(signed.invites, [INVITE]);
  const token = signed.token;
  const first = await w.call("GET", "/id/api/spaces", { token });
  assert.deepEqual(first.json, { email: "ada@example.com", spaces: signed.spaces, invites: [INVITE] });
  const accepted = await w.call("POST", "/id/api/accept", { token, body: { handle: "globex" } });
  assert.deepEqual([accepted.status, accepted.json], [200, { accepted: true, space: GLOBEX }]);
  const second = await w.call("GET", "/id/api/spaces", { token });
  assert.deepEqual(second.json, { email: "ada@example.com", spaces: [...signed.spaces, GLOBEX], invites: [] });
  await w.sync("globex", ["ada@example.com", "grace@example.com"]);
  assert.equal(w.seatOf("globex", "ada@example.com"), "accepted", "a sync leaves an accepted seat accepted");
  assert.equal(w.seatOf("globex", "grace@example.com"), "pending", "and accepts for no one else");
  const declined = await w.call("POST", "/id/api/decline", { token, body: { handle: "globex" } });
  assert.deepEqual([declined.status, declined.json], [200, { declined: true, handle: "globex" }]);
  await w.sync("globex", ["ada@example.com", "grace@example.com"]);
  await w.sync("globex", ["grace@example.com"]);
  await w.sync("globex", ["ada@example.com", "grace@example.com"]);
  const third = await w.call("GET", "/id/api/spaces", { token });
  assert.deepEqual(third.json, { email: "ada@example.com", spaces: signed.spaces, invites: [], declined: [INVITE] }, "declined, it is in neither list whatever the space sends, and is named apart as one she declined");
  const back = await w.call("POST", "/id/api/accept", { token, body: { url: "https://board.globex.net/_p99/" } });
  assert.equal(back.status, 200, "her own acceptance by its address is the way back");
  assert.deepEqual((await w.call("GET", "/id/api/spaces", { token })).json.spaces.at(-1), GLOBEX);
});

test("an invitation is accepted or declined only by the person it seats, under their own sign-in", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.members.abbey.add("grace@example.com");
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  w.link("heldone", "held.example.net", "Held", { state: "held" });
  w.seat("globex", "grace@example.com");
  w.seat("heldone", "ada@example.com");
  const { token } = await w.signIn("ada@example.com");
  for (const body of [{ handle: "globex" }, { handle: "hooli" }, { handle: "nosuch" }, { handle: "acme" }, { handle: "heldone" }, { url: "https://board.globex.net/_p99/" }, { url: "https://nowhere.example.net/" }]) {
    for (const path of ["/id/api/accept", "/id/api/decline"]) {
      const answer = await w.call("POST", path, { token, body });
      assert.deepEqual([answer.status, answer.json], [404, { error: "no such invitation" }], `${path} ${JSON.stringify(body)}`);
    }
  }
  for (const body of [{}, { handle: 7 }, { url: "http://board.globex.net/_p99/" }, { url: "not an address" }]) assert.equal((await w.call("POST", "/id/api/accept", { token, body })).status, 400, JSON.stringify(body));
  for (const path of ["/id/api/accept", "/id/api/decline"]) {
    assert.equal((await w.call("POST", path, { body: { handle: "globex" } })).status, 401, "no door session");
    assert.equal((await w.call("POST", path, { token: "x".repeat(43), body: { handle: "globex" } })).status, 401, "a made-up session");
  }
  assert.equal(w.seatOf("globex", "grace@example.com"), "pending", "nobody else's seat moved");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 0);
});

test("the author and a stranger each see only their own spaces, and a quiet, held or clashing link is listed to no one", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.members["ini"].add("ada@example.com");
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  w.link("quiet", "quiet.example.net", "Quiet", { seen: START - 3 * DAY - 1000 });
  w.link("heldone", "held.example.net", "Held", { state: "held" });
  w.link("initech", "clash.example.net", "Clash");
  w.link("abbey", "clash2.example.net", "Clash Two");
  for (const handle of ["quiet", "heldone", "initech", "abbey"]) w.seat(handle, "ada@example.com", "accepted");
  for (const handle of ["quiet", "heldone", "initech", "abbey"]) w.seat(handle, "eve@example.net", "pending");
  w.seat("globex", "eve@example.net", "accepted");
  w.seat("hooli", "eve@example.net", "pending");
  w.seat("hooli", "ada@example.com", "declined");
  const ada = await w.signIn("ada@example.com");
  assert.deepEqual(ada.spaces, [
    { handle: "acme", slug: "acme", name: "Acme Co", url: "https://p99.acme.example.com/_p99/" },
    { handle: "initech", slug: "ini", name: "Initech", url: "https://p99.ini.example.com/_p99/" },
  ]);
  assert.deepEqual(ada.invites, []);
  const eve = await w.signIn("eve@example.net");
  assert.deepEqual(eve.spaces, [GLOBEX], "a stranger sees no space of the author");
  assert.deepEqual(eve.invites, [{ handle: "hooli", name: "Hooli", url: "https://hooli.example.net/_p99/" }]);
  for (const body of [{ handle: "initech" }, { handle: "abbey" }, { url: "https://clash.example.net/_p99/" }]) {
    for (const path of ["/id/api/accept", "/id/api/decline"]) {
      const answer = await w.call("POST", path, { token: eve.token, body });
      assert.deepEqual([answer.status, answer.json], [404, { error: "no such invitation" }], `a link under an own space's handle: ${path} ${JSON.stringify(body)}`);
    }
  }
  assert.equal(w.seatOf("initech", "eve@example.net"), "pending");
  w.seat("globex", "ada@example.com", "accepted");
  w.seat("hooli", "grace@example.com", "accepted");
  w.db.prepare("UPDATE link_seats SET state = 'accepted' WHERE handle = 'hooli' AND email = 'ada@example.com'").run();
  const both = await w.call("GET", "/id/api/spaces", { token: ada.token });
  assert.deepEqual(both.json.spaces.map((s) => s.handle), ["acme", "initech", "globex", "hooli"], "own spaces first in their own order, then the accepted ones by name");
  w.later(3 * DAY);
  assert.deepEqual((await w.call("GET", "/id/api/spaces", { token: ada.token })).json.spaces.map((s) => s.handle), ["acme", "initech"], "a link not heard from for 3 days is not listed");
});

test("a code request, a check and a list ask no self-linked space for anything", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  w.seat("globex", "ada@example.com", "accepted");
  w.seat("hooli", "ada@example.com", "pending");
  w.seat("hooli", "eve@example.net", "pending");
  const ada = await w.signIn("ada@example.com");
  const eve = await w.signIn("eve@example.net");
  await w.call("GET", "/id/api/spaces", { token: ada.token });
  await w.call("GET", "/id/api/spaces", { token: eve.token });
  await w.call("POST", "/id/api/accept", { token: eve.token, body: { handle: "hooli" } });
  await w.call("POST", "/id/api/decline", { token: ada.token, body: { handle: "hooli" } });
  assert.equal(w.proofs.length, 0, "no proof is fetched");
  assert.ok(w.asked.length > 0);
  assert.deepEqual([...new Set(w.asked)].sort(), ["abbey.example.com", "acme.example.com", "ini.example.com"], "only own spaces are asked their member check");
});

test("an e-mail with only a pending invitation gets one sign-in mail a day, within 20 a space and 200 overall; an own or accepted seat is never capped", async () => {
  const w = world();
  const ask = async (email, n = 0) => {
    const before = w.mails.length;
    const answer = await w.call("POST", "/id/api/code", { body: { email }, ip: `198.51.${n % 250}.${Math.floor(n / 250)}` });
    assert.deepEqual([answer.status, answer.json], [202, { sent: true }]);
    return w.mails.length - before;
  };
  w.link("globex", "board.globex.net", "Globex");
  w.seat("globex", "eve@example.net");
  w.seat("globex", "gone@example.net", "declined");
  assert.equal(await ask("gone@example.net"), 0, "a declined seat is no seat");
  assert.equal(await ask("eve@example.net"), 1);
  w.later(2 * 60 * 1000);
  assert.equal(await ask("eve@example.net", 1), 0, "none on the second ask that day");
  w.later(DAY);
  w.db.prepare("UPDATE links SET seen_at = ?").run(new Date(START + DAY).toISOString());
  assert.equal(await ask("eve@example.net", 2), 1, "one again the next day");
  for (let i = 0; i < 21; i++) w.seat("globex", `p${i}@example.net`);
  let sent = 0;
  for (let i = 0; i < 21; i++) sent += await ask(`p${i}@example.net`, 10 + i);
  assert.equal(sent, 19, "with hers, 20 pending mails for one space that day and not the 21st");
  w.seat("globex", "mallory@example.net", "accepted");
  w.members.acme.add("ada@example.com");
  w.seat("globex", "ada@example.com");
  assert.equal(await ask("mallory@example.net", 40), 1, "an accepted seat mails as before");
  for (let i = 0; i < 4; i++) {
    assert.equal(await ask("ada@example.com", 50 + i), 1, "an own seat is never capped");
    w.later(61 * 1000);
  }
  w.later(DAY);
  for (let s = 0; s < 11; s++) {
    w.link(`space${s}`, `s${s}.example.net`, `Space ${s}`, { seen: START + 2 * DAY });
    for (let i = 0; i < 20; i++) w.seat(`space${s}`, `m${s}-${i}@example.net`);
  }
  sent = 0;
  let n = 100;
  for (let s = 0; s < 11; s++) for (let i = 0; i < 20; i++) sent += await ask(`m${s}-${i}@example.net`, (n += 1));
  assert.equal(sent, 200, "200 pending mails overall that day and not the 201st");
  assert.equal(await ask("mallory@example.net", 900), 1);
  assert.equal(await ask("ada@example.com", 901), 1);
});

test("the first acceptance makes a bare profile the space had no say in, and declining the last space removes it", async () => {
  const w = world();
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES ('other@example.com', 'Other', 'eve.adams', 0, '2026-12-04T00:00:00Z')").run();
  w.db.prepare("INSERT INTO seats (space, email) VALUES ('acme', 'other@example.com')").run();
  await w.sync("globex", ["Eve.Adams+work@example.net"]);
  await w.sync("hooli", ["eve.adams+work@example.net"]);
  const { token } = await w.signIn("eve.adams+work@example.net");
  assert.equal((await w.call("GET", "/id/api/profile", { token })).status, 404, "an invitation alone makes no profile");
  assert.equal((await w.call("POST", "/id/api/accept", { token, body: { handle: "globex" } })).status, 200);
  const row = () => ({ ...(w.db.prepare("SELECT name, username, source_rank FROM profiles WHERE email = 'eve.adams+work@example.net'").get() ?? {}) });
  assert.deepEqual(row(), { name: "", username: "eve.adams2", source_rank: BARE_RANK }, "the store picks a free username from the e-mail");
  assert.equal(BARE_RANK, 1000000);
  assert.equal((await w.call("POST", "/id/api/accept", { token, body: { handle: "hooli" } })).status, 200);
  assert.equal((await w.call("POST", "/id/api/accept", { token, body: { handle: "hooli" } })).status, 200, "accepting twice is the same");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 2);
  const renamed = await w.call("PATCH", "/id/api/profile", { token, body: { name: "Eve Adams" } });
  assert.equal(renamed.status, 200, "the person names herself at the door");
  assert.equal((await w.call("POST", "/id/api/decline", { token, body: { handle: "globex" } })).status, 200);
  assert.equal(row().name, "Eve Adams", "one accepted space left, the profile stays");
  assert.equal((await w.call("POST", "/id/api/decline", { token, body: { handle: "hooli" } })).status, 200);
  assert.deepEqual(row(), {}, "the last one declined, it goes");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM set_up WHERE email = 'eve.adams+work@example.net'").get().n, 0);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM profiles").get().n, 1, "nobody else's profile is touched");
  w.members.acme.add("ada@example.com");
  w.db.prepare("INSERT INTO profiles (email, name, username, source_rank, updated_at) VALUES ('ada@example.com', 'Ada Lovelace', 'ada', 0, '2026-12-04T00:00:00Z')").run();
  w.db.prepare("INSERT INTO seats (space, email) VALUES ('acme', 'ada@example.com')").run();
  w.seat("globex", "ada@example.com");
  const ada = await w.signIn("ada@example.com");
  await w.call("POST", "/id/api/accept", { token: ada.token, body: { handle: "globex" } });
  assert.equal(w.db.prepare("SELECT username FROM profiles WHERE email = 'ada@example.com'").get().username, "ada", "a profile that exists is left as it is");
  await w.call("POST", "/id/api/decline", { token: ada.token, body: { handle: "globex" } });
  assert.equal(w.db.prepare("SELECT name FROM profiles WHERE email = 'ada@example.com'").get().name, "Ada Lovelace", "an own seat keeps the profile");
});

test("a space that takes an accepted person off its list, or unlinks, leaves no profile of that person behind", async () => {
  const w = world();
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  await w.sync("globex", ["eve@example.net", "bob@example.net"]);
  await w.sync("hooli", ["bob@example.net"]);
  const eve = await w.signIn("eve@example.net");
  w.later(DAY);
  w.db.prepare("UPDATE links SET seen_at = ?").run(new Date(START + DAY).toISOString());
  const bob = await w.signIn("bob@example.net");
  for (const [token, handle] of [[eve.token, "globex"], [bob.token, "globex"], [bob.token, "hooli"]]) assert.equal((await w.call("POST", "/id/api/accept", { token, body: { handle } })).status, 200);
  const held = () => w.db.prepare("SELECT email FROM profiles ORDER BY email").all().map((r) => r.email);
  assert.deepEqual(held(), ["bob@example.net", "eve@example.net"]);
  await w.sync("globex", ["bob@example.net"]);
  assert.deepEqual(held(), ["bob@example.net"], "taken off the list of her only space, her profile goes");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM set_up WHERE email = 'eve@example.net'").get().n, 0);
  assert.deepEqual((await w.call("GET", "/id/api/spaces", { token: eve.token })).json, { email: "eve@example.net", spaces: [], invites: [] });
  const unlink = (handle) => handleStore(new Request("https://p99.example.com/id/link/unlink", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ handle, v: 1 }) }), w.env, new Date(START + DAY).toISOString());
  assert.equal((await unlink("globex")).status, 200);
  assert.deepEqual(held(), ["bob@example.net"], "another accepted space still keeps his");
  assert.equal((await unlink("hooli")).status, 200);
  assert.deepEqual(held(), [], "the last space unlinked, it goes");
});

test("a person who only ever had an invitation and declines it leaves no setting behind", async () => {
  const w = world();
  w.link("globex", "board.globex.net", "Globex");
  w.link("hooli", "hooli.example.net", "Hooli");
  w.seat("globex", "eve@example.net");
  w.seat("hooli", "eve@example.net");
  const { token } = await w.signIn("eve@example.net");
  assert.equal((await w.call("PATCH", "/id/api/prefs", { token, body: { sort_spaces: "activity" } })).status, 200);
  const kept = () => ["prefs", "set_up"].map((table) => w.db.prepare(`SELECT count(*) AS n FROM ${table} WHERE email = 'eve@example.net'`).get().n);
  assert.deepEqual(kept(), [1, 1]);
  assert.equal((await w.call("POST", "/id/api/decline", { token, body: { handle: "globex" } })).status, 200);
  assert.deepEqual(kept(), [1, 1], "another invitation is still open");
  assert.equal((await w.call("POST", "/id/api/decline", { token, body: { handle: "hooli" } })).status, 200);
  assert.deepEqual(kept(), [0, 0]);
  w.members.acme.add("ada@example.com");
  w.seat("globex", "ada@example.com");
  const ada = await w.signIn("ada@example.com");
  assert.equal((await w.call("POST", "/id/api/decline", { token: ada.token, body: { handle: "globex" } })).status, 200);
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM set_up WHERE email = 'ada@example.com'").get().n, 1, "a member of an own space keeps hers");
});

test("a phone registers its push token under its own sign-in: only a hash is kept, 10 a person, and it is removed by its token", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  w.members.acme.add("grace@example.com");
  const hex = (n) => createHash("sha256").update(`phone ${n}`).digest("hex");
  const pixel = `fXy-_:APA91b${"7".repeat(140)}`;
  const put = (token, body) => w.call("PUT", "/id/api/device", { token, body });
  const rows = () => w.db.prepare("SELECT * FROM door_devices ORDER BY at, token_hash").all().map((r) => ({ ...r }));
  assert.equal((await put(null, { platform: "ios", token: hex(1), environment: "production" })).status, 401);
  assert.equal((await put("x".repeat(43), { platform: "ios", token: hex(1), environment: "production" })).status, 401);
  assert.equal((await w.call("DELETE", "/id/api/device", { body: { token: hex(1) } })).status, 401);
  const ada = (await w.signIn("ada@example.com")).token;
  for (const [why, body, said] of [
    ["an unknown platform", { platform: "windows", token: hex(1), environment: "production" }, "platform must be ios or android"],
    ["a token that is no Apple token", { platform: "ios", token: "not-hex", environment: "production" }, "token must be the device token in hex"],
    ["a token that is no Firebase token", { platform: "android", token: "short", environment: "production" }, "token must be the registration token Firebase handed the app"],
    ["no token", { platform: "ios", environment: "production" }, "token must be the device token in hex"],
    ["an unknown environment", { platform: "ios", token: hex(1), environment: "staging" }, "environment must be sandbox or production"],
    ["a sandbox Android", { platform: "android", token: pixel, environment: "sandbox" }, "environment must be production"],
    ["another app", { platform: "ios", token: hex(1), environment: "production", bundle: "com.example.other" }, "bundle must be com.pitomd.p99"],
  ]) {
    const refused = await put(ada, body);
    assert.equal(refused.status, 400, why);
    assert.equal(refused.json.error, said, why);
  }
  assert.deepEqual(rows(), []);
  const first = await put(ada, { platform: "ios", token: ` ${hex(1)} `, environment: "sandbox", bundle: "com.pitomd.p99", name: "Ada's iPhone" });
  assert.equal(first.status, 200);
  assert.deepEqual(first.json, { registered: true, platform: "ios", environment: "sandbox" });
  assert.equal((await put(ada, { platform: "android", token: pixel, environment: "production" })).status, 200);
  const held = rows();
  assert.deepEqual(held.map((r) => [r.email, r.platform, r.environment, r.slot, r.n]).sort((a, b) => (a[1] < b[1] ? -1 : 1)), [["ada@example.com", "android", "production", 0, 0], ["ada@example.com", "ios", "sandbox", 0, 0]]);
  const dump = JSON.stringify(held);
  assert.equal(dump.includes(hex(1)) || dump.includes(pixel) || dump.includes("iPhone"), false, "no token and no device name is kept");
  assert.ok(held.every((r) => /^[0-9a-f]{64}$/.test(r.token_hash)));

  w.later(1000);
  assert.equal((await put(ada, { platform: "ios", token: hex(1), environment: "production" })).status, 200);
  assert.equal(rows().length, 2, "the same token registers once");
  assert.equal(rows().find((r) => r.platform === "ios").environment, "production");
  w.later(1000);
  assert.equal((await put(ada, { platform: "ios", token: hex(2), environment: "production", replaces: hex(1) })).status, 200);
  assert.deepEqual(rows().map((r) => r.platform).sort(), ["android", "ios"], "a new token takes the place of the one it replaces");

  const grace = (await w.signIn("grace@example.com")).token;
  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: hex(2) } })).json, { removed: false }, "nobody removes another person's phone");
  assert.equal(rows().length, 2);
  w.later(1000);
  const held2 = await put(grace, { platform: "ios", token: hex(2), environment: "production" });
  assert.equal(held2.status, 409, "nobody takes a phone whose owner is still signed in on it");
  assert.equal(held2.json.error, "this phone is registered under another sign-in; sign out there first");
  assert.deepEqual(rows().map((r) => r.email), ["ada@example.com", "ada@example.com"]);
  const again = (await w.signIn("ada@example.com")).token;
  assert.equal((await put(grace, { platform: "ios", token: hex(2), environment: "production" })).status, 409, "another sign-in of the owner does not free it");
  assert.equal((await put(again, { platform: "android", token: pixel, environment: "production" })).status, 200, "the owner registers it again from a new sign-in");
  assert.equal((await w.call("POST", "/id/api/signout", { token: ada })).status, 200);
  w.later(1000);
  assert.equal((await put(grace, { platform: "ios", token: hex(2), environment: "production" })).status, 200);
  assert.deepEqual(rows().map((r) => r.email).sort(), ["ada@example.com", "grace@example.com"], "a phone that signed out and signs in as someone else is theirs alone");
  assert.equal(JSON.stringify(rows()).includes(grace) || JSON.stringify(rows()).includes(ada), false, "no sign-in token is kept with a phone");

  for (let n = 10; n < 10 + CAPS.devicesPerPerson + 2; n++) {
    w.later(1000);
    assert.equal((await put(grace, { platform: "ios", token: hex(n), environment: "production" })).status, 200);
  }
  assert.equal(rows().filter((r) => r.email === "grace@example.com").length, CAPS.devicesPerPerson, "the oldest go when a person registers an 11th");
  assert.equal(rows().filter((r) => r.email === "ada@example.com").length, 1);
  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: hex(2) } })).json, { removed: false }, "the oldest was dropped");
  assert.deepEqual((await w.call("DELETE", "/id/api/device", { token: grace, body: { token: hex(21) } })).json, { removed: true });
  assert.equal((await w.call("DELETE", "/id/api/device", { token: grace, body: {} })).status, 400);
  assert.equal(rows().filter((r) => r.email === "grace@example.com").length, CAPS.devicesPerPerson - 1);
  assert.equal(w.proofs.length, 0);
});

test("device changes are counted an hour a person", async () => {
  const w = world();
  w.members.acme.add("ada@example.com");
  const ada = (await w.signIn("ada@example.com")).token;
  const token = createHash("sha256").update("one phone").digest("hex");
  for (let n = 0; n < CAPS.deviceChangesPerHour; n++) assert.equal((await w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token, environment: "production" } })).status, 200);
  const over = await w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token, environment: "production" } });
  assert.equal(over.status, 429);
  w.later(60 * 60 * 1000);
  assert.equal((await w.call("PUT", "/id/api/device", { token: ada, body: { platform: "ios", token, environment: "production" } })).status, 200);
});

test("an accepted space its person declines leaves her list and is no longer reached by the relay; a sync does not bring it back, and her own acceptance does", async () => {
  const w = world();
  Object.assign(w.env, { HOLDER: "acme", APNS_KEY: generateKeyPairSync("ec", { namedCurve: "P-256" }).privateKey.export({ type: "pkcs8", format: "pem" }), APNS_KEY_ID: "STOREKEY01", APNS_TEAM_ID: "STORETEAM1" });
  const host = "board.globex.net";
  const phone = createHash("sha256").update("phone 1").digest("hex");
  const banner = {
    id: 1, token: phone, kind: "mention", key: "BUG-12", title: "BUG-12 · Checkout button does nothing", subtitle: "Globex · Checkout", body: "Grace mentioned you", who: "Grace", initials: "GH", face: "#3366cc", person: "grace",
    picture: `https://${host}/_p99/push/face/7/0123456789abcdef/1798000000/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA`, read: "12.1798000000.BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB", read_url: `https://${host}/_p99/push/read`, badge: 3,
  };
  const relay = async () => {
    const sent = [];
    const real = { fetch: globalThis.fetch, error: console.error, log: console.log };
    globalThis.fetch = async (url) => {
      sent.push(String(url));
      return new Response("", { status: 200 });
    };
    console.error = console.log = () => {};
    forgetProviderToken();
    try {
      const response = await handleStore(new Request(`https://p99.example.com${PUSH_PATH}`, { method: "POST", headers: { "content-type": "application/json", "x-p99-link": "globex", authorization: `Bearer link-key-${host}`, "cf-connecting-ip": "203.0.113.9" }, body: JSON.stringify({ messages: [banner], v: 1 }) }), w.env, new Date(START).toISOString());
      return { status: response.status, json: await response.json(), sent: sent.length };
    } finally {
      Object.assign(globalThis, { fetch: real.fetch });
      console.error = real.error;
      console.log = real.log;
    }
  };
  const register = async (token) => assert.equal((await w.call("PUT", "/id/api/device", { token, body: { platform: "ios", token: phone, environment: "sandbox" } })).status, 200);
  const listed = async (token) => (await w.call("GET", "/id/api/spaces", { token })).json;
  w.link("globex", host, "Globex");
  await w.sync("globex", ["ada@example.com"]);
  const { token } = await w.signIn("ada@example.com");
  assert.equal((await w.call("POST", "/id/api/accept", { token, body: { handle: "globex" } })).status, 200);
  assert.deepEqual(await listed(token), { email: "ada@example.com", spaces: [GLOBEX], invites: [] });
  await register(token);
  assert.deepEqual(await relay(), { status: 200, json: { results: [{ id: 1, gone: false }], v: 1 }, sent: 1 }, "an accepted member's phone is reached");

  const declined = await w.call("POST", "/id/api/decline", { token, body: { handle: "globex" } });
  assert.deepEqual([declined.status, declined.json], [200, { declined: true, handle: "globex" }]);
  assert.equal(w.seatOf("globex", "ada@example.com"), "declined");
  assert.deepEqual(await listed(token), { email: "ada@example.com", spaces: [], invites: [], declined: [INVITE] }, "the accepted space left the list and is no invitation either; it is named apart as one she declined");
  assert.equal(w.db.prepare("SELECT count(*) AS n FROM door_devices").get().n, 0, "leaving her last space removes her phone's registration");
  assert.deepEqual(await relay(), { status: 200, json: { results: [{ id: 1, refused: true }], v: 1 }, sent: 0 }, "the relay reaches no phone of someone who left");
  await register(token);
  assert.deepEqual(await relay(), { status: 200, json: { results: [{ id: 1, refused: true }], v: 1 }, sent: 0 }, "nor one she registers again while the seat is declined");

  await w.sync("globex", []);
  await w.sync("globex", ["ada@example.com"]);
  assert.deepEqual(await listed(token), { email: "ada@example.com", spaces: [], invites: [], declined: [INVITE] }, "the space sending her e-mail again is no new invitation");
  const mailed = w.mails.length;
  await w.call("POST", "/id/api/code", { body: { email: "ada@example.com" } });
  assert.equal(w.mails.length, mailed, "an e-mail whose only seat is declined is mailed no sign-in code");
  w.members.acme.add("alan@example.com");
  assert.equal("declined" in (await w.signIn("alan@example.com")), false, "a person who declined nothing gets no such list");
  assert.deepEqual((await relay()).json.results, [{ id: 1, refused: true }]);

  const back = await w.call("POST", "/id/api/accept", { token, body: { url: INVITE.url } });
  assert.deepEqual([back.status, back.json], [200, { accepted: true, space: GLOBEX }], "she accepts it again herself, by the address a join names");
  assert.deepEqual(await listed(token), { email: "ada@example.com", spaces: [GLOBEX], invites: [] });
  await register(token);
  assert.deepEqual(await relay(), { status: 200, json: { results: [{ id: 1, gone: false }], v: 1 }, sent: 1 }, "and her phone is reached again");
});

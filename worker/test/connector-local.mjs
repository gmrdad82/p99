import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { NEWEST, modern } from "./connector-client.mjs";
import { walk } from "./connector-estate.mjs";
import { ESTATE, reach, reachBoard, startBoth, startEstate, work } from "./connector-stage.mjs";

const MINUTE = 60 * 1000;
const fileOf = (port) => join(work, `${port}.json`);
const portOf = (text) => {
  const port = Number(text);
  if (!Number.isInteger(port) || port < 1024 || port > 65534) throw new Error("give a port from 1024 to 65534");
  return port;
};

async function freePorts(count) {
  const held = Array.from({ length: count }, () => createServer());
  const ports = await Promise.all(held.map((s) => new Promise((resolve) => s.listen(0, "127.0.0.1", () => resolve(s.address().port)))));
  await Promise.all(held.map((s) => new Promise((resolve) => s.close(resolve))));
  return ports;
}

function heldAt(port) {
  const file = fileOf(portOf(port));
  if (!existsSync(file)) throw new Error(`no copy runs on port ${port}`);
  return JSON.parse(readFileSync(file, "utf8"));
}

function shown(space) {
  const origin = `http://127.0.0.1:${space.port}`;
  const rows = Object.entries(space.people).map(([who, p]) => `  ${who.padEnd(9)} code ${p.code}  authenticator ${(p.totp ?? "none").padEnd(32)}  code id ${String(p.id).padEnd(3)} ${p.about}`);
  return `P99 ${space.name}
  connector   ${origin}/_p99/mcp
  sign-in     ${origin}/_p99/connect/authorize
  documents   ${origin}/.well-known/oauth-protected-resource/_p99/mcp
              ${origin}/.well-known/oauth-authorization-server/_p99
  web board   ${origin}/_p99/app/signin and /_p99/api/…, with the headers Host: ${space.host}:${space.port}, Origin: http://${space.host}:${space.port} and X-P99-App: 1
  space key   ${space.key}
  log         ${space.log}
  e-mails are <name>@example.com
${rows.join("\n")}`;
}

async function served(first, start, lines) {
  const file = fileOf(first);
  mkdirSync(work, { recursive: true });
  if (existsSync(file)) throw new Error(`a copy runs on port ${first} already; if it was killed, delete ${file}`);
  writeFileSync(file, "[]", { flag: "wx" });
  let both;
  try {
    both = await start();
  } catch (error) {
    rmSync(file);
    throw error;
  }
  const kept = [...both.spaces, ...(both.board ? [{ ...both.board, handle: "board" }] : [])];
  writeFileSync(file, JSON.stringify(kept.map(({ stop, exited, pause, resume, ...held }) => held)), { mode: 0o600 });
  const me = "node worker/test/connector-local.mjs";
  console.log(`${lines(both)}${both.spaces.map(shown).join("\n\n")}

Everything here is made up and goes away when this stops. Only a local copy has these: POST /_p99/test/clock, /_p99/test/tables and /_p99/test/cron.
  ${me} digits ${first} ada [example|other]                       the 6 digits now
  ${me} connect ${first} ada [claude|claude-code|chatgpt|codex] [example|other]   signs in, prints the client id and tokens; with no space named, at the shared board if one runs
  ${me} clock ${first} <milliseconds> [example|other]             moves the copy's clock on
  ${me} api ${first} POST /codes/3/revoke [json] [name] [example|other]     a request with the space's key
ready: pid ${process.pid}; stop it with kill ${process.pid}`);
  await Promise.race([...both.spaces.map((s) => s.exited), ...(both.board ? [both.board.exited] : []), new Promise((resolve) => ["SIGINT", "SIGTERM", "SIGHUP"].forEach((name) => process.once(name, resolve)))]);
  await both.stop();
  rmSync(file, { force: true });
}

const serve = (first, second) => served(first, () => startBoth(first, second), () => "");

const serveShared = (first) => served(first, () => startEstate([0, 1, 2, 3].map((n) => first + n), (email, code) => console.log(`mailed to ${email}: ${code}`)), ({ board }) => {
  const { origin } = reachBoard(board);
  return `The shared board, over Example and Shop; Other isn't linked
  connector   ${origin}/mcp
  sign-in     ${origin}/connect/authorize, with a mailed code that is printed here
  documents   ${origin}/.well-known/oauth-protected-resource/mcp
              ${origin}/.well-known/oauth-authorization-server
  log         ${board.log}

`;
});

function spaceIn(port, handle = "example") {
  const held = heldAt(port).find((s) => s.handle === handle);
  if (!held) throw new Error(`no space is called ${handle}`);
  return { held, to: reach(held) };
}

async function connectedAtBoard(port, board, who, client) {
  const chosen = [];
  for (const space of heldAt(port).filter((s) => ESTATE.some((one) => one.handle === s.handle) && s.people[who])) {
    chosen.push({ space: space.handle, grant: (await reach(space).signed("POST", "/connections/grant", { client }, who)).json.grant });
  }
  return reachBoard(board).visit({ client }).connect(who, chosen);
}

async function connected({ to, held }, who, client) {
  return to.visit({ client }).connect(held.people[who]?.email ?? who, await to.digits(who));
}

const commands = {
  serve: async (port, second) => serve(portOf(port), second === undefined ? portOf(port) + 1 : portOf(second)),
  shared: async (port) => {
    if (portOf(port) > 65531) throw new Error("give a port from 1024 to 65531");
    await serveShared(portOf(port));
  },
  digits: async (port, who, handle) => console.log(await spaceIn(port, handle).to.digits(who)),
  clock: async (port, ms, handle) => console.log(JSON.stringify(await spaceIn(port, handle).to.clock({ advance: Number(ms) }))),
  api: async (port, method, path, body, who, handle) => console.log(JSON.stringify(await spaceIn(port, handle).to.signed(method, path, body ? JSON.parse(body) : undefined, who || "ada"))),
  connect: async (port, who, client = "claude", handle) => {
    const board = handle ? null : heldAt(port).find((s) => s.handle === "board");
    const v = board ? await connectedAtBoard(port, board, who, client) : await connected(spaceIn(port, handle), who, client);
    console.log(JSON.stringify({ resource: v.resource, client_id: v.id, redirect_uri: v.address, access_token: v.pair.access, refresh_token: v.pair.refresh }, null, 2));
  },
};

async function spacesAlone([first, second]) {
  const both = await startBoth(first, second);
  try {
    const [one, two] = both.spaces;
    const here = reach(one);
    const there = reach(two);
    const names = ["ada", "grace", "edsger"];
    for (const [i, client] of ["claude", "claude-code", "chatgpt"].entries()) {
      const v = here.visit({ client });
      const first = await v.call();
      assert.equal(first.status, 401);
      const resource = await v.go("GET", new URL(/resource_metadata="([^"]+)"/.exec(first.headers.get("www-authenticate"))[1]).pathname);
      assert.equal(resource.json.resource, `${here.origin}/_p99/mcp`);
      assert.deepEqual(resource.json.authorization_servers, [`${here.origin}/_p99`]);
      const issuer = await v.go("GET", "/.well-known/oauth-authorization-server/_p99");
      assert.equal(issuer.json.token_endpoint, `${here.origin}/_p99/connect/token`);
      await v.connect(`${names[i]}@example.com`, await here.digits(names[i]));
      const read = await v.call();
      assert.equal(read.status, 200, read.text);
      const { projects } = JSON.parse(read.json.result.content[0].text);
      assert.deepEqual(projects, names[i] === "edsger" ? [{ name: "Checkout", open: 2, done: 0 }] : [{ name: "Catalog", open: 1, done: 0 }, { name: "Checkout", open: 2, done: 0 }]);
      const next = await v.call();
      const [reads, writes] = next.headers.get("x-p99-rows").split(",").map(Number);
      assert.ok(reads <= 80, `${client}: a call reads ${reads} rows`);
      assert.equal(writes, 1, `${client}: a call writes one row`);
      console.log(`ok - ${client} signed in and read: ${reads} rows read, ${writes} written`);
      const use = async (name, given) => {
        const done = await v.call(name, given);
        assert.equal(done.json?.result?.isError, undefined, `${client} ${name}: ${done.text}`);
        return JSON.parse(done.json.result.content[0].text);
      };
      const filed = { project: "Checkout", title: `Filed by ${client}`, text: "Made up." };
      const { key, url, assignee } = await use("create_card", filed);
      assert.match(key, /^example\/FTR-\d+$/);
      assert.deepEqual([assignee, url.endsWith(key.replace("example", ""))], [null, true]);
      assert.deepEqual([(await use("create_card", filed)).already, (await use("create_card", filed)).key], [true, key]);
      const said = { key, text: "Looked at." };
      const twice = await Promise.all([use("comment_on_card", said), use("comment_on_card", said)]);
      assert.equal(twice[0].comment, twice[1].comment);
      assert.equal((await use("move_card", { key, lane: "validating", comment: "Ready." })).lane, "validating");
      assert.equal((await use("mark_card", { key, mark: "cross", comment: "Not yet." })).mark, "cross");
      assert.equal((await use("assign_card", { key, person: "me" })).assignee, names[i]);
      const thread = await use("read_card", { key });
      assert.deepEqual(thread.comments.map((cm) => [cm.text, cm.by.username, cm.by.through]), ["Not yet.", "Ready.", "Looked at."].map((text) => [text, names[i], client === "chatgpt" ? "GPT" : "Claude"]));
      assert.ok((await use("list_cards", { lanes: ["validating"] })).cards.some((c) => c.key === key && c.mark === "cross" && c.assignee === names[i]));
      assert.equal((await use("search_cards", { text: filed.title })).cards[0].key, key);
      await use("waiting_cards", {});
      assert.ok((await use("list_people", {})).people.length > 0);
      assert.equal((await there.visit({ client }).call("read_card", { key }, { token: v.pair.access })).status, 401);
      const gone = await here.signed("DELETE", `/issues/${key.split("/")[1]}`);
      assert.ok(gone.status < 300, JSON.stringify(gone));
      console.log(`ok - ${client} filed, commented, moved, marked and assigned a card, once each`);
      assert.equal((await v.rpc(...modern("server/discover"))).json.result.supportedVersions[0], NEWEST);
      const old = v.pair;
      assert.equal((await there.visit({ client }).call("list_projects", {}, { token: old.access })).status, 401);
      const both = await Promise.all([1, 2].map(() => v.form("/_p99/connect/token", { grant_type: "refresh_token", refresh_token: old.refresh, client_id: v.id })));
      assert.deepEqual(both.map((d) => d.status), [200, 200], both.map((d) => d.text).join("\n"));
      const last = both.map((d) => d.json).sort((a, b) => Number(b.access_token.split(".")[1]) - Number(a.access_token.split(".")[1]))[0];
      assert.equal((await v.renew(last.refresh_token)).status, 200);
      assert.equal((await v.call()).status, 200);
      assert.equal((await v.decide()).status, 409, "the pass is used up");
      if (client === "claude") {
        await here.clock({ advance: 2 * MINUTE });
        assert.equal((await v.renew(old.refresh)).json.error, "invalid_grant");
      } else if (client === "claude-code") assert.equal((await v.revoke()).status, 200);
      else {
        const list = (await here.signed("GET", "/connections")).json.connections;
        assert.deepEqual(list.map((c) => [c.client, c.ended_by ?? null]), [["ChatGPT", null], ["Claude", "old_token"]]);
        assert.equal((await here.signed("POST", `/connections/${list[0].id}/end`)).status, 200);
      }
      assert.equal((await v.call()).status, 401);
      assert.equal((await v.renew()).json.error, "invalid_grant");
      console.log(`ok - ${client} renewed, and its connection ended`);
    }
    const [message, how] = modern("tools/list");
    const { access } = (await connected({ to: there, held: two }, "niklaus", "claude")).pair;
    assert.equal((await there.visit().rpc(message, { ...how, token: access })).json.result.tools.length, 11);
    assert.equal((await fetch(`http://localhost:${one.port}/_p99/mcp`, { method: "POST", headers: { authorization: `Bearer ${access}` } })).status, 401);
    console.log("ok - the second space keeps to itself");
  } finally {
    await both.stop();
  }
}

async function sharedBoard(ports) {
  const estate = await startEstate(ports);
  try {
    await walk(estate);
  } finally {
    await estate.stop();
  }
}

async function check() {
  const ports = await freePorts(6);
  const done = await Promise.allSettled([spacesAlone(ports.slice(0, 2)), sharedBoard(ports.slice(2))]);
  const failed = done.filter((one) => one.status === "rejected").map((one) => one.reason);
  for (const error of failed) console.error(error);
  if (failed.length) process.exitCode = 1;
}

const [command, ...rest] = process.argv.slice(2);
if (command === undefined) await check();
else if (Object.hasOwn(commands, command)) {
  try {
    await commands[command](...rest);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
} else {
  console.error(`${command} isn't known; use serve, shared, digits, connect, clock or api`);
  process.exitCode = 1;
}

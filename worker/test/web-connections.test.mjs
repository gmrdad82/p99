import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { launch, stage } from "./sheet-stage.mjs";
import { SPACES, inBoard, openSpaces } from "./spaces-stage.mjs";
import { DOOR } from "./front-stage.mjs";
import { connectHelp, sharedAt } from "../src/connector-help.js";
import { BOARD, board, mail } from "./connector-board.mjs";
import { world } from "./connector-world.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const AT = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const ONE = connectHelp(sharedAt(DOOR));
const row = (id, client, name, more = {}) => ({ id, client, via: client === "ChatGPT" ? "chatgpt" : null, person: { name, username: null }, yours: name === "Ada Lovelace", started_at: AT(12), last_used_at: AT(0.1), ended_at: null, ...more });
const own = (s) => connectHelp({ handle: s.handle, title: `P99 ${s.name}`, resource: s.url + "mcp" });
const place = (s, more = {}) => ({ space: s.handle, name: s.name, added_at: AT(5), ended_at: null, ...more });
const FAR = { handle: "far", name: "Far Away" };

function held() {
  return {
    northwind: { everyone: true, connect: ONE, connections: [row(9, "ChatGPT", "<b>Grace</b> Hopper", { shared: true }), row(7, "Claude", "Ada Lovelace", { shared: true }), row(2, "Claude", "Alan Turing", { shared: true, ended_at: AT(3), ended_by: "old_token" })] },
    lab: { everyone: false, connect: ONE, connections: [row(1, "Claude", "Ada Lovelace", { shared: true })] },
    docs: { everyone: true, connect: own(SPACES[2]), connections: [] },
  };
}

function mine() {
  const one = (id, kind, client, spaces, more = {}) => ({ id, kind, client, via: kind === "chatgpt" ? "chatgpt" : null, started_at: AT(12), last_used_at: AT(0.1), until: AT(-78), ended_at: null, spaces, ...more });
  return {
    connect: ONE,
    spaces: [SPACES[0], SPACES[1], FAR].map((s) => ({ space: s.handle, name: s.name })),
    connections: [one(5, "claude", "Claude", [place(SPACES[0]), place(SPACES[1])]), one(4, "chatgpt", "ChatGPT", [place(SPACES[0])], { last_used_at: null }), one(3, "claude-code", "Claude Code", [place(SPACES[1], { ended_at: AT(3) })], { ended_at: AT(3), ended_by: "old_token" })],
  };
}

const answer = (route, status, body) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": DOOR }, body: JSON.stringify(body) });

async function settings(size = { width: 1440, height: 1000 }, more = {}, board = mine()) {
  const world = { ...held(), ...more };
  const asked = [];
  const stage = await openSpaces(browser, {
    ...size,
    init: () => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (x) => { window.__copied.push(x); return Promise.resolve(); } } }); },
    reply: (space, method, path, sent) => {
      if (!path.startsWith("/connections")) return null;
      asked.push([space.handle, method, path, ...(sent && sent !== "{}" ? [JSON.parse(sent)] : [])]);
      const mine = world[space.handle];
      if (!mine) return {};
      if (path === "/connections/grant") return { grant: "grant-of-" + space.handle, until: AT(-1) };
      const end = /^\/connections\/(\d+)\/end$/.exec(path);
      if (!end) return mine;
      mine.connections = mine.connections.filter((c) => c.id !== Number(end[1]));
      return { id: Number(end[1]), ended: true };
    },
  });
  const said = { fail: null };
  await stage.page.route("**/id/api/connections**", (route) => {
    const req = route.request();
    const path = new URL(req.url()).pathname.slice("/id/api".length);
    const sent = req.postData();
    asked.push(["board", req.method(), path, ...(sent && sent !== "{}" ? [JSON.parse(sent)] : [])]);
    assert.equal(req.headers().authorization, "Bearer door-token");
    if (said.fail) return answer(route, said.fail[0], { error: said.fail[1], message: said.fail[1] });
    const [, id, spaces, handle] = /^\/connections(?:\/(\d+)(\/spaces)?(?:\/([a-z]+))?(?:\/end)?)?$/.exec(path);
    const one = board.connections.find((c) => c.id === Number(id));
    if (!id) return answer(route, 200, board);
    if (!spaces) { board.connections = board.connections.filter((c) => c !== one); return answer(route, 200, { id: one.id, ended: true }); }
    if (!handle) { const { space } = JSON.parse(sent); one.spaces.push(place(SPACES.find((s) => s.handle === space))); return answer(route, 200, { id: one.id, space, added: true }); }
    one.spaces = one.spaces.filter((s) => s.space !== handle);
    if (!one.spaces.length) board.connections = board.connections.filter((c) => c !== one);
    return answer(route, 200, { id: one.id, space: handle, ended: true, left: one.spaces.length });
  });
  assert.deepEqual(asked, [], "the board alone asks for no connections");
  await inBoard(stage.page, (r) => (r.querySelector(".rail .lookbar .cog") || r.querySelector(".tabs [data-go=me]") || [...r.querySelectorAll("[data-go=me]")].find((x) => x.offsetWidth)).click());
  await until(stage.page, (r) => r.querySelector('[data-conns="docs"]') && r.querySelector('[data-conns="northwind"]') && !/Reading…/.test(r.querySelector(".conns").innerText));
  return { ...stage, asked, said };
}

const until = (page, fn) => page.waitForFunction((src) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot), String(fn));
const shown = (page) => inBoard(page, (r) => Object.fromEntries([...r.querySelectorAll(".connspace")].map((s) => [s.dataset.conns, { rows: [...s.querySelectorAll(".conn > .grow, .connsaid")].map((e) => e.innerText.replace(/\s+/g, " ")), ends: [...s.querySelectorAll("[data-end]")].map((b) => b.getAttribute("aria-label")) }])));
const reads = (asked) => asked.filter(([, method]) => method === "GET").map(([who]) => who).sort();
const writes = (asked) => asked.filter(([, method]) => method !== "GET");

test("Settings, Agents shows each of one's connections once with its spaces; a space lists other people's there, and a space on its own keeps its address", async () => {
  const { ctx, page, errors, asked } = await settings();
  try {
    assert.deepEqual(reads(asked), ["board", "docs", "lab", "northwind"]);
    assert.equal(await inBoard(page, (r) => r.querySelector(".conns").closest(".section").querySelector(".lbl").textContent), "Agents");
    const rows = await shown(page);
    assert.deepEqual(Object.keys(rows), ["p99", "northwind", "docs"], "a space with nothing of its own to say is left out");
    assert.match(rows.p99.rows[0], /^Claude since \w{3} \d+ · used 2h ago \S+ Northwind \S+ Ada Lab$/);
    assert.match(rows.p99.rows[1], /^ChatGPT since \w{3} \d+ · not used yet \S+ Northwind$/);
    assert.match(rows.p99.rows[2], /^Claude Code Ended \w{3} \d+\. An old sign-in was used again/);
    assert.deepEqual(rows.p99.ends, ["Disconnect Claude", "Disconnect ChatGPT"], "an ended one has no button");
    assert.match(rows.northwind.rows[0], /^ChatGPT · <b>Grace<\/b> Hopper since/);
    assert.deepEqual(rows.northwind.ends, ["Disconnect ChatGPT for <b>Grace</b> Hopper"]);
    assert.equal(rows.northwind.rows.length, 2);
    assert.match(await page.locator('[data-conns="northwind"] .connhead').innerText(), /Other people's/);
    assert.match(rows.docs.rows.join(" "), /No one is connected .* has a connector of its own/);
    assert.equal(await page.locator('[data-ways="docs"] .connaddr code').innerText(), "https://docs.example.com/_p99/mcp");

    asked.length = 0;
    await page.locator('[data-end="northwind/9"]').click();
    await until(page, (r) => r.activeElement?.dataset.sure === "cancel");
    assert.match(await page.locator('[data-conn="northwind/9"]').innerText(), /^Disconnect ChatGPT from Northwind for <b>Grace<\/b> Hopper\? It can no longer use this space\. Its other spaces stay\./);
    await page.keyboard.press("Enter");
    await until(page, (r) => r.activeElement?.dataset.end === "northwind/9");
    assert.deepEqual(asked, [], "Cancel sends nothing");
    await page.locator('[data-end="northwind/9"]').click();
    await page.locator('[data-conn="northwind/9"] [data-sure="end"]').click();
    await until(page, (r) => !r.querySelector('[data-conn="northwind/9"]') && r.querySelector('[data-conn="p99/5"]'));
    assert.deepEqual(writes(asked), [["northwind", "POST", "/connections/9/end"]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a space is added with that space's own grant and taken off; the last one asks, and ends the connection", async () => {
  const { ctx, page, errors, asked, said } = await settings();
  try {
    asked.length = 0;
    await page.locator('[data-choose="p99/4"]').click();
    const places = () => inBoard(page, (r) => [...r.querySelectorAll('[data-conn="p99/4"] .connplace')].map((p) => [p.dataset.place, p.dataset.on === "", p.querySelector(".btn").textContent]));
    assert.deepEqual(await places(), [["northwind", true, "Take off"], ["lab", false, "Add"], ["far", false, "Join"]]);
    assert.equal(await page.locator('[data-place="far"] a').getAttribute("href"), "/far");
    await page.locator('[data-turn="p99/4/lab"]').click();
    await until(page, (r) => r.querySelector('[data-conn="p99/4"] [data-place="lab"][data-on]'));
    assert.deepEqual(writes(asked), [["lab", "POST", "/connections/grant", { client: "chatgpt" }], ["board", "POST", "/connections/4/spaces", { space: "lab", grant: "grant-of-lab" }]]);
    asked.length = 0;
    await page.locator('[data-turn="p99/4/lab"]').click();
    await until(page, (r) => r.querySelector('[data-conn="p99/4"] [data-place="lab"]:not([data-on])'));
    assert.deepEqual(writes(asked), [["board", "POST", "/connections/4/spaces/lab/end"]]);

    said.fail = [409, "Ada Lab said no"];
    await page.locator('[data-turn="p99/4/lab"]').click();
    await until(page, (r) => /Ada Lab said no/.test(r.textContent));
    said.fail = null;
    await page.locator('[data-conns="p99"] [data-turn="again"]').click();
    await until(page, (r) => r.querySelector('[data-turn="p99/4/northwind"]'));

    asked.length = 0;
    await page.locator('[data-turn="p99/4/northwind"]').click();
    await until(page, (r) => r.activeElement?.dataset.sure === "cancel");
    assert.match(await page.locator('[data-conn="p99/4"]').innerText(), /^Disconnect ChatGPT from Northwind\? Its next call is refused/);
    assert.deepEqual(asked, []);
    await page.locator('[data-conn="p99/4"] [data-sure="end"]').click();
    await until(page, (r) => !r.querySelector('[data-conn="p99/4"]'));
    await page.locator('[data-end="p99/5"]').click();
    assert.match(await page.locator('[data-conn="p99/5"]').innerText(), /^Disconnect Claude from all 2 spaces\?/);
    await page.locator('[data-conn="p99/5"] [data-sure="end"]').click();
    await until(page, (r) => !r.querySelector('[data-conn="p99/5"]'));
    assert.deepEqual(writes(asked), [["board", "POST", "/connections/4/end"], ["board", "POST", "/connections/5/end"]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("two people of the same name are told apart by their username, in the row, on the button and in the question", async () => {
  const alan = (id, username) => row(id, "Claude", "Alan Smith", { person: { name: "Alan Smith", username } });
  const { ctx, page, errors } = await settings(undefined, { northwind: { everyone: true, connect: null, connections: [alan(5, "alan.s"), alan(4, "asmith"), row(3, "Claude", "Ada Lovelace", { person: { name: "Ada Lovelace", username: "ada" } }), row(2, "Claude", "", { person: { name: "", username: "grace" } })] }, lab: {} });
  try {
    const { northwind, lab } = await shown(page);
    assert.deepEqual(northwind.rows.map((text) => text.split(" since ")[0]), ["Claude · Alan Smith @alan.s", "Claude · Alan Smith @asmith", "Claude · You", "Claude · @grace", "This space has no address of its own, so Claude and ChatGPT can't reach it."]);
    assert.deepEqual(northwind.ends, ["Disconnect Claude for Alan Smith @alan.s", "Disconnect Claude for Alan Smith @asmith", "Disconnect Claude", "Disconnect Claude for @grace"]);
    assert.deepEqual(lab.rows, ["This space runs an older P99. Its Owner has to update it first."]);
    await page.locator('[data-end="northwind/4"]').click();
    assert.match(await page.locator('[data-conn="northwind/4"][role=alert]').innerText(), /^Disconnect Claude for Alan Smith @asmith\?/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the one address is there to copy, with the steps for each, from a small phone to a desktop, light and dark", async () => {
  for (const look of ["light", "dark"]) for (const size of [{ width: 1440, height: 1000 }, { width: 1032, height: 1376, phone: true }, { width: 390, height: 844, phone: true }, { width: 360, height: 740, phone: true }]) {
    const { ctx, page, errors } = await settings({ ...size, look });
    const shot = async (name) => {
      if (!process.env.CONN_SHOTS) return;
      await page.setViewportSize({ width: size.width, height: 2600 });
      await until(page, (r) => !r.querySelector(".toast"));
      await page.waitForTimeout(400);
      await page.locator(".section:has(.conns)").screenshot({ path: `${process.env.CONN_SHOTS}/web-${look}-${size.width}-${name}.png` });
      await page.setViewportSize({ width: size.width, height: size.height });
    };
    const fits = async () => {
      const wide = await inBoard(page, (r) => { const p = r.querySelector('.page[data-view="me"]'); const all = r.querySelector(".conns").getBoundingClientRect().right; return [p.scrollWidth - p.clientWidth, ...[...r.querySelectorAll(".conns *")].map((e) => Math.round(e.getBoundingClientRect().right - all))].reduce((a, b) => Math.max(a, b)); });
      assert.ok(wide <= 0, `nothing runs off the side at ${size.width}: ${wide}`);
    };
    try {
      await fits();
      await shot("list");
      assert.equal(await page.locator('[data-ways="p99"] .connaddr code').innerText(), "https://p99.example.com/mcp");
      const ways = [];
      for (const client of ["Claude", "ChatGPT", "Claude Code"]) {
        await page.locator(`[data-how="p99/${client}"]`).click();
        assert.equal(await page.locator(".connhow").count(), 1, "one is open at a time");
        ways.push([await page.locator(".connhow").getAttribute("data-way"), await page.locator(".connhow li").count()]);
      }
      assert.deepEqual(ways, [["Claude", 3], ["ChatGPT", 3], ["Claude Code", 2]]);
      await page.locator('[data-ways="p99"] .connaddr [data-copy]').click();
      await page.locator(".connhow [data-copy]").click();
      assert.deepEqual(await page.evaluate(() => window.__copied), ["https://p99.example.com/mcp", "claude mcp add --transport http p99 https://p99.example.com/mcp"]);
      await page.locator('[data-choose="p99/4"]').click();
      await page.locator('[data-end="p99/5"]').click();
      const lines = await inBoard(page, (r) => [...r.querySelectorAll(".connplace")].map((e) => [Math.round(e.getBoundingClientRect().left), Math.round(e.querySelector(".sbadge").getBoundingClientRect().left)]));
      assert.ok(lines.length > 1 && lines.every(([line, badge]) => line === badge), `each line starts at its badge at ${size.width}: ${lines}`);
      const plain = await inBoard(page, (r) => { const left = (e) => { const range = document.createRange(); range.selectNodeContents(e); return Math.round(range.getBoundingClientRect().left); }; const [keys, open] = r.querySelectorAll(".actions .btn"); return { inks: [getComputedStyle(keys).color, getComputedStyle(open).color], tag: open.tagName, ver: r.querySelector(".ver") && left(r.querySelector(".ver")), help: left(r.querySelector("#sign-out-help")) }; });
      assert.deepEqual([plain.tag, plain.inks[0] === plain.inks[1], plain.ver === plain.help], ["A", true, true], JSON.stringify(plain));
      await fits();
      await shot("open");
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("a space's name over other people's connections is whole on a small phone with double-size text", async () => {
  for (const [width, font, look] of [[1440, 16, "light"], [360, 16, "light"], [360, 32, "dark"]]) {
    const { ctx, page, errors } = await settings({ width, height: 900, look, ...(width < 600 ? { phone: true } : {}) });
    try {
      const cdp = await ctx.newCDPSession(page);
      await cdp.send("Page.enable");
      await cdp.send("Page.setFontSizes", { fontSizes: { standard: font, fixed: 13 } });
      await until(page, (r) => r.querySelector('[data-conns="northwind"] .connhead'));
      await page.waitForTimeout(300);
      const seen = await inBoard(page, (r) => {
        const head = r.querySelector('[data-conns="northwind"] .connhead');
        const name = head.querySelector("b"), note = head.querySelector(".small");
        const box = (e) => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; };
        return { text: name.textContent, cut: name.scrollWidth > name.clientWidth || name.scrollHeight > name.clientHeight + 1, name: box(name), note: box(note), head: box(head) };
      });
      assert.equal(seen.text, "Northwind");
      assert.equal(seen.cut, false, `${width} at ${font}`);
      for (const part of [seen.name, seen.note]) assert.ok(part[0] >= seen.head[0] && part[2] <= seen.head[2] + 0.5 && part[1] >= seen.head[1] && part[3] <= seen.head[3] + 0.5, JSON.stringify(seen));
      assert.ok(seen.name[2] <= seen.note[0] || seen.name[3] <= seen.note[1] + 0.5, "the two never overlap");
      const cut = await inBoard(page, (r) => [...r.querySelectorAll('.srow.conn .grow > *')].filter((e) => e.scrollWidth > e.clientWidth + 1 && e.clientWidth).map((e) => e.textContent));
      assert.deepEqual(cut, [], "no name in a row is cut");
      if (process.env.CONN_SHOTS) await page.setViewportSize({ width, height: 2400 }).then(() => page.waitForTimeout(300)).then(() => page.locator('[data-conns="northwind"]')).then((l) => l.screenshot({ path: `${process.env.CONN_SHOTS}/web-others-${width}-${font}.png` }));
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("an answer that lands draws the connections alone: what is focused elsewhere in Settings, or on a row, keeps its focus", async () => {
  const { ctx, page, errors } = await settings();
  try {
    const active = () => inBoard(page, (r) => r.activeElement?.dataset.end || r.activeElement?.dataset.turn || r.activeElement?.dataset.space || "");
    await inBoard(page, (r) => r.querySelector('.srow[data-movable]').focus());
    const row = await active();
    assert.ok(row);
    await inBoard(page, (r) => { r.querySelector('[data-end="northwind/9"]').click(); r.querySelector('.srow[data-movable]').focus(); r.querySelector('[data-sure="end"]').click(); });
    await until(page, (r) => !r.querySelector('[data-conn="northwind/9"]'));
    await page.waitForTimeout(300);
    assert.equal(await active(), row, "the space's row still has the focus");
    await page.locator('[data-end="p99/5"]').click();
    await page.locator('[data-conn="p99/5"] [data-sure="cancel"]').click();
    await page.waitForTimeout(300);
    assert.equal(await active(), "p99/5");
    await page.locator('[data-choose="p99/4"]').click();
    await page.locator('[data-turn="p99/4/lab"]').click();
    await until(page, (r) => r.querySelector('[data-conn="p99/4"] [data-place="lab"][data-on]'));
    assert.equal(await active(), "p99/4/lab");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the shared board out of reach says so once, and Try again reads it", async () => {
  const { ctx, page, errors, said } = await settings();
  try {
    said.fail = [503, "P99 is busy."];
    await page.locator('[data-end="p99/5"]').click();
    await page.locator('[data-conn="p99/5"] [data-sure="end"]').click();
    await until(page, (r) => r.querySelector('[data-conns="p99"] [data-turn="again"]'));
    assert.match((await shown(page)).p99.rows[0], /^Couldn't read your connections\. P99 is busy\./);
    assert.match((await shown(page)).northwind.rows[1], /^Claude · You/, "the space still says what it knows");
    assert.equal(await page.locator('[data-ways="p99"] .connaddr code').innerText(), "https://p99.example.com/mcp");
    said.fail = null;
    await page.locator('[data-turn="again"]').click();
    await until(page, (r) => r.querySelector('[data-conn="p99/5"]') && !r.querySelector('[data-conn="northwind/7"]'));
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Settings has one Agents section with the connector's steps and connections last in it, and says what Sign out ends", async () => {
  const { ctx, page, errors } = await settings();
  try {
    const seen = await inBoard(page, (r) => {
      const section = r.querySelector(".conns").closest(".section");
      const out = [...r.querySelectorAll(".actions .btn")].find((b) => b.textContent === "Sign out");
      return {
        label: section.querySelector(".lbl").textContent,
        parts: [...section.children].map((e) => e.className.split(" ")[0]),
        intro: section.querySelector(".conns").firstElementChild.innerText,
        labels: [...r.querySelectorAll(".section > .lbl")].map((e) => e.textContent),
        out: r.getElementById(out.getAttribute("aria-describedby")).textContent,
        said: r.querySelector(".page").innerText,
      };
    });
    assert.equal(seen.label, "Agents");
    assert.deepEqual(seen.parts, ["lbl", "list"]);
    assert.match(seen.intro, /^Use P99 in Claude and ChatGPT/);
    assert.equal(seen.labels.filter((x) => x === "Agents").length, 1);
    assert.ok(!seen.labels.includes("Connections") && !seen.labels.includes("Claude"));
    assert.equal(seen.out, "Sign out ends your sign-in in this browser only. Your spaces, keys and other devices stay as they are.");
    assert.doesNotMatch(seen.said, /not signed in/i);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a space's own board lists who is connected there, with the one address, and sends the person to their board for the spaces", async () => {
  const { page, context } = await stage(browser, { width: 1200, height: 900 });
  try {
    const asked = [];
    await page.route("**/_p99/api/connections**", (route) => {
      asked.push([route.request().method(), new URL(route.request().url()).pathname]);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(asked.length === 1 ? held().northwind : { id: 7, ended: true, everyone: false, connect: ONE, connections: [] }) });
    });
    await page.evaluate(() => [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot?.querySelector(".me-row, .cog, [data-go=me]")).find(Boolean).click());
    await page.waitForSelector('[data-conns="here"] [data-end="here/7"]');
    assert.equal(await page.locator('[data-ways="p99"] .connaddr code').innerText(), "https://p99.example.com/mcp");
    assert.equal(await page.locator('[data-conns="here"] a').getAttribute("href"), "https://p99.example.com/");
    const [ink, open] = await page.evaluate(() => { const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".conns")); return [getComputedStyle(r.querySelector('[data-end="here/7"]').closest(".conn").querySelector("b, .strong, .el") || r.querySelector(".p99-board")).color, getComputedStyle(r.querySelector('[data-conns="here"] a')).color]; });
    assert.equal(open, ink, "Open it is in the page's ink");
    assert.equal(await page.locator("[data-choose]").count(), 0);
    assert.equal(await page.locator(".connhow").count(), 0, "the steps start closed");
    await page.locator('[data-end="here/7"]').dispatchEvent("click");
    await page.locator('[data-conn="here/7"] [data-sure="end"]').dispatchEvent("click");
    await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => /You are not connected through/.test(x.shadowRoot?.querySelector(".conns")?.innerText || "")));
    assert.deepEqual(asked, [["GET", "/_p99/api/connections"], ["POST", "/_p99/api/connections/7/end"], ["GET", "/_p99/api/connections"]]);
  } finally {
    await context.close();
  }
});

test("against the real shared board and two real spaces, Settings lists, adds, takes off and ends", async () => {
  let b = null;
  const link = { fetch: (request) => b.raw(new URL(request.url).pathname, { method: request.method, headers: request.headers, body: request.body, duplex: "half" }) };
  const worlds = [];
  for (const s of [SPACES[0], SPACES[1]]) {
    const key = randomBytes(24).toString("hex");
    const w = await world({ handle: s.handle, name: s.name, host: new URL(s.url).host, more: { DOOR: BOARD, PROFILES_LINK: "self", LINK_KEY: key, LINK: link }, people: { ada: { name: "Ada Lovelace", grant: { space: true }, role: "owner" }, grace: { name: "Grace Hopper", grant: { space: true }, role: "editor" } } });
    worlds.push({ w, space: { handle: s.handle, name: s.name, host: new URL(s.url).host, url: s.url, key, serve: (request) => w.send(request) } });
  }
  b = await board({ linked: worlds.map((x) => x.space) });
  const ask = (at, method, path, body, who = "ada") => worlds[at].w.signed(method, "/_p99/v1" + path, { ...(body ? { body } : {}), actor: { email: mail(who), name: who } });
  const grant = async (at, who) => ({ space: SPACES[at].handle, grant: (await ask(at, "POST", "/connections/grant", { client: "claude" }, who)).json.grant });
  await b.visit({ client: "claude" }).connect("ada", [await grant(0, "ada")]);
  await b.visit({ client: "claude" }).connect("grace", [await grant(0, "grace")]);
  const { ctx, page, errors } = await openSpaces(browser, { width: 1200, height: 1000, count: 2 });
  try {
    const cors = { "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept" };
    const pass = async (route, run) => {
      const req = route.request();
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers: cors });
      const done = await run(req.method(), new URL(req.url()).pathname, req.postData() ? JSON.parse(req.postData()) : undefined);
      return route.fulfill({ status: done.status, contentType: "application/json", headers: cors, body: JSON.stringify(done.json) });
    };
    await page.route("**/id/api/connections**", (route) => pass(route, (method, path, body) => b.api(method, path.slice("/id/api".length), "ada", body)));
    for (const at of [0, 1]) await page.route(SPACES[at].url + "api/connections**", (route) => pass(route, (method, path, body) => ask(at, method, path.slice("/_p99/api".length), body)));
    await inBoard(page, (r) => r.querySelector(".rail .lookbar .cog").click());
    await until(page, (r) => r.querySelector('[data-conns="northwind"]') && r.querySelector("[data-choose]"));
    const rows = await shown(page);
    assert.match(rows.p99.rows.join("|"), /^Claude since \w{3} \d+ · \S.* Northwind$/);
    assert.match(rows.northwind.rows.join("|"), /^Claude · Grace Hopper(?: @\S+)? since/);
    assert.equal(await page.locator('[data-ways="p99"] .connaddr code').innerText(), BOARD + "/mcp");
    const live = () => b.rows().filter((x) => !x.ended_at).length;
    assert.equal(live(), 2);
    await page.locator("[data-choose]").click();
    await page.locator('[data-place="lab"] [data-turn]').click();
    await until(page, (r) => r.querySelector('[data-place="lab"][data-on]'));
    assert.equal(live(), 3);
    await page.locator('[data-place="northwind"] [data-turn]').click();
    await until(page, (r) => r.querySelector('[data-place="northwind"]:not([data-on])'));
    assert.equal(live(), 2);
    await page.locator('[data-place="lab"] [data-turn]').click();
    await page.locator('[data-conns="p99"] [data-sure="end"]').click();
    await until(page, (r) => /Nothing is connected yet/.test(r.querySelector('[data-conns="p99"]').innerText));
    assert.equal(live(), 1, "someone else's stays");
    await page.locator('[data-conns="northwind"] [data-end]').click();
    await page.locator('[data-conns="northwind"] [data-sure="end"]').click();
    await until(page, (r) => !r.querySelector('[data-conns="northwind"]'));
    assert.deepEqual(worlds.map(({ w }) => w.connections().filter((x) => x.started_at && !x.ended_at).length), [0, 0]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("the app's sample shows the steps the shared board gives", () => {
  const sample = JSON.parse(readFileSync(new URL("../../core/demo/sample.json", import.meta.url), "utf8"));
  assert.deepEqual(sample.connections.connect, ONE);
});

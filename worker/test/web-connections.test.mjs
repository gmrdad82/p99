import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { launch, stage } from "./sheet-stage.mjs";
import { SPACES, inBoard, openSpaces } from "./spaces-stage.mjs";
import { webAsText } from "./web-text.mjs";

webAsText();
const { connectHelp } = await import("../src/connector-auth.js");

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const AT = (daysAgo) => new Date(Date.now() - daysAgo * 864e5).toISOString();
const row = (id, client, name, more = {}) => ({ id, client, via: client === "ChatGPT" ? "chatgpt" : null, person: { name, username: null }, yours: name === "Ada Lovelace", started_at: AT(12), last_used_at: AT(0.1), ended_at: null, ...more });
const help = (s) => connectHelp({ handle: s.handle, title: `P99 ${s.name}`, resource: s.url + "mcp" });

function held() {
  return {
    northwind: { everyone: true, connect: help(SPACES[0]), connections: [row(9, "ChatGPT", "<b>Grace</b> Hopper"), row(7, "Claude", "Ada Lovelace", { last_used_at: null }), row(2, "Claude", "Alan Turing", { ended_at: AT(3), ended_by: "old_token" })] },
    lab: { everyone: false, connect: null, connections: [] },
  };
}

async function settings(size = { width: 1440, height: 1000 }, more = {}) {
  const world = { ...held(), ...more };
  const asked = [];
  const stage = await openSpaces(browser, {
    ...size,
    init: () => { window.__copied = []; Object.defineProperty(navigator, "clipboard", { value: { writeText: (x) => { window.__copied.push(x); return Promise.resolve(); } } }); },
    reply: (space, method, path) => {
      if (!path.startsWith("/connections")) return null;
      asked.push([space.handle, method, path]);
      const mine = world[space.handle];
      if (!mine) return {};
      const end = /^\/connections\/(\d+)\/end$/.exec(path);
      if (!end) return mine;
      mine.connections = mine.connections.filter((c) => c.id !== Number(end[1]));
      return { id: Number(end[1]), ended: true };
    },
  });
  assert.deepEqual(asked, [], "the board alone asks for no connections");
  await inBoard(stage.page, (r) => (r.querySelector(".rail .lookbar .cog") || r.querySelector(".tabs [data-go=me]")).click());
  await stage.page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".connspace [data-how]").length === 2);
  return { ...stage, asked };
}

const shown = (page) => inBoard(page, (r) => [...r.querySelectorAll(".connspace")].map((s) => [s.dataset.conns, [...s.querySelectorAll(".conn .grow, .connsaid")].map((e) => e.innerText.replace(/\s+/g, " ")), [...s.querySelectorAll("[data-end]")].map((b) => b.getAttribute("aria-label"))]));

test("Settings lists the connections of each space, asked from that space alone; Cancel sends nothing and Disconnect ends the one that was named", async () => {
  const { ctx, page, errors, asked } = await settings();
  try {
    assert.deepEqual(asked.slice().sort(), [["docs", "GET", "/connections"], ["lab", "GET", "/connections"], ["northwind", "GET", "/connections"]]);
    const rows = Object.fromEntries((await shown(page)).map(([space, ...rest]) => [space, rest]));
    assert.match(rows.northwind[0][0], /^ChatGPT · <b>Grace<\/b> Hopper since \w{3} \d+ · used 2h ago$/);
    assert.match(rows.northwind[0][1], /^Claude · You since \w{3} \d+ · not used yet$/);
    assert.match(rows.northwind[0][2], /^Claude · Alan Turing Ended \w{3} \d+\. An old sign-in was used again/);
    assert.deepEqual(rows.northwind[1], ["Disconnect ChatGPT for <b>Grace</b> Hopper", "Disconnect Claude"], "an ended one has no button");
    assert.deepEqual(rows.lab, [["You are not connected through Claude or ChatGPT."], []]);
    assert.deepEqual(rows.docs, [["This space runs an older P99. Its Owner has to update it first."], []]);
    asked.length = 0;
    await page.locator('[data-end="northwind/9"]').click();
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.activeElement?.dataset.sure === "cancel");
    await page.keyboard.press("Enter");
    await page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.activeElement?.dataset.end === "northwind/9");
    assert.deepEqual(asked, []);
    await page.locator('[data-end="northwind/9"]').click();
    await page.locator('[data-conn="northwind/9"] [data-sure="end"]').click();
    await page.waitForFunction(() => { const r = document.querySelector("p99-root.app-board").shadowRoot; return !r.querySelector('[data-conn="northwind/9"]') && r.querySelector('[data-conn="northwind/7"]'); });
    assert.deepEqual(asked, [["northwind", "POST", "/connections/9/end"], ["northwind", "GET", "/connections"]]);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("two people of the same name are told apart by their username, in the row, on the button and in the question", async () => {
  const alan = (id, username) => row(id, "Claude", "Alan Smith", { person: { name: "Alan Smith", username } });
  const { ctx, page, errors } = await settings(undefined, { northwind: { everyone: true, connect: null, connections: [alan(5, "alan.s"), alan(4, "asmith"), row(3, "Claude", "Ada Lovelace", { person: { name: "Ada Lovelace", username: "ada" } }), row(2, "Claude", "", { person: { name: "", username: "grace" } })] } });
  try {
    const [, rows, buttons] = (await shown(page)).find(([space]) => space === "northwind");
    assert.deepEqual(rows.map((text) => text.split(" since ")[0]), ["Claude · Alan Smith @alan.s", "Claude · Alan Smith @asmith", "Claude · You", "Claude · @grace"]);
    assert.deepEqual(buttons, ["Disconnect Claude for Alan Smith @alan.s", "Disconnect Claude for Alan Smith @asmith", "Disconnect Claude", "Disconnect Claude for @grace"]);
    await page.locator('[data-end="northwind/4"]').click();
    assert.match(await page.locator('[data-conn="northwind/4"][role=alert]').innerText(), /^Disconnect Claude for Alan Smith @asmith\?/);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("Connect to Claude or ChatGPT opens the space's own address to copy and the steps for each, on a wide window and a phone", async () => {
  for (const size of [{ width: 1440, height: 1000 }, { width: 390, height: 844, phone: true }]) {
    const { ctx, page, errors } = await settings(size);
    try {
      await page.locator('[data-how="northwind"]').click();
      await page.waitForSelector('[data-conns="northwind"] .connhow');
      const ways = await inBoard(page, (r) => [...r.querySelectorAll('[data-conns="northwind"] .connhow section')].map((s) => [s.dataset.way, s.querySelectorAll("li").length]));
      assert.deepEqual(ways, [["Claude", 3], ["Claude Code", 2], ["ChatGPT", 3]]);
      await page.locator('[data-conns="northwind"] [data-copy]').first().click();
      assert.deepEqual(await page.evaluate(() => window.__copied), ["https://99.example.com/_p99/mcp"]);
      const wide = await inBoard(page, (r) => { const p = r.querySelector('.page[data-view="me"]'); return p.scrollWidth - p.clientWidth; });
      assert.ok(wide <= 0, `nothing runs off the side at ${size.width}: ${wide}`);
      await page.locator('[data-how="lab"]').click();
      await page.waitForFunction(() => /has no address of its own/.test(document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-conns="lab"]').innerText));
      assert.equal(await inBoard(page, (r) => r.querySelectorAll(".connhow").length), 0, "one help is open at a time");
      if (process.env.CONN_SHOTS) {
        await page.locator('[data-how="northwind"]').click();
        await page.waitForSelector(".connhow");
        await inBoard(page, (r) => r.querySelector(".conns").scrollIntoView());
        await page.waitForTimeout(400);
        await page.screenshot({ path: `${process.env.CONN_SHOTS}/web-${size.width}.png` });
      }
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

test("an answer that lands draws the connections alone: what is focused elsewhere in Settings, or on a row, keeps its focus", async () => {
  const { ctx, page, errors } = await settings();
  try {
    const active = () => inBoard(page, (r) => r.activeElement?.dataset.end || r.activeElement?.dataset.space || "");
    await inBoard(page, (r) => r.querySelector('.srow[data-movable]').focus());
    const row = await active();
    assert.ok(row);
    await inBoard(page, (r) => { r.querySelector('[data-end="northwind/9"]').click(); r.querySelector('.srow[data-movable]').focus(); r.querySelector('[data-sure="end"]').click(); });
    await page.waitForFunction(() => !document.querySelector("p99-root.app-board").shadowRoot.querySelector('[data-conn="northwind/9"]'));
    await page.waitForTimeout(300);
    assert.equal(await active(), row, "the space's row still has the focus");
    await page.locator('[data-end="northwind/7"]').click();
    await page.locator('[data-conn="northwind/7"] [data-sure="cancel"]').click();
    await page.waitForTimeout(300);
    assert.equal(await active(), "northwind/7");
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

test("a space's own board lists its connections with no space heading, over its own API", async () => {
  const { page, context } = await stage(browser, { width: 1200, height: 900 });
  try {
    const asked = [];
    await page.route("**/_p99/api/connections**", (route) => {
      asked.push([route.request().method(), new URL(route.request().url()).pathname]);
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(asked.length === 1 ? held().northwind : { id: 7, ended: true, everyone: false, connect: null, connections: [] }) });
    });
    await page.evaluate(() => [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot?.querySelector(".me-row, .cog, [data-go=me]")).find(Boolean).click());
    await page.waitForSelector('[data-conns="here"] [data-end="here/7"]');
    assert.equal(await page.locator(".connhead").count(), 0);
    assert.equal(await page.locator(".connhow").count(), 0, "the help starts closed");
    await page.locator('[data-end="here/7"]').dispatchEvent("click");
    await page.locator('[data-conn="here/7"] [data-sure="end"]').dispatchEvent("click");
    await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => /You are not connected through/.test(x.shadowRoot?.querySelector(".conns")?.innerText || "")));
    assert.deepEqual(asked, [["GET", "/_p99/api/connections"], ["POST", "/_p99/api/connections/7/end"], ["GET", "/_p99/api/connections"]]);
  } finally {
    await context.close();
  }
});

test("Settings has one Agents section with the connections last in it, and says what Sign out ends", async () => {
  const { ctx, page, errors } = await settings();
  try {
    const seen = await inBoard(page, (r) => {
      const section = r.querySelector(".conns").closest(".section");
      const out = [...r.querySelectorAll(".actions .btn")].find((b) => b.textContent === "Sign out");
      return {
        label: section.querySelector(".lbl").textContent,
        parts: [...section.children].map((e) => e.className.split(" ")[0]),
        sub: section.querySelector("h3").textContent,
        labels: [...r.querySelectorAll(".section > .lbl")].map((e) => e.textContent),
        out: r.getElementById(out.getAttribute("aria-describedby")).textContent,
        said: r.querySelector(".page").innerText,
      };
    });
    assert.deepEqual([seen.label, seen.sub], ["Agents", "Connections"]);
    assert.deepEqual(seen.parts, ["lbl", "sublbl", "list", "shelp"]);
    assert.ok(!seen.labels.includes("Connections") && !seen.labels.includes("Claude"));
    assert.equal(seen.out, "Sign out ends your sign-in in this browser only. Your spaces, keys and other devices stay as they are.");
    assert.doesNotMatch(seen.said, /not signed in/i);
    assert.deepEqual(errors, []);
  } finally {
    await ctx.close();
  }
});

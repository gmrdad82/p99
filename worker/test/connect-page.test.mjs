import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BOARD, board, mail, standIn } from "./connector-board.mjs";
import { world } from "./connector-world.mjs";
import { launch } from "./sheet-stage.mjs";

const { shiftClock } = await import("../src/clock.js");

const SHOTS = process.env.CONNECT_SHOTS ? fileURLToPath(new URL("../../tmp/connect-shots/", import.meta.url)) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const CORS = { "access-control-allow-origin": BOARD, "access-control-allow-headers": "authorization, content-type, x-p99-app", "access-control-allow-methods": "GET, POST" };
const CODES = { shop: "shop-code-1", lab: "lab-code-1" };
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

async function textOf(ctx, page, font) {
  if (font === 16) return;
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Page.enable");
  await cdp.send("Page.setFontSizes", { fontSizes: { standard: font, fixed: Math.round(font * 0.8) } });
}

const spilled = (page) => page.evaluate(() => {
  const card = document.querySelector(".way-card").getBoundingClientRect();
  return [...document.querySelectorAll(".way-card *")].filter((e) => e.checkVisibility() && !e.closest(".way-six, .app-digits") && e.getBoundingClientRect().right > card.right + 0.5).map((e) => e.className || e.tagName);
});
const broken = (page) => page.evaluate(() => [...document.querySelectorAll(".way-card button, .way-card a.button")].filter((e) => e.checkVisibility() && !e.classList.contains("app-eye")).flatMap((e) => {
  const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
  const cut = [];
  for (let node = walk.nextNode(); node; node = walk.nextNode()) for (const word of node.data.matchAll(/\S+/g)) {
    const range = document.createRange();
    range.setStart(node, word.index);
    range.setEnd(node, word.index + word[0].length);
    if (new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size > 1) cut.push(word[0]);
  }
  return cut;
}));

async function opened({ who = "ada", door = true, joined = ["example"], size = { width: 1100, height: 1000 }, scheme = "light", client = "claude", names = {}, font = 16, prepare = () => {} } = {}) {
  const example = standIn({ handle: "example", name: names.example ?? "Example" });
  const shop = standIn({ handle: "shop", name: names.shop ?? "Shop" });
  const lab = standIn({ handle: "lab", name: names.lab ?? "Lab" });
  const spaces = [example, shop, lab];
  const mails = [];
  const b = await board({ own: [example], linked: [shop, lab], more: { RESEND_API_KEY: "made-up", MAIL_FROM: "P99 <p99@example.org>", RESEND: { fetch: async (request) => { mails.push(await request.json()); return Response.json({ id: "1" }); } } } });
  for (const space of spaces) space.role = { example: "owner", shop: "viewer", lab: "editor" }[space.handle];
  await prepare({ b, example, shop, lab });
  const v = b.visit({ client });
  const page0 = await v.open();
  assert.equal(page0.status, 200);
  const ctx = await browser.newContext({ viewport: size, colorScheme: scheme, reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await textOf(ctx, page, font);
  const errors = [];
  const asked = [];
  let went = null;
  page.on("pageerror", (error) => errors.push(String(error)));
  page.on("console", (line) => { if (/Content Security|Refused to/i.test(line.text())) errors.push(line.text()); });
  const session = (space) => `session-of-${space.handle}`;
  await ctx.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const fulfil = (status, body, headers = {}) => route.fulfill({ status, contentType: "application/json", headers: { ...CORS, ...headers }, body: JSON.stringify(body) });
    if (url.origin === BOARD) {
      const response = await b.raw(url.pathname + url.search, { method: request.method(), headers: request.headers(), body: request.postData() ?? undefined });
      return route.fulfill({ status: response.status, headers: Object.fromEntries(response.headers), body: Buffer.from(await response.arrayBuffer()) });
    }
    const space = spaces.find((one) => one.host === url.host);
    if (!space) {
      went = url;
      return route.fulfill({ status: 200, contentType: "text/html", body: "<title>There</title>" });
    }
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: CORS });
    asked.push([space.handle, request.method(), url.pathname, request.headers().authorization ?? null, request.postData()]);
    if (space.web === "down") return route.abort();
    const body = request.postData() ? JSON.parse(request.postData()) : {};
    if (url.pathname === "/_p99/app/session") {
      if (body.code !== CODES[space.handle]) return fulfil(401, { error: "that code is wrong" });
      if (space.handle === "lab" && body.totp !== "123456") return fulfil(401, { error: body.totp ? "that authenticator code is wrong" : "enter the authenticator code" });
      return fulfil(200, { token: session(space), email: mail(who), name: "Ada Lovelace", role: space.role });
    }
    if (request.headers().authorization !== `Bearer ${session(space)}`) return fulfil(401, { error: "sign in" });
    if (url.pathname === "/_p99/api/me") return fulfil(200, { username: who, name: "Ada Lovelace", email: mail(who), role: space.role });
    if (url.pathname === "/_p99/api/space") return fulfil(200, { space: { slug: space.handle, name: space.name, icon: space.logo ? "/_p99/api/icons/space?v=1" : null }, projects: [] });
    if (url.pathname === "/_p99/api/icons/space" && space.logo) return route.fulfill({ status: 200, contentType: "image/png", headers: CORS, body: space.logo });
    if (url.pathname === "/_p99/api/connections/grant") return space.refuses ? fulfil(space.refuses[0], { error: space.refuses[1] }) : fulfil(200, { grant: space.grant(who, body.client), until: "" });
    return fulfil(404, { error: "no such route" });
  });
  await page.addInitScript(({ BOARD, store }) => {
    if (location.origin === BOARD && !sessionStorage.seeded) {
      sessionStorage.seeded = "1";
      for (const [name, value] of Object.entries(store)) localStorage.setItem(name, value);
    }
  }, { BOARD, store: { ...(door ? { "p99:door": JSON.stringify({ token: b.sessions[who], email: mail(who) }) } : {}), ...Object.fromEntries(spaces.filter((s) => joined.includes(s.handle)).map((s) => [`p99:door:${s.handle}`, JSON.stringify({ t: session(s), o: `https://${s.host}` })])) } });
  const query = new URLSearchParams({ response_type: "code", client_id: v.id, redirect_uri: v.address, code_challenge: v.challenge, code_challenge_method: "S256", resource: `${BOARD}/mcp`, state: "a-state", scope: "cards" });
  await page.goto(`${BOARD}/connect/authorize?${query}`);
  const at = (screen) => page.waitForSelector(`#connect[data-screen="${screen}"]`);
  const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}${name}.png`, fullPage: true }); };
  const wide = () => page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  const small = () => page.evaluate(() => [...document.querySelectorAll("button, a.button, .way-space > label")].filter((e) => e.offsetParent && !e.classList.contains("app-eye") && e.getBoundingClientRect().height < 39.5).map((e) => e.textContent));
  const row = (handle) => page.locator(`.way-space[data-handle="${handle}"]`);
  return { b, v, ctx, page, errors, asked, mails, spaces, example, shop, lab, at, shot, wide, small, row, went: () => went };
}

test("someone signed in ticks spaces, opens one with its code and authenticator, and goes back with a code that works", async () => {
  const w = await opened();
  const { page } = w;
  try {
    await w.at("choose");
    assert.equal(await page.title(), "Claude wants to connect to P99");
    assert.deepEqual(await page.locator(".way-head img, .way-head [role=img]").evaluateAll((all) => all.map((e) => e.alt || e.getAttribute("aria-label"))), ["P99", "Claude"]);
    await w.row("example").getByText("Owner").waitFor();
    assert.deepEqual(await page.locator(".way-space input[type=checkbox]").evaluateAll((all) => all.map((e) => [e.value, e.checked, e.disabled])), [["example", true, false], ["lab", false, true], ["shop", false, true]]);
    await w.shot("choose-wide-light");
    await w.row("lab").getByRole("button", { name: "Enter its code" }).click();
    await w.row("lab").locator("input[name=code]").fill(CODES.lab);
    await w.row("lab").getByRole("button", { name: "Open Lab" }).click();
    await w.row("lab").locator(".app-digit").first().waitFor();
    await w.shot("join-wide-light");
    await page.keyboard.type("123456");
    await w.row("lab").getByText("Editor").waitFor();
    assert.equal(await w.row("lab").locator("input[type=checkbox]").isChecked(), true);
    await page.getByRole("button", { name: "Allow" }).click();
    await page.waitForURL(/^https:\/\/claude\.ai\/api\/mcp\/auth_callback\?/);
    const to = w.went();
    assert.deepEqual([to.searchParams.get("state"), to.searchParams.get("iss")], ["a-state", BOARD]);
    w.v.code = to.searchParams.get("code");
    assert.equal((await w.v.exchange()).status, 200);
    assert.deepEqual((await w.v.use("list_cards")).value.spaces.map((s) => s.space).sort(), ["example", "lab"]);
    const sent = w.asked.filter(([, , path]) => path.endsWith("/grant"));
    assert.deepEqual(sent.map(([space, , , , body]) => [space, body]).sort(), [["example", '{"client":"claude"}'], ["lab", '{"client":"claude"}']]);
    assert.equal(JSON.stringify([...w.example.calls, ...w.lab.calls]).includes("session-of"), false);
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("someone not signed in gets a mailed code, by keyboard alone, and a wrong code is said", async () => {
  const w = await opened({ door: false, joined: [], size: { width: 360, height: 780 }, prepare: ({ b }) => { b.db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(mail("ada"), new Date().toISOString()); } });
  const { page } = w;
  try {
    await w.at("signin");
    await w.shot("signin-360-light");
    assert.equal(await page.evaluate(() => document.activeElement.name), "email");
    await page.keyboard.press("Enter");
    await page.getByRole("alert").getByText("Enter your e-mail.").waitFor();
    await page.keyboard.type(mail("ada"));
    await page.keyboard.press("Enter");
    await w.at("code");
    const code = /(\d{6})/.exec(w.mails[0].text)[1];
    await page.keyboard.type(code === "000000" ? "111111" : "000000");
    await page.getByRole("alert").getByText("That code is wrong or expired").waitFor();
    await w.shot("code-360-light");
    assert.equal(await w.wide(), 0);
    await page.keyboard.type(code);
    await w.at("choose");
    assert.deepEqual(await w.small(), []);
    assert.equal(await w.wide(), 0);
    await w.shot("choose-360-light");
    await page.getByRole("button", { name: "Allow" }).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("alert").getByText("Tick at least one space.").waitFor();
    assert.equal(w.b.connections().length, 0);
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("someone whose e-mail strangers used up signs in with the longer code, and their browser is known from then on", async () => {
  for (const [width, font, scheme] of [[1100, 16, "light"], [360, 32, "dark"]]) {
    const hour = 60 * 60 * 1000;
    const fresh = hour - (Date.now() % hour) + 60 * 1000;
    const strangers = async ({ b }) => {
      b.db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(mail("ada"), new Date().toISOString());
      for (let i = 0; i < 5; i++) {
        shiftClock(fresh + i * 2 * 60 * 1000);
        await b.send("/id/api/code", { method: "POST", headers: { "cf-connecting-ip": `198.51.100.${i}`, "content-type": "application/json" }, body: JSON.stringify({ email: mail("ada") }) });
      }
      shiftClock(fresh + 12 * 60 * 1000);
    };
    const w = await opened({ door: false, joined: ["example"], size: { width, height: 780 }, font, scheme, prepare: strangers });
    const { page } = w;
    try {
      await w.at("signin");
      await page.keyboard.type(mail("ada"));
      await page.keyboard.press("Enter");
      await w.at("code");
      assert.equal(w.mails.at(-1).subject, "Your longer P99 sign-in code");
      const long = /[0-9A-Z]{4}(?:-[0-9A-Z]{4}){3}/.exec(w.mails.at(-1).text)[0];
      await w.shot(`longer-asked-${width}-${scheme}`);
      await page.getByRole("button", { name: "I have a longer code" }).click();
      const field = page.getByLabel("Longer code");
      assert.equal(await field.evaluate((e) => e === document.activeElement), true);
      await field.fill(long.slice(0, 9));
      await page.keyboard.press("Enter");
      await page.getByRole("alert").getByText("16 letters and digits").waitFor();
      await field.fill("7K2M-9QXR-T4VW-3HBZ");
      await w.shot(`longer-${width}-${scheme}`);
      assert.deepEqual([await w.wide(), await spilled(page), await broken(page), await w.small()], [0, [], [], []], `${width} at ${font}`);
      if (font === 16) assert.equal(await field.evaluate((e) => e.scrollWidth <= e.clientWidth), true, "the whole code shows");
      await page.keyboard.press("Enter");
      await page.getByRole("alert").getByText("That code is wrong or expired").waitFor();
      await page.getByRole("button", { name: "I have a 6‑digit code" }).click();
      await page.locator(".app-digit").first().waitFor();
      await page.getByRole("button", { name: "I have a longer code" }).click();
      await field.fill(long.toLowerCase().replaceAll("-", " "));
      await page.keyboard.press("Enter");
      await w.at("choose");
      assert.equal(await page.evaluate(() => localStorage.getItem("p99:device").length), 43);
      assert.equal(w.b.all("SELECT * FROM door_known").length, 1, "the browser's mark went with the code");
      assert.equal(w.b.all("SELECT * FROM door_mailed").length, 0, "the code is spent, with every other");
      assert.deepEqual(w.errors, []);
    } finally {
      shiftClock(0);
      await w.ctx.close();
    }
  }
});

test("a space that says no or is away is named before going on, and none at all connects nothing", async () => {
  const w = await opened({ joined: ["example", "shop", "lab"], client: "chatgpt", prepare: ({ shop, lab }) => {
    shop.refuses = [403, "your code for P99 Shop has no authenticator; an Owner adds one with p99 invites totp"];
    lab.web = "down";
  } });
  const { page } = w;
  try {
    await w.at("choose");
    assert.equal(await page.title(), "ChatGPT wants to connect to P99");
    await w.row("lab").getByText("Can't be added").waitFor();
    await page.getByRole("button", { name: "Allow" }).click();
    await w.at("over");
    assert.equal(await page.locator("h1").innerText(), "Connected, with a space missing");
    assert.match(await page.locator(".way-missed").innerText(), /Shop: Your code for P99 Shop has no authenticator; an Owner adds one with p99 invites totp\.$/);
    assert.match(await page.locator("#connect").innerText(), /Add it later in P99, Settings, Agents\./);
    await w.shot("missed-wide-light");
    assert.equal(w.went(), null);
    await page.getByRole("link", { name: "Go on to ChatGPT" }).click();
    await page.waitForURL(/^https:\/\/chatgpt\.com\/connector_platform_oauth_redirect\?/);
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
  const no = await opened({ joined: ["shop"], prepare: ({ shop }) => { shop.refuses = [403, "your access to P99 Shop is parked"]; } });
  try {
    await no.at("choose");
    await no.page.getByRole("button", { name: "Allow" }).click();
    await no.page.getByRole("alert").getByText("Nothing was connected.").waitFor();
    assert.equal(no.b.connections().length, 0);
  } finally {
    await no.ctx.close();
  }
});

test("names are text, connections there already can be ended, and it is dark and fits 360 pixels", async () => {
  const w = await opened({ joined: ["example", "shop"], scheme: "dark", size: { width: 360, height: 780 }, names: { shop: "<img src=x onerror=alert(1)>", lab: "A space with a name that is rather long for a phone" }, prepare: async ({ b, example }) => { await b.connect("ada", [example]); } });
  const { page } = w;
  try {
    await w.at("choose");
    await w.row("shop").getByText("<img src=x onerror=alert(1)>").waitFor();
    assert.equal(await page.locator(".way-space img").count(), 0);
    assert.equal(await w.wide(), 0);
    assert.deepEqual(await w.small(), []);
    await w.shot("choose-360-dark");
    const end = page.getByRole("button", { name: /^End the connection of/ });
    await end.click();
    await page.getByText("Ended.").waitFor();
    assert.equal(w.b.connections()[0].ended_by, "person");
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("Cancel goes back with access_denied, and a page past its time or used says so", async () => {
  const w = await opened();
  const { page } = w;
  try {
    await w.at("choose");
    await page.getByRole("button", { name: "Allow" }).waitFor();
    const { request } = await page.evaluate(() => ({ ...document.getElementById("connect").dataset }));
    assert.equal((await w.v.allow("ada", [{ space: "example", grant: w.example.grant("ada") }], { request })).status, 200);
    await page.getByRole("button", { name: "Allow" }).click();
    await w.at("over");
    await page.getByRole("heading", { name: "This page was used already" }).waitFor();
    await w.shot("used-wide-light");
    await page.getByRole("link", { name: "Back to Claude" }).click();
    await page.waitForURL(/error=access_denied/);
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("large text on a small phone keeps every label and word whole, inside the card", async () => {
  for (const [font, width] of [[24, 360], [24, 390], [32, 360], [16, 360]]) {
    const w = await opened({ size: { width, height: 780 }, font, names: { lab: "A space with a name that is rather long for a phone" }, prepare: async ({ b, example }) => { await b.connect("ada", [example]); } });
    const { page } = w;
    try {
      await w.at("choose");
      await w.row("example").getByText("Owner").waitFor();
      await w.shot(`choose-${width}-text${font}`);
      assert.deepEqual([await w.wide(), await spilled(page), await broken(page)], [0, [], []], `${width} at ${font}`);
      assert.equal(await w.row("example").locator(".way-name b").evaluate((e) => Math.round(e.getBoundingClientRect().height / parseFloat(getComputedStyle(e).lineHeight))), 1, "a one-word name is not cut");
      if (font === 16) assert.equal(await page.evaluate(() => { const [a, b] = [...document.querySelectorAll(".way-last > *")].map((e) => Math.round(e.getBoundingClientRect().top)); return a === b; }), true, "Cancel and Allow stand side by side");
    } finally {
      await w.ctx.close();
    }
  }
});

test("a space that is open here shows its own logo, and its letters without one", async () => {
  const w = await opened({ joined: ["example", "lab"], prepare: ({ example }) => { example.logo = readFileSync(new URL("../src/web/art/p99-64.png", import.meta.url)); } });
  try {
    await w.at("choose");
    await w.row("example").locator(".way-badge[data-pic]").waitFor();
    const seen = (handle) => w.row(handle).locator(".way-badge").evaluate((e) => [getComputedStyle(e).backgroundImage.startsWith('url("blob:'), [...e.children].some((x) => x.checkVisibility()), e.offsetWidth]);
    assert.deepEqual(await seen("example"), [true, false, 32]);
    assert.deepEqual(await seen("lab"), [false, true, 32]);
    assert.equal(await w.row("example").locator(".way-badge").evaluate(async (e) => { const i = new Image(); i.src = /url\("(.*)"\)/.exec(getComputedStyle(e).backgroundImage)[1]; await i.decode(); return i.naturalWidth; }), 64);
    assert.deepEqual(w.asked.filter(([handle, , path]) => handle === "example" && path.includes("icons")).map(([, , , auth]) => auth), ["Bearer session-of-example"]);
    await w.shot("logos");
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("a space has its badge as on the board, the code pages keep one gap, and Mail me a code stays on a line", async () => {
  const w = await opened({ size: { width: 390, height: 844 }, door: false, joined: [], prepare: ({ b }) => { b.db.prepare("INSERT INTO set_up (email, at) VALUES (?, ?)").run(mail("ada"), new Date().toISOString()); } });
  const { page } = w;
  const gaps = (form) => page.locator(form).evaluate((e) => [...e.children].filter((x) => x.checkVisibility() && x.getClientRects().length).map((x) => x.getBoundingClientRect()).map((r, i, all) => (i ? Math.round(r.top - all[i - 1].bottom) : null)).slice(1));
  try {
    await w.at("signin");
    assert.equal(await page.getByRole("button", { name: "Mail me a code" }).evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; }), 1);
    await page.keyboard.type(mail("ada"));
    await page.keyboard.press("Enter");
    await w.at("code");
    assert.equal(new Set(await gaps("#connect > form")).size, 1);
    await page.keyboard.type(/(\d{6})/.exec(w.mails[0].text)[1]);
    await w.at("choose");
    assert.deepEqual(await page.locator(".way-badge").evaluateAll((all) => all.map((e) => [e.textContent, e.offsetWidth, getComputedStyle(e).borderRadius !== "50%"])), [["EX", 32, true], ["LA", 32, true], ["SH", 32, true]]);
    await w.row("shop").getByRole("button", { name: "Enter its code" }).click();
    assert.equal(new Set(await gaps('.way-space[data-handle="shop"] form')).size, 1);
    assert.deepEqual(w.errors, []);
  } finally {
    await w.ctx.close();
  }
});

test("with two spaces missing the page says to add them later, each reason a sentence", async () => {
  const w = await opened({ joined: ["example", "shop", "lab"], prepare: ({ shop, lab }) => { shop.refuses = [403, "your access to P99 Shop is parked"]; lab.refuses = [403, "your access to P99 Lab is parked."]; } });
  try {
    await w.at("choose");
    await w.page.getByRole("button", { name: "Allow" }).click();
    await w.at("over");
    assert.deepEqual((await w.page.locator(".way-missed li").allInnerTexts()).sort(), ["Lab: Your access to P99 Lab is parked.", "Shop: Your access to P99 Shop is parked."]);
    await w.page.getByText("Add them later in P99, Settings, Agents.").waitFor();
  } finally {
    await w.ctx.close();
  }
});

test("a space's own sign-in has six cells and its earlier connections as cards, whole on a phone and with large text", async () => {
  const w = await world({});
  await w.connect("ada");
  const v = w.visit();
  await v.register();
  const pages = { signin: await v.open(), consent: await v.signIn(w.email("ada"), w.digits("ada", 1)) };
  assert.equal(pages.consent.status, 200);
  for (const [width, font, scheme] of [[360, 16, "light"], [390, 16, "dark"], [360, 24, "light"], [1100, 16, "dark"]]) for (const [name, shown] of Object.entries(pages)) {
    const ctx = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme, reducedMotion: "reduce" });
    const page = await ctx.newPage();
    try {
      await textOf(ctx, page, font);
      await page.route("**/*", async (route) => {
        const url = new URL(route.request().url());
        if (url.pathname === "/shown") return route.fulfill({ status: 200, contentType: "text/html", body: shown.text });
        const file = await w.send(url.href);
        return route.fulfill({ status: file.status, headers: Object.fromEntries(file.headers), body: Buffer.from(await file.arrayBuffer()) });
      });
      await page.goto(`${w.origin}/shown`);
      await page.evaluate(() => document.fonts.ready);
      if (SHOTS) await page.locator("input[name=totp], .way-have button").first().scrollIntoViewIfNeeded();
      if (name === "signin") {
        await page.locator("input[name=totp]").pressSequentially("123 456");
        if (SHOTS) await page.screenshot({ path: `${SHOTS}own-${name}-${width}-${scheme}-${font}.png`, fullPage: true });
        const cells = await page.evaluate(async () => {
          await document.fonts.load('700 20px "P99 Mono"', "0");
          await document.fonts.ready;
          const field = document.querySelector("input[name=totp]");
          const style = getComputedStyle(field);
          const probe = Object.assign(document.createElement("span"), { textContent: "0" });
          Object.assign(probe.style, { font: style.font, position: "absolute" });
          document.body.append(probe);
          const one = probe.getBoundingClientRect().width;
          probe.remove();
          const left = field.getBoundingClientRect().left + parseFloat(style.paddingLeft) - field.scrollLeft;
          const step = one + parseFloat(style.letterSpacing);
          return { kept: Math.round(document.querySelector(".way-six > span").getBoundingClientRect().left - document.querySelector(".way-six").getBoundingClientRect().left), off: [...document.querySelectorAll(".way-six > span")].map((e, i) => { const r = e.getBoundingClientRect(); return Math.round(Math.abs(left + step * i + one / 2 - (r.left + r.right) / 2)); }), space: Math.round(step + parseFloat(style.wordSpacing)) };
        });
        assert.deepEqual(cells, { kept: 0, off: [0, 0, 0, 0, 0, 0], space: 0 }, `${width} at ${font}`);
      } else {
        assert.equal(await page.locator(".way-have button").innerText(), "End");
      }
      if (SHOTS) await page.screenshot({ path: `${SHOTS}own-${name}-${width}-${scheme}-${font}.png`, fullPage: true });
      assert.deepEqual([await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), await spilled(page), await broken(page)], [0, [], []], `${name} ${width} at ${font}`);
    } finally {
      await ctx.close();
    }
  }
});

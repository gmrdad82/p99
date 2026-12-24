import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BOARD, board, mail, standIn } from "./connector-board.mjs";
import { launch } from "./sheet-stage.mjs";

const SHOTS = process.env.CONNECT_SHOTS ? fileURLToPath(new URL("../../tmp/connect-shots/", import.meta.url)) : null;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });
const CORS = { "access-control-allow-origin": BOARD, "access-control-allow-headers": "authorization, content-type, x-p99-app", "access-control-allow-methods": "GET, POST" };
const CODES = { shop: "shop-code-1", lab: "lab-code-1" };
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

async function opened({ who = "ada", door = true, joined = ["example"], size = { width: 1100, height: 1000 }, scheme = "light", client = "claude", names = {}, prepare = () => {} } = {}) {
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
    assert.equal(await page.locator("h1").innerText(), (await page.locator("h1").innerText()).toUpperCase());
    assert.match(await page.locator(".way-missed").innerText(), /Shop: your code for P99 Shop has no authenticator/);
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

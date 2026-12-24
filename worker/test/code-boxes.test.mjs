import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";
import { readFileSync } from "node:fs";

const NORTH = "https://nw.example.com/_p99/";
const HARBOR = "https://hb.example.com/_p99/";
const SPACES = [{ handle: "northwind", name: "Northwind", url: NORTH, slug: "northwind" }, { handle: "harbor", name: "Harbor", url: HARBOR, slug: "harbor" }];
const INVITE = "example-invite-for-ada";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

async function open(o = {}) {
  const ctx = await browser.newContext({ viewport: { width: o.phone ? 393 : 1280, height: o.phone ? 852 : 900 }, deviceScaleFactor: 1, colorScheme: "light", hasTouch: !!o.phone, isMobile: !!o.phone });
  if (o.door) await ctx.addInitScript(() => { if (!localStorage.getItem("p99:door")) localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" })); });
  if (o.peek) await ctx.addInitScript(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init) { return attach.call(this, { ...init, mode: "open" }); };
  });
  const page = await ctx.newPage();
  const sent = [];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = (() => { try { return JSON.parse(req.postData() || "null"); } catch (e) { return null; } })();
    const json = (status, value, extra = {}) => route.fulfill({ status, headers: { "content-type": "application/json", "access-control-allow-origin": DOOR, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST", ...extra }, body: JSON.stringify(value) });
    if (req.method() === "OPTIONS") return json(204, {});
    if (url.origin !== DOOR) {
      sent.push({ method: req.method(), url: req.url(), body });
      if (url.pathname.endsWith("/app/session")) {
        const answer = o.join ? o.join(body, url) : { status: 200 };
        if (answer.status === "drop") return route.abort();
        if (answer.status !== 200) return json(answer.status, { error: answer.error || "no" });
        return json(200, { token: "space-token", email: "ada@example.com", name: "Ada", role: "editor" });
      }
      if (url.pathname.endsWith("/api/me")) return json(200, { name: "Ada", email: "ada@example.com", role: "editor", version: "draft" });
      return json(200, {});
    }
    if (url.pathname === "/id/api/code") { sent.push({ method: "POST", url: req.url(), body }); return json(200, o.longer ? { sent: true, longer: true } : { ok: true }); }
    if (url.pathname === "/id/api/check") {
      sent.push({ method: "POST", url: req.url(), body });
      return body && ["246810", "7K2M9QXRT4VW3HBZ"].includes(body.code) ? json(200, { token: "door-token", email: body.email, spaces: SPACES }) : json(401, { error: "that code is wrong or old" });
    }
    if (url.pathname === "/id/api/spaces") return json(200, { email: "ada@example.com", spaces: SPACES });
    if (url.pathname === "/id/api/profile") return json(200, { profile: { name: "Ada", username: "ada", chosen: true } });
    if (url.pathname === "/id/api/prefs") return json(200, { prefs: {} });
    return serveFront(route, url);
  });
  await page.goto(DOOR + "/");
  return { ctx, page, sent, errors };
}

async function codeStep(o) {
  const t = await open(o);
  await t.page.locator("form.front-signin input[name=email]").fill("ada@example.com");
  await t.page.locator("form.front-signin button[type=submit]").click();
  await t.page.locator("form.front-signin .app-digits").waitFor();
  return t;
}

const cells = (page) => page.evaluate(() => [...document.querySelectorAll(".app-digits .app-digit")].map((c) => c.value).join("|"));
const at = (page) => page.evaluate(() => [...document.querySelectorAll(".app-digits .app-digit")].indexOf(document.activeElement));
const checks = (t) => t.sent.filter((s) => s.url.endsWith("/id/api/check")).map((s) => s.body.code);

test("the sign-in code is six one-digit boxes in a row, 36 by 32, with a wider gap after the third", async () => {
  const t = await codeStep();
  const look = await t.page.evaluate(() => {
    const box = document.querySelector(".app-digits");
    const list = [...box.querySelectorAll(".app-digit")];
    const real = box.querySelector("input[name=code]");
    const r = list.map((c) => c.getBoundingClientRect());
    return {
      n: list.length,
      role: box.getAttribute("role"),
      name: box.getAttribute("aria-label"),
      sizes: r.map((b) => [Math.round(b.height), Math.round(b.width)]),
      tops: new Set(r.map((b) => Math.round(b.top))).size,
      gaps: r.slice(1).map((b, i) => Math.round(b.left - r[i].right)),
      modes: list.map((c) => c.inputMode),
      first: list[0].autocomplete,
      real: [real.getAttribute("autocomplete"), real.getAttribute("inputmode"), real.getAttribute("tabindex"), real.getAttribute("aria-hidden")],
      font: getComputedStyle(list[0]).fontSize,
      align: getComputedStyle(list[0]).textAlign,
      radius: parseFloat(getComputedStyle(list[0]).borderTopLeftRadius),
    };
  });
  assert.equal(look.n, 6);
  assert.equal(look.role, "group");
  assert.equal(look.name, "code, six digits");
  assert.deepEqual(look.sizes, Array(6).fill([36, 32]));
  assert.equal(look.tops, 1);
  assert.deepEqual(look.gaps.filter((_, i) => i !== 2), [8, 8, 8, 8]);
  assert.ok(look.gaps[2] > 8 && look.gaps[2] <= 16, String(look.gaps[2]));
  assert.deepEqual(look.modes, Array(6).fill("numeric"));
  assert.equal(look.first, "one-time-code");
  assert.deepEqual(look.real, ["one-time-code", "numeric", "-1", "true"]);
  assert.equal(look.font, "15px");
  assert.equal(look.align, "center");
  assert.ok(look.radius > 0 && look.radius < 16, String(look.radius));
  assert.equal(await at(t.page), 0);
  await t.ctx.close();
});

test("typing moves on, non-digits are ignored, arrows move and Backspace in an empty box goes back and clears", async () => {
  const t = await codeStep();
  await t.page.keyboard.type("1a2");
  assert.equal(await cells(t.page), "1|2||||");
  assert.equal(await at(t.page), 2);
  await t.page.keyboard.press("Backspace");
  assert.equal(await cells(t.page), "1|||||");
  assert.equal(await at(t.page), 1);
  await t.page.keyboard.press("ArrowLeft");
  assert.equal(await at(t.page), 0);
  await t.page.keyboard.press("ArrowRight");
  await t.page.keyboard.press("ArrowRight");
  assert.equal(await at(t.page), 2);
  await t.page.keyboard.press("ArrowLeft");
  await t.page.keyboard.press("ArrowLeft");
  await t.page.keyboard.type("7");
  assert.equal(await cells(t.page), "7|||||");
  assert.equal(await at(t.page), 1);
  assert.deepEqual(checks(t), []);
  await t.ctx.close();
});

test("the sixth digit submits by itself, once", async () => {
  const t = await codeStep();
  await t.page.keyboard.type("246810");
  await t.page.waitForFunction(() => document.getElementById("app").dataset.screen !== "signin");
  assert.deepEqual(checks(t), ["246810"]);
  await t.ctx.close();
});

test("pasting six digits into any box, with spaces or dashes, fills all six and submits", async () => {
  for (const [into, text] of [[3, "246 810"], [0, "24-68-10"], [5, " 2 4 6 8 1 0 "]]) {
    const t = await codeStep();
    await t.page.locator(".app-digits .app-digit").nth(into).focus();
    await t.page.evaluate((text) => {
      const data = new DataTransfer();
      data.setData("text/plain", text);
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    }, text);
    await t.page.waitForFunction(() => document.getElementById("app").dataset.screen !== "signin");
    assert.deepEqual(checks(t), ["246810"], text);
    await t.ctx.close();
  }
});

test("a manager's fill lands in all six boxes, through the hidden field or a box's multi-character input", async () => {
  const t = await codeStep();
  await t.page.locator("form.front-signin input[name=code]").fill("135791");
  await t.page.locator("form.front-signin .app-error:not([hidden])").waitFor();
  assert.deepEqual(checks(t), ["135791"]);
  await t.page.evaluate(() => {
    const first = document.querySelector(".app-digits .app-digit");
    first.value = "246810";
    first.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertReplacementText" }));
  });
  await t.page.waitForFunction(() => document.getElementById("app").dataset.screen !== "signin");
  assert.deepEqual(checks(t), ["135791", "246810"]);
  await t.ctx.close();
});

test("a wrong code shakes gently, clears every box and goes back to the first", async () => {
  const t = await codeStep();
  await t.page.evaluate(() => {
    window.shook = [];
    const box = document.querySelector(".app-digits");
    new MutationObserver(() => { if (box.classList.contains("shake")) window.shook.push(getComputedStyle(box).animationTimingFunction); }).observe(box, { attributes: true, attributeFilter: ["class"] });
  });
  await t.page.keyboard.type("111111");
  await t.page.locator("form.front-signin .app-error:not([hidden])").waitFor();
  await t.page.waitForFunction(() => window.shook.length > 0);
  const shook = await t.page.evaluate(() => window.shook[0]);
  assert.ok(shook && shook !== "linear" && !/steps/.test(shook), shook);
  assert.equal(await cells(t.page), "|||||");
  assert.equal(await at(t.page), 0);
  const error = await t.page.locator("form.front-signin .app-error").textContent();
  assert.ok(!error.includes("111111"));
  await t.page.keyboard.type("246810");
  await t.page.waitForFunction(() => document.getElementById("app").dataset.screen !== "signin");
  assert.deepEqual(checks(t), ["111111", "246810"]);
  await t.ctx.close();
});

test("on a phone the boxes keep their size and the numeric keyboard", async () => {
  const t = await codeStep({ phone: true });
  const sizes = await t.page.evaluate(() => [...document.querySelectorAll(".app-digits .app-digit")].map((c) => { const b = c.getBoundingClientRect(); return [Math.round(b.height), Math.round(b.width), c.inputMode]; }));
  assert.deepEqual(sizes, Array(6).fill([36, 32, "numeric"]));
  await t.ctx.close();
});

const joinOf = async (page, name) => {
  await page.locator(".front-space", { hasText: name }).click();
  await page.locator("form.front-join").waitFor();
  return page.locator("form.front-join input[name=code]");
};
const seen = (page) => page.evaluate(() => ({
  title: document.title,
  url: location.href,
  text: document.body.innerText,
  stored: JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }),
}));

test("the invite code is a masked secret with a round eye that shows and hides it", async () => {
  const t = await open({ door: true, join: () => ({ status: 401, error: "that code is wrong" }) });
  const code = await joinOf(t.page, "Northwind");
  const attrs = await code.evaluate((i) => ({ type: i.type, auto: i.getAttribute("autocomplete"), spell: i.getAttribute("spellcheck"), caps: i.getAttribute("autocapitalize"), value: i.value }));
  assert.deepEqual(attrs, { type: "password", auto: "current-password", spell: "false", caps: "off", value: "" });
  const eye = t.page.locator("form.front-join .app-eye");
  const shape = await eye.evaluate((e) => { const b = e.getBoundingClientRect(), p = e.parentElement.querySelector("input").getBoundingClientRect(); return { w: e.offsetWidth, h: e.offsetHeight, r: getComputedStyle(e).borderTopLeftRadius, inside: b.left > p.left && b.right < p.right && b.top > p.top && b.bottom < p.bottom }; });
  assert.deepEqual(shape, { w: 28, h: 28, r: "50%", inside: true });
  assert.equal(await eye.getAttribute("aria-label"), "Show code");
  assert.equal(await eye.getAttribute("aria-pressed"), "false");
  await code.focus();
  await t.page.evaluate((text) => {
    const data = new DataTransfer();
    data.setData("text/plain", text);
    const e = new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true });
    if (document.activeElement.dispatchEvent(e)) document.execCommand("insertText", false, text);
  }, INVITE);
  assert.equal(await code.inputValue(), INVITE);
  await eye.click();
  assert.equal(await code.evaluate((i) => i.type), "text");
  assert.equal(await eye.getAttribute("aria-label"), "Hide code");
  assert.equal(await eye.getAttribute("aria-pressed"), "true");
  assert.equal(await t.page.evaluate(() => document.activeElement.name), "code");
  await eye.click();
  assert.equal(await code.evaluate((i) => i.type), "password");
  await eye.click();
  await t.page.locator("form.front-join button[type=submit]").click();
  await t.page.locator("form.front-join .app-error:not([hidden])").waitFor();
  assert.equal(await code.evaluate((i) => [i.type, i.value].join(":")), "password:");
  const s = await seen(t.page);
  for (const where of ["title", "url", "text", "stored"]) assert.ok(!s[where].includes(INVITE), where);
  const posted = t.sent.filter((x) => x.url.endsWith("/app/session"));
  assert.equal(posted.length, 1);
  assert.equal(posted[0].body.code, INVITE);
  assert.ok(!posted[0].url.includes(INVITE));
  await t.ctx.close();
});

test("every join and sign-in form starts empty and keeps no secret after success, failure or cancel, and leaving the page empties nothing", async () => {
  let answer = { status: 200 };
  const t = await open({ door: true, peek: true, join: () => answer });
  let code = await joinOf(t.page, "Northwind");
  await code.fill(INVITE);
  const old = await code.elementHandle();
  await t.page.locator("form.front-join a.front-link").click();
  await t.page.locator(".front-spaces").waitFor();
  assert.equal(await old.evaluate((i) => i.value), "", "cancel");

  code = await joinOf(t.page, "Northwind");
  assert.equal(await code.inputValue(), "");
  await code.fill(INVITE);
  await t.page.evaluate(() => dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })));
  assert.equal(await code.inputValue(), INVITE, "back-forward restore");
  await t.page.evaluate(() => dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true })));
  assert.equal(await code.inputValue(), INVITE, "page hide");

  answer = { status: "drop" };
  await code.fill(INVITE);
  await t.page.locator("form.front-join button[type=submit]").click();
  await t.page.locator("form.front-join .app-error:not([hidden])").waitFor();
  assert.equal(await code.inputValue(), "", "network failure");

  answer = { status: 401, error: "this code has an authenticator" };
  await code.fill(INVITE);
  await t.page.locator("form.front-join button[type=submit]").click();
  await t.page.locator("form.front-join .front-totp:not([hidden]) .app-digits").waitFor();
  answer = { status: 200 };
  await t.page.keyboard.type("123456");
  const handle = await code.elementHandle();
  await t.page.waitForFunction(() => document.getElementById("app").dataset.screen !== "join");
  const joined = t.sent.filter((x) => x.url.endsWith("/app/session")).at(-1).body;
  assert.deepEqual(joined, { code: INVITE, totp: "123456" });
  assert.equal(await handle.evaluate((i) => i.value), "", "success");
  assert.equal(await handle.evaluate((i) => [...i.form.querySelectorAll(".app-digit")].map((c) => c.value).join("")), "", "success, the authenticator boxes");

  await t.page.waitForFunction(() => document.getElementById("app").dataset.screen === "board" && !!document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".p99-board"));
  await t.page.evaluate(() => { location.hash = "#spaces"; });
  await t.page.locator(".front-spaces").waitFor();
  code = await joinOf(t.page, "Harbor");
  assert.equal(await code.inputValue(), "", "another space starts empty");
  assert.equal(await t.page.evaluate(() => [...document.querySelectorAll("form.front-join .app-digit")].map((c) => c.value).join("")), "");
  const s = await seen(t.page);
  for (const where of ["title", "url", "text", "stored"]) assert.ok(!s[where].includes(INVITE) && !s[where].includes("123456"), where);
  await t.ctx.close();
});

test("the sign-in boxes keep their digits when the page is left and restored", async () => {
  const t = await codeStep();
  await t.page.keyboard.type("24681");
  await t.page.evaluate(() => { for (const k of ["pagehide", "pageshow"]) dispatchEvent(new PageTransitionEvent(k, { persisted: true })); });
  assert.equal(await cells(t.page), "2|4|6|8|1|");
  assert.equal(await t.page.locator("form.front-signin input[name=code]").inputValue(), "24681");
  assert.ok(!(await seen(t.page)).stored.includes("24681"));
  await t.ctx.close();
});

test("a half-typed invite code stays through browser Back and Forward and a late list of spaces, never in storage, and a sign-out empties it", async () => {
  const t = await open({ door: true });
  const code = await joinOf(t.page, "Northwind");
  await code.fill(INVITE);
  await t.page.goBack();
  await t.page.locator(".front-spaces").waitFor();
  await t.page.goForward();
  await t.page.locator("form.front-join").waitFor();
  assert.equal(await code.inputValue(), INVITE, "Back and Forward");
  assert.ok(!(await seen(t.page)).stored.includes(INVITE));
  const old = await code.elementHandle();
  await t.page.evaluate(() => dispatchEvent(new Event("hashchange")));
  assert.equal(await code.inputValue(), INVITE, "the same screen asked for again");
  await t.page.goBack();
  await t.page.locator(".front-spaces").waitFor();
  await t.page.evaluate(() => { localStorage.removeItem("p99:door"); dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  await t.page.locator("form.front-signin input[name=email]").waitFor();
  assert.equal(await old.evaluate((i) => i.value), "", "signed out");
  assert.deepEqual(t.errors, []);
  await t.ctx.close();
});

test("the app strip stays over the board and over an open card, and its link names what is shown", async () => {
  for (const [width, height, phone] of [[393, 852, true], [1400, 900, false]]) {
    const { ctx, page } = await openSpaces(browser, { width, height, phone, ribbon: true });
    const strip = () => page.evaluate(() => { const r = document.querySelector(".front-ribbon"); return { shown: !!r && getComputedStyle(r).display !== "none", bottom: r ? r.getBoundingClientRect().bottom : 0, href: r ? r.querySelector(".front-ribbon-open").getAttribute("href") : "", page: document.documentElement.scrollHeight - innerHeight }; });
    const board = await strip();
    assert.equal(board.shown, true, `${width}: the strip shows over the board`);
    assert.equal(board.href, "p99://board");
    assert.equal(board.page, 0, `${width}: the board still fits the window`);
    await page.evaluate(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".p99-board.is-open .tile").click());
    await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot && x.shadowRoot.querySelector(".p99-panel.is-open")));
    await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
    const card = await strip();
    const top = await page.evaluate(() => [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot && x.shadowRoot.querySelector(".p99-panel.is-open")).find(Boolean).getBoundingClientRect());
    assert.match(card.href, /^p99:\/\/card\/[a-z]+\/[A-Z]+-\d+$/);
    assert.equal(Math.round(top.top), Math.round(card.bottom), `${width}: the card starts under the strip`);
    assert.equal(Math.round(top.bottom), height, `${width}: the card ends at the window's end`);
    await ctx.close();
  }
});

test("the app strip offers Open in the app and no download until a public one exists, set in one place", async () => {
  const t = await open();
  await t.page.locator(".front-ribbon").waitFor();
  const strip = await t.page.evaluate(() => ({ links: [...document.querySelectorAll(".front-ribbon a")].map((a) => a.textContent), get: !!document.querySelector(".front-ribbon-get"), text: document.body.innerText }));
  assert.deepEqual(strip.links, ["Open in the app"]);
  assert.equal(strip.get, false);
  assert.ok(!strip.text.includes("Get the P99 app"));
  const src = (f) => readFileSync(new URL(`../src/web/${f}`, import.meta.url), "utf8");
  assert.match(readFileSync(new URL("../src/look.js", import.meta.url), "utf8"), /^export const APP_DOWNLOAD = false;$/m);
  for (const f of ["sheet.js", "front.js", "board.js", "board-kit.js", "board-frame.js"]) assert.ok(!/const APP_DOWNLOAD/.test(src(f)), f);
  for (const f of ["front.js", "board.js", "board-frame.js"]) for (const line of src(f).split("\n").filter((l) => /get_app"\)/.test(l))) assert.ok(line.includes("APP_DOWNLOAD"), f);
  await t.ctx.close();
});

const emailNow = (page) => page.locator("form.front-signin input[name=email]").inputValue();

test("the sign-in form keeps no e-mail or code after Back, a wrong code or a sign-out", async () => {
  const t = await codeStep();
  await t.page.keyboard.type("24681");
  await t.page.getByRole("button", { name: "Use another e-mail" }).click();
  await t.page.locator("form.front-signin input[name=email]").waitFor();
  assert.equal(await emailNow(t.page), "", "back from the code step");
  await t.page.locator("form.front-signin input[name=email]").fill("ada@example.com");
  await t.page.locator("form.front-signin button[type=submit]").click();
  await t.page.locator("form.front-signin .app-digits").waitFor();
  assert.equal(await cells(t.page), "|||||", "a new code step starts empty");
  await t.page.keyboard.type("111111");
  await t.page.locator("form.front-signin .app-error:not([hidden])").waitFor();
  assert.equal(await cells(t.page), "|||||", "a wrong code");
  assert.equal(await t.page.locator("form.front-signin input[name=code]").inputValue(), "");
  await t.page.keyboard.type("246810");
  await t.page.locator(".front-spaces").waitFor();
  assert.deepEqual(t.errors, []);
  await t.ctx.close();

  const b = await openSpaces(browser, { width: 1280, height: 900 });
  await b.page.getByRole("button", { name: "Settings" }).locator("visible=true").first().click();
  await b.page.getByRole("button", { name: "Sign out" }).click();
  await b.page.locator("form.front-signin input[name=email]").waitFor();
  assert.equal(await emailNow(b.page), "", "after sign-out");
  const s = await seen(b.page);
  for (const word of ["ada@example.com", "Ada Lovelace", "Northwind", "Ada Lab", "door-token", "space-token"]) {
    assert.ok(!s.text.includes(word), "shown after sign-out: " + word);
    assert.ok(!s.stored.includes(word), "kept after sign-out: " + word);
  }
  await b.page.goBack().catch(() => null);
  assert.equal(await b.page.evaluate(() => document.getElementById("app").dataset.screen), "signin", "Back after sign-out shows no board");
  assert.deepEqual(b.errors, []);
  await b.ctx.close();
});

test("a sign-out in another tab or before a back-forward restore takes this tab to an empty sign-in", async () => {
  const t = await open({ door: true });
  await t.page.locator(".front-spaces").waitFor();
  await t.page.evaluate(() => { localStorage.removeItem("p99:door"); dispatchEvent(new StorageEvent("storage", { key: "p99:door", oldValue: "{}", newValue: null })); });
  await t.page.locator("form.front-signin input[name=email]").waitFor();
  assert.equal(await emailNow(t.page), "");
  assert.ok(!(await seen(t.page)).text.includes("Northwind"), "no space of the signed-out person");
  await t.ctx.close();

  const r = await open({ door: true });
  await r.page.locator(".front-spaces").waitFor();
  await r.page.evaluate(() => { localStorage.removeItem("p99:door"); dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
  await r.page.locator("form.front-signin input[name=email]").waitFor();
  assert.equal(await emailNow(r.page), "");
  assert.ok(!(await seen(r.page)).text.includes("Northwind"));
  await r.ctx.close();
});

test("a refused authenticator code empties the invite code and the six boxes", async () => {
  let answer = { status: 401, error: "this code has an authenticator" };
  const t = await open({ door: true, join: () => answer });
  const code = await joinOf(t.page, "Northwind");
  await code.fill(INVITE);
  await t.page.locator("form.front-join button[type=submit]").click();
  await t.page.locator("form.front-join .front-totp:not([hidden]) .app-digits").waitFor();
  answer = { status: 401, error: "that authenticator code is wrong" };
  await t.page.keyboard.type("123456");
  await t.page.locator("form.front-join .app-error:not([hidden])").waitFor();
  assert.equal(await code.inputValue(), "", "the invite code");
  await t.page.waitForFunction(() => [...document.querySelectorAll("form.front-join .app-digit")].every((c) => c.value === ""));
  await t.ctx.close();
});

for (const [name, phone] of [["phone", true], ["desktop", false]]) {
  test(`the longer code has a field of its own, shown only when codes were asked for more than once, on a ${name}`, async () => {
    const calm = await codeStep({ phone });
    assert.equal(await calm.page.locator(".front-longer").count(), 0);
    await calm.ctx.close();
    const t = await codeStep({ phone, longer: true });
    try {
      assert.match(t.sent[0].body.browser, /^[A-Za-z0-9_-]{43}$/, "the browser's mark goes with the request");
      await t.page.locator(".front-longer").click();
      const field = t.page.locator('#signin input[name="code"]');
      await field.fill("7K2M-9QXR");
      await t.page.locator("#signin .app-primary").click();
      assert.match(await t.page.locator("#signin .app-error").textContent(), /16 letters and digits/);
      const wide = await t.page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]);
      assert.ok(wide[0] <= wide[1], String(wide));
      if (process.env.SHOTS) await t.page.screenshot({ path: `${process.env.SHOTS}/longer-${name}.png` });
      await field.fill("7K2M-9QXR-T4VW-3HBZ");
      assert.ok(await field.evaluate((e) => e.scrollWidth <= e.clientWidth), "the whole code shows");
      await t.page.locator("#signin .app-primary").click();
      await t.page.waitForFunction(() => localStorage.getItem("p99:door"));
      assert.equal(t.sent.filter((s) => s.url.endsWith("/id/api/check")).at(-1).body.code, "7K2M9QXRT4VW3HBZ");
      assert.deepEqual(t.errors, []);
    } finally {
      await t.ctx.close();
    }
  });
}

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { SENTENCE, openFirst, wordsOn } from "./first-stage.mjs";
import { DESKTOP_DOWNLOADS, DESKTOP_FIRST } from "../src/kit.js";
import { DESKTOP_FIRST as SAID_ON_WEB, DESKTOP_GET } from "../src/web/sheet.js";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOT_A_SIGN_UP = /creat|sign.?up|new here|register/i;

async function links(page) {
  return page.$$eval(".app-desktop-first a", (list) => list.map((a) => [a.textContent, a.getAttribute("href"), a.getAttribute("target")]));
}

test("the web pages say the Worker's sentence and offer the same downloads", () => {
  assert.equal(SAID_ON_WEB, DESKTOP_FIRST);
  assert.equal(SENTENCE, DESKTOP_FIRST);
  assert.deepEqual(DESKTOP_GET.map((d) => [d.system, d.url]), DESKTOP_DOWNLOADS.map((d) => [d.system, d.url]));
});

for (const phone of [false, true]) {
  test(`an invite link opened in a browser${phone ? " on a phone" : ""} says to set up on the computer first, with the downloads, and still signs in an existing person`, async () => {
    const t = await openFirst(browser, { phone });
    await t.page.locator(".app-desktop-first").waitFor();
    assert.equal(await t.page.locator(".app-desktop-say").textContent(), SENTENCE);
    assert.deepEqual(await links(t.page), [
      ["releases.pitomd.com/dl/p99-app/mac", "https://releases.pitomd.com/dl/p99-app/mac", "_blank"],
      ["releases.pitomd.com/p99/install.sh", "https://releases.pitomd.com/p99/install.sh", "_blank"],
    ]);
    assert.ok(await t.page.locator("form.front-signin input[name=email]").isVisible(), "the e-mail field stays for someone already set up");
    const words = await wordsOn(t.page);
    assert.doesNotMatch(words, NOT_A_SIGN_UP, words);
    assert.deepEqual(t.errors, []);
    await t.ctx.close();
  });
}

test("a newcomer's mailed code in a browser ends on the same calm note, not an error", async () => {
  const t = await openFirst(browser, { path: "/" });
  await t.page.locator("form.front-signin input[name=email]").fill("radia@example.com");
  await t.page.locator("form.front-signin button[type=submit]").click();
  await t.page.locator("form.front-signin .app-digits").waitFor();
  await t.page.keyboard.type("246810");
  await t.page.locator(".front-first .app-desktop-first").waitFor();
  assert.equal(await t.page.locator(".app-desktop-say").textContent(), SENTENCE);
  assert.equal(await t.page.locator(".app-error:visible").count(), 0);
  assert.equal((await links(t.page)).length, 2);
  await t.page.getByRole("button", { name: "Use another e-mail" }).click();
  await t.page.locator("form.front-signin input[name=email]").waitFor();
  assert.deepEqual(t.errors, []);
  await t.ctx.close();
});

test("someone already signed in is let through: the invite link opens the space's code step, and the space's refusal shows the same note", async () => {
  const t = await openFirst(browser, { signedIn: true, newcomer: false });
  await t.page.waitForFunction(() => !document.querySelector(".front-join") || true);
  await t.page.waitForFunction(() => document.querySelector("main").dataset.screen !== "wait" && document.querySelector("main").dataset.screen !== "signin");
  assert.equal(await t.page.locator(".app-desktop-first").count(), 0, "no note for someone signed in");
  assert.ok(t.sent.some((s) => s.url.endsWith("/app/session")), "the link's code goes to the space");
  await t.ctx.close();
  const r = await openFirst(browser, { signedIn: true, newcomer: true });
  await r.page.locator(".front-join .app-desktop-first").waitFor();
  assert.equal(await r.page.locator(".front-join .app-desktop-say").textContent(), SENTENCE);
  assert.deepEqual(r.errors, []);
  await r.ctx.close();
});

test("a space's own page opened from an invite link says the same, and its sign-in refusal keeps the note in place of an error", async () => {
  const t = await openFirst(browser, { own: true, phone: true });
  await t.page.locator("form#signin .app-desktop-first").waitFor();
  assert.equal(await t.page.locator(".app-desktop-say").textContent(), SENTENCE);
  await t.page.locator("form#signin input[name=email]").fill("radia@example.com");
  await t.page.locator("form#signin input[name=totp]").fill("123456");
  await t.page.locator("form#signin button[type=submit]").click();
  await t.page.waitForFunction(() => document.querySelector("form#signin button[type=submit]").textContent === "Sign in" && !document.querySelector("form#signin button[type=submit]").disabled);
  assert.equal(await t.page.locator(".app-desktop-first").count(), 1);
  assert.equal(await t.page.locator("form#signin .app-error:visible").count(), 0);
  const words = await wordsOn(t.page);
  assert.doesNotMatch(words, NOT_A_SIGN_UP, words);
  assert.deepEqual(t.errors, []);
  await t.ctx.close();
});

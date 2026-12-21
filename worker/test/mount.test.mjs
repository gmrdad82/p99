import { test } from "node:test";
import assert from "node:assert/strict";
import { appAt, claims, rootHop, toHttps } from "../src/mount.js";
import { cardLinks } from "../src/kit.js";

const cardUrl = (env, key) => cardLinks(env, key)?.url ?? null;

const ask = (env, href, headers = {}) => claims(env, new URL(href), new Request(href, { headers }));
const OWN = { APP_HOST: "p99.example.com" };
const SITE = { APP_HOST: "Example.com/_p99" };
const BOARD = { "x-p99-app": "1" };

test("APP_HOST names the page's own host, or a site host with the page under /_p99/", () => {
  assert.equal(appAt({}), null);
  assert.equal(appAt({ APP_HOST: "  " }), null);
  assert.deepEqual(appAt(OWN), { host: "p99.example.com", mounted: false });
  assert.deepEqual(appAt(SITE), { host: "example.com", mounted: true });
});

test("on its own host the page takes every request", () => {
  for (const path of ["/", "/_p99/api/cards", "/_p99/p99.js", "/anything"]) assert.equal(ask(OWN, "https://p99.example.com" + path), true, path);
  assert.equal(ask(OWN, "https://example.com/_p99/"), false);
});

test("on a site host the page takes /_p99, its own files, its signed-in calls and its board's stream; the button keeps the rest", () => {
  for (const path of ["/_p99", "/_p99/", "/_p99/app.js", "/_p99/app.css", "/_p99/app/signin", "/_p99/app/spaces"]) {
    assert.equal(ask(SITE, "https://example.com" + path), true, path);
  }
  assert.equal(ask(SITE, "https://example.com/_p99/api/cards", BOARD), true);
  for (const path of ["/_p99/p99.js", "/_p99/panel.js", "/_p99/board.js", "/_p99/p99.css", "/_p99/frame.html", "/_p99/open", "/_p99/feed", "/", "/about"]) {
    assert.equal(ask(SITE, "https://example.com" + path), false, path);
  }
  assert.equal(ask(SITE, "https://example.com/_p99/api/cards", { "x-p99-code": "c" }), false);
  assert.equal(ask(SITE, "https://example.com/_p99/api/stream?t=x"), false);
  assert.equal(ask(SITE, "https://example.com/_p99/api/stream?t=x&app=1"), true);
  assert.equal(ask(SITE, "https://shop.example.com/_p99/"), false);
});

test("a space on no shared sign-in links a card beside its own page, at /<KEY> on its own host and /_p99/<KEY> on a site", () => {
  assert.equal(cardUrl(OWN, "TSK-353"), "https://p99.example.com/TSK-353");
  assert.equal(cardUrl(SITE, "TSK-353"), "https://example.com/_p99/TSK-353");
  assert.equal(cardUrl({}, "TSK-353"), null);
  assert.deepEqual(cardLinks({ ...OWN, HANDLE: "acme" }, "TSK-353"), { url: "https://p99.example.com/TSK-353", app_url: "p99://card/acme/TSK-353" });
  assert.equal(ask(SITE, "https://example.com/_p99/TSK-353"), true);
  assert.equal(ask(SITE, "https://example.com/TSK-353"), false);
  assert.equal(ask(SITE, "https://example.com/_p99/p99-353.js"), false);
});

test("a space linked to a shared sign-in links its cards on the shared board, the one the web board copies", () => {
  const web = (env, key) => new URL(env.DOOR).origin + "/" + env.HANDLE + "/" + key;
  for (const [env, key, want] of [
    [{ APP_HOST: "p99.acme.example.com", DOOR: "https://p99.pitomd.com", HANDLE: "acme", PROFILES_KEY: "k" }, "BUG-1600", "https://p99.pitomd.com/acme/BUG-1600"],
    [{ APP_HOST: "p99.abbey.example.com", DOOR: "https://p99.pitomd.com", HANDLE: "abbey", PROFILES_KEY: "k" }, "FTR-4572", "https://p99.pitomd.com/abbey/FTR-4572"],
    [{ APP_HOST: "p99.initech.example.com", DOOR: "https://p99.pitomd.com/", HANDLE: "initech", PROFILES_KEY: "k" }, "DEV-12", "https://p99.pitomd.com/initech/DEV-12"],
  ]) {
    assert.equal(cardUrl(env, key), want);
    assert.equal(cardUrl(env, key), web(env, key));
  }
  assert.equal(cardUrl({ ...OWN, DOOR: "https://p99.example.com", PROFILES_KEY: "k" }, "TSK-353"), null, "no handle, no link");
});

test("every space's card has both links: the shared board's when linked or without a page of its own, else its own page's, and the app's", () => {
  for (const [env, handle] of [
    [{ APP_HOST: "p99.acme.example.com", SPACE: "acme", HANDLE: "acme", PROFILES_KEY: "k" }, "acme"],
    [{ SPACE: "abbey" }, "abbey"],
    [{ APP_HOST: "p99.initech.example.com", SPACE: "ini", HANDLE: "initech", DOOR: "https://p99.pitomd.com", PROFILES_KEY: "k" }, "initech"],
  ]) {
    assert.deepEqual(cardLinks(env, "TSK-4544"), { url: `https://p99.pitomd.com/${handle}/TSK-4544`, app_url: `p99://card/${handle}/TSK-4544` });
  }
  assert.deepEqual(cardLinks({ APP_HOST: "p99.abbey.example.com", SPACE: "abbey" }, "TSK-4544"), { url: "https://p99.abbey.example.com/TSK-4544", app_url: "p99://card/abbey/TSK-4544" });
  assert.equal(cardLinks({ SPACE: "Bad Slug" }, "TSK-1"), null);
});

test("a site host whose root reaches the Worker sends it to the page, and no other path or host", () => {
  const hop = (env, href, method = "GET") => rootHop(env, new URL(href), new Request(href, { method }));
  assert.equal(hop(SITE, "https://example.com/"), "/_p99");
  assert.equal(hop(SITE, "https://example.com/?a=1", "HEAD"), "/_p99?a=1");
  assert.equal(hop(SITE, "https://example.com/", "POST"), null);
  assert.equal(hop(SITE, "https://example.com/about"), null);
  assert.equal(hop(SITE, "https://shop.example.com/"), null);
  assert.equal(hop(OWN, "https://p99.example.com/"), null);
  assert.equal(hop({}, "https://example.com/"), null);
});

test("the Worker's own workers.dev address is a page host too, whatever APP_HOST says", () => {
  for (const env of [{}, OWN, SITE]) {
    assert.equal(ask(env, "https://p99.ada.workers.dev/"), true);
    assert.equal(ask(env, "https://p99.ada.workers.dev/_p99/api/board"), true);
  }
  assert.equal(ask(SITE, "https://example.com/blog"), false);
});

test("a deployed space sends plain http to https and refuses a plain-http write", async () => {
  const on = { HTTPS_ONLY: "1" };
  const hop = toHttps(on, new Request("http://p99.ada.workers.dev/BUG-1?x=1"));
  assert.equal(hop.status, 301);
  assert.equal(hop.headers.get("location"), "https://p99.ada.workers.dev/BUG-1?x=1");
  const write = toHttps(on, new Request("http://p99.ada.workers.dev/_p99/api/cards", { method: "POST", body: "{}" }));
  assert.equal(write.status, 403);
  assert.equal(toHttps(on, new Request("https://p99.ada.workers.dev/")), null);
  assert.equal(toHttps({}, new Request("http://127.0.0.1:8790/")), null, "wrangler dev keeps http");
});

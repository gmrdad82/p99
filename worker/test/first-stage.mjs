import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DOOR, LOOK, serveFront } from "./front-stage.mjs";
import { EARLY, darkCss, lookCss } from "../src/look.js";

const web = fileURLToPath(new URL("../src/web", import.meta.url));
export const SPACE = "https://p99.northwind.example.com";
export const SENTENCE = "Set up P99 on your computer first, then sign in here.";
const NORTH = `${SPACE}/_p99/`;
export const SPACES = [{ handle: "northwind", name: "Northwind", url: NORTH, slug: "northwind" }];
const P99_CSS = lookCss(LOOK) + readFileSync(join(web, "p99.css"), "utf8");
const TOKENS = P99_CSS.slice(0, P99_CSS.indexOf("[hidden]")).split(":host").join(":root");
const FIRST = TOKENS + readFileSync(join(web, "app-first.css"), "utf8") + darkCss(LOOK);
const OWN_PAGE = `<!doctype html><html lang="en" data-look="auto" data-font="default" data-code-font="jetbrains-mono"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="text-scale" content="scale"><title>P99</title>
<style>${FIRST}</style><script>${EARLY}</script><link rel="stylesheet" href="/_p99/app.css"><script type="module" src="/_p99/app.js"></script></head>
<body><main id="app" class="app" data-screen="signin"></main></body></html>`;
const REFUSED_DOOR = { error: SENTENCE, code: "desktop_first" };
const REFUSED_SPACE = { error: "desktop_first", message: SENTENCE, said: SENTENCE };

export async function openFirst(browser, { phone = false, dark = false, own = false, signedIn = false, path = "/northwind#p99=abcdefghjkmn", newcomer = true } = {}) {
  const ctx = await browser.newContext({ viewport: { width: phone ? 393 : 1280, height: phone ? 852 : 900 }, deviceScaleFactor: phone ? 2 : 1, colorScheme: dark ? "dark" : "light", hasTouch: phone, isMobile: phone });
  if (signedIn) await ctx.addInitScript(() => { if (!localStorage.getItem("p99:door")) localStorage.setItem("p99:door", JSON.stringify({ token: "door-token", email: "ada@example.com" })); });
  if (dark && !own) await ctx.addInitScript(() => { try { localStorage.setItem("p99:look", "dark"); } catch (e) {} });
  const page = await ctx.newPage();
  const sent = [];
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const body = (() => { try { return JSON.parse(req.postData() || "null"); } catch (e) { return null; } })();
    const json = (status, value, origin = DOOR) => route.fulfill({ status, headers: { "content-type": "application/json", "access-control-allow-origin": origin, "access-control-allow-headers": "authorization, content-type, x-p99-app, accept", "access-control-allow-methods": "GET, POST" }, body: JSON.stringify(value) });
    if (req.method() === "OPTIONS") return json(204, {});
    if (own) {
      if (url.pathname === "/") return route.fulfill({ status: 200, contentType: "text/html", body: OWN_PAGE });
      if (url.pathname === "/_p99/app/signin") { sent.push({ url: url.pathname, body }); return newcomer ? json(403, REFUSED_SPACE, SPACE) : json(200, { ok: true }, SPACE); }
      if (url.pathname.startsWith("/_p99/app/") || url.pathname.startsWith("/_p99/api/")) return json(401, { error: "unauthorized", message: "sign in again" }, SPACE);
      return serveFront(route, url);
    }
    if (url.origin !== DOOR) {
      sent.push({ url: req.url(), body });
      if (url.pathname.endsWith("/app/session")) return newcomer ? json(403, REFUSED_SPACE) : json(200, { token: "space-token", email: "ada@example.com", name: "Ada", role: "editor" });
      if (url.pathname.endsWith("/api/me")) return json(200, { name: "Ada", email: "ada@example.com", role: "editor", version: "draft" });
      return json(200, {});
    }
    if (url.pathname === "/id/api/code") { sent.push({ url: url.pathname, body }); return json(202, { sent: true }); }
    if (url.pathname === "/id/api/check") { sent.push({ url: url.pathname, body }); return newcomer ? json(403, REFUSED_DOOR) : json(200, { token: "door-token", email: body.email, spaces: SPACES }); }
    if (url.pathname === "/id/api/spaces") return json(200, { email: "ada@example.com", spaces: SPACES });
    if (url.pathname === "/id/api/profile") return json(200, { profile: { name: "Ada", username: "ada", chosen: true } });
    if (url.pathname === "/id/api/prefs") return json(200, { prefs: {} });
    if (/^\/[a-z0-9-]+\/?$/.test(url.pathname) && !url.pathname.startsWith("/_p99")) return serveFront(route, new URL(DOOR + "/"));
    return serveFront(route, url);
  });
  await page.goto((own ? SPACE : DOOR) + (own ? "/#p99=abcdefghjkmn" : path));
  return { ctx, page, sent, errors };
}

export function wordsOn(page) {
  return page.evaluate(() => document.body.innerText);
}

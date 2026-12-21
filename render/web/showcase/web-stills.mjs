import { createHash, createHmac, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { lookCss, lookDark, lookModule } from "../../../worker/src/look.js";

const OUT = process.env.P99_WEB_STILLS || "";
const HOLD = Number(process.env.P99_WEB_HOLD || 0);
const HERE = dirname(fileURLToPath(import.meta.url));
const WEB = join(HERE, "../../../worker/src/web");
const ADA = { email: "ada@example.com", name: "Ada Lovelace" };
const GRACE = { email: "grace@example.com", name: "Grace Hopper" };
const ALAN = { email: "alan@example.com", name: "Alan Turing" };
const MARY = { email: "mary@example.com", name: "Mary Jackson" };
const KATE = { email: "kate@example.com", name: "Katherine Johnson" };
const LANES = { planned: "Planned", wip: "In progress", val: "Validating", rel: "Releasing", done: "Done" };
const SIZES = [[2560, 1440], [1440, 900], [1280, 1440], [1032, 1376], [1376, 1032], [393, 852], [852, 393]];
const RICH = "The total does not update after a coupon is removed";
const BODY = [
  "Removing a coupon from the cart leaves the old total on screen.",
  "",
  "**Steps**",
  "",
  "1. Add the winter scarf to the cart.",
  "2. Apply `WINTER10`, then remove it.",
  "3. The total still shows **€35.10** instead of **€39.00**.",
  "",
  "A reload shows the right total. Seen on the phone and on the computer.",
].join("\n");

const SHOP = {
  Checkout: [
    ["bug", "val", RICH, GRACE, null, 1],
    ["bug", null, "Apple Pay sheet opens twice on the second tap", null],
    ["feature", "planned", "Pay later option for orders over 100", ALAN, null, 12],
    ["bug", "wip", "Coupon field turns away lowercase codes", ADA],
    ["task", "rel", "Remember the last shipping address", MARY],
    ["task", "done", "Move the terms checkbox above the button", ADA, "check"],
    ["bug", "val", "Postcode field rejects codes with a space", KATE, "cross"],
  ],
  Store: [
    ["feature", null, "Size guide beside every clothing photo", MARY],
    ["bug", "wip", "Sold-out sizes can still be added to the cart", GRACE, null, 0],
    ["task", "planned", "Winter banner and the new collection page", KATE, null, 3],
    ["question", null, "Should gift cards show in the search results?", null],
    ["task", "done", "Product photos stay blurry on slow connections", ALAN, "check"],
  ],
  Stock: [
    ["task", "wip", "Count the stock in aisle 4 before the holiday rush", ALAN, null, 0],
    ["bug", "planned", "Returned items are not added back to stock", MARY],
    ["improvement", "val", "Warn when stock drops under five", GRACE, "check"],
    ["task", "rel", "Barcode labels for the new shelves", ADA],
  ],
  App: [
    ["bug", "wip", "Search on the phone forgets the size filter after going back", GRACE],
    ["bug", null, "Keyboard covers the promo code field", null],
    ["feature", "planned", "Wish list that syncs with the website", ALAN],
    ["task", "rel", "Release 2.4 to the stores", KATE],
    ["bug", "done", "Crash when rotating on the order screen", MARY, "check"],
  ],
  Returns: [
    ["question", "planned", "Can returns go back on the shelf before they are checked?", GRACE],
    ["improvement", "wip", "Import the new supplier price list for January", KATE],
    ["task", "done", "Print return labels in batches", ALAN],
  ],
  Site: [
    ["bug", "val", "Contact form sends the message twice", MARY],
    ["bug", null, "Footer links wrap under the cookie notice", ALAN],
    ["task", "done", "Compress the photos on the pricing page", GRACE, "check"],
  ],
};
const LAB = {
  Website: [
    ["bug", null, "Hero image crops the logo on wide screens", null],
    ["feature", "planned", "Add a dark mode switch to the header", GRACE],
    ["task", "wip", "Move the blog to the new page template", ADA],
    ["bug", "val", "Delivery date shown before payment", GRACE],
  ],
  Docs: [
    ["task", "planned", "Record a two minute tour of the board", ALAN],
    ["question", null, "Should the API page show curl and JavaScript side by side?", KATE],
    ["task", "done", "Split the long setup page in three", MARY, "check"],
  ],
};
const OLD = { Newsletter: [["task", "planned", "Pick a new template for the monthly letter", ALAN], ["bug", null, "Unsubscribe link opens a blank page", null]] };
const PARKED = { Kiosk: [["task", "planned", "Shop kiosk shows prices without tax", MARY]] };

const sha = (b) => createHash("sha256").update(b).digest("hex");
let SKEW = 0;
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

function signed(space, method, path, body, who = ADA, agent = false) {
  const bytes = body === undefined ? Buffer.alloc(0) : Buffer.isBuffer(body) ? body : Buffer.from(JSON.stringify(body));
  const hash = sha(bytes);
  const actor = Buffer.from(JSON.stringify({ email: who.email, name: who.name, agent, ...(agent ? { via: "claude-code" } : {}) })).toString("base64url");
  const ts = Math.floor(Date.now() / 1000) + SKEW;
  const sig = createHmac("sha256", space.key).update(`v1\n${ts}\n${method}\n${path}\n${actor}\n${hash}`).digest("hex");
  const headers = { "x-p99-version": "5.0.0", "x-p99-key-id": "p99", "x-p99-auth": `v1 ts=${ts},sig=${sig}`, "x-content-sha256": hash, "x-p99-actor": actor };
  if (bytes.length) headers["content-type"] = Buffer.isBuffer(body) ? "image/png" : "application/json";
  return fetch(space.base + path, { method, headers, body: bytes.length ? bytes : undefined }).then(async (r) => {
    const text = await r.text();
    const json = text ? JSON.parse(text) : null;
    if (r.status >= 300) throw new Error(`${method} ${path}: ${r.status} ${text}`);
    return json;
  });
}

const ASKED = "Pay later option for orders over 100";

async function seed(space, deck, keys) {
  for (const [project, list] of Object.entries(deck)) {
    await signed(space, "POST", "/_p99/v1/projects", { name: project }).catch(() => null);
    for (const [kind, lane, title, who, mark, due] of list) {
      const by = who || [GRACE, ALAN, MARY][title.length % 3];
      const agent = title.length % 4 === 0;
      const card = (await signed(space, "POST", "/_p99/v1/cards", { client_uid: randomUUID(), project, kind, title, body: title === RICH ? BODY : "" }, by, agent)).card;
      keys[title] = card.key;
      if (lane) await signed(space, "POST", "/_p99/v1/move", { key: card.key, from: "New", to: LANES[lane] }, ADA, title.length % 5 === 0);
      if (who) await signed(space, "PATCH", `/_p99/v1/issues/${card.key}`, { assignee: "me" }, who);
      if (due !== undefined) await signed(space, "PATCH", `/_p99/v1/issues/${card.key}`, { due: day(due) });
      if (mark) await signed(space, "PATCH", `/_p99/v1/issues/${card.key}`, { mark, note: mark === "check" ? "Looks right on the phone too" : "Still wrong on the March invoices" });
    }
  }
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAGklEQVR4nGNk+M+AFTDhEh9VMKoAH8AaQgAAZ9wBFRbPtj8AAAAASUVORK5CYII=", "base64");

async function talk(space, key, me) {
  const say = (who, body, agent = false) => signed(space, "POST", `/_p99/v1/cards/${key}/comments`, { client_uid: randomUUID(), body }, who, agent);
  const a = await say(ALAN, "Happens every time on the cart page. The checkout page itself is right.");
  await signed(space, "PUT", `/_p99/v1/issues/${key}/attachments/${randomUUID()}?name=cart-total.png&comment=${a.id}`, PNG, ALAN).catch(() => null);
  const b = await say(MARY, "Reproduced. The cart keeps the discount it read when the page opened, and removing the coupon does not ask for the total again.", true);
  await say(KATE, "Customers wrote about this twice today. Can it go out before the weekend?");
  await say(GRACE, `Fix is on the test shop. @${me} can you check it there?`);
  for (const [who, emoji] of [[ADA, "👍"], [KATE, "👍"], [ALAN, "🎉"]]) await signed(space, "PUT", `/_p99/v1/issues/${key}/comments/${b.id}/reactions/${encodeURIComponent(emoji)}`, undefined, who).catch(() => null);
}

function fileOf(path) {
  const look = readFileSync(join(WEB, "look.json"), "utf8");
  const name = path.replace(/^\/(id\/web|_p99)\//, "");
  if (name === "look.js") return ["text/javascript", lookModule(look)];
  if (name === "p99.css") return ["text/css", lookCss(look) + readFileSync(join(WEB, "p99.css"), "utf8")];
  if (name === "first.css") {
    const css = lookCss(look) + readFileSync(join(WEB, "p99.css"), "utf8");
    const tokens = css.slice(0, css.indexOf("[hidden]")).split(":host").join(":root");
    const dark = lookDark(look);
    return ["text/css", tokens + readFileSync(join(WEB, "app-first.css"), "utf8") + `:root[data-look=dark],:root[data-look=dark] .front-host{${dark}color-scheme:dark}\n@media (prefers-color-scheme:dark){:root[data-look=auto],:root[data-look=auto] .front-host{${dark}color-scheme:dark}}\n`];
  }
  if (!/^[a-z-]+\.(js|css)$/.test(name) || name === "early.js" || !existsSync(join(WEB, name))) return null;
  return [name.endsWith(".css") ? "text/css" : "text/javascript", readFileSync(join(WEB, name), "utf8").split("__P99_VERSION__").join("dev")];
}

export default async function (kit) {
  if (!OUT) return;
  mkdirSync(OUT, { recursive: true });
  const pair = await kit.pair();
  const shop = pair.beta, lab = pair.alpha;
  const keys = {};
  await signed(shop, "POST", "/_p99/v1/projects", { name: "Kiosk" }).catch(() => null);
  await seed(shop, PARKED, keys);
  await signed(shop, "PATCH", "/_p99/v1/projects/Kiosk", { archived: true });
  await shop.clock({ at: new Date(Date.now() - 30 * 864e5).toISOString() });

  await seed(shop, OLD, keys);

  await shop.clock({ real: true });
  await seed(shop, SHOP, keys);
  await seed(lab, LAB, keys);
  const code = (space) => signed(space, "POST", "/_p99/v1/codes", { name: GRACE.name, email: GRACE.email, grant: { space: true }, role: "owner", totp: false, mail: false });
  const codes = { shop: await code(shop), lab: await code(lab) };
  for (const who of [ALAN, MARY, KATE]) for (const s of [shop, lab]) await signed(s, "POST", "/_p99/v1/codes", { name: who.name, email: who.email, grant: { space: true }, role: "editor", totp: false, mail: false }).catch(() => null);

  let seen = 0;
  const mailed = async (q) => {
    for (let i = 0; i < 80; i++) {
      const box = kit.mail.inbox(GRACE.email);
      if (box.length > seen) {
        seen = box.length;
        const c = /code is (\d{6})\./.exec(box.at(-1).text)?.[1];
        if (c) return c;
      }
      await q.waitForTimeout(100);
    }
    throw new Error("no sign-in code arrived");
  };
  const p = await kit.page({ viewport: { width: 1400, height: 1000 } });
  await p.goto(`${pair.door}/`);
  await p.locator("form.front-signin input[name=email]").fill(GRACE.email);
  await p.locator("form.front-signin button[type=submit]").click();
  await p.locator("form.front-signin input[name=code]").waitFor();
  await p.locator("form.front-signin input[name=code]").fill(await mailed(p));
  const step = p.locator("form.front-name");
  await p.waitForFunction(() => document.querySelector("form.front-name") || document.querySelector(".front-spaces"), null, { timeout: 20000 });
  if (await step.count()) { await step.locator(".front-keep").click(); await step.waitFor({ state: "detached" }); }
  await p.locator(".front-spaces").waitFor();
  for (const [name, where] of [["Example Shop", "shop"], ["Ada's Lab", "lab"]]) {
    await p.locator(".front-space", { hasText: name }).click();
    await p.locator("form.front-join input[name=code]").fill(codes[where].secret);
    await p.locator("form.front-join button[type=submit]").click();
    await p.waitForFunction(() => document.getElementById("app").dataset.screen === "board", null, { timeout: 30000 });
    await p.goto(`${pair.door}/#spaces`);
    await p.locator(".front-spaces").waitFor();
  }
  const me = await p.evaluate(() => fetch("/id/api/profile", { headers: { "X-P99-App": "1", Authorization: "Bearer " + JSON.parse(localStorage.getItem("p99:door")).token } }).then((r) => r.json()).then((d) => (d.profile || d).username, () => null)) || GRACE.email.split("@")[0];
  await talk(shop, keys[RICH], me);
  await signed(shop, "POST", `/_p99/v1/cards/${keys["Sold-out sizes can still be added to the cart"]}/comments`, { client_uid: randomUUID(), body: `@${me} can you look at the size picker?` }, KATE);
  await signed(shop, "POST", `/_p99/v1/cards/${keys[ASKED]}/comments`, { client_uid: randomUUID(), body: "Could this go out before the January sale?" }, ALAN);
  await signed(shop, "POST", `/_p99/v1/cards/${keys[ASKED]}/ask`, { text: "Alan wants pay-later live before the January sale; I propose turning it on for orders over 100 in Checkout only, behind the existing payment switch." }, GRACE, true);
  await signed(shop, "POST", `/_p99/v1/cards/${keys["Apple Pay sheet opens twice on the second tap"]}/handling`, { state: "working" }, GRACE, true);
  const kept = await p.evaluate(() => Object.fromEntries(Object.keys(localStorage).filter((k) => k.startsWith("p99:door")).map((k) => [k, localStorage.getItem(k)])));
  await p.context().close();
  writeFileSync(join(OUT, "fixture.json"), JSON.stringify({ door: pair.door, me, keys, shop: { base: shop.base, key: shop.key }, lab: { base: lab.base, key: lab.key } }, null, 1));

  const page = async (o, look) => {
    const q = await kit.page(o);
    q.errs = [];
    q.on("pageerror", (e) => q.errs.push(String(e && e.stack)));
    q.on("console", (m) => { if (m.type() === "error") q.errs.push(m.text()); });
    await q.context().route((u) => u.hostname === new URL(pair.door).hostname && /^\/(_p99|id\/web)\/[a-z-]+\.(js|css)$/.test(u.pathname), (route) => {
      const got = fileOf(new URL(route.request().url()).pathname);
      return got ? route.fulfill({ status: 200, contentType: got[0], body: got[1], headers: { "cache-control": "no-store" } }) : route.continue();
    });
    await q.goto(`${pair.door}/#spaces`);
    await q.evaluate(([all, look]) => { for (const [k, v] of Object.entries(all)) localStorage.setItem(k, v); localStorage.setItem("p99:look", look); localStorage.setItem("p99:notice-asked", "1"); }, [kept, look]);
    return q;
  };
  const shownBoard = (q) => q.waitForFunction(() => {
    const r = document.querySelector("p99-root.app-board")?.shadowRoot;
    return r && r.querySelector(".p99-card[data-id]");
  }, null, { timeout: 30000 });
  const sheetOpen = (q) => q.waitForFunction(() => document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open [data-view=item] .p99-thread"), null, { timeout: 30000 });
  const rich = `${pair.door}/beta-handle/${keys[RICH]}`;

  const shoot = async (only) => {
    const dir = join(OUT, "shots");
    mkdirSync(dir, { recursive: true });
    const done = [];
    for (const look of ["light", "dark"]) {
      for (const [w, hgt] of SIZES) {
        const tag = `${w}x${hgt}`;
        if (only && !only.some((x) => tag.includes(x) || x === look)) continue;
        const phone = w < 900 || hgt < 500;
        const q = await page({ viewport: { width: w, height: hgt }, colorScheme: look, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone }, look);
        const at = async (name) => {
          await q.waitForTimeout(700);
          const file = join(dir, `${tag}-${look}-${name}.png`);
          await q.screenshot({ path: file });
          done.push(file);
        };
        try {
          await q.goto(`${pair.door}/beta-handle`);
          await shownBoard(q);
          await q.mouse.move(1, 1);
          await at("board");
          const before = await q.evaluate(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-col")].map((l) => Math.round(l.getBoundingClientRect().width)).join(","));
          await q.goto(rich);
          await sheetOpen(q);
          await at("card");
          const after = await q.evaluate(() => [...document.querySelector("p99-root.app-board").shadowRoot.querySelectorAll(".p99-col")].map((l) => Math.round(l.getBoundingClientRect().width)).join(","));
          if (before !== after) writeFileSync(join(dir, `${tag}-${look}-REFLOW.txt`), before + "\n" + after + "\n");
          if (w === 393) {
            await q.evaluate(() => {
              const r = document.querySelector("p99-root.app-sheet").shadowRoot;
              const box = r.querySelector(".p99-panel.is-open .p99-comment-form textarea");
              box.focus();
              box.value = "Thanks! Can you check this one too @gr";
              box.dispatchEvent(new InputEvent("input", { bubbles: true, data: "r", inputType: "insertText" }));
            });
            await at("mention");
            await q.goto(`${pair.door}/beta-handle?pick=waiting`);
            await shownBoard(q).catch(() => null);
            await at("waiting");
          }
        } catch (e) {
          writeFileSync(join(dir, `${tag}-${look}-ERROR.txt`), String(e && e.stack) + "\n" + (q.errs || []).join("\n"));
        }
        await q.context().close();
      }
    }
    return done;
  };

  const peopleShots = async () => {
    const dir = join(OUT, "shots");
    mkdirSync(dir, { recursive: true });
    const done = [];
    for (const look of ["light", "dark"]) {
      for (const [w, hgt, menu] of [[1440, 900, ".rail .app-space-pick"], [1032, 1376, ".irail .space-spot"], [393, 852, ".p99-bar-space"]]) {
        const phone = w < 900;
        const q = await page({ viewport: { width: w, height: hgt }, colorScheme: look, deviceScaleFactor: 1, isMobile: phone, hasTouch: phone }, look);
        const at = async (name) => {
          await q.waitForTimeout(500);
          const file = join(dir, `${w}x${hgt}-${look}-${name}.png`);
          await q.screenshot({ path: file });
          done.push(file);
        };
        const inBoard = (fn, arg) => q.evaluate(([src, arg]) => (0, eval)(src)(document.querySelector("p99-root.app-board").shadowRoot, arg), ["(" + String(fn) + ")", arg]);
        try {
          await q.goto(`${pair.door}/beta-handle`);
          await shownBoard(q);
          await inBoard((r, sel) => r.querySelector(sel).click(), menu);
          await q.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.dialog [data-act="people"]'), null, { timeout: 15000 });
          await inBoard((r) => r.querySelector('.dialog [data-act="people"]').click());
          await q.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".dialog .team .team-row"), null, { timeout: 15000 });
          await q.mouse.move(1, 1);
          await at("people");
          await inBoard((r) => r.querySelector(".team-invite").click());
          await q.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-form"), null, { timeout: 15000 });
          await inBoard((r) => { r.querySelector(".team-form input[name=team-name]").value = "Edsger Dijkstra"; r.querySelector(".team-form input[name=team-email]").value = "edsger@example.com"; r.querySelector('.team-scope [data-scope="Checkout"]')?.click(); });
          await at("invite");
        } catch (e) {
          writeFileSync(join(dir, `${w}x${hgt}-${look}-PEOPLE-ERROR.txt`), String(e && e.stack));
        }
        await q.context().close();
      }
    }
    return done;
  };

  const askShots = async () => {
    const dir = join(OUT, "shots");
    mkdirSync(dir, { recursive: true });
    const done = [];
    for (const [w, hgt] of [[1440, 900], [393, 852]]) {
      const phone = w < 900;
      const q = await page({ viewport: { width: w, height: hgt }, colorScheme: "light", deviceScaleFactor: 1, isMobile: phone, hasTouch: phone }, "light");
      const at = async (name) => {
        await q.waitForTimeout(500);
        const file = join(dir, `${w}x${hgt}-light-${name}.png`);
        await q.screenshot({ path: file });
        done.push(file);
      };
      try {
        await q.goto(`${pair.door}/beta-handle?pick=waiting`);
        await q.waitForFunction(() => !!document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".askline"), null, { timeout: 30000 });
        await q.mouse.move(1, 1);
        await at("ask-waiting");
        await q.goto(`${pair.door}/beta-handle/${keys[ASKED]}`);
        await q.waitForFunction(() => !!document.querySelector("p99-root.app-sheet")?.shadowRoot?.querySelector(".p99-panel.is-open .p99-field-handling"), null, { timeout: 30000 });
        await at("ask-card");
      } catch (e) {
        writeFileSync(join(dir, `${w}x${hgt}-light-ASK-ERROR.txt`), String(e && e.stack) + "\n" + (q.errs || []).join("\n"));
      }
      await q.context().close();
    }
    return done;
  };

  const sheet = async (look) => {
    const dir = join(OUT, "shots");
    const files = readdirSync(dir).filter((f) => f.endsWith(`.png`) && f.includes(`-${look}-`)).sort((a, b) => {
      const [aw] = a.split("x").map(Number), [bw] = b.split("x").map(Number);
      return bw - aw || a.localeCompare(b);
    });
    const q = await kit.page({ viewport: { width: 2400, height: 1000 } });
    const tiles = files.map((f) => `<figure><figcaption>${f.replace(".png", "")}</figcaption><img src="data:image/png;base64,${readFileSync(join(dir, f)).toString("base64")}"></figure>`).join("");
    await q.setContent(`<!doctype html><style>body{margin:0;padding:16px;background:#3a3d42;font:600 18px system-ui;color:#fff;width:2368px}main{display:flex;flex-wrap:wrap;gap:16px;align-items:flex-start}figure{margin:0;display:flex;flex-direction:column;gap:6px}img{display:block;max-width:${2368}px;max-height:900px;width:auto;height:auto;border:1px solid #555}figure img{zoom:var(--z)}</style><h1 style="margin:0 0 12px;font-size:24px">P99 web board, ${look}</h1><main>${tiles}</main>`);
    await q.evaluate(() => {
      for (const img of document.images) {
        const w = img.naturalWidth, h = img.naturalHeight;
        const k = Math.min(1, w >= 2000 ? 1150 / w : w >= 1000 ? 570 / w : h > 800 ? 420 / h : 760 / w);
        img.style.width = Math.round(w * k) + "px";
        img.style.height = Math.round(h * k) + "px";
      }
    });
    await q.waitForTimeout(300);
    const file = join(OUT, `sheet-web-${look}.png`);
    await q.screenshot({ path: file, fullPage: true });
    await q.context().close();
    return file;
  };

  const codeShots = async () => {
    const dir = join(OUT, "shots");
    mkdirSync(dir, { recursive: true });
    const done = [];
    for (const look of ["light", "dark"]) {
      for (const [w, hgt] of [[1440, 900], [393, 852]]) {
        const phone = w < 900;
        const q = await page({ viewport: { width: w, height: hgt }, colorScheme: look, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone }, look);
        const at = async (name, wait) => {
          await q.waitForTimeout(wait ?? 600);
          const file = join(dir, `${w}x${hgt}-${look}-${name}.png`);
          await q.screenshot({ path: file });
          done.push(file);
        };
        try {
          await q.evaluate(() => { localStorage.removeItem("p99:door:beta-handle"); });
          await q.goto(`${pair.door}/beta-handle`);
          await q.locator("form.front-join").waitFor();
          await q.locator("form.front-join input[name=code]").fill("p99c_7Hq2-example-invite-code");
          await q.locator("form.front-join input[name=code]").blur();
          await at("join-masked");
          await q.locator("form.front-join .app-eye").click();
          await q.locator("form.front-join input[name=code]").blur();
          await at("join-shown");
          await q.evaluate((look) => { const keep = localStorage.getItem("p99:look"); localStorage.clear(); localStorage.setItem("p99:look", keep || look); }, look);
          await q.goto(`${pair.door}/`);
          await q.locator("form.front-signin input[name=email]").fill("pat@example.com");
          await q.locator("form.front-signin button[type=submit]").click();
          await q.locator("form.front-signin .app-digits").waitFor();
          await at("code-empty");
          await q.keyboard.type("418");
          await at("code-typing");
          await q.keyboard.type("000");
          await q.locator("form.front-signin .app-error:not([hidden])").waitFor();
          await q.locator("form.front-signin .app-digits.shake").waitFor({ state: "detached" }).catch(() => null);
          await at("code-wrong", 200);
        } catch (e) {
          writeFileSync(join(dir, `${w}x${hgt}-${look}-codes-ERROR.txt`), String(e && e.stack) + "\n" + (q.errs || []).join("\n"));
        }
        await q.context().close();
      }
    }
    return done;
  };

  const go = join(OUT, ".go");
  const run = async (raw) => {
    const only = raw.trim() ? raw.trim().split(/\s+/) : null;
    rmSync(join(OUT, ".done"), { force: true });
    if (!only) rmSync(join(OUT, "shots"), { recursive: true, force: true });
    const shot = only && only.includes("codes") ? [] : await shoot(only);
    if (only && only.includes("codes")) shot.push(...(await codeShots()));
    if (!only || only.includes("people")) shot.push(...(await peopleShots()));
    if (!only || only.includes("asks")) shot.push(...(await askShots()));
    const sheets = only && !only.includes("sheets") ? [] : [await sheet("light"), await sheet("dark")];
    writeFileSync(join(OUT, ".done"), shot.concat(sheets).join("\n") + "\n");
  };
  if (!HOLD) return run("");
  const until = Date.now() + HOLD * 60000;
  writeFileSync(join(OUT, ".ready"), "ready\n");
  while (Date.now() < until && !existsSync(join(OUT, ".stop"))) {
    if (existsSync(go)) {
      const raw = readFileSync(go, "utf8");
      rmSync(go, { force: true });
      try { await run(raw); } catch (e) { writeFileSync(join(OUT, ".done"), "ERROR " + (e && e.stack) + "\n"); }
    }
    await new Promise((r) => setTimeout(r, 300));
  }
}

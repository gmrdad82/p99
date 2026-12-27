import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { sealFor } from "../src/media.js";
import { DOOR, serveFront } from "./front-stage.mjs";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";
import { doorModule } from "./web-text.mjs";

const { doorCsp } = await doorModule();
const SPACE = "https://99.example.com";
const PAGE = "<!doctype html><title>Plan</title><h1>The plan</h1><script>document.body.dataset.ran = 'yes'</script>";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const PDF = (() => {
  const text = "BT /F1 40 Tf 60 150 Td (THE PLAN) Tj ET";
  const parts = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>", "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 300]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>", `<</Length ${text.length}>>stream\n${text}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"];
  let out = "%PDF-1.4\n";
  const at = parts.map((part, i) => { const start = out.length; out += `${i + 1} 0 obj${part}endobj\n`; return `${String(start).padStart(10, "0")} 00000 n \n`; });
  return `${out}xref\n0 6\n0000000000 65535 f \n${at.join("")}trailer<</Size 6/Root 1 0 R>>\nstartxref\n${out.length}\n%%EOF`;
})();

const FILE = `${SPACE}/_p99/view/3/0/1893456000/${"0".repeat(32)}`;

function space(board, body = PAGE, type = "text/html; charset=utf-8") {
  const headers = { "content-type": type, "x-content-type-options": "nosniff", "content-security-policy": sealFor(board) };
  return { url: FILE, answer: () => new Response(body, { headers }) };
}

async function fulfilled(route, response) {
  const headers = Object.fromEntries(response.headers);
  delete headers["content-length"];
  return route.fulfill({ status: response.status, headers, body: Buffer.from(await response.arrayBuffer()) });
}

const framed = (page, url) => page.frames().find((f) => f.url() === url)?.evaluate(() => [document.querySelector("h1")?.textContent ?? null, document.body.dataset.ran ?? null, origin]).catch(() => null);

async function look(size, file, attachment, run) {
  const reply = (s, method, path) => path === "/issues/TSK-1" && {
    issue: { key: "TSK-1", id: 1, kind: "task", title: "A card with a plan", body: "See the file.", stage: "new", status: "new", label: "New", project: "Checkout", host: "shop.example.com", created_at: "2026-12-01T09:00:00Z", updated_at: "2026-12-01T09:00:00Z", reporter: { name: "Ada Lovelace", username: "ada.lovelace", email: "ada@example.com" }, assignee: null, markable: false, editable: true, page: {} },
    comments: [], events: [], attachments: [{ id: 3, role: "file", view: file.url, ...attachment }],
  };
  const { ctx, page, errors } = await openSpaces(browser, { ...size, reply });
  try {
    await page.route((url) => /^chrome/.test(url.protocol), (route) => route.continue());
    await page.route(`${SPACE}/_p99/view/**`, async (route) => fulfilled(route, await file.answer()));
    await page.route(`${DOOR}/northwind/TSK-1`, (route) => serveFront({ request: () => route.request(), fulfill: (o) => route.fulfill({ ...o, headers: { "content-security-policy": doorCsp(new URL(DOOR)) } }) }, new URL("/", DOOR)));
    await page.goto(`${DOOR}/northwind/TSK-1`);
    await page.locator(".p99-files .p99-tile").first().click({ timeout: 15000 });
    await page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot?.querySelector("iframe")), null, { timeout: 5000 });
    await page.waitForTimeout(400);
    await run(page);
    assert.deepEqual(errors.filter((e) => !/The document is sandboxed|reading 'setItem'|'localStorage' property from 'Window': Access is denied/.test(e)), []);
  } finally {
    await ctx.close();
  }
}

for (const [name, size] of [["phone", { width: 390, height: 844, phone: true }], ["desktop", { width: 1440, height: 900 }]]) {
  test(`a file on a card opens in the viewer on the shared board, on a ${name}`, async () => {
    const file = space(DOOR);
    await look(size, file, { name: "plan.html", type: "text/html", bytes: PAGE.length }, async (page) => {
      assert.deepEqual(await framed(page, file.url), ["The plan", "yes", "null"], "it shows, runs and has no origin of its own");
    });
  });

  test(`a PDF on a card opens in the browser's own PDF viewer on the shared board, with a new tab and Download beside it, on a ${name}`, async (t) => {
    const file = space(DOOR, PDF, "application/pdf");
    await look(size, file, { name: "plan.pdf", type: "application/pdf", bytes: PDF.length }, async (page) => {
      const bar = await page.evaluate(() => {
        const root = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x.querySelector("iframe"));
        const shown = [...root.querySelectorAll(".p99-sealed-bar :is(a, button)")].map((e) => [e.textContent.trim(), e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().right <= innerWidth]);
        return { shown, href: root.querySelector(".p99-sealed-bar a").href, sandbox: root.querySelector("iframe").hasAttribute("sandbox") };
      });
      assert.deepEqual(bar.shown.slice(0, 2), [["Open in a new tab", true], ["Download", true]]);
      assert.deepEqual([bar.href, bar.sandbox], [file.url, false]);
      if (process.env.VIEW_SHOTS) { await page.waitForTimeout(1500); await page.screenshot({ path: `${process.env.VIEW_SHOTS}/pdf-${name}.png` }); }
      if (!(await page.evaluate(() => navigator.pdfViewerEnabled))) return t.diagnostic("this browser has no PDF viewer");
      const drawn = () => page.frames().filter((f) => f.url() === file.url).length === 2 && page.frames().some((f) => f.url().startsWith("chrome-extension://"));
      for (let i = 0; i < 60 && !drawn(); i++) await page.waitForTimeout(100);
      assert.ok(drawn(), "the browser's own viewer took the file and drew it");
    });
  });
}

async function frame(from, to, answer, csp) {
  const ctx = await browser.newContext();
  try {
    const page = await ctx.newPage();
    await page.route("**/*", async (route) => {
      if (route.request().url() === to) return fulfilled(route, await answer());
      return route.fulfill({ status: 200, headers: { "content-type": "text/html", ...(csp ? { "content-security-policy": csp } : {}) }, body: `<iframe src="${to}"></iframe>` });
    });
    await page.goto(from);
    await page.waitForTimeout(300);
    return (await framed(page, to)) ?? null;
  } finally {
    await ctx.close();
  }
}

test("no other site can frame a space's file, nor can the shared board of a space that isn't linked to it", async () => {
  const linked = space(DOOR);
  const apart = space(null);
  assert.ok(await frame(`${DOOR}/`, linked.url, linked.answer));
  assert.ok(await frame(`${SPACE}/`, linked.url, linked.answer), "the space's own board as before");
  for (const other of ["https://elsewhere.example.net/", "https://p99.example.com.example.net/", "https://sub.p99.example.com/"]) assert.equal(await frame(other, linked.url, linked.answer), null, other);
  assert.equal(await frame(`${DOOR}/`, apart.url, apart.answer), null);
  assert.ok(await frame(`${SPACE}/`, apart.url, apart.answer));
});

test("the shared board frames a space's signed files and nothing else", async () => {
  const csp = doorCsp(new URL(DOOR));
  const open = async () => new Response(PAGE, { headers: { "content-type": "text/html" } });
  assert.ok(await frame(`${DOOR}/`, `${SPACE}/_p99/view/3/0/1/a`, open, csp));
  for (const url of [`${SPACE}/`, `${SPACE}/_p99/connect/authorize`, `${DOOR}/id/link`, "http://99.example.com/_p99/view/3/0/1/a"]) assert.equal(await frame(`${DOOR}/`, url, open, csp), null, url);
});

test("only a plain board address enters the policy of a file", () => {
  const own = sealFor(null);
  assert.match(own, /frame-ancestors 'self'$/);
  for (const bad of ["", "https://*", "https://a.example.com;script-src *", "https://a.example.com *", "http://p99.example.com", "https://a.example.com/path", "javascript:1"]) assert.equal(sealFor(bad), own, bad);
  assert.equal(sealFor("https://p99.example.com"), `${own} https://p99.example.com`);
  assert.equal(sealFor("http://127.0.0.1:8799"), `${own} http://127.0.0.1:8799`);
});

test("a space names its linked board in the policy of a signed file", () => {
  const text = readFileSync(new URL("../src/worker.js", import.meta.url), "utf8");
  const view = text.slice(text.indexOf("const SIGNED_VIEW = {"), text.indexOf("const SIGNED_MEDIA = {"));
  assert.match(view, /"content-security-policy": sealFor\(doorUrl\(env\)\),/);
  assert.match(text, /import \{[^}]*\bdoorUrl\b[^}]*\} from "\.\/kit\.js";/);
});

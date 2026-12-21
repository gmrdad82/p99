import { request } from "node:http";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const POLICY = (hash, script) =>
  `default-src 'none'; script-src 'self' 'sha256-${script}'; style-src 'self' 'sha256-${hash}'; img-src 'self' data: blob: https:; media-src 'self' https:; font-src 'self'; object-src 'none'; frame-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`;

export async function cspChecks({ check, get }) {
  await check("the app page's CSP allows exactly its one inline critical style and its one hand-off script, by the sha256 of each block as served", async () => {
    const pages = [await get("/"), await get("/", "__Host-p99=" + "a".repeat(43))];
    const hashes = new Set();
    for (const page of pages) {
      assert.equal(page.status, 200, page.text);
      assert.equal((page.text.match(/<style\b/g) || []).length, 1, "one inline style block");
      const block = /<style>([\s\S]*?)<\/style>/.exec(page.text);
      assert.ok(block && block[1].length > 0, "the inline style has no attributes and is not empty");
      assert.ok(!block[1].includes("\r"), "the block is LF only, as the browser hashes it");
      const hash = createHash("sha256").update(block[1], "utf8").digest("base64");
      const inline = [...page.text.matchAll(/<script>([\s\S]*?)<\/script>/g)];
      assert.equal(inline.length, 1, "one inline script, the hand-off");
      assert.match(inline[0][1], /#hop=/);
      const script = createHash("sha256").update(inline[0][1], "utf8").digest("base64");
      assert.equal(page.headers["content-security-policy"], POLICY(hash, script));
      assert.match(page.text, /<div class="app-hand" id="app-hand" role="status"/);
      assert.ok(!/unsafe-/.test(page.headers["content-security-policy"]));
      assert.ok(!/\sstyle=/.test(page.text), "no style attributes");
      for (const tag of page.text.match(/<script\b[^>]*>/g) || []) if (tag !== "<script>") assert.match(tag, /\ssrc="\/_p99\/app\.js\?v=[^"]+"/);
      assert.match(page.text, /<link rel="stylesheet" id="app-css" href="\/_p99\/app\.css\?v=[^"]+" media="print">/);
      hashes.add(hash);
    }
    assert.equal(hashes.size, 1, "signed in and signed out share one block");
    const css = await get("/_p99/app.css?v=dev");
    assert.equal(css.status, 200);
    assert.equal(css.headers["content-security-policy"], pages[0].headers["content-security-policy"]);
  });
}

export function getter(host, port) {
  return (path, cookie) =>
    new Promise((resolve, reject) => {
      const headers = { host };
      if (cookie) headers.cookie = cookie;
      const req = request({ host: "127.0.0.1", port, path, method: "GET", headers }, (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () => resolve({ status: res.statusCode, headers: res.headers, text: Buffer.concat(chunks).toString("utf8") }));
      });
      req.on("error", reject);
      req.end();
    });
}

import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boardShown, inBoard, launch, open } from "../../render/web/busy/stage.mjs";

const ROLL_MS = Number(/^const ROLL_MS = (\d+);$/m.exec(readFileSync(new URL("../src/web/board.js", import.meta.url), "utf8"))[1]);
const HOME = "https://juniper.example.com/_p99/";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const until = async (page, fn, arg, said) => {
  const end = Date.now() + 15000;
  while (!(await inBoard(page, fn, arg))) {
    assert.ok(Date.now() < end, "never: " + said);
    await page.waitForTimeout(30);
  }
};
const laneOf = (page, key) => inBoard(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`)?.closest(".p99-col").dataset.word, key);

async function stand(height = 1220) {
  const { ctx, page, errors } = await open(browser, { width: 1950, height, path: "/juniper", settle: 100 });
  await boardShown(page);
  const st = { board: null, hold: null, fail: 0, socks: [], read: null };
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { st.socks.push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route(/\/_p99\/api\//, async (route) => {
    const q = route.request(), headers = { "access-control-allow-origin": "https://p99.example.com", "content-type": "application/json" };
    if (st.board && q.url().startsWith(HOME) && q.method() === "GET" && /\/api\/board$/.test(new URL(q.url()).pathname)) {
      await st.read?.();
      return route.fulfill({ status: 200, headers, body: JSON.stringify(st.board) });
    }
    if (/\/move$/.test(new URL(q.url()).pathname) && q.method() === "POST") {
      await st.hold;
      if (st.fail) return route.fulfill({ status: st.fail, headers, body: JSON.stringify({ error: "refused" }) });
    }
    return route.fallback();
  });
  const read = page.waitForResponse((r) => r.url().startsWith(HOME) && /\/api\/board$/.test(new URL(r.url()).pathname) && r.request().method() === "GET");
  await page.reload();
  st.board = await (await read).json();
  await boardShown(page);
  await until(page, (r) => r.querySelector(".p99-live").dataset.state === "live", null, "live");
  const reread = async (key) => {
    st.board.cards.find((c) => c.key === key).handling = { state: "working", on: null, at: "2026-12-19T09:59:00Z" };
    for (const ws of st.socks) try { ws.send(JSON.stringify({ type: "comment", key })); } catch (e) {}
    await until(page, (r, k) => !!r.querySelector(`.p99-card[data-key="${k}"] .say`), key, "the status of " + key);
  };
  const lanes = async (key) => {
    await inBoard(page, (r, k) => r.querySelector(`.p99-card[data-key="${k}"]`).focus(), key);
    await page.keyboard.press("m");
    await until(page, (r) => !!r.querySelector(".over:not(.out) .prow"), null, "the lane picker");
  };
  return { ctx, page, st, errors, reread, lanes };
}

test("a card moved by keys keeps the keyboard when the board is read again while its lane picker is open", async () => {
  const { ctx, page, errors, reread, lanes } = await stand();
  await lanes("BUG-31");
  await reread("TSK-41");
  await page.keyboard.press("Escape");
  await until(page, (r) => r.activeElement?.dataset?.key === "BUG-31", null, "focus back on the card");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a board read while a move is still being sent leaves the card where it was put, and a refusal takes it back", async () => {
  const { ctx, page, st, errors, reread, lanes } = await stand();
  let go;
  st.hold = new Promise((done) => { go = done; });
  st.fail = 500;
  await lanes("BUG-30");
  await page.keyboard.press("2");
  await until(page, (r) => !!r.querySelector('.p99-card[data-key="BUG-30"] .cloud'), null, "the cloud");
  await reread("TSK-41");
  assert.equal(await laneOf(page, "BUG-30"), "planned");
  go();
  await until(page, (r) => r.querySelector('.p99-card[data-key="BUG-30"]')?.closest(".p99-col").dataset.word === "new", null, "back in New");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("a status that arrives while the wheel is turning a lane loses none of the turn", async () => {
  const { ctx, page, st, errors, reread } = await stand(640);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const [x, y, most] = await inBoard(page, (r) => { const l = r.querySelector(".p99-col[data-word=done] .p99-cards"), b = l.getBoundingClientRect(); return [b.left + b.width / 2, b.top + b.height / 2, l.scrollHeight - l.clientHeight]; });
  const turns = 40, step = Math.floor(most / turns);
  assert.ok(step >= 1, "the lane has room to scroll: " + most);
  await page.mouse.move(x, y);
  let rolling;
  st.read = async () => {
    st.read = null;
    let under;
    const started = new Promise((go) => { under = go; });
    rolling = (async () => { for (let i = 0; i < turns; i++) { await page.mouse.wheel(0, step); if (i === 4) under(); } })();
    await started;
  };
  await page.evaluate((quiet) => {
    const later = window.setTimeout;
    window.setTimeout = (run, ms, ...more) => {
      if (ms !== quiet || window.__stopped) return later(run, ms, ...more);
      window.__wheelStops = run;
      return later(run, 60000);
    };
  }, ROLL_MS);
  const place = (r) => r.querySelector(".p99-col[data-word=done] .p99-cards").scrollTop;
  const read = reread("TSK-41");
  await until(page, () => !!window.__wheelStops, null, "the first step of the wheel");
  while (!rolling) await page.waitForTimeout(10);
  await rolling;
  await until(page, (r, want) => Math.abs(r.querySelector(".p99-col[data-word=done] .p99-cards").scrollTop - want) <= 1, turns * step, "the whole turn");
  assert.equal(await inBoard(page, (r) => !!r.querySelector('.p99-card[data-key="TSK-41"] .say')), false, "nothing is drawn while the wheel turns");
  await page.evaluate(() => { window.__stopped = true; window.__wheelStops(); });
  await read;
  const at = await inBoard(page, place);
  assert.ok(Math.abs(at - turns * step) <= 1, `scrolled ${at} of ${turns * step}`);
  assert.deepEqual(errors, []);
  await ctx.close();
});

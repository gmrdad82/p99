import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { boardShown, inBoard, launch, open } from "../../render/web/busy/stage.mjs";

const HOME = "https://juniper.example.com/_p99/";
const TOMAS = { name: "Tomas", username: "tomas.r", agent: false, via: null };
const MIRA = { name: "Mira", username: "mira", agent: false, via: null };
const CLAUDE = { ...MIRA, agent: true, via: "claude" };

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

async function stand(kept = {}) {
  const { ctx, page, errors } = await open(browser, { width: 1950, height: 1220, path: "/juniper", settle: 100 });
  await boardShown(page);
  await ctx.addInitScript((kept) => {
    for (const [k, v] of Object.entries(kept)) if (!sessionStorage.getItem("kept")) localStorage.setItem(k, v);
    sessionStorage.setItem("kept", "1");
    window.__told = [];
    window.Notification = class {
      static permission = "granted";
      constructor(title, o) { for (const x of window.__told) if (x.tag === o.tag) x.gone = true; Object.assign(this, { title, ...o, gone: false }); window.__told.push(this); }
      close() { this.gone = true; }
    };
  }, kept);
  const st = { board: null, socks: [], reads: 0 };
  await page.routeWebSocket(/\/_p99\/api\/stream/, (ws) => { if (ws.url().includes("juniper")) st.socks.push(ws); ws.onMessage((m) => { if (m === "ping") ws.send("pong"); }); });
  await page.route(/\/_p99\/api\//, async (route) => {
    const q = route.request();
    if (!st.board || !q.url().startsWith(HOME) || q.method() !== "GET" || !/\/api\/board$/.test(new URL(q.url()).pathname)) return route.fallback();
    st.reads++;
    const body = JSON.stringify(st.board);
    await st.hold;
    return route.fulfill({ status: 200, headers: { "access-control-allow-origin": "https://p99.example.com", "content-type": "application/json" }, body });
  });
  const until = async (ok, said) => {
    const end = Date.now() + 15000;
    while (!(await ok())) {
      assert.ok(Date.now() < end, "never: " + said);
      await page.waitForTimeout(30);
    }
  };
  const live = () => until(() => inBoard(page, (r) => r.querySelector(".p99-live")?.dataset.state === "live"), "live");
  const come = async () => {
    const read = page.waitForResponse((r) => r.url().startsWith(HOME) && /\/api\/board$/.test(new URL(r.url()).pathname) && r.request().method() === "GET");
    await page.reload();
    const got = await (await read).json();
    await boardShown(page);
    await live();
    return got;
  };
  st.board = await come();
  let words = 0;
  const said = async (ev) => {
    const n = await page.evaluate(() => window.__told.length);
    const word = `Working on it ${++words}`;
    st.board.cards.find((c) => c.key === "TSK-39").title = word;
    for (const ws of st.socks) try { ws.send(JSON.stringify(ev)); } catch (e) {}
    await until(() => inBoard(page, (r, w) => r.querySelector('.p99-card[data-key="TSK-39"]')?.textContent.includes(w), word), "the board read again");
    return page.evaluate((n) => window.__told.slice(n).map((x) => [x.title, x.body, x.tag]), n);
  };
  const card = (key) => st.board.cards.find((c) => c.key === key);
  const change = (key, by, change) => { Object.assign(card(key), change, { changed_by: by }); return said({ type: "assignee", key }); };
  const shown = (key) => page.evaluate((tag) => window.__told.filter((x) => x.tag === tag && !x.gone).length, `p99-juniper/${key}`);
  const told = () => page.evaluate(() => window.__told.map((x) => x.title));
  const send = (ev) => { for (const ws of st.socks) try { ws.send(JSON.stringify(ev)); } catch (e) {} };
  return { ctx, page, st, errors, said, card, change, shown, told, come, until, send };
}

const clock = (n) => new Date(Date.parse("2026-12-19T10:00:00Z") + n * 1000).toISOString();

test("the web board tells once for each reason a card starts to wait for the person, and what no longer waits is taken away", async () => {
  const s = await stand({ "p99:due-told": JSON.stringify({ "juniper/BUG-12": "2026-12-19|2026-12-20" }) });
  assert.deepEqual(await s.told(), [], "what waited before the page came, and a due day told before, are silent");

  assert.deepEqual(await s.change("BUG-26", TOMAS, { assignee: "mira", status: "validating", label: "Validating" }), [["BUG-26 waits for your check", s.card("BUG-26").title, "p99-juniper/BUG-26"]]);
  assert.deepEqual(await s.said({ type: "comment", key: "BUG-26", comment: 1 }), [], "a plain comment on it");
  assert.equal(await s.shown("BUG-26"), 1);
  await s.change("BUG-26", TOMAS, { mark: "check" });
  assert.equal(await s.shown("BUG-26"), 0, "a marked card's notice goes");
  assert.equal((await s.change("BUG-26", TOMAS, { mark: null })).length, 1, "the mark taken off");

  Object.assign(s.st.board, { mentioned: [...s.st.board.mentioned, "ASK-9"], asks: { ...s.st.board.asks, "ASK-9": "Ship it?" }, waits: { ...s.st.board.waits, "ASK-9": { reason: "ask", at: clock(1) } } });
  assert.deepEqual(await s.change("ASK-9", CLAUDE, {}), [["A question for you on ASK-9", "Ship it?", "p99-juniper/ASK-9"]]);
  s.st.board.waits["ASK-9"].at = clock(2);
  assert.deepEqual(await s.change("ASK-9", CLAUDE, {}), [], "the same question again");
  Object.assign(s.st.board, { asks: { ...s.st.board.asks, "ASK-9": "Or later?" }, waits: { ...s.st.board.waits, "ASK-9": { reason: "ask", at: clock(3) } } });
  assert.deepEqual((await s.change("ASK-9", CLAUDE, {})).map((x) => x[1]), ["Or later?"]);

  s.st.board.due.push("TSK-44");
  assert.deepEqual((await s.change("TSK-44", TOMAS, { assignee: "mira", due: "2026-12-20" })).map((x) => x[0]), ["TSK-44 is due tomorrow"]);
  s.st.board.today = "2026-12-20";
  assert.deepEqual(await s.said({ type: "due", key: "TSK-44", to: "mira", today: true, due: "2026-12-20" }), [], "a due day is told once");
  assert.deepEqual(s.errors, []);
  await s.ctx.close();
});

test("a mention or a reply tells once, and reactions, moves, files, assignments and the person's own hand tell nothing", async () => {
  const s = await stand({ "p99:due-told": JSON.stringify({ "juniper/BUG-12": "2026-12-20" }) });
  const waits = (key, reason, at) => Object.assign(s.st.board, { mentioned: [...new Set([...s.st.board.mentioned, key])], waits: { ...s.st.board.waits, [key]: { reason, at } } });
  waits("BUG-31", "mention", clock(1));
  const ev = { type: "comment", key: "BUG-31", comment: 7, mentions: ["mira"], by: TOMAS, said: "Look at this" };
  assert.deepEqual(await s.said(ev), [["tomas.r mentioned you on BUG-31", "Look at this", "p99-juniper/BUG-31"]]);
  assert.deepEqual(await s.said(ev), [], "the same message again after a reconnect");
  waits("BUG-31", "reply", clock(5));
  assert.deepEqual((await s.said({ ...ev, comment: 8, mentions: [], reply_to: "mira", from: "tomas.r" })).map((x) => x[0]), ["tomas.r replied to you on BUG-31"]);

  assert.deepEqual(await s.said({ type: "reaction", key: "BUG-31", on: true, author: "mira", reactor: "tomas.r", emoji: "👍", by: TOMAS }), []);
  assert.deepEqual(await s.change("BUG-27", TOMAS, { assignee: "mira" }), [], "assigned in progress");
  assert.deepEqual(await s.change("BUG-27", TOMAS, { status: "planned", label: "Planned" }), []);
  assert.deepEqual(await s.said({ type: "attachment", key: "BUG-27" }), []);
  assert.deepEqual(await s.change("BUG-27", MIRA, { status: "validating", label: "Validating" }), [], "moved by the person");

  s.st.board.mentioned = s.st.board.mentioned.filter((k) => k !== "BUG-31");
  delete s.st.board.waits["BUG-31"];
  s.st.board.seen = ["BUG-31"];
  await s.said({ type: "seen", key: "BUG-31" });
  assert.equal(await s.shown("BUG-31"), 0, "read on another device, the notice goes");
  s.st.board.seen = [];
  waits("BUG-31", "reply", clock(5));
  assert.deepEqual(await s.said({ type: "assignee", key: "BUG-31" }), [], "an old reason back on the list");
  const before = (await s.told()).length;
  assert.equal(before, 2);
  await s.come();
  assert.deepEqual(await s.told(), [], "a page that comes back says nothing twice");
  assert.deepEqual(s.errors, []);
  await s.ctx.close();
});

test("a mention tells once when a board read began before it, and when a board read brings it before its message", async () => {
  const s = await stand({ "p99:due-told": JSON.stringify({ "juniper/BUG-12": "2026-12-20" }) });
  const waits = (key, at) => Object.assign(s.st.board, { mentioned: [...new Set([...s.st.board.mentioned, key])], waits: { ...s.st.board.waits, [key]: { reason: "mention", at } } });
  const ev = { type: "comment", key: "BUG-31", comment: 7, mentions: ["mira"], by: TOMAS, said: "Look at this", at: clock(1) };
  await s.said({ type: "assignee", key: "BUG-31" });

  let free;
  s.st.hold = new Promise((done) => { free = done; });
  const reads = s.st.reads, word = "Read before the mention";
  s.card("TSK-39").title = word;
  s.send({ type: "assignee", key: "BUG-31" });
  await s.until(() => s.st.reads > reads, "a board read on its way");
  waits("BUG-31", clock(1));
  s.send(ev);
  await s.until(async () => (await s.told()).length === 1, "the mention told");
  s.st.hold = null;
  free();
  await s.until(() => inBoard(s.page, (r, w) => r.querySelector('.p99-card[data-key="TSK-39"]')?.textContent.includes(w), word), "the earlier read shown");
  assert.equal(await s.shown("BUG-31"), 1, "a read older than the mention leaves its notice");
  assert.deepEqual(await s.said({ type: "assignee", key: "BUG-31" }), [], "the read that brings the mention");
  assert.equal(await s.shown("BUG-31"), 1);

  waits("BUG-26", clock(2));
  assert.equal((await s.said({ type: "assignee", key: "BUG-26" })).length, 1, "the read came first");
  assert.deepEqual(await s.said({ ...ev, key: "BUG-26", comment: 8, at: clock(2) }), [], "then its message");
  waits("BUG-26", clock(3));
  assert.deepEqual((await s.said({ ...ev, key: "BUG-26", comment: 9, said: "And this", at: clock(3) })).map((x) => x[1]), ["And this"], "the next mention");
  assert.deepEqual(s.errors, []);
  await s.ctx.close();
});

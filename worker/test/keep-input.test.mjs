import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { inBoard, openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const ADA = { name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace", avatar: null };
const GRACE = { name: "Grace Hopper", email: "grace@example.com", username: "grace.hopper", avatar: null };
const FACES = [["desktop", { width: 1280, height: 900 }], ["phone", { width: 393, height: 852, phone: true }]];

function talk() {
  const W = { said: ["First words"], title: "Northwind card 1", body: "The old details.", files: 0 };
  const issue = () => ({
    issue: { key: "TSK-1", id: 1, kind: "bug", title: W.title, body: W.body, label: "Planned", status: "planned", stage: "planned", project: "Catalog", host: "shop.example.com", created_at: "2026-12-01T09:00:00Z", updated_at: "2026-12-01T09:00:00Z", reporter: ADA, assignee: null, mark: null, markable: true, editable: true, due: null, page: {} },
    comments: W.said.map((body, n) => ({ id: n + 1, body, created_at: new Date(Date.parse("2026-12-01T10:00:00Z") + n * 6e5).toISOString(), author: GRACE, attachments: [], mentions: [] })),
    events: [], attachments: [],
  });
  W.reply = (space, method, path, data) => {
    if (path === "/stream-ticket") return { ticket: "live-ticket" };
    if (path === "/codes" && method === "GET") return { codes: [], projects: ["Checkout", "Catalog"], space: true };
    if (path === "/projects" && method === "GET") return { projects: [{ name: "Checkout" }, { name: "Catalog" }] };
    if (path === "/labels") return { labels: [{ name: "Planned", closes: false }, { name: "Done", closes: true }] };
    if (path === "/issues/TSK-1" && method === "PATCH") { Object.assign(W, JSON.parse(data)); return { key: "TSK-1" }; }
    if (path === "/issues/TSK-1") return issue();
    if (path === "/issues/TSK-1/comments") { W.said.push(JSON.parse(data).body); return { id: W.said.length }; }
    return null;
  };
  return W;
}

const card = (page, fn, arg) => page.evaluate(([src, arg]) => {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x && x.querySelector(".p99-panel"));
  return (0, eval)(src)(r, arg);
}, [String(fn), arg]);
const until = (page, fn, arg) => page.waitForFunction(([src, arg]) => {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x && x.querySelector(".p99-panel"));
  return !!r && (0, eval)(src)(r, arg);
}, [String(fn), arg], { timeout: 8000 });
const cardUp = (page) => until(page, (r) => !!r.querySelector('.p99-panel.is-open [data-view="item"] .p99-comment-form textarea'));
const tell = (t, ev) => { for (const ws of t.lines) try { ws.send(JSON.stringify({ host: "shop.example.com", by: GRACE, at: new Date().toISOString(), ...ev })); } catch {} };
const linked = (page) => page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".p99-live")?.dataset.state === "live", null, { timeout: 8000 });
const news = async (t, W, words) => {
  W.said.push(words);
  tell(t, { type: "comment", key: "TSK-1", comment: W.said.length });
  await until(t.page, (r, words) => [...r.querySelectorAll(".p99-comment")].some((c) => c.textContent.includes(words)), words);
};
const away = (page) => page.evaluate(() => {
  const at = () => { let e = document.activeElement; while (e && e.shadowRoot && e.shadowRoot.activeElement) e = e.shadowRoot.activeElement; return e; };
  const shown = (v) => { Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v }); Object.defineProperty(document, "hidden", { configurable: true, get: () => v === "hidden" }); document.dispatchEvent(new Event("visibilitychange")); };
  const field = at();
  field.dispatchEvent(new FocusEvent("blur"));
  field.dispatchEvent(new FocusEvent("focusout", { bubbles: true, composed: true }));
  dispatchEvent(new Event("blur"));
  shown("hidden");
  dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
  dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
  shown("visible");
  dispatchEvent(new Event("focus"));
  field.dispatchEvent(new FocusEvent("focus"));
  field.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
});

describe("keep-input", { concurrency: 4 }, () => {
for (const [face, size] of FACES) {
  const start = async (o = {}) => {
    const W = talk();
    const t = await openSpaces(browser, { ...size, count: 1, reply: W.reply, path: "/", ...o });
    await linked(t.page);
    return Object.assign(t, { W });
  };
  const enter = async (t) => {
    await t.page.evaluate(() => { history.pushState(null, "", "/northwind/TSK-1"); dispatchEvent(new PopStateEvent("popstate")); });
    await cardUp(t.page);
    await t.page.waitForTimeout(500);
  };

  test(`${face}: a comment, an open description editor and a half-typed link survive leaving and another person's comment`, async () => {
    const t = await start();
    try {
      await enter(t);
      await card(t.page, (r) => r.querySelector(".p99-details-edit").click());
      await t.page.keyboard.press("End");
      await t.page.keyboard.type(" New details half typed");
      const words = await card(t.page, (r) => r.querySelector(".p99-body-edit textarea").value);
      assert.match(words, /half typed/);
      await card(t.page, (r) => { r.querySelector(".p99-labels .p99-more").click(); r.querySelector(".p99-menu input[name=ref]").focus(); });
      await t.page.keyboard.type("https://example.com/half");
      await card(t.page, (r) => r.querySelector(".p99-comment-form textarea").focus());
      await t.page.keyboard.type("An answer still being written");
      await card(t.page, (r) => r.querySelector(".p99-comment-form textarea").setSelectionRange(3, 9));
      const now = () => card(t.page, (r) => {
        const c = r.querySelector(".p99-comment-form textarea"), e = r.querySelector(".p99-body-edit textarea"), l = r.querySelector(".p99-menu input[name=ref]");
        return { comment: c.value, caret: [c.selectionStart, c.selectionEnd], focus: r.activeElement === c, edit: e && e.value, tall: !!e && e.getBoundingClientRect().height > 20, old: r.querySelector("[data-view=item]>.p99-body").checkVisibility(), link: l.value, menu: !r.querySelector(".p99-menu").hidden };
      });
      const want = { comment: "An answer still being written", caret: [3, 9], focus: true, edit: words, tall: true, old: false, link: "https://example.com/half", menu: true };
      assert.deepEqual(await now(), want);
      await away(t.page);
      assert.deepEqual(await now(), want, "after leaving and coming back");
      await news(t, t.W, "Grace says more");
      assert.deepEqual(await now(), want, "after another person's comment");
      await card(t.page, (r) => { const e = r.querySelector(".p99-body-edit textarea"); e.focus(); e.setSelectionRange(2, 2); });
      t.W.body = "Grace changed the details.";
      await news(t, t.W, "And more again");
      assert.equal(await card(t.page, (r) => { const e = r.querySelector(".p99-body-edit textarea"); return r.activeElement === e && e.selectionStart; }), 2, "the caret in the description");
      assert.equal((await now()).edit, words);
      assert.deepEqual(await card(t.page, (r) => [...r.querySelector("[data-view=item]").children].map((e) => e.className).filter((c) => /p99-(item-head|details|body|body-edit|thread|comment-form)$/.test(c))), ["p99-item-head", "p99-details", "p99-body", "p99-body-edit", "p99-thread", "p99-comment-form"]);
      await card(t.page, (r) => r.querySelector(".p99-body-edit button[type=submit]").click());
      await until(t.page, (r) => !r.querySelector(".p99-body-edit") && r.querySelector("[data-view=item]>.p99-body").textContent.includes("half typed"));
      assert.equal((await now()).comment, want.comment, "saving the description leaves the comment");
      await card(t.page, (r) => r.querySelector(".p99-comment-form button[type=submit]").click());
      await until(t.page, (r) => r.querySelector(".p99-comment-form textarea").value === "");
      await t.page.waitForTimeout(400);
      assert.equal((await now()).comment, "");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });

  test(`${face}: a title and an assignee being typed stay typed when the window is left, and a live change leaves them`, async () => {
    const t = await start();
    try {
      await enter(t);
      await card(t.page, (r) => r.querySelector(".p99-title-edit").click());
      await t.page.keyboard.type(" and more");
      await card(t.page, (r) => r.querySelector(".p99-title-field").setSelectionRange(4, 4));
      const title = () => card(t.page, (r) => { const f = r.querySelector(".p99-title-field"); return f && [f.value, f.selectionStart, r.activeElement === f]; });
      const want = ["Northwind card 1 and more", 4, true];
      await away(t.page);
      assert.deepEqual(await title(), want);
      assert.equal(t.W.title, "Northwind card 1", "leaving saved nothing by itself");
      await news(t, t.W, "Grace again");
      assert.deepEqual(await title(), want);
      await t.page.keyboard.press("Enter");
      await until(t.page, (r) => !r.querySelector(".p99-title-field") && r.querySelector("#p99-title").textContent.includes("and more"));
      assert.equal(t.W.title, "Northwind card 1 and more");
      await t.page.waitForTimeout(400);
      await card(t.page, (r) => r.querySelector(".p99-field-owner input[role=combobox]").focus());
      await t.page.keyboard.type("gra");
      const who = () => card(t.page, (r) => r.querySelector(".p99-field-owner input[role=combobox]").value);
      assert.equal(await who(), "gra");
      await away(t.page);
      assert.equal(await who(), "gra");
      await news(t, t.W, "And again");
      assert.equal(await who(), "gra");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });

  test(`${face}: drafts come back after browser Back and Forward and after the page is loaded again, and none is left after a sign-out`, async () => {
    const t = await start();
    try {
      await t.page.evaluate(() => { history.pushState(null, "", "/northwind"); dispatchEvent(new PopStateEvent("popstate")); });
      await enter(t);
      await card(t.page, (r) => r.querySelector(".p99-details-edit").click());
      await t.page.keyboard.type(" Draft details");
      await card(t.page, (r) => r.querySelector(".p99-comment-form textarea").focus());
      await t.page.keyboard.type("Draft comment");
      const now = () => card(t.page, (r) => [r.querySelector(".p99-comment-form textarea").value, (r.querySelector(".p99-body-edit textarea") || {}).value]);
      const want = await now();
      assert.match(want[1], /Draft details/);
      await t.page.goBack();
      await until(t.page, (r) => !r.querySelector(".p99-panel.is-open"));
      await t.page.waitForTimeout(400);
      await t.page.goForward();
      await cardUp(t.page);
      assert.deepEqual(await now(), want, "Back and Forward");
      await t.page.reload();
      await cardUp(t.page);
      assert.deepEqual(await now(), want, "loaded again");
      assert.ok(await card(t.page, (r) => r.querySelector(".p99-body-edit textarea").getBoundingClientRect().height > 20));
      await t.page.evaluate(() => { localStorage.removeItem("p99:door"); dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
      await t.page.locator("form.front-signin input[name=email]").waitFor();
      await t.page.waitForTimeout(500);
      const left = await t.page.evaluate(() => JSON.stringify({ ...sessionStorage }) + JSON.stringify({ ...localStorage }) + document.body.innerText + [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot.textContent + [...x.shadowRoot.querySelectorAll("textarea,input")].map((f) => f.value).join()).join());
      for (const word of ["Draft", "Ada Lovelace", "ada@example.com", "First words"]) assert.ok(!left.includes(word), "after sign-out: " + word);
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });

  test(`${face}: a new card keeps its words through leaving, a live change, Back and a new load, and Cancel empties it`, async () => {
    const t = await start();
    try {
      await t.page.evaluate(() => { history.pushState(null, "", "/northwind"); dispatchEvent(new PopStateEvent("popstate")); });
      const add = async () => {
        await inBoard(t.page, (r) => [...r.querySelectorAll(".p99-board-new")].find((b) => b.checkVisibility()).click());
        await t.page.waitForFunction(() => [...document.querySelectorAll("p99-root")].some((x) => x.shadowRoot.querySelector(".p99-pickbox, .p99-panel.is-open .p99-new")));
        await inBoard(t.page, (r) => { const p = r.querySelector('.p99-pickbox .prow[data-value$="Catalog"]'); if (p) p.click(); });
        await until(t.page, (r) => { const f = r.querySelector(".p99-panel.is-open .p99-new"); return f && f.elements.project.options.length === 2; });
      };
      await add();
      await card(t.page, (r) => { r.querySelector('.p99-new input[name=kind][value=feature]').click(); r.querySelector(".p99-new [name=title]").focus(); });
      await t.page.keyboard.type("A card half written");
      await card(t.page, (r) => r.querySelector(".p99-new [name=body]").focus());
      await t.page.keyboard.type("Its details");
      const now = () => card(t.page, (r) => { const f = r.querySelector(".p99-new"); return [f.elements.title.value, f.elements.body.value, f.querySelector("[name=kind]:checked").value, f.elements.project.value]; });
      const want = ["A card half written", "Its details", "feature", "Catalog"];
      assert.deepEqual(await now(), want);
      await away(t.page);
      tell(t, { type: "item", key: "TSK-9", title: "Another" });
      await t.page.waitForTimeout(900);
      assert.deepEqual(await now(), want, "left and a live change");
      await t.page.goBack();
      await until(t.page, (r) => !r.querySelector(".p99-panel.is-open"));
      await t.page.waitForTimeout(400);
      await add();
      assert.deepEqual(await now(), want, "Back");
      await t.page.reload();
      await t.page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".tile"));
      await add();
      assert.deepEqual(await now(), want, "loaded again");
      await card(t.page, (r) => r.querySelector(".p99-new .p99-actions button[type=button]").click());
      await t.page.waitForTimeout(500);
      await add();
      assert.deepEqual((await now()).slice(0, 2), ["", ""], "Cancel");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });

  test(`${face}: the search, an invitation and a new project keep their words, focus and caret while the board changes under them`, async () => {
    const t = await start();
    try {
      const live = async () => { tell(t, { type: "item", key: "TSK-9", title: "Another" }); await t.page.waitForTimeout(900); };
      const field = (name) => inBoard(t.page, (r, name) => { const f = r.querySelector(`input[name="${name}"]`); return f && [f.value, f.selectionStart, r.activeElement === f]; }, name);
      if (size.phone) await inBoard(t.page, (r) => r.querySelector('.tabs [data-go="search"]').click());
      else await inBoard(t.page, (r) => r.querySelector('input[name="p99-find"]').focus());
      await t.page.waitForTimeout(200);
      await t.page.keyboard.type("card", { delay: 40 });
      const find = size.phone ? "p99-find-n" : "p99-find";
      await inBoard(t.page, (r, find) => r.querySelector(`input[name="${find}"]`).setSelectionRange(2, 2), find);
      await away(t.page);
      await live();
      assert.deepEqual(await field(find), ["card", 2, true]);
      await t.page.reload();
      await t.page.waitForFunction(() => document.querySelector("p99-root.app-board")?.shadowRoot?.querySelector(".page"));
      assert.equal((await field(find))[0], "card", "loaded again");
      await t.page.evaluate(() => import("/_p99/board.js?v=draft").then((m) => { m.people("northwind"); }));
      await t.page.waitForFunction(() => document.querySelector("p99-root.app-board").shadowRoot.querySelector(".team-invite"));
      await inBoard(t.page, (r) => r.querySelector(".team-invite").click());
      await t.page.waitForTimeout(100);
      await t.page.keyboard.type("Alan Turing");
      await inBoard(t.page, (r) => { r.querySelector('[data-role="viewer"]').click(); r.querySelector('input[name="team-name"]').setSelectionRange(4, 4); r.querySelector('input[name="team-name"]').focus(); });
      await away(t.page);
      await live();
      assert.deepEqual(await field("team-name"), ["Alan Turing", 4, true]);
      assert.equal(await inBoard(t.page, (r) => r.querySelector('[data-role="viewer"]').getAttribute("aria-pressed")), "true");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });

  test(`${face}: a name typed in the profile is not replaced when the stored profile arrives or the board repaints`, async () => {
    let late = null;
    const t = await start({ door: (method, path) => (path === "/id/api/avatar" && method === "PUT" ? { profile: { ...ADA, chosen: true } } : path === "/id/api/profile" ? (late ? new Promise((ok) => { late.push(() => ok({ profile: { ...ADA, chosen: true } })); }) : null) : null) });
    try {
      const me = () => inBoard(t.page, (r) => [...r.querySelectorAll('[data-go="me"], .me-row')].find((b) => b.checkVisibility()).click());
      await me();
      const name = t.page.locator(".front-profile input[name=name]"), user = t.page.locator(".front-profile input[name=username]");
      await t.page.waitForFunction(() => document.querySelector(".front-profile input[name=name]")?.value === "Ada Lovelace");
      await name.fill("Ada King");
      await user.focus();
      late = [];
      await t.page.setInputFiles(".front-profile input[type=file]", { name: "a.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
      await away(t.page);
      tell(t, { type: "item", key: "TSK-9", title: "Another" });
      await t.page.waitForTimeout(900);
      assert.equal(await name.inputValue(), "Ada King");
      assert.equal(await t.page.evaluate(() => document.activeElement.name), "username");
      assert.deepEqual(t.errors, []);
    } finally { await t.ctx.close(); }
  });
}

test("a lane scrolled away from the open card stays there when the board changes", async () => {
  const cards = Array.from({ length: 40 }, (_, i) => ({ key: "TSK-" + (i + 1), kind: "bug", project: "Catalog", mark: null, status: "new", label: "New", lane: i + 1, title: "Card " + (i + 1), assignee: null, due: null, order: String((i + 1) / 1000).padEnd(6, "0"), changed_at: "2026-12-01T09:00:00.000Z", done_at: null, changed_by: null }));
  const W = talk();
  const t = await openSpaces(browser, { width: 1280, height: 900, count: 1, reply: W.reply, boards: { northwind: { cards } } });
  try {
    await linked(t.page);
    await inBoard(t.page, (r) => r.querySelector('.p99-card[data-id$="TSK-1"]').click());
    await cardUp(t.page);
    await inBoard(t.page, (r) => { r.querySelector('.p99-cards[data-word="new"]').scrollTop = 900; });
    tell(t, { type: "item", key: "TSK-9", title: "Another" });
    await t.page.waitForTimeout(1200);
    assert.ok(await inBoard(t.page, (r) => r.querySelector('.p99-cards[data-word="new"]').scrollTop) > 800);
  } finally { await t.ctx.close(); }
});
});

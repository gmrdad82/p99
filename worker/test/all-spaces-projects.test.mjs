import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { SPACES, openSpaces, inBoard } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const NOW = new Date().toISOString();
const OLD = "2026-01-05T09:00:00.000Z";
const BOARDS = {
  northwind: { projects: ["Checkout", "Catalog", "Old shop"], tints: [null, null, null], actives: [NOW, NOW, OLD], archived: ["Old shop"] },
  lab: { projects: ["Checkout", "Catalog", "Quiet lab"], tints: [null, null, null], actives: [NOW, NOW, OLD] },
  docs: { projects: ["Checkout", "Catalog", "Quiet docs", "Old docs"], tints: [null, null, null, null], actives: [NOW, NOW, OLD, OLD], archived: ["Old docs"] },
};
const PREFS = { sort_projects: "activity" };

const rail = (page) => inBoard(page, (r) => {
  const b = (e) => { const x = e.getBoundingClientRect(); return { x: x.left, r: x.right, y: x.top, cx: (x.left + x.right) / 2 }; };
  const out = [];
  for (const e of r.querySelectorAll(".rail .rgroup, .rail .rrow")) {
    if (e.classList.contains("rgroup")) out.push({ group: e.dataset.group, text: e.querySelector(".el").textContent, badge: b(e.querySelector(".sbadge")), label: b(e.querySelector(".el")) });
    else if (e.dataset.fold) out.push({ fold: e.dataset.fold, pill: e.querySelector(".pill")?.textContent });
    else out.push({ project: e.dataset.project, space: e.dataset.space || "", text: e.querySelector(".el").textContent, note: e.querySelector(".rnote")?.textContent || "", pill: e.querySelector(".pill")?.textContent || "", dot: e.querySelector(".dot") ? b(e.querySelector(".dot")) : null, label: b(e.querySelector(".el")) });
  }
  return out;
});

for (const look of ["light", "dark"]) {
  test(`${look} 1440: in All spaces the rail groups each space's projects under its name, in the space order, and Forgotten and Archived span every space and name it`, async () => {
    const { ctx, page, errors } = await openSpaces(browser, { width: 1440, height: 900, look, boards: BOARDS, prefs: PREFS, folds: true });
    try {
      await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.rail [data-fold="archived"]'));
      const rows = await rail(page);
      const groups = rows.filter((r) => r.group);
      assert.deepEqual(groups.map((g) => g.group), SPACES.map((s) => s.handle), JSON.stringify(rows));
      assert.deepEqual(groups.map((g) => g.text), SPACES.map((s) => s.name));
      let at = "";
      for (const r of rows) {
        if (r.group) at = r.group;
        else if (r.fold) at = "fold";
        else if (r.project && at !== "fold") {
          assert.equal(r.space, at, `${r.project} sits under its space`);
          assert.ok(!r.text.includes(" · "), `${r.project} has no space suffix under its heading`);
          assert.equal(r.note, "");
        }
      }
      const listed = rows.filter((r) => r.project && r.dot);
      const fold = rows.findIndex((r) => r.fold === "forgotten");
      const arch = rows.findIndex((r) => r.fold === "archived");
      assert.equal(rows[fold].pill, "2", "two forgotten projects across the spaces");
      assert.equal(rows[arch].pill, "2", "two archived projects across the spaces");
      const quiet = rows.slice(fold + 1, arch).map((r) => [r.text, r.note]);
      assert.deepEqual(quiet, [["Quiet lab", "Ada Lab"], ["Quiet docs", "Docs Desk"]]);
      const gone = rows.slice(arch + 1).map((r) => [r.text, r.note]);
      assert.equal(await inBoard(page, (r) => r.querySelector(".rail .rlabel .add-project").textContent), "New project", "New project sits beside Projects in All spaces too");
      assert.deepEqual(gone, [["Old shop", "Northwind"], ["Old docs", "Docs Desk"]]);
      for (const g of groups) {
        const d = listed.find((r) => r.space === g.group).dot;
        assert.ok(Math.abs(g.badge.cx - d.cx) <= 0.5, `${g.group} badge centred on the dots: ${g.badge.cx} ${d.cx}`);
        assert.ok(Math.abs(g.label.x - listed[0].label.x) <= 0.5, `${g.group} name starts where project names start`);
      }
      const all = await inBoard(page, (r) => r.querySelector('.rail .rrow[data-project=""] .pill').textContent);
      assert.equal(all, "18", "All projects counts every space's open cards");
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
}

test("1440: one space keeps its flat list with no space headings or notes", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 1440, height: 900, path: "/" + SPACES[2].handle, boards: BOARDS, prefs: PREFS, folds: true });
  try {
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector('.rail [data-fold="archived"]'));
    const rows = await rail(page);
    assert.equal(rows.filter((r) => r.group).length, 0);
    assert.ok(rows.filter((r) => r.project).every((r) => r.note === ""), JSON.stringify(rows));
    assert.equal(rows.find((r) => r.fold === "forgotten").pill, "1");
    assert.equal(rows.find((r) => r.fold === "archived").pill, "1");
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

test("393: the project picker in All spaces heads each space's projects with its badge and name, and its forgotten and archived rows name their space", async () => {
  const { ctx, page, errors } = await openSpaces(browser, { width: 393, height: 852, phone: true, look: "dark", boards: BOARDS, prefs: PREFS });
  try {
    await inBoard(page, (r) => r.querySelector(".ntitle .pick").click());
    await page.waitForFunction(() => !!document.querySelector("p99-root.app-board").shadowRoot.querySelector(".plist .phead.pgroup"));
    const got = await inBoard(page, (r) => {
      const b = (e) => { const x = e.getBoundingClientRect(); return { x: x.left, cx: (x.left + x.right) / 2 }; };
      const out = [];
      for (const li of r.querySelectorAll(".plist > li")) {
        if (li.classList.contains("pgroup")) out.push({ group: li.dataset.group, text: li.querySelector("span:last-child").textContent, badge: b(li.querySelector(".sbadge")), label: b(li.querySelector("span:last-child")) });
        else if (li.classList.contains("phead")) out.push({ head: li.textContent });
        else if (li.querySelector(".prow:not(.fold)")) {
          const p = li.querySelector(".prow");
          out.push({ value: p.dataset.value, label: p.querySelector(".lab").textContent, note: p.querySelector(".small")?.textContent || "", forgot: li.hasAttribute("data-forgot"), dot: p.querySelector(".dot") ? b(p.querySelector(".dot")) : null, lab: b(p.querySelector(".lab")) });
        }
      }
      return out;
    });
    const groups = got.filter((r) => r.group);
    assert.deepEqual(groups.map((g) => g.text), SPACES.map((s) => s.name), JSON.stringify(got));
    const dot = got.find((r) => r.dot);
    for (const g of groups) {
      assert.ok(Math.abs(g.badge.cx - dot.dot.cx) <= 0.5, `${g.group} badge centred on the dots`);
      assert.ok(Math.abs(g.label.x - dot.lab.x) <= 0.5, `${g.group} name starts where project names start`);
    }
    const forgot = got.filter((r) => r.forgot).map((r) => [r.label, r.note]);
    assert.deepEqual(forgot, [["Quiet lab", "Ada Lab"], ["Quiet docs", "Docs Desk"]]);
    const arch = got.slice(got.findIndex((r) => r.head === "Archived") + 1).filter((r) => r.value && r.value[0] !== "~").map((r) => [r.label, r.note]);
    assert.deepEqual(arch, [["Old shop", "Northwind"], ["Old docs", "Docs Desk"]]);
    assert.deepEqual(errors, []);
  } finally { await ctx.close(); }
});

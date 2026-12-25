import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { SPACES, openSpaces, inBoard } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(() => browser && browser.close());

const edges = (page) => inBoard(page, (r) => {
  const probe = document.createElement("i");
  r.appendChild(probe);
  const paint = (c) => { probe.style.color = ""; probe.style.color = c; return getComputedStyle(probe).color; };
  const hair = paint("var(--d-hair)");
  const out = [...r.querySelectorAll(".p99-board.is-open .tile")].filter((t) => t.offsetParent).map((t) => {
    const cs = getComputedStyle(t), kind = paint(t.style.getPropertyValue("--k"));
    return { key: t.dataset.key, space: t.dataset.space || null, top: cs.borderTopColor, right: cs.borderRightColor, width: cs.borderTopWidth, left: cs.borderLeftColor, leftWidth: cs.borderLeftWidth, shadow: cs.boxShadow, kind, badges: t.querySelectorAll(".sbadge").length, pseudo: getComputedStyle(t, "::before").content };
  });
  probe.remove();
  return { hair, out };
});

const stripe = (t) => {
  assert.equal(t.left, t.kind, `${t.key} the card's own left edge is its kind`);
  assert.equal(t.leftWidth, "4px", `${t.key} the stripe is the card's own rounded left border`);
  assert.equal(t.shadow, "none", `${t.key} no second layer beside the border`);
  assert.equal(t.pseudo, "none", `${t.key} no bar laid over the card`);
};

for (const [look, w, h, phone] of [["light", 1440, 900, false], ["dark", 1440, 900, false], ["dark", 393, 852, true]]) {
  test(`${look} ${w}: in All spaces each card's outline is its space's colour and no card has a space chip; one space keeps the neutral outline`, async () => {
    const all = await openSpaces(browser, { width: w, height: h, phone, look });
    try {
      const { hair, out } = await edges(all.page);
      assert.ok(out.length >= 3, JSON.stringify(out));
      const bySpace = new Map();
      for (const t of out) {
        assert.equal(t.badges, 0, `${t.key} has no space chip`);
        assert.ok(t.space, `${t.key} names its space`);
        assert.notEqual(t.top, hair, `${t.key} outline is not the neutral one`);
        assert.equal(t.top, t.right, `${t.key} one outline colour all round`);
        assert.equal(t.width, "2px", `${t.key} the outline is thick enough to read`);
        stripe(t);
        bySpace.set(t.space, (bySpace.get(t.space) || new Set()).add(t.top));
      }
      assert.ok(bySpace.size >= (phone ? 1 : 3), [...bySpace.keys()].join());
      for (const [space, colours] of bySpace) assert.equal(colours.size, 1, `${space} one outline colour`);
      assert.equal(new Set([...bySpace.values()].map((s) => [...s][0])).size, bySpace.size, "each space its own colour");
      assert.deepEqual(all.errors, []);
    } finally { await all.ctx.close(); }
    const one = await openSpaces(browser, { width: w, height: h, phone, look, path: "/" + SPACES[1].handle });
    try {
      const { hair, out } = await edges(one.page);
      assert.ok(out.length >= 2);
      for (const t of out) {
        assert.equal(t.badges, 0, `${t.key} has no space chip`);
        assert.equal(t.space, null);
        assert.equal(t.top, hair, `${t.key} keeps the neutral outline`);
        stripe(t);
      }
    } finally { await one.ctx.close(); }
  });
}

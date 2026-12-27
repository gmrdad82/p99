import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { launch, stage } from "./sheet-stage.mjs";

const SIZES = [["wide", { width: 1440, height: 900 }], ["narrow", { width: 700, height: 800 }], ["phone", { width: 360, height: 800, touch: true }], ["smallest phone", { width: 320, height: 640, touch: true }]];
let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

function facts() {
  const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-panel.is-open .p99-comment-form"));
  const form = r.querySelector(".p99-comment-form");
  const box = (e) => { const b = e.getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom }; };
  const field = form.querySelector("textarea");
  const hint = form.querySelector(".p99-send-hint");
  const style = getComputedStyle(field);
  const art = form.querySelector(".p99-clip svg path");
  const frame = box(form.querySelector(".p99-send"));
  const text = box(field);
  return {
    form: box(form), row: box(form.querySelector(".p99-compose")), field: frame, text: text.r - parseFloat(style.paddingRight), textEnd: text.b,
    art: box(art), mic: box(form.querySelector(".p99-mic svg path")), press: box(form.querySelector(".p99-clip")), micPress: box(form.querySelector(".p99-mic")), hint: hint.checkVisibility() ? box(hint) : null, send: box(form.querySelector(".p99-ship")),
    first: text.t + parseFloat(style.paddingTop) + parseFloat(style.lineHeight) / 2, tools: form.querySelectorAll(".p99-tool").length,
  };
}

for (const [name, size] of SIZES) test(`the comment box starts at the left edge and holds its paperclip, ${name}`, async () => {
  const s = await stage(browser, { ...size, body: "The total.", talk: true });
  const field = s.page.locator(".p99-comment-form textarea");
  let top = null;
  for (const text of ["", "One line", "One\nTwo\nThree", "The total keeps the old price. ".repeat(60)]) {
    await field.fill(text);
    await s.page.waitForTimeout(350);
    const f = await s.page.evaluate(facts);
    const said = `${name}, ${text.length} characters`;
    assert.equal(f.tools, 2, "the microphone and the paperclip, no lock");
    assert.ok(Math.abs(f.field.l - f.row.l) < 1, said + ": the box starts at the left edge");
    assert.ok(f.field.r <= f.send.l, said + ": the send button stands beside it");
    assert.ok(f.art.l > f.field.l && f.art.r < f.field.r && f.art.t > f.field.t && f.art.b < f.field.b, said + ": the paperclip is inside");
    assert.ok(Math.abs((f.art.t + f.art.b) / 2 - f.first) <= 2, `${said}: it stands on the first line (${(f.art.t + f.art.b) / 2 - f.first})`);
    assert.ok(f.mic.r <= f.art.l && Math.abs(f.mic.t + f.mic.b - f.art.t - f.art.b) <= 2, said + ": the microphone stands beside the paperclip");
    assert.ok(f.text <= f.mic.l, said + ": text ends before the microphone");
    if (f.hint) {
      assert.ok(Math.abs(f.art.r - f.hint.r) <= 2, `${said}: the same distance to the edge (${f.art.r - f.hint.r})`);
      assert.ok(f.textEnd <= f.hint.t, said + ": text ends above the hint");
      assert.ok(f.art.b <= f.hint.t, said + ": the paperclip stands above the hint");
    }
    assert.ok(f.text - f.field.l > (f.field.r - f.field.l) * 0.6, said + ": the text has the box's width");
    if (size.touch) assert.ok(f.press.r - f.press.l >= 44 && f.press.b - f.press.t >= 44 && f.press.l - f.micPress.l >= 44 - 1, said + ": the press targets");
    top ??= f.art.t - f.field.t;
    assert.ok(Math.abs(f.art.t - f.field.t - top) < 1, said + ": it stays at the top");
  }
  assert.deepEqual(s.errors, []);
  await s.context.close();
});

test("a comment is sent without a word about private notes, and none of them is offered", async () => {
  const s = await stage(browser, { width: 1440, height: 900, body: "The total.", world: { issue: (base) => ({ ...base, comments: base.comments.map((c) => ({ ...c, internal: false })) }) } });
  assert.equal(await s.page.locator("input[name=internal]").count(), 0);
  await s.page.locator(".p99-comment-form textarea").fill("Seen here too.");
  await s.page.keyboard.press("Control+Enter");
  await s.page.waitForTimeout(400);
  const [, , body] = s.posts.find(([method, path]) => method === "POST" && path.endsWith("/comments"));
  assert.deepEqual(Object.keys(JSON.parse(body)).sort(), ["body", "client_uid"]);
  await s.context.close();
});

test("a card's history shows a comment, a reply and a former private note once each, leaves out that the person was asked, and keeps its other lines", async () => {
  const at = (m) => new Date(Date.parse("2026-12-02T09:00:00Z") + m * 600000).toISOString();
  const by = { actor: "grace@example.com", actor_name: "Grace Hopper", by: { email: "grace@example.com", name: "Grace Hopper", username: "grace" } };
  const comment = (id, body, more = {}) => ({ id, parent_id: null, author: { email: by.actor, name: by.actor_name, username: "grace" }, body, internal: false, created_at: at(id), attachments: [], mentions: [], reactions: [], ...more });
  const s = await stage(browser, { width: 1440, height: 900, body: "The total.", talk: true, world: { issue: (base) => ({
    ...base,
    comments: [comment(1, "Is it the cart?"), comment(3, "It is the cart.", { parent_id: 1 }), comment(5, "Only we saw this.")],
    events: [
      { kind: "comment", at: at(1), ...by, detail: { comment_id: 1 } },
      { kind: "comment", at: at(3), ...by, detail: { comment_id: 3, parent_id: 1 } },
      { kind: "comment", at: at(5), ...by, detail: { comment_id: 5, internal: true } },
      { kind: "attachment", at: at(5), ...by, detail: { comment_id: 5, name: "total.png" } },
      { kind: "label", at: at(7), ...by, detail: { from: "New", to: "Planned" } },
      { kind: "assignee", at: at(9), ...by, detail: { to: { username: "grace" } } },
      { kind: "title", at: at(11), ...by, detail: { from: "One", to: "Two" } },
      { kind: "mark", at: at(13), ...by, detail: { to: "check" } },
      { kind: "ask", at: at(14), ...by, detail: {} },
      { kind: "answer", at: at(15), ...by, detail: { go: true } },
    ],
  }) } });
  const seen = await s.page.evaluate(() => {
    const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-panel.is-open .p99-thread"));
    const thread = r.querySelector(".p99-panel.is-open .p99-thread");
    return { rows: [...thread.children].map((li) => li.innerText.replace(/\s+/g, " ").trim()), marks: thread.querySelectorAll(".p99-internal, [data-internal]").length };
  });
  const bodies = seen.rows.filter((row) => /Is it the cart\?|It is the cart\.|Only we saw this\./.test(row));
  assert.equal(seen.rows.filter((row) => row.includes("Only we saw this.")).length, 1, seen.rows.join("\n"));
  assert.equal(bodies.length, 3, seen.rows.join("\n"));
  assert.equal(seen.marks, 0);
  const lines = seen.rows.filter((row) => !bodies.includes(row)).join("\n");
  for (const kept of ["New → Planned", "→ @grace", "marked", "Go"]) assert.ok(lines.toLowerCase().includes(kept.toLowerCase()), `${kept} is missing:\n${lines}`);
  assert.ok(!/internal|comment|total\.png|asked/i.test(lines), lines);
  await s.context.close();
});

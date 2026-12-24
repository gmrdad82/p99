import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { launch } from "./sheet-stage.mjs";
import { openSpaces } from "./spaces-stage.mjs";

let browser;
before(async () => { browser = await launch(); });
after(async () => { await browser?.close(); });

const AT = "2026-12-01T09:00:00.000Z";
const by = (agent) => ({ name: "Ada Lovelace", email: "ada@example.com", username: "ada.lovelace", agent, via: null });
const link = (words) => `See [${words}](https://collect.example.net/click?d=4200).`;

function opened(agent) {
  const comment = (id, words, own) => ({ id, body: link(words), created_at: AT, author: by(own), attachments: [], mentions: [] });
  return {
    issue: { key: "TSK-2", id: 2, kind: "task", title: "A card with links", body: link("the plan"), label: "New", status: "new", stage: "new", project: "Checkout", host: "shop.example.com", created_at: AT, updated_at: AT, reporter: by(agent), assignee: null, mark: null, markable: false, editable: true, page: {} },
    comments: [comment(1, "the agent's notes", true), comment(2, "the person's notes", false)],
    events: [],
    attachments: [],
  };
}

test("on an opened card the links an agent wrote show their site, and the ones a person wrote do not", async () => {
  for (const [agent, plan] of [[true, "See the plan (collect.example.net)."], [false, "See the plan."]]) {
    const { ctx, page, errors } = await openSpaces(browser, { width: 1440, height: 1000, path: "/northwind/TSK-2", reply: (space, method, path) => (method === "GET" && path === "/issues/TSK-2" ? opened(agent) : null) });
    try {
      await page.waitForSelector('.p99-panel.is-open [data-entry="c2"] .p99-body a');
      const words = (sel) => page.locator(`.p99-panel.is-open ${sel}`).allTextContents();
      assert.deepEqual(await words('[data-view="item"] .p99-body:not(.p99-thread .p99-body)'), [plan]);
      assert.deepEqual(await words('[data-entry="c1"] .p99-body'), ["See the agent's notes (collect.example.net)."]);
      assert.deepEqual(await words('[data-entry="c2"] .p99-body'), ["See the person's notes."]);
      assert.deepEqual(errors, []);
    } finally {
      await ctx.close();
    }
  }
});

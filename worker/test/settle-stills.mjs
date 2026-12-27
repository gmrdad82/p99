import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { launch, stage } from "./sheet-stage.mjs";
import { BOTH, boarded, talked } from "./settle-stage.mjs";

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const browser = await launch();
const sizes = [["wide", { width: 1440, height: 900 }], ["phone", { width: 393, height: 852, touch: true, scale: 2 }]];
const inRoot = (page, sel) => page.locator(sel).first();
try {
  for (const [name, size] of sizes) for (const dark of [false, true]) {
    const tail = `${name}-${dark ? "dark" : "light"}`;
    for (const kind of ["turn", "unseen", "agreed", "stopped", "last", "allowed"]) {
      if (kind === "turn" && dark) continue;
      const s = await stage(browser, { ...size, dark, body: "The total keeps the old shipping price after the address changes.", order: "old", world: { issue: talked(kind, BOTH) } });
      if (kind === "unseen" || kind === "last") { await inRoot(s.page, ".p99-talk-line").click(); await s.page.waitForTimeout(500); }
      await s.page.evaluate(() => {
        const r = [...document.querySelectorAll("p99-root")].map((x) => x.shadowRoot).find((x) => x?.querySelector(".p99-panel.is-open [data-view=item]"));
        for (const e of r.querySelectorAll("*")) if (e.scrollHeight > e.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(e).overflowY)) e.scrollTop = e.scrollHeight;
      });
      await s.page.waitForTimeout(300);
      await s.page.screenshot({ path: join(out, `web-card-${kind}-${tail}.png`) });
      if (s.errors.length) console.log(kind, tail, s.errors);
      await s.context.close();
    }
    for (const [what, path, ready] of [["board", "/?lane=in-progress", ".tile .say"], ["waiting", "/?pick=waiting", ".wgo"]]) {
      const s = await stage(browser, { ...size, dark, world: { board: (base) => boarded(base, BOTH), path, ready } });
      await s.page.screenshot({ path: join(out, `web-${what}-${tail}.png`) });
      if (what === "waiting") {
        await s.page.locator('.wrow[data-key="TSK-217"] .askline').click();
        await s.page.waitForTimeout(400);
        await s.page.screenshot({ path: join(out, `web-plan-${tail}.png`) });
      }
      if (s.errors.length) console.log(what, tail, s.errors);
      await s.context.close();
    }
  }
} finally {
  await browser.close();
}

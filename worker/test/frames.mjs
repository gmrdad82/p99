const install = () => {
  if (window.__frames99) return;
  const roots = (from = document) => [from, ...[...from.querySelectorAll("*")].filter((e) => e.shadowRoot).flatMap((e) => roots(e.shadowRoot))];
  const ends = (a) => a.effect && Number.isFinite(a.effect.getComputedTiming().endTime);
  const live = () => [...new Set(roots().flatMap((r) => r.getAnimations()))].filter(ends);
  const held = new Set();
  let film = null;
  const step = () => {
    if (!film) return;
    for (const a of live()) {
      if (!held.has(a)) {
        if (a.playState !== "running") continue;
        held.add(a);
        a.pause();
        a.currentTime = 0;
      } else if (a.playState === "paused") {
        const next = a.currentTime + film.step;
        if (next < a.effect.getComputedTiming().endTime) a.currentTime = next;
        else a.finish();
      }
    }
    const seen = film.read();
    if (seen !== undefined && seen !== null) film.seen.push(seen);
    requestAnimationFrame(step);
  };
  window.__frames99 = {
    start(read, step99) {
      film = { read, step: step99, seen: [] };
      for (const a of live()) {
        if (a.playState !== "running") continue;
        held.add(a);
        a.pause();
      }
      requestAnimationFrame(step);
    },
    stop() {
      const seen = film.seen;
      film = null;
      for (const a of held) if (a.playState === "paused") a.finish();
      held.clear();
      return seen;
    },
    count: () => film.seen.length,
    busy: () => live().some((a) => a.playState === "running" || (held.has(a) && a.playState === "paused")),
  };
};

export async function film(page, read, arg, step = 16) {
  await page.evaluate(install);
  await page.evaluate(([read, arg, step]) => {
    const look = (0, eval)(`(${read})`);
    window.__frames99.start(() => look(document.querySelector("p99-root.app-board").shadowRoot, arg), step);
  }, [String(read), arg, step]);
}

export const filmed = (page) => page.evaluate(() => window.__frames99.stop());

export const filmedAtLeast = (page, frames) => page.waitForFunction((frames) => window.__frames99.count() >= frames, frames, { timeout: 25000 });

export async function still(page) {
  await page.evaluate(install);
  await page.evaluate(() => new Promise((done) => {
    let quiet = 0;
    const look = () => {
      quiet = window.__frames99.busy() ? 0 : quiet + 1;
      if (quiet >= 4) done();
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  }));
}

export const SLOTS = 12;

export function lowestFree(slots, used) {
  for (let at = 0; at < slots; at++) if (!used.includes(at)) return at;
  return used.length % Math.max(1, slots);
}

export function repaired(slots, stored, asked, first) {
  const of = (m) => (m && typeof m === "object" && !Array.isArray(m) ? m : {});
  const a = of(stored), b = of(asked);
  const entries = [...Object.keys(a).sort().map((s) => [s, a[s]]), ...Object.keys(b).sort().filter((s) => !Object.hasOwn(a, s)).map((s) => [s, b[s]])];
  const out = {}, used = [], later = [];
  for (const [slug, v] of entries) {
    if (Number.isInteger(v) && v >= 0 && v < slots && (!used.includes(v) || used.length >= slots)) {
      out[slug] = v;
      used.push(v);
    } else later.push(slug);
  }
  later.sort((x, y) => (y === first) - (x === first));
  for (const slug of later) {
    const colour = lowestFree(slots, used);
    out[slug] = colour;
    used.push(colour);
  }
  return out;
}

export function settled(slots, stored, slugs, first) {
  const fresh = {};
  for (const slug of slugs) fresh[slug] = null;
  return repaired(slots, stored, fresh, first);
}

export function sameColours(a, b) {
  const x = Object.entries(a || {}), y = b || {};
  return x.length === Object.keys(y).length && x.every(([slug, n]) => Object.hasOwn(y, slug) && y[slug] === n);
}

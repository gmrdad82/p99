export const PAUSE = "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.";

export const LIMITS = [
  [/row[s]? read|read limit|reads? limit/i, PAUSE, true],
  [/row[s]? writ|write limit|writes? limit/i, PAUSE, true],
  [/storage|db size|database size|too large|size limit/i, "This space's database is full; delete old cards or upgrade the Cloudflare plan", false],
  [/limit|exceeded|quota|7500|7429/i, PAUSE, true],
];

function matched(error) {
  const text = String((error && (error.message || error.cause?.message)) || "");
  if (!/D1|SQLITE|database|limit|exceeded|quota/i.test(text) || !/limit|exceeded|quota|7500|7429/i.test(text)) return null;
  return LIMITS.find(([pattern]) => pattern.test(text)) ?? null;
}

export function limitOf(error) {
  const hit = matched(error);
  return hit && { said: hit[1], daily: hit[2] };
}

export function limitMessage(error) {
  return limitOf(error)?.said ?? null;
}

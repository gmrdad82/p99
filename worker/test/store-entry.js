import { door } from "../src/door.js";
import { isConnections, isSharedConnector } from "../src/connector-door.js";
import { wireAnswer } from "../src/connector-wire.js";
import { handle, scheduled } from "../src/profile-store.js";

const answering = { fetch: async (request) => ((await request.json()).op === "end" ? wireAnswer("ended") : wireAnswer("ok", { answer: { cards: [], next_cursor: null } })) };

function countedRows(db, tally) {
  const add = (result) => {
    tally.reads += Math.max(0, Number(result?.meta?.rows_read) || 0);
    tally.writes += Math.max(0, Number(result?.meta?.rows_written) || 0);
    return result;
  };
  const wrap = (stmt) => ({
    inner: stmt,
    bind: (...args) => wrap(stmt.bind(...args)),
    run: async () => add(await stmt.run()),
    all: async () => add(await stmt.all()),
    first: async (column) => {
      const row = add(await stmt.all()).results[0];
      if (row === undefined) return null;
      return column === undefined ? row : (row[column] ?? null);
    },
  });
  return {
    prepare: (sql) => wrap(db.prepare(sql)),
    batch: async (statements) => {
      const results = await db.batch(statements.map((s) => s.inner));
      for (const result of results) add(result);
      return results;
    },
  };
}

export default {
  async fetch(request, raw, ctx) {
    const tally = { reads: 0, writes: 0 };
    const url = new URL(request.url);
    if (url.pathname === "/__reads/cron") {
      const waiting = [];
      scheduled({ cron: "*/15 * * * *", scheduledTime: Number(url.searchParams.get("at")) }, { ...raw, DB: countedRows(raw.DB, tally) }, { waitUntil: (p) => waiting.push(p) });
      await Promise.all(waiting);
      return new Response("{}", { headers: { "content-type": "application/json", "x-p99-rows": `${tally.reads},${tally.writes}` } });
    }
    const env = { ...raw, DB: countedRows(raw.DB, tally) };
    const connector = isSharedConnector(url.pathname) || isConnections(url.pathname);
    const response = connector ? await door(request, { ...env, ASK: answering, SIGN_KEY: atob(raw.SIGN_KEY_64) }, null, new Date().toISOString()) : await handle(request, env, undefined, ctx);
    const copy = new Response(response.body, response);
    copy.headers.set("x-p99-rows", `${tally.reads},${tally.writes}`);
    return copy;
  },
  scheduled,
};

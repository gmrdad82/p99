import { K, boardLinks, emailOf } from "./kit.js";
import { randomToken } from "./bytes.js";
import { liveRows } from "./connector-auth.js";
import { asPerson } from "./connector.js";
import { MAX_ANSWER_CHARS, toolNamed } from "./connector-list.js";
import { TROUBLE, logged } from "./connector-mcp.js";
import { CLIENTS, LIFE, OLD_TOKEN, genuine, iso, minted } from "./connector-oauth.js";
import { GRANT_MS, REF, openedCall, wireAnswer } from "./connector-wire.js";
import { limitOf } from "./limits.js";
import { NOT_LINKED, doorSigner, linkMark, sharedLink, syncSeats } from "./link.js";
import { setUpHere } from "./profiles.js";
import { said } from "./said.js";
import { spaceOf } from "./spaces.js";
import { admittedCode, trustedCodes } from "./standalone.js";

const LEAST_ROOM = 4000;
const GRANT_BYTES = 1024;
const ENDS = ["person", "removed", "client", OLD_TOKEN, "idle", "unfinished", "unlinked", "forgotten"];
export const PERSON_CONNECTS = "only a person connects an assistant";
const NO_BOARD = "the shared sign-in can't connect assistants yet; try again later";
const NO_GRANT = "This space's permission was used already, is too old, or is for another e-mail than the one you signed in with. Try again.";

const known = (name) => typeof name === "string" && Object.hasOwn(CLIENTS, name);

async function boardSigns(env, link) {
  if (await doorSigner(env, link)) return;
  await syncSeats(env);
  if (!(await doorSigner(env, link))) K.fail(503, NO_BOARD);
}

async function connecting(c) {
  const { env } = c;
  const title = `P99 ${spaceOf(env).name}`;
  const email = String(c.actor.email).toLowerCase();
  const { results } = await env.DB.prepare("SELECT * FROM codes WHERE email = ?1 AND revoked_at IS NULL ORDER BY id DESC").bind(email).all();
  if (results.length === 0) K.fail(403, `you have no personal code in ${title}`);
  if (!admittedCode(trustedCodes(results), c.dir)) K.fail(403, `your access to ${title} is parked: it opens no project; ask an Owner of the space`);
  const code = results.find((row) => row.totp_secret);
  if (!code) K.fail(403, `your code for ${title} has no authenticator; an Owner adds one with p99 invites totp`);
  if (!K.managersOf(env).includes(email) && !(await setUpHere(env, email))) K.fail(403, `open this space's board once, at ${boardLinks(env).url}, then connect`);
  return code.id;
}

async function grantConnection(c) {
  const link = sharedLink(c.env);
  if (!link) K.fail(404, NOT_LINKED);
  if (!c.actor || c.actor.agent) K.fail(403, PERSON_CONNECTS);
  const { client, ...more } = await K.readJson(c, GRANT_BYTES);
  if (!known(client) || Object.keys(more).length > 0) K.fail(400, `send client alone, one of ${Object.keys(CLIENTS).join(", ")}`);
  const codeId = await connecting(c);
  await boardSigns(c.env, link);
  const tag = randomToken(16);
  const grant = await minted(c.env, "p99g", tag);
  const until = iso(Date.now() + GRANT_MS);
  const { meta } = await c.env.DB.prepare(
    `INSERT INTO connections (tag, code_id, client, client_id, return_to, resource, challenge, grant_hash, grant_until, until, link)
     SELECT ?1, ?2, ?3, '', '', ?4, '', ?5, ?6, ?6, ?7
      WHERE EXISTS (SELECT 1 FROM codes WHERE id = ?2 AND revoked_at IS NULL AND totp_secret IS NOT NULL)`,
  )
    .bind(tag, codeId, client, `${link.door}/mcp`, grant.hash, until, await linkMark(link))
    .run();
  if (meta.changes !== 1) K.fail(409, "your access changed just now; try again");
  return K.json(200, { grant: grant.token, until });
}

export const GRANT_ROUTES = [["POST", /^\/connections\/grant$/, grantConnection]];

const RUNS = { redeem, tool: useTool, end };

export async function connectorCall(request, env, ctx, url) {
  const link = sharedLink(env);
  const call = link && request.headers.has("x-p99-sign") ? await opened(request, env, link) : null;
  if (!call) return K.json(404, { error: "no such route" });
  try {
    return await RUNS[call.op](env, call, await linkMark(link), ctx, url);
  } catch (error) {
    logged(toolNamed(call.tool)?.name ?? call.op, error);
    const hit = limitOf(error);
    if (hit && call.op !== "end") return wireAnswer(call.op === "tool" ? "said" : "no", { said: hit.said });
    return K.json(500, { error: "server_error", error_description: TROUBLE });
  }
}

async function opened(request, env, link) {
  try {
    return await openedCall(request, { publicKey: await doorSigner(env, link), key: link.key, handle: link.handle });
  } catch (error) {
    if (error instanceof K.Failure) return null;
    throw error;
  }
}

async function redeem(env, call, mark) {
  const nowMs = Date.now();
  const held = await genuine(env, call.grant, ["p99g"]);
  const end = Math.min(Date.parse(call.until), nowMs + LIFE.connection);
  if (!held || !(end > nowMs)) return wireAnswer("no", { said: NO_GRANT });
  const { meta } = await env.DB.prepare(
    `UPDATE connections SET started_at = ?2, until = ?3, refresh_until = ?3
      WHERE tag = ?1 AND link = ?4 AND grant_hash = ?5 AND client = ?6 AND started_at IS NULL AND ended_at IS NULL AND grant_until > ?2
        AND EXISTS (SELECT 1 FROM codes k WHERE k.id = connections.code_id AND k.revoked_at IS NULL AND k.email = ?7)`,
  )
    .bind(held.tag, iso(nowMs), iso(end), mark, held.hash, String(call.client), emailOf(call.email))
    .run();
  return meta.changes === 1 ? wireAnswer("open") : wireAnswer("no", { said: NO_GRANT });
}

async function useTool(env, { ref, tool: name, given, room }, mark, ctx, url) {
  if (!REF.test(ref)) return wireAnswer("gone");
  const tool = toolNamed(name);
  if (!tool || !K.isObject(given)) return wireAnswer("said", { said: "There is no such tool here. This space may need an update." });
  const { handle } = sharedLink(env);
  const space = spaceOf(env).name;
  const at = { handle, space, title: `P99 ${space}`, issuer: `${url.origin}/_p99` };
  const fits = Math.min(MAX_ANSWER_CHARS, Math.max(LEAST_ROOM, Number.isSafeInteger(room) ? room : 0));
  const rows = (DB, now) => liveRows(DB, "c.link = ?3", ref, now, mark);
  const { result, parked } = await asPerson(env, ctx, at, { turn: ref, tag: ref, writes: Boolean(tool.writes), rows }, async (edit, use) => ({ result: await use(tool, given, { room: fits }) }));
  if (parked) return wireAnswer("said", { said: said(parked) });
  if (!result) return wireAnswer("gone");
  const { text } = result.content[0];
  return result.isError ? wireAnswer("said", { said: text }) : wireAnswer("ok", { answer: JSON.parse(text) });
}

async function end(env, { ref, by }, mark) {
  await env.DB.prepare("UPDATE connections SET ended_at = ?2, ended_by = ?3 WHERE tag = ?1 AND link = ?4 AND ended_at IS NULL")
    .bind(String(ref), iso(Date.now()), ENDS.includes(by) ? by : "removed", mark)
    .run();
  return wireAnswer("ended");
}

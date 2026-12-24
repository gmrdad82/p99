import { agentOf } from "./agents.js";
import { DONE_AT, LANES } from "./cards.js";
import { getCard, listCards } from "./cards-read.js";
import { postCard, postCardComment, postCardStatus } from "./cards-write.js";
import { MAX_ANSWER_CHARS, MAX_WAITING, NOTE, inputOf, plainResult, shownInput } from "./connector-list.js";
import { projectNamed, reachesItem, requireEditorOf } from "./grants.js";
import { K } from "./kit.js";
import { LANES_SQL } from "./lanes.js";
import { getWaiting } from "./needs-you.js";
import { listPeople } from "./people.js";
import { said } from "./said.js";
import { bodyShown, visible } from "./shown.js";
import { listProjects } from "./spaces.js";

const MAX_TEXT_CHARS = 44000;
const MAX_THREAD_CHARS = 200000;
const MAX_NAMED_CHARS = 40;
const MAX_LINKS = 10;
const SLOT_MS = 10 * 60 * 1000;
const TOLD = {
  "since must be a time like 2026-10-22T08:00:00Z": "changed_since must be a time like 2026-10-22T08:00:00Z.",
  "parent must name a comment on this card": "reply_to must be the id of a comment on this card.",
  "assignee must be a username, me or null": "person must be a username, me or null.",
};

const RUNS = {
  list_cards: async (call) => {
    const { project: name, lanes = [], mark, changed_since: since, limit = 25, cursor } = call.given;
    const page = async (most) => {
      const body = await read(call, "/cards", { project: name, status: lanes, mark, since, limit: most, cursor }, listCards);
      return { rows: body.cards.map((card) => briefOf(call, card)), more: { next_cursor: body.next_cursor } };
    };
    for (let most = limit; ; ) {
      const { rows, more } = await page(most);
      const kept = fitting(call, "cards", rows, more);
      if (kept === rows.length || most === 1) return answerOf(call, "cards", rows, more);
      most = Math.max(1, kept);
    }
  },
  waiting_cards: async (call) => {
    const body = await read(call, "/cards/waiting", {}, getWaiting);
    const rows = body.cards.slice(0, MAX_WAITING).map((card) => ({ ...briefOf(call, card), reason: card.reason }));
    return list(call, "cards", rows, { count: body.count });
  },
  search_cards: async (call) => {
    const { text: q, state = "open", project: name, limit = 20 } = call.given;
    const body = await read(call, "/issues", { scope: "all", status: state, q, project: name, limit }, foundCards);
    return list(call, "cards", body.cards.map((card) => briefOf(call, card)), body.more ? { more: true } : {});
  },
  read_card: async (call) => {
    const body = await named(call.asked, () => read(call, `/cards/${call.asked.id}`, {}, getCard, [String(call.asked.id)]));
    return thread(call, body);
  },
  list_projects: async (call) => {
    const body = await read(call, "/projects", {}, listProjects);
    return list(call, "projects", body.projects.map((p) => ({ name: visible(p.name), open: p.open, done: p.done, ...(p.archived ? { archived: true } : {}) })));
  },
  list_people: async (call) => {
    const body = await read(call, "/people", {}, listPeople);
    return list(call, "people", body.people.map((p) => ({ username: p.username, name: nameShown(p.name), ...(p.roles ? { roles: p.roles.map((r) => roleShown(r)) } : roleShown(p)) })));
  },
  create_card: changing(async (c, call) => {
    const uids = await uidsOf(call);
    const made = await c.env.DB.prepare("SELECT id FROM items WHERE client_uid IN (?1, ?2)").bind(...uids).first();
    if (made) return { id: made.id, already: true };
    await openProject(c, call.given.project);
    await call.reserve();
    const { project: name, title, text: body = "", kind } = call.given;
    const done = await send(c, call, "POST", "/cards", { client_uid: uids[0], project: name, title, body, kind }, postCard);
    return { id: K.parseKey(done.body.card.key), already: done.status === 200 };
  }),
  comment_on_card: changing(async (c, call) => {
    const row = await cardAsked(c, call);
    const uids = await uidsOf(call);
    const seen = await commentSeen(c, uids);
    if (seen) return { id: row.id, already: true, comment: seen.id };
    await call.reserve();
    const { text: body, reply_to: parent } = call.given;
    const done = await send(c, call, "POST", `/cards/${row.id}/comments`, { client_uid: uids[0], body, parent }, postCardComment, [String(row.id)]);
    return { id: row.id, already: done.status === 200, comment: done.body.comment.id };
  }),
  move_card: changing(async (c, call) => {
    const row = await cardAsked(c, call);
    const { lane, comment } = call.given;
    const uids = comment ? await uidsOf(call) : null;
    const seen = uids ? await commentSeen(c, uids) : null;
    if (seen && laneOf(row) === lane) return { id: row.id, already: true };
    if (comment && !seen && laneOf(row) === lane && (!row.open || row.lane_at !== null)) K.fail(400, `${call.asked.shown} is in ${lane} already, so nothing moved and no comment was written. comment_on_card writes one.`);
    await call.reserve();
    await send(c, call, "POST", `/cards/${row.id}/status`, { status: lane, ...(uids && !seen ? { note: comment, client_uid: uids[0] } : {}) }, postCardStatus, [String(row.id)]);
    return { id: row.id, was: row.mark };
  }),
  assign_card: changing(async (c, call) => {
    const row = await cardAsked(c, call);
    await call.reserve();
    await send(c, call, "PATCH", `/issues/${row.id}`, { assignee: call.given.person }, K.patchIssue, [String(row.id)]);
    return { id: row.id };
  }),
  mark_card: changing(async (c, call) => {
    const row = await cardAsked(c, call);
    const { comment } = call.given;
    const mark = call.given.mark === "none" ? null : call.given.mark;
    const uids = comment ? await uidsOf(call) : null;
    const seen = uids ? await commentSeen(c, uids) : null;
    if (seen && (row.mark ?? null) === mark) return { id: row.id, already: true };
    if (comment && !seen && (row.mark ?? null) === mark && !(mark && row.mark_auto)) K.fail(400, `${call.asked.shown} has ${mark ? "this mark" : "no mark"} already, so nothing changed and no comment was written. comment_on_card writes one.`);
    await call.reserve();
    await send(c, call, "PATCH", `/issues/${row.id}`, { mark, ...(uids ? { note: comment, client_uid: seen?.client_uid ?? uids[0] } : {}) }, K.patchIssue, [String(row.id)]);
    return { id: row.id };
  }),
};

function changing(write) {
  return (call) => written(write, call);
}

export async function runTool(tool, sent, at, how) {
  try {
    const given = inputOf(tool, sent);
    const asked = tool.input.key ? keyAsked(given.key, at) : null;
    return { content: [{ type: "text", text: await RUNS[tool.name]({ room: MAX_ANSWER_CHARS, tool, given, asked, at, ...how }) }] };
  } catch (error) {
    if (error instanceof K.Failure) return plainResult(TOLD[error.message] ?? said(error.message));
    throw error;
  }
}

function keyAsked(raw, at) {
  const shown = shownInput(raw);
  const how = `This is ${at.title}, and its cards are written like ${at.handle}/BUG-12.`;
  const cut = raw.trim().indexOf("/");
  if (cut < 0) K.fail(400, `${shown} names no space. ${how}`);
  if (raw.trim().slice(0, cut) !== at.handle) K.fail(400, `${shown} is not a card of this space. ${how}`);
  const found = /^([A-Za-z]{1,10})-(\d{1,15})$/.exec(raw.trim().slice(cut + 1));
  const kind = found ? K.kindOfPrefix(found[1]) : null;
  const id = kind ? K.parseKey(found[0]) : null;
  if (id === null) K.fail(400, `${shown} is not a card's key. ${how}`);
  return { id, kind, shown };
}

async function named(asked, look) {
  try {
    return await look();
  } catch (error) {
    if (error instanceof K.Failure && error.status === 404) K.fail(404, `no card ${asked.shown}`);
    throw error;
  }
}

async function cardAsked(c, { asked, at, tool }) {
  const row = await named(asked, () => K.loadItem(c, String(asked.id)));
  if (row.kind !== asked.kind) K.fail(400, `${asked.shown} is ${at.handle}/${K.keyOf(row.kind, row.id)} now. Use that key.`);
  if (tool.edit) requireEditorOf(c, row);
  return row;
}

async function openProject(c, name) {
  const project = projectNamed(c.dir, name);
  if (!project || !reachesItem(c.reach, { project_id: project.id })) return;
  requireEditorOf(c, { project_id: project.id });
  const now = await c.env.DB.prepare("SELECT archived_at FROM projects WHERE id = ?1").bind(project.id).first();
  if (now?.archived_at) K.fail(400, `${shownInput(name)} is archived, so its cards are off the board and nothing was filed. Pick another project, or ask an Owner to bring it back.`);
}

function to(at, path) {
  return new URL(`${at.issuer}/api${path}`);
}

async function read(call, path, params, handler, args = []) {
  const url = to(call.at, path);
  for (const [name, value] of Object.entries(params)) for (const one of [value ?? []].flat()) url.searchParams.append(name, one);
  return (await K.runHandler(call.context(new Request(url), url), handler, args)).json();
}

async function send(c, { at }, method, path, body, handler, args = []) {
  c.url = to(at, path);
  c.request = new Request(c.url, { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const response = await handler(c, ...args);
  return { status: response.status, body: await response.json() };
}

async function written(write, call) {
  const url = to(call.at, "/cards");
  const response = await K.runHandler(call.context(new Request(url, { method: "POST" }), url), (c) => changed(c, write, call), []);
  return response.text();
}

async function changed(c, write, call) {
  if (call.tool.edit) K.requireEditor(c);
  let done;
  try {
    done = await write(c, call);
  } catch (error) {
    if (!(error instanceof K.Failure) || error.status !== 409) throw error;
    done = await write(c, call);
  }
  const { id, already, comment, was } = done;
  const now = await cardNow(c, call.at, id);
  return K.json(200, { ...headOf(call.at), ...now, ...(was && !now.mark ? { mark_cleared: was } : {}), ...(comment ? { comment } : {}), ...(already ? { already: true } : {}) });
}

async function uidsOf({ tool, given, asked, tag, now, hash }) {
  const said = JSON.stringify(Object.keys(tool.input).map((name) => (name === "key" ? asked.id : (given[name] ?? null))));
  const slot = Math.floor(Date.parse(now) / SLOT_MS);
  return Promise.all([slot, slot - 1].map(async (at) => `connector.${(await hash(`connector-write:${tag}:${tool.name}:${at}:${said}`)).slice(0, 48)}`));
}

function commentSeen(c, uids) {
  return c.env.DB.prepare("SELECT id, client_uid FROM comments WHERE client_uid IN (?1, ?2)").bind(...uids).first();
}

function laneOf(row) {
  return LANES[row.open && !row.label_closes ? (row.lane_at ?? 0) : DONE_AT] ?? null;
}

function urlOf(env, key) {
  return K.cardLinks(env, key)?.url ?? null;
}

async function cardNow(c, at, id) {
  const row = await K.loadItem(c, String(id));
  const key = K.keyOf(row.kind, row.id);
  const held = c.dir.projects.get(row.project_id) ?? (await c.env.DB.prepare("SELECT name, archived_at IS NOT NULL AS archived FROM projects WHERE id = ?1").bind(row.project_id).first());
  return { key: `${at.handle}/${key}`, title: visible(row.title), project: visible(held?.name ?? null), ...(held?.archived ? { archived: true } : {}), lane: laneOf(row), mark: row.mark ?? null, assignee: row.assignee ? (row.assignee_username ?? null) : null, url: urlOf(c.env, key) };
}

async function foundCards(c) {
  const body = await (await K.listIssues(c)).json();
  const { results } = await c.env.DB.prepare(LANES_SQL).all();
  const lanes = new Map(results.map((lane, at) => [lane.name, LANES[at] ?? null]));
  const cards = body.issues.map((i) => ({ ...i, status: lanes.get(i.label) ?? null, assignee: i.assignee?.username ?? null }));
  return K.json(200, { cards, more: body.next_cursor !== null });
}

function headOf(at) {
  return { space: at.space, note: NOTE };
}

function briefOf({ at, archived }, card) {
  return {
    key: `${at.handle}/${card.key}`,
    kind: card.kind,
    title: visible(card.title),
    project: visible(card.project),
    ...(archived.has(card.project) ? { archived: true } : {}),
    lane: card.status,
    mark: card.mark ?? null,
    assignee: card.assignee ?? null,
    ...(card.due ? { due: card.due } : {}),
    comments: card.comments,
    created_at: card.created_at,
    changed_at: card.changed_at ?? card.updated_at,
  };
}

function roleShown({ role, projects }) {
  return { role, projects: projects?.map(visible) ?? null };
}

function nameShown(name) {
  const shown = visible(name);
  return typeof shown === "string" && shown.length > 0 && !shown.includes("@") ? shown : null;
}

function personShown(p) {
  return p ? { username: p.username ?? null, name: nameShown(p.name), ...(p.agent ? { through: agentOf(p.via).name } : {}) } : null;
}

function answerOf(call, name, rows, more) {
  return JSON.stringify({ ...headOf(call.at), ...more, [name]: rows });
}

function fitting(call, name, rows, more) {
  let kept = rows.length;
  for (;;) {
    const { length } = answerOf(call, name, rows.slice(0, kept), kept < rows.length ? { ...more, more: true } : more);
    if (length <= call.room || kept === 0) return kept;
    kept = Math.floor((kept * call.room) / (length + 1));
  }
}

function list(call, name, rows, more = {}) {
  const kept = fitting(call, name, rows, more);
  return answerOf(call, name, rows.slice(0, kept), kept < rows.length ? { ...more, more: true } : more);
}

function textShown(value) {
  const { text: whole, hidden, cut } = bodyShown(value);
  let kept = whole;
  for (let size = JSON.stringify(kept).length; size > MAX_TEXT_CHARS; size = JSON.stringify(kept).length) {
    kept = kept.slice(0, Math.floor((kept.length * MAX_TEXT_CHARS) / (size + 1))).replace(/[\ud800-\udbff]$/, "");
  }
  return { text: kept, ...(hidden ? { hidden_text: true } : {}), ...(cut || kept.length < whole.length ? { text_cut: true } : {}) };
}

function lengthOf(value) {
  return String(value ?? "").length;
}

function commentShown(cm) {
  return { id: cm.id, ...(cm.parent_id ? { reply_to: cm.parent_id } : {}), by: personShown(cm.author), at: cm.created_at, ...(cm.internal ? { internal: true } : {}), ...textShown(cm.body) };
}

function thread(call, { card, comments }) {
  const { before } = call.given;
  const links = card.links.slice(-MAX_LINKS).map((l) => ({ ref: visible(l.ref), note: visible(l.note), by: personShown(l.by), at: l.at }));
  const first = { filed_by: personShown(card.reporter), changed_by: personShown(card.changed_by), url: urlOf(call.env, card.key), ...(links.length ? { links } : {}), ...textShown(card.body) };
  const answer = { ...headOf(call.at), card: { ...briefOf(call, card), ...(before ? {} : first) }, comments: [] };
  const waiting = comments.filter((cm) => !before || cm.id < before).reverse();
  let size = JSON.stringify(answer).length + MAX_NAMED_CHARS;
  let looked = before ? 0 : lengthOf(card.body);
  for (const cm of waiting) {
    looked += lengthOf(cm.body);
    if (looked > MAX_THREAD_CHARS && answer.comments.length > 0) break;
    const shown = commentShown(cm);
    size += JSON.stringify(shown).length + 1;
    if (size > call.room) break;
    answer.comments.push(shown);
  }
  const at = answer.comments.length;
  if (at < waiting.length) answer.older = at > 0 ? waiting[at - 1].id : waiting[0].id + 1;
  return JSON.stringify(answer);
}

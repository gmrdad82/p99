import { K } from "./kit.js";
import { open, seal } from "./bytes.js";
import { agentSaid } from "./agents.js";
import { projectNamed } from "./grants.js";

const SERVICES = ["slack", "discord"];
const EVENTS = ["new", "comment", "status", "shipped"];
const HOOK_TTL_MS = 30 * 1000;
const SEND_TIMEOUT_MS = 5000;
const MAX_LINES = 10;
const MAX_URL_CHARS = 512;
const SLACK_HOST = "hooks.slack.com";
const SLACK_PATH = /^\/services\/[A-Za-z0-9]{1,64}\/[A-Za-z0-9]{1,64}\/[A-Za-z0-9]{1,128}$/;
const DISCORD_HOSTS = new Set(["discord.com", "discordapp.com"]);
const DISCORD_PATH = /^\/api(?:\/v\d{1,2})?\/webhooks\/\d{1,25}\/[A-Za-z0-9_-]{1,128}$/;
const TEST_ORIGIN = /^http:\/\/127\.0\.0\.1:\d{1,5}$/;
const KIND_NAMES = { bug: "Bug", feature: "Feature", improvement: "Improvement", question: "Question", task: "Task", video: "Video" };

export function hookTarget(raw) {
  if (typeof raw !== "string" || raw.length > MAX_URL_CHARS) return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.search || url.hash) return null;
  const host = url.hostname.toLowerCase();
  if (host === SLACK_HOST && SLACK_PATH.test(url.pathname)) return { service: "slack", url: `https://${host}${url.pathname}` };
  if (DISCORD_HOSTS.has(host) && DISCORD_PATH.test(url.pathname)) {
    return { service: "discord", url: `https://${host}${url.pathname}` };
  }
  return null;
}

async function unseal(env, text) {
  return new TextDecoder().decode(await open(env, "p99 hooks", text));
}

let cache = null;

function forgetHooks() {
  cache = null;
}

async function loadHooks(env) {
  if (cache && Date.now() - cache.at < HOOK_TTL_MS) return cache.rows;
  const { results } = await env.DB.prepare("SELECT project_id, service, url_sealed, events_json FROM project_hooks").all();
  cache = {
    at: Date.now(),
    rows: results.map((r) => ({ project_id: r.project_id, service: r.service, sealed: r.url_sealed, events: parseEvents(r.events_json) })),
  };
  return cache.rows;
}

function parseEvents(text) {
  try {
    const list = JSON.parse(text);
    return Array.isArray(list) ? list.filter((e) => EVENTS.includes(e)) : [];
  } catch {
    return [];
  }
}

function hookOf(row, dir) {
  return {
    project: dir.projects.get(row.project_id)?.name ?? null,
    service: row.service,
    hint: row.hint,
    events: parseEvents(row.events_json),
    created_at: row.created_at,
    updated_at: row.updated_at,
    last_status: row.last_status ?? null,
    last_at: row.last_at ?? null,
  };
}

function validEvents(value, fail) {
  if (!Array.isArray(value) || value.length === 0 || value.length > EVENTS.length * 2) {
    fail(400, `events must list one or more of ${EVENTS.join(", ")}`);
  }
  for (const e of value) if (!EVENTS.includes(e)) fail(400, `events must list one or more of ${EVENTS.join(", ")}`);
  return EVENTS.filter((e) => value.includes(e));
}

function projectArg(c, rawProject) {
  const project = projectNamed(c.dir, K.decodeURIComponentSafe(rawProject).trim());
  if (!project) K.fail(404, "no such project");
  return project;
}

function requirePepper(env, fail) {
  if (typeof env.CODE_PEPPER !== "string" || env.CODE_PEPPER.length === 0) {
    fail(500, "the Worker has no CODE_PEPPER secret; run p99 deploy");
  }
}

export function hookRoutes() {
  const { fail, json } = K;

  async function listHooks(c) {
    K.requireEmptyBody(c);
    K.requireManager(c);
    const { results } = await c.env.DB.prepare("SELECT * FROM project_hooks ORDER BY project_id, service").all();
    const hooks = results.map((r) => hookOf(r, c.dir));
    hooks.sort((a, b) => String(a.project).localeCompare(String(b.project)) || a.service.localeCompare(b.service));
    return json(200, { hooks });
  }

  async function putHook(c, rawProject) {
    const body = await K.readJson(c, K.MAX_JSON_BYTES);
    const project = projectArg(c, rawProject);
    const target = hookTarget(body.url);
    if (!target) {
      fail(400, "url must be a Slack incoming webhook (https://hooks.slack.com/services/…) or a Discord webhook (https://discord.com/api/webhooks/…)");
    }
    if (body.service !== undefined && body.service !== null && body.service !== target.service) {
      fail(400, `that url is a ${target.service} webhook, not a ${body.service} one`);
    }
    const keep = body.events === undefined || body.events === null;
    const events = keep ? EVENTS : validEvents(body.events, fail);
    requirePepper(c.env, fail);
    const row = await c.env.DB.prepare(
      `INSERT INTO project_hooks (project_id, service, url_sealed, hint, events_json, created_at, created_by, updated_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6)
       ON CONFLICT (project_id, service) DO UPDATE SET url_sealed = excluded.url_sealed, hint = excluded.hint,
         events_json = CASE WHEN ?8 THEN project_hooks.events_json ELSE excluded.events_json END,
         updated_at = excluded.updated_at, last_status = NULL, last_at = NULL
       RETURNING *`,
    )
      .bind(
        project.id,
        target.service,
        await seal(c.env, "p99 hooks", target.url),
        target.url.slice(-4),
        JSON.stringify(events),
        c.now,
        c.actor ? c.actor.email : null,
        keep ? 1 : 0,
      )
      .first();
    forgetHooks();
    return json(200, hookOf(row, c.dir));
  }

  async function deleteHook(c, rawProject) {
    K.requireEmptyBody(c);
    const project = projectArg(c, rawProject);
    const service = c.url.searchParams.get("service");
    if (service !== null && !SERVICES.includes(service)) fail(400, `service must be ${SERVICES.join(" or ")}`);
    const { meta } = await c.env.DB.prepare("DELETE FROM project_hooks WHERE project_id = ?1 AND (?2 IS NULL OR service = ?2)")
      .bind(project.id, service)
      .run();
    forgetHooks();
    if (!meta.changes) fail(404, "no such hook");
    return new Response(null, { status: 204 });
  }

  async function testHook(c, rawProject) {
    K.requireEmptyBody(c);
    const project = projectArg(c, rawProject);
    requirePepper(c.env, fail);
    const { results } = await c.env.DB.prepare("SELECT * FROM project_hooks WHERE project_id = ?1 ORDER BY service").bind(project.id).all();
    if (results.length === 0) fail(404, "no hooks on this project");
    const by = c.actor ? actorName({ name: c.actor.name, agent: c.actor.agent, via: c.actor.via }) : "P99";
    const sent = await Promise.all(
      results.map(async (row) => {
        const hook = { project: project.name, service: row.service, sealed: row.url_sealed };
        const status = await post(c, hook, testMessage(row.service, project.name, by));
        return { service: row.service, hint: row.hint, ok: status === "ok", status };
      }),
    );
    await record(c, sent.map((s) => ({ project_id: project.id, service: s.service, status: s.status })));
    return json(200, { results: sent });
  }

  return [
    ["GET", /^\/hooks$/, listHooks, {}],
    ["PUT", /^\/hooks\/([^/]+)$/, putHook, {}],
    ["DELETE", /^\/hooks\/([^/]+)$/, deleteHook, {}],
    ["POST", /^\/hooks\/([^/]+)\/test$/, testHook, {}],
  ];
}

export function noteHook(c, event) {
  (c.hooked ??= []).push(event);
}

export function noteLanded(c, ids, target, version) {
  if (ids.length > 0) noteHook(c, { type: "landed", ids, target, version: version ?? null, by: null });
}

export function actorName(by) {
  if (!by || typeof by.name !== "string" || by.name.length === 0) return "P99";
  const name = by.name.includes("@") ? by.name.slice(0, by.name.indexOf("@")) : by.name;
  return agentSaid(name, by);
}

function statusName(row) {
  const name = String(row.label);
  return !row.open && row.resolution && row.resolution !== "fixed" ? `${name} (${row.resolution})` : name;
}

function headline(entry, row) {
  const by = actorName(entry.by);
  if (entry.event === "new") return `New, by ${by}`;
  if (entry.event === "comment") return `Comment by ${by}`;
  if (entry.event === "status") return `Moved to ${statusName(row)} by ${by}`;
  return `Shipped to ${entry.target}${entry.version ? ` ${entry.version}` : ""}`;
}

function slackEscape(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function discordEscape(text) {
  return String(text).replace(/([\\*_~`|>#[\]()<@-])/g, "\\$1");
}

function slackMessage(lines, more, project) {
  const blocks = [];
  for (const l of lines) {
    const key = l.link ? `<${l.link.replace(/\|/g, "%7C")}|${l.key}>` : l.key;
    blocks.push({ type: "section", text: { type: "mrkdwn", text: `*${key}*  ${slackEscape(l.title)}` } });
    blocks.push({ type: "context", elements: [{ type: "plain_text", text: l.meta, emoji: false }] });
  }
  if (more > 0) blocks.push({ type: "context", elements: [{ type: "plain_text", text: `and ${more} more in ${project}`, emoji: false }] });
  const text = lines.map((l) => `${l.key} ${l.title}: ${l.meta}`).join("\n") + (more > 0 ? `\nand ${more} more` : "");
  return { text: slackEscape(text), blocks, unfurl_links: false, unfurl_media: false };
}

function discordMessage(lines, more, project) {
  const count = lines.length + more;
  const content = count === 1 ? `${lines[0].key} in ${project}` : `${count} updates in ${project}`;
  const embeds = lines.map((l) => {
    const embed = { title: `${l.key} ${discordEscape(l.title)}`.slice(0, 256), description: discordEscape(l.meta) };
    if (l.link) embed.url = l.link;
    return embed;
  });
  return { content: discordEscape(content), embeds, allowed_mentions: { parse: [] } };
}

function testMessage(service, project, by) {
  const line = `P99 test message for ${project}, sent by ${by}`;
  if (service === "slack") {
    return { text: slackEscape(line), blocks: [{ type: "section", text: { type: "plain_text", text: line, emoji: false } }] };
  }
  const embed = { title: "P99", description: discordEscape(line) };
  return { content: discordEscape(line), embeds: [embed], allowed_mentions: { parse: [] } };
}

function testOrigin(c) {
  const origin = c.env.HOOKS_TEST_ORIGIN;
  return typeof origin === "string" && TEST_ORIGIN.test(origin) && (K.isLocal(c.url) || c.env.LOOP_TEST === "1") ? origin : null;
}

async function post(c, hook, payload) {
  let response;
  try {
    const url = await unseal(c.env, hook.sealed);
    const origin = testOrigin(c);
    const target = origin ? `${origin}/${hook.service}${new URL(url).pathname}` : url;
    response = await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/json; charset=utf-8" },
      body: JSON.stringify(payload),
      redirect: "manual",
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    });
  } catch (error) {
    const status = error && error.name === "TimeoutError" ? "timeout" : "error";
    console.error(`the ${hook.service} hook of ${hook.project} failed: ${status}`);
    return status;
  }
  try {
    await response.body?.cancel();
  } catch {}
  if (response.status >= 200 && response.status < 300) return "ok";
  console.error(`the ${hook.service} hook of ${hook.project} answered ${response.status}`);
  return String(response.status);
}

async function record(c, outcomes) {
  if (outcomes.length === 0) return;
  await c.env.DB.prepare(
    `UPDATE project_hooks SET last_status = json_extract(value, '$.status'), last_at = ?2
     FROM json_each(?1) WHERE project_hooks.project_id = json_extract(value, '$.project_id') AND project_hooks.service = json_extract(value, '$.service')`,
  )
    .bind(JSON.stringify(outcomes), c.now)
    .run();
}

export async function flushHooks(c) {
  const noted = c.hooked.splice(0);
  try {
    const hooks = await loadHooks(c.env);
    if (hooks.length === 0) return;
    const wants = (projects, event) => hooks.some((h) => (projects ?? []).includes(h.project_id) && h.events.includes(event));
    const entries = [];
    const seen = new Set();
    const add = (event, id, e, extra = {}) => {
      if (id === null) return;
      const mark = `${event} ${id}`;
      if (seen.has(mark)) return;
      seen.add(mark);
      entries.push({ event, id, by: e.by ?? null, ...extra });
    };
    for (const e of noted) {
      if (e.type === "landed") {
        if (hooks.some((h) => h.events.includes("shipped"))) for (const id of e.ids) add("shipped", id, e, { target: e.target, version: e.version });
        continue;
      }
      let event = null;
      if (e.type === "item") event = "new";
      else if (e.type === "comment" && !e.internal) event = "comment";
      else if (e.type === "label" && e.done) event = "status";
      if (event && wants(e.projects, event)) add(event, K.parseKey(e.key), e);
    }
    if (entries.length === 0) return;
    const items = await c.env.DB.prepare(
      `SELECT i.id, i.kind, i.title, l.name AS label, i.open, i.resolution, i.project_id FROM items i
       JOIN labels l ON l.id = i.label_id WHERE i.id IN (SELECT value FROM json_each(?1))`,
    )
      .bind(JSON.stringify([...new Set(entries.map((x) => x.id))]))
      .all();
    const rows = new Map(items.results.map((r) => [r.id, r]));
    const sends = [];
    for (const hook of hooks) {
      const mine = entries.filter((x) => {
        const row = rows.get(x.id);
        return row && row.project_id === hook.project_id && hook.events.includes(x.event);
      });
      if (mine.length === 0) continue;
      const lines = mine.slice(0, MAX_LINES).map((x) => {
        const row = rows.get(x.id);
        const kind = KIND_NAMES[row.kind] ?? row.kind;
        const key = K.keyOf(row.kind, row.id);
        return {
          key,
          title: row.title,
          link: K.cardLinks(c.env, key)?.url ?? null,
          meta: `${headline(x, row)} · ${kind} · ${statusName(row)}`,
        };
      });
      const more = mine.length - lines.length;
      const project = c.dir.projects.get(hook.project_id)?.name ?? "P99";
      const payload = hook.service === "slack" ? slackMessage(lines, more, project) : discordMessage(lines, more, project);
      sends.push(post(c, { ...hook, project }, payload).then((status) => ({ project_id: hook.project_id, service: hook.service, status })));
    }
    await record(c, await Promise.all(sends));
  } catch (error) {
    console.error(`hooks flush failed: ${error.message}`);
  }
}

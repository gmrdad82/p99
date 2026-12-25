import { K } from "./kit.js";
import { newProjectName } from "./cards.js";
import { projectLike } from "./cards-write.js";
import { spaceNamed } from "./text.js";
import { editReach, grantFromBody, grantOf, manages, ownReach, projectNamed, reachesProject, requireOwnerOf, storedGrant, within } from "./grants.js";
import { OWNER_ONLY, VIEWER_REFUSED, askedRole, rankOf, roleOf } from "./roles.js";
import { avatarUrl } from "./avatars.js";
import { projectIcon, spaceIcon } from "./icons.js";

export const PERSON_GRANTS = "only a person changes a grant";
export const NOT_YOURS = "an Owner gives only the projects their own code grants";
export const CODE_GONE = "no such code, or it is revoked";
export const SELF_DEMOTE = "nobody lowers their own role; another Owner can";
export const LAST_OWNER = "the space keeps at least one Owner; make someone else an Owner first";
export const WHOLE_SPACE = "only a code for the whole space makes or removes projects";

export function spaceOf(env) {
  const slug = typeof env.SPACE === "string" && env.SPACE.length > 0 ? env.SPACE : null;
  const name = spaceNamed(env.SPACE_NAME) || slug;
  return { slug, name };
}

export function listedSpaces(env) {
  let list = env.SPACES;
  try {
    if (typeof list === "string") list = JSON.parse(list);
  } catch {
    return [];
  }
  const out = [];
  for (const s of (list && Array.isArray(list.spaces) && list.spaces) || []) {
    if (!s || typeof s.name !== "string" || typeof s.url !== "string" || typeof s.slug !== "string") continue;
    try {
      const url = new URL(s.url);
      if (url.protocol === "https:") out.push({ name: s.name, slug: s.slug, url });
    } catch {}
  }
  return out;
}

export function switchFor(env, owner, seats) {
  if (!owner) return [];
  const out = listedSpaces(env)
    .filter((s) => s.slug === env.SPACE || seats.includes(s.slug))
    .map(({ name, slug, url }) => ({ name, slug, url: url.origin + (url.pathname === "/_p99" ? "/_p99" : "/") }));
  return out.length > 1 ? out : [];
}

function projectJson(dir, project, counts) {
  const n = counts ? counts.get(project.id) : null;
  return { name: project.name, tint: project.tint ?? 0, open: n ? n.open : 0, closed: n ? n.closed : 0, active: n ? n.active : null, ...(project.icon ? { icon: projectIcon(project) } : {}), ...(project.archived ? { archived: true } : {}) };
}

const ACTIVE = "(SELECT max(activity_at) FROM items WHERE project_id = j.value) AS active";

export const PROJECT_COUNTS = `WITH dateless AS MATERIALIZED (SELECT project_id, count(*) AS n FROM items INDEXED BY items_closed WHERE open = 0 AND closed_at IS NULL GROUP BY project_id)
  SELECT j.value AS id,
  (SELECT COALESCE(sum(n), 0) FROM open_counts WHERE project_id = j.value) AS open,
  (SELECT COALESCE(sum(n), 0) FROM done_counts WHERE project_id = j.value) + COALESCE((SELECT n FROM dateless WHERE project_id = j.value), 0) AS closed,
  ${ACTIVE}
  FROM json_each(?1) j`;

async function projectCounts(c, ids) {
  if (ids.length === 0) return new Map();
  const { results } = await c.env.DB.prepare(PROJECT_COUNTS).bind(JSON.stringify(ids)).all();
  return new Map(results.map((r) => [r.id, { open: r.open ?? 0, closed: r.closed ?? 0, active: r.active ?? null }]));
}

export const PROJECT_ACTIVE = `SELECT j.value AS id, ${ACTIVE} FROM json_each(?1) j`;

export async function projectActives(c, ids) {
  if (ids.length === 0) return new Map();
  const { results } = await c.env.DB.prepare(PROJECT_ACTIVE).bind(JSON.stringify(ids)).all();
  return new Map(results.map((r) => [r.id, r.active ?? null]));
}

export function reachedProjects(c) {
  return [...c.dir.projects.values()].filter((p) => reachesProject(c.reach, p.id));
}

const NEEDS_PERSON = "this needs a person; set your e-mail in the config";

async function placesOf(c) {
  if (!c.actor) return new Map();
  const { results } = await c.env.DB.prepare("SELECT project_id, place FROM project_order WHERE email = ?1").bind(c.actor.email).all();
  return new Map(results.map((r) => [r.project_id, r.place]));
}

function inOrder(projects, places) {
  const rank = (p) => (places.has(p.id) ? places.get(p.id) : Infinity);
  return [...projects].sort((a, b) => (rank(a) === rank(b) ? 0 : rank(a) < rank(b) ? -1 : 1));
}

export async function orderedProjects(c) {
  return inOrder(reachedProjects(c), await placesOf(c));
}

async function getSpace(c) {
  K.requireEmptyBody(c);
  const projects = await orderedProjects(c);
  const counts = await projectCounts(c, projects.map((p) => p.id));
  return K.json(200, { space: { ...spaceOf(c.env), icon: spaceIcon(c.dir) }, projects: projects.map((p) => projectJson(c.dir, p, counts)) });
}

async function putProjectOrder(c) {
  if (!c.actor) K.fail(400, NEEDS_PERSON);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const other = Object.keys(body).filter((k) => k !== "projects");
  if (other.length > 0) K.fail(400, `only projects is sent here, not ${other.join(", ")}`);
  if (!Array.isArray(body.projects) || body.projects.some((n) => typeof n !== "string")) K.fail(400, 'send {"projects":[name, …]}');
  const reached = reachedProjects(c);
  const ids = [];
  for (const raw of body.projects) {
    const name = raw.trim();
    const project = projectNamed(c.dir, name);
    if (!project || !reachesProject(c.reach, project.id)) K.fail(404, `no project is called ${[...name].slice(0, 40).join("")}`);
    if (!ids.includes(project.id)) ids.push(project.id);
  }
  const { DB } = c.env;
  await DB.batch([
    DB.prepare("DELETE FROM project_order WHERE email = ?1 AND project_id IN (SELECT value FROM json_each(?2))").bind(c.actor.email, JSON.stringify(reached.map((p) => p.id))),
    DB.prepare("INSERT INTO project_order (email, project_id, place) SELECT ?1, j.value, j.key FROM json_each(?2) j").bind(c.actor.email, JSON.stringify(ids)),
  ]);
  return K.json(200, { projects: inOrder(reached, new Map(ids.map((id, at) => [id, at]))).map((p) => p.name) });
}

export async function listProjects(c) {
  K.requireEmptyBody(c);
  const projects = reachedProjects(c);
  const counts = await projectCounts(c, projects.map((p) => p.id));
  return K.json(200, {
    projects: projects.map((p) => {
      const n = projectJson(c.dir, p, counts);
      return { name: n.name, open: n.open, done: n.closed, ...(p.archived ? { archived: true } : {}) };
    }),
  });
}

function reached(c, raw) {
  let name;
  try {
    name = decodeURIComponent(raw);
  } catch {
    name = "";
  }
  const project = projectNamed(c.dir, name.trim());
  if (!project || !reachesProject(c.reach, project.id)) K.fail(404, `no project is called ${[...name].slice(0, 40).join("")}`);
  return project;
}

async function postProject(c) {
  K.requireEditor(c);
  if (!editReach(c).all) K.fail(403, c.reach.all ? VIEWER_REFUSED : WHOLE_SPACE);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const name = newProjectName(body.name);
  if (await projectLike(c.env.DB, name)) K.fail(409, `a project called ${name} exists`);
  let row;
  try {
    row = await c.env.DB.prepare("INSERT INTO projects (name, created_at) VALUES (?1, ?2) RETURNING id, name, created_at").bind(name, c.now).first();
  } catch (error) {
    if (!K.isUniqueViolation(error)) throw error;
    K.fail(409, `a project called ${name} exists`);
  }
  K.forgetDirectory();
  return K.json(201, { project: { name: row.name, open: 0, closed: 0 } });
}

function refuseLike(c, name, held) {
  if (!held) return;
  K.fail(409, reachesProject(c.reach, held.id) ? `a project called ${name} exists` : "this name can't be used here; pick another");
}

async function patchProjectName(c, raw) {
  K.requireManager(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const other = Object.keys(body).filter((k) => k !== "name" && k !== "archived");
  if (other.length > 0) K.fail(400, `only name and archived change here, not ${other.join(", ")}`);
  if (body.archived !== undefined && typeof body.archived !== "boolean") K.fail(400, "archived is true or false");
  const project = reached(c, raw);
  requireOwnerOf(c, { project_id: project.id });
  const name = body.name === undefined && body.archived !== undefined ? project.name : newProjectName(body.name);
  const { DB } = c.env;
  if (name !== project.name) refuseLike(c, name, await projectLike(DB, name, project.id));
  let archived = project.archived;
  if (body.archived !== undefined && body.archived !== project.archived) {
    await DB.prepare("UPDATE projects SET archived_at = ?2 WHERE id = ?1").bind(project.id, body.archived ? c.now : null).run();
    archived = body.archived;
    K.forgetDirectory();
  }
  if (name !== project.name) {
    try {
      await DB.prepare("UPDATE projects SET name = ?2 WHERE id = ?1").bind(project.id, name).run();
    } catch (error) {
      if (!K.isUniqueViolation(error)) throw error;
      refuseLike(c, name, (await projectLike(DB, name, project.id)) ?? { id: null });
    }
    K.forgetDirectory();
  }
  const counts = await projectCounts(c, [project.id]);
  return K.json(200, { project: projectJson(c.dir, { ...project, name, archived }, counts) });
}

async function deleteProject(c, raw) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  if (!ownReach(c).all) K.fail(403, c.reach.all ? OWNER_ONLY : WHOLE_SPACE);
  const project = reached(c, raw);
  const { DB } = c.env;
  const { results } = await DB.prepare("SELECT id, kind FROM items WHERE project_id = ?1 ORDER BY id").bind(project.id).all();
  if (results.length > 0) {
    const keys = results.slice(0, 5).map((r) => K.keyOf(r.kind, r.id));
    const more = results.length > keys.length ? ` and ${results.length - keys.length} more` : "";
    K.fail(409, `${project.name} still holds ${results.length === 1 ? "the card" : `${results.length} cards:`} ${keys.join(", ")}${more}; move them to another project first`);
  }
  await DB.prepare("DELETE FROM projects WHERE id = ?1").bind(project.id).run();
  if (project.icon) await c.env.BUCKET.delete(project.icon);
  K.forgetDirectory();
  return K.json(200, { removed: { name: project.name } });
}

async function listTeam(c) {
  K.requireEmptyBody(c);
  K.requireManager(c);
  const { results } = await c.env.DB.prepare("SELECT * FROM codes WHERE revoked_at IS NULL ORDER BY id DESC").all();
  const kept = results.filter((r) => manages(ownReach(c), grantOf(r, c.dir)));
  const known = kept.length === 0 ? [] : (await c.env.DB.prepare("SELECT email, username, avatar FROM people WHERE email IN (SELECT value FROM json_each(?1))")
    .bind(JSON.stringify([...new Set(kept.map((r) => String(r.email).toLowerCase()))]))
    .all()).results;
  const byEmail = new Map(known.map((p) => [String(p.email).toLowerCase(), p]));
  return K.json(200, {
    codes: kept.map((r) => {
      const p = byEmail.get(String(r.email).toLowerCase());
      const username = (p && p.username) || null;
      return { ...K.codeOf(r, c.dir), self: Boolean(c.code && c.code.id === r.id), username, avatar: username ? avatarUrl(username, p.avatar ?? null) : null, pending: !r.last_used_at, resend: Boolean(r.sealed_code) };
    }),
    projects: reachedProjects(c).filter((p) => reachesProject(ownReach(c), p.id)).map((p) => p.name),
    space: Boolean(ownReach(c).all),
  });
}

async function patchCode(c, rawId) {
  if (!c.actor || c.actor.agent) K.fail(403, PERSON_GRANTS);
  K.requireManager(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  const other = Object.keys(body).filter((k) => k !== "grant" && k !== "role");
  if (other.length > 0) K.fail(400, `only grant and role change here, not ${other.join(", ")}`);
  if (body.grant === undefined && body.role === undefined) K.fail(400, "send grant, role or both");
  const grant = body.grant === undefined ? null : grantFromBody(body.grant, c, K.fail);
  const role = body.role === undefined ? null : askedRole(body.role);
  const { DB } = c.env;
  const id = Number(rawId);
  const was = await DB.prepare("SELECT * FROM codes WHERE id = ?1 AND revoked_at IS NULL").bind(id).first();
  if (!was || !manages(ownReach(c), grantOf(was, c.dir))) K.fail(404, CODE_GONE);
  if (grant && !within(ownReach(c), grant)) K.fail(403, NOT_YOURS);
  if (role && rankOf(role) < rankOf(roleOf(was))) {
    if (c.code && c.code.id === id) K.fail(403, SELF_DEMOTE);
    if (roleOf(was) === "owner" && K.managersOf(c.env).length === 0) {
      const left = await DB.prepare(
        "SELECT count(*) AS n FROM codes WHERE id != ?1 AND revoked_at IS NULL AND role = 'owner'",
      )
        .bind(id)
        .first();
      if (!left || left.n === 0) K.fail(409, LAST_OWNER);
    }
  }
  const row = await DB.prepare(
    `UPDATE codes SET grant_json = COALESCE(?2, grant_json), role = COALESCE(?3, role),
       manager = CASE WHEN COALESCE(?3, role) = 'owner' THEN 1 ELSE 0 END
     WHERE id = ?1 AND revoked_at IS NULL RETURNING *`,
  )
    .bind(id, grant ? storedGrant(grant) : null, role)
    .first();
  K.forgetCodes();
  if (!row) K.fail(404, CODE_GONE);
  if (grant) await K.socketsRescoped(c.env, row.id);
  return K.json(200, { code: K.codeOf(row, c.dir) });
}

export const SPACE_ROUTES = [
  ["GET", /^\/space$/, getSpace],
  ["GET", /^\/projects$/, listProjects],
  ["PUT", /^\/project-order$/, putProjectOrder],
];

export const PROJECT_ROUTES = [
  ["POST", /^\/projects$/, postProject],
  ["PATCH", /^\/projects\/([^/]+)$/, patchProjectName],
  ["DELETE", /^\/projects\/([^/]+)$/, deleteProject],
];

export const PEOPLE_ROUTES = [
  ["GET", /^\/codes$/, listTeam],
  ["PATCH", /^\/codes\/(\d{1,15})$/, patchCode],
];

export const SIGNED_SPACE_ROUTES = [
  ["PATCH", /^\/codes\/(\d{1,15})$/, patchCode],
];

import { OWNER_ONLY, VIEWER_REFUSED, fail as refuse } from "./kit.js";
import { ROLES, higher, rankOf, roleOf } from "./roles.js";
import { visible } from "./shown.js";

export const EVERYWHERE = Object.freeze({ all: true, projects: null });
const NOWHERE = Object.freeze({ all: false, projects: Object.freeze([]) });
export const SPACE_GRANT = Object.freeze({ space: true });
export const PARKED = "a parked code opens nothing; p99 invites set <id> --space or --project gives it a grant";

function parsed(text) {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function ids(list) {
  return [...new Set((Array.isArray(list) ? list : []).filter((id) => Number.isSafeInteger(id)))].sort((a, b) => a - b);
}

export function grantOf(row, dir) {
  const stored = parsed(row ? row.grant_json : null);
  if (stored && stored.space === true) return SPACE_GRANT;
  if (stored && Array.isArray(stored.projects)) return { projects: ids(stored.projects) };
  return { projects: [] };
}

export function reachOf(grant) {
  if (grant.space) return EVERYWHERE;
  return { all: false, projects: grant.projects };
}

function joined(grants) {
  if (grants.some((grant) => grant.space)) return SPACE_GRANT;
  return { projects: ids(grants.flatMap((grant) => grant.projects)) };
}

export function combinedCode(admitted) {
  if (admitted.length === 0) return null;
  const top = admitted.map(roleOf).reduce(higher);
  const peers = admitted.filter((c) => roleOf(c) === top);
  const whole = peers.find((c) => c.grant.space);
  if (whole) return whole;
  if (admitted.length === 1) return admitted[0];
  const from = (role) => joined(admitted.filter((c) => rankOf(roleOf(c)) >= rankOf(role)).map((c) => c.grant));
  const grant = from("viewer");
  return { ...peers[0], grant, reach: reachOf(grant), edits: reachOf(from("editor")), owns: reachOf(from("owner")), codes: admitted.map((c) => c.id) };
}

export function unionReach(codes, dir) {
  return reachOf(joined(codes.map((code) => grantOf(code, dir))));
}

function idsIn(reach) {
  return reach.all ? null : reach.projects;
}

export function rolesOf(held) {
  const named = new Set();
  const out = [];
  for (const role of ROLES) {
    const mine = held.filter((h) => h.role === role);
    if (mine.some((h) => h.projects === null)) return [...out, { role, projects: null }];
    const projects = [...new Set(mine.flatMap((h) => h.projects))].filter((id) => !named.has(id));
    for (const id of projects) named.add(id);
    if (projects.length > 0) out.push({ role, projects });
  }
  return out;
}

export function rolesIn(c) {
  return rolesOf([
    { role: "owner", projects: idsIn(ownReach(c)) },
    { role: "editor", projects: idsIn(editReach(c)) },
    { role: "viewer", projects: idsIn(c.reach) },
  ]);
}

export function rolesNamed(roles, dir) {
  return roles
    .map((r) => ({ role: r.role, projects: r.projects === null ? null : r.projects.map((id) => dir.projects.get(id)?.name).filter(Boolean).sort() }))
    .filter((r) => r.projects === null || r.projects.length > 0);
}

export function rolesTold(roles, dir) {
  const named = rolesNamed(roles, dir);
  return named.length > 1 ? { roles: named } : {};
}

export function editReach(c) {
  return c.edits ?? (c.edit ? c.reach : NOWHERE);
}

export function ownReach(c) {
  return c.owns ?? (c.manager ? c.reach : NOWHERE);
}

export function edits(c, row) {
  return reachesItem(editReach(c), row);
}

export function owns(c, row) {
  return reachesItem(ownReach(c), row);
}

export function requireEditorOf(c, row) {
  if (!edits(c, row)) refuse(403, VIEWER_REFUSED);
}

export function requireOwnerOf(c, row) {
  if (!owns(c, row)) refuse(403, OWNER_ONLY);
}

export function parked(grant) {
  return !grant.space && grant.projects.length === 0;
}

export function reachesProject(reach, id) {
  return reach.all || (id !== null && id !== undefined && reach.projects.includes(id));
}

export function reachesItem(reach, row) {
  return reachesProject(reach, row.project_id);
}

export function reachSql(item, projects) {
  return `${item}.project_id IN (SELECT value FROM json_each(${projects}))`;
}

export function projectNames(reach, dir) {
  return [...dir.projects.values()].filter((p) => reachesProject(reach, p.id)).map((p) => p.name);
}

export function grantJson(grant, dir) {
  if (grant.space) return { space: true };
  return { projects: grant.projects.map((id) => dir.projects.get(id)?.name).filter(Boolean) };
}

export function storedGrant(grant) {
  return JSON.stringify(grant.space ? { space: true } : { projects: grant.projects });
}

function nocase(text) {
  return String(text).replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

export function projectNamed(dir, name) {
  const wanted = nocase(name);
  for (const p of dir.projects.values()) if (nocase(p.name) === wanted) return p;
  return lookalike(dir.projects.values(), name);
}

function looks(name) {
  return nocase(visible(String(name)).replace(/[\u200c\u200d\ufe0e\ufe0f]/g, "").normalize("NFC").replace(/\s+/g, " ").trim());
}

export function lookalike(projects, name, own = null) {
  const wanted = looks(name);
  for (const p of projects) if (p.id !== own && looks(p.name) === wanted) return p;
  return null;
}

export function projectsAsked(c, names) {
  return names.map((name) => projectNamed(c.dir, name)?.name ?? name);
}

export function grantFromBody(raw, { dir, reach }, fail) {
  const rule = 'grant must be {"space":true} or {"projects":[name, …]}';
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) fail(400, rule);
  const keys = Object.keys(raw);
  if (keys.length !== 1) fail(400, rule);
  if (keys[0] === "space") {
    if (raw.space !== true) fail(400, rule);
    return SPACE_GRANT;
  }
  if (keys[0] !== "projects" || !Array.isArray(raw.projects) || raw.projects.length > 200) fail(400, rule);
  const found = raw.projects.map((name) => {
    const project = typeof name === "string" ? projectNamed(dir, name.trim()) : null;
    if (!project || !reachesProject(reach, project.id)) fail(400, `no project is called ${String(name).slice(0, 40)}; p99 projects add makes one`);
    return project.id;
  });
  return { projects: ids(found) };
}

export function projectFilterSql(names, bind, alias = "i") {
  return `${alias}.project_id IN (SELECT id FROM projects WHERE name IN (SELECT value FROM json_each(${bind(JSON.stringify(names))})))`;
}

export function viewSql(v, bind, alias = "i") {
  const parts = [];
  if (!v.all && Array.isArray(v.projects)) parts.push(reachSql(alias, bind(JSON.stringify(v.projects))));
  return parts.length > 0 ? parts.join(" AND ") : "1";
}

export function within(reach, grant) {
  if (reach.all) return true;
  return !grant.space && grant.projects.every((id) => reach.projects.includes(id));
}

export function manages(reach, grant) {
  return reach.all || (!grant.space && grant.projects.length > 0 && within(reach, grant));
}

export function codeReachSql(code, project) {
  return codeReachAnySql(code, `(${project})`);
}

export function codeReachAnySql(code, projects) {
  return `(json_extract(${code}.grant_json, '$.space') IS 1
    OR EXISTS (SELECT 1 FROM json_each(${code}.grant_json, '$.projects') gp WHERE gp.value IN ${projects}))`;
}

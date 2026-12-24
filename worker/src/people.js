import { K } from "./kit.js";
import { higher, roleOf } from "./roles.js";
import { EVERYWHERE, codeReachAnySql, codeReachSql, grantOf, rolesOf, rolesTold, unionReach } from "./grants.js";
import { avatarUrl } from "./avatars.js";
import { MAX_NAME_CHARS, NAME_RULE, RESERVED, RESERVED_SKELETONS, UNKNOWN, USERNAME, nameShownSql, skeleton, taken, usernameColumnSql, usernameProblem, usernameSql } from "./usernames.js";
import { pushProfile } from "./profiles.js";
import { prefsAsked, prefsMerged, prefsOf, prefsProblem } from "./prefs.js";

export { RESERVED, skeleton };

const LETTERS = { ß: "ss", æ: "ae", œ: "oe", þ: "th", đ: "d", ð: "d", ı: "i", ł: "l", ø: "o" };
const PERSON_COLUMNS = `email, ${usernameColumnSql()} AS username, name, avatar, prefs`;
const BY_EMAIL = `SELECT ${PERSON_COLUMNS} FROM people WHERE email IN (SELECT value FROM json_each(?1))`;

function baseOf(text) {
  return String(text ?? "")
    .toLowerCase()
    .replace(/[ßæœþđðıłø]/g, (ch) => LETTERS[ch])
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .replace(/\s+/g, ".")
    .replace(/[^a-z0-9._-]/g, "")
    .replace(/([._-])[._-]+/g, "$1")
    .replace(/^[._-]+/, "")
    .slice(0, 26)
    .replace(/[._-]+$/, "");
}

export function defaultUsername(name, email, taken) {
  if (String(email).toLowerCase() === UNKNOWN.email) return UNKNOWN.username;
  const base = [baseOf(name), baseOf(String(email).split("@")[0])].find((b) => b.length >= 3) || "member";
  let username = base;
  for (let n = 2; taken.has(skeleton(username)); n++) username = base + n;
  taken.add(skeleton(username));
  return username;
}

export function usernameOf(raw) {
  const { username, problem } = usernameProblem(raw);
  if (problem) K.fail(400, problem);
  return username;
}

export function memberClause(email, project, managers) {
  return `(EXISTS (SELECT 1 FROM codes k WHERE lower(k.email) = ${email} AND k.revoked_at IS NULL
      AND ${codeReachSql("k", project)})
    OR ${email} IN (SELECT value FROM json_each(${managers})))`;
}

export async function reachesFor(env, emails) {
  const asked = [...new Set(emails.map((email) => String(email).toLowerCase()))];
  const { results } = await env.DB.prepare("SELECT lower(email) AS email, grant_json FROM codes WHERE revoked_at IS NULL AND lower(email) IN (SELECT value FROM json_each(?1))").bind(JSON.stringify(asked)).all();
  const managers = K.managersOf(env);
  return new Map(asked.map((email) => [email, managers.includes(email) ? EVERYWHERE : unionReach(results.filter((r) => r.email === email))]));
}

export function profileNameSql(email) {
  return `(SELECT NULLIF(pn.name, '') FROM people pn WHERE pn.email = ${email})`;
}

export function shownNameSql(email, kept = "NULL") {
  return nameShownSql(email, `COALESCE(${profileNameSql(email)}, NULLIF(${kept}, ''))`);
}

export async function profileNames(DB, emails) {
  const wanted = [...new Set(emails.filter(Boolean).map((email) => String(email).toLowerCase()))];
  if (wanted.length === 0) return new Map();
  const { results } = await DB.prepare("SELECT email, name FROM people WHERE email IN (SELECT value FROM json_each(?1)) AND name <> ''")
    .bind(JSON.stringify(wanted))
    .all();
  return new Map(results.map((r) => [r.email, r.name]));
}

export async function nameOf(c) {
  if (!c.actor || !c.actor.email) return null;
  const row = await c.env.DB.prepare("SELECT name FROM people WHERE email = ?1 AND name <> ''").bind(String(c.actor.email).toLowerCase()).first();
  return row ? row.name : null;
}

export async function ownName(c) {
  const name = await nameOf(c);
  if (name) c.actor.name = name;
}

export function assigneeColumn(alias = "i") {
  const who = `${alias}.assignee`;
  const kept = `(SELECT k.name FROM codes k WHERE lower(k.email) = lower(${who}) AND k.revoked_at IS NULL ORDER BY k.id DESC LIMIT 1)`;
  return `${usernameSql(who)} AS assignee_username, ${shownNameSql(who, kept)} AS assignee_name`;
}

export function assigneeOf(row) {
  if (!row.assignee) return null;
  return { username: row.assignee_username ?? null, name: row.assignee_name ?? null };
}

export function personRow(row) {
  return { username: row.username ?? null, name: row.name || "", avatar: avatarUrl(row.username, row.avatar ?? null), prefs: prefsOf(row.prefs) };
}

export function personStatement(DB, email) {
  return DB.prepare(`SELECT ${PERSON_COLUMNS} FROM people WHERE email = ?1`).bind(String(email).toLowerCase());
}

export function avatarsFrom(found, people) {
  const keys = new Map([...found.values()].map((p) => [p.username, p.avatar]));
  for (const p of people) {
    if (!p || typeof p !== "object") continue;
    p.avatar = typeof p.username === "string" && p.username.length > 0 ? (keys.get(p.username) ?? null) : null;
  }
  return people;
}

export async function peopleOf(DB, wanted, now) {
  return new Map([...(await peopleFor(DB, wanted, now))].map(([email, p]) => [email, p.username]));
}

export async function peopleFor(DB, wanted, now) {
  const want = new Map();
  for (const p of wanted) {
    const email = String(p.email ?? "").trim().toLowerCase();
    if (email && !want.has(email)) want.set(email, p.name || "");
  }
  if (want.size === 0) return new Map();
  const read = async () => {
    const { results } = await DB.prepare(BY_EMAIL).bind(JSON.stringify([...want.keys()])).all();
    return new Map(results.map((r) => [r.email, personRow(r)]));
  };
  let known = await read();
  for (let round = 0; round < 3 && known.size < want.size; round++) {
    const { results } = await DB.prepare("SELECT username FROM people").all();
    const taken = new Set([...RESERVED_SKELETONS, ...results.map((r) => skeleton(r.username))]);
    const missing = [...want].filter(([email]) => !known.has(email));
    await DB.batch(
      missing.map(([email, name]) =>
        DB.prepare("INSERT OR IGNORE INTO people (email, username, created_at) VALUES (?1, ?2, ?3)").bind(
          email,
          defaultUsername(name, email, taken),
          now,
        ),
      ),
    );
    known = await read();
  }
  return known;
}

export async function meOf(c) {
  return (await peopleFor(c.env.DB, [c.actor], c.now)).get(String(c.actor.email).toLowerCase()) ?? personRow({});
}

export async function usernameFor(c) {
  return (await meOf(c)).username;
}

export async function assigneeEmail(c, row, raw) {
  if (raw === null) return null;
  const asked = typeof raw === "string" ? raw.trim().replace(/^@/, "").toLowerCase() : "";
  if (asked === "me") {
    await usernameFor(c);
    return c.actor.email;
  }
  if (!USERNAME.test(asked)) K.fail(400, "assignee must be a username, me or null");
  const found = await c.env.DB.prepare(
    `SELECT email FROM people p WHERE username = ?1 AND ${memberClause("p.email", "?2", "?3")}`,
  )
    .bind(asked, row.project_id ?? null, JSON.stringify(K.managersOf(c.env)))
    .first();
  if (!found) K.fail(400, `@${asked} is not a member of ${(!c.connector && c.dir.projects.get(row.project_id)?.name) || "this card's project"}`);
  return found.email;
}

function peopleReach(c) {
  return c.reach.all ? null : c.reach.projects;
}

function projectsOf(row, reach) {
  const grant = grantOf(row);
  if (grant.space) return null;
  return grant.projects.filter((id) => reach === null || reach.includes(id));
}

function joined(a, b) {
  return a === null || b === null ? null : [...new Set([...a, ...b])];
}

export async function listPeople(c) {
  K.requireEmptyBody(c);
  const reach = peopleReach(c);
  const { results } = await c.env.DB.prepare(
    `SELECT lower(email) AS email, name, role, manager, grant_json FROM codes
      WHERE revoked_at IS NULL AND (?2 OR ${codeReachAnySql("codes", "(SELECT value FROM json_each(?1))")})`,
  )
    .bind(JSON.stringify(reach ?? []), reach === null ? 1 : 0)
    .all();
  const people = new Map();
  for (const r of results) {
    if (r.email === UNKNOWN.email) continue;
    const projects = projectsOf(r, reach);
    if (projects !== null && projects.length === 0) continue;
    const known = people.get(r.email);
    people.set(r.email, known
      ? { ...known, role: higher(known.role, roleOf(r)), projects: joined(known.projects, projects), held: [...known.held, { role: roleOf(r), projects }] }
      : { email: r.email, name: r.name, role: roleOf(r), projects, held: [{ role: roleOf(r), projects }] });
  }
  for (const email of K.managersOf(c.env)) {
    const known = people.get(email);
    people.set(email, { ...(known ?? { email, name: "" }), role: "owner", projects: null, held: [{ role: "owner", projects: null }] });
  }
  const names = (ids) => (ids === null ? null : ids.map((id) => c.dir.projects.get(id)?.name).filter(Boolean).sort());
  const found = await peopleFor(c.env.DB, [...people.values()], c.now);
  const list = [...people.values()]
    .filter((p) => found.has(p.email))
    .map((p) => {
      const known = found.get(p.email);
      return { username: known.username, name: known.name || p.name || "", role: p.role, avatar: known.avatar, projects: names(p.projects), ...rolesTold(rolesOf(p.held), c.dir) };
    })
    .sort((a, b) => (a.username < b.username ? -1 : 1));
  return K.json(200, { people: list });
}

function displayName(raw) {
  const name = typeof raw === "string" ? K.clean(raw).trim() : "";
  if (name.length < 1 || [...name].length > MAX_NAME_CHARS) K.fail(400, NAME_RULE);
  return name;
}

async function patchMe(c, given) {
  const body = given ?? (await K.readJson(c, K.MAX_JSON_BYTES));
  const sorts = prefsAsked(body);
  const other = Object.keys(body).filter((k) => !["username", "name", "email_me"].includes(k) && !(k in sorts));
  if (other.length > 0) K.fail(400, `only name, username, email_me, sort_spaces, sort_projects, space_order and space_colours can change here, not ${other.join(", ")}`);
  if (body.username === undefined && body.name === undefined && body.email_me === undefined && !Object.keys(sorts).length) K.fail(400, "give a name, a username, email_me, sort_spaces, sort_projects, space_order or space_colours");
  if (body.email_me !== undefined && typeof body.email_me !== "boolean") K.fail(400, "email_me must be true or false");
  const problem = prefsProblem(sorts);
  if (problem) K.fail(400, problem);
  const asked = {};
  if (body.name !== undefined) asked.name = displayName(body.name);
  if (body.username !== undefined) asked.username = usernameOf(body.username);
  if (Object.keys(sorts).length) asked.prefs = sorts;
  const pushed = Object.keys(asked).length ? await pushProfile(c, asked) : null;
  let held = null;
  const mine = async () => (held ??= await meOf(c));
  const out = {};
  if (asked.prefs) Object.assign(out, pushed && pushed.prefs ? await keepPrefs(c, pushed.prefs, {}) : await keepPrefs(c, (await mine()).prefs, sorts));
  if (body.email_me !== undefined) {
    const email = String(c.actor.email).toLowerCase();
    await (body.email_me
      ? c.env.DB.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?1, ?2)").bind(email, c.now)
      : c.env.DB.prepare("DELETE FROM email_on WHERE email = ?1").bind(email)
    ).run();
    out.email_me = body.email_me;
  }
  if (asked.name !== undefined) {
    const name = asked.name;
    await mine();
    await c.env.DB.batch([
      c.env.DB.prepare("UPDATE codes SET name = ?2 WHERE lower(email) = ?1 AND revoked_at IS NULL").bind(c.actor.email, name),
      c.env.DB.prepare("UPDATE people SET name = ?2 WHERE email = ?1").bind(String(c.actor.email).toLowerCase(), name),
    ]);
    K.forgetCodes();
    c.actor.name = name;
    out.name = name;
  }
  let moved = asked.name !== undefined;
  if (asked.username !== undefined) {
    const username = asked.username;
    const now = (await mine()).username;
    if (now !== username) {
      try {
        await c.env.DB.prepare("UPDATE people SET username = ?2 WHERE email = ?1").bind(c.actor.email, username).run();
      } catch (error) {
        if (!K.isUniqueViolation(error)) throw error;
        K.fail(409, taken(username));
      }
      moved = true;
    }
    out.username = username;
  } else {
    out.username = (await mine()).username;
  }
  if (moved && K.peopleChanged) K.peopleChanged(c);
  return K.json(200, out);
}

export function peopleRoutes() {
  return [
    ["GET", /^\/people$/, listPeople],
    ["PATCH", /^\/me$/, patchMe],
    ["GET", /^\/me\/profile$/, getProfile],
    ["PATCH", /^\/me\/profile$/, patchProfile],
  ];
}

export async function prefsFor(c) {
  return (await meOf(c)).prefs;
}

async function keepPrefs(c, prefs, sorts) {
  const next = prefsMerged(prefs, sorts);
  await c.env.DB.prepare("UPDATE people SET prefs = ?2 WHERE email = ?1").bind(String(c.actor.email).toLowerCase(), JSON.stringify(next)).run();
  return next;
}

async function getEmailMe(c) {
  K.requireEmptyBody(c);
  if (!c.actor) K.fail(400, "this needs a person; set your e-mail in the config");
  const on = await c.env.DB.prepare("SELECT 1 AS on_ FROM email_on WHERE email = ?1").bind(String(c.actor.email).toLowerCase()).first();
  return K.json(200, { email: c.actor.email, email_me: Boolean(on) });
}

async function patchEmailMe(c) {
  if (!c.actor) K.fail(400, "this needs a person; set your e-mail in the config");
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  if (Object.keys(body).some((k) => k !== "email_me") || typeof body.email_me !== "boolean") K.fail(400, "give email_me: true or false");
  return patchMe(c, body);
}

function needsPerson(c) {
  if (!c.actor) K.fail(400, "this needs a person; set your e-mail in the config");
}

async function getProfile(c) {
  K.requireEmptyBody(c);
  needsPerson(c);
  return profileOf(c);
}

async function profileOf(c) {
  const me = await meOf(c);
  return K.json(200, { email: c.actor.email, name: me.name || c.actor.name || "", username: me.username, avatar: me.avatar, ...me.prefs });
}

async function patchProfile(c) {
  needsPerson(c);
  const body = await K.readJson(c, K.MAX_JSON_BYTES);
  if (body.email_me !== undefined) K.fail(400, "only name and username change here, not email_me");
  await patchMe(c, body);
  return profileOf(c);
}

export function signedPeopleRoutes() {
  return [
    ["GET", /^\/me\/profile$/, getProfile, {}],
    ["PATCH", /^\/me\/profile$/, patchProfile, {}],
    ["GET", /^\/people$/, listPeople, { listed: true }],
    ["GET", /^\/me\/email$/, getEmailMe, {}],
    ["PATCH", /^\/me\/email$/, patchEmailMe, {}],
  ];
}

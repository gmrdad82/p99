import { AVATAR_TYPES, avatarVersion } from "./avatars.js";
import { ownReach, projectNamed, reachesProject, requireOwnerOf } from "./grants.js";
import { K } from "./kit.js";
import { OWNER_ONLY } from "./roles.js";

export const MAX_ICON_BYTES = 256 * 1024;
export const ICON_TYPE_RULE = "an icon is a PNG, JPEG or WebP image";
export const ICON_SIZE_RULE = "an icon is at most 256 KB; 256×256 is plenty";
export const SPACE_ICON = "space_icon";
export const WHOLE_SPACE_ICON = "only an Owner of the whole space changes its icon";
const SPACE = "space";
const DAY_SECONDS = 24 * 60 * 60;

export function iconUrl(of, key) {
  return key ? `/_p99/api/icons/${of}?v=${encodeURIComponent(avatarVersion(key))}` : null;
}

export function projectIcon(project) {
  return iconUrl(project.id, project.icon ?? null);
}

export function spaceIcon(dir) {
  return iconUrl(SPACE, dir.icon ?? null);
}

function theProject(c, raw) {
  let name;
  try {
    name = decodeURIComponent(raw).trim();
  } catch {
    name = "";
  }
  const project = projectNamed(c.dir, name);
  if (!project || !reachesProject(c.reach, project.id)) K.fail(404, `no project is called ${[...name].slice(0, 40).join("")}`);
  requireOwnerOf(c, { project_id: project.id });
  return project;
}

export function iconsNow(dir) {
  return JSON.stringify([dir.icon ?? null, ...[...dir.projects.values()].map((p) => p.icon ?? null)]);
}

async function keptKey(DB, of) {
  const row = of === SPACE
    ? await DB.prepare("SELECT value AS icon FROM settings WHERE key = ?1").bind(SPACE_ICON).first()
    : await DB.prepare("SELECT icon FROM projects WHERE id = ?1").bind(of).first();
  return row?.icon ?? null;
}

function ofProject(c, raw) {
  K.requireManager(c);
  const { DB } = c.env;
  const project = theProject(c, raw);
  return {
    id: project.id,
    save: (key) => DB.prepare("UPDATE projects SET icon = ?2 WHERE id = ?1").bind(project.id, key),
  };
}

function ofSpace(c) {
  K.requireManager(c);
  if (!ownReach(c).all) K.fail(403, c.reach.all ? OWNER_ONLY : WHOLE_SPACE_ICON);
  const { DB } = c.env;
  return {
    id: SPACE,
    save: (key) => key === null
      ? DB.prepare("DELETE FROM settings WHERE key = ?1").bind(SPACE_ICON)
      : DB.prepare("INSERT INTO settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at").bind(SPACE_ICON, key, c.now),
  };
}

async function imageOf(c) {
  const type = (c.request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
  if (!AVATAR_TYPES.includes(type)) {
    if (c.request.body) await c.request.body.cancel().catch(() => {});
    K.fail(400, ICON_TYPE_RULE);
  }
  let bytes;
  try {
    bytes = await K.readBody(c.request, MAX_ICON_BYTES);
  } catch (error) {
    if (error && error.status === 413) K.fail(413, ICON_SIZE_RULE);
    throw error;
  }
  const hash = await K.sha256Hex(bytes);
  if (c.signed && hash !== c.bodyHash) K.fail(401, "the body does not match X-Content-SHA256");
  if (bytes.length === 0) K.fail(400, "the image is empty");
  if (!K.looksLike(type, bytes.subarray(0, 1024))) K.fail(400, `the content doesn't look like ${type}`);
  return { type, bytes, hash };
}

async function change(c, place, key) {
  const { DB, BUCKET } = c.env;
  const was = await keptKey(DB, place.id);
  await DB.batch([place.save(key), DB.prepare("UPDATE changes SET n = n + 1 WHERE what = 'cards'")]);
  K.forgetDirectory();
  if (was && was !== key) await BUCKET.delete(was);
  return was;
}

async function putIcon(c, place) {
  const { type, bytes, hash } = await imageOf(c);
  const key = `icons/${place.id}/${hash.slice(0, 16)}`;
  await c.env.BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
  await change(c, place, key);
  return K.json(200, { icon: iconUrl(place.id, key) });
}

async function dropIcon(c, place) {
  K.requireEmptyBody(c);
  const was = await change(c, place, null);
  return K.json(200, { icon: null, removed: Boolean(was) });
}

async function getIcon(c, of) {
  K.requireEmptyBody(c);
  const id = of === SPACE ? SPACE : Number(of);
  const key = id === SPACE || reachesProject(c.reach, id) ? await keptKey(c.env.DB, id) : null;
  const object = key ? await c.env.BUCKET.get(key) : null;
  if (!object) K.fail(404, "no such icon");
  const type = object.httpMetadata?.contentType;
  return new Response(object.body, {
    status: 200,
    headers: {
      "content-type": AVATAR_TYPES.includes(type) ? type : "application/octet-stream",
      "cache-control": c.url.searchParams.get("v") === avatarVersion(key) ? `private, max-age=${DAY_SECONDS}` : "private, no-cache",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

export const ICON_ROUTES = [
  ["PUT", /^\/projects\/([^/]+)\/icon$/, (c, raw) => putIcon(c, ofProject(c, raw))],
  ["DELETE", /^\/projects\/([^/]+)\/icon$/, (c, raw) => dropIcon(c, ofProject(c, raw))],
  ["PUT", /^\/space\/icon$/, (c) => putIcon(c, ofSpace(c))],
  ["DELETE", /^\/space\/icon$/, (c) => dropIcon(c, ofSpace(c))],
  ["GET", /^\/icons\/(space|\d{1,15})$/, getIcon],
];

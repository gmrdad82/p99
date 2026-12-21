import { K } from "./kit.js";

export { OWNER_ONLY, VIEWER_REFUSED } from "./kit.js";

export const ROLES = ["owner", "editor", "viewer"];
export const ROLE_WORDS = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
export const MANAGER_GONE = "manager is gone; send role: owner, editor or viewer";
export const ROLE_RULE = "role must be owner, editor or viewer";
const RANK = { viewer: 1, editor: 2, owner: 3 };
const OLD_WORDS = { user: "editor" };

export function roleOf(row) {
  if (row && ROLES.includes(row.role)) return row.role;
  return row && row.manager ? "owner" : "editor";
}

export function roleWord(role) {
  return ROLE_WORDS[role] ?? ROLE_WORDS.editor;
}

export function rankOf(role) {
  return RANK[role] ?? 0;
}

export function higher(a, b) {
  return rankOf(a) >= rankOf(b) ? a : b;
}

export function authorRole(manager) {
  return manager ? "owner" : null;
}

export function askedRole(raw) {
  const role = OLD_WORDS[raw] ?? raw;
  if (!ROLES.includes(role)) K.fail(400, ROLE_RULE);
  return role;
}

export function roleFromBody(body) {
  if (body.manager !== undefined) K.fail(400, MANAGER_GONE);
  if (body.role === undefined || body.role === null) return "editor";
  return askedRole(body.role);
}

export function rights(role) {
  return { role, manager: role === "owner", edit: role === "owner" || role === "editor" };
}

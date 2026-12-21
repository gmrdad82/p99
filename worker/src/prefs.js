import { isObject } from "./kit.js";
import { SLOTS, repaired } from "./space-colours.js";

export const SORTS = ["manual", "activity"];
const KEYS = ["sort_spaces", "sort_projects", "space_order", "space_colours"];
const SLUG = /^[a-z0-9][a-z0-9-]{0,62}$/;
const MAX_SPACES = 64;

export function prefsOf(raw) {
  let v = raw;
  if (typeof raw === "string") {
    try {
      v = JSON.parse(raw);
    } catch {
      v = null;
    }
  }
  const o = isObject(v) ? v : {};
  const colours = isObject(o.space_colours) ? Object.fromEntries(Object.entries(o.space_colours).filter(([s]) => SLUG.test(s)).slice(0, MAX_SPACES)) : {};
  return {
    sort_spaces: SORTS.includes(o.sort_spaces) ? o.sort_spaces : "manual",
    sort_projects: SORTS.includes(o.sort_projects) ? o.sort_projects : "manual",
    space_order: Array.isArray(o.space_order) ? [...new Set(o.space_order.filter((s) => typeof s === "string" && SLUG.test(s)))].slice(0, MAX_SPACES) : [],
    space_colours: repaired(SLOTS, colours, {}),
  };
}

export function prefsAsked(body) {
  const asked = {};
  for (const k of KEYS) if (body[k] !== undefined) asked[k] = body[k];
  return asked;
}

export function prefsProblem(asked) {
  for (const k of ["sort_spaces", "sort_projects"]) {
    if (asked[k] !== undefined && !SORTS.includes(asked[k])) return `${k} is manual or activity`;
  }
  const order = asked.space_order;
  if (order !== undefined) {
    if (!Array.isArray(order) || order.length > MAX_SPACES || !order.every((s) => typeof s === "string" && SLUG.test(s))) {
      return `space_order is a list of up to ${MAX_SPACES} space slugs`;
    }
  }
  const colours = asked.space_colours;
  if (colours !== undefined) {
    if (!isObject(colours) || Object.keys(colours).length > MAX_SPACES || !Object.keys(colours).every((s) => SLUG.test(s))) {
      return `space_colours maps up to ${MAX_SPACES} space slugs to colour numbers`;
    }
  }
  return null;
}

export function prefsMerged(now, asked) {
  const was = prefsOf(now);
  const colours = asked.space_colours === undefined ? was.space_colours : repaired(SLOTS, was.space_colours, asked.space_colours);
  return prefsOf({ ...was, ...asked, space_colours: colours });
}

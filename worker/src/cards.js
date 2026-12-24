import { K } from "./kit.js";
import { visible } from "./shown.js";
export const LANES = ["new", "planned", "in-progress", "validating", "releasing", "done"];
export const LANE_NAMES = ["New", "Planned", "In progress", "Validating", "Releasing", "Done"];
export const WAITING_LANES = ["validating"];
export const MARKS = ["check", "cross"];
export const DROPPED_RESOLUTIONS = ["abandoned", "duplicate"];
export const AUTO_MARK_SQL = (item) => `(SELECT json_extract(m.detail_json, '$.auto') FROM events m WHERE m.item_id = ${item}.id AND m.kind = 'mark' ORDER BY m.id DESC LIMIT 1)`;

export function doneMark(resolution) {
  return DROPPED_RESOLUTIONS.includes(resolution) ? "cross" : null;
}

export const MARK_LANE = LANES.indexOf("validating");
export const DONE_AT = LANES.length - 1;
export const MARKS_WHERE = "a check or a cross goes only on a card in Validating or Done";
export const MARK_NEEDS_NOTE = "a cross comes with a comment saying why; a check needs none";
export const CROSS_HOLDS = "this card has a cross: moving it on needs a comment saying why";
export const CARDS_BOARD_SQL = "(SELECT id FROM boards WHERE cards = 1)";
export const laneMapSql = (most = 0) =>
  `(SELECT ${most ? `CASE WHEN count(*) <= ${most} THEN json_group_object(label, lane) END` : "json_group_object(label, lane)"}
    FROM (SELECT CAST(bc.label_id AS TEXT) AS label, row_number() OVER (ORDER BY bc.position) - 1 AS lane FROM board_columns bc WHERE bc.board_id = ${CARDS_BOARD_SQL}))`;
export const laneOfIn = (map, label) => `json_extract(${map}, '$."' || ${label} || '"')`;
export const laneLabelsIn = (map, lanes) => `(SELECT CAST(j.key AS INTEGER) FROM json_each(${map}) j WHERE j.value IN (${lanes}))`;
export const laneOfSql = (label, most = 0) => laneOfIn(laneMapSql(most), label);
export const laneLabelsSql = (lanes, most = 0) => laneLabelsIn(laneMapSql(most), lanes);
export const LANE_AT_SQL = (item) => `COALESCE(${laneOfSql(`${item}.label_id`)}, 0)`;
export const SAID_SQL = (item) => `EXISTS (SELECT 1 FROM comments s WHERE s.item_id = ${item}.id AND s.created_at > COALESCE((SELECT max(m.at) FROM events m WHERE m.item_id = ${item}.id AND m.kind = 'mark'), ''))`;

export function marksAt(at) {
  return at === MARK_LANE || at === DONE_AT;
}

export function markAfter({ moved = true, done, resolution, mark, auto, asked }) {
  if (asked !== undefined && asked !== null) return { mark: asked, auto: false };
  if (done) return mark === null || auto ? { mark: doneMark(resolution), auto: doneMark(resolution) !== null } : { mark, auto: false };
  return moved || mark === null ? { mark: null, auto: false } : { mark, auto: Boolean(auto) };
}

export function crossHolds({ mark, from, to, said }) {
  return mark === "cross" && to > from && !said;
}
export const MAX_PROJECT_CHARS = 40;
export const MAX_VIA_CHARS = 80;
export const MAX_REF_CHARS = 200;
export const MAX_NOTE_CHARS = 200;
export const DEFAULT_CARDS_LIMIT = 200;
export const MAX_CARDS_LIMIT = 500;
export const NOT_YET = "this Worker has no cards yet; run p99 deploy";
export const PAGE_NEEDS_URL = "a page needs its full address (https://…); give it or leave the page out";
export const PROJECT_RULE = `a project name has 1 to ${MAX_PROJECT_CHARS} characters`;

export function laneIndex(word) {
  return LANES.indexOf(word === "landed" ? "done" : word);
}

export function laneWord(index) {
  return LANES[index] ?? null;
}

export function personOf(name, username, agent, via) {
  return { name: name ?? null, username: username ?? null, agent: Boolean(agent), via: agent ? (via ?? null) : null };
}

export function actorVia(raw) {
  if (typeof raw !== "string") return null;
  const text = K.clean(raw).trim();
  return text.length === 0 ? null : [...text].slice(0, MAX_VIA_CHARS).join("");
}

export function projectName(raw) {
  const text = typeof raw === "string" ? K.clean(raw).trim() : "";
  if (text.length < 1 || [...text].length > MAX_PROJECT_CHARS) K.fail(400, PROJECT_RULE);
  return text;
}

export function newProjectName(raw) {
  return projectName(visible(raw));
}

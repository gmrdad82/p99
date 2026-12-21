import { K } from "./kit.js";
import { LANES, MARKS, laneIndex } from "./cards.js";

const SOURCES = { human: 0, agent: 1 };

export const LANES_CTE = `lanes AS (SELECT b.id AS board, b.name AS board_name, b.owner, l.id, l.name, l.role, l.closes, bc.position
  FROM boards b JOIN board_columns bc ON bc.board_id = b.id JOIN labels l ON l.id = bc.label_id WHERE b.cards = 1)`;

export const LANES_SQL = `WITH ${LANES_CTE} SELECT id, name, role, closes FROM lanes ORDER BY position`;

export const BOARD_LANES_SQL = `WITH ${LANES_CTE} SELECT board, id, name, role, closes FROM lanes ORDER BY position`;

export function lastChangeSql(item) {
  return `(SELECT max(x.id) FROM events x WHERE x.item_id = ${item}.id AND x.actor_email IS NOT NULL AND x.kind <> 'mail')`;
}

export function statusesOf(params) {
  const statuses = params.getAll("status").map((word) => {
    const at = laneIndex(word);
    if (at < 0) K.fail(400, `status must be one of ${LANES.join(", ")}`);
    return at;
  });
  return [...new Set(statuses)].sort((a, b) => a - b);
}

export function marksOf(params) {
  const marks = params.getAll("mark").map((word) => {
    if (word !== "none" && !MARKS.includes(word)) K.fail(400, `mark must be one of ${[...MARKS, "none"].join(", ")}`);
    return word;
  });
  return [...new Set(marks)].sort();
}

export function markSql(marks, bind, item = "i") {
  if (marks.length === 0) return null;
  const named = marks.filter((m) => m !== "none");
  const parts = [...(named.length ? [`${item}.mark IN (${named.map(bind).join(", ")})`] : []), ...(marks.includes("none") ? [`${item}.mark IS NULL`] : [])];
  return `(${parts.join(" OR ")})`;
}

export function sourceOf(text) {
  if (text === null) return null;
  if (!Object.hasOwn(SOURCES, text)) K.fail(400, "source must be human or agent");
  return SOURCES[text];
}

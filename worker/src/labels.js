import { K } from "./kit.js";
import { LANES_SQL } from "./lanes.js";
import { namedBy } from "./text.js";

const GONE = {
  priority: "cards have no priority: a card's place in its lane is its priority, so move it up or down the lane",
  labels: "a card has one label, its state; set it with POST /move",
};

export function refuseGone(body) {
  for (const [field, message] of Object.entries(GONE)) {
    if (Object.prototype.hasOwnProperty.call(body, field)) K.fail(400, message);
  }
}

export async function labelFilters(c, params, q, where) {
  if (params.has("priority")) K.fail(400, GONE.priority);
  const wanted = params.getAll("label");
  if (wanted.length === 0) return;
  if (wanted.length > 1) K.fail(400, "a card has one label; ask for one");
  const asked = wanted[0].trim().replace(/\s+/g, " ");
  const { results } = await c.env.DB.prepare(LANES_SQL).all();
  const ids = namedBy(results, asked, (l) => l.name).map((l) => q.bind(l.id));
  where.push(ids.length > 0 ? `i.label_id IN (${ids.join(", ")})` : "0");
}

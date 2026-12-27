import { KEY } from "./sheet-stage.mjs";

const MINUTE = 60000;
export const ago = (minutes) => new Date(Date.now() - minutes * MINUTE).toISOString();
const ADA = { email: "ada@example.com", name: "Ada Lovelace", username: "ada", avatar: null, agent: false, via: null };
const GRACE = { email: "grace@example.com", name: "Grace Hopper", username: "grace", avatar: null, agent: false, via: null };
const CLAUDE = { ...ADA, agent: true, via: "claude" };
const CODEX = { ...ADA, agent: true, via: "codex" };

const SAID = [
  "The total is read once, when the last step opens. I would read it again on every change of address.",
  "Reading it on every change calls the shipping service for each letter typed. Wait until the address is complete.",
  "Agreed on waiting. A complete address is a postcode and a country that fit together.",
  "And show the old total greyed out while the new one is on its way, so the page never jumps.",
  "Good. One request at a time: a newer address drops the older request.",
  "Read the total again once postcode and country fit, one request at a time, and grey the old total until the new one lands.",
];

function said(id, minutes, author, to, body) {
  return { id, body, created_at: ago(minutes), author, attachments: [], mentions: [], reactions: [], revision: 1, to, internal: false, parent_id: null };
}

function turn(id, comment, from, to, state, more = {}) {
  return { id, kind: "comment", comment, revision: 1, from, to, state, opened_at: ago(5), sent_at: null, taken_at: null, ended_at: null, answered_by: null, unseen_at: null, mine: true, ...more };
}

export const BOTH = { builders: ["claude", "codex"] };

export function talked(kind = "turn", more = {}) {
  const question = said(20, 200, GRACE, null, "Does it also happen when the country changes? Two shoppers asked me today.");
  const between = SAID.map((body, n) => said(30 + n, 90 - n * 10, n % 2 ? CODEX : CLAUDE, n % 2 ? "claude" : "codex", body));
  const turns = between.map((c, n) => turn(n + 1, c.id, n % 2 ? "codex" : "claude", c.to, "answered", { answered_by: c.id + 1 }));
  const talk = { state: "talking", agent: "claude", other: "codex", turns: 6, most: 8, comment: null, revision: null, at: ago(40), ask: null };
  const last = turns.at(-1);
  if (kind === "turn") Object.assign(last, { state: "taken", answered_by: null });
  if (kind === "unseen") Object.assign(last, { state: "sent", answered_by: null, unseen_at: ago(1) });
  if (kind === "soon") Object.assign(last, { state: "sent", answered_by: null, unseen_at: new Date(Date.now() + 1800).toISOString() });
  if (kind === "agreed") Object.assign(talk, { state: "agreed", comment: 35, revision: 1, at: ago(20), ask: ASK.agreed, ...more });
  if (kind === "stopped") Object.assign(talk, { state: "stopped", at: ago(20), ask: ASK.stopped, ...more });
  if (kind === "last" || kind === "allowed") {
    Object.assign(talk, { state: "ended", turns: 7, at: ago(20) });
    const closed = kind === "last" ? { comments: [said(36, 20, CLAUDE, "codex", "Nothing more is needed. I take it from here.")], events: [] } : { comments: [], events: [{ kind: "already_allowed", at: ago(20), actor: ADA.email, by: CLAUDE, agent: true, via: "claude", detail: { comment: 35, revision: 1, done: "In our chat this morning: read the total again and grey the old one." } }] };
    return (base) => ({ ...base, comments: [...base.comments, ...between, ...closed.comments], events: [...(base.events || []), ...closed.events], turns, talk, answer_to: null });
  }
  return (base) => ({ ...base, comments: [...base.comments, question, ...between], turns, talk, answer_to: { comment: 20, author: GRACE, at: question.created_at } });
}

export const ASK = {
  agreed: `Claude and Codex agreed, waits for your go (comment 35).\n${SAID[5]}`,
  stopped: `Claude and Codex don't agree: after 8 turns there is still no one plan.\nCodex: ${SAID[1]}\nClaude: ${SAID[0]}\nClaude recommends: ${SAID[5]}\nYou decide: go with Claude, go with Codex, or say no and write what you want instead.`,
};

export function older(base) {
  const next = talked("turn")(base);
  const { turns, talk, answer_to, ...rest } = next;
  return { ...rest, comments: next.comments.map(({ to, revision, ...c }) => c) };
}

export function boarded(base, more = {}) {
  const card = (n, status, label, title, more = {}) => ({ ...base.cards[0], key: `TSK-${n}`, status, label, lane: n, order: n, title, comments: 6, changed_by: CLAUDE, people: [CLAUDE, CODEX, GRACE].map((p) => ({ ...p, at: ago(12) })), changed_at: ago(12), ...more });
  const talk = (state) => ({ state, agent: "claude", other: "codex", turns: 6, most: 8, comment: state === "agreed" ? 35 : null, revision: null, at: ago(20), ...more });
  return {
    ...base,
    cards: [
      base.cards[0],
      card(214, "in-progress", "In progress", "Read the total again when the address changes"),
      card(215, "in-progress", "In progress", "Grey the old total while the new one loads"),
      card(216, "in-progress", "In progress", "One shipping request at a time", { handling: { state: "waiting", on: "ada", at: ago(20) } }),
      card(217, "in-progress", "In progress", "Where the postcode check belongs", { handling: { state: "waiting", on: "ada", at: ago(30) } }),
    ],
    turns: {
      "TSK-214": { kind: "comment", from: "claude", to: "codex", state: "taken", unseen_at: null },
      "TSK-215": { kind: "comment", from: "codex", to: "claude", state: "sent", unseen_at: ago(1) },
    },
    mentioned: ["TSK-216", "TSK-217", KEY],
    asks: { "TSK-216": ASK.agreed, "TSK-217": ASK.stopped },
    waits: { "TSK-216": { reason: "ask", at: ago(20) }, "TSK-217": { reason: "ask", at: ago(30) }, [KEY]: { reason: "mention", at: ago(50) } },
    settled: { "TSK-216": talk("agreed"), "TSK-217": talk("stopped") },
  };
}

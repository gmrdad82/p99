import look, { FOCUS_CSS, PROJECT_CSS, colourOf, dueShown } from "/_p99/look.js?v=__P99_VERSION__";
import { chipLetters, iconed, initialsNode, initialsOf, initialsOfName, marbleNode, picture, seedOf } from "/_p99/avatar.js?v=__P99_VERSION__";
import { CHAIN_SVG, FAN_CSS, composed, markDisc, RAIL_FOLD_SVG, RAIL_OPEN_SVG, squareCss, dayOf, doneAt, selectCss, shapeCss, periodFrom, tintOf as tintFor, len } from "/_p99/sheet.js?v=__P99_VERSION__";
import { agentFor, agentOf, agentSvg } from "/_p99/agents.js?v=__P99_VERSION__";

export const SAID = look.words;
export const EASE = "cubic-bezier(.22,.61,.36,1)";
export const WIDE = 1200, MEDIUM = 700;
export const DONE_PAGE = 50;
const GHOST = "johndoe";
export const KINDS = ["bug", "feature", "improvement", "question", "task", "video"];
export const KIND_NAME = { bug: "Bug", feature: "Feature", improvement: "Improvement", question: "Question", task: "Task", video: "Video" };
export const KIND_TINT = Object.fromEntries(KINDS.map((k, i) => [k, "light-dark(" + look.kinds[i] + "," + look.kindsDark[i] + ")"]));
export const KIND_SAID = { bug: "bugs", feature: "features", improvement: "improvements", question: "questions", task: "tasks", video: "videos" };
export const KIND_HEARD = Object.fromEntries(Object.entries(KIND_SAID).flatMap(([k, w]) => [[w, k], [k, k]]).concat([["ideas", "feature"], ["idea", "feature"]]));
export const MARKS = ["all", "check", "cross", "none"];
export const SPANS = ["week", "month", "year"];
export function laneInk(i) { const n = Math.min(Math.max(i, 0), look.laneTints.length - 1); return "light-dark(" + look.laneTints[n] + "," + look.laneTintsDark[n] + ")"; }
export const LANE_SAID = Object.fromEntries(look.lanes.words.map((w, i) => [w, look.lanes.verbs[i].toLowerCase()]));
export const LANE_HEARD = Object.fromEntries(look.lanes.words.map((w, i) => [look.lanes.verbs[i].toLowerCase(), w]).concat(look.lanes.words.map((w) => [w, w])));
export const TOOLS = ["manage", "assign", "reply", "order", "attach", "replay"];

export const WORDS = {
  board: "Board",
  waiting: "Waiting",
  waiting_on_you: "Waiting on you",
  search: "Search",
  search_cards: "Search cards",
  me: "Settings",
  projects: "Projects",
  all_projects: SAID.all_projects,
  all_spaces: SAID.all_spaces,
  archived: "Archived",
  archived_tip: "Archived projects: off the board and out of search",
  forgotten: "Forgotten",
  forgotten_tip: "Projects with no activity in 14 days",
  forgotten_spaces_tip: "Spaces with no activity in 14 days",
  new_card: "New card",
  new_project: "New project",
  project_name: "Project name",
  project_space: "Space",
  add_project: "Add project",
  project_added: "Added {name}",
  most_projects: "You can show at most {n} projects at the same time.",
  no_one: "No one",
  no_cards: "No cards",
  open_n: "{n} open",
  of_space: "{name} · {n} open · {b}",
  of_open: "{n} open · {b}",
  of_spaces: "{s} · {n} open · {b}",
  n_spaces: "{n} spaces",
  one_space: "1 space",
  n_bugs: "{n} bugs",
  one_bug: "1 bug",
  space_n: "Space · {i} of {n}",
  every_space: "Every space · {n}",
  invite_one: "1 invitation waits",
  invite_n: "{n} invitations wait",
  light: "Light",
  dark: "Dark",
  auto: "Auto",
  font_style: "Font style",
  code_font: "Code font",
  code_mono: "JetBrains Mono",
  font_default: "Default",
  font_system: "System",
  system: "Match system",
  appearance: "Appearance",
  notices: "Notifications",
  notices_on: "Turn on",
  notices_are_on: "On",
  notices_blocked: "Blocked in this browser",
  not_now: "Not now",
  notice_ask: "{what}. Get a notice when a card starts to wait for you while P99 is open?",
  mentioned: "{who} mentioned you on {key}",
  replied: "{who} replied to you on {key}",
  asked: "A question for you on {key}",
  to_check: "{key} waits for your check",
  due_today: "{key} is due today",
  due_tomorrow: "{key} is due tomorrow",
  due_over: "{key} is overdue",
  due_many: "{n} cards are due by tomorrow",
  someone: "Someone",
  people_in: "People in {name}",
  people: "People",
  spaces: "Spaces",
  sign_out: "Sign out",
  sign_out_help: "Sign out ends your sign-in in this browser only. Your spaces, keys and other devices stay as they are.",
  settings: "Settings",
  profile: "Profile",
  order: "Order",
  keys: "Keyboard keys",
  get_app: "Get the P99 app",
  open_app: "Open this in the P99 app",
  join: "Join",
  unreachable: "Out of reach",
  mentioned_you: "mentioned you",
  replied_to_you: "replied to you",
  ask_label: "Read the question on {key}",
  newest: "Newest first",
  oldest: "Oldest first",
  waiting_order: "Order of the waiting list",
  due_word: "due {when}",
  seen: "Seen",
  seen_label: "Seen {key}: take it off your waiting list",
  undo: "Undo",
  pin: "Pin",
  unpin: "Unpin",
  unpin_label: "Unpin {key} from your waiting list",
  pinned_word: "pinned",
  nothing_waits: "Nothing waits on you",
  waits_n: "{n} cards wait on you",
  waits_one: "1 card waits on you",
  found_n: "{n} cards match “{q}”",
  found_none: "No cards match “{q}”",
  type_to_search: "Type to search every card, done ones too",
  type_more: "Type {n} characters or more to search",
  clear_search: "Clear search",
  close_search: "Close the search",
  move_to: "Move {key} to",
  here: "here",
  card_menu: "Actions for {key}",
  working_on_it: "working on it",
  waiting_on: "waiting on @{who}",
  turn_of: "{agent}’s turn",
  turn_unseen: "{agent} hasn't answered yet",
  agreed_on: "Agreed: {plan}",
  stopped_on: "Disagree: {why}",
  stopped_whole: "{who} don't agree: {why}",
  go: "Go",
  go_with: "Go with {agent}",
  go_with_label: "Go with {agent} on {key}",
  no: "No",
  go_label: "Go on {key}",
  no_label: "No on {key}",
  answer_note: "A note with it, if you like",
  open_card: "Open the card",
  said_go: "Go · {key}",
  said_go_with: "Go with {agent} · {key}",
  not_said: "Couldn't send; try again.",
  not_said_offline: "You're offline; try again when you're back.",
  said_no: "No · {key}",
  move_lane: "Move to another lane…",
  check: "Worked",
  cross: "Didn't work",
  clear_mark: "No mark",
  copy_link: "Copy link",
  copied: "Copied the link",
  cross_why: "Why?",
  cross_send: "Save",
  drop: "Drop…",
  drop_send: "Drop",
  drop_title: "Drop {what}?",
  drop_says: "Moves to Done with the red mark and this reason.",
  cancel: "Cancel",
  leave: "Leave",
  leave_name: "Leave {host}",
  leave_sure: "Leave {host}? It goes off your list here and in the app. To come back, open its link again, here or in the app.",
  agents: "Agents",
  conns_use: "Use P99 in {claude} and ChatGPT",
  conns_one: "One address for all your spaces. Add it once, sign in and tick the spaces it may use. It reads and works your cards as you.",
  conns_help: "They read and work your cards as you, from their own apps.",
  conns_mine: "Your connections",
  conns_here: "Connected to this space",
  conns_nothing: "Nothing is connected yet.",
  conns_choose: "Which spaces a connection may use is chosen on your own board.",
  conns_open: "Open it",
  conns_everyone: "Everyone's",
  conns_others: "Other people's",
  conns_yours: "Yours",
  conns_none: "No one is connected through {claude} or ChatGPT.",
  conns_none_yours: "You aren't connected through {claude} or ChatGPT.",
  conns_reading: "Reading…",
  conns_failed: "Couldn't read this space's connections. {why}",
  conns_failed_mine: "Couldn't read your connections. {why}",
  conns_old: "This space runs an older P99. Its Owner has to update it first.",
  conns_again: "Try again",
  conn_spaces: "Spaces",
  conn_spaces_name: "Spaces {client} may use",
  conn_spaces_done: "Done",
  conn_may: "It may use this space",
  conn_not: "Not used",
  conn_join: "Join this space here first",
  conn_add: "Add",
  conn_add_name: "Let {client} use {name}",
  conn_added: "{client} may use {name}",
  conn_off: "Take off",
  conn_off_name: "Take {name} off {client}",
  conn_taken: "{client} no longer uses {name}",
  conn_you: "You",
  conn_since: "since {day}",
  conn_used: "used {ago} ago",
  conn_used_now: "used just now",
  conn_used_on: "used {day}",
  conn_unused: "not used yet",
  conn_ended: "Ended {day}. An old sign-in was used again, so P99 ended it. Connect it again if you still use it.",
  disconnect: "Disconnect",
  disconnect_name: "Disconnect {client} for {who}",
  disconnect_name_you: "Disconnect {client}",
  disconnect_sure: "Disconnect {client} for {who}? Its next call is refused. It can be connected again with a new sign-in.",
  disconnect_sure_you: "Disconnect {client}? Its next call is refused. You can connect it again with a new sign-in.",
  disconnect_all: "Disconnect {client} from all {n} spaces? Its next call is refused. You can connect it again with a new sign-in.",
  disconnect_one: "Disconnect {client} from {name}? Its next call is refused. You can connect it again with a new sign-in.",
  disconnect_here: "Disconnect {client} from {name} for {who}? It can no longer use this space. Its other spaces stay.",
  disconnect_here_you: "Disconnect {client} from {name}? It can no longer use this space. Its other spaces stay.",
  disconnected: "{client} is disconnected",
  connect_address: "The address of {name}",
  connect_own: "This space has a connector of its own. Its address is for this space only.",
  connect_none: "This space has no address of its own, so {claude} and ChatGPT can't reach it.",
  copy: "Copy",
  copied_address: "Copied the address",
  copied_command: "Copied the command",
  mark_failed: "Couldn't mark {key}; it's back as it was.",
  move_failed: "Couldn't move {card}; it's back where it was.",
  moved_to: "{card} moved to {lane}",
  lane_cards: "{lane}, {n} cards",
  moved_all: "{n} cards moved to {lane}",
  moved_some: "Moved {n} of {all}; the rest are back where they were.",
  moved: "Someone moved this card at the same time. It now shows where it is.",
  selected: "{n} selected",
  picked_one: "Selected {card}.",
  unpicked: "Took {card} out.",
  clear_pick: "Clear",
  move_picked: "Move to…",
  load_failed: "Couldn't load the board.",
  retry: "Retry",
  loading: "Loading the board…",
  live: "Live",
  connecting: "Connecting…",
  reconnecting: "Reconnecting…",
  offline_live: "Offline",
  live_tip: "Realtime events",
  connecting_tip: "Connecting",
  reconnecting_tip: "Connection lost. Trying again.",
  offline_tip: "No connection. Retry tries now.",
  retry_live: "Try to reach the space again",
  drag_spaces: "Drag to set the order of your spaces.",
  move_space: "{name}: drag, or Alt+↑ and Alt+↓, to move",
  live_away: "{names} isn't reachable right now",
  live_away_many: "{names} aren't reachable right now",
  away_kept: "{name} is out of reach ({why}). Showing what was read {ago}.",
  away_none: "{name} is out of reach ({why}).",
  show_more: "Show more done cards",
  span_week: "This week",
  span_month: "This month",
  span_year: "This year",
  span_week_short: "Week",
  span_month_short: "Month",
  span_year_short: "Year",
  empty_period: "Nothing done {period}",
  from: "From",
  to: "To",
  mark_all: "All",
  mark_tip_all: "Every card",
  mark_tip_check: "Cards that worked",
  mark_tip_cross: "Cards that didn't work",
  mark_tip_none: "Unmarked cards",
  showing_who: "Cards of @{who}",
  clear_who: "Show everyone's cards",
  all_kinds: "All kinds",
  mark_filter: "Mark",
  filters: "Filters",
  filters_on: "Filters, {n} on",
  clear_filters: "Clear filters",
  take_off: "Clear the filter {name}",
  kind: "Kind",
  assigned_to: "Assigned to",
  open_of: "@{who} · {n} open",
  everyone_n: "{n} more people",
  spaces_more: "{n} more spaces",
  comments_n: "{n} comments",
  comments_one: "1 comment",
  yesterday: "yesterday",
  due_said: "Due {when}",
  due_span: "Due {from} to {when}",
  not_sent: "Waiting to be sent",
  picked_word: "Selected",
  mark_checked: "Worked",
  mark_crossed: "Didn't work",
  mark_unmarked: "Unmarked",
  all_short: "All",
  lanes: "Lanes",
  agent_someone: "someone",
  took_part: "Took part: {who}",
  lift_help: "Hold a card to lift it, or use ⋯ to move it",
  find_project: "Type to find",
  filter_project: "Projects",
  role_owner: "Owner",
  role_editor: "Editor",
  role_viewer: "Viewer",
  role_in: "{role} in {projects}",
  role_else: "{role} in every other project",
  team_of: "People · {name}",
  team_pick: "Whose people?",
  team_readonly: "Only an Owner changes who is in this space.",
  team_pending: "Waiting to sign in",
  team_members: "In the space",
  team_invite: "Invite",
  team_send: "Send invite",
  team_name: "Name",
  team_email: "E-mail",
  team_role: "Role",
  team_scope: "Reaches",
  team_space: "The whole space",
  team_needs: "Give a name, an e-mail and at least one project.",
  team_resend: "Resend",
  team_delete: "Delete",
  team_relink: "New link",
  team_revoke: "Revoke",
  team_you: "you",
  team_sure_delete: "Delete the invite for {who}?",
  team_sure_revoke: "Revoke {who}? They lose access at once.",
  team_sure_relink: "Mail {who} a new link? The old one stops working.",
  team_invited: "Invite mailed to {email}.",
  team_unsent: "Invite made, but no mail went out ({why}). Try Resend.",
  team_resent: "Invite mailed again to {email}.",
  team_relinked: "A new link is on its way to {email}.",
  team_revoked: "{who} can no longer get in.",
  team_deleted: "The invite for {who} is gone.",
  team_role_set: "{who} is now {role}.",
  team_failed: "That didn't go through: {why}",
  version: "Version",
  sheet_title: "Keyboard shortcuts",
  fold_rail: "Fold the side panel",
  open_rail: "Open the side panel",
};

const ICON = {
  plus: '<path d="M10 3.5v13M3.5 10h13"/>',
  close: '<path d="M4.5 4.5l11 11M15.5 4.5l-11 11"/>',
  back: '<path d="M12.5 4l-6 6 6 6"/>',
  down: '<path d="M5 8l5 5 5-5"/>',
  search: '<circle cx="8.5" cy="8.5" r="5.5"/><path d="M12.5 12.5l5 5"/>',
  board: '<rect x="2.5" y="3" width="4" height="14" rx="1.5"/><rect x="8" y="3" width="4" height="10" rx="1.5"/><rect x="13.5" y="3" width="4" height="12" rx="1.5"/>',
  waiting: '<circle cx="10" cy="10" r="8"/><path d="M10 5.5V10h4"/>',
  me: '<circle cx="10" cy="6" r="3.5"/><path d="M3 18a7 6 0 0 1 14 0"/>',
  all: '<rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.8"/><rect x="11" y="2.5" width="6.5" height="6.5" rx="1.8"/><rect x="2.5" y="11" width="6.5" height="6.5" rx="1.8"/><rect x="11" y="11" width="6.5" height="6.5" rx="1.8"/>',
  archive: '<rect x="2" y="3" width="16" height="4.5" rx="1.5"/><path d="M3.5 7.5V16a1.5 1.5 0 0 0 1.5 1.5h10a1.5 1.5 0 0 0 1.5-1.5V7.5M8 10.5h4"/>',
  more: '<circle cx="4.5" cy="10" r="1.3"/><circle cx="10" cy="10" r="1.3"/><circle cx="15.5" cy="10" r="1.3"/>',
  fold: '<path d="M4 7l6 6 6-6"/>',
  people: '<circle cx="7.5" cy="6.5" r="3"/><path d="M2 17a5.5 5 0 0 1 11 0"/><path d="M13 3.8a3 3 0 0 1 0 5.4M15 12.3a5.5 5 0 0 1 3 4.7"/>',
  eye: '<path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z"/><circle cx="10" cy="10" r="2.6"/>',
  pin: '<path d="M7.5 2.5h5M8.5 2.5v4.5L5.5 10.5h9L11.5 7V2.5M10 10.5V17.5"/>',
  unpin: '<path d="M7.5 2.5h5M8.5 2.5v4.5L5.5 10.5h9L11.5 7V2.5M10 10.5V17.5M3 3l14 14"/>',
  cloud: '<path d="M6 15.5a3.6 3.6 0 0 1-.5-7.1A4.7 4.7 0 0 1 14.4 7a4.1 4.1 0 0 1 .4 8.2M3.2 3.2l13.6 13.6"/>',
  tick: '<path d="M4.5 10.5l3.5 3.5 7.5-8"/>',
  cross: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
  lanes: '<path d="M3 6h10M10 3l3 3-3 3M17 14H7M10 11l-3 3 3 3"/>',
  link: CHAIN_SVG,
  rail_fold: RAIL_FOLD_SVG,
  rail_open: RAIL_OPEN_SVG,
  ...Object.fromEntries(Object.entries(look.icons).map(([name, { line, fill }]) => [name, (line ? `<path d="${line}"/>` : "") + (fill ? `<path fill="currentColor" stroke="none" fill-rule="evenodd" d="${fill}"/>` : "")])),
};
export const LANE_ICONS = ["lane-new", "lane-planned", "lane-progress", "lane-validating", "lane-releasing", "lane-done"];
export function laneIcon(i, size = 16) { return icon(LANE_ICONS[Math.min(Math.max(i, 0), LANE_ICONS.length - 1)], size); }

export const B = {
  ctx: null, root: null, el: null, open: false, data: null, seq: 0, need: DONE_PAGE, ws: null, folk: new Map(), folkSig: "", pics: new Map(),
  view: "board", kind: "", mark: "", who: "", q: "", lane: "", page: 0, marks: {}, span: "week", drawer: false, picked: new Set(),
  conns: new Map(), connsOf: "", connsMine: null, choosing: "", ending: "", how: "",
  cls: "wide", drag: null, over: null, reload: 0, frame: 0, heard: null, waited: null, waitedBy: "", waitedIn: null, shown: null, seen: {}, fans: {}, today: null, cursor: 0, scrolls: null, drawn: "", seenAt: {},
};

export const dark = matchMedia("(prefers-color-scheme: dark)");
export const coarse = matchMedia("(pointer: coarse)");

export function t(key, args) {
  const words = (B.ctx && B.ctx.me && B.ctx.me.strings) || {};
  const v = key in words ? words[key] : WORDS[key];
  if (typeof v !== "string") return key;
  return v.replace(/\{([a-z]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === "text") e.textContent = v;
    else if (k === "html") e.innerHTML = v;
    else if (k === "style" && typeof v === "object") for (const [n, x] of Object.entries(v)) e.style.setProperty(n, x);
    else if (k.startsWith("on") && typeof v === "function") e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : String(v));
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k.nodeType ? k : String(k));
  return e;
}

export function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 20 20");
  s.setAttribute("class", "i");
  s.setAttribute("aria-hidden", "true");
  s.style.width = s.style.height = len(size);
  s.innerHTML = ICON[name];
  return s;
}

export function spark(by) {
  const said = agentFor(by && by.via, (by && (by.username || by.name)) || t("agent_someone"));
  return h("span", { class: "spark", role: "img", "aria-label": said, title: said, "data-agent": agentOf(by && by.via).id, html: agentSvg(by && by.via) });
}

export function idOf(c) { return c.space ? c.space + "/" + c.key : c.key; }
export function shownKey(id) { return String(id).split("/").pop(); }
export function norm(w) { return String(w || "").toLowerCase().replace(/[\s_]+/g, "-"); }
export function lanes() { return (B.data && B.data.board && B.data.board.lanes) || []; }

export function laneAt(c) {
  const list = lanes();
  const s = norm(c.status);
  let at = list.findIndex((l) => norm(l.word) === s);
  if (at < 0) at = list.findIndex((l) => norm(l.label) === norm(c.label));
  return at;
}

export function laneOfWord(w) {
  const n = norm(w);
  return lanes().find((l) => norm(l.word) === n || norm(l.label) === n) || null;
}

export function closes(l) { return !!(l && (l.closes || norm(l.word) === "done")); }
export function markable(l) { return !!l && (norm(l.word) === "validating" || closes(l)); }
export function kindOf(c) { const k = String(c.kind || "").toLowerCase(); return k === "idea" ? "feature" : KINDS.includes(k) ? k : "task"; }
export function mine() { const me = B.ctx && B.ctx.me; return !!me && (me.role ? me.role !== "viewer" : true); }

export function addPlaces() {
  if (typeof B.ctx.addProject !== "function") return [];
  const may = (role) => role === "owner" || role === "editor";
  const w = spacesNow();
  if (!w) {
    const me = B.ctx.me;
    return me && may(me.role || (me.manager ? "owner" : "editor")) && me.whole !== false ? [{ handle: "", name: "" }] : [];
  }
  return w.spaces.filter((s) => s.joined && may(s.role) && s.whole !== false && (!w.pick || s.handle === w.pick));
}

export function adds() { return addPlaces().length > 0; }
export function cls() { return B.cls; }
export function narrow() { return B.cls === "narrow"; }
export function spacesNow() { return (B.ctx && typeof B.ctx.where === "function" && B.ctx.where()) || null; }

export function mixed() {
  const w = spacesNow();
  if (!w) return false;
  return !w.pick && w.spaces.filter((s) => s.joined).length > 1;
}

export function projectColour(name, space) {
  if (!name) return "var(--d-soft)";
  return (B.ctx && B.ctx.projectTint && B.ctx.projectTint(name, space)) || tintFor(name, look.projects);
}

export function spaceColour(handle) {
  if (B.ctx && typeof B.ctx.spaceTint === "function") { const c = B.ctx.spaceTint(handle); if (c) return c; }
  return colourOf(handle || "");
}

export function spaceEdge(handle) {
  return "color-mix(in srgb," + spaceColour(handle) + " " + Math.round(look.sizes.space_edge * 100) + "%,var(--d-hair))";
}

export function ago(iso) {
  const at = Date.parse(iso || "");
  if (!at) return "";
  const s = Math.max(0, (clock() - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  if (s < 86400 * 7) return Math.floor(s / 86400) + "d";
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function clock() { return B.ctx && typeof B.ctx.now === "function" ? B.ctx.now() : Date.now(); }
export function person(p) { return typeof p === "string" ? { username: p } : p || null; }
export function folkKey(p) { return (p.space ? p.space + "/" : "") + p.username; }

export function known(p) {
  const x = person(p);
  if (!x || !x.username) return x || {};
  return B.folk.get(folkKey(x)) || [...B.folk.values()].find((f) => f.username === x.username) || x;
}

export function real(p) { return !!p && !!p.username && p.username !== GHOST; }

export function disc(p, size) {
  const k = known(p);
  const e = h("span", { class: "av", "aria-hidden": "true", style: { "--a": len(size) } });
  if (!real(k)) { e.classList.add("none"); return e; }
  const path = k.avatar || "/avatars/" + encodeURIComponent(k.username);
  const had = B.pics.get(path);
  if (had) { e.style.backgroundImage = `url("${had}")`; e.dataset.pic = ""; return e; }
  e.append(marbleNode(seedOf(k)), initialsNode(initialsOf(k)));
  if (k.avatar !== null && typeof B.ctx.blob === "function") {
    picture(k, (x) => B.ctx.blob(x, k)).then((u) => {
      if (!u) return;
      B.pics.set(path, u);
      e.style.backgroundImage = `url("${u}")`;
      e.dataset.pic = "";
      e.replaceChildren();
    }, () => {});
  }
  return e;
}

export function who(p, size = 24, o = {}) {
  const k = known(p);
  const shown = real(k);
  const name = shown ? k.username : t("no_one");
  const full = shown && k.name && k.name !== k.username ? k.name : "";
  const tip = full ? full + " · @" + k.username : shown ? "@" + k.username : name;
  const e = h("span", { class: "who" + (o.quiet ? " quiet" : "") + (shown ? "" : " nobody"), style: { "--a": len(size) }, title: o.bare ? tip : full ? tip : null, role: o.bare ? "img" : null, "aria-label": o.bare ? tip : null, "data-user": shown ? k.username : null },
    o.agent && shown ? composed(disc(k, size), agentFor(p.via, k.name || k.username), agentOf(p.via).id, agentSvg(p.via)) : disc(k, size), o.bare ? null : h("b", { text: name }));
  return e;
}

export function markDot(m) {
  if (m !== "check" && m !== "cross") return null;
  return markDisc(m, m === "check" ? t("check") : t("cross"));
}

export function markGlyph(m) {
  if (m === "none") return markDisc("");
  return m ? markDot(m) : h("span", { class: "p99-tick spacer-m", "aria-hidden": "true" });
}

export const MARK_FILTER = [["check", "mark_checked"], ["cross", "mark_crossed"], ["none", "mark_unmarked"]];

export function projectIcon(e, name, space) {
  const path = name && B.ctx && typeof B.ctx.projectIcon === "function" ? B.ctx.projectIcon(name, space) : null;
  return path ? iconed(e, path, (x) => B.ctx.blob(x, { space })) : e;
}

export function spaceIcon(e, handle) {
  const path = B.ctx && typeof B.ctx.spaceIcon === "function" ? B.ctx.spaceIcon(handle) : null;
  return path ? iconed(e, path, (x) => B.ctx.blob(x, { space: handle })) : e;
}

export function projectChip(c, long) {
  if (!c.project) return null;
  return projectIcon(h("span", { class: "chip-p", style: { "--pi": projectColour(c.project, c.space) }, title: c.project, text: long ? c.project : shortName(c.project) }), c.project, c.space);
}

function shortName(n) { return [...String(n)].length > 16 ? [...String(n)].slice(0, 15).join("") + "…" : String(n); }

export function spaceBadge(handle, name, size = 18, bare = false) {
  return spaceIcon(h("span", { class: "sbadge", style: { "--sa": spaceColour(handle), "--s": len(size) }, title: name || handle }, bare ? null : chipLetters(initialsOfName(name || handle))), handle);
}

export function awaitsMark(c) {
  const l = lanes()[laneAt(c)];
  return !!l && norm(l.word) === "validating" && c.mark !== "check" && c.mark !== "cross";
}

export function onMe(c) {
  const name = (p) => String((person(p) || {}).username || "").toLowerCase();
  const me = name(B.ctx && B.ctx.me);
  return !!me && (name(c.assignee) || name(c.reporter)) === me;
}

export function waitsOf(c) {
  if (c.seen && !c.pinned) return "";
  if (c.ask != null) return "ask";
  const l = lanes()[laneAt(c)];
  if (closes(l)) return c.pinned ? "pinned" : "";
  if (c.mention) return "mention";
  if (awaitsMark(c) && onMe(c)) return "check";
  if (c.dated && c.due) return "due";
  return c.pinned ? "pinned" : "";
}

export function inSpace(c) {
  const w = spacesNow();
  return !w || !w.pick || c.space === w.pick;
}

export function kept(c) { return typeof B.ctx.keep !== "function" || !!B.ctx.keep(c); }

export function filtered(c) {
  if (!kept(c)) return false;
  if (B.kind && kindOf(c) !== B.kind) return false;
  if (B.mark && (B.mark === "none" ? c.mark === "check" || c.mark === "cross" : c.mark !== B.mark)) return false;
  if (B.who) {
    const a = person(c.assignee);
    if (!a || String(a.username).toLowerCase() !== B.who) return false;
  }
  return true;
}

export function laneCards(i) {
  const l = lanes()[i];
  const f = B.marks[l && l.word] || "all";
  let list = (B.data ? B.data.cards : []).filter((c) => laneAt(c) === i && filtered(c));
  if (f !== "all") list = list.filter((c) => (f === "none" ? c.mark !== "check" && c.mark !== "cross" : c.mark === f));
  if (closes(l)) {
    list = list.filter(inSpan).sort((a, b) => doneAt(b) - doneAt(a));
  }
  return list;
}

function inSpan(c) {
  const day = dayOf(doneAt(c));
  return day >= periodFrom(SPANS.includes(B.span) ? B.span : "week", dayOf(clock()));
}

export function awaited() {
  const w = spacesNow();
  return !!B.data && (B.data.pending || []).some((s) => !w || !w.pick || w.pick === s);
}

const bar = (wide, tall, cls = "") => h("span", { class: "p99-shimmer wb" + (cls ? " " + cls : ""), style: { "--ww": wide, "--wt": len(tall) } });
export const waitBar = bar;

export function waitCard(n = 0) {
  return h("div", { class: "tile waits", "aria-hidden": "true" },
    h("div", { class: "h" }, bar(len(16), 16), bar(len(50), 11), bar(len([72, 92, 60][n % 3]), 16)),
    h("div", { class: "t" }, bar(["92%", "74%", "86%"][n % 3], 12), n % 3 === 1 ? null : bar(["56%", "", "34%"][n % 3], 12)),
    h("div", { class: "f" }, bar(len(24), 24, "wd"), bar(len(42), 10), h("span", { class: "spacer" }), bar(len(24), 24, "wd")));
}

export function openCount(pred) {
  let n = 0;
  for (const c of B.data ? B.data.cards : []) {
    const l = lanes()[laneAt(c)];
    if (!closes(l) && pred(c)) n++;
  }
  return n;
}

export function waitingCards() {
  return (B.data ? B.data.cards : []).filter((c) => live(c) && waitsOf(c));
}

export function live(c) { return inSpace(c) && !archivedCard(c); }

function archivedCard(c) {
  const s = B.ctx.strip && B.strip;
  return !!(s && s.archived && s.archived.some((p) => p.name === (c.space + "/" + c.project) || p.name === c.project) && !s.now.includes(c.space + "/" + c.project) && !s.now.includes(c.project));
}

export function openedId() {
  if (!B.drawer) return "";
  const m = /^\/([a-z0-9][a-z0-9-]{0,62})\/([A-Za-z]{1,10}-\d{1,15})\/?$/.exec(location.pathname);
  if (m) return m[1] + "/" + m[2].toUpperCase();
  const k = /^\/(?:_p99\/?)?([A-Za-z]{1,10}-\d{1,15})\/?$/.exec(location.pathname);
  return k ? k[1].toUpperCase() : B.opened || "";
}

export const enc = (v) => encodeURIComponent(v).replace(/%2F/gi, "/").replace(/%3A/gi, ":").replace(/%40/g, "@").replace(/%2C/gi, ",").replace(/%20/g, "+");

export function said(text) {
  return String(text).split(/([✓✗○])/).filter(Boolean).map((x) => (x === "✓" ? markGlyph("check") : x === "✗" ? markGlyph("cross") : x === "○" ? markGlyph("none") : h("span", { text: x })));
}

export function note(text, bad) {
  if (!B.notes) return;
  const warn = bad === "warn";
  const said = String(text);
  const n = h("p", { class: "toast" + (warn ? " warn" : bad ? " bad" : ""), role: bad && !warn ? "alert" : "status", text: /[._/@0-9]/.test(said.split(" ")[0]) ? said : said.charAt(0).toUpperCase() + said.slice(1) });
  B.notes.append(n);
  while (B.notes.children.length > 3) B.notes.firstChild.remove();
  setTimeout(() => { n.classList.add("out"); setTimeout(() => n.remove(), 220); }, bad ? 6000 : 3200);
}

export const PILLS = [".btn", ".chip", ".chip-p", ".pill", ".field:not(textarea)", ".seg", ".seg button", "select", ".toast", ".rrow", ".space", ".me-row", ".lane .marks button", ".badge", "kbd", ".pickbar", ".wact .mseat", ".wact .wgo", ".worder", ".worder button", ".p99-dd-btn:not(.p99-dd-row)", ".ntitle .pick", ".ntitle .nspace", ".bhead .pick", ".top .pick", ".tile.ghost .count", ".lanetabs .chip", ".lanetabs .ink"];
export const TALL = [".btn.primary", ".field", ".search", "input"];
export const ROWS = [".rrow", ".space", ".me-row", ".prow", ".ntitle .pick", ".ntitle .nspace", ".bhead .pick", ".top .pick"];
export const PICTURES = [".av", ".sbadge", ".spot .pi"];
export const SQUARES = [".sbadge", ".sfan i"];
export const CHIPS = [".chip", ".chip-p", ".pill", ".badge", "kbd", ".seg button", ".worder button", ".lane .marks button", ".tile.ghost .count", ".lanetabs .chip", ".lanetabs .ink"];
export const ICONS = [".btn.icon", ".btn.round", ".tile .more"];
export const ROUNDS = [".p99-tick", ".spot", ".spot .pi", ".av", ".fab", ".p99-live .ldot", ".rrow .dot", ".pdot", ".prow .dot", ".hface"];

export function put(el, ...kids) {
  const list = kids.flat(Infinity).filter((k) => k != null && k !== false).map((k) => (k instanceof Node ? k : document.createTextNode(String(k))));
  const stay = new Set(list);
  for (const old of [...el.childNodes]) if (!stay.has(old)) old.remove();
  let at = el.firstChild;
  for (const k of list) {
    if (k === at) at = at.nextSibling;
    else el.insertBefore(k, at);
  }
}

export function qs(v) {
  return String(v).replace(/["\\]/g, "\\$&");
}

export const BASE_CSS = `
:host{all:initial;color-scheme:inherit;display:block;position:relative;flex:1 1 auto;min-height:0;height:100%}
:host{--space-corner:${Math.round(look.sizes.space_corner * 1000) / 10}%}
*{box-sizing:border-box}
:focus{outline:none}
${FOCUS_CSS}
${PROJECT_CSS}
button:focus-visible,a:focus-visible,select:focus-visible,.prow:focus-visible{background-image:linear-gradient(color-mix(in srgb,currentColor 12%,transparent) 0 0)}
[hidden]{display:none!important}
.p99-board{--reach:calc(16*var(--u));--tap:calc(32*var(--u));--ctl:calc(28*var(--u));container:p99 / inline-size;position:relative;height:100%;width:100%;font:400 calc(14*var(--u))/1.35 var(--font-sans,"P99 Sans",Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--d-ink);background:var(--d-ground);outline:none;-webkit-tap-highlight-color:transparent}
button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.el{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.grow{flex:1;min-width:0;display:flex;flex-direction:column}
.faint{color:var(--d-faint)}
.soft{color:var(--d-soft)}
.small{font-size:calc(12*var(--u))}
.strong{font-weight:600}
.spacer{flex:1}
:where(.p99-glyph){width:var(--g);height:var(--g)}
svg.i{flex:none;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.frame{position:absolute;inset:0;display:flex;padding:0 var(--sr) 0 var(--sl);padding-top:var(--st);padding-bottom:var(--sb)}
.p99-board{--st:env(safe-area-inset-top,0px);--sr:env(safe-area-inset-right,0px);--sb:env(safe-area-inset-bottom,0px);--sl:env(safe-area-inset-left,0px)}
.chip-p{flex:0 1 auto;display:inline-block;max-width:calc(150*var(--u));padding:0 calc(8*var(--u));border-radius:var(--d-r-chip);font-size:calc(12*var(--u));font-weight:600;line-height:calc(18*var(--u));background:var(--pg);color:var(--pt);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pt) 32%,transparent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbadge{flex:none;display:inline-grid;place-items:center;width:var(--s,calc(32*var(--u)));height:var(--s,calc(32*var(--u)));border-radius:var(--space-corner);background:var(--sa,var(--d-accent));color:#fff;font-weight:700;font-size:round(calc(var(--s,32px) * .4),1px)}
.sbadge[data-pic],.spot .pi[data-pic],.sfan i[data-pic]{background:var(--pic) center/cover;color:transparent}
.rrow .dot[data-pic],.prow .dot[data-pic],.pdot[data-pic]{width:calc(20*var(--u));height:calc(20*var(--u));margin:0;border-radius:50%;background:var(--pic) center/cover}
.chip-p[data-pic]::before{content:"";display:inline-block;width:calc(14*var(--u));height:calc(14*var(--u));margin:0 calc(4*var(--u)) 0 calc(-4*var(--u));border-radius:50%;vertical-align:calc(-3*var(--u));background:var(--pic) center/cover}
.sbadge,.spot .pi,.sfan i{position:relative;line-height:1;letter-spacing:0;white-space:nowrap}
.sbadge::after,.sfan i::after{content:"";position:absolute;inset:0;border:1px solid var(--d-edge);border-radius:inherit;pointer-events:none}
.ml{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:currentColor;text-rendering:geometricPrecision;pointer-events:none}
${FAN_CSS(EASE)}
.pill{flex:none;display:inline-block;min-width:calc(22*var(--u));text-align:center;padding:0 calc(7*var(--u));border-radius:var(--d-r-chip);font-size:calc(12*var(--u));font-weight:600;line-height:calc(22*var(--u));background:color-mix(in srgb,var(--d-soft) 13%,transparent);color:var(--d-soft);font-variant-numeric:tabular-nums}
.pill.warn{background:color-mix(in srgb,var(--d-warn) 16%,transparent);color:var(--d-warn)}
.pill.bad{background:color-mix(in srgb,var(--d-bad) 15%,transparent);color:var(--d-bad)}
.pill.filled{background:var(--d-accent);color:var(--d-on-accent)}
.p99-tick.spacer-m{visibility:hidden}
.who{display:inline-flex;align-items:center;gap:calc(var(--a,calc(24*var(--u)))*.3);min-width:0;max-width:100%}
.who b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who.quiet b{color:var(--d-soft)}
.who.nobody b{color:var(--d-faint);font-weight:400}
.av{flex:none;position:relative;display:inline-block;width:var(--a,calc(24*var(--u)));height:var(--a,calc(24*var(--u)));border-radius:50%;overflow:hidden;background:var(--d-raised) center/cover no-repeat}
.av>svg{position:absolute;inset:0;width:100%;height:100%}
.av.none{background:none;border:1.5px solid var(--d-faint)}
.spark{flex:none;display:inline-flex;width:calc(13*var(--u));height:calc(13*var(--u));color:var(--d-ink)}
.spark svg{width:100%;height:100%}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:calc(6*var(--u));min-height:var(--ctl);height:var(--ctl);padding:0 calc(12*var(--u));font-size:calc(13*var(--u));border-radius:var(--d-r-control);border:1px solid var(--d-hair);background:var(--d-raised);font-weight:600;white-space:nowrap;text-decoration:none;transition:background-color .14s ${EASE}}
a.btn{color:var(--d-ink)}
.btn:hover{background:var(--d-lifted)}
.btn.primary{height:var(--tap);min-height:var(--tap);padding:0 calc(14*var(--u));background:var(--d-accent);color:var(--d-on-accent);border-color:transparent}
.btn.primary:hover{background:var(--d-accent-hover)}
.btn.primary:active{background:var(--d-accent-press)}
.btn.ghost{background:transparent;border-color:transparent;color:var(--d-soft)}
.btn.ghost:hover{background:var(--d-raised)}
.btn.icon{width:var(--ctl);height:var(--ctl);min-width:var(--ctl);padding:0}
.btn.icon .i{width:calc(16*var(--u))!important;height:calc(16*var(--u))!important}
.btn.small{min-height:calc(28*var(--u));height:calc(28*var(--u));padding:0 calc(10*var(--u));font-size:calc(12*var(--u))}
.field{height:var(--tap);border-radius:var(--d-r-control);border:1px solid var(--d-edge);background:var(--d-panel);padding:0 calc(12*var(--u));outline:none;min-width:0;width:100%}
.field:focus{border-color:var(--d-accent);background:color-mix(in srgb,var(--d-accent) 5%,var(--d-panel))}
.field[aria-invalid=true]{border-color:var(--d-bad)}
.field.search{padding-left:calc(34*var(--u))}
@media (pointer:coarse){.field{height:var(--touch)}}
input[type=search]::-webkit-search-cancel-button{-webkit-appearance:none}
.chip{position:relative;display:inline-flex;align-items:center;gap:calc(5*var(--u));height:calc(28*var(--u));min-width:calc(28*var(--u));padding:0 calc(11*var(--u));font-size:calc(13*var(--u));line-height:1;border-radius:var(--d-r-chip);border:1px solid var(--d-hair);background:transparent;color:var(--d-soft);white-space:nowrap;flex:none;transition:background-color .14s ${EASE},color .14s ${EASE}}
.chip:hover{background:var(--d-raised)}
.chip[aria-pressed=true],.chip.on{background:color-mix(in srgb,var(--d-accent) 13%,transparent);border-color:color-mix(in srgb,var(--d-accent) 50%,transparent);color:var(--d-accent);font-weight:600}
.chip small{color:inherit;opacity:.85;font-size:calc(12*var(--u));font-variant-numeric:tabular-nums}
.seg{display:flex;box-sizing:border-box;padding:calc(2*var(--u));border-radius:var(--d-r-control);background:var(--d-raised);height:var(--ctl);min-height:0}
.seg button{flex:1;border:0;border-radius:var(--d-r-chip);background:transparent;color:var(--d-soft);padding:0 calc(10*var(--u));display:inline-flex;align-items:center;justify-content:center;gap:calc(6*var(--u));white-space:nowrap;min-height:0;height:calc(24*var(--u));font-size:calc(13*var(--u))}
.seg button[aria-pressed=true]{background:var(--d-accent);color:var(--d-on-accent);font-weight:600}
.livebox{flex:none;display:inline-flex;align-items:center;gap:calc(6*var(--u));margin:0 calc(4*var(--u))}
.p99-live{flex:none;display:inline-flex;align-items:center;gap:calc(7*var(--u));width:auto;height:auto;border-radius:0;background:none;color:var(--d-soft);font-size:calc(12*var(--u));font-weight:600;white-space:nowrap;cursor:default;user-select:none;-webkit-user-select:none}
.p99-live .ldot{flex:none;width:calc(8*var(--u));height:calc(8*var(--u));border-radius:50%;background:var(--d-faint);transition:background-color .2s ${EASE},box-shadow .2s ${EASE}}
.p99-live[data-state=live] .ldot{background:var(--d-good);box-shadow:0 0 0 3px color-mix(in srgb,var(--d-good) 22%,transparent)}
.p99-live[data-state=connecting] .ldot,.p99-live[data-state=reconnecting] .ldot{background:var(--d-warn)}
.btn.live-retry{height:calc(24*var(--u));min-height:calc(24*var(--u));padding:0 calc(8*var(--u));font-size:calc(12*var(--u));font-weight:600;color:var(--d-soft);position:relative}
.btn.live-retry[hidden]{display:none}
.p99-drag-grip{flex:none;display:grid;place-items:center;width:calc(24*var(--u));align-self:stretch;color:var(--d-faint);cursor:grab;touch-action:none}
.p99-drag-grip:hover{color:var(--d-soft)}
.p99-board[data-cls=wide] .frame{overflow:hidden}
.main{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.content{position:relative;flex:1;min-height:0}
.p99-board,.over{--ddh:calc(28*var(--u));--ddh-touch:calc(28*var(--u))}
.page{position:absolute;inset:0;overflow-y:auto;padding:calc(24*var(--u));scrollbar-width:thin}
.page .inner{max-width:calc(780*var(--u));margin:0 auto;display:flex;flex-direction:column}
.page .inner.slim{max-width:calc(640*var(--u))}
.page .inner.full{max-width:none}
.toast.undo .btn{height:var(--ctl);min-height:var(--ctl);color:inherit}
.actions .btn:not(.icon):not(.small){height:var(--tap);min-height:var(--tap)}
.wb{display:block;flex:none;width:var(--ww);height:var(--wt)}
.wb.wd{border-radius:50%}
.blank{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:calc(12*var(--u));color:var(--d-faint);text-align:center;padding:calc(24*var(--u))}
.notes{position:absolute;left:50%;bottom:calc(24*var(--u) + var(--sb));transform:translateX(-50%);z-index:40;display:flex;flex-direction:column;gap:calc(8*var(--u));align-items:center;pointer-events:none;width:min(560*var(--u),calc(100% - 32*var(--u)))}
.toast{pointer-events:auto;margin:0;padding:calc(10*var(--u)) calc(14*var(--u));border-radius:var(--d-r-card);background:var(--d-toast);color:var(--d-on-toast);box-shadow:0 8px 28px var(--d-shadow);font-size:calc(13*var(--u));line-height:1.35;display:flex;align-items:center;gap:calc(10*var(--u));animation:toast-in .18s ${EASE};transition:opacity .2s ${EASE},transform .2s ${EASE}}
.toast.out{opacity:0;transform:translateY(calc(6*var(--u)))}
.toast.bad{background:var(--d-danger);color:var(--d-on-danger)}
.toast.warn{background:var(--d-warn);color:var(--d-panel)}
.toast,.away,.blank p{white-space:pre-line}
.toast.ask .btn{height:var(--ctl);min-height:var(--ctl)}
@keyframes toast-in{from{opacity:0;transform:translateY(calc(6*var(--u)))}}
.btn.danger{color:var(--d-bad)}
.btn.small.danger:hover{background:color-mix(in srgb,var(--d-bad) 12%,transparent)}
@container p99 (max-width:49.9984em){
  .page{padding:0 0 calc(24*var(--u))}
  .notes{bottom:calc(58*var(--u) + var(--sb) + 16*var(--u))}
}
`;

export const SHAPES_CSS = `${shapeCss(PILLS, ROUNDS, "", { chips: CHIPS, icons: ICONS })}${squareCss(SQUARES)}
${selectCss(["select"], "", "var(--d-edge)")}`;

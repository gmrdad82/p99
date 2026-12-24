import look, { APP_DOWNLOAD, colourOf, deepFocus, dueShown, joinNames, typing, watchFields } from "/_p99/look.js?v=__P99_VERSION__";
import { chipLetters, initialsNode, initialsOf, marbleNode, picture, seedOf } from "/_p99/avatar.js?v=__P99_VERSION__";
import { CHAIN_SVG, FAN_CSS, composed, markDisc, FAN_OPEN_MS, RAIL_FOLD_SVG, RAIL_OPEN_SVG, spaceFan, squareCss, dayOf, doneAt, dropdown, dropStyle, glyph, lookRadios, selectCss, shapeCss, sortable, laneOrder, numOf, overOf, periodFrom, pressing, shortNum, tintOf as tintFor, watchBack, len, motion, onUnit, scrolling, unit } from "/_p99/sheet.js?v=__P99_VERSION__";
import { tips } from "/_p99/tip.js?v=__P99_VERSION__";
import { agentFor, agentOf, agentSvg } from "/_p99/agents.js?v=__P99_VERSION__";

const SAID = look.words;
const EASE = "cubic-bezier(.22,.61,.36,1)";
const WIDE = 1200, MEDIUM = 700;
const DONE_PAGE = 50;
const LIVE_QUIET = 600;
const HOLD_MS = 380;
const LIFT_MS = 220;
const MORPH_MS = 200;
const PICK_MS = 700;
const DWELL_MS = 450;
const EDGE = 16;
const SIDE = 36;
const MOVE_KEYS = 25;
const NEAR_MS = 12000;
const GHOST = "johndoe";
const KINDS = ["bug", "feature", "improvement", "question", "task", "video"];
const KIND_NAME = { bug: "Bug", feature: "Feature", improvement: "Improvement", question: "Question", task: "Task", video: "Video" };
const KIND_LETTER = { bug: "B", feature: "F", improvement: "I", question: "Q", task: "T", video: "V" };
const KIND_TINT = Object.fromEntries(KINDS.map((k, i) => [k, "light-dark(" + look.kinds[i] + "," + look.kindsDark[i] + ")"]));
const KIND_SAID = { bug: "bugs", feature: "features", improvement: "improvements", question: "questions", task: "tasks", video: "videos" };
const KIND_HEARD = Object.fromEntries(Object.entries(KIND_SAID).flatMap(([k, w]) => [[w, k], [k, k]]).concat([["ideas", "feature"], ["idea", "feature"]]));
const MARKS = ["all", "check", "cross", "none"];
const SPANS = ["week", "month", "year"];
const LANE_RGB = [[0.45, 0.47, 0.52], [0.29, 0.27, 0.84], [0.8, 0.5, 0.0], [0.55, 0.3, 0.88], [0.0, 0.55, 0.52], [0.12, 0.54, 0.36]];
const rgbOf = (c, lift) => "rgb(" + c.map((x) => Math.round((x + (1 - x) * lift) * 255)).join(" ") + ")";
function laneInk(i) { const c = LANE_RGB[Math.min(Math.max(i, 0), LANE_RGB.length - 1)]; return "light-dark(" + rgbOf(c, 0) + "," + rgbOf(c, 0.3) + ")"; }
const LANE_SAID = Object.fromEntries(look.lanes.words.map((w, i) => [w, look.lanes.verbs[i].toLowerCase()]));
const LANE_HEARD = Object.fromEntries(look.lanes.words.map((w, i) => [look.lanes.verbs[i].toLowerCase(), w]).concat(look.lanes.words.map((w) => [w, w])));
const TOOLS = ["manage", "assign", "reply", "order", "attach", "replay"];
const ASKED = "p99:notice-asked";
const DUE_TOLD = "p99:due-told";
const REACT_QUIET = 2500;
const WORDS = {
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
  no_one: "No one",
  no_cards: "No cards",
  open_n: "{n} open",
  of_space: "{name} · {n} open · {b}",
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
  notice_ask: "{what}. Get a notice when someone mentions you, replies to you, reacts to your comment or a card comes due while P99 is open?",
  mention_ask: "{who} mentioned you on {key}. Get a notice when someone mentions you while P99 is open?",
  mentioned: "{who} mentioned you on {key}",
  replied: "{who} replied to you on {key}",
  reacted: "{who} reacted {emoji} to your comment on {key}",
  due_today: "{key} is due today",
  due_tomorrow: "{key} is due tomorrow",
  due_over: "{key} is overdue",
  due_many: "{n} cards are due by tomorrow",
  someone: "Someone",
  people_in: "People in {name}",
  people: "People",
  spaces: "Spaces",
  sign_out: "Sign out",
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
  clear_search: "Clear search",
  close_search: "Close the search",
  move_to: "Move {key} to",
  here: "here",
  card_menu: "Actions for {key}",
  working_on_it: "working on it",
  waiting_on: "waiting on @{who}",
  move_lane: "Move to another lane…",
  check: "Worked",
  cross: "Did not work",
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
  conns_none_yours: "You are not connected through {claude} or ChatGPT.",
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
  mark_tip_cross: "Cards that did not work",
  mark_tip_none: "Unmarked cards",
  showing_who: "Cards of @{who}",
  clear_who: "Show everyone's cards",
  all_kinds: "All kinds",
  mark_filter: "Mark",
  mark_checked: "Worked",
  mark_crossed: "Did not work",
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
  moon: '<path d="M16.5 12.5A7 7 0 0 1 7.5 3.5a7 7 0 1 0 9 9z"/>',
  more: '<circle cx="4.5" cy="10" r="1.3"/><circle cx="10" cy="10" r="1.3"/><circle cx="15.5" cy="10" r="1.3"/>',
  fold: '<path d="M4 7l6 6 6-6"/>',
  people: '<circle cx="7.5" cy="6.5" r="3"/><path d="M2 17a5.5 5 0 0 1 11 0"/><path d="M13 3.8a3 3 0 0 1 0 5.4M15 12.3a5.5 5 0 0 1 3 4.7"/>',
  eye: '<path d="M1.8 10S4.8 4.5 10 4.5 18.2 10 18.2 10 15.2 15.5 10 15.5 1.8 10 1.8 10z"/><circle cx="10" cy="10" r="2.6"/>',
  pin: '<path d="M7.5 2.5h5M8.5 2.5v4.5L5.5 10.5h9L11.5 7V2.5M10 10.5V17.5"/>',
  unpin: '<path d="M7.5 2.5h5M8.5 2.5v4.5L5.5 10.5h9L11.5 7V2.5M10 10.5V17.5M3 3l14 14"/>',
  tick: '<path d="M4.5 10.5l3.5 3.5 7.5-8"/>',
  cross: '<path d="M5.5 5.5l9 9M14.5 5.5l-9 9"/>',
  ring: '<circle cx="10" cy="10" r="6"/>',
  lanes: '<path d="M3 6h10M10 3l3 3-3 3M17 14H7M10 11l-3 3 3 3"/>',
  link: CHAIN_SVG,
  rail_fold: RAIL_FOLD_SVG,
  rail_open: RAIL_OPEN_SVG,
};

const B = {
  ctx: null, root: null, el: null, open: false, data: null, seq: 0, need: DONE_PAGE, ws: null, folk: new Map(), folkSig: "", pics: new Map(),
  view: "board", kind: "", mark: "", who: "", q: "", lane: "", page: 0, marks: {}, span: "week", drawer: false, picked: new Set(),
  conns: new Map(), connsOf: "", connsMine: null, choosing: "", ending: "", how: "",
  cls: "wide", drag: null, over: null, reload: 0, frame: 0, heard: null, reacts: null, seen: {}, fans: {}, today: null, cursor: 0, scrolls: null, drawn: "", seenAt: {},
};

const dark = matchMedia("(prefers-color-scheme: dark)");
const coarse = matchMedia("(pointer: coarse)");

function t(key, args) {
  const words = (B.ctx && B.ctx.me && B.ctx.me.strings) || {};
  const v = key in words ? words[key] : WORDS[key];
  if (typeof v !== "string") return key;
  return v.replace(/\{([a-z]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

function h(tag, attrs, ...kids) {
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

function icon(name, size = 20) {
  const s = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  s.setAttribute("viewBox", "0 0 20 20");
  s.setAttribute("class", "i");
  s.setAttribute("aria-hidden", "true");
  s.style.width = s.style.height = len(size);
  s.innerHTML = ICON[name];
  return s;
}

function spark(by) {
  const said = agentFor(by && by.via, (by && (by.username || by.name)) || t("agent_someone"));
  return h("span", { class: "spark", role: "img", "aria-label": said, title: said, "data-agent": agentOf(by && by.via).id, html: agentSvg(by && by.via) });
}

function idOf(c) { return c.space ? c.space + "/" + c.key : c.key; }
function shownKey(id) { return String(id).split("/").pop(); }
function norm(w) { return String(w || "").toLowerCase().replace(/[\s_]+/g, "-"); }
function lanes() { return (B.data && B.data.board && B.data.board.lanes) || []; }
function laneAt(c) {
  const list = lanes();
  const s = norm(c.status);
  let at = list.findIndex((l) => norm(l.word) === s);
  if (at < 0) at = list.findIndex((l) => norm(l.label) === norm(c.label));
  return at;
}
function laneOfWord(w) {
  const n = norm(w);
  return lanes().find((l) => norm(l.word) === n || norm(l.label) === n) || null;
}
function closes(l) { return !!(l && (l.closes || norm(l.word) === "done")); }
function markable(l) { return !!l && (norm(l.word) === "validating" || closes(l)); }
function kindOf(c) { const k = String(c.kind || "").toLowerCase(); return k === "idea" ? "feature" : KINDS.includes(k) ? k : "task"; }
function mine() { const me = B.ctx && B.ctx.me; return !!me && (me.role ? me.role !== "viewer" : true); }
function addPlaces() {
  if (typeof B.ctx.addProject !== "function") return [];
  const may = (role) => role === "owner" || role === "editor";
  const w = spacesNow();
  if (!w) {
    const me = B.ctx.me;
    return me && may(me.role || (me.manager ? "owner" : "editor")) && me.whole !== false ? [{ handle: "", name: "" }] : [];
  }
  return w.spaces.filter((s) => s.joined && may(s.role) && s.whole !== false && (!w.pick || s.handle === w.pick));
}
function adds() { return addPlaces().length > 0; }
function cls() { return B.cls; }
function narrow() { return B.cls === "narrow"; }
function spacesNow() { return (B.ctx && typeof B.ctx.where === "function" && B.ctx.where()) || null; }
function mixed() {
  const w = spacesNow();
  if (!w) return false;
  return !w.pick && w.spaces.filter((s) => s.joined).length > 1;
}

function projectColour(name, space) {
  if (!name) return "var(--d-soft)";
  return (B.ctx && B.ctx.projectTint && B.ctx.projectTint(name, space)) || tintFor(name, look.projects);
}
function spaceColour(handle) {
  if (B.ctx && typeof B.ctx.spaceTint === "function") { const c = B.ctx.spaceTint(handle); if (c) return c; }
  return colourOf(handle || "");
}
function spaceEdge(handle) {
  return "color-mix(in srgb," + spaceColour(handle) + " " + Math.round(look.sizes.space_edge * 100) + "%,var(--d-hair))";
}
function initialsOfName(name) {
  const w = String(name || "").split(/[\s\-_.'’]+/).filter(Boolean);
  if (!w.length) return "?";
  return (w.length > 1 ? [...w[0]][0] + [...w[1]][0] : [...w[0]].slice(0, 2).join("")).toUpperCase();
}

function ago(iso) {
  const at = Date.parse(iso || "");
  if (!at) return "";
  const s = Math.max(0, (clock() - at) / 1000);
  if (s < 60) return "now";
  if (s < 3600) return Math.floor(s / 60) + "m";
  if (s < 86400) return Math.floor(s / 3600) + "h";
  if (s < 86400 * 7) return Math.floor(s / 86400) + "d";
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
function clock() { return B.ctx && typeof B.ctx.now === "function" ? B.ctx.now() : Date.now(); }

const FOLD_KEYS = { forgotten: "p99:forgotten", archived: "p99:archived", spaces: "p99:forgotten-spaces" };
function foldKey(k) { return FOLD_KEYS[k] || "p99:fold:" + k; }
function readFolds() {
  return new Proxy({}, { get: (x, k) => { try { return localStorage.getItem(foldKey(String(k))) === "open"; } catch (e) { return false; } } });
}
function setFold(k, open) {
  try { if (open) localStorage.setItem(foldKey(k), "open"); else localStorage.removeItem(foldKey(k)); } catch (x) {}
}

const RAIL_KEY = "p99:rail";
function railFolded() {
  try { return localStorage.getItem(RAIL_KEY) === "folded"; } catch (e) { return false; }
}
function foldRail(focus) {
  if (cls() !== "wide") return false;
  const on = !railFolded();
  try { if (on) localStorage.setItem(RAIL_KEY, "folded"); else localStorage.removeItem(RAIL_KEY); } catch (e) {}
  B.el.setAttribute("data-fold-ease", "");
  markFold();
  paint();
  if (focus) requestAnimationFrame(() => { const b = B.root.querySelector(on ? ".irail .unfold-rail" : ".rail .fold-rail"); if (b) b.focus({ preventScroll: true }); });
  return true;
}
function markFold() {
  if (!B.el) return;
  const on = railFolded();
  B.el.toggleAttribute("data-fold", on);
  const wide = cls() === "wide";
  B.rail.inert = wide && on;
  B.irail.inert = wide && !on;
}

function person(p) { return typeof p === "string" ? { username: p } : p || null; }
function folkKey(p) { return (p.space ? p.space + "/" : "") + p.username; }
function known(p) {
  const x = person(p);
  if (!x || !x.username) return x || {};
  return B.folk.get(folkKey(x)) || [...B.folk.values()].find((f) => f.username === x.username) || x;
}
function real(p) { return !!p && !!p.username && p.username !== GHOST; }

function disc(p, size) {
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

function who(p, size = 24, o = {}) {
  const k = known(p);
  const shown = real(k);
  const name = shown ? k.username : t("no_one");
  const full = shown && k.name && k.name !== k.username ? k.name : "";
  const tip = full ? full + " · @" + k.username : shown ? "@" + k.username : name;
  const e = h("span", { class: "who" + (o.quiet ? " quiet" : "") + (shown ? "" : " nobody"), style: { "--a": len(size) }, title: o.bare ? tip : full ? tip : null, role: o.bare ? "img" : null, "aria-label": o.bare ? tip : null, "data-user": shown ? k.username : null },
    o.agent && shown ? composed(disc(k, size), agentFor(p.via, k.name || k.username), agentOf(p.via).id, agentSvg(p.via)) : disc(k, size), o.bare ? null : h("b", { text: name }));
  return e;
}

function kindDot(c) {
  const k = kindOf(c);
  return h("span", { class: "kind k-" + k, style: { "--k": KIND_TINT[k] }, title: KIND_NAME[k], text: KIND_LETTER[k] });
}
function markDot(m) {
  if (m !== "check" && m !== "cross") return null;
  return markDisc(m, m === "check" ? t("check") : t("cross"));
}
function markGlyph(m) {
  if (m === "none") return markDisc("");
  return m ? markDot(m) : h("span", { class: "p99-tick spacer-m", "aria-hidden": "true" });
}
const MARK_FILTER = [["check", "mark_checked"], ["cross", "mark_crossed"], ["none", "mark_unmarked"]];
function projectChip(c, long) {
  if (!c.project) return null;
  return h("span", { class: "chip-p", style: { "--pi": projectColour(c.project, c.space) }, title: c.project, text: long ? c.project : shortName(c.project) });
}
function shortName(n) { return [...String(n)].length > 16 ? [...String(n)].slice(0, 15).join("") + "…" : String(n); }
function spaceBadge(handle, name, size = 18, bare = false) {
  return h("span", { class: "sbadge", style: { "--sa": spaceColour(handle), "--s": len(size) }, title: name || handle }, bare ? null : chipLetters(initialsOfName(name || handle)));
}
function duePill(c) {
  if (!c.due) return null;
  const l = lanes()[laneAt(c)];
  const d = dueShown(c.due, false, !closes(l), B.today, c.due_from || null);
  if (!d) return null;
  return h("span", { class: "pill p99-card-due" + (d.tone === "late" ? " bad" : d.tone === "soon" ? " warn" : ""), title: d.long, text: d.word === "today" || d.word === "tomorrow" || d.word === "overdue" ? d.word[0].toUpperCase() + d.word.slice(1) : d.word });
}

function awaitsMark(c) {
  const l = lanes()[laneAt(c)];
  return !!l && norm(l.word) === "validating" && c.mark !== "check" && c.mark !== "cross";
}

function waitsOf(c) {
  if (c.seen && !c.pinned) return "";
  if (c.ask != null) return "ask";
  const l = lanes()[laneAt(c)];
  if (closes(l)) return c.pinned ? "pinned" : "";
  if (c.mention) return "mention";
  if (c.dueSoon) return "due";
  if (awaitsMark(c)) return "check";
  return c.pinned ? "pinned" : "";
}

function inSpace(c) {
  const w = spacesNow();
  return !w || !w.pick || c.space === w.pick;
}
function kept(c) { return typeof B.ctx.keep !== "function" || !!B.ctx.keep(c); }

function filtered(c) {
  if (!kept(c)) return false;
  if (B.kind && kindOf(c) !== B.kind) return false;
  if (B.mark && (B.mark === "none" ? c.mark === "check" || c.mark === "cross" : c.mark !== B.mark)) return false;
  if (B.who) {
    const a = person(c.assignee);
    if (!a || String(a.username).toLowerCase() !== B.who) return false;
  }
  return true;
}

function laneCards(i) {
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

function openCount(pred) {
  let n = 0;
  for (const c of B.data ? B.data.cards : []) {
    const l = lanes()[laneAt(c)];
    if (!closes(l) && pred(c)) n++;
  }
  return n;
}

function waitingCards() {
  return (B.data ? B.data.cards : []).filter((c) => inSpace(c) && waitsOf(c) && !archivedCard(c));
}
function archivedCard(c) {
  const s = B.ctx.strip && B.strip;
  return !!(s && s.archived && s.archived.some((p) => p.name === (c.space + "/" + c.project) || p.name === c.project) && !(s.now && (s.now === c.space + "/" + c.project || s.now === c.project)));
}

function openedId() {
  if (!B.drawer) return "";
  const m = /^\/([a-z0-9][a-z0-9-]{0,62})\/([A-Za-z]{1,10}-\d{1,15})\/?$/.exec(location.pathname);
  if (m) return m[1] + "/" + m[2].toUpperCase();
  const k = /^\/(?:_p99\/?)?([A-Za-z]{1,10}-\d{1,15})\/?$/.exec(location.pathname);
  return k ? k[1].toUpperCase() : B.opened || "";
}

export function open(ctx) {
  if (B.el && B.root !== ctx.root) { hang(); B.el = null; B.open = false; B.data = null; }
  B.ctx = ctx;
  if (!B.el) build(ctx.root);
  if (!B.open) show();
  folks();
  return load();
}

export function close() {
  if (!B.open) return;
  B.open = false;
  endDrag(true);
  shutOver();
  hang();
  if (B.el) B.el.classList.remove("is-open");
  if (B.ctx && B.ctx.closed) B.ctx.closed();
}

const enc = (v) => encodeURIComponent(v).replace(/%2F/gi, "/").replace(/%3A/gi, ":").replace(/%40/g, "@").replace(/%2C/gi, ",").replace(/%20/g, "+");

function viewParams() {
  const out = [];
  if (B.lane && LANE_SAID[B.lane]) out.push(["lane", LANE_SAID[B.lane]]);
  if (B.view === "waiting") out.push(["pick", "waiting"]);
  else if (B.who) out.push(["pick", "@" + B.who]);
  else if (B.kind) out.push(["pick", KIND_SAID[B.kind]]);
  if (B.mark && B.view === "board") out.push(["mark", B.mark]);
  if (B.view === "me") out.push(["view", "me"]);
  if (B.view === "search") out.push(["q", B.q || ""]);
  return out;
}

export function search(project) {
  const parts = (project ? [["project", project]] : []).concat(viewParams());
  return parts.length ? "?" + parts.map(([k, v]) => k + "=" + enc(v)).join("&") : "";
}

export function setView(params) {
  const get = (k) => (params && typeof params.get === "function" ? params.get(k) : null);
  const lane = LANE_HEARD[String(get("lane") || "").toLowerCase()] || "";
  const pick = String(get("pick") || "").trim();
  const q = get("q");
  const was = [B.view, B.kind, B.mark, B.who, B.q, B.lane].join("\u0000");
  B.lane = lane || (narrow() ? B.lane : "");
  B.kind = "";
  B.mark = get("mark") === "check" || get("mark") === "cross" ? get("mark") : "";
  B.who = "";
  B.view = "board";
  if (pick.toLowerCase() === "waiting" || pick.toLowerCase().startsWith("waiting:") || pick.toLowerCase() === "wait") B.view = "waiting";
  else if (pick[0] === "@" && pick.length > 1) B.who = pick.slice(1).toLowerCase();
  else if (KIND_HEARD[pick.toLowerCase()]) B.kind = KIND_HEARD[pick.toLowerCase()];
  if (get("view") === "me") B.view = "me";
  if (q !== null && q !== undefined) { B.view = "search"; B.q = q; } else if (B.view === "search") B.view = "board";
  if (B.view !== "search") B.q = "";
  for (const f of [B.find, B.find2]) if (f && f.value !== B.q && (B.view !== "search" || B.root.activeElement !== f)) f.value = B.q;
  if (was !== [B.view, B.kind, B.mark, B.who, B.q, B.lane].join("\u0000") && B.data && B.open) { paint(); if (B.view === "search") hunt(); }
}

function noteView(push, into) {
  if (B.view !== "search" && B.q) B.q = B.find.value = B.find2.value = "";
  if (B.ctx && typeof B.ctx.viewed === "function") B.ctx.viewed(!!push, null, !!into);
}

function leaveView() {
  if (typeof B.ctx.retreat !== "function" || !B.ctx.retreat()) go("board");
}

export function scroll(at) {
  if (!at || !B.lanesEl) return;
  requestAnimationFrame(() => { B.lanesEl.scrollLeft = at.x || 0; });
}

export function drawer(on) {
  B.drawer = !!on;
  if (!on) B.opened = "";
  if (B.el) B.el.toggleAttribute("data-drawer", B.drawer);
  markOpen();
}

function markOpen() {
  if (!B.el) return;
  const id = openedId();
  for (const e of B.root.querySelectorAll(".p99-card[aria-current=true]")) if (e.dataset.id !== id) e.setAttribute("aria-current", "false");
  if (!id) return void (B.marked = "");
  const e = B.root.querySelector(`.p99-card[data-id="${qs(id)}"]`);
  if (!e) return;
  e.setAttribute("aria-current", "true");
  if (narrow() || B.marked === id) return;
  B.marked = id;
  const list = e.closest(".p99-cards");
  if (list) {
    const r = e.getBoundingClientRect(), b = list.getBoundingClientRect();
    if (r.top < b.top || r.bottom > b.bottom) e.scrollIntoView({ block: "nearest" });
  }
}

export function repaint() { if (B.data && B.open) paint(); }
export function reload() { if (B.open) return load(); }

export function fuzzy(query, text) {
  const q = String(query || "").toLowerCase().trim();
  if (!q) return true;
  const s = String(text || "").toLowerCase();
  if (s.includes(q)) return true;
  let at = 0;
  for (const ch of q) {
    at = s.indexOf(ch, at);
    if (at < 0) return false;
    at++;
  }
  return true;
}

function build(root) {
  B.root = root;
  watchFields(root);
  tips(root);
  const style = new CSSStyleSheet();
  style.replaceSync(CSS);
  root.adoptedStyleSheets = root.adoptedStyleSheets.concat([style]);
  dropStyle(root);
  B.find = h("input", { type: "search", name: "p99-find", class: "field search", placeholder: t("search_cards"), "aria-label": t("search_cards"), autocomplete: "off", spellcheck: "false", enterkeyhint: "search", oninput: typed, onkeydown: findKeys });
  B.find2 = h("input", { type: "search", name: "p99-find-n", class: "field search", placeholder: t("search_cards"), "aria-label": t("search_cards"), autocomplete: "off", spellcheck: "false", enterkeyhint: "search", oninput: typed, onkeydown: findKeys });
  B.find.value = B.find2.value = B.q || "";
  B.findBox = h("label", { class: "searchwrap p99-find" }, h("span", { class: "faint lead" }, icon("search", 18)), B.find);
  B.findPage = null;
  B.live = h("span", { class: "p99-live", role: "status", "data-state": "off", "data-tip-side": "left", "data-tip": t("offline_tip") }, h("span", { class: "ldot", "aria-hidden": "true" }), h("span", { class: "lword", text: t("offline_live") }));
  B.retry = h("button", { type: "button", class: "btn ghost live-retry", hidden: true, title: t("retry_live"), onclick: () => { hang(); listen(); } }, t("retry"));
  B.liveBox = h("span", { class: "livebox" }, B.live, B.retry);
  B.rail = h("aside", { class: "rail", "aria-label": t("projects") });
  B.irail = h("nav", { class: "irail", "aria-label": t("projects") });
  B.top = h("header", { class: "top" });
  B.ntitle = h("header", { class: "ntitle" });
  B.content = h("section", { class: "content" });
  B.tabs = h("nav", { class: "tabs", "aria-label": t("board") });
  B.fab = h("button", { type: "button", class: "fab p99-board-new", "aria-label": t("new_card"), title: t("new_card"), onclick: (e) => addCard(e.currentTarget) }, icon("plus", 26));
  B.say = h("p", { class: "sr", role: "status", "aria-live": "polite" });
  B.notes = h("div", { class: "notes", "aria-live": "polite" });
  B.pickbar = h("div", { class: "pickbar", hidden: true });
  B.main = h("main", { class: "main" }, B.top, B.ntitle, B.content, B.pickbar, B.tabs, B.fab);
  B.frame = h("div", { class: "frame" }, B.rail, B.irail, B.main);
  B.el = h("div", { class: "p99-board is-page", role: "region", "aria-label": t("board"), tabindex: "-1" }, B.frame, B.notes, B.say);
  root.append(B.el);
  new ResizeObserver(sized).observe(B.el);
  onUnit(() => {
    if (!B.el) return;
    sized();
    repaint();
  });
  sized();
  markFold();
  B.el.addEventListener("pointerdown", (e) => { B.swallow = false; B.held = false; B.downAt = e.pointerType === "mouse" ? 0 : e.timeStamp; press(e); });
  B.el.addEventListener("click", tap);
  B.el.addEventListener("contextmenu", (e) => { if ((B.drag && B.drag.touch) || B.held) e.preventDefault(); });
  B.el.addEventListener("keydown", tileKeys);
  B.el.addEventListener("touchstart", edgeStart, { passive: true });
  B.el.addEventListener("touchmove", edgeMove, { passive: false });
  if (!build.wired) {
    build.wired = true;
    addEventListener("keydown", hotkeys);
    addEventListener("touchstart", (e) => { B.touching = e.touches.length; }, { capture: true, passive: true });
    for (const k of ["touchend", "touchcancel"]) addEventListener(k, (e) => { B.touching = e.touches.length; if (!B.touching) flush(); }, { capture: true, passive: true });
    addEventListener("popstate", () => { shutOver(); queueMicrotask(markOpen); });
    dark.addEventListener("change", () => repaint());
    coarse.addEventListener("change", () => repaint());
    addEventListener("storage", (e) => { if (!e.key || e.key === "p99:look" || e.key === "p99:font" || e.key === "p99:code-font") repaint(); });
    document.addEventListener("visibilitychange", () => { B.touching = 0; flush(); if (!document.hidden && B.open && B.stale) refresh(); });
    if (globalThis.visualViewport) visualViewport.addEventListener("resize", keyboardUp);
  }
}

function keyboardUp() {
  const vv = globalThis.visualViewport;
  const up = Math.max(0, innerHeight - vv.height - vv.offsetTop);
  document.documentElement.style.setProperty("--kb", Math.round(up) + "px");
}

function sized() {
  const w = (B.el.getBoundingClientRect().width || innerWidth) / unit();
  const now = w >= WIDE ? "wide" : w >= MEDIUM ? "medium" : "narrow";
  const roomy = w >= 1560;
  if (now === B.cls && B.el.dataset.cls && roomy === B.roomy) return railEdges();
  B.roomy = roomy;
  B.cls = now;
  B.el.dataset.cls = now;
  if (B.data && B.open) paint();
}

function show() {
  B.open = true;
  B.el.hidden = false;
  B.el.classList.add("is-open");
  requestAnimationFrame(() => { if (B.open && !B.root.activeElement) B.el.focus({ preventScroll: true }); setTimeout(listen, 0); });
}

function query() { return typeof B.ctx.query === "function" ? B.ctx.query() : ""; }
function path() {
  const p = new URLSearchParams(query());
  p.set("done", String(B.need || DONE_PAGE));
  return "/board?" + p;
}

function load() {
  const seq = ++B.seq;
  if (!B.data) waitingScreen();
  return B.ctx.call("GET", path()).then((d) => {
    if (seq !== B.seq || !B.open) return;
    if (!d || !d.board || !Array.isArray(d.board.lanes)) {
      if (B.ctx.painted) B.ctx.painted();
      if (!B.data) return blank(t("load_failed"), () => load());
      return note(t("load_failed"), true);
    }
    if (d.down) {
      if (B.ctx.painted) B.ctx.painted();
      B.data = null;
      return blank(d.down);
    }
    const shelf = new URLSearchParams(query()).getAll("project").length === 0 && Array.isArray(d.archived) ? new Set(d.archived) : null;
    const cards = (Array.isArray(d.cards) ? d.cards : []).filter((c) => !(shelf && c.project && shelf.has(c.project)));
    if (typeof d.today === "string") B.today = d.today;
    marked(cards, d.mentioned, d.asks, d.waits);
    pinsOf(cards, d.pins);
    seenOf(cards, d.seen);
    dueSoon(cards, d);
    const now = clock();
    for (const s of (spacesNow() || { spaces: [] }).spaces) if (s.joined && !(d.away || []).some((a) => a.space === s.handle)) B.seen[s.handle] = now;
    B.ease = !!B.data && !!B.easeNext;
    B.easeNext = false;
    B.data = { board: d.board, cards: cards.sort(laneOrder), away: Array.isArray(d.away) ? d.away : [], done: d.done || null };
    B.stale = false;
    paint();
    if (B.view === "search") hunt();
    if (B.ctx.painted) B.ctx.painted();
    if (B.ctx.shown) B.ctx.shown();
  }).catch((e) => {
    if (B.ctx.painted) B.ctx.painted();
    if (e && e.status === 401) return close();
    if (seq !== B.seq) return;
    const over = overOf(e);
    if (over) return B.data ? note(over, "warn") : blank(over, () => load(), "status");
    if (!B.data) return blank((e && e.status && e.message) || t("load_failed"), () => load());
    note((e && e.message) || t("load_failed"), true);
  });
}

function waitingScreen() {
  put(B.content, h("div", { class: "blank", role: "status", "aria-busy": "true" }, h("p", { text: t("loading") })));
}

function blank(text, retry, role = "alert") {
  put(B.content, h("div", { class: "blank", role }, h("p", { text }), retry ? h("button", { type: "button", class: "btn", text: t("retry"), onclick: retry }) : null));
}

function paint() {
  if (B.frame_q) return;
  B.frame_q = requestAnimationFrame(() => { B.frame_q = 0; paintNow(); });
}

function keepScroll() {
  const out = { lanes: B.lanesEl ? [B.lanesEl.scrollLeft, B.lanesEl.scrollTop] : null, lists: {}, page: null, tabs: null };
  for (const l of B.content.querySelectorAll(".p99-cards")) out.lists[l.dataset.word] = l.scrollTop;
  const pg = B.content.querySelector(".page");
  if (pg) out.page = [pg.dataset.view, pg.scrollTop];
  const tb = B.content.querySelector(".lanetabs");
  if (tb) out.tabs = tb.scrollLeft;
  return out;
}

function restoreScroll(k) {
  if (B.lanesEl && k.lanes) { B.lanesEl.scrollLeft = k.lanes[0]; }
  for (const l of B.content.querySelectorAll(".p99-cards")) if (l.dataset.word in k.lists) l.scrollTop = k.lists[l.dataset.word];
  const pg = B.content.querySelector(".page");
  if (pg && k.page && k.page[0] === pg.dataset.view) pg.scrollTop = k.page[1];
  const tb = B.content.querySelector(".lanetabs");
  if (tb && k.tabs != null) tb.scrollLeft = k.tabs;
}

function paintNow() {
  if (!B.data || !B.el) return;
  if ((B.drag && B.drag.up) || B.touching || B.sliding) { B.later = true; return; }
  B.strip = typeof B.ctx.strip === "function" ? B.ctx.strip(B.data.cards) : null;
  const k = keepScroll();
  const was = B.drawn;
  if (was) B.seenAt[was] = k;
  const ease = B.ease && (B.view === "board" || B.view === "waiting") && was === B.view ? before() : null;
  const wide = B.view === "board" ? lanesWas() : new Map();
  B.ease = false;
  const had = deepFocus(B.root);
  const held = had && had.closest && had.closest(".p99-card") === had ? had.dataset.id : had && B.content.contains(had) ? null : undefined;
  const inWait = had && had.closest && had.closest(".waitgrid > .p99-card");
  const seat = inWait ? { id: inWait.dataset.id, act: had.dataset.act || "", at: [...inWait.parentNode.children].indexOf(inWait) } : null;
  const kept = had && had.closest && (had.closest("[data-pick]") ? `[data-pick="${had.closest("[data-pick]").dataset.pick}"] button` : had.closest(".looks") ? ".looks [aria-checked=true]" : had.matches(".cog") ? ".cog" : "");
  const keptIn = kept ? (had.closest(".rail") ? ".rail " : ".page ") : "";
  B.el.dataset.view = B.view;
  markFold();
  B.el.toggleAttribute("data-single", !!(B.strip && B.strip.now));
  paintRail();
  paintIrail();
  paintTop();
  paintNtitle();
  if (B.view === "waiting") put(B.content, waitingPage());
  else if (B.view === "search") put(B.content, searchPage());
  else if (B.view === "me") put(B.content, mePage());
  else {
    B.sayNext = new Map();
    put(B.content, boardView());
    B.said = B.sayNext;
    B.sayNext = null;
  }
  paintTabs();
  paintPickbar();
  restoreScroll(was === B.view ? k : B.seenAt[B.view] || k);
  B.drawn = B.view;
  if (had && (had === B.find || had === B.find2)) {
    if (was === "search" && B.view !== "search") had.blur();
    else if (B.root.activeElement !== had && had.isConnected) had.focus({ preventScroll: true });
  }
  if (ease) after(ease);
  if (B.view === "board") morphLanes(wide);
  if (held) { const back = B.content.querySelector(`.p99-card[data-id="${qs(held)}"]`); if (back) back.focus({ preventScroll: true }); }
  if (seat && !had.isConnected) focusSeat(seat);
  if (kept && !had.isConnected) { const back = B.root.querySelector(keptIn + kept); if (back) back.focus({ preventScroll: true }); }
  afterPaint();
  markOpen();
}

function focusSeat(seat) {
  const cards = [...B.content.querySelectorAll(".waitgrid > .p99-card")];
  const card = cards.find((e) => e.dataset.id === seat.id);
  const to = card ? (seat.act && card.querySelector(`[data-act="${seat.act}"]`)) || card : cards[Math.min(seat.at, cards.length - 1)];
  if (to) to.focus({ preventScroll: true });
}

function rectsOf() {
  const out = new Map();
  for (const e of B.content.querySelectorAll(".p99-cards > .p99-card[data-id]")) out.set(e.dataset.id, { e, r: e.getBoundingClientRect(), word: e.parentNode.dataset.word });
  return out;
}

function shown(r, box) {
  return r.bottom > box.top && r.top < box.bottom && r.right > box.left && r.left < box.right;
}

function before() {
  const cards = rectsOf();
  if (!cards.size) return null;
  const lists = new Map();
  for (const l of B.content.querySelectorAll(".p99-cards")) {
    if (l.scrollTop <= 0) continue;
    const box = l.getBoundingClientRect();
    const seen = [];
    for (const e of l.querySelectorAll(":scope > .p99-card[data-id]")) {
      const c = cards.get(e.dataset.id);
      if (c.r.bottom > box.top && c.r.top < box.bottom) seen.push(c);
    }
    lists.set(l.dataset.word, { box, seen });
  }
  const boxes = new Map([...B.content.querySelectorAll(".p99-cards")].map((l) => [l.dataset.word, l.getBoundingClientRect()]));
  return { cards, lists, boxes };
}

function after(was) {
  for (const l of B.content.querySelectorAll(".p99-cards")) {
    const old = was.lists.get(l.dataset.word);
    if (!old) continue;
    for (const c of old.seen) {
      const e = l.querySelector(`:scope > .p99-card[data-id="${qs(c.e.dataset.id)}"]`);
      if (!e) continue;
      const shift = e.getBoundingClientRect().top - c.r.top;
      if (Math.abs(shift) > 0.5) l.scrollTop += shift;
      break;
    }
  }
  const now = rectsOf();
  const view = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
  const box = (word) => was.boxes.get(word) || view;
  for (const [id, n] of now) {
    const o = was.cards.get(id);
    if (!shown(n.r, view) && !(o && shown(o.r, box(o.word)))) continue;
    if (!o) {
      motion(n.e, [{ opacity: 0, scale: "0.94" }, { opacity: 1, scale: "1" }], { duration: 280, easing: EASE });
      continue;
    }
    const dx = o.r.left - n.r.left, dy = o.r.top - n.r.top;
    if (Math.abs(dx) + Math.abs(dy) > 0.5) motion(n.e, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], { duration: 280, easing: EASE });
  }
  for (const [id, o] of was.cards) {
    if (now.has(id)) continue;
    const b = box(o.word);
    if (o.r.top < b.top || o.r.bottom > b.bottom) continue;
    const g = o.e.cloneNode(true);
    g.classList.add("p99-leaving");
    g.classList.remove("p99-card");
    g.removeAttribute("tabindex");
    g.removeAttribute("data-id");
    g.setAttribute("aria-hidden", "true");
    Object.assign(g.style, { position: "fixed", left: "0px", top: "0px", margin: "0px", width: o.r.width + "px", height: o.r.height + "px", pointerEvents: "none", zIndex: "5", transition: "none" });
    B.el.append(g);
    const at = g.getBoundingClientRect();
    g.style.transform = `translate(${o.r.left - at.left}px, ${o.r.top - at.top}px)`;
    const done = () => g.remove();
    motion(g, [{ opacity: 1, scale: "1" }, { opacity: 0, scale: "0.94" }], { duration: 200, easing: EASE, fill: "forwards" }).finished.then(done, done);
  }
}

function afterPaint() {
  const L = B.lanesEl;
  if (!L || !L.isConnected) return;
  const hint = () => L.classList.toggle("more", L.scrollLeft + L.clientWidth < L.scrollWidth - 2);
  if (narrow()) {
    const i = [...L.children].findIndex((c) => c.dataset.word === B.lane);
    if (i >= 0 && L.clientWidth && Math.round(L.scrollLeft / L.clientWidth) !== i) L.scrollLeft = i * L.clientWidth;
    if (B.noted == null) B.noted = B.lane;
  }
  L.addEventListener("scroll", () => {
    hint();
    pagedTabs();
    if (!narrow()) return;
    B.sliding = true;
    if (!B.glide) B.glide = requestAnimationFrame(() => { B.glide = 0; glideTabs(); });
    clearTimeout(B.settle);
    B.settle = setTimeout(settleLane, 160);
  }, { passive: true });
  hint();
  pagedTabs();
  glideTabs();
}

function glideTabs() {
  const L = B.lanesEl, tb = B.content.querySelector(".lanetabs");
  if (!narrow() || !L || !tb || !L.clientWidth) return;
  const tabs = [...tb.querySelectorAll("[data-lane]")];
  if (!tabs.length) return;
  const f = Math.max(0, Math.min(tabs.length - 1, L.scrollLeft / L.clientWidth));
  const i = Math.floor(f), p = f - i, a = tabs[i], b = tabs[Math.min(tabs.length - 1, i + 1)];
  const x = a.offsetLeft + (b.offsetLeft - a.offsetLeft) * p, w = a.offsetWidth + (b.offsetWidth - a.offsetWidth) * p;
  let ink = tb.querySelector(".ink");
  if (!ink) {
    ink = h("span", { class: "ink", "aria-hidden": "true" });
    tb.prepend(ink);
    tb.setAttribute("data-ink", "");
  }
  ink.style.width = w + "px";
  ink.style.transform = "translateX(" + x + "px)";
  tb.scrollLeft = x + w / 2 - tb.clientWidth / 2;
  const word = tabs[Math.round(f)].dataset.lane;
  B.lane = word;
  for (const tab of tabs) tab.setAttribute("aria-pressed", String(tab.dataset.lane === word));
  for (const col of L.children) col.classList.toggle("cur", col.dataset.word === word);
}

function flush() {
  if (!B.later || B.touching || B.sliding || (B.drag && B.drag.up)) return;
  const L = B.lanesEl, w = L && L.clientWidth;
  if (narrow() && w && L.isConnected && Math.abs(L.scrollLeft - Math.round(L.scrollLeft / w) * w) > 1 && performance.now() - (B.slid || performance.now()) < 3000) {
    if (!B.slid) B.slid = performance.now();
    clearTimeout(B.settle);
    B.settle = setTimeout(settleLane, 160);
    return;
  }
  B.slid = 0;
  B.later = false;
  paint();
}

function settleLane() {
  B.sliding = false;
  flush();
  if (!narrow() || B.lane === B.noted) return;
  B.noted = B.lane;
  noteView(false);
}

function pagedTabs() {
  if (cls() !== "medium" || !B.lanesEl) return;
  const L = B.lanesEl.scrollLeft, R = L + B.lanesEl.clientWidth;
  for (const tab of B.content.querySelectorAll(".lanetabs [data-lane]")) {
    const col = B.lanesEl.querySelector(`.p99-col[data-word="${tab.dataset.lane}"]`);
    if (!col) continue;
    const seen = Math.min(R, col.offsetLeft + col.offsetWidth) - Math.max(L, col.offsetLeft);
    tab.setAttribute("aria-pressed", String(seen >= col.offsetWidth / 4));
  }
}

function themeSeg(auto) {
  const lk = B.ctx.look;
  if (!lk) return null;
  return lookRadios({ cls: "looks", now: lk.now(), set: (v) => { lk.set(v); paint(); }, words: { group: t("appearance"), light: t("light"), dark: t("dark"), auto } });
}

function fontRow(name, pref, title, picks) {
  if (!pref) return null;
  const now = pref.now();
  const pick = h("select", { onchange: (e) => { pref.set(e.target.value); paint(); } }, picks.map((p) => h("option", { value: p.value, text: p.text, selected: p.value === now })));
  const of = (v) => picks.find((p) => p.value === v) || picks[0];
  const row = dropdown(pick, { title, icon: (v) => of(v).icon, face: (v) => of(v).face });
  row.dataset.pick = name;
  return row;
}

function fontRows() {
  const device = matchMedia("(pointer:coarse)").matches ? "handset" : "display";
  return [
    fontRow("font", B.ctx.font, t("font_style"), [
      { value: "default", text: t("font_default"), icon: "p99" },
      { value: "system", text: t("font_system"), icon: device },
    ]),
    fontRow("code-font", B.ctx.codeFont, t("code_font"), [
      { value: "jetbrains-mono", text: t("code_mono"), face: '"P99 Mono"' },
      { value: "system", text: t("font_system") },
    ]),
  ];
}

function cogButton() {
  return h("button", { type: "button", class: "btn ghost icon round cog", "aria-label": t("settings"), title: t("settings"), "aria-current": String(B.view === "me"), onclick: () => go("me") }, glyph("cog", 18));
}

function slotIn(mine) {
  const host = B.root && B.root.host;
  if (!host) return;
  for (const [name, el] of [["me-profile", mine.profile], ["me-order", mine.order], ["me-more", mine.more]]) {
    for (const old of host.querySelectorAll(`:scope > [slot="${name}"]`)) if (old !== el) old.remove();
    if (!el) continue;
    el.slot = name;
    if (el.parentNode !== host) host.append(el);
  }
}

function lookBar(auto) {
  const looks = themeSeg(auto);
  const cog = cogButton();
  if (!looks && !cog) return null;
  return h("div", { class: "lookbar" }, looks, looks && cog ? h("span", { class: "vsep", "aria-hidden": "true" }) : null, cog);
}

function meNow() {
  const me = (B.ctx && B.ctx.me) || {};
  const p = typeof B.ctx.profile === "function" ? B.ctx.profile() : null;
  return Object.assign({}, me, p || {});
}

function fanOf(slot, size, most, order, tight) {
  const w = spacesNow();
  const joined = w ? w.spaces.filter((s) => s.joined) : [];
  const list = order ? order.map((x) => joined.find((s) => s.handle === x)).filter(Boolean) : joined;
  const was = slot ? B.fans[slot] : null;
  const chip = was && was.el.isConnected ? was.el.querySelector("i") : null;
  const run = chip ? chip.getAnimations().find((a) => a.animationName === "sfan-open") : null;
  const left = run && run.playState === "running" && run.effect ? FAN_OPEN_MS * (1 - (run.effect.getComputedTiming().progress ?? 1)) : 0;
  const past = left >= 1 ? FAN_OPEN_MS - left : 0;
  const open = !was || (run ? left >= 1 : !was.shown);
  const el = spaceFan(list.map((s) => ({ handle: s.handle, name: s.name, colour: spaceColour(s.handle), initials: initialsOfName(s.name) })), { size, most, open, past, chip: tight ? 0.66 : 0, step: tight ? 0.24 : 0, letters: chipLetters });
  const rec = { el, shown: !!(run || (was && was.shown)) };
  if (open) el.addEventListener("animationstart", () => { rec.shown = true; });
  if (slot) B.fans[slot] = rec;
  return el;
}

function inviteCount() {
  const w = spacesNow();
  return w && Number.isInteger(w.invites) && w.invites > 0 ? w.invites : 0;
}

function inviteBadge(cls) {
  const n = inviteCount();
  if (!n) return null;
  const said = t(n === 1 ? "invite_one" : "invite_n", { n });
  return h("span", { class: cls + " invites", "data-invites": String(n), role: "status", title: said, "aria-label": said, text: n > 99 ? "99+" : String(n) });
}

function spaceButton(big) {
  const w = spacesNow();
  const joined = w ? w.spaces.filter((s) => s.joined) : [];
  const cur = w && w.pick ? w.spaces.find((s) => s.handle === w.pick) : null;
  const name = cur ? cur.name : t("all_spaces");
  const i = cur ? joined.findIndex((s) => s.handle === cur.handle) + 1 : 0;
  if (cur) B.fans[big ? "strip" : "panel"] = false;
  const badge = cur ? spaceBadge(cur.handle, cur.name, big ? 36 : 32) : fanOf(big ? "strip" : "panel", big ? 36 : 32, big ? 3 : 5, null, !big);
  const go = (e) => (B.ctx.pick || B.ctx.spaces || (() => {}))(e && e.currentTarget);
  if (big) return h("button", { type: "button", class: "spot space-spot app-space-pick", title: name, "aria-label": name, onclick: go }, badge, inviteBadge("badge"));
  return h("button", { type: "button", class: "space app-space-pick", "aria-haspopup": "listbox", "aria-expanded": "false", title: cur && cur.down ? cur.down : name, onclick: go }, badge,
    h("span", { class: "grow" }, h("span", { class: "n el", text: name }), h("span", { class: "small faint el", text: cur ? t("space_n", { i, n: joined.length }) : t("every_space", { n: joined.length }) })),
    inviteBadge("pill filled"),
    h("span", { class: "faint" }, icon("down", 16)));
}

function projectRows(compact) {
  const s = B.strip;
  if (!s) return [];
  const rows = [];
  const rowOf = (p, quiet) => {
    const cur = s.now === p.name && B.view === "board";
    const tint = projectColour(p.tint, p.space);
    const label = s.grouped ? p.short : p.label;
    if (compact) return h("button", { type: "button", class: "spot", "data-project": p.name, "data-space": p.space, "aria-current": String(cur), title: p.label + (p.open ? " · " + t("open_n", { n: p.open }) : ""), style: { "--pi": tint }, onclick: () => { if (!B.swallow) pickProject(p.name); } }, h("span", { class: "pi" }, chipLetters(initialsOfName(label))));
    return h("button", { type: "button", class: "rrow" + (quiet ? " quiet" : ""), "data-project": p.name, "data-name": p.name, "data-space": p.space, "aria-current": String(cur), title: s.tip ? s.tip(p.name) : null, style: { "--pi": tint }, onclick: () => { if (!B.swallow) pickProject(p.name); } }, h("span", { class: "dot" }), h("span", { class: "el", text: label }), quiet && s.grouped ? h("span", { class: "rnote small faint el", text: p.group }) : null, p.open ? h("span", { class: "pill", text: shortNum(p.open) }) : null);
  };
  let group = null;
  for (const p of s.list) {
    if (s.grouped && p.space !== group) {
      group = p.space;
      rows.push(compact ? h("span", { class: "sgroup", "data-group": p.space, title: p.group }, spaceBadge(p.space, p.group, 28)) : h("div", { class: "rgroup", "data-group": p.space }, spaceBadge(p.space, p.group, 10, true), h("span", { class: "el", text: p.group })));
    }
    rows.push(rowOf(p));
  }
  const fold = (key, list, label, tip, ic) => {
    if (!list.length) return;
    const shown = !!readFolds()[key] || list.some((p) => p.name === s.now);
    if (compact) {
      rows.push(h("button", { type: "button", class: "spot", "data-fold": key, title: label + " · " + list.length, "aria-expanded": String(shown), onclick: (e) => foldPicker(label, list, e.currentTarget) }, icon(ic, 22)));
      return;
    }
    rows.push(h("button", { type: "button", class: "rrow fold", "data-fold": key, title: tip, "aria-expanded": String(shown), onclick: () => { setFold(key, !shown); paint(); } }, icon(ic, 18), h("span", { class: "el", text: label }), h("span", { class: "pill", text: shortNum(list.length) }), icon("fold", 14)));
    if (shown) for (const p of list) rows.push(rowOf(p, true));
  };
  fold("forgotten", s.forgotten || [], t("forgotten"), t("forgotten_tip"), "waiting");
  fold("archived", s.archived || [], t("archived"), t("archived_tip"), "archive");
  return rows;
}

function foldPicker(label, list, anchor) {
  const s = B.strip;
  picker({ title: label, entries: list.map((p) => ({ value: p.name, label: s.grouped ? p.short : p.label, note: [s.grouped ? p.group : "", p.open ? t("open_n", { n: shortNum(p.open) }) : ""].filter(Boolean).join(" · "), current: s.now === p.name, tint: projectColour(p.tint, p.space) })), anchor: anchor instanceof Element ? anchor : null, pick: (e) => pickProject(e.value) });
}

function pickProject(id) {
  B.view = "board";
  B.kind = B.kind || "";
  if (B.strip && B.strip.pick) {
    if (!id) { if (B.ctx.every && B.strip.now) B.ctx.every(); else paint(); }
    else B.strip.pick(id);
  }
  noteView(true);
  paint();
}

function go(view) {
  if (view === "search" && B.view !== "search") { B.q = ""; B.find.value = B.find2.value = ""; }
  B.view = view;
  noteView(true, view !== "board");
  paint();
  if (view === "search") requestAnimationFrame(() => (narrow() ? B.find2 : B.find).focus({ preventScroll: true }));
}

function paintRail() {
  if (cls() !== "wide") return put(B.rail, );
  const all = openCount(inSpace);
  const nw = waitingCards().length;
  const s = B.strip;
  const me = meNow();
  const rows = projectRows(false);
  const was = B.rail.querySelector(".rscroll");
  const top = was ? was.scrollTop : 0;
  put(B.rail, 
    h("div", { class: "rhead" }, spaceButton(false), h("button", { type: "button", class: "btn icon fold-rail", "data-go": "fold", title: t("fold_rail") + "  [", "aria-label": t("fold_rail"), "aria-keyshortcuts": "[", onclick: () => foldRail(true) }, icon("rail_fold", 18))),
    h("button", { type: "button", class: "rrow", "data-go": "waiting", "aria-current": String(B.view === "waiting"), onclick: () => go("waiting") }, icon("waiting"), h("span", { class: "el", text: t("waiting_on_you") }), h("span", { class: "pill filled", text: shortNum(nw) })),
    s ? h("div", { class: "rlabel", text: t("projects") }) : null,
    s ? h("button", { type: "button", class: "rrow", "data-project": "", "aria-current": String(!s.now && B.view === "board"), onclick: () => pickProject("") }, icon("all"), h("span", { class: "el", text: t("all_projects") }), h("span", { class: "pill", text: shortNum(all) })) : null,
    pane(h("div", { class: "rlist" }, rows),
      s && adds() ? h("button", { type: "button", class: "rrow add-project", "data-go": "new-project", onclick: (e) => newProject(e.currentTarget) }, icon("plus"), h("span", { class: "el", text: t("new_project") })) : null),
    h("div", { class: "rfoot" },
      h("hr"),
      h("button", { type: "button", class: "me-row", "aria-current": String(B.view === "me"), onclick: () => go("me") }, who(me, 32), h("span", { class: "small faint", text: t("me") })),
      lookBar(t("system"))));
  sortableRows(B.rail.querySelector(".rlist"));
  settle(B.rail, top, "railAt");
}

function pane(...kids) {
  return h("div", { class: "rpane" }, h("div", { class: "rscroll", onscroll: (e) => edges(e.currentTarget) }, kids), h("span", { class: "rfade fade-up", "aria-hidden": "true" }), h("span", { class: "rfade fade-down", "aria-hidden": "true" }));
}

function edges(list) {
  const box = list.parentNode;
  if (!box) return;
  const more = list.scrollHeight - list.clientHeight;
  const above = list.scrollTop > 1, below = list.scrollTop < more - 1;
  if (box.hasAttribute("data-above") !== above) box.toggleAttribute("data-above", above);
  if (box.hasAttribute("data-below") !== below) box.toggleAttribute("data-below", below);
}

function settle(rail, top, slot) {
  const list = rail.querySelector(".rscroll");
  if (!list) return;
  list.scrollTop = top;
  if (rail.inert) return edges(list);
  const w = spacesNow();
  const key = B.view + "|" + (B.strip ? B.strip.now || "" : "") + "|" + (w ? w.pick || "" : "");
  const cur = list.querySelector("[aria-current=true]");
  if (list.clientHeight > 0 && B[slot] !== key) {
    const eased = B[slot] !== undefined;
    B[slot] = key;
    if (cur) {
      const r = cur.getBoundingClientRect(), l = list.getBoundingClientRect(), room = 24;
      let to = list.scrollTop;
      if (r.top < l.top + room) to += r.top - l.top - room;
      else if (r.bottom > l.bottom - room) to += r.bottom - l.bottom + room;
      to = Math.max(0, Math.min(list.scrollHeight - list.clientHeight, to));
      if (Math.abs(to - list.scrollTop) > 0.5) list.scrollTo({ top: to, behavior: eased ? scrolling() : "instant" });
    }
  }
  edges(list);
}

function railEdges() {
  if (!B.root) return;
  for (const list of B.root.querySelectorAll(".rscroll")) edges(list);
}

function paintIrail() {
  if (cls() === "narrow") return put(B.irail, );
  const nw = waitingCards().length;
  const s = B.strip;
  const me = meNow();
  const was = B.irail.querySelector(".rscroll");
  const top = was ? was.scrollTop : 0;
  put(B.irail, 
    cls() === "wide" ? h("button", { type: "button", class: "spot unfold-rail", "data-go": "unfold", title: t("open_rail") + "  [", "aria-label": t("open_rail"), "aria-keyshortcuts": "[", onclick: () => foldRail(true) }, icon("rail_open", 22)) : null,
    spaceButton(true),
    h("button", { type: "button", class: "spot", "data-go": "waiting", "aria-current": String(B.view === "waiting"), title: t("waiting_on_you"), "aria-label": t("waiting_on_you") + " " + nw, onclick: () => go("waiting") }, icon("waiting", 22), nw ? h("span", { class: "badge", text: shortNum(nw) }) : null),
    h("hr"),
    s ? h("button", { type: "button", class: "spot", "data-project": "", "aria-current": String(!s.now && B.view === "board"), title: t("all_projects"), "aria-label": t("all_projects"), onclick: () => pickProject("") }, icon("all", 22)) : null,
    pane(h("div", { class: "ilist" }, projectRows(true),
      s && adds() ? h("button", { type: "button", class: "spot add-project", "data-go": "new-project", title: t("new_project"), "aria-label": t("new_project"), onclick: (e) => newProject(e.currentTarget) }, icon("plus", 22)) : null)),
    h("hr"),
    h("button", { type: "button", class: "spot round", "data-go": "me", "aria-current": String(B.view === "me"), title: t("me"), "aria-label": t("me"), onclick: () => go("me") }, disc(me, 32)));
  settle(B.irail, top, "irailAt");
}

function titleNow() {
  if (B.view === "waiting") return [t("waiting_on_you"), ""];
  if (B.view === "me") return [t("me"), ""];
  if (B.view === "search") return [t("search"), ""];
  const s = B.strip;
  const w = spacesNow();
  const cur = w && w.pick ? w.spaces.find((x) => x.handle === w.pick) : null;
  const p = s && s.now ? [...s.list, ...(s.forgotten || []), ...(s.archived || [])].find((x) => x.name === s.now) : null;
  const where = p ? (c) => kept(c) : inSpace;
  const n = shortNum(openCount(where));
  const bugs = openCount((c) => where(c) && kindOf(c) === "bug");
  const b = bugs === 1 ? t("one_bug") : t("n_bugs", { n: shortNum(bugs) });
  const joined = w ? Math.max(1, w.spaces.filter((x) => x.joined).length) : 1;
  const sp = joined === 1 ? t("one_space") : t("n_spaces", { n: shortNum(joined) });
  return [p ? p.label : t("all_projects"), cur || !w ? t("of_space", { name: cur ? cur.name : t("all_spaces"), n, b }) : t("of_spaces", { s: sp, n, b })];
}

function kindsHere() {
  const seen = new Set((B.data ? B.data.cards : []).filter(kept).map(kindOf));
  return KINDS.filter((k) => seen.has(k) || k === B.kind);
}

function kindMenu(kinds, anchor) {
  const entries = [{ value: "", label: t("all_kinds"), current: !B.kind }, ...kinds.map((k) => ({ value: k, label: KIND_NAME[k], mark: kindDot({ kind: k }), current: B.kind === k }))];
  picker({ title: t("all_kinds"), centre: true, entries, cursor: Math.max(0, entries.findIndex((e) => e.current)), anchor, pick: (e) => setKind(e.value) });
}

function markSeats() {
  return MARK_FILTER.map(([m, word]) => h("button", { type: "button", class: "mseat p99-seat", "data-mark": m, "aria-pressed": String(B.mark === m), "aria-label": t(word), title: t(word), onclick: () => setMarkFilter(B.mark === m ? "" : m) }, markGlyph(m)));
}

function markMenu() {
  const entries = MARK_FILTER.map(([m, word]) => ({ value: m, label: "", aria: t(word), mark: markGlyph(m), current: B.mark === m }));
  picker({ title: t("mark_filter"), centre: true, entries, cursor: Math.max(0, entries.findIndex((e) => e.current)), pick: (e) => setMarkFilter(B.mark === e.value ? "" : e.value) });
}

function setMarkFilter(m) {
  B.mark = m || "";
  if (B.view !== "board") B.view = "board";
  noteView(true);
  paint();
}

function setKind(k) {
  B.kind = k || "";
  B.who = "";
  if (B.view !== "board") B.view = "board";
  noteView(true);
  paint();
}

function paintTop() {
  if (cls() === "narrow") return B.top.replaceChildren();
  const [title, sub] = titleNow();
  const kinds = kindsHere();
  const chips = B.view === "board" && cls() === "wide" && B.roomy ? h("div", { class: "chips", role: "group", "aria-label": t("all_kinds") },
    h("button", { type: "button", class: "chip", "data-kind": "", "aria-pressed": String(!B.kind), onclick: () => setKind("") }, t("all_short")),
    kinds.map((k) => h("button", { type: "button", class: "chip", "data-kind": k, "aria-pressed": String(B.kind === k), onclick: () => setKind(k) }, kindDot({ kind: k }), KIND_NAME[k]))) : null;
  const sel = B.view === "board" && (cls() === "medium" || (cls() === "wide" && !B.roomy)) ? h("button", { type: "button", class: "kinds", "data-kind": B.kind, "aria-haspopup": "listbox", "aria-expanded": "false", "aria-label": t("all_kinds") + (B.kind ? ": " + KIND_NAME[B.kind] : ""), onclick: (e) => kindMenu(kinds, e.currentTarget) },
    B.kind ? kindDot({ kind: B.kind }) : null, h("span", { class: "el", text: B.kind ? KIND_NAME[B.kind] : t("all_kinds") }), icon("down", 14)) : null;
  const markSel = B.view === "board" ? h("div", { class: "markf", role: "group", "aria-label": t("mark_filter") }, markSeats()) : null;
  const whoChip = B.who && B.view === "board" ? h("button", { type: "button", class: "chip on", title: t("clear_who"), onclick: () => { B.who = ""; noteView(true); paint(); } }, "@" + B.who, icon("close", 14)) : null;
  const add = typeof B.ctx.add === "function" && mine() ? h("button", { type: "button", class: "btn primary p99-board-new", onclick: (e) => addCard(e.currentTarget) }, icon("plus", 18), h("span", { text: t("new_card") })) : null;
  put(B.top,
    h("div", { class: "title" }, h("div", { class: "t el", text: title }), sub ? h("div", { class: "sub small faint el", text: sub }) : null),
    B.findBox,
    chips, sel, markSel, whoChip,
    h("span", { class: "spacer" }),
    B.liveBox,
    add);
}

function paintNtitle() {
  if (!narrow()) return put(B.ntitle, );
  const me = meNow();
  B.ntitle.classList.toggle("ruled", B.view !== "board");
  if (B.view !== "board") {
    put(B.ntitle, h("h1", { text: B.view === "waiting" ? t("waiting_on_you") : B.view === "search" ? t("search") : t("me") }), h("span", { class: "spacer" }), B.liveBox);
    return;
  }
  const w = spacesNow();
  const cur = w && w.pick ? w.spaces.find((x) => x.handle === w.pick) : null;
  const [title] = titleNow();
  if (cur) B.fans.title = false;
  const s = B.strip;
  const p = s && s.now ? [...s.list, ...(s.forgotten || []), ...(s.archived || [])].find((x) => x.name === s.now) : null;
  put(B.ntitle, 
    h("button", { type: "button", class: "spot sbtn p99-bar-space", "aria-haspopup": "dialog", "aria-label": cur ? cur.name : t("all_spaces"), title: cur ? cur.name : t("all_spaces"), onclick: () => (B.ctx.pick || B.ctx.spaces || (() => {}))() },
      cur ? spaceBadge(cur.handle, cur.name, 30) : fanOf("title", 30, 3), inviteBadge("badge")),
    h("button", { type: "button", class: "pick", "aria-haspopup": "listbox", "aria-expanded": "false", onclick: (e) => projects(e.currentTarget) },
      h("span", { class: "grow" }, h("span", { class: "small faint el", text: cur ? cur.name : t("all_spaces") }), h("span", { class: "t" }, p ? h("span", { class: "pdot", style: { "--pi": projectColour(p.tint, p.space) } }) : null, h("span", { class: "el", text: title }), icon("down", 16)))),
    B.liveBox,
    h("button", { type: "button", class: "btn ghost icon round markf-n p99-seat" + (B.mark ? " on" : ""), "data-mark": B.mark, "aria-haspopup": "dialog", "aria-label": t("mark_filter") + (B.mark ? ": " + t(MARK_FILTER.find(([m]) => m === B.mark)[1]) : ""), onclick: () => markMenu() }, markGlyph(B.mark || "check")),
    h("button", { type: "button", class: "btn ghost icon round", "aria-label": t("me"), onclick: () => go("me") }, disc(me, 32)));
}

function paintTabs() {
  if (!narrow()) return put(B.tabs, );
  const nw = waitingCards().length;
  put(B.tabs, ...[["board", t("board")], ["waiting", t("waiting")], ["search", t("search")], ["me", t("me")]].map(([id, n]) =>
    h("button", { type: "button", "data-go": id, "aria-current": String(B.view === id), onclick: () => go(id) }, icon(id, 24), h("span", { text: n }), id === "waiting" && nw ? h("span", { class: "badge", text: shortNum(nw) }) : null)));
}

function boardView() {
  const list = lanes();
  const n = list.map((l, i) => laneCards(i));
  if (narrow() && !list.some((l) => l.word === B.lane)) {
    const first = list.findIndex((l, i) => n[i].length && !closes(l));
    B.lane = (list[first >= 0 ? first : 0] || {}).word || "";
  }
  const tabs = h("nav", { class: "lanetabs p99-lanes", "aria-label": t("lanes") }, list.map((l, i) =>
    h("button", { type: "button", class: "chip", "data-lane": l.word, "data-word": l.word, "aria-pressed": String(narrow() ? B.lane === l.word : false), onclick: () => laneTab(l.word) }, l.label, h("small", { class: "p99-count", "aria-label": String(closes(l) ? doneCount(n[i]) : n[i].length), text: shortNum(closes(l) ? doneCount(n[i]) : n[i].length) }))));
  const away = (B.data.away || []).map((a) => {
    const at = a.read || B.seen[a.space];
    if (a.paused) return h("p", { class: "away", role: "status", text: a.name + ": " + a.why });
    return h("p", { class: "away", role: "status", text: a.kept && at ? t("away_kept", { name: a.name, why: a.why, ago: ago(new Date(at).toISOString()) === "now" ? "just now" : ago(new Date(at).toISOString()) + " ago" }) : t("away_none", { name: a.name, why: a.why }) });
  });
  const solo = !narrow() && B.solo && list.some((l) => l.word === B.solo) ? B.solo : "";
  B.lanesEl = h("div", { class: "lanes p99-cols" + (solo ? " solo" : "") }, list.map((l, i) => (solo && l.word !== solo ? null : column(l, i, n[i], !!solo))));
  return h("div", { class: "board" }, away, tabs, B.lanesEl);
}

function laneTab(word) {
  if (narrow()) {
    const L = B.lanesEl, i = L ? [...L.children].findIndex((c) => c.dataset.word === word) : -1;
    if (i >= 0 && L.clientWidth) return L.scrollTo({ left: i * L.clientWidth, behavior: scrolling() });
    B.lane = word;
    noteView(false);
    paint();
    return;
  }
  const col = B.lanesEl && B.lanesEl.querySelector(`.p99-col[data-word="${word}"]`);
  if (col) B.lanesEl.scrollTo({ left: col.offsetLeft - 16, behavior: scrolling() });
}

function lanesWas() {
  const out = new Map();
  if (!B.lanesEl || !B.lanesEl.isConnected || narrow()) return out;
  for (const c of B.lanesEl.querySelectorAll(":scope > .p99-col")) {
    const rib = c.querySelector(":scope > .rib");
    out.set(c.dataset.word, { w: c.getBoundingClientRect().width, thin: c.matches(".thin:not(.is-target,.held)"), rib: rib ? Number(getComputedStyle(rib).opacity) : 0, busy: c.classList.contains("morph") });
  }
  return out;
}

function morphLanes(was) {
  if (!was.size || !B.lanesEl || narrow()) return;
  const cols = [...B.lanesEl.querySelectorAll(":scope > .p99-col")];
  if (cols.length !== was.size) return;
  if (!cols.some((c) => { const o = was.get(c.dataset.word); return o && (o.busy || o.thin !== c.classList.contains("thin")); })) return;
  const now = cols.map((c) => c.getBoundingClientRect().width);
  const run = { duration: MORPH_MS, easing: EASE };
  cols.forEach((c, i) => {
    const o = was.get(c.dataset.word);
    if (!o) return;
    const to = c.classList.contains("thin") ? 1 : 0;
    const wide = Math.abs(o.w - now[i]) > 0.5, fade = Math.abs(o.rib - to) > 0.01;
    if (!wide && !fade) return;
    c.classList.add("morph");
    const all = [];
    const size = (w) => ({ flexGrow: 0, flexShrink: 0, flexBasis: w + "px", minWidth: w + "px", maxWidth: w + "px" });
    if (wide) all.push(motion(c, [size(o.w), size(now[i])], run));
    if (fade) {
      for (const e of c.querySelectorAll(":scope > :is(h2,.spans,.cards)")) all.push(motion(e, [{ opacity: 1 - o.rib, visibility: "visible" }, { opacity: 1 - to, visibility: "visible" }], run));
      const rib = c.querySelector(":scope > .rib");
      if (rib) all.push(motion(rib, [{ opacity: o.rib, visibility: "visible" }, { opacity: to, visibility: "visible" }], run));
    }
    const done = () => c.classList.remove("morph");
    Promise.all(all.map((a) => a.finished)).then(done, done);
  });
}

function column(l, i, list, solo) {
  const f = B.marks[l.word] || "all";
  const n = closes(l) ? doneCount(list) : list.length;
  const thin = !narrow() && !solo && !list.length && n === 0;
  const head = h("h2", { class: "p99-col-head" }, h("button", { type: "button", class: "lname el", title: l.label, onclick: () => { if (narrow()) return; B.solo = B.solo === l.word ? "" : l.word; paint(); } }, l.label), h("span", { class: "pill p99-count", title: String(n), "aria-label": String(n), text: shortNum(n) }),
    markable(l) ? h("span", { class: "marks", role: "group", "aria-label": l.label }, MARKS.map((m) => h("button", { type: "button", class: m === "all" ? null : "p99-seat", "data-f": m, "aria-pressed": String(f === m), title: t("mark_tip_" + m), "aria-label": t("mark_tip_" + m), onclick: () => { B.marks[l.word] = m; paint(); } }, m === "all" ? t("mark_all") : markGlyph(m)))) : null);
  const cards = h("div", { class: "p99-cards cards", "data-word": l.word }, list.map((c) => tile(c)));
  if (!list.length) cards.append(h("p", { class: "empty", text: closes(l) ? emptyDone() : t("no_cards") }));
  const extra = [];
  if (closes(l)) {
    extra.push(h("div", { class: "spans" }, dropdown(h("select", { "aria-label": l.label, onchange: (e) => { B.span = e.target.value; paint(); } }, SPANS.map((k) => h("option", { value: k, text: t("span_" + k + (narrow() ? "_short" : "")), selected: B.span === k }))))));
    if (doneCount(list) > list.length) {
      cards.append(h("button", { type: "button", class: "btn ghost more", text: t("show_more"), onclick: (e) => { B.need += DONE_PAGE; pressing(e.currentTarget, () => load()); } }));
    }
  }
  const rib = h("button", { type: "button", class: "rib", title: l.label, "aria-label": t("lane_cards", { lane: l.label, n }), onclick: () => { if (narrow()) return; B.solo = l.word; paint(); } },
    h("span", { class: "pill rcount", "aria-hidden": "true", text: shortNum(n) }), h("span", { class: "vname", "aria-hidden": "true", text: l.label }));
  return h("section", { class: "lane p99-col" + (narrow() && B.lane === l.word ? " cur" : "") + (thin ? " thin" : ""), "data-word": l.word, "data-label": l.label, "data-closes": closes(l) ? "" : null, "aria-label": l.label }, head, extra, cards, rib);
}

function doneCount(list) {
  const d = B.data && B.data.done;
  if (B.span !== "year" || !d || !Array.isArray(d.groups) || B.kind || B.who || B.q) return list.length;
  const year = new Date(clock()).getUTCFullYear();
  const f = B.marks[(lanes().find(closes) || {}).word] || "all";
  const keeps = (m) => f === "all" || (f === "none" ? m !== "check" && m !== "cross" : m === f);
  const counted = d.groups.filter((g) => g.year === year && keeps(g.mark)).reduce((a, g) => a + (g.n || 0), 0);
  const brought = (B.data.cards || []).filter((c) => closes(lanes()[laneAt(c)]) && filtered(c) && keeps(c.mark) && new Date(doneAt(c)).getUTCFullYear() === year).length;
  return Math.max(list.length, counted + list.length - brought);
}

function emptyDone() {
  return t("empty_period", { period: t("span_" + B.span).toLowerCase() });
}

const WORKING_MS = 30 * 60 * 1000;

function handling(c) {
  const s = c.handling;
  if (!s) return "";
  if (s.state === "waiting" && s.on) return t("waiting_on", { who: s.on });
  if (s.state === "working" && clock() - Date.parse(s.at) < WORKING_MS) return t("working_on_it");
  return "";
}

function stir(seed) {
  let n = 7;
  for (let i = 0; i < seed.length; i++) n = (n * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(n);
}

function shimmer(text, seed) {
  const n = stir(seed + "|" + text.length);
  const period = 2100 + (n % 520);
  const now = document.timeline && document.timeline.currentTime != null ? document.timeline.currentTime : performance.now();
  const late = (now + ((n % 997) / 997) * period) % period;
  return h("span", { class: "shim", text, style: { "--sp": period + "ms", "--sd": -Math.round(late) + "ms" } });
}

function sayOf(id, c, state) {
  const was = B.said ? B.said.get(id) : undefined;
  if (B.sayNext) B.sayNext.set(id, state ? { s: c.handling.state, text: state, by: c.changed_by && c.changed_by.agent ? c.changed_by : null } : null);
  const now = state ? { s: c.handling.state, text: state, by: c.changed_by && c.changed_by.agent ? c.changed_by : null } : was;
  if (!now) return null;
  const how = !state ? "out" : B.said && B.said.has(id) && !was ? "in" : "on";
  return h("div", { class: "say", "data-handling": now.s, "data-said": how, "aria-hidden": state ? null : "true" }, spark(now.by), shimmer(now.text, c.key));
}

const ROOMS = "abcde";
const ROOM_FACES = [4, 3, 2, 1, 1];

function roomFor(n, room) {
  if (room === 0) return Math.min(n, ROOM_FACES[0]);
  return room < ROOM_FACES.length - 1 && n <= ROOM_FACES[room] + 1 ? n : ROOM_FACES[room];
}

function tookPart(c) {
  const all = Array.isArray(c.people) && c.people.length ? c.people : c.changed_by ? [{ ...c.changed_by, at: c.changed_at }] : [];
  return all.filter(real);
}

function peopleRow(c) {
  const all = tookPart(c);
  if (!all.length) return null;
  const said = all.map((p) => {
    const k = known({ ...p, space: c.space });
    const name = k.name || k.username;
    return (p.agent ? agentFor(p.via, name) : name) + ", " + ago(p.at || c.changed_at);
  });
  const rooms = [...ROOMS];
  const faces = all.slice(0, ROOM_FACES[0]).map((p, i) => {
    const e = composed(disc({ ...p, space: c.space }, 24), said[i], p.agent && agentOf(p.via).id, agentSvg(p.via));
    e.dataset.room = rooms.filter((r, n) => i < roomFor(all.length, n)).join(" ");
    e.dataset.user = p.username;
    e.style.zIndex = ROOM_FACES[0] - i;
    return e;
  });
  const left = new Map();
  rooms.slice(0, -1).forEach((r, n) => {
    const rest = all.length - roomFor(all.length, n);
    if (rest > 0) left.set(rest, [...(left.get(rest) || []), r]);
  });
  const more = [...left].map(([rest, at]) => h("span", { class: "plus", "data-room": at.join(" "), title: said.slice(-rest).join("; "), text: "+" + rest }));
  return h("div", { class: "act" }, h("span", { class: "faces", role: "img", "aria-label": t("took_part", { who: said.join("; ") }) }, faces, more), h("span", { class: "faint ago", text: ago(c.changed_at) }));
}

function tile(c, plain) {
  const id = idOf(c);
  const l = lanes()[laneAt(c)];
  const say = plain ? null : sayOf(id, c, handling(c));
  const act = peopleRow(c);
  const edged = mixed() && !!c.space;
  const more = h("button", { type: "button", class: "more", "aria-label": t("card_menu", { key: c.key }), "aria-haspopup": "menu", "aria-expanded": "false", title: t("card_menu", { key: c.key }), onclick: (e) => { e.stopPropagation(); cardMenu(c, e.currentTarget); } }, icon("more", 18));
  const e = h("article", {
    class: "tile p99-card", tabindex: "0", role: "button", "data-id": id, "data-key": c.key, "data-word": l ? l.word : "", "data-label": l ? l.label : "", "data-project": c.project || null, "data-order": c.order != null ? String(c.order) : null,
    "aria-current": "false", "data-picked": B.picked.has(id) ? "" : null, "data-said": say ? say.dataset.said : null, "data-kind": kindOf(c), "data-space": edged ? c.space : null, style: { "--k": KIND_TINT[kindOf(c)], "--se": edged ? spaceEdge(c.space) : null },
  },
  h("div", { class: "h" }, h("span", { class: "key p99-key", text: c.key }), projectChip(c), h("span", { class: "spacer" }), markDot(c.mark), duePill(c), more),
  h("div", { class: "t p99-card-title", text: c.title }),
  h("div", { class: "f" }, act, who(c.assignee ? { ...person(c.assignee), space: c.space } : null, 24, { quiet: !c.assignee, bare: true })), say);
  e.p99Row = c;
  if (c.away) e.dataset.away = "";
  return e;
}

function rowLine(c) {
  const l = lanes()[laneAt(c)];
  const e = h("div", { class: "line p99-card", role: "button", tabindex: "0", "data-id": idOf(c), "data-key": c.key, "data-project": c.project || null, style: { "--sa": c.space ? spaceColour(c.space) : "var(--d-accent)", "--pi": projectColour(c.project, c.space) } },
    h("div", { class: "h" }, c.space && mixedAll() ? spaceBadge(c.space, c.spaceName, 18) : null, kindDot(c), h("span", { class: "faint strong", text: c.key }), projectChip(c, !narrow()), l ? h("span", { class: "faint el", text: "· " + l.label }) : null, h("span", { class: "ago", text: ago(c.changed_at) })),
    h("div", { class: "t p99-card-title", text: c.title }),
    h("div", { class: "w" }, who(c.assignee ? { ...person(c.assignee), space: c.space } : null, 28, { quiet: !c.assignee })));
  e.p99Row = c;
  return e;
}

function mixedAll() {
  const w = spacesNow();
  return !!w && w.spaces.filter((s) => s.joined).length > 1;
}

const WAIT_ORDER = "p99:waiting-order";
function waitOrder() {
  try { return localStorage.getItem(WAIT_ORDER) === "new" ? "new" : "old"; } catch (e) { return "old"; }
}

function setWaitOrder(v) {
  if (v === waitOrder()) return;
  try { localStorage.setItem(WAIT_ORDER, v); } catch (e) {}
  B.ease = true;
  paint();
}

function waitedSince(c) {
  const why = waitsOf(c);
  const from = (why === "ask" || why === "mention") && c.waitAt ? c.waitAt : why === "due" && c.due ? dueSince(c) : c.changed_at;
  return Date.parse(from || c.changed_at || "") || 0;
}

function dueSince(c) {
  const eve = new Date(Date.parse(c.due) - 86400000).toISOString().slice(0, 10);
  return c.due_from && c.due_from > eve ? c.due_from : eve;
}

function waitingList() {
  const way = waitOrder() === "new" ? -1 : 1;
  const byKey = (a, b) => idOf(a).localeCompare(idOf(b), "en", { numeric: true });
  return waitingCards().sort((a, b) => !!b.pinned - !!a.pinned || (a.pinned ? String(a.pinnedAt).localeCompare(String(b.pinnedAt)) || byKey(a, b) : way * (waitedSince(a) - waitedSince(b) || byKey(a, b))));
}

function marksHere(c) {
  if (!mine()) return false;
  const w = spacesNow();
  const s = w && c.space ? w.spaces.find((x) => x.handle === c.space) : null;
  return !s || s.role !== "viewer";
}

function whyWaits(c) {
  const why = waitsOf(c);
  if (why === "ask") return h("button", { type: "button", class: "wsay accent askline", "data-act": "ask", "aria-haspopup": "dialog", "aria-label": t("ask_label", { key: c.key }) + ": " + c.ask, title: c.ask, onclick: () => readAsk(c) }, spark(c.changed_by && c.changed_by.agent ? c.changed_by : null), h("span", { class: "el asktext", text: c.ask }));
  const l = lanes()[laneAt(c)];
  const d = why === "due" ? dueShown(c.due, false, true, B.today, c.due_from || null) : null;
  const [text, tone] = why === "mention" ? [t(c.waitWhy === "reply" ? "replied_to_you" : "mentioned_you"), "accent"] : why === "due" ? [t("due_word", { when: d ? d.word : c.due }), "warn"] : why === "check" ? [l.label, ""] : [t("pinned_word"), ""];
  return h("span", { class: "wsay el " + tone, title: text, text });
}

function readAsk(c) {
  const by = { ...(c.changed_by && c.changed_by.agent ? c.changed_by : B.ctx.me || {}), space: c.space };
  overlay(c.key + " · " + c.title, h("div", { class: "askfull" }, h("div", { class: "askby" }, who(by, 24, { agent: true })), h("p", { text: c.ask })), null, { centre: true });
}

function waitTile(c) {
  const e = tile(c, true);
  const seat = (act, label, glyph, press) => h("button", { type: "button", class: "mseat p99-seat", "data-act": act, "aria-label": label, title: label, onclick: press }, glyph);
  const acts = awaitsMark(c) && marksHere(c) ? [
    seat("check", t("check") + ": " + c.key, markGlyph("check"), () => setMark(c, "check", "")),
    seat("cross", t("cross") + ": " + c.key, markGlyph("cross"), () => askWhy([c], false)),
    seat("drop", t("drop") + " " + c.key, icon("archive", 18), () => askWhy([c], true)),
  ] : c.pinned ? seat("unpin", t("unpin_label", { key: c.key }), icon("unpin", 18), () => pinCard(c, false)) : seat("seen", t("seen_label", { key: c.key }), icon("eye", 18), () => seenCard(c));
  e.classList.add("wrow");
  if (c.pinned) {
    e.dataset.pinned = "";
    e.querySelector(".h").prepend(h("span", { class: "pinmark", title: t("pinned_word") }, icon("pin", 14)));
  }
  e.append(h("div", { class: "wact" }, whyWaits(c), h("span", { class: "wbtns", role: "group", "aria-label": t("card_menu", { key: c.key }) }, acts)));
  e.addEventListener("pointerdown", (ev) => swipeRow(ev, e, c, !c.pinned));
  return e;
}

function waitingPage() {
  const list = waitingList();
  const w = spacesNow();
  const n = list.length;
  const now = waitOrder();
  if (!B.waitPage) {
    const b = (v) => h("button", { type: "button", "data-v": v, onclick: () => setWaitOrder(v) }, t(v === "new" ? "newest" : "oldest"));
    B.waitNote = h("div", { class: "note el" });
    B.waitPick = h("span", { class: "worder", role: "group", "aria-label": t("waiting_order") }, b("new"), b("old"));
    B.waitGrid = h("div", { class: "waitgrid p99-cards", "data-word": "waiting" });
    B.waitPage = h("div", { class: "page", "data-view": "waiting" }, h("div", { class: "inner full" }, h("div", { class: "whead" }, B.waitNote, B.waitPick), B.waitGrid));
  }
  B.waitNote.textContent = n ? (n === 1 ? t("waits_one") : t("waits_n", { n })) + (w && !w.pick && mixedAll() && !narrow() ? " · " + t("all_spaces") : "") : t("nothing_waits");
  B.waitPick.hidden = B.waitGrid.hidden = !n;
  B.waitPick.dataset.order = now;
  for (const b of B.waitPick.children) b.setAttribute("aria-pressed", String(b.dataset.v === now));
  put(B.waitGrid, list.map(waitTile));
  return B.waitPage;
}

function typed(e) {
  const v = e.target.value;
  if (e.target === B.find) B.find2.value = v; else B.find.value = v;
  B.q = v;
  const into = !!v.trim() && B.view !== "search";
  if (into) B.view = "search";
  noteView(into, into);
  clearTimeout(B.hunting);
  B.hunting = setTimeout(hunt, 220);
  paint();
}

function findKeys(e) {
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (B.q) { e.target.value = ""; typed(e); }
    else { e.target.blur(); if (B.view === "search") leaveView(); }
  } else if (e.key === "Enter") { e.preventDefault(); e.target.blur(); }
}

function hunt() {
  const q = String(B.q || "").trim();
  if (B.hunt) B.hunt.abort();
  B.found = null;
  if (q.length < 2 || typeof B.ctx.seek !== "function") return;
  const stop = new AbortController();
  B.hunt = stop;
  const p = new URLSearchParams(query());
  p.set("done", "200");
  p.set("q", q);
  Promise.resolve(B.ctx.seek("/board?" + p, stop.signal)).then((d) => {
    if (B.hunt !== stop || !d || !Array.isArray(d.cards)) return;
    B.found = { q, cards: d.cards };
    paint();
  }, () => {});
}

function matches(c, words) {
  const hay = [c.key, c.title, c.project, c.spaceName, person(c.assignee) && person(c.assignee).username, known(c.assignee).name, c.label].join(" ").toLowerCase();
  return words.every((w) => hay.includes(w));
}

function searchPage() {
  const q = String(B.q || "").trim();
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const seen = new Set();
  const out = [];
  if (words.length) {
    for (const c of B.data.cards) if (inSpace(c) && kept(c) && matches(c, words)) { seen.add(idOf(c)); out.push(c); }
    if (B.found && B.found.q === q) for (const c of B.found.cards) if (!seen.has(idOf(c)) && inSpace(c)) { seen.add(idOf(c)); out.push(c); }
  }
  if (!B.findPage) {
    B.findField = h("div", { class: "nsearch" }, h("label", { class: "searchwrap" }, h("span", { class: "faint lead" }, icon("search", 18)), B.find2));
    B.findPage = h("div", { class: "page", "data-view": "search" }, h("div", { class: "inner" }));
  }
  put(B.findPage.firstChild, narrow() ? B.findField : null,
    h("div", { class: "note", text: !words.length ? t("type_to_search") : out.length ? t("found_n", { n: out.length, q }) : t("found_none", { q }) }),
    out.length ? h("div", { class: "list" }, out.slice(0, 300).map((c) => rowLine(c))) : null,
    words.length ? h("button", { type: "button", class: "btn ghost", text: t("clear_search"), onclick: () => { B.find.value = B.find2.value = ""; B.q = ""; go("board"); } }) : null);
  return B.findPage;
}

function roleSaid(p) {
  if (Array.isArray(p.roles) && p.roles.length > 1) return p.roles.map((r) => (r.projects ? t("role_in", { role: t("role_" + r.role), projects: r.projects.join(", ") }) : t("role_else", { role: t("role_" + r.role) }))).join(", ");
  return p.role ? t("role_" + p.role) : "";
}

function mePage() {
  const me = meNow();
  const w = spacesNow();
  const lk = B.ctx.look;
  const N = globalThis.Notification;
  const perm = N ? N.permission : "denied";
  const section = (label, ...kids) => h("div", { class: "section" }, h("div", { class: "lbl", text: label }), ...kids);
  const people = [...B.folk.values()].filter((p) => real(p) && (!w || !w.pick || p.space === w.pick));
  const byName = new Map();
  for (const p of people) if (!byName.has(p.username)) byName.set(p.username, p);
  const counts = new Map();
  for (const c of B.data.cards) { const a = person(c.assignee); if (a && !closes(lanes()[laneAt(c)]) && inSpace(c)) counts.set(a.username, (counts.get(a.username) || 0) + 1); }
  const cur = w && w.pick ? w.spaces.find((s) => s.handle === w.pick) : null;
  const app = typeof B.ctx.app === "function" ? B.ctx.app() : null;
  const mine = typeof B.ctx.mine === "function" ? B.ctx.mine() : null;
  if (mine) slotIn(mine);
  return h("div", { class: "page", "data-view": "me" }, h("div", { class: "inner slim" },
    mine && mine.profile ? section(t("profile"), h("div", { class: "list mine" }, h("slot", { name: "me-profile" })))
      : h("div", { class: "profile" }, disc(me, 64), h("div", { class: "grow" }, h("div", { class: "uname", text: me.username || me.email || "" }), me.name ? h("div", { class: "faint", text: me.name }) : null)),
    lk ? section(t("appearance"), h("div", { class: "list looks-list" }, h("div", { class: "srow" }, themeSeg(t("system"))), fontRows())) : null,
    N ? section(t("notices"), h("div", { class: "list" }, h("div", { class: "srow" }, h("span", { text: t("notices") }),
      perm === "granted" ? h("span", { class: "faint", text: t("notices_are_on") }) : perm === "denied" ? h("span", { class: "faint", text: t("notices_blocked") }) : h("button", { type: "button", class: "btn", text: t("notices_on"), onclick: () => Promise.resolve(N.requestPermission()).then(() => paint(), () => {}) })))) : null,
    byName.size ? section(t("people_in", { name: cur ? cur.name : t("all_spaces") }), h("div", { class: "list" }, [...byName.values()].sort((a, b) => a.username.localeCompare(b.username)).map((p) =>
      h("button", { type: "button", class: "srow link", "data-user": p.username, onclick: () => { B.who = p.username.toLowerCase(); B.kind = ""; go("board"); } }, h("span", { class: "who-name" }, who(p, 32), p.name ? h("span", { class: "faint el", text: p.name }) : null), h("span", { class: "faint", text: counts.get(p.username) ? t("open_n", { n: shortNum(counts.get(p.username)) }) : roleSaid(p) }))))) : null,
    w ? spacesSection(w, section) : null,
    mine && mine.order ? section(t("order"), h("div", { class: "list mine" }, h("slot", { name: "me-order" }))) : null,
    connsSection(section),
    mine && mine.more ? h("div", { class: "section" }, h("slot", { name: "me-more" })) : null,
    h("div", { class: "section actions" },
      h("button", { type: "button", class: "btn", text: t("keys"), onclick: keysSheet }),
      app ? h("a", { class: "btn", href: app.open, text: t("open_app") }) : null,
      app && APP_DOWNLOAD ? h("a", { class: "btn", href: app.get, target: "_blank", rel: "noopener", text: t("get_app") }) : null,
      typeof B.ctx.signOut === "function" ? h("button", { type: "button", class: "btn", text: t("sign_out"), onclick: (e) => pressing(e.currentTarget, () => B.ctx.signOut()) }) : null),
    B.ctx.version ? h("p", { class: "faint small ver", text: t("version") + " " + B.ctx.version }) : null));
}

function spacesSection(w, section) {
  const order = typeof B.ctx.order === "function" && w.spaces.filter((s) => s.joined).length > 1 ? B.ctx.order : null;
  const leave = typeof B.ctx.leave === "function" ? B.ctx.leave : null;
  const list = h("div", { class: "list" }, w.spaces.map((s) => {
    const movable = order && s.joined;
    const host = s.host || s.name;
    if (leave && s.linked && B.leaving === s.handle) return h("div", { class: "srow space-sure", "data-space": s.handle, role: "alert" },
      h("span", { class: "grow small", text: t("leave_sure", { host }) }),
      h("span", { class: "space-acts" },
        h("button", { type: "button", class: "btn small danger", "data-sure": "leave", text: t("leave"), onclick: (e) => pressing(e.currentTarget, () => Promise.resolve(leave(s.handle)).then((gone) => { if (gone) B.leaving = null; paint(); })) }),
        h("button", { type: "button", class: "btn small ghost", "data-sure": "cancel", text: t("cancel"), onclick: () => { B.leaving = null; paint(); } })));
    return h("div", { class: "srow", "data-space": s.handle, "data-movable": movable ? "" : null, tabindex: movable ? "0" : null, "aria-label": movable ? t("move_space", { name: s.name }) : null },
      h("span", { class: "who-name" }, movable ? h("span", { class: "p99-drag-grip", "aria-hidden": "true" }, glyph("grip", 18)) : null, spaceBadge(s.handle, s.name, 30), h("b", { class: "el", text: s.name }), s.down ? h("span", { class: "pill bad", title: s.down, text: t("unreachable") }) : null),
      h("span", { class: "space-acts" },
        s.joined ? h("span", { class: "faint small", text: roleSaid(s) }) : h("a", { class: "btn", href: "/" + s.handle, text: t("join") }),
        leave && s.linked ? h("button", { type: "button", class: "btn small ghost", "data-leave": s.handle, "aria-label": t("leave_name", { host }), text: t("leave"), onclick: () => { B.leaving = s.handle; paint(); } }) : null));
  }));
  if (order) sortable(list, { rows: ".srow[data-movable]", hold: HOLD_MS, done: () => order([...list.querySelectorAll(".srow[data-movable]")].map((r) => r.dataset.space)) });
  return section(t("spaces"), list, order ? h("p", { class: "shelp small faint", text: t("drag_spaces") }) : null);
}

function tc(key, args) { return t(key, { claude: agentOf("").name, ...args }); }

function connSpaces() {
  const from = B.ctx.connections;
  return from && typeof from.spaces === "function" ? from.spaces() : [];
}

function connsSection(section) {
  const from = B.ctx.connections;
  const spaces = connSpaces();
  if (!from || (!spaces.length && !from.shared)) return null;
  const me = String((B.ctx.me && B.ctx.me.email) || "");
  if (B.drawn !== "me" || B.connsOf !== me) { B.conns = new Map(); B.connsMine = null; B.connsOf = me; B.ending = B.how = B.choosing = ""; }
  if (from.shared && !B.connsMine) readMine();
  for (const s of spaces) if (!B.conns.has(s.handle)) readConns(s.handle);
  return section(t("agents"), h("div", { class: "list conns" }, connParts(spaces)));
}

function drawConns(to) {
  const list = B.view === "me" ? B.content.querySelector(".conns") : null;
  if (!list) return;
  const had = deepFocus(B.root);
  const inside = had && list.contains(had);
  const at = inside ? had.dataset : {};
  const same = ["how", "end", "choose", "turn", "copy", "sure"].filter((k) => at[k]).map((k) => `[data-${k}="${qs(at[k])}"]`)[0];
  put(list, connParts(connSpaces()));
  const next = (to && (inside || !had || !B.content.contains(had))) || same ? list.querySelector(to || same) : null;
  if (next) next.focus({ preventScroll: true });
}

function connParts(spaces) {
  const mine = B.connsMine;
  const linked = [...B.conns.values()].map((held) => held.data && held.data.connect).find((c) => c && c.shared) || null;
  const alone = !mine && spaces.length === 1 ? (B.conns.get(spaces[0].handle) || {}).data : null;
  const connect = (mine && mine.data && mine.data.connect) || linked || (alone && alone.connect) || null;
  const one = !!mine || !!linked;
  return [
    h("div", { class: "connintro" }, h("b", { text: tc("conns_use") }), h("span", { class: "faint small", text: t(one ? "conns_one" : "conns_help") })),
    connect ? connWays("p99", connect) : null,
    mine ? connMine(mine) : null,
    spaces.map((s) => connRoom(s, !!mine)),
  ];
}

function connHead(name, note, handle) {
  return h("div", { class: "srow connhead" }, h("span", { class: "who-name" }, handle ? spaceBadge(handle, name, 24) : null, h("b", { class: "el", text: name })), note ? h("span", { class: "faint small", text: note }) : null);
}

function connSaid(text, alert, ...more) {
  return h("div", { class: "srow connsaid faint", role: alert ? "alert" : "status" }, h("span", { class: "grow", text }), ...more);
}

function connMine(mine) {
  const d = mine.data;
  return h("div", { class: "connspace", role: "group", "aria-label": t("conns_mine"), "data-conns": "p99" }, connHead(t("conns_mine")),
    d ? (d.connections.length ? d.connections.map((c) => connLinked(c, d.spaces || [])) : connSaid(t("conns_nothing")))
      : mine.why ? connSaid(mine.why, true, h("button", { type: "button", class: "btn small", "data-turn": "again", text: t("conns_again"), onclick: () => { readMine(); drawConns(); } }))
        : connSaid(t("conns_reading")));
}

function connRoom(s, mine) {
  const held = B.conns.get(s.handle) || { data: null, why: "" };
  const d = held.data;
  const linked = !!(d && d.connect && d.connect.shared);
  const rows = d ? d.connections.filter((c) => !(mine && c.shared && c.yours && !B.connsMine.why)) : [];
  if (mine && !held.why && (!d || (linked && !rows.length))) return null;
  const everyone = d && t(!d.everyone ? "conns_yours" : mine && linked && !B.connsMine.why ? "conns_others" : "conns_everyone");
  return h("div", { class: "connspace", role: "group", "aria-label": s.name, "data-conns": s.handle },
    connHead(mine ? s.name : t("conns_here"), everyone, mine ? s.handle : ""),
    !d ? connSaid(held.why || t("conns_reading"), !!held.why)
      : rows.length ? rows.map((c) => connRow(s, c)) : connSaid(tc(d.everyone ? "conns_none" : "conns_none_yours")),
    !d ? null : linked ? (mine ? null : connSaid(t("conns_choose"), false, h("a", { class: "btn small", href: new URL("/", d.connect.address).href, text: t("conns_open") })))
      : !d.connect ? connSaid(tc("connect_none")) : mine ? [connSaid(t("connect_own")), connWays(s.handle, d.connect)] : null);
}

function readMine(to) {
  const was = B.connsMine;
  const run = B.connsMine = { data: was ? was.data : null, why: "" };
  return Promise.resolve().then(() => B.ctx.connections.shared.read()).then((d) => {
    if (!d || !Array.isArray(d.connections)) throw new Error("");
    run.data = d;
  }).catch((e) => { run.data = null; run.why = t("conns_failed_mine", { why: (e && e.message) || "" }).trim(); }).then(() => { if (B.connsMine === run) drawConns(to); });
}

function rereadConns(to) {
  readMine(to);
  for (const s of connSpaces()) readConns(s.handle);
}

function connSure(id, words, end, done) {
  return h("div", { class: "srow space-sure", "data-conn": id, role: "alert" },
    h("span", { class: "grow small", text: words }),
    h("span", { class: "space-acts" },
      h("button", { type: "button", class: "btn small danger", "data-sure": "end", text: t("disconnect"), onclick: (e) => pressing(e.currentTarget, () => Promise.resolve().then(end).then(() => note(t("disconnected", { client: done.client })), (why) => note((why && why.message) || t("retry"), true)).then(() => { B.ending = ""; drawConns("[data-how]"); done.then(); })) }),
      h("button", { type: "button", class: "btn small ghost", "data-sure": "cancel", text: t("cancel"), onclick: () => { B.ending = ""; drawConns(`[data-end="${qs(id)}"]`); } })));
}

function connWhen(c) {
  return c.ended_at ? t("conn_ended", { day: dayWord(c.ended_at) }) : t("conn_since", { day: dayWord(c.started_at) }) + " · " + usedWord(c.last_used_at);
}

function connLinked(c, usable) {
  const id = "p99/" + c.id;
  const on = c.spaces.filter((s) => !s.ended_at);
  const from = B.ctx.connections.shared;
  if (B.ending === id && !c.ended_at) return connSure(id, on.length > 1 ? t("disconnect_all", { client: c.client, n: on.length }) : on.length ? t("disconnect_one", { client: c.client, name: on[0].name }) : t("disconnect_sure_you", { client: c.client }), () => from.end(c.id), { client: c.client, then: () => rereadConns() });
  const open = B.choosing === id && !c.ended_at;
  const turn = (s, kept) => (e) => {
    if (kept && on.length === 1) { B.ending = id; return drawConns(`[data-conn="${qs(id)}"] [data-sure=cancel]`); }
    return pressing(e.currentTarget, () => Promise.resolve().then(() => (kept ? from.remove(c.id, s.space) : from.add(c.id, s.space, c.kind)))
      .then(() => { note(t(kept ? "conn_taken" : "conn_added", { client: c.client, name: s.name })); }, (why) => note((why && why.message) || t("retry"), true)).then(() => rereadConns(`[data-turn="${qs(id + "/" + s.space)}"]`)));
  };
  const joined = new Set(connSpaces().map((s) => s.handle));
  const places = on.map((s) => ({ s, on: true })).concat(usable.filter((s) => !on.some((x) => x.space === s.space)).map((s) => ({ s, on: false })));
  return h("div", { class: "connone", "data-conn": id },
    h("div", { class: "srow conn" },
      h("span", { class: "spark connmark", "aria-hidden": "true", html: agentSvg(c.via) }),
      h("span", { class: "grow" }, h("b", { text: c.client }), h("span", { class: "faint small", text: connWhen(c) }),
        open || c.ended_at || !on.length ? null : h("span", { class: "connuses" }, on.map((s) => h("span", { class: "connuse small" }, spaceBadge(s.space, s.name, 16), h("span", { class: "el", text: s.name }))))),
      c.ended_at ? null : h("span", { class: "space-acts" },
        h("button", { type: "button", class: "btn small", "data-choose": id, "aria-expanded": String(open), "aria-label": open ? null : t("conn_spaces_name", { client: c.client }), text: t(open ? "conn_spaces_done" : "conn_spaces"), onclick: () => { B.choosing = open ? "" : id; drawConns(`[data-choose="${qs(id)}"]`); } }),
        h("button", { type: "button", class: "btn small ghost", "data-end": id, "aria-label": t("disconnect_name_you", { client: c.client }), text: t("disconnect"), onclick: () => { B.ending = id; drawConns(`[data-conn="${qs(id)}"] [data-sure=cancel]`); } }))),
    open ? h("div", { class: "connplaces" }, places.map(({ s, on: kept }) => h("div", { class: "srow connplace", "data-place": s.space, "data-on": kept ? "" : null },
      spaceBadge(s.space, s.name, 24),
      h("span", { class: "grow" }, h("span", { class: "el", text: s.name }), h("span", { class: "faint small", text: t(kept ? "conn_may" : joined.has(s.space) ? "conn_not" : "conn_join") })),
      kept || joined.has(s.space) ? h("button", { type: "button", class: "btn small" + (kept ? " ghost" : ""), "data-turn": id + "/" + s.space, "aria-label": t(kept ? "conn_off_name" : "conn_add_name", { client: c.client, name: s.name }), text: t(kept ? "conn_off" : "conn_add"), onclick: turn(s, kept) })
        : h("a", { class: "btn small", href: "/" + s.space, text: t("join") })))) : null);
}

function readConns(handle) {
  const run = B.conns;
  const was = run.get(handle);
  run.set(handle, { data: was ? was.data : null, why: "" });
  Promise.resolve().then(() => B.ctx.connections.read(handle)).then((d) => {
    run.set(handle, d && Array.isArray(d.connections) ? { data: d, why: "" } : { data: null, why: t("conns_old") });
  }, (e) => {
    run.set(handle, { data: null, why: e && e.status === 404 ? t("conns_old") : t("conns_failed", { why: (e && e.message) || "" }).trim() });
  }).then(() => { if (B.conns === run) drawConns(); });
}

function dayWord(iso) { return new Date(Date.parse(iso)).toLocaleDateString("en-US", { month: "short", day: "numeric" }); }

function usedWord(iso) {
  if (!iso) return t("conn_unused");
  const word = ago(iso);
  return word === "now" ? t("conn_used_now") : /^\d+[mhd]$/.test(word) ? t("conn_used", { ago: word }) : t("conn_used_on", { day: word });
}

function connRow(s, c) {
  const id = s.handle + "/" + c.id;
  const who = c.yours ? t("conn_you") : [c.person.name, c.person.username && "@" + c.person.username].filter(Boolean).join(" ") || t("someone");
  if (B.ending === id && !c.ended_at) return connSure(id, t(c.shared ? (c.yours ? "disconnect_here_you" : "disconnect_here") : c.yours ? "disconnect_sure_you" : "disconnect_sure", { client: c.client, who, name: s.name }), () => B.ctx.connections.end(s.handle, c.id), { client: c.client, then: () => { readConns(s.handle); if (B.connsMine) readMine(); } });
  return h("div", { class: "srow conn", "data-conn": id },
    h("span", { class: "spark connmark", "aria-hidden": "true", html: agentSvg(c.via) }),
    h("span", { class: "grow" }, h("span", { class: "el" }, h("b", { text: c.client }), " · " + who),
      h("span", { class: "faint small", text: connWhen(c) })),
    c.ended_at ? null : h("button", { type: "button", class: "btn small ghost", "data-end": id, "aria-label": t(c.yours ? "disconnect_name_you" : "disconnect_name", { client: c.client, who }), text: t("disconnect"), onclick: () => { B.ending = id; drawConns(`[data-conn="${qs(id)}"] [data-sure=cancel]`); } }));
}

function copyButton(text, said, name) {
  return h("button", { type: "button", class: "btn small", "data-copy": text, "aria-label": name, text: t("copy"), onclick: () => {
    Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(text)).then(() => note(t(said)), () => {});
  } });
}

function connWays(ref, connect) {
  const name = t("connect_address", { name: connect.name });
  return h("div", { class: "connways", "data-ways": ref },
    h("div", { class: "connline connaddr" }, h("code", { text: connect.address }), copyButton(connect.address, "copied_address", t("copy") + ": " + name)),
    connect.ways.map((way) => {
      const id = ref + "/" + way.client;
      const open = B.how === id;
      return [h("button", { type: "button", class: "srow link", "data-how": id, "aria-expanded": String(open), onclick: () => { B.how = open ? "" : id; drawConns(`[data-how="${qs(id)}"]`); } },
        h("span", { class: "who-name" }, h("span", { class: "spark connmark", "aria-hidden": "true", html: agentSvg(way.via) }), h("span", { text: way.client })), icon("fold", 16)),
      open ? h("div", { class: "connhow", "data-way": way.client },
        way.note ? h("p", { class: "faint small", text: way.note }) : null,
        h("ol", {}, way.steps.map((step, i) => h("li", {}, step, i === 0 && way.command ? h("div", { class: "connline" }, h("code", { text: way.command }), copyButton(way.command, "copied_command", t("copy") + ": " + way.client)) : null)))) : null];
    }));
}

function paintPickbar() {
  const n = B.picked.size;
  B.pickbar.hidden = !n;
  if (!n) return put(B.pickbar, );
  put(B.pickbar, h("span", { class: "strong", text: t("selected", { n }) }),
    h("button", { type: "button", class: "btn primary", text: t("move_picked"), onclick: () => lanePicker([...B.picked]) }),
    mine() ? h("span", { class: "pickmarks", role: "group" }, ["check", "cross", "none"].map((m) => h("button", { type: "button", class: "btn ghost icon pickmark p99-seat", "data-mark": m, "aria-label": t(m === "none" ? "clear_mark" : m), onclick: () => markPicked(m === "none" ? null : m) }, markGlyph(m)))) : null,
    mine() ? h("button", { type: "button", class: "btn ghost", text: t("drop"), onclick: () => markPicked("drop") }) : null,
    h("button", { type: "button", class: "btn ghost", text: t("clear_pick"), onclick: () => { B.picked.clear(); paint(); } }));
}

function addCard(from) {
  if (typeof B.ctx.add === "function") B.ctx.add(from);
}

function find(id) { return B.data ? B.data.cards.find((c) => idOf(c) === id) || null : null; }

function enter(c, from) {
  if (!c) return;
  const id = idOf(c);
  B.opened = typeof B.ctx.cardId === "function" ? B.ctx.cardId(c.key) && id : id;
  if (typeof B.ctx.item === "function") B.ctx.item(id, from || null);
}

function tap(e) {
  if (B.downAt && e.detail !== 0 && e.timeStamp - B.downAt >= PICK_MS) B.swallow = true;
  B.downAt = 0;
  if (B.swallow && e.detail !== 0) { B.swallow = false; e.preventDefault(); e.stopPropagation(); return; }
  B.swallow = false;
  const card = e.target.closest(".p99-card");
  if (!card) {
    if (B.picked.size && e.target.closest(".lanes") && !e.target.closest("button,a,input,select,label")) { B.picked.clear(); paint(); }
    return;
  }
  if (e.target.closest("button,a,input,select")) return;
  const id = card.dataset.id;
  if (e.ctrlKey || e.metaKey || e.shiftKey || (B.picked.size && !e.target.closest(".line,.waitgrid"))) {
    if (!mine()) return;
    pickCard(card);
    return;
  }
  const c = card.p99Row || find(id);
  if (c) enter(c, card);
}

function pickCard(card, on) {
  const id = card.dataset.id;
  const now = on == null ? !B.picked.has(id) : on;
  if (now) B.picked.add(id); else B.picked.delete(id);
  card.toggleAttribute("data-picked", now);
  if (now && navigator.vibrate) navigator.vibrate(10);
  if (B.say) B.say.textContent = t(now ? "picked_one" : "unpicked", { card: card.dataset.key || id });
  paintPickbar();
}

function tileKeys(e) {
  const card = e.target.closest && e.target.closest(".p99-card");
  if (!card || e.target !== card) return;
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    const c = card.p99Row || find(card.dataset.id);
    if (c) enter(c, card);
  }
}

function press(e) {
  if (e.button !== 0 || !mine()) return;
  const card = e.target.closest(".tile.p99-card:not(.wrow)");
  if (card && !e.target.closest("button,a,input,select")) {
    return startDrag(e, card);
  }
  const row = e.target.closest(".rlist .rrow[data-project]");
  if (row && B.strip && B.strip.move && !B.strip.auto) return startSort(e, row);
}

function startDrag(e, card) {
  const touch = e.pointerType !== "mouse";
  const d = { card, id: card.dataset.id, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, pointer: e.pointerId, touch, up: false, lift: 0, pick: 0, p0: e.pressure || 0 };
  B.drag = d;
  const move = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    const far = Math.hypot(ev.clientX - d.x, ev.clientY - d.y);
    if (d.pick && far > (touch ? 8 : 4)) { clearTimeout(d.pick); d.pick = 0; }
    if (d.pick && touch && ev.pressure >= 0.8 && ev.pressure - d.p0 >= 0.3) { clearTimeout(d.pick); d.pick = 0; return held(d); }
    if (!d.up) {
      d.px = ev.clientX;
      d.py = ev.clientY;
      if (far <= (touch ? 10 : 5)) return;
      if (touch) return cleanup();
      lift(d, ev);
    }
    ev.preventDefault();
    follow(d, ev);
  };
  const up = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    if (d.up) {
      ev.preventDefault();
      if (d.moved || !d.touch) drop(d);
      else endDrag(false);
    } else if (B.drag === d && !B.picked.size && !ev.ctrlKey && !ev.metaKey && !ev.shiftKey && typeof B.ctx.ahead === "function") B.ctx.ahead(d.id, d.card);
    cleanup();
  };
  const cleanup = () => {
    clearTimeout(d.lift);
    clearTimeout(d.pick);
    d.lift = d.pick = 0;
    removeEventListener("pointermove", move, true);
    removeEventListener("pointerup", up, true);
    removeEventListener("pointercancel", cancel, true);
    if (B.drag === d && !d.up) B.drag = null;
  };
  const cancel = (ev) => { if (ev.pointerId !== d.pointer) return; if (d.up) endDrag(true); cleanup(); };
  d.cleanup = cleanup;
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", up, true);
  addEventListener("pointercancel", cancel, true);
  if (touch) d.lift = setTimeout(() => { d.lift = 0; if (B.drag === d) lift(d, { clientX: d.px, clientY: d.py }); }, LIFT_MS);
  d.pick = setTimeout(() => { d.pick = 0; if (B.drag === d) held(d); }, PICK_MS);
}

function held(d) {
  if (d.up) endDrag(false);
  else d.cleanup();
  B.held = true;
  B.swallow = true;
  if (!B.picked.has(d.id)) pickCard(d.card, true);
}

function lift(d, ev) {
  if (d.up) return;
  d.up = true;
  clearTimeout(d.lift);
  const r = d.card.getBoundingClientRect();
  d.dx = d.x - r.left;
  d.dy = d.y - r.top;
  d.many = B.picked.has(d.id) && B.picked.size > 1 ? [...B.picked] : null;
  d.carried = d.many ? d.many.map((id) => B.content.querySelector(`.p99-card[data-id="${qs(id)}"]`)).filter(Boolean) : [d.card];
  const list = d.card.parentNode;
  const sibs = [...list.querySelectorAll(":scope > .p99-card")].filter((k) => k === d.card || !d.carried.includes(k));
  const at = sibs.indexOf(d.card);
  d.home = { word: d.card.closest(".p99-col") ? d.card.closest(".p99-col").dataset.word : null, prev: at > 0 ? sibs[at - 1].dataset.id : null, next: sibs[at + 1] ? sibs[at + 1].dataset.id : null };
  const ghost = d.card.cloneNode(true);
  ghost.classList.add("ghost", "p99-ghost");
  if (d.many) ghost.classList.add("stack");
  ghost.removeAttribute("tabindex");
  ghost.removeAttribute("data-picked");
  ghost.setAttribute("aria-hidden", "true");
  ghost.style.width = r.width + "px";
  if (d.many) ghost.append(h("span", { class: "count", text: shortNum(d.many.length) }));
  d.gw = r.width;
  B.el.append(ghost);
  d.ghost = ghost;
  motion(ghost, [{ scale: "1" }, { scale: "1.03" }], { duration: 160, easing: EASE, fill: "forwards" });
  for (const k of d.carried) k.classList.add("lifted");
  d.slot = h("div", { class: "slot", style: { height: r.height + "px" } });
  B.el.setAttribute("data-dragging", "");
  if (d.touch) {
    try { d.card.releasePointerCapture(d.pointer); } catch (x) {}
    if (navigator.vibrate) navigator.vibrate(8);
  } else for (const sel of [document, B.root]) if (sel.getSelection) { const s = sel.getSelection(); if (s) s.removeAllRanges(); }
  follow(d, ev.clientX != null ? ev : { clientX: d.x, clientY: d.y });
  d.auto = requestAnimationFrame(function step() { autoScroll(d); d.auto = requestAnimationFrame(step); });
}

function targetAt(x, y) {
  const at = B.root.elementFromPoint ? B.root.elementFromPoint(x, y) : document.elementFromPoint(x, y);
  if (!at) return null;
  const tab = at.closest(".lanetabs [data-lane]");
  if (tab) return { tab, word: tab.dataset.lane };
  const col = at.closest(".p99-col");
  if (col) return { col, word: col.dataset.word };
  return null;
}

function follow(d, ev) {
  d.px = ev.clientX;
  d.py = ev.clientY;
  if (Math.hypot(ev.clientX - d.x, ev.clientY - d.y) > 10) d.moved = true;
  const pad = d.gw * 0.015 + 3;
  const gx = Math.max(pad, Math.min(ev.clientX - d.dx, innerWidth - d.gw - pad));
  d.ghost.style.transform = `translate(${gx}px, ${ev.clientY - d.dy}px) rotate(1.5deg)`;
  const hit = targetAt(ev.clientX, ev.clientY);
  for (const e of B.root.querySelectorAll(".is-target")) if (!hit || (e !== hit.col && e !== hit.tab)) e.classList.remove("is-target");
  d.word = hit ? hit.word : null;
  for (const b of B.root.querySelectorAll(".lanetabs [data-lane]")) b.toggleAttribute("data-target", b.dataset.lane === d.word);
  if (!hit) { d.slot.remove(); return; }
  (hit.col || hit.tab).classList.add("is-target");
  if (hit.tab) { d.slot.remove(); d.before = null; d.after = null; return; }
  const list = hit.col.querySelector(".p99-cards");
  if (d.many) { if (list.firstChild !== d.slot) list.prepend(d.slot); d.before = null; d.after = null; return; }
  const kids = [...list.querySelectorAll(":scope > .p99-card:not(.lifted)")];
  let next = null;
  for (const k of kids) { const r = k.getBoundingClientRect(); if (ev.clientY < r.top + r.height / 2) { next = k; break; } }
  const em = next || list.querySelector(":scope > .empty, :scope > .more");
  if (d.slot.parentNode !== list || d.slot.nextSibling !== em) list.insertBefore(d.slot, em);
  d.before = next ? next.dataset.id : null;
  d.after = !next && kids.length ? kids[kids.length - 1].dataset.id : null;
}

function autoScroll(d) {
  if (!d.up || d.px == null) return;
  const L = B.lanesEl;
  if (L && L.isConnected) {
    const r = L.getBoundingClientRect();
    if (narrow()) dwell(d, L, r);
    else {
      const zone = 56;
      const v = d.px < r.left + zone ? -(r.left + zone - d.px) / zone : d.px > r.right - zone ? (d.px - r.right + zone) / zone : 0;
      if (v) L.scrollLeft += Math.sign(v) * (3 + 22 * Math.min(1, v * v));
    }
  }
  const hit = targetAt(d.px, d.py);
  const list = hit && hit.col && hit.col.querySelector(".p99-cards");
  if (list) {
    const r = list.getBoundingClientRect(), zone = Math.min(64, r.height / 4);
    const v = d.py < r.top + zone ? -(r.top + zone - d.py) / zone : d.py > r.bottom - zone ? (d.py - r.bottom + zone) / zone : 0;
    if (v) list.scrollTop += Math.sign(v) * (2 + 20 * Math.min(1, v * v));
  }
  const at = (L ? L.scrollLeft : 0) + "," + (list ? list.scrollTop : 0) + "," + (list ? list.dataset.word : "");
  if (at !== d.at) { d.at = at; follow(d, { clientX: d.px, clientY: d.py }); }
}

function dwell(d, L, r) {
  const w = L.clientWidth;
  const side = d.px < r.left + SIDE ? -1 : d.px > r.right - SIDE ? 1 : 0;
  const to = Math.round(L.scrollLeft / (w || 1)) + side;
  const board = L.parentNode;
  if (!side || !w || to < 0 || to >= L.children.length) {
    d.dwell = 0;
    if (board) board.removeAttribute("data-edge");
    return;
  }
  const now = performance.now();
  if (!d.dwell) d.dwell = now;
  if (board) board.setAttribute("data-edge", side < 0 ? "left" : "right");
  if (now - d.dwell < DWELL_MS) return;
  d.dwell = now + 400;
  L.scrollTo({ left: to * w, behavior: scrolling() });
}

function endDrag(cancelled) {
  const d = B.drag;
  if (!d) return;
  B.drag = null;
  cancelAnimationFrame(d.auto);
  if (d.cleanup) d.cleanup();
  if (d.ghost) d.ghost.remove();
  if (d.slot) d.slot.remove();
  for (const k of d.carried || [d.card]) k.classList.remove("lifted");
  for (const e of B.root.querySelectorAll(".is-target")) e.classList.remove("is-target");
  for (const e of B.root.querySelectorAll("[data-target]")) e.removeAttribute("data-target");
  for (const e of B.root.querySelectorAll("[data-edge]")) e.removeAttribute("data-edge");
  B.el.removeAttribute("data-dragging");
  if (d.up) B.swallow = true;
  if (cancelled || B.later) { B.later = false; paint(); }
}

function drop(d) {
  const { word, before, after, many, home } = d;
  const g = d.ghost;
  const at = d.slot && d.slot.isConnected ? d.slot.getBoundingClientRect() : null;
  d.ghost = null;
  const opened = word && B.lanesEl ? B.lanesEl.querySelector(".p99-col.thin.is-target") : null;
  endDrag(false);
  if (opened) opened.classList.add("held");
  if (g) land(g, at);
  if (!word) return paint();
  if (many) return moveMany(many, word);
  if (home && word === home.word && (before ? before === home.next : after ? after === home.prev && !home.next : true)) return paint();
  moveCard(d.id, word, before, after);
}

function land(g, at) {
  const done = () => g.remove();
  const from = g.style.transform;
  const to = at ? `translate(${at.left}px, ${at.top}px) rotate(0deg)` : from;
  const a = motion(g, [{ transform: from, scale: "1.03", opacity: 1 }, { transform: to, scale: at ? "1" : "0.92", opacity: at ? 1 : 0 }], { duration: 170, easing: EASE, fill: "forwards" });
  a.finished.then(done, done);
}

function keyBetween(lo, hi) {
  if (lo != null) return String(lo) + "\u0001";
  if (hi != null) return "\u0001";
  return "a0";
}

function moveCard(id, word, before, after) {
  const c = find(id);
  const to = laneOfWord(word);
  if (!c || !to) return paint();
  const from = lanes()[laneAt(c)];
  const was = { status: c.status, label: c.label, order: c.order, done_at: c.done_at };
  const peers = B.data.cards.filter((x) => x !== c && laneAt(x) === lanes().indexOf(to)).sort(laneOrder);
  if (from === to && !before && !after && peers.length) after = idOf(peers[peers.length - 1]);
  if (from !== to && !before && !after) before = peers.length ? idOf(peers[0]) : null;
  const bi = before ? peers.findIndex((x) => idOf(x) === before) : -1;
  const ai = after ? peers.findIndex((x) => idOf(x) === after) : -1;
  const near = bi >= 0 ? [peers[bi - 1], peers[bi]] : ai >= 0 ? [peers[ai], peers[ai + 1]] : [peers[peers.length - 1], null];
  c.status = to.word;
  c.label = to.label;
  c.order = keyBetween(near[0] ? near[0].order : null, near[1] ? near[1].order : null);
  if (closes(to) && !closes(from)) c.done_at = new Date(clock()).toISOString();
  B.data.cards.sort(laneOrder);
  paint();
  const body = { key: id, from: from ? from.label : to.label, to: to.word };
  if (before) body.before = before; else if (after) body.after = after;
  B.ctx.call("POST", "/move", JSON.stringify(body)).then((r) => {
    if (r && r.card && "order" in r.card) { c.order = r.card.order; B.data.cards.sort(laneOrder); paint(); }
    if (from !== to) note(t("moved_to", { card: c.key, lane: to.label }));
  }, (err) => {
    if (err && err.status === 401) return close();
    Object.assign(c, was);
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 409) { note(err.message || t("moved"), true); return refresh(); }
    note(t("move_failed", { card: c.key }) + (err && err.status && err.message ? " " + err.message : ""), true);
  });
}

function moveMany(ids, word) {
  const to = laneOfWord(word);
  if (!to) return paint();
  const was = new Map();
  ids.forEach((id, i) => {
    const c = find(id);
    if (!c) return;
    was.set(id, { status: c.status, label: c.label, order: c.order, done_at: c.done_at });
    if (closes(to) && !closes(lanes()[laneAt(c)])) c.done_at = new Date(clock()).toISOString();
    c.status = to.word;
    c.label = to.label;
    c.order = "\u0001" + String(i).padStart(4, "0");
  });
  B.picked.clear();
  B.data.cards.sort(laneOrder);
  paint();
  const back = (list) => { for (const id of list) { const c = find(id), w = was.get(id); if (c && w) Object.assign(c, w); } };
  const parts = [];
  for (let i = 0; i < ids.length; i += MOVE_KEYS) parts.unshift(ids.slice(i, i + MOVE_KEYS));
  const got = [];
  parts.reduce((p, keys) => p.then(() => B.ctx.call("POST", "/move", JSON.stringify({ keys, lane: to.word })).then((r) => { got.push(...((r && r.cards) || [])); })), Promise.resolve()).then(() => {
    const ok = new Set();
    for (const x of got) if (x && !x.error) { ok.add(x.key); const c = find(x.key); if (c && "order" in x) c.order = x.order; }
    const bad = ids.filter((id) => !ok.has(id));
    back(bad);
    B.data.cards.sort(laneOrder);
    paint();
    note(bad.length ? t("moved_some", { n: ids.length - bad.length, all: ids.length }) : t("moved_all", { n: ids.length, lane: to.label }), !!bad.length);
  }, (err) => {
    if (err && err.status === 401) return close();
    const ok = new Set(got.filter((x) => x && !x.error).map((x) => x.key));
    back(ids.filter((id) => !ok.has(id)));
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 409) { note(err.message || t("moved"), true); return refresh(); }
    note((err && err.message) || t("move_failed", { card: ids.length }), true);
  });
}

function lanePicker(ids, anchor) {
  const one = ids.length === 1 ? find(ids[0]) : null;
  const here = one ? laneAt(one) : -1;
  picker({
    title: one ? t("move_to", { key: one.key }) : t("move_picked"),
    cursor: Math.max(0, here),
    entries: lanes().map((l, i) => ({ value: l.word, label: l.label, key: String(i + 1), current: i === here, tint: laneInk(i) })),
    anchor: anchor && anchor.isConnected ? anchor : null,
    pick: (entry) => {
      if (one) { if (laneAt(one) !== lanes().findIndex((l) => l.word === entry.value)) moveCard(ids[0], entry.value, null, null); }
      else moveMany(ids, entry.value);
    },
  });
}

function cardMenu(c, anchor) {
  const l = lanes()[laneAt(c)];
  const entries = [];
  if (mine()) entries.push({ value: "move", label: t("move_lane"), icon: "lanes" });
  if (mine() && !closes(l)) entries.push({ value: "drop", label: t("drop"), icon: "archive" });
  if (mine() && markable(l)) {
    if (c.mark !== "check") entries.push({ value: "check", label: "", aria: t("check"), mark: markGlyph("check") });
    if (c.mark !== "cross") entries.push({ value: "cross", label: "", aria: t("cross"), mark: markGlyph("cross") });
    if (c.mark === "check" || c.mark === "cross") entries.push({ value: "clear", label: "", aria: t("clear_mark"), mark: markGlyph("none") });
  }
  if (B.view === "waiting" ? waitsOf(c) && !c.pinned : c.mention) entries.push({ value: "seen", label: t("seen"), icon: "eye" });
  entries.push({ value: c.pinned ? "unpin" : "pin", label: t(c.pinned ? "unpin" : "pin"), icon: c.pinned ? "unpin" : "pin" });
  entries.push({ value: "copy", label: t("copy_link"), icon: "link" });
  picker({ title: c.key + " · " + c.title, entries, cursor: 0, anchor: anchor && anchor.isConnected ? anchor : null, pick: (e) => {
    if (e.value === "move") return lanePicker([idOf(c)], anchor);
    if (e.value === "check") return setMark(c, "check", "");
    if (e.value === "clear") return setMark(c, null, "");
    if (e.value === "cross") return askWhy([c], false);
    if (e.value === "drop") return askWhy([c], true);
    if (e.value === "seen") return seenCard(c);
    if (e.value === "pin" || e.value === "unpin") return pinCard(c, e.value === "pin");
    if (e.value === "copy") {
      const url = typeof B.ctx.link === "function" ? B.ctx.link(c) : location.origin + "/" + (c.space ? c.space + "/" : "") + c.key;
      Promise.resolve(navigator.clipboard && navigator.clipboard.writeText(url)).then(() => note(t("copied")), () => {});
    }
  } });
}

function newProject(anchor) {
  const places = addPlaces();
  if (!places.length) return;
  const now = B.strip && B.strip.now ? (B.strip.list || []).find((p) => p.name === B.strip.now) : null;
  const first = Math.max(0, now ? places.findIndex((p) => p.handle === now.space) : 0);
  const where = places.length > 1 ? h("select", { name: "space", "aria-label": t("project_space") }, places.map((p, i) => h("option", { value: p.handle, selected: i === first, text: p.name }))) : null;
  const input = h("input", { type: "text", class: "field", name: "project", maxlength: "40", autocomplete: "off", placeholder: t("project_name"), "aria-label": t("project_name") });
  const said = h("p", { class: "said small", role: "alert", hidden: true });
  const send = h("button", { type: "submit", class: "btn primary", text: t("add_project") });
  const form = h("form", { class: "why add-project-form", novalidate: true }, where ? h("label", { class: "where" }, h("span", { class: "small faint", text: t("project_space") }), dropdown(where)) : null, input, said, h("div", { class: "row" }, h("button", { type: "button", class: "btn ghost", text: t("cancel"), onclick: () => shutOver() }), send));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) { input.setAttribute("aria-invalid", "true"); input.focus(); return; }
    said.hidden = true;
    pressing(send, () => Promise.resolve(B.ctx.addProject(name, where ? where.value : places[0].handle)).then((made) => {
      shutOver();
      note(t("project_added", { name: made || name }));
    }, (err) => {
      said.textContent = (err && err.message) || t("load_failed");
      said.hidden = false;
      input.focus();
    }));
  });
  overlay(t("new_project"), form, input, { anchor: anchor && anchor.isConnected ? anchor : null });
}

function askWhy(list, dropping) {
  const input = h("input", { type: "text", class: "field", name: "why", maxlength: "2000", autocomplete: "off", placeholder: t("cross_why"), "aria-label": t("cross_why") });
  const form = h("form", { class: "why", novalidate: true }, input, h("div", { class: "row" }, h("button", { type: "button", class: "btn ghost", text: t("cancel"), onclick: () => shutOver() }), dropping ? h("button", { type: "submit", class: "btn primary", text: t("drop_send") }) : h("button", { type: "submit", class: "btn primary" }, markDot("cross"), h("span", { text: t("cross_send") }))));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const said = input.value.trim();
    if (!said) { input.setAttribute("aria-invalid", "true"); input.focus(); return; }
    shutOver();
    if (list.length > 1) { B.picked.clear(); paint(); }
    list.forEach((c) => (dropping ? dropCard(c, said) : setMark(c, "cross", said)));
  });
  const what = list.length === 1 ? list[0].key : t("selected", { n: list.length });
  if (dropping) form.prepend(h("p", { class: "faint small", text: t("drop_says") }));
  overlay(dropping ? t("drop_title", { what }) : t("cross_why") + " · " + what, form, input, { mark: "cross" });
}

function easeWaiting() {
  if (B.view === "waiting") B.ease = true;
}

function dropCard(c, why) {
  const mark = "cross";
  const to = lanes().find(closes);
  if (!to) return;
  const id = idOf(c);
  const was = { status: c.status, label: c.label, order: c.order, done_at: c.done_at, mark: c.mark };
  c.status = to.word;
  c.label = to.label;
  c.order = "\u0001";
  c.done_at = new Date(clock()).toISOString();
  c.mark = mark;
  B.data.cards.sort(laneOrder);
  easeWaiting();
  paint();
  const body = { status: to.word, mark, client_uid: crypto.randomUUID() };
  if (why) body.note = why;
  return B.ctx.call("POST", "/cards/" + encodeURIComponent(id) + "/status", JSON.stringify(body)).then(() => soon(), (err) => {
    Object.assign(c, was);
    B.data.cards.sort(laneOrder);
    paint();
    if (err && err.status === 401) return close();
    note(err && err.message ? err.message : t("mark_failed", { key: c.key }), true);
  });
}

function markPicked(mark) {
  const list = [...B.picked].map(find).filter(Boolean);
  if (mark === "cross" || mark === "drop") return askWhy(list, mark === "drop");
  B.picked.clear();
  paint();
  list.forEach((c) => setMark(c, mark, ""));
}

function setMark(c, mark, why, undo = B.view === "waiting" && !!mark) {
  const id = idOf(c);
  const was = c.mark === "check" || c.mark === "cross" ? c.mark : null;
  c.mark = mark;
  easeWaiting();
  paint();
  B.ctx.call("PATCH", "/issues/" + encodeURIComponent(id), JSON.stringify(why ? { mark, note: why } : { mark })).then(() => {
    soon();
    if (!undo) return;
    const said = t(mark) + " · " + c.key;
    if (was === "cross") note(said);
    else undoNote(said, () => setMark(find(id) || c, was, "", false));
  }, (err) => {
    c.mark = was;
    easeWaiting();
    paint();
    if (err && err.status === 401) return close();
    note(err && err.message ? err.message : t("mark_failed", { key: c.key }), true);
  });
}

function swipeRow(ev, row, c, seeable) {
  if (ev.pointerType === "mouse" || !ev.isPrimary || ev.clientX < 20) return;
  const s = { x: ev.clientX, y: ev.clientY, id: ev.pointerId, dir: 0, dx: 0, block: null, kids: [] };
  const width = row.getBoundingClientRect().width;
  const full = Math.max(56, width / 5);
  const lock = (dx) => {
    s.dir = dx > 0 ? 1 : -1;
    if (s.dir > 0 && !seeable) return false;
    const seen = s.dir > 0;
    s.block = h("div", { class: "swipeact " + (seen ? "seen" : "pin"), "aria-hidden": "true", style: { [seen ? "left" : "right"]: "0" } }, icon(seen ? "eye" : c.pinned ? "unpin" : "pin", 24));
    s.kids = Array.from(row.children);
    row.classList.add("swiping");
    row.append(s.block);
    return true;
  };
  const place = (dx, eased) => {
    const ease = eased ? `transform .22s ${EASE}, width .22s ${EASE}` : "none";
    for (const k of s.kids) { k.style.transition = ease; k.style.transform = dx ? `translateX(${dx}px)` : ""; }
    s.block.style.transition = ease;
    s.block.style.width = Math.max(Math.abs(dx), 0) + "px";
  };
  const move = (e) => {
    if (e.pointerId !== s.id) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (!s.dir) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dy) >= Math.abs(dx) || !lock(dx)) return cleanup();
    }
    e.preventDefault();
    s.dx = s.dir > 0 ? Math.max(0, dx) : Math.min(0, dx);
    place(s.dx, false);
  };
  const up = (e) => {
    if (e.pointerId !== s.id) return;
    cleanup();
    if (!s.dir) return;
    B.swallow = true;
    setTimeout(() => { B.swallow = false; }, 0);
    if (Math.abs(s.dx) >= full) {
      place(s.dir * width, true);
      return setTimeout(() => (s.dir > 0 ? seenCard(c) : pinCard(c, !c.pinned)), 200);
    }
    place(0, true);
    setTimeout(() => { if (s.block) s.block.remove(); row.classList.remove("swiping"); for (const k of s.kids) { k.style.transition = ""; k.style.transform = ""; } }, 240);
  };
  const cleanup = () => { removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); removeEventListener("pointercancel", up, true); };
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", up, true);
  addEventListener("pointercancel", up, true);
}

function undoNote(text, undo) {
  if (!B.notes) return;
  const n = h("p", { class: "toast undo", role: "status" }, h("span", { text }));
  const gone = () => { n.classList.add("out"); setTimeout(() => n.remove(), 220); };
  n.append(h("button", { type: "button", class: "btn ghost small", text: t("undo"), onclick: () => { gone(); undo(); } }));
  B.notes.append(n);
  while (B.notes.children.length > 3) B.notes.firstChild.remove();
  setTimeout(gone, 5000);
}

function seenCard(c) {
  const id = idOf(c);
  const show = (seen) => { (find(id) || c).seen = seen; B.ease = true; paint(); };
  show(true);
  B.ctx.call("POST", "/cards/" + encodeURIComponent(id) + "/dismiss", "{}").then(() => undoNote(t("seen") + " · " + c.key, () => {
    show(false);
    B.ctx.call("DELETE", "/cards/" + encodeURIComponent(id) + "/dismiss", null).then(() => soon(), (err) => failed(err, () => show(true)));
  }), (err) => failed(err, () => show(false)));
}

function pinCard(c, on) {
  const id = idOf(c);
  const was = [c.pinned, c.pinnedAt];
  c.pinned = on;
  c.pinnedAt = on ? new Date().toISOString() : null;
  B.ease = true;
  paint();
  B.ctx.call(on ? "PUT" : "DELETE", "/cards/" + encodeURIComponent(id) + "/pin", null).then((d) => {
    if (on && d && typeof d.pinned_at === "string") c.pinnedAt = d.pinned_at;
  }, (err) => failed(err, () => { [c.pinned, c.pinnedAt] = was; paint(); }));
}

function failed(err, back) {
  back();
  if (err && err.status === 401) return close();
  note(err && err.message ? err.message : t("load_failed"), true);
}

function startSort(e, row) {
  const list = row.parentNode;
  const d = { row, y: e.clientY, pointer: e.pointerId, up: false, touch: e.pointerType !== "mouse" };
  const move = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    if (!d.up) {
      if (Math.abs(ev.clientY - d.y) < 6) return;
      if (d.touch && !d.held) return cleanup();
      d.up = true;
      row.classList.add("sorting");
    }
    ev.preventDefault();
    const rows = [...list.querySelectorAll(":scope > .rrow[data-project]:not(.quiet)")].filter((r) => r.dataset.space === row.dataset.space || !B.strip.grouped);
    for (const r of rows) {
      if (r === row) continue;
      const b = r.getBoundingClientRect();
      if (ev.clientY < b.top + b.height / 2 && r.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING) { list.insertBefore(row, r); break; }
      if (ev.clientY > b.top + b.height / 2 && r.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_PRECEDING) { r.after(row); }
    }
  };
  const up = (ev) => {
    if (ev.pointerId !== d.pointer) return;
    if (d.up) {
      B.swallow = true;
      setTimeout(() => { B.swallow = false; }, 0);
      row.classList.remove("sorting");
      const ids = [...list.querySelectorAll(":scope > .rrow[data-project]:not(.quiet)")].map((r) => r.dataset.project).filter(Boolean);
      Promise.resolve(B.strip.move(ids)).then(() => paint(), () => paint());
    }
    cleanup();
  };
  const cleanup = () => { clearTimeout(d.hold); removeEventListener("pointermove", move, true); removeEventListener("pointerup", up, true); };
  if (d.touch) d.hold = setTimeout(() => { d.held = true; }, HOLD_MS);
  addEventListener("pointermove", move, true);
  addEventListener("pointerup", up, true);
}

function sortableRows() {}

function edgeStart(e) {
  B.edge = null;
  if (e.touches.length !== 1 || !narrow() || B.view !== "board") return;
  const p = e.touches[0];
  if (p.clientX < EDGE || p.clientX > innerWidth - EDGE) B.edge = { x: p.clientX, y: p.clientY, way: "" };
}

function edgeMove(e) {
  if (B.drag && B.drag.up) { if (e.cancelable) e.preventDefault(); return; }
  const g = B.edge;
  if (!g || e.touches.length !== 1) return;
  const p = e.touches[0], dx = Math.abs(p.clientX - g.x), dy = Math.abs(p.clientY - g.y);
  if (!g.way) { if (dx + dy < 3) return; g.way = dx > dy ? "x" : "y"; }
  if (g.way === "x" && e.cancelable) e.preventDefault();
}

export function projects(anchor) {
  const s = B.strip || (typeof B.ctx.strip === "function" && B.data ? B.ctx.strip(B.data.cards) : null);
  const w = spacesNow();
  const entries = [];
  const spaceLine = w && w.spaces.filter((x) => x.joined).length > 1 ? [{ value: "~space", label: t("spaces") + " · " + (w.pick ? (w.spaces.find((x) => x.handle === w.pick) || {}).name : t("all_spaces")), note: "", spot: w.pick || "" }] : [];
  if (s) {
    entries.push({ value: "", label: t("all_projects"), current: !s.now, note: String(openCount(inSpace)) });
    const label = (p) => s.grouped ? p.short : p.label;
    const where = (p, n) => [s.grouped ? p.group : "", n].filter(Boolean).join(" · ");
    let group = null;
    for (const p of s.list) {
      const head = s.grouped && p.space !== group ? p.group : null;
      group = p.space;
      entries.push({ heading: head, headSpace: head ? p.space : null, value: p.name, label: label(p), current: s.now === p.name, note: p.open ? String(p.open) : "", tint: projectColour(p.tint, p.space) });
    }
    for (const p of s.forgotten || []) entries.push({ value: p.name, label: label(p), current: s.now === p.name, note: where(p, p.open ? String(p.open) : ""), tint: projectColour(p.tint, p.space), forgot: true });
    (s.archived || []).forEach((p, i) => entries.push({ heading: i === 0 ? t("archived") : null, value: p.name, label: label(p), current: s.now === p.name, note: where(p, ""), tint: projectColour(p.tint, p.space) }));
  }
  if (s && adds()) entries.push({ value: "~new", label: t("new_project"), icon: "plus", tone: "add" });
  entries.push(...spaceLine);
  if (!entries.length) return;
  picker({ title: s ? s.title || t("filter_project") : t("spaces"), search: entries.length > 8, entries, anchor: anchor instanceof Element ? anchor : null, pick: (e) => {
    if (e.value === "~space") return (B.ctx.pick || B.ctx.spaces || (() => {}))();
    if (e.value === "~new") return newProject(anchor instanceof Element ? anchor : null);
    pickProject(e.value);
  } });
}

let over = null;

function shutOver() {
  const o = over;
  if (!o) return;
  over = null;
  o.unwatch();
  removeEventListener("keydown", o.keys, true);
  if (o.anchor) o.anchor.setAttribute("aria-expanded", "false");
  o.back.classList.add("out");
  setTimeout(() => o.back.remove(), 160);
  if (o.from && o.from.isConnected) o.from.focus({ preventScroll: true });
}

function overlay(title, body, focus, o = {}) {
  shutOver();
  const at = o.anchor && o.anchor.isConnected && !narrow() ? o.anchor.getBoundingClientRect() : null;
  const box = h("div", { class: "dialog p99-pickbox" + (at ? " drop" : o.centre ? " centre" : ""), role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" },
    h("div", { class: "dh" }, h("h3", { class: "el" }, o.mark ? markDot(o.mark) : null, h("span", { text: title })), h("button", { type: "button", class: "btn ghost icon", "aria-label": WORDS.cancel, onclick: () => shutOver() }, icon("close"))), body);
  const back = h("div", { class: "over" + (at ? " drop" : ""), onclick: (e) => { if (e.target === back) shutOver(); } }, box);
  const keys = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shutOver(); return; }
    if (o.keys) o.keys(e);
  };
  over = { back, keys, from: deepFocus(B.root), unwatch: watchBack(shutOver) };
  addEventListener("keydown", keys, true);
  B.el.append(back);
  if (at) placeDrop(box, at, o.anchor);
  (focus || box).focus({ preventScroll: true });
  return box;
}

function placeDrop(box, at, anchor) {
  const frame = box.parentNode.getBoundingClientRect();
  const w = Math.min(Math.max(at.width, 220 * unit()), frame.width - 16);
  box.style.width = w + "px";
  const room = frame.bottom - at.bottom - 12;
  const tall = box.offsetHeight;
  const up = tall > room && at.top - frame.top > room;
  box.style.left = Math.max(8, Math.min(at.left - frame.left, frame.width - w - 8)) + "px";
  box.style.top = (up ? Math.max(8, at.top - frame.top - 4 - tall) : at.bottom - frame.top + 4) + "px";
  box.style.maxHeight = Math.max(160, up ? at.top - frame.top - 12 : room) + "px";
  box.dataset.from = up ? "below" : "above";
  if (anchor) anchor.setAttribute("aria-expanded", "true");
  over.anchor = anchor;
}

export function picker(o) {
  if (!B.el) return;
  let at = Math.max(0, o.cursor ?? o.entries.filter((e) => !e.heading || e.value !== undefined).findIndex((e) => e.current));
  let typed = "";
  let typedAt = 0;
  const items = [];
  const list = h("ul", { class: "plist", role: "listbox" });
  const find = o.search ? h("input", { type: "search", class: "field", placeholder: t("find_project"), "aria-label": t("find_project"), autocomplete: "off", spellcheck: "false" }) : null;
  const foldName = o.move ? "spaces" : "pick-" + (o.title || "");
  const foldOpen = () => !!readFolds()[foldName];
  let folded = !foldOpen();
  const tog = h("button", { type: "button", class: "prow fold", "aria-expanded": String(!folded), title: t("forgotten_spaces_tip") }, icon("waiting", 18), h("span", { class: "grow", text: t("forgotten") }), h("small"), icon("fold", 14));
  tog.addEventListener("click", () => { folded = !folded; setFold(foldName, !folded); tog.setAttribute("aria-expanded", String(!folded)); filter(); });
  const togLi = h("li", { class: "foldli" }, tog);
  let nForgot = 0;
  o.entries.forEach((entry, i) => {
    if (entry.heading) list.append(entry.headSpace ? h("li", { class: "phead pgroup", role: "presentation", "data-group": entry.headSpace }, spaceBadge(entry.headSpace, entry.heading, 16), h("span", { text: entry.heading })) : h("li", { class: "phead", role: "presentation", text: entry.heading }));
    if (entry.forgot && !togLi.isConnected) list.append(togLi);
    if (entry.forgot) nForgot++;
    const moves = !!(o.move && entry.movable);
    const counts = entry.counts ? h("span", { class: "counts" }, h("b", { class: "w", title: entry.counts[0] + " " + t("waiting"), text: shortNum(entry.counts[0]) }), h("b", { class: "o", title: entry.counts[1] + " " + SAID.open, text: shortNum(entry.counts[1]) })) : null;
    const dot = entry.mark ? entry.mark : entry.icon ? icon(entry.icon, 18) : entry.tint ? h("span", { class: "dot", style: { "--pi": entry.tint } }) : entry.spot !== undefined ? (entry.spot ? spaceBadge(entry.spot, entry.label, 24) : fanOf("", 24, 5)) : null;
    const b = h("button", { type: "button", class: "prow", role: "option", "aria-selected": String(!!entry.current), "aria-label": entry.aria || null, "data-value": entry.value, "data-forgot": entry.forgot ? "" : null },
      dot, h("span", { class: "grow" }, h("span", { class: "el lab", text: entry.label || "" }), entry.why || entry.note ? h("span", { class: "small faint el", title: entry.why || null, text: entry.note || "" }) : null),
      entry.quiet ? h("span", { class: "pill", text: entry.quiet }) : null,
      counts,
      entry.key ? h("kbd", { text: entry.key }) : null,
      entry.current ? icon("tick", 16) : null);
    if (entry.current) b.lastChild.classList.add("tick");
    if (entry.tone) b.dataset.tone = entry.tone;
    b.p99Entry = entry;
    b.addEventListener("click", () => choose(b));
    b.addEventListener("pointermove", () => point(items.indexOf(b)));
    items.push(b);
    if (moves) b.setAttribute("aria-description", t("move_space", { name: entry.label }));
    list.append(h("li", { "data-forgot": entry.forgot ? "" : null, "data-movable": moves ? "" : null }, moves ? h("span", { class: "p99-drag-grip", "aria-hidden": "true" }, glyph("grip", 18)) : null, b));
  });
  tog.querySelector("small").textContent = String(nForgot);
  const visible = () => items.filter((b) => !b.parentNode.hidden);
  const point = (n) => {
    const v = visible();
    if (!v.length) return;
    const b = items[n] && !items[n].parentNode.hidden ? items[n] : v[0];
    at = items.indexOf(b);
    for (const x of items) x.toggleAttribute("data-cursor", x === b);
    b.scrollIntoView({ block: "nearest" });
  };
  const choose = (b) => {
    shutOver();
    if (b) o.pick(b.p99Entry, items.indexOf(b));
  };
  const filter = () => {
    const q = find ? find.value : "";
    for (const b of items) b.parentNode.hidden = !fuzzy(q, b.p99Entry.label) || (!q && folded && b.p99Entry.forgot && !b.p99Entry.current);
    togLi.hidden = !nForgot || !!q;
    point(at);
  };
  if (find) find.addEventListener("input", () => { at = 0; filter(); });
  const keys = (e) => {
    if (e.altKey && o.move && (e.key === "ArrowDown" || e.key === "ArrowUp")) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const v = visible();
      const i = v.indexOf(items[at]);
      const next = v[(i + (e.key === "ArrowDown" ? 1 : -1) + v.length) % v.length];
      point(items.indexOf(next));
    } else if (e.key === "Enter") { e.preventDefault(); choose(items[at]); }
    else if (e.key === "Home" || e.key === "End") {
      e.preventDefault();
      const v = visible();
      if (v.length) point(items.indexOf(v[e.key === "Home" ? 0 : v.length - 1]));
    }
    else if (!find && /^[1-9a]$/.test(e.key) && items.some((x) => x.p99Entry.key === e.key)) {
      e.preventDefault();
      choose(items.find((x) => x.p99Entry.key === e.key));
    }
    else if (!find && e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const now = Date.now();
      typed = (now - typedAt > 700 ? "" : typed) + e.key.toLowerCase();
      typedAt = now;
      const v = visible();
      const from = v.indexOf(items[at]);
      const order = v.slice(from + 1).concat(v.slice(0, from + 1));
      const b = order.find((x) => x.p99Entry.label.toLowerCase().replace(/^[^a-z0-9]+/, "").startsWith(typed));
      if (b) { e.preventDefault(); point(items.indexOf(b)); b.focus({ preventScroll: true }); }
    }
  };
  const movable = o.move ? list.querySelectorAll("li[data-movable]").length : 0;
  const help = movable > 1 && o.help ? h("p", { class: "phelp small faint", text: o.help }) : null;
  const foot = Array.isArray(o.foot) && o.foot.length ? h("p", { class: "pfoot small faint", text: o.foot.join(" · ") }) : null;
  const acts = Array.isArray(o.actions) && o.actions.length ? h("div", { class: "pacts" }, o.actions.map((a) => h("button", { type: "button", class: "btn small", "data-act": a.id, onclick: () => { shutOver(); a.run(); } }, a.icon ? icon(a.icon, 16) : null, h("span", { text: a.label })))) : null;
  const box = overlay(o.title || "", h("div", { class: "pbody" }, find, list, help, acts, foot), find || null, { keys, centre: !!o.centre, anchor: o.anchor });
  filter();
  const mine = over;
  if (!find) requestAnimationFrame(() => { if (over === mine && items[at]) items[at].focus({ preventScroll: true }); });
  if (o.move) sortable(list, { rows: "li[data-movable]", hold: HOLD_MS, done: () => {
    items.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const order = [...list.querySelectorAll("li[data-movable] .prow")].map((b) => b.p99Entry.value);
    o.move(order);
    const fan = list.querySelector(".prow .sfan");
    if (fan) fan.replaceWith(fanOf("", 24, 5, order));
  } });
  B.pickOrder = null;
  return box;
}

const ROLES = ["owner", "editor", "viewer"];

function why(e) { return (e && (e.message || e.error)) || String(e || ""); }

export function people(handle) {
  if (!B.el || !B.ctx || typeof B.ctx.team !== "function") return;
  const w = spacesNow();
  const joined = w ? w.spaces.filter((x) => x.joined) : [];
  const sp = joined.find((x) => x.handle === handle) || (joined.length === 1 ? joined[0] : null);
  if (!sp) {
    if (!joined.length) return;
    picker({ title: t("team_pick"), centre: true, entries: joined.map((x) => ({ value: x.handle, label: x.name, spot: x.slug || x.handle })), pick: (entry) => people(entry.value) });
    return;
  }
  const owner = sp.role === "owner";
  const call = (method, path, data) => B.ctx.team(sp.handle, method, path, data);
  const st = { codes: [], projects: [], space: false, people: [], sure: null, form: null };
  const body = h("div", { class: "pbody team", "data-space": sp.handle, "data-owner": owner ? "" : null });
  const box = overlay(t("team_of", { name: sp.name }), body, null);
  box.classList.add("wide");
  const load = () => (owner
    ? call("GET", "/codes").then((d) => { st.codes = (d && d.codes) || []; st.projects = (d && d.projects) || []; st.space = !!(d && d.space); })
    : call("GET", "/people").then((d) => { st.people = (d && d.people) || []; })
  ).then(draw, (e) => put(body, h("p", { class: "team-note small faint", text: t("team_failed", { why: why(e) }) })));
  const done = (said, bad) => { note(said, bad); st.sure = null; return load(); };
  const act = (c, method, path, data, said, by) => pressing(by, () => call(method, path, data).then((d) => done(said(d || {}), false), (e) => { note(t("team_failed", { why: why(e) }), true); draw(); }));
  const ask = (c, verb) => { st.sure = { id: c.id, verb }; draw(); };
  const face = (c) => disc({ username: c.username || null, name: c.name || "", avatar: c.avatar === undefined ? undefined : c.avatar, space: sp.handle }, 32);
  const row = (c) => {
    const who = c.username || c.name;
    const sure = st.sure && st.sure.id === c.id ? st.sure.verb : null;
    const role = c.self ? h("span", { class: "pill", text: t("role_" + c.role) }) : h("select", { class: "team-role", "aria-label": t("team_role") + " · " + who }, ROLES.map((r) => h("option", { value: r, text: t("role_" + r) })));
    if (!c.self) {
      dropdown(role);
      role.value = c.role;
      role.addEventListener("change", () => act(c, "PATCH", "/codes/" + c.id, { role: role.value }, () => t("team_role_set", { who, role: t("role_" + role.value) }), role.p99Drop ? role.p99Drop.querySelector("button") : null));
    }
    const verbs = c.self ? [] : c.pending ? [c.resend ? "resend" : null, "delete"].filter(Boolean) : ["relink", "revoke"];
    const button = (v) => h("button", { type: "button", class: "btn small" + (v === "revoke" || v === "delete" ? " danger" : ""), "data-verb": v, onclick: (e) => (v === "resend" ? act(c, "POST", "/codes/" + c.id + "/resend", null, (d) => (d.mail === "sent" ? t("team_resent", { email: c.email }) : t("team_unsent", { why: d.mail || "?" })), e.currentTarget) : ask(c, v)) }, t("team_" + v));
    const go = {
      delete: (e) => act(c, "DELETE", "/codes/" + c.id, null, () => t("team_deleted", { who }), e.currentTarget),
      revoke: (e) => act(c, "POST", "/codes/" + c.id + "/revoke", null, () => t("team_revoked", { who }), e.currentTarget),
      relink: (e) => act(c, "POST", "/codes/" + c.id + "/relink", null, (d) => (d.mail === "sent" ? t("team_relinked", { email: c.email }) : t("team_unsent", { why: d.mail || "?" })), e.currentTarget),
    };
    const confirm = sure ? h("div", { class: "team-sure", role: "alert" }, h("span", { class: "grow small", text: t("team_sure_" + sure, { who }) }),
      h("button", { type: "button", class: "btn small danger", "data-sure": sure, onclick: go[sure] }, t("team_" + sure)),
      h("button", { type: "button", class: "btn small ghost", onclick: () => { st.sure = null; draw(); } }, t("cancel"))) : null;
    return h("li", { class: "team-row", "data-code": String(c.id), "data-pending": c.pending ? "" : null },
      h("div", { class: "team-line" }, face(c), h("span", { class: "grow team-who" }, h("b", { class: "el", text: who }), c.self ? h("small", { class: "faint", text: " · " + t("team_you") }) : null), role.p99Drop || role),
      verbs.length && !sure ? h("div", { class: "team-acts" }, verbs.map(button)) : null,
      confirm);
  };
  const seen = (p) => h("li", { class: "team-row" }, h("div", { class: "team-line" }, disc({ ...p, space: sp.handle }, 32), h("span", { class: "grow team-who" }, h("b", { class: "el", text: p.username })), p.roles ? null : h("span", { class: "pill", text: t("role_" + (p.role || "viewer")) })), p.roles ? h("div", { class: "team-held small faint", text: roleSaid(p) }) : null);
  const form = () => {
    if (st.form) return st.form;
    const f = { role: "editor", all: st.space, picked: new Set() };
    const name = h("input", { class: "field", name: "team-name", autocomplete: "off", placeholder: t("team_name"), "aria-label": t("team_name") });
    const email = h("input", { class: "field", type: "email", name: "team-email", autocomplete: "off", placeholder: t("team_email"), "aria-label": t("team_email") });
    const roles = h("div", { class: "seg team-roles", role: "group", "aria-label": t("team_role") });
    const scope = h("div", { class: "team-scope", role: "group", "aria-label": t("team_scope") });
    const paint = () => {
      put(roles, ROLES.map((r) => h("button", { type: "button", "data-role": r, "aria-pressed": String(f.role === r), onclick: () => { f.role = r; paint(); } }, t("role_" + r))));
      put(scope, st.space ? h("button", { type: "button", class: "chip", "data-scope": "space", "aria-pressed": String(f.all), onclick: () => { f.all = !f.all; paint(); } }, t("team_space")) : null,
        st.projects.map((n) => h("button", { type: "button", class: "chip", "data-scope": n, "aria-pressed": String(!f.all && f.picked.has(n)), onclick: () => { f.all = false; if (f.picked.has(n)) f.picked.delete(n); else f.picked.add(n); paint(); } }, n)));
    };
    paint();
    const send = h("button", { type: "button", class: "btn primary team-send", onclick: () => {
      const n = name.value.trim(), e = email.value.trim();
      const grant = f.all ? { space: true } : { projects: [...f.picked] };
      if (!n || !e || (!f.all && !f.picked.size)) { note(t("team_needs"), true); return; }
      pressing(send, () => call("POST", "/codes", { name: n, email: e, role: f.role, grant, client_uid: crypto.randomUUID() }).then((d) => {
        st.form = null;
        return done(d && d.mail === "sent" ? t("team_invited", { email: e }) : t("team_unsent", { why: (d && d.mail) || "?" }), !(d && d.mail === "sent"));
      }, (err) => { note(t("team_failed", { why: why(err) }), true); }));
    } }, t("team_send"));
    st.form = h("div", { class: "team-form" },
      h("div", { class: "team-two" }, name, email),
      h("p", { class: "lbl", text: t("team_role") }), roles,
      h("p", { class: "lbl", text: t("team_scope") }), scope,
      h("div", { class: "team-go" }, h("button", { type: "button", class: "btn ghost", onclick: () => { st.form = null; draw(); } }, t("cancel")), send));
    requestAnimationFrame(() => name.focus({ preventScroll: true }));
    return st.form;
  };
  const draw = () => {
    if (!owner) {
      put(body, h("p", { class: "team-note small faint", text: t("team_readonly") }), h("ul", { class: "plist team-list" }, st.people.map(seen)));
      return;
    }
    const pending = st.codes.filter((c) => c.pending && !c.self);
    const live = st.codes.filter((c) => !c.pending || c.self);
    put(body,
      st.form ? form() : h("div", { class: "team-top" }, h("button", { type: "button", class: "btn primary team-invite", onclick: () => { form(); draw(); } }, icon("plus", 16), h("span", { text: t("team_invite") }))),
      pending.length ? [h("p", { class: "phead", text: t("team_pending") }), h("ul", { class: "plist team-list", "data-list": "pending" }, pending.map(row))] : null,
      h("p", { class: "phead", text: t("team_members") }), h("ul", { class: "plist team-list", "data-list": "members" }, live.map(row)));
  };
  put(body, h("p", { class: "team-note small faint", text: "…" }));
  load();
  return box;
}

export function pickerOrder(get) { if (B.pickOrder) B.pickOrder(...get()); }

export const KEY_GROUPS = [
  ["Board and moving around", ["step", "first", "last", "page", "lane", "lane_only", ["w", "waiting on you", "waiting"]]],
  ["Cards", ["open", "new_card", "move", "mark_card", "due", "assign", "manage", "attach", "comment", "reply", ["ctrl enter", "in a text box: send or save, as its button does", "send"], "order", "copy", "leap", "replay"]],
  ["Selection", [["ctrl click", "select cards in any lanes", "pick"]]],
  ["Search and filters", ["search", "projects", "mark"]],
  ["Spaces", [["s", "next space", "space"], ["shift S", "previous space", "space_back"], ["s  a", "All spaces", "space_all"], ["s  s", "every space", "space_pick"], ["s  1–9", "that space", "space_n"]]],
  ["Window and settings", ["rail", "settings", "close"]],
  ["This overlay", ["sheet"]],
];

function said(text) {
  return String(text).split(/([✓✗○])/).filter(Boolean).map((x) => (x === "✓" ? markGlyph("check") : x === "✗" ? markGlyph("cross") : x === "○" ? markGlyph("none") : h("span", { text: x })));
}

function keysSheet() {
  const k = look.keys;
  const row = (id, keys, says) => h("div", { class: "srow", "data-key-id": id }, h("span", { class: "keys" }, String(keys).split(/\s{2,}|\s(?=\S)/).filter(Boolean).map((x) => h("kbd", { text: x === "ctrl" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || "") ? "⌘" : x }))), h("span", { class: "says" }, said(says)));
  const groups = KEY_GROUPS.map(([name, ids]) => {
    const rows = ids.map((id) => (Array.isArray(id) ? row(id[2], id[0], id[1]) : k[id] ? row(id, k[id][2] || k[id][0], k[id][1]) : null)).filter(Boolean);
    return rows.length ? { n: rows.length + 2, el: h("section", { class: "keygroup", "data-group": name }, h("h4", { text: name }), rows) } : null;
  }).filter(Boolean);
  const cols = narrow() ? [[]] : [[], []];
  const tall = cols.map(() => 0);
  for (const g of groups) {
    const c = tall.indexOf(Math.min(...tall));
    cols[c].push(g.el);
    tall[c] += g.n;
  }
  const box = overlay(t("sheet_title"), h("div", { class: "list keysheet" }, cols.map((c) => h("div", { class: "keycol" }, c))), null, { centre: true, keys: (e) => { if (e.key === "?") { e.preventDefault(); e.stopPropagation(); shutOver(); } } });
  box.style.width = "min(" + len(760) + ", calc(100vw - 24px))";
  box.style.maxWidth = "none";
}

function note(text, bad) {
  if (!B.notes) return;
  const warn = bad === "warn";
  const said = String(text);
  const n = h("p", { class: "toast" + (warn ? " warn" : bad ? " bad" : ""), role: bad && !warn ? "alert" : "status", text: /[._/@0-9]/.test(said.split(" ")[0]) ? said : said.charAt(0).toUpperCase() + said.slice(1) });
  B.notes.append(n);
  while (B.notes.children.length > 3) B.notes.firstChild.remove();
  setTimeout(() => { n.classList.add("out"); setTimeout(() => n.remove(), 220); }, bad ? 6000 : 3200);
}
export { note };

function state(s, away) {
  const names = (away || []).join(", ");
  if (s === "live") B.wasLive = true;
  const again = s !== "live" && s !== "off" && B.wasLive;
  const word = t(s === "live" ? "live" : s === "off" ? "offline_live" : again ? "reconnecting" : "connecting");
  const said = names ? word + " · " + t(away.length > 1 ? "live_away_many" : "live_away", { names }) : word;
  const tip = t(s === "live" ? "live_tip" : s === "off" ? "offline_tip" : again ? "reconnecting_tip" : "connecting_tip") + (names ? " " + t(away.length > 1 ? "live_away_many" : "live_away", { names }) + "." : "");
  if (B.live.dataset.state === s && B.live.getAttribute("data-tip") === tip) return;
  B.live.dataset.state = s;
  B.live.setAttribute("data-tip", tip);
  B.live.lastChild.textContent = word;
  B.retry.hidden = s !== "off";
  if (B.ctx.live) B.ctx.live(s, said);
}

function listen() {
  if (B.ws || !B.open || typeof B.ctx.listen !== "function") return;
  B.ws = B.ctx.listen({ event, state, back: () => { folks(); soon(); }, version: () => soon() });
}

function hang() {
  const ws = B.ws;
  B.ws = null;
  if (ws) ws.close();
  clearTimeout(B.reload);
  if (B.live) state("off");
}

function refresh() {
  B.stale = false;
  B.easeNext = true;
  clearTimeout(B.reload);
  return load();
}

function soon() {
  B.stale = true;
  clearTimeout(B.reload);
  B.reload = setTimeout(() => { if (B.open && !(B.drag && B.drag.up)) refresh(); else soon(); }, LIVE_QUIET);
}

function event(ev) {
  if (!ev || !B.data) return;
  if (ev.type === "comment" || ev.type === "reaction" || ev.type === "due") heard(ev);
  if (ev.host && B.ctx.host && ev.host !== B.ctx.host) return;
  if (ev.type === "label") return relabel(ev.key, ev.to);
  if (ev.type === "order") return reorder(ev.key, ev.order, ev.rebalanced);
  if (ev.type === "delete") return gone(ev.key);
  if (ev.type === "people") { clearTimeout(B.folkAt); B.folkAt = setTimeout(folks, LIVE_QUIET); return; }
  soon();
}

function relabel(id, to) {
  const c = find(id);
  const l = laneOfWord(to);
  if (!c || !l) return soon();
  if (laneAt(c) === lanes().indexOf(l)) return;
  c.status = l.word;
  c.label = l.label;
  if (closes(l)) c.done_at = new Date(clock()).toISOString();
  B.data.cards.sort(laneOrder);
  B.ease = true;
  paint();
  soon();
}

function reorder(id, order, again) {
  const c = find(id);
  if (!c || again) return soon();
  c.order = order;
  B.data.cards.sort(laneOrder);
  B.ease = true;
  paint();
}

function gone(id) {
  B.data.cards = B.data.cards.filter((c) => idOf(c) !== id);
  B.picked.delete(id);
  B.ease = true;
  paint();
}

function folks() {
  const ctx = B.ctx;
  if (!ctx || typeof ctx.call !== "function") return;
  const got = (r) => {
    const sig = JSON.stringify(r.people);
    if (B.folkSig === sig) return false;
    B.folkSig = sig;
    B.folk = new Map(r.people.filter((p) => p && p.username).map((p) => [folkKey(p), p]));
    return true;
  };
  const kept = typeof ctx.folks === "function" && ctx.folks();
  if (kept && Array.isArray(kept.people)) got(kept);
  Promise.resolve().then(() => ctx.call("GET", "/people")).then((r) => {
    if (B.ctx !== ctx || !r || !Array.isArray(r.people)) return;
    if (got(r) && B.data && B.open) paint();
  }, () => {});
}

function dueSoon(list, d) {
  if (!Array.isArray(d.due)) return;
  const set = new Set(d.due);
  for (const x of list) x.dueSoon = set.has(idOf(x));
  toldDue(list.filter((x) => x.dueSoon));
}

function seenOf(list, seen) {
  const set = new Set(Array.isArray(seen) ? seen : []);
  for (const x of list) x.seen = set.has(idOf(x)) || set.has(x.key);
}

function pinsOf(list, pins) {
  const at = pins && typeof pins === "object" ? pins : {};
  for (const x of list) {
    const v = at[idOf(x)] ?? at[x.key];
    x.pinned = typeof v === "string";
    x.pinnedAt = x.pinned ? v : null;
  }
}

function marked(list, keys, asks, waits) {
  if (!Array.isArray(keys)) return;
  const set = new Set(keys);
  const asked = asks && typeof asks === "object" ? asks : {};
  for (const x of list) {
    x.mention = set.has(idOf(x));
    const said = asked[idOf(x)] ?? asked[x.key];
    x.ask = typeof said === "string" ? said : null;
    const w = (waits && (waits[idOf(x)] ?? waits[x.key])) || {};
    x.waitWhy = w.reason || null;
    x.waitAt = w.at || null;
  }
}

function heard(ev) {
  const me = B.ctx && B.ctx.me;
  if (!me || !me.username || !ev || !ev.key) return;
  const at = ev.key + "#" + ev.type + "#" + String(ev.comment ?? ev.due ?? "");
  if (!B.heard) B.heard = new Set();
  const once = () => !B.heard.has(at) && !!B.heard.add(at);
  const by = (ev.by && (ev.by.username || ev.by.name)) || t("someone"), key = shownKey(ev.key);
  const said = ev.said ? ev.said + (ev.said.length >= 120 ? "…" : "") : "";
  const why = ev.type !== "comment" ? null : Array.isArray(ev.mentions) && ev.mentions.includes(me.username) ? "mention" : ev.reply_to === me.username && ev.from !== me.username ? "reply" : null;
  if (why) {
    if (!once()) return;
    const x = find(ev.key);
    if (x && !x.mention) { Object.assign(x, { mention: true, waitWhy: why, waitAt: new Date(clock()).toISOString() }); paint(); }
    return tell(t(why === "mention" ? "mentioned" : "replied", { who: by, key }), said, "p99-" + why + "-" + ev.key, ev, why === "mention" ? t("mention_ask", { who: by, key }) : undefined);
  }
  if (ev.type === "reaction" && ev.on && ev.author === me.username && ev.reactor !== me.username) return grouped(ev);
  if (ev.type === "due" && ev.to === me.username && once()) return tell(t(ev.today ? "due_today" : "due_tomorrow", { key }), ev.title || "", "p99-due-" + ev.key, ev);
}

function grouped(ev) {
  if (!B.reacts) B.reacts = new Map();
  const g = B.reacts.get(ev.key) || { who: new Set(), emoji: new Set(), ev };
  const name = (ev.by && (ev.by.username || ev.by.name)) || ev.reactor || t("someone");
  g.who.add(ev.by && ev.by.agent ? name + " " + agentOf(ev.by.via).said : name);
  g.emoji.add(ev.emoji);
  g.ev = ev;
  clearTimeout(g.timer);
  g.timer = setTimeout(() => {
    B.reacts.delete(ev.key);
    tell(t("reacted", { who: joinNames([...g.who]), emoji: [...g.emoji].join(" "), key: shownKey(ev.key) }), "", "p99-react-" + ev.key, g.ev);
  }, REACT_QUIET);
  B.reacts.set(ev.key, g);
}

function toldDue(list) {
  const me = B.ctx && B.ctx.me;
  if (!me || !me.username || !list.length || !B.today) return;
  let told = {};
  try { told = JSON.parse(localStorage.getItem(DUE_TOLD) || "{}") || {}; } catch (e) {}
  const fresh = list.filter((x) => told[idOf(x)] !== B.today + "|" + x.due);
  if (!fresh.length) return;
  for (const x of fresh) told[idOf(x)] = B.today + "|" + x.due;
  try { localStorage.setItem(DUE_TOLD, JSON.stringify(Object.fromEntries(Object.entries(told).filter(([, v]) => String(v).startsWith(B.today))))); } catch (e) { return; }
  const one = fresh[0];
  const title = fresh.length > 1 ? t("due_many", { n: fresh.length }) : t(one.due < B.today ? "due_over" : one.due === B.today ? "due_today" : "due_tomorrow", { key: shownKey(one.key) });
  tell(title, fresh.length > 1 ? fresh.map((x) => shownKey(x.key)).join(", ") : one.title || "", "p99-due-" + (fresh.length > 1 ? "many" : idOf(one)), { key: idOf(one) });
}

function tell(title, body, tag, ev, ask) {
  const N = globalThis.Notification;
  if (!N) return;
  const show = () => notice(title, body, tag, ev);
  if (N.permission === "granted") return show();
  if (N.permission !== "default") return;
  try { if (localStorage.getItem(ASKED)) return; localStorage.setItem(ASKED, "1"); } catch (e) { return; }
  const box = h("div", { class: "toast ask", role: "status" }, h("span", { text: ask || t("notice_ask", { what: title }) }),
    h("button", { type: "button", class: "btn primary", text: t("notices_on"), onclick: () => { box.remove(); Promise.resolve(N.requestPermission()).then((p) => { if (p === "granted") show(); }, () => {}); } }),
    h("button", { type: "button", class: "btn ghost", text: t("not_now"), onclick: () => box.remove() }));
  B.notes.append(box);
}

function notice(title, body, tag, ev) {
  const N = globalThis.Notification;
  let n;
  try { n = new N(title, { body, tag }); } catch (e) { return; }
  n.onclick = () => {
    try { globalThis.focus(); } catch (e) {}
    try { n.close(); } catch (e) {}
    openAt(ev.key, ev.comment);
  };
}

function openAt(id, comment) {
  if (!B.open) return;
  const c = find(id);
  if (c) enter(c);
  else if (B.ctx.item) B.ctx.item(id, null);
  if (B.ctx.comment) B.ctx.comment(id, comment);
}

function focusedCard() {
  const at = deepFocus(B.root);
  return at && at.closest && at.closest(".p99-card") ? at.closest(".p99-card") : null;
}

function stepFocus(dx, dy) {
  const cards = [...B.content.querySelectorAll(".p99-card")].filter((e) => e.offsetParent !== null);
  if (!cards.length) return false;
  const cur = focusedCard();
  if (!cur) { cards[0].focus(); return true; }
  if (B.view === "waiting") {
    const i = cards.indexOf(cur), top = cards[0].offsetTop, cols = cards.filter((e) => e.offsetTop === top).length;
    const row = Math.floor(i / cols) + dy, last = Math.floor((cards.length - 1) / cols);
    const n = dy ? (row >= 0 && row <= last ? cards[Math.min(i + dy * cols, cards.length - 1)] : null) : cards[i + dx];
    if (n) { n.focus(); n.scrollIntoView({ block: "nearest" }); }
    return true;
  }
  if (dy) {
    const sibs = [...cur.parentNode.querySelectorAll(":scope > .p99-card")];
    const n = sibs[sibs.indexOf(cur) + dy];
    if (n) { n.focus(); n.scrollIntoView({ block: "nearest" }); }
    return true;
  }
  const cols = [...B.content.querySelectorAll(".p99-col")].filter((c) => c.offsetParent !== null);
  const col = cur.closest(".p99-col");
  let i = cols.indexOf(col) + dx;
  while (cols[i] && !cols[i].querySelector(".p99-card")) i += dx;
  const into = cols[i];
  if (!into) return true;
  const r = cur.getBoundingClientRect();
  const best = [...into.querySelectorAll(".p99-card")].sort((a, b) => Math.abs(a.getBoundingClientRect().top - r.top) - Math.abs(b.getBoundingClientRect().top - r.top))[0];
  if (best) { best.focus(); best.scrollIntoView({ block: "nearest", inline: "nearest" }); }
  if (narrow() && into.dataset.word) laneTab(into.dataset.word);
  return true;
}

let chord = null;
function hotkeys(e) {
  if (!B.open || !B.el || !B.el.isConnected || over || (B.drag && B.drag.up) || e.defaultPrevented || e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (typing(e)) return;
  const opened = B.drawer || (B.ctx.panelOpen && B.ctx.panelOpen());
  const act = (fn) => { if (fn) { e.preventDefault(); fn(); } };
  if (chord) {
    if (/^(Shift|Control|Alt|Meta|CapsLock)$/.test(e.key)) return;
    const c = chord;
    chord = null;
    clearTimeout(c.timer);
    if (e.key === "a" && B.ctx.jump) return act(() => B.ctx.jump(0));
    if (/^[1-9]$/.test(e.key) && B.ctx.jump) return act(() => B.ctx.jump(Number(e.key)));
    if (e.key === "s") return act(B.ctx.pick || B.ctx.spaces);
    c.go();
  }
  if (e.key === "s" && (B.ctx.next || B.ctx.pick || B.ctx.spaces)) {
    e.preventDefault();
    const c = { go: B.ctx.next || B.ctx.pick || B.ctx.spaces };
    c.timer = setTimeout(() => { if (chord !== c) return; chord = null; c.go(); }, 400);
    chord = c;
    return;
  }
  if (e.key === "S") return act(B.ctx.prev || B.ctx.spaces);
  if (e.key === "?") return act(keysSheet);
  if (e.key === look.keys.rail[0] && cls() === "wide") return act(() => foldRail(false));
  if (e.key === "L" && B.view === "board" && !narrow()) {
    const c = focusedCard();
    const w = B.solo ? "" : (c && c.closest(".p99-col") && c.closest(".p99-col").dataset.word) || (lanes()[0] || {}).word || "";
    return act(() => { B.solo = w; paint(); });
  }
  if (e.key === "/") return act(() => { if (narrow()) go("search"); else B.find.focus(); });
  if (e.key === "w" && !opened) return act(() => go(B.view === "waiting" ? "board" : "waiting"));
  if (e.key === "p") return act(projects);
  if (e.key === ",") return act(() => go("me"));
  if (e.key === "m") {
    const c = focusedCard();
    const id = c ? c.dataset.id : opened ? openedId() : "";
    return act(id && mine() && find(id) ? () => lanePicker(B.picked.has(id) ? [...B.picked] : [id]) : null);
  }
  if (e.key === ".") {
    const c = focusedCard();
    const x = c ? find(c.dataset.id) : opened ? find(openedId()) : null;
    return act(x ? () => cardMenu(x) : null);
  }
  if (e.key === "y") return act(opened ? B.ctx.copy : null);
  if (e.key === look.keys.leap[0]) return act(opened ? B.ctx.leap : null);
  if (e.key === "d") return act(opened && B.ctx.due ? () => B.ctx.due(openedId()) : null);
  const tool = opened && TOOLS.find((id) => look.keys[id] && look.keys[id][0] === e.key);
  if (tool) return act(B.ctx.tool ? () => B.ctx.tool(tool) : null);
  if (e.key === look.keys.comment[0]) {
    if (opened) return act(B.ctx.comment ? () => B.ctx.comment(openedId()) : null);
    const c = focusedCard();
    return act(c && B.ctx.comment ? () => { enter(find(c.dataset.id), c); B.ctx.comment(c.dataset.id); } : null);
  }
  if (e.key === look.keys.new_card[0]) return act(typeof B.ctx.add === "function" ? () => addCard(null) : null);
  if (opened) return e.key === "Escape" && B.ctx.shut && B.ctx.panelOpen && B.ctx.panelOpen() ? act(B.ctx.shut) : undefined;
  if (e.key === "Escape") {
    if (B.picked.size) return act(() => { B.picked.clear(); paint(); });
    if (B.view !== "board") return act(leaveView);
    if (B.solo) return act(() => { B.solo = ""; paint(); });
    if (B.kind || B.who || B.mark) return act(() => { B.kind = ""; B.who = ""; B.mark = ""; noteView(true); paint(); });
    if (B.strip && B.strip.now && B.ctx.every) return act(B.ctx.every);
    return;
  }
  if (e.key === "f") {
    const c = focusedCard();
    const col = c ? c.closest(".p99-col") : null;
    const l = col ? laneOfWord(col.dataset.word) : lanes().find((x) => norm(x.word) === "validating");
    return act(l && markable(l) ? () => { B.marks[l.word] = MARKS[(MARKS.indexOf(B.marks[l.word] || "all") + 1) % MARKS.length]; paint(); } : null);
  }
  if (/^[1-6]$/.test(e.key) && B.view === "board" && narrow()) {
    const l = lanes()[Number(e.key) - 1];
    return act(l ? () => laneTab(l.word) : null);
  }
  if ((e.key === "Home" || e.key === "g" || e.key === "End" || e.key === "G") && (B.view === "board" || B.view === "waiting")) {
    const all = [...B.content.querySelectorAll(".p99-card")].filter((x) => x.offsetParent !== null);
    const cur = focusedCard();
    const list = cur ? [...cur.parentNode.querySelectorAll(":scope > .p99-card")] : all;
    const to = e.key === "Home" || e.key === "g" ? list[0] : list[list.length - 1];
    return act(to ? () => { to.focus(); to.scrollIntoView({ block: "nearest" }); } : null);
  }
  if ((e.key === "PageDown" || e.key === "PageUp") && B.view === "board") {
    const cur = focusedCard();
    const box = cur ? cur.closest(".p99-cards") : null;
    if (!box) return;
    return act(() => {
      box.scrollBy({ top: (e.key === "PageDown" ? 1 : -1) * box.clientHeight * 0.9 });
      const r = box.getBoundingClientRect();
      const kids = [...box.querySelectorAll(":scope > .p99-card")];
      const next = e.key === "PageDown" ? kids.find((k) => k.getBoundingClientRect().top >= r.top + box.clientHeight * 0.9 - 4) || kids[kids.length - 1] : [...kids].reverse().find((k) => k.getBoundingClientRect().bottom <= r.bottom - box.clientHeight * 0.9 + 4) || kids[0];
      if (next) next.focus({ preventScroll: true });
    });
  }
  const steps = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0], k: [0, -1], j: [0, 1], h: [-1, 0], l: [1, 0] };
  if (steps[e.key] && (B.view === "board" || B.view === "waiting")) return act(() => stepFocus(...steps[e.key]));
  if (e.key === "Enter") {
    const at = deepFocus(B.root);
    if (at && at.closest && at.closest("button,a")) return;
    const c = focusedCard();
    return act(c ? () => enter(find(c.dataset.id) || c.p99Row, c) : null);
  }
}

export const PILLS = [".btn", ".chip", ".chip-p", ".pill", ".field:not(textarea)", ".seg", ".seg button", "select", ".spans input", ".toast", ".rrow", ".space", ".me-row", ".lane .marks button", ".badge", "kbd", ".pickbar", ".top .kinds", ".top .markf", ".top .mseat", ".wact .mseat", ".worder", ".worder button", ".p99-dd-btn:not(.p99-dd-row)", ".ntitle .pick", ".tile.ghost .count", ".lanetabs .chip", ".lanetabs .ink"];
export const TALL = [".btn.primary", ".field", ".search", "input"];
export const ROWS = [".rrow", ".space", ".me-row", ".prow", ".ntitle .pick"];
export const PICTURES = [".av", ".sbadge", ".spot .pi"];
export const SQUARES = [".sbadge", ".sfan i"];
export const ROUNDS = [".btn.icon", ".btn.round", ".tile .more", ".line .more", ".p99-tick", ".spot", ".spot .pi", ".av", ".fab", ".kind", ".p99-live .ldot", ".rrow .dot", ".pdot", ".prow .dot"];

const CSS = `
:host{all:initial;color-scheme:inherit;display:block;position:relative;flex:1 1 auto;min-height:0;height:100%}
:host{--space-corner:${Math.round(look.sizes.space_corner * 1000) / 10}%}
*{box-sizing:border-box}
:focus-visible{outline:none}
:focus{outline:none}
button:focus-visible,a:focus-visible,select:focus-visible,.line:focus-visible,.prow:focus-visible{background-image:linear-gradient(color-mix(in srgb,currentColor 12%,transparent) 0 0)}
[hidden]{display:none!important}
.p99-board{--tap:calc(32*var(--u));--ctl:calc(28*var(--u));container:p99 / inline-size;position:relative;height:100%;width:100%;font:400 calc(14*var(--u))/1.35 var(--font-sans,"P99 Sans",Inter,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif);color:var(--d-ink);background:var(--d-ground);outline:none;-webkit-tap-highlight-color:transparent}

button,input,select,textarea{font:inherit;color:inherit}
button{cursor:pointer}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.el{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.grow{flex:1;min-width:0;display:flex;flex-direction:column}
.faint{color:var(--d-faint)}.soft{color:var(--d-soft)}.small{font-size:calc(12*var(--u))}.strong{font-weight:600}
.spacer{flex:1}
:where(.p99-glyph){width:var(--g);height:var(--g)}
svg.i{flex:none;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
.frame{position:absolute;inset:0;display:flex;padding:0 var(--sr) 0 var(--sl);padding-top:var(--st);padding-bottom:var(--sb)}
.p99-board{--st:env(safe-area-inset-top,0px);--sr:env(safe-area-inset-right,0px);--sb:env(safe-area-inset-bottom,0px);--sl:env(safe-area-inset-left,0px)}
.kind{flex:none;display:inline-grid;place-items:center;width:calc(16*var(--u));height:calc(16*var(--u));border-radius:50%;font-size:calc(10*var(--u));font-weight:700;line-height:1;color:var(--d-k-text);background:var(--k)}
.chip-p{flex:0 1 auto;display:inline-block;max-width:calc(150*var(--u));padding:0 calc(8*var(--u));border-radius:999px;font-size:calc(12*var(--u));font-weight:600;line-height:calc(18*var(--u));background:color-mix(in srgb,var(--pi) 15%,var(--d-panel));color:color-mix(in srgb,var(--pi) 78%,var(--d-ink));box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--pi) 40%,transparent);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sbadge{flex:none;display:inline-grid;place-items:center;width:var(--s,calc(32*var(--u)));height:var(--s,calc(32*var(--u)));border-radius:var(--space-corner);background:var(--sa,var(--d-accent));color:#fff;font-weight:700;font-size:round(calc(var(--s,32px) * .4),1px)}
.sbadge,.spot .pi,.sfan i{position:relative;line-height:1;letter-spacing:0;white-space:nowrap}.ml{position:absolute;inset:0;width:100%;height:100%;overflow:visible;fill:currentColor;text-rendering:geometricPrecision;pointer-events:none}
${FAN_CSS(EASE)}.rail,.irail{--fan-ring:var(--d-rail)}
.space:hover,.prow[data-cursor],.prow:hover{--fan-ring:var(--d-raised)}
.pill{flex:none;display:inline-block;min-width:calc(22*var(--u));text-align:center;padding:0 calc(7*var(--u));border-radius:999px;font-size:calc(12*var(--u));font-weight:600;line-height:calc(22*var(--u));background:color-mix(in srgb,var(--d-soft) 13%,transparent);color:var(--d-soft);font-variant-numeric:tabular-nums}
.pill.warn{background:color-mix(in srgb,var(--d-warn) 16%,transparent);color:var(--d-warn)}
.pill.bad{background:color-mix(in srgb,var(--d-bad) 15%,transparent);color:var(--d-bad)}
.pill.filled{background:var(--d-accent);color:var(--d-on-accent)}
.p99-tick.spacer-m{visibility:hidden}
.ntitle .markf-n .i{color:var(--d-faint)}
.who{display:inline-flex;align-items:center;gap:calc(var(--a,calc(24*var(--u)))*.3);min-width:0;max-width:100%}
.who b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.who.quiet b{color:var(--d-soft)}
.who.nobody b{color:var(--d-faint);font-weight:400}
.av{flex:none;position:relative;display:inline-block;width:var(--a,calc(24*var(--u)));height:var(--a,calc(24*var(--u)));border-radius:50%;overflow:hidden;background:var(--d-raised) center/cover no-repeat}
.av>svg{position:absolute;inset:0;width:100%;height:100%}
.av.none{background:none;border:1.5px solid var(--d-faint)}
.spark{flex:none;display:inline-flex;width:calc(13*var(--u));height:calc(13*var(--u));color:var(--d-ink)}
.spark svg{width:100%;height:100%}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:calc(6*var(--u));min-height:var(--ctl);height:var(--ctl);padding:0 calc(12*var(--u));font-size:calc(13*var(--u));border-radius:calc(8*var(--u));border:1px solid var(--d-hair);background:var(--d-raised);font-weight:600;white-space:nowrap;text-decoration:none;transition:background-color .14s ${EASE}}
.btn:hover{background:var(--d-lifted)}
.btn.primary{height:var(--tap);min-height:var(--tap);padding:0 calc(14*var(--u));background:var(--d-accent);color:var(--d-on-accent);border-color:transparent}
.btn.primary:hover{background:color-mix(in srgb,var(--d-accent) 88%,var(--d-ink))}
.btn.ghost{background:transparent;border-color:transparent;color:var(--d-soft)}
.btn.ghost:hover{background:var(--d-raised)}
.btn.icon{width:var(--ctl);height:var(--ctl);min-width:var(--ctl);padding:0}.btn.icon .i{width:calc(16*var(--u))!important;height:calc(16*var(--u))!important}
.btn.round{border-radius:50%}
.btn.small{min-height:calc(28*var(--u));height:calc(28*var(--u));padding:0 calc(10*var(--u));font-size:calc(12*var(--u))}
.field{height:var(--tap);border-radius:calc(8*var(--u));border:1px solid var(--d-hair);background:var(--d-panel);padding:0 calc(12*var(--u));outline:none;min-width:0;width:100%}
.field:focus{border-color:var(--d-accent);background:color-mix(in srgb,var(--d-accent) 5%,var(--d-panel))}
.field[aria-invalid=true]{border-color:var(--d-bad)}
.field.search{padding-left:calc(34*var(--u))}
input[type=search]::-webkit-search-cancel-button{-webkit-appearance:none}
.searchwrap{position:relative;display:flex;min-width:0}
.searchwrap .lead{position:absolute;left:calc(10*var(--u));top:50%;transform:translateY(-50%);display:flex;pointer-events:none}
.chip{position:relative;display:inline-flex;align-items:center;gap:calc(5*var(--u));height:calc(28*var(--u));min-width:calc(28*var(--u));padding:0 calc(11*var(--u));font-size:calc(13*var(--u));line-height:1;border-radius:999px;border:1px solid var(--d-hair);background:transparent;color:var(--d-soft);white-space:nowrap;flex:none;transition:background-color .14s ${EASE},color .14s ${EASE}}
.chip:hover{background:var(--d-raised)}
.chip[aria-pressed=true],.chip.on{background:color-mix(in srgb,var(--d-accent) 13%,transparent);border-color:color-mix(in srgb,var(--d-accent) 50%,transparent);color:var(--d-accent);font-weight:600}
.chip small{color:inherit;opacity:.85;font-size:calc(12*var(--u));font-variant-numeric:tabular-nums}

.seg{display:flex;box-sizing:border-box;padding:calc(2*var(--u));border-radius:calc(8*var(--u));background:var(--d-raised);height:var(--ctl);min-height:0}
.seg button{flex:1;border:0;border-radius:calc(6*var(--u));background:transparent;color:var(--d-soft);padding:0 calc(10*var(--u));display:inline-flex;align-items:center;justify-content:center;gap:calc(6*var(--u));white-space:nowrap;min-height:0;height:calc(24*var(--u));font-size:calc(13*var(--u))}
.seg button[aria-pressed=true]{background:var(--d-accent);color:var(--d-on-accent);font-weight:600}
.livebox{flex:none;display:inline-flex;align-items:center;gap:calc(6*var(--u));margin:0 calc(4*var(--u))}
.p99-live{flex:none;display:inline-flex;align-items:center;gap:calc(7*var(--u));width:auto;height:auto;border-radius:0;background:none;color:var(--d-soft);font-size:calc(12*var(--u));font-weight:600;white-space:nowrap;cursor:default;user-select:none;-webkit-user-select:none}
.p99-live .ldot{flex:none;width:calc(8*var(--u));height:calc(8*var(--u));border-radius:50%;background:var(--d-faint);transition:background-color .2s ${EASE},box-shadow .2s ${EASE}}
.p99-live[data-state=live] .ldot{background:var(--d-good);box-shadow:0 0 0 3px color-mix(in srgb,var(--d-good) 22%,transparent)}
.p99-live[data-state=connecting] .ldot,.p99-live[data-state=reconnecting] .ldot{background:var(--d-warn)}
.btn.live-retry{height:calc(24*var(--u));min-height:calc(24*var(--u));padding:0 calc(8*var(--u));font-size:calc(12*var(--u));font-weight:600;color:var(--d-soft);position:relative}
.btn.live-retry[hidden]{display:none}
.lookbar{display:flex;align-items:center;gap:calc(8*var(--u))}
.looks{display:flex;gap:calc(2*var(--u));padding:calc(2*var(--u));border-radius:calc(8*var(--u));background:var(--d-raised)}
.looks button{display:grid;place-items:center;width:calc(32*var(--u));height:calc(28*var(--u));min-height:0;padding:0;border:0;border-radius:calc(6*var(--u));background:transparent;color:var(--d-soft);transition:background-color .16s ${EASE},color .16s ${EASE}}
.looks button:hover{color:var(--d-ink)}
.looks button[aria-checked=true]{background:var(--d-accent);color:var(--d-on-accent)}
.looks-list .looks{display:inline-flex}
.looks-list .p99-dd+.p99-dd{border-top:1px solid var(--d-hair)}
.vsep{flex:none;width:1px;height:calc(20*var(--u));background:var(--d-hair)}
.btn.cog{flex:none;color:var(--d-soft)}
.btn.cog .i{width:calc(18*var(--u))!important;height:calc(18*var(--u))!important}
.lookbar .btn.cog{margin-left:auto}
@media (pointer:coarse){.looks button{width:var(--touch);height:var(--touch)}.btn.cog{width:var(--touch);height:var(--touch);min-width:var(--touch)}}
.p99-drag-grip{flex:none;display:grid;place-items:center;width:calc(24*var(--u));align-self:stretch;color:var(--d-faint);cursor:grab;touch-action:none}
.p99-drag-grip:hover{color:var(--d-soft)}
.plist li[data-movable]{display:flex;align-items:stretch;gap:calc(2*var(--u))}
.plist li[data-movable] .prow{flex:1;min-width:0}
.plist li.sorting{position:relative;z-index:2}
.plist li.sorting .p99-drag-grip{cursor:grabbing}
.phelp{margin:0;padding:calc(4*var(--u)) calc(16*var(--u)) 0}
.shelp{margin:calc(6*var(--u)) calc(4*var(--u)) 0}
.srow[data-movable]{justify-content:space-between}
.srow[data-movable] .who-name{min-width:0}
.srow.sorting{position:relative;z-index:2;background:var(--d-panel);box-shadow:0 4px 14px rgba(0,0,0,.18)}
.srow[data-movable]:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent)}
.rail,.irail{flex:none;display:none;flex-direction:column;background:var(--d-rail);border-right:1px solid var(--d-hair);min-height:0}
.rail{width:calc(240*var(--u));padding:calc(12*var(--u));gap:calc(2*var(--u));overflow:hidden}
.irail{width:calc(64*var(--u));padding:calc(12*var(--u)) 0;align-items:center;gap:calc(6*var(--u));overflow:hidden}
.rpane{position:relative;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;align-self:stretch}
.rscroll{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:calc(2*var(--u))}
.rail .rpane{margin:0 calc(-12*var(--u))}
.rail .rscroll{padding:0 calc(12*var(--u));scrollbar-width:thin}
.irail .rscroll{align-items:center;scrollbar-width:none}
.irail .rscroll::-webkit-scrollbar{display:none}
.rfade{position:absolute;left:0;right:0;height:calc(28*var(--u));pointer-events:none;opacity:0;transition:opacity .2s ${EASE}}
.rfade.fade-up{top:0;background:linear-gradient(var(--d-rail),color-mix(in srgb,var(--d-rail) 0%,transparent))}
.rfade.fade-down{bottom:0;background:linear-gradient(color-mix(in srgb,var(--d-rail) 0%,transparent),var(--d-rail))}
.rpane[data-above] .fade-up,.rpane[data-below] .fade-down{opacity:1}
.space{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(56*var(--u));padding:0 calc(8*var(--u));border-radius:calc(10*var(--u));border:0;background:transparent;text-align:left;margin-bottom:calc(8*var(--u));width:100%}
.space:hover{background:var(--d-raised)}
.space .n{font-weight:600;font-size:calc(16*var(--u))}
.rrow{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(36*var(--u));padding:0 calc(8*var(--u)) 0 calc(10*var(--u));border-radius:calc(8*var(--u));border:0;background:transparent;color:var(--d-soft);text-align:left;width:100%;flex:none}
@media (pointer:coarse){.rrow{min-height:var(--touch)}}
.rrow:hover{background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.rrow[aria-current=true]{background:var(--d-raised);color:var(--d-ink);font-weight:600}
.rrow .dot{width:calc(10*var(--u));height:calc(10*var(--u));border-radius:calc(3*var(--u));margin:0 calc(5*var(--u));flex:none;background:var(--pi)}
.rrow .el{flex:1}
.rrow.quiet{color:var(--d-faint)}
.rrow.fold svg:last-child{transition:transform .16s ${EASE}}
.rrow.fold[aria-expanded=false] svg:last-child{transform:rotate(-90deg)}
.rrow.sorting{background:var(--d-panel);box-shadow:0 4px 14px rgba(0,0,0,.18);position:relative;z-index:1}
.rlist{display:flex;flex-direction:column;gap:calc(2*var(--u))}
.rgroup{display:flex;align-items:center;gap:calc(15*var(--u));margin:calc(10*var(--u)) 0 calc(2*var(--u));padding:0 calc(8*var(--u)) 0 calc(15*var(--u));min-height:calc(24*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}

.rrow .rnote{flex:none;max-width:45%}
.sgroup{display:flex;justify-content:center;margin:calc(8*var(--u)) 0 0;padding:calc(8*var(--u)) 0}.sgroup .sbadge{font-size:calc(12*var(--u))}
.rlabel{margin:calc(16*var(--u)) calc(10*var(--u)) calc(4*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.rfoot{flex:none;display:flex;flex-direction:column;gap:calc(12*var(--u));padding-top:calc(12*var(--u))}
.rfoot hr,.irail hr{border:0;border-top:1px solid var(--d-hair);margin:0;width:100%}
.irail hr{width:calc(28*var(--u))}
.me-row{display:flex;align-items:center;justify-content:space-between;gap:calc(8*var(--u));min-height:calc(48*var(--u));padding:0 calc(8*var(--u));border-radius:calc(10*var(--u));border:0;background:transparent;width:100%}
.me-row:hover,.me-row[aria-current=true]{background:var(--d-raised)}
.spot{position:relative;flex:none;width:var(--ctl);height:var(--ctl);border-radius:50%;margin:calc(8*var(--u)) 0;border:0;background:transparent;color:var(--d-soft);display:grid;place-items:center}
.spot:hover{background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.spot[aria-current=true]{background:var(--d-raised);color:var(--d-ink)}
.spot.round{border-radius:50%}
.spot .sbadge{width:var(--ctl);height:var(--ctl);font-size:calc(11*var(--u))}.spot .pi{width:var(--ctl);height:var(--ctl);border-radius:50%;font-size:calc(11*var(--u));display:grid;place-items:center;font-size:calc(12*var(--u));font-weight:700;background:color-mix(in srgb,var(--pi) 18%,transparent);color:color-mix(in srgb,var(--pi) 80%,var(--d-ink))}
.spot[aria-current=true] .pi{background:color-mix(in srgb,var(--pi) 34%,transparent)}
.spot .badge{position:absolute;right:calc(-8*var(--u));top:calc(-7*var(--u));min-width:calc(18*var(--u));height:calc(18*var(--u));box-sizing:border-box;padding:0 calc(4*var(--u));border-radius:calc(9*var(--u));background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700;display:grid;place-items:center}
.spot .badge.invites{right:calc(-4*var(--u));top:calc(-4*var(--u));box-shadow:0 0 0 2px var(--d-panel)}
.ilist{display:flex;flex-direction:column;gap:calc(6*var(--u));align-items:center}
.rhead{display:flex;align-items:center;gap:calc(4*var(--u));margin-bottom:calc(8*var(--u));flex:none}
.rhead .space{flex:1;min-width:0;margin-bottom:0}
.rhead .fold-rail{flex:none;width:var(--ctl);height:var(--ctl);min-width:var(--ctl);border-radius:50%;border:0;background:transparent;color:var(--d-faint)}
.rhead .fold-rail:hover{color:var(--d-soft);background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.rhead .fold-rail .i{width:calc(18*var(--u))!important;height:calc(18*var(--u))!important}
.p99-board[data-cls=wide] .frame{overflow:hidden}
.p99-board[data-cls=wide] .irail{display:flex;width:0;padding-left:0;padding-right:0;opacity:0;visibility:hidden;border-right-width:0;overflow:hidden}
.p99-board[data-cls=wide][data-fold] .irail{width:calc(64*var(--u));opacity:1;visibility:visible;border-right-width:1px}
.p99-board[data-cls=wide][data-fold] .rail{margin-left:calc(-240*var(--u));opacity:0;visibility:hidden}
.p99-board[data-fold-ease] .rail{transition:margin-left .2s ${EASE},opacity .2s ${EASE},visibility .2s}
.p99-board[data-fold-ease] .irail{transition:width .2s ${EASE},opacity .2s ${EASE},visibility .2s}
.main{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.top{flex:none;display:flex;align-items:center;gap:calc(12*var(--u));height:calc(68*var(--u));padding:0 calc(16*var(--u)) 0 calc(20*var(--u));border-bottom:1px solid var(--d-hair)}
.top .title{flex:0 1 auto;min-width:calc(120*var(--u));max-width:calc(280*var(--u))}
.top .title .t{font-size:calc(20*var(--u));font-weight:600}
.top .searchwrap{flex:0 1 calc(300*var(--u));min-width:calc(160*var(--u))}
.top .chips{display:flex;gap:calc(4*var(--u));min-width:0;overflow:hidden}
.top select,.top .kinds{--sh:var(--ctl);height:var(--ctl);font-size:calc(13*var(--u));border-radius:9999px;border:1px solid var(--d-hair);background-color:var(--d-raised);padding:0 calc(10*var(--u));font-weight:600}
.top .kinds{flex:none;display:inline-flex;align-items:center;gap:calc(8*var(--u));max-width:calc(200*var(--u));min-width:0;color:var(--d-ink);padding:0 calc(10*var(--u)) 0 calc(14*var(--u))}
.top .markf{flex:none;display:inline-flex;align-items:center;gap:calc(4*var(--u));height:var(--ctl);padding:0 calc(3*var(--u));border:1px solid var(--d-hair);border-radius:9999px;background:var(--d-raised)}
:is(.top,.wact) .mseat{display:grid;place-items:center;width:calc(var(--ctl) - 8*var(--u));height:calc(var(--ctl) - 8*var(--u));min-height:0;padding:0;border:0;border-radius:9999px;background:transparent;transition:background-color .14s cubic-bezier(.33,1,.68,1)}
:is(.top,.wact) .mseat:hover{background-color:var(--d-panel)}
.ntitle{flex:none;display:none;align-items:center;gap:calc(4*var(--u));min-height:calc(56*var(--u));padding:0 calc(12*var(--u)) 0 calc(6*var(--u));background:var(--d-panel)}
.ntitle.ruled{border-bottom:1px solid var(--d-hair);padding-left:calc(16*var(--u))}
.ntitle h1{font-size:calc(20*var(--u));margin:0}
.ntitle .pick{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(48*var(--u));padding:0 calc(6*var(--u));border:0;background:transparent;border-radius:calc(10*var(--u));text-align:left;min-width:0;flex:1}
.ntitle .pick .t{font-size:calc(18*var(--u));font-weight:600;display:flex;align-items:center;gap:calc(6*var(--u));min-width:0}
.pdot{flex:none;width:calc(10*var(--u));height:calc(10*var(--u));border-radius:calc(3*var(--u));background:var(--pi)}
.content{position:relative;flex:1;min-height:0}
.board{position:absolute;inset:0;display:flex;flex-direction:column}
.away{flex:none;margin:calc(8*var(--u)) calc(16*var(--u)) 0;padding:calc(8*var(--u)) calc(12*var(--u));border-radius:calc(8*var(--u));background:color-mix(in srgb,var(--d-warn) 14%,var(--d-panel));color:var(--d-ink);font-size:calc(13*var(--u))}
.lanetabs{position:relative;flex:none;display:none;gap:calc(6*var(--u));overflow-x:auto;scrollbar-width:none;padding:0 calc(16*var(--u));height:calc(48*var(--u));align-items:center}
.lanetabs::-webkit-scrollbar{display:none}
.lanetabs .ink{display:none}
.lanetabs .chip[data-target],.lanetabs .chip.is-target{background:color-mix(in srgb,var(--d-accent) 22%,transparent);border-color:var(--d-accent);color:var(--d-accent)}
.lanes{flex:1;min-height:0;display:flex;gap:calc(12*var(--u));padding:calc(16*var(--u));overflow-x:auto;overflow-y:hidden;scroll-snap-type:x proximity;scrollbar-width:thin}
.lanes.more{-webkit-mask-image:linear-gradient(90deg,#000 calc(100% - 48*var(--u)),transparent);mask-image:linear-gradient(90deg,#000 calc(100% - 48*var(--u)),transparent)}
.lanes{--rib:calc(40*var(--u))}.lanes,.waitgrid{--col:calc(300*var(--u))}
@container p99 (min-width:164.2857em){.lanes,.waitgrid{--col:calc(360*var(--u))}}
@media (pointer:coarse) and (max-height:37.4988em){.lanes,.waitgrid{--col:calc(244*var(--u))}}
.lane{position:relative;flex:0 0 var(--col);min-width:var(--col);display:flex;flex-direction:column;background:var(--d-lane);border-radius:calc(14*var(--u));min-height:0;scroll-snap-align:start;transition:background-color .14s ${EASE}}
.rib{display:none}
@media (pointer:coarse){.lanes{--rib:var(--touch)}}
.lane.is-target{background:color-mix(in srgb,var(--d-accent) 14%,var(--d-lane))}
.lane h2{display:flex;align-items:center;gap:calc(8*var(--u));margin:0;min-height:var(--touch);padding:0 calc(8*var(--u)) 0 calc(12*var(--u));font-size:calc(14*var(--u));font-weight:600;flex:none}
.lane h2 .lname{border:0;background:transparent;padding:0;font:inherit;color:inherit;text-align:left;min-height:calc(28*var(--u))}
.lane .marks{margin-left:auto;display:flex;gap:calc(2*var(--u))}
.lane .marks button{border:0;background:transparent;color:var(--d-soft);min-width:calc(26*var(--u));height:calc(26*var(--u));border-radius:calc(6*var(--u));font-size:calc(12*var(--u));font-weight:600;padding:0 calc(5*var(--u))}

.lane .marks button[aria-pressed=true]:not(.p99-seat){background:var(--d-accent);color:var(--d-on-accent)}
.spans{flex:none;display:flex;flex-wrap:wrap;gap:calc(6*var(--u));padding:0 calc(8*var(--u)) calc(8*var(--u))}
.p99-board,.over{--ddh:calc(28*var(--u));--ddh-touch:calc(28*var(--u))}
.spans .p99-dd-btn{font-size:calc(12*var(--u));background:var(--d-panel)}
.spans select,.spans input{--sh:calc(28*var(--u));height:calc(28*var(--u));border-radius:calc(7*var(--u));border:1px solid var(--d-hair);background:var(--d-panel);padding:0 calc(8*var(--u));font-size:calc(12*var(--u));color:var(--d-ink)}

.range{display:flex;gap:calc(6*var(--u));flex-wrap:wrap}
.cards{flex:1;min-height:0;overflow-y:auto;padding:0 calc(8*var(--u)) calc(8*var(--u));display:flex;flex-direction:column;gap:calc(8*var(--u));scrollbar-width:thin;overscroll-behavior:auto contain}
.empty{margin:calc(4*var(--u)) calc(6*var(--u));color:var(--d-faint);font-size:calc(13*var(--u))}
.cards .more{flex:none}
.tile{position:relative;display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(12*var(--u)) calc(10*var(--u)) calc(12*var(--u)) calc(12*var(--u));border-radius:calc(10*var(--u));--face-ground:var(--d-panel);background:var(--face-ground);border:1px solid var(--d-hair);border-left-width:calc(4*var(--u));cursor:pointer;text-align:left;flex:none;outline:none;touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;transition:box-shadow .14s ${EASE},border-color .14s ${EASE}}
.tile[data-space]{border-color:var(--se)}
.tile:hover{border-color:color-mix(in srgb,var(--d-soft) 40%,var(--d-hair))}
.tile[data-space]:where(:hover){border-color:color-mix(in srgb,var(--d-soft) 25%,var(--se))}
.tile:focus-visible{border-color:color-mix(in srgb,var(--d-accent) 60%,var(--d-hair));--face-ground:color-mix(in srgb,var(--d-accent) 6%,var(--d-panel))}
.tile[aria-current=true]{border-color:var(--d-accent);--face-ground:color-mix(in srgb,var(--d-accent) 9%,var(--d-panel))}
.tile[data-picked]{--face-ground:color-mix(in srgb,var(--d-accent) 10%,var(--d-panel));border-color:var(--d-accent)}
.tile[data-kind]{border-left-color:var(--k)}
.tile[data-away]{opacity:.75}
.tile .h{display:flex;align-items:center;gap:calc(7*var(--u));min-height:calc(20*var(--u));min-width:0}
.tile .key{flex:none;font-size:calc(12*var(--u));font-weight:600;color:var(--d-faint);font-variant-numeric:tabular-nums}
.tile .more,.line .more{-webkit-mask-image:none;mask-image:none;flex:none;border:0;background:transparent;color:var(--d-faint);width:calc(26*var(--u));height:calc(26*var(--u));margin:calc(-4*var(--u)) calc(-4*var(--u)) calc(-4*var(--u)) 0;padding:0;display:grid;place-items:center}
.tile .more:hover{background:var(--d-raised);color:var(--d-ink)}

.tile .t{font-weight:500;line-height:1.3;min-height:2.6em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.tile .act{display:flex;align-items:center;gap:calc(12*var(--u));font-size:calc(12*var(--u));flex:none}
.faces{display:flex;align-items:center;isolation:isolate}
.faces .p99-face::before{content:"";position:absolute;inset:-7.15%;z-index:-1;border-radius:50%;background:var(--face-under)}
.faces .p99-face+.p99-face{margin-left:calc(-1*var(--u))}
.faces .plus{box-sizing:border-box;display:grid;place-items:center;height:var(--fa,calc(24*var(--u)));min-width:var(--fa,calc(24*var(--u)));margin-left:calc(7*var(--u));padding:0 calc(4*var(--u));border-radius:999px;background:var(--d-hair);color:var(--d-soft);font-size:calc(11*var(--u));font-weight:600;line-height:1;white-space:nowrap}
.tile .ago{white-space:nowrap}
@container foot (min-width:16.6em){.faces>:not([data-room~=a]){display:none!important}}
@container foot (min-width:14.7em) and (max-width:16.599em){.faces>:not([data-room~=b]){display:none!important}}
@container foot (min-width:12.8em) and (max-width:14.699em){.faces>:not([data-room~=c]){display:none!important}}
@container foot (min-width:10.9em) and (max-width:12.799em){.faces>:not([data-room~=d]){display:none!important}}
@container foot (max-width:10.899em){.faces>:not([data-room~=e]){display:none!important}}
.tile .f{container:foot/inline-size;display:flex;align-items:center;gap:calc(8*var(--u));font-size:calc(13*var(--u));min-width:0;min-height:var(--fa,calc(24*var(--u)))}
.tile .f>.who{margin-left:auto}
.tile .f .av{--a:var(--fa,calc(24*var(--u)))!important}
.tile .h .pill{line-height:calc(20*var(--u))}
.tile .h .chip-p{flex-shrink:1!important;min-width:calc(28*var(--u))}
[data-single] .tile .chip-p{display:none}
.tile.lifted{opacity:.35}
.tile.ghost{position:fixed;left:0;top:0;z-index:30;pointer-events:none;box-shadow:0 14px 34px rgba(0,0,0,.28);opacity:.97;margin:0;transition:none}
.tile.ghost .count{position:absolute;right:calc(10*var(--u));top:calc(-10*var(--u));min-width:calc(24*var(--u));height:calc(24*var(--u));border-radius:calc(12*var(--u));background:var(--d-accent);color:var(--d-on-accent);font-weight:700;display:grid;place-items:center;font-size:calc(12*var(--u))}
.slot{flex:none;border-radius:calc(10*var(--u));border:calc(2*var(--u)) dashed color-mix(in srgb,var(--d-accent) 55%,transparent);background:color-mix(in srgb,var(--d-accent) 6%,transparent)}
.tile.ghost.stack{box-shadow:0 6px 0 -3px var(--d-panel),0 6px 0 -2px var(--d-hair),0 12px 0 -6px var(--d-panel),0 12px 0 -5px var(--d-hair),0 14px 34px rgba(0,0,0,.28)}
[data-dragging] .lanes{scroll-snap-type:none}
[data-dragging] .tile,[data-dragging] .lanes,[data-dragging] .cards{touch-action:none}
.board::after{content:"";position:absolute;top:0;bottom:0;left:0;width:var(--touch);z-index:3;pointer-events:none;opacity:0;background:linear-gradient(90deg,color-mix(in srgb,var(--d-accent) 32%,transparent),transparent);transition:opacity .2s ${EASE}}
.board[data-edge]::after{opacity:1}
.board[data-edge=right]::after{left:auto;right:0;transform:scaleX(-1)}
[data-dragging]{cursor:grabbing}
[data-dragging] .tile{cursor:grabbing}
.page{position:absolute;inset:0;overflow-y:auto;padding:calc(24*var(--u));scrollbar-width:thin}
.page .inner{max-width:calc(780*var(--u));margin:0 auto;display:flex;flex-direction:column}
.page .inner.slim{max-width:calc(640*var(--u))}
.page .inner.full{max-width:none}
.page[data-view=waiting]{padding:calc(12*var(--u)) calc(16*var(--u)) calc(24*var(--u))}
.whead{display:flex;align-items:center;gap:calc(12*var(--u));min-height:var(--touch);margin-bottom:calc(8*var(--u))}
.whead .note{flex:1;display:block;min-height:0}
.worder{position:relative;flex:none;display:inline-grid;grid-auto-flow:column;grid-auto-columns:1fr;padding:calc(2*var(--u));background:color-mix(in srgb,var(--d-ink) 7%,transparent)}
.worder::before{content:"";position:absolute;top:calc(2*var(--u));bottom:calc(2*var(--u));left:calc(2*var(--u));width:calc(50% - 2*var(--u));border-radius:9999px;background:var(--d-ink);transition:translate .32s ${EASE}}
.worder[data-order=old]::before{translate:100% 0}
.worder button{position:relative;z-index:1;height:calc(28*var(--u));padding:0 calc(12*var(--u));border:0;background:none;color:var(--d-soft);font-size:calc(13*var(--u));font-weight:600;white-space:nowrap;transition:color .32s ${EASE}}
.worder button[aria-pressed=true]{color:var(--d-ground)}
.waitgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,calc(var(--col) - 24*var(--u))),1fr));grid-auto-rows:1fr;gap:calc(8*var(--u))}
.waitgrid>.tile{min-width:0}
.tile.wrow{--pl:calc(12*var(--u));--pr:calc(10*var(--u));--wh:calc(36*var(--u));padding-bottom:0}
.wact{display:flex;align-items:center;gap:calc(8*var(--u));height:var(--wh);flex:none;margin:calc(2*var(--u)) calc(-1*var(--pr)) 0 calc(-1*var(--pl));padding:0 calc(4*var(--u)) 0 var(--pl);box-sizing:border-box;border-top:1px solid var(--d-hair);border-radius:0 0 calc(9*var(--u)) calc(6*var(--u))/0 0 calc(9*var(--u)) calc(9*var(--u));background:color-mix(in srgb,var(--d-raised) 45%,transparent);font-size:calc(12*var(--u))}
.wact>.wsay{display:block;flex:1;padding:0;color:var(--d-soft);font-weight:600;line-height:calc(20*var(--u))}
.wact>.wsay.accent{color:var(--d-accent)}
.wact>.wsay.warn{color:var(--d-warn)}
.wact>.askline{display:flex;min-width:0;align-items:center;gap:calc(6*var(--u));align-self:stretch;border:0;background:none;text-align:left}
.askline .spark{flex:none;width:calc(14*var(--u));height:calc(14*var(--u))}
.wbtns{flex:none;display:flex;gap:calc(4*var(--u))}
.wact .mseat{width:calc(28*var(--u));height:calc(28*var(--u));color:var(--d-soft)}
@media (pointer:coarse){.tile.wrow{--wh:max(45px,calc(45*var(--u)))}.wbtns{gap:0}.wact{padding-right:0}.wact .mseat{width:var(--touch);height:var(--touch);padding:calc(8*var(--u));background-clip:content-box}}
.askfull{padding:calc(14*var(--u)) calc(16*var(--u)) calc(18*var(--u));overflow-y:auto;scrollbar-width:thin}
.askfull p{margin:calc(10*var(--u)) 0 0;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.45}
.page .note{min-height:calc(36*var(--u));display:flex;align-items:center;color:var(--d-faint)}
.list{background:var(--d-panel);border:1px solid var(--d-hair);border-radius:calc(10*var(--u));overflow:hidden}
.list.pad{padding:calc(10*var(--u))}
.list.mine{overflow:visible}
.line{position:relative;display:flex;flex-direction:column;gap:calc(7*var(--u));padding:calc(14*var(--u)) calc(20*var(--u));border-bottom:1px solid var(--d-hair);cursor:pointer;outline:none}
.line:focus-visible{background:color-mix(in srgb,var(--d-accent) 8%,transparent)}
.line:hover{background:color-mix(in srgb,var(--d-raised) 45%,transparent)}
.line:last-child{border-bottom:0}
.line::before{content:"";position:absolute;left:0;top:0;bottom:0;width:calc(4*var(--u));background:var(--pi)}
.line .h{display:flex;align-items:center;gap:calc(7*var(--u));font-size:calc(12*var(--u));min-width:0}
.line .h .ago{margin-left:auto;color:var(--d-faint);flex:none}
.line .t{font-weight:600;font-size:calc(15*var(--u));line-height:1.3;overflow-wrap:anywhere}
.line .w{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0}
.line .w .who{flex:0 1 auto;max-width:50%}
.askby{display:flex;align-items:center;gap:calc(6*var(--u));min-width:0}
.tile .say{--sc:var(--d-accent);position:absolute;left:0;right:0;bottom:0;height:calc(12*var(--u) + var(--fa,calc(24*var(--u))) * .36);box-sizing:border-box;display:flex;align-items:center;gap:calc(5*var(--u));padding:calc(1*var(--u)) calc(10*var(--u)) 0 var(--say-left,calc(12*var(--u)));font-size:calc(12*var(--u));font-weight:600;line-height:1;white-space:nowrap;overflow:hidden;pointer-events:none;background:color-mix(in srgb,var(--sc) 12%,var(--d-panel));border-top:1px solid color-mix(in srgb,var(--sc) 30%,transparent);border-radius:0 0 calc(9*var(--u)) calc(6*var(--u))/0 0 calc(9*var(--u)) calc(9*var(--u))}
.tile .say[data-handling=waiting]{--sc:var(--d-warn)}
.tile .say .spark{width:calc(12*var(--u));height:calc(12*var(--u))}
.tile .say .shim{min-width:0;overflow:hidden;text-overflow:ellipsis;padding:calc(2*var(--u)) 0;color:transparent;-webkit-background-clip:text;background-clip:text;background-image:linear-gradient(90deg,var(--sc) 38.9%,color-mix(in srgb,var(--d-ink) 10%,var(--sc)) 41.7%,color-mix(in srgb,var(--d-ink) 33%,var(--sc)) 44.4%,color-mix(in srgb,var(--d-ink) 56%,var(--sc)) 47.2%,color-mix(in srgb,var(--d-ink) 66%,var(--sc)) 50%,color-mix(in srgb,var(--d-ink) 56%,var(--sc)) 52.8%,color-mix(in srgb,var(--d-ink) 33%,var(--sc)) 55.6%,color-mix(in srgb,var(--d-ink) 10%,var(--sc)) 58.3%,var(--sc) 61.1%);background-size:300% 100%;background-repeat:no-repeat;background-position:100% 0;animation:shim var(--sp,2300ms) cubic-bezier(.37,0,.63,1) var(--sd,0ms) infinite}
.tile .say[data-said=in]{animation:say-in .28s ${EASE} both}
.tile .say[data-said=out]{animation:say-out .28s ${EASE} both}
.tile[data-said=on] .f .ago,.tile[data-said=on] .f .act .p99-badge{opacity:0}
.tile[data-said=in] .f .ago,.tile[data-said=in] .f .act .p99-badge{animation:say-out .28s ${EASE} both}
.tile[data-said=out] .f .ago,.tile[data-said=out] .f .act .p99-badge{animation:say-in .28s ${EASE} both}
@keyframes shim{from{background-position:100% 0}to{background-position:0 0}}
@keyframes say-in{from{opacity:0}}
@keyframes say-out{to{opacity:0}}
.pinmark{display:inline-grid;place-items:center;color:var(--d-accent);flex:none}
.wrow{touch-action:pan-y}
.wrow.swiping{overflow:hidden}
.swipeact{position:absolute;top:0;bottom:0;width:0;display:grid;place-items:center;overflow:hidden;color:#111;z-index:2;border-radius:0}
.swipeact.seen{background:var(--d-seen)}
.swipeact.pin{background:var(--d-accent)}
.swipeact .i{stroke-width:2.2}
.toast.undo .btn{height:var(--ctl);min-height:var(--ctl);color:inherit}
.section{margin-top:calc(24*var(--u))}
.section>.lbl{font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint);min-height:calc(28*var(--u));display:flex;align-items:center;padding:0 calc(4*var(--u))}
.section.actions{display:flex;flex-wrap:wrap;gap:calc(8*var(--u));align-items:center}.actions .btn:not(.icon):not(.small){height:var(--tap);min-height:var(--tap)}
.srow{display:flex;align-items:center;justify-content:space-between;min-height:calc(52*var(--u));padding:calc(6*var(--u)) calc(16*var(--u));border:0;border-bottom:1px solid var(--d-hair);gap:calc(12*var(--u));width:100%;background:transparent;text-align:left}
.srow:last-child{border-bottom:0}
.srow.link:hover{background:color-mix(in srgb,var(--d-raised) 45%,transparent)}
.who-name{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0}
.profile{display:flex;align-items:center;gap:calc(16*var(--u));min-height:calc(96*var(--u));padding:0 calc(4*var(--u))}
.profile .uname{font-size:calc(20*var(--u));font-weight:600}
.ver{margin:calc(24*var(--u)) calc(4*var(--u))}
.keys{display:flex;gap:calc(4*var(--u))}
kbd{display:inline-grid;place-items:center;min-width:calc(22*var(--u));height:calc(22*var(--u));padding:0 calc(5*var(--u));border-radius:calc(5*var(--u));border:1px solid var(--d-hair);background:var(--d-raised);font:600 calc(11*var(--u))/1 var(--font-mono,"P99 Mono",ui-monospace,monospace);color:var(--d-soft)}
.blank{position:absolute;inset:0;display:grid;place-content:center;justify-items:center;gap:calc(12*var(--u));color:var(--d-faint);text-align:center;padding:calc(24*var(--u))}
.tabs{flex:none;display:none;height:calc(58*var(--u) + var(--sb));padding-bottom:var(--sb);background:var(--d-panel);border-top:1px solid var(--d-hair)}
.tabs button{flex:1;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(3*var(--u));font-size:calc(11*var(--u));color:var(--d-faint);position:relative;min-height:var(--touch)}
.tabs button[aria-current=true]{color:var(--d-accent);font-weight:600}
.tabs .badge{position:absolute;top:calc(5*var(--u));left:calc(50% + 4*var(--u));min-width:calc(20*var(--u));height:calc(20*var(--u));padding:0 calc(4*var(--u));border-radius:calc(9*var(--u));background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700;display:grid;place-items:center;border:calc(2*var(--u)) solid var(--d-panel)}
.fab{display:none;position:absolute;right:calc(16*var(--u));bottom:calc(58*var(--u) + var(--sb) + 16*var(--u));width:calc(48*var(--u));height:calc(48*var(--u));border-radius:50%;border:0;background:var(--d-accent);color:var(--d-on-accent);place-items:center;box-shadow:0 4px 14px rgba(0,0,0,.25);z-index:3}
.pickbar{position:absolute;left:50%;bottom:calc(20*var(--u));transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:calc(10*var(--u));padding:calc(8*var(--u)) calc(8*var(--u)) calc(8*var(--u)) calc(16*var(--u));border-radius:calc(12*var(--u));background:var(--d-panel);border:1px solid var(--d-hair);box-shadow:0 8px 28px rgba(0,0,0,.2);color:var(--d-ink);max-width:calc(100% - 24*var(--u));box-sizing:border-box;white-space:nowrap}
.pickmarks{display:flex;gap:calc(2*var(--u))}
.pickbar .pickmark{width:var(--tap);height:var(--tap);min-width:var(--tap);min-height:var(--tap)}
.pickbar .pickmark .p99-tick{width:calc(22*var(--u));height:calc(22*var(--u));font-size:calc(13*var(--u))}
@media (pointer:coarse){.pickbar .pickmark{width:var(--touch);height:var(--touch);min-width:var(--touch);min-height:var(--touch)}}
.notes{position:absolute;left:50%;bottom:calc(24*var(--u) + var(--sb));transform:translateX(-50%);z-index:40;display:flex;flex-direction:column;gap:calc(8*var(--u));align-items:center;pointer-events:none;width:min(560*var(--u),calc(100% - 32*var(--u)))}
.toast{pointer-events:auto;margin:0;padding:calc(10*var(--u)) calc(14*var(--u));border-radius:calc(10*var(--u));background:var(--d-toast);color:var(--d-on-toast);box-shadow:0 8px 28px rgba(0,0,0,.25);font-size:calc(13*var(--u));line-height:1.35;display:flex;align-items:center;gap:calc(10*var(--u));animation:toast-in .18s ${EASE};transition:opacity .2s ${EASE},transform .2s ${EASE}}
.toast.out{opacity:0;transform:translateY(calc(6*var(--u)))}
.toast.bad{background:var(--d-bad);color:#fff}
.toast.warn{background:var(--d-warn);color:#111}
.toast,.away,.blank p{white-space:pre-line}
.toast.ask .btn{height:var(--ctl);min-height:var(--ctl)}
@keyframes toast-in{from{opacity:0;transform:translateY(calc(6*var(--u)))}}
.over{position:fixed;inset:0;z-index:50;background:var(--d-scrim);display:flex;align-items:flex-start;justify-content:center;padding:12vh calc(16*var(--u)) calc(16*var(--u));animation:fade .16s ${EASE};transition:opacity .16s ${EASE}}
.over.out{opacity:0}
.over.drop{background:transparent;display:block;padding:0;animation:none}
.over.drop .dialog.drop{position:absolute;max-height:min(60vh,420*var(--u));border-radius:calc(14*var(--u));box-shadow:0 12px 32px -8px rgba(0,0,0,.22),0 2px 6px rgba(0,0,0,.08);animation:drop .14s cubic-bezier(.33,1,.68,1);transform-origin:top center}
.over.drop .dialog.drop[data-from=below]{transform-origin:bottom center}
.over.drop.out .dialog.drop{transform:translateY(calc(-4*var(--u))) scale(.98);transition:transform .14s cubic-bezier(.33,1,.68,1)}
.over.drop .dialog.drop .dh{display:none}
.over.drop .plist{padding:calc(6*var(--u))}
@keyframes drop{from{opacity:0;transform:translateY(calc(-4*var(--u))) scale(.98)}}
.prow .tick{flex:none;color:var(--d-accent)}
.prow[data-tone=bad]{color:var(--d-bad)}
.prow[data-tone=add]{color:var(--d-accent)}
.rrow.add-project{color:var(--d-accent);margin-top:calc(2*var(--u))}
.spot.add-project{color:var(--d-accent)}
.why .said{margin:0;color:var(--d-bad)}
.top .kinds .i{flex:none;color:var(--d-faint);transition:transform .14s cubic-bezier(.33,1,.68,1)}
.top .kinds[aria-expanded=true] .i{transform:rotate(180deg)}
@keyframes fade{from{opacity:0}}
.dialog{width:min(440*var(--u),100%);max-height:76vh;display:flex;flex-direction:column;background:var(--d-panel);border:1px solid var(--d-hair);border-radius:calc(14*var(--u));box-shadow:0 20px 60px rgba(0,0,0,.3);outline:none;overflow:hidden}
.dh{flex:none;display:flex;align-items:center;gap:calc(8*var(--u));min-height:calc(52*var(--u));padding:0 calc(6*var(--u)) 0 calc(16*var(--u));border-bottom:1px solid var(--d-hair)}
.dh h3{margin:0;font-size:calc(15*var(--u));font-weight:600;flex:1}
.pbody{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.pbody>.field{margin:calc(10*var(--u)) calc(12*var(--u)) calc(4*var(--u));width:auto}
.plist{list-style:none;margin:0;padding:calc(6*var(--u));overflow-y:auto;min-height:0}
.phead.pgroup{display:flex;align-items:center;gap:calc(8*var(--u))}
.phead.pgroup .sbadge{font-size:calc(8*var(--u));letter-spacing:0}
.phead{padding:calc(10*var(--u)) calc(10*var(--u)) calc(4*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.prow{display:flex;align-items:center;gap:calc(10*var(--u));width:100%;min-height:calc(34*var(--u));padding:calc(4*var(--u)) calc(10*var(--u)) calc(4*var(--u)) calc(12*var(--u));border:0;border-radius:calc(6*var(--u))!important;background:transparent;text-align:left;margin-bottom:calc(2*var(--u))}
@media (pointer:coarse){.prow{min-height:var(--touch)}}
.prow[data-cursor],.prow:hover{background:var(--d-raised)}
.prow[aria-selected=true] .lab{font-weight:600}
.prow .i{flex:none;color:var(--d-soft)}
.prow .dot{flex:none;width:calc(12*var(--u));height:calc(12*var(--u));border-radius:calc(3*var(--u));background:var(--pi)}
.prow{position:relative}
.prow .counts{display:flex;gap:calc(8*var(--u));font-size:calc(12*var(--u));font-variant-numeric:tabular-nums}
.prow .counts .w{color:var(--d-bad)}.prow .counts .o{color:var(--d-accent)}
.prow.fold{color:var(--d-soft)}
.prow.fold[aria-expanded=false] svg:last-child{transform:rotate(-90deg)}
.prow[data-forgot] .lab{color:var(--d-soft)}
li.sorting .prow{background:var(--d-raised);box-shadow:0 4px 14px rgba(0,0,0,.18)}
.pfoot{margin:0;padding:calc(8*var(--u)) calc(16*var(--u)) calc(12*var(--u))}
.pacts{display:flex;flex-wrap:wrap;gap:calc(8*var(--u));padding:calc(8*var(--u)) calc(12*var(--u)) 0}
.dialog.wide{width:min(560*var(--u),100%)}
.team{overflow-y:auto;padding-bottom:calc(12*var(--u))}
.team>*{flex-shrink:0}
.team .plist{overflow:visible;min-height:auto}
.team-top{display:flex;padding:calc(12*var(--u))}
.team-list{overflow:visible}
.team-row{display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(8*var(--u)) calc(10*var(--u));border-bottom:1px solid var(--d-hair)}
.team-row:last-child{border-bottom:0}
.team-line{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0}
.team-who{flex-direction:row;align-items:baseline;gap:calc(4*var(--u))}
.team-held{padding-left:calc(42*var(--u))}
.team-acts{display:flex;flex-wrap:wrap;gap:calc(6*var(--u));padding-left:calc(42*var(--u))}
.space-acts{display:flex;align-items:center;gap:calc(8*var(--u));flex:none}
.srow.space-sure{flex-wrap:wrap;background:color-mix(in srgb,var(--d-bad) 8%,transparent)}
.connintro{display:flex;flex-direction:column;gap:calc(2*var(--u));padding:calc(12*var(--u)) calc(16*var(--u)) 0}
.connways .connaddr{padding:calc(12*var(--u)) calc(16*var(--u))}
.connways>.srow,.connways>.connhow{border-top:1px solid var(--d-hair);border-bottom:0}
.connways>.connhow{border-top:0}
.connspace{border-top:1px solid var(--d-hair)}
.connspace>.srow:last-child,.connspace>.connone:last-child>:last-child{border-bottom:0}
.connspace>.connhead{min-height:calc(44*var(--u));background:color-mix(in srgb,var(--d-raised) 45%,transparent)}
.srow.conn .small,.srow.connsaid,.connplace .small{white-space:normal}
.srow.conn .el{white-space:normal}
.conns a.btn{color:inherit;text-decoration:none}
.srow.conn{align-items:flex-start;padding-block:calc(10*var(--u))}
.srow.conn>.connmark{margin-top:calc(1*var(--u))}
.srow.conn>.btn,.srow.conn>.space-acts{align-self:center}
.connuses{display:flex;flex-wrap:wrap;gap:calc(6*var(--u));padding-top:calc(6*var(--u))}
.connuse{display:inline-flex;align-items:center;gap:calc(6*var(--u));min-width:0;max-width:100%;padding:calc(3*var(--u)) calc(9*var(--u)) calc(3*var(--u)) calc(5*var(--u));border-radius:999px;background:var(--d-raised);color:var(--d-soft)}
.connone>.srow:last-child{border-bottom:1px solid var(--d-hair)}
.connplaces{padding-left:calc(30*var(--u));border-bottom:1px solid var(--d-hair)}
.srow.connplace{justify-content:flex-start;flex-wrap:nowrap}
.srow.connplace>.btn{margin-left:auto}
.connplace:not([data-on])>:first-child{opacity:.55}
.connone:has(.connplaces)>.srow.conn{border-bottom:0}
@container p99 (max-width:30em){
  .connone>.srow.conn{flex-wrap:wrap}
  .connone>.srow.conn>.grow{flex-basis:calc(100% - 40*var(--u))}
  .connone>.srow.conn>.space-acts{flex-basis:100%;padding-left:calc(30*var(--u))}
  .conns .space-sure>.grow{flex-basis:100%}
}
[data-how] .i{color:var(--d-faint)}[data-how][aria-expanded=true] .i{transform:rotate(180deg)}
.connmark{width:calc(18*var(--u));height:calc(18*var(--u))}
.connhow{display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(2*var(--u)) calc(16*var(--u)) calc(14*var(--u))}
.connline{display:flex;align-items:center;gap:calc(8*var(--u));min-width:0}
.connline code{flex:1;min-width:0;padding:calc(6*var(--u)) calc(10*var(--u));border-radius:calc(8*var(--u));background:var(--d-raised);font-family:var(--font-mono,"P99 Mono",ui-monospace,monospace);font-size:calc(12*var(--u));overflow-wrap:anywhere;user-select:all}
.connhow p{margin:0 0 calc(4*var(--u))}
.connhow ol{margin:0;padding-left:calc(22*var(--u));display:flex;flex-direction:column;gap:calc(4*var(--u))}
.connhow li .connline{margin-top:calc(6*var(--u))}
.team-sure{display:flex;flex-wrap:wrap;align-items:center;gap:calc(6*var(--u));padding:calc(8*var(--u)) calc(10*var(--u)) calc(8*var(--u)) calc(42*var(--u));background:color-mix(in srgb,var(--d-bad) 8%,transparent);border-radius:calc(12*var(--u))}
.team-form{display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(12*var(--u));margin:calc(8*var(--u)) calc(12*var(--u));border:1px solid var(--d-hair);border-radius:calc(14*var(--u));background:var(--d-ground)}
.team-two{display:flex;gap:calc(8*var(--u));flex-wrap:wrap}.team-two .field{flex:1 1 calc(180*var(--u))}
.team-form .lbl{margin:calc(4*var(--u)) calc(2*var(--u)) 0;font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.team-roles{align-self:flex-start}
.team-scope{display:flex;flex-wrap:wrap;gap:calc(6*var(--u))}
.team-go{display:flex;justify-content:flex-end;gap:calc(8*var(--u));margin-top:calc(4*var(--u))}
.team-note{margin:calc(12*var(--u)) calc(16*var(--u))}
select.team-role{--sh:calc(28*var(--u));flex:none;height:calc(28*var(--u));border:1px solid var(--d-hair);background:var(--d-raised);padding:0 calc(12*var(--u));font-weight:600;font-size:calc(13*var(--u))}
.btn.danger{color:var(--d-bad)}
.btn.small.danger:hover{background:color-mix(in srgb,var(--d-bad) 12%,transparent)}
.why{display:flex;flex-direction:column;gap:calc(10*var(--u));padding:calc(14*var(--u))}
.why .where{display:flex;flex-direction:column;gap:calc(6*var(--u))}
.why .where .p99-dd,.why .where .p99-dd-btn{width:100%}
.why .where .p99-dd-btn{justify-content:space-between}
.why .where select{--sh:var(--ctl);width:100%;height:var(--ctl);border:1px solid var(--d-hair);border-radius:9999px;background-color:var(--d-raised);padding:0 calc(14*var(--u));font-weight:600}
.why .row{display:flex;justify-content:flex-end;gap:calc(8*var(--u))}
.keysheet{border:0;border-radius:0;overflow-y:auto;display:flex;gap:calc(28*var(--u));padding:calc(8*var(--u)) calc(20*var(--u)) calc(16*var(--u));max-height:min(72vh,720*var(--u));align-items:flex-start}
.keysheet .keycol{flex:1 1 0;min-width:0}
.keysheet .keygroup{padding:0 0 calc(14*var(--u))}
.keysheet h4{margin:calc(6*var(--u)) 0 calc(6*var(--u));font-size:calc(11*var(--u));font-weight:600;line-height:1.2;text-transform:uppercase;letter-spacing:.06em;color:var(--d-faint)}
.keysheet .srow{display:grid;grid-template-columns:calc(128*var(--u)) 1fr;gap:calc(12*var(--u));align-items:center;padding:calc(3*var(--u)) 0;min-height:0;border:0}
.keysheet .keys{display:flex;flex-wrap:wrap;gap:calc(4*var(--u))}
.keysheet .says{color:var(--d-soft);display:block;line-height:1.5}
.keysheet .says .p99-tick{display:inline-grid;vertical-align:calc(-3*var(--u));margin:0 calc(2*var(--u))}
.nsearch{padding:calc(12*var(--u)) calc(12*var(--u)) calc(4*var(--u))}

@container p99 (min-width:85.7142em){
  .rail{display:flex}
}
@container p99 (min-width:50em){
  .lane{transition:background-color .14s ${EASE},flex-basis ${MORPH_MS}ms ${EASE},flex-grow ${MORPH_MS}ms ${EASE},min-width ${MORPH_MS}ms ${EASE}}
  .lane.thin,.lane.morph{overflow:hidden}
  .lane>:is(h2,.spans,.cards){min-width:var(--col);transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s}
  .lane .rib{display:flex;position:absolute;left:0;top:0;bottom:0;width:var(--rib);flex-direction:column;align-items:center;padding:0;border:0;border-radius:calc(14*var(--u));background:transparent;color:inherit;font:inherit;font-size:calc(14*var(--u));font-weight:600;opacity:0;visibility:hidden;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s ${MORPH_MS}ms}
  .rib .rcount{margin-top:calc(11*var(--u))}
  .rib .vname{writing-mode:vertical-rl;margin-top:calc(11*var(--u));margin-bottom:calc(12*var(--u));min-height:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
  .lane.thin:not(.is-target,.held){flex:0 0 var(--rib);min-width:var(--rib)}
  .lane.thin:not(.is-target,.held)>:is(h2,.spans,.cards){opacity:0;visibility:hidden;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s ${MORPH_MS}ms}
  .lane.thin:not(.is-target,.held) .rib{opacity:1;visibility:visible;transition:opacity ${MORPH_MS}ms ${EASE},visibility 0s}
}
@container p99 (min-width:50em) and (max-width:85.7128em){
  .irail{display:flex}
  .top{height:calc(60*var(--u));padding:0 calc(16*var(--u));border-bottom:0;gap:calc(10*var(--u))}
  .top .title{max-width:calc(200*var(--u))}
  .top .title .sub{display:none}
  .top .searchwrap{flex:1;width:auto;min-width:calc(140*var(--u))}
  .top .spacer{display:none}
  .top .btn.primary span{display:none}
  .top .btn.primary{width:var(--tap);min-width:var(--tap);padding:0;aspect-ratio:1}
  .lanetabs{display:flex}
  .lanes{padding:calc(4*var(--u)) calc(16*var(--u)) calc(12*var(--u));gap:calc(8*var(--u));scroll-snap-type:x mandatory}
}
@container p99 (max-width:49.9984em){
  .ntitle{display:flex;padding-top:0}
  .top{display:none}
  .lanetabs{display:flex;height:calc(52*var(--u));background:var(--d-panel);border-bottom:1px solid var(--d-hair)}
  .lanetabs .ink{display:block;position:absolute;left:0;top:50%;height:calc(28*var(--u));margin-top:calc(-14*var(--u));box-sizing:border-box;border-radius:999px;border:1px solid color-mix(in srgb,var(--d-accent) 50%,transparent);background:color-mix(in srgb,var(--d-accent) 13%,transparent);pointer-events:none;will-change:transform,width}
  .lanetabs[data-ink] .chip[aria-pressed=true]{background:transparent;border-color:transparent}
  .lanes{padding:0;gap:0;overflow-x:auto;overflow-y:hidden;scroll-snap-type:x mandatory;overscroll-behavior-x:contain;scrollbar-width:none}
  .lanes::-webkit-scrollbar{display:none}
  .lanes.more{-webkit-mask-image:none;mask-image:none}
  .lane{flex:0 0 100%;min-width:0;display:flex;background:transparent;border-radius:0;scroll-snap-align:start;scroll-snap-stop:always}
  .lane h2{min-height:calc(40*var(--u));padding:0 calc(8*var(--u)) 0 calc(16*var(--u));color:var(--d-faint);font-size:calc(12*var(--u))}
  .lane h2>.lname,.lane h2>.p99-count{display:none}
  .lane h2:not(:has(.marks)){display:none}
  .cards{padding:calc(8*var(--u)) calc(8*var(--u)) calc(96*var(--u));gap:calc(8*var(--u))}
  .tile{padding:calc(12*var(--u)) calc(12*var(--u)) calc(12*var(--u)) calc(13*var(--u))}
  .tile .t{font-size:calc(16*var(--u));font-weight:600}
  .tile .f{font-size:calc(14*var(--u));--fa:calc(28*var(--u))}
  .tile{--fa:calc(28*var(--u));--say-left:calc(13*var(--u))}
  .tile.wrow{--pl:calc(13*var(--u));--pr:calc(12*var(--u))}
  .page[data-view=waiting]{padding:calc(4*var(--u)) calc(8*var(--u)) calc(24*var(--u))}
  .whead .note{padding:0 0 0 calc(8*var(--u))}
  .empty{margin:calc(16*var(--u))}
  .tabs{display:flex}
  .fab{display:grid}
  [data-view=board] .fab{display:grid}
  .p99-board:not([data-view=board]) .fab{display:none}
  .page{padding:0 0 calc(24*var(--u))}
  .page .note{padding:0 calc(16*var(--u))}
  .list{border-radius:0;border-width:1px 0}
  .line{padding:calc(14*var(--u)) calc(16*var(--u)) calc(14*var(--u)) calc(20*var(--u))}
  .line .t{font-size:calc(16*var(--u))}
  .section>.lbl{padding:0 calc(16*var(--u))}
  .section.actions{padding:0 calc(16*var(--u))}
  .shelp{margin:calc(6*var(--u)) calc(16*var(--u)) 0}
  .profile{padding:0 calc(16*var(--u))}
  .pickbar{bottom:calc(58*var(--u) + var(--sb) + 12*var(--u))}
  .notes{bottom:calc(58*var(--u) + var(--sb) + 16*var(--u))}
  .over{align-items:flex-end;padding:0}
  .dialog{width:100%;max-height:82vh;border-radius:calc(16*var(--u)) calc(16*var(--u)) 0 0;padding-bottom:var(--sb);border-width:1px 0 0}
  .spans{padding:calc(8*var(--u)) calc(16*var(--u))}
}
@container p99 (max-width:22.8em){
  .ntitle .p99-live .lword{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}
  .tile .t{-webkit-line-clamp:4;min-height:0}
  .tile .h{flex-wrap:wrap}
  .tile .h .chip-p{flex-shrink:0!important;max-width:100%}
}
@container p99 (max-width:17em){
  .ntitle{flex-wrap:wrap;padding-block:calc(4*var(--u))}
  .ntitle .pick{order:9;flex:1 0 100%}
  .ntitle .livebox{margin-left:auto}
  .tile .h .p99-card-due{order:5}
  .profile{flex-direction:column;align-items:flex-start}
  .line,.srow{flex-wrap:wrap}
}
${shapeCss(PILLS, ROUNDS)}${squareCss(SQUARES)}
${selectCss(["select"], "", "var(--d-hair)")}
`;

function put(el, ...kids) {
  const list = kids.flat(Infinity).filter((k) => k != null && k !== false).map((k) => (k instanceof Node ? k : document.createTextNode(String(k))));
  const stay = new Set(list);
  for (const old of [...el.childNodes]) if (!stay.has(old)) old.remove();
  let at = el.firstChild;
  for (const k of list) {
    if (k === at) at = at.nextSibling;
    else el.insertBefore(k, at);
  }
}

function qs(v) {
  return String(v).replace(/["\\]/g, "\\$&");
}

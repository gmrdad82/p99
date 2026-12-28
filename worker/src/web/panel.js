import { cardOf, cardSpots, putCard, render as markdown } from "/_p99/markdown.js?v=__P99_VERSION__";
import { appLabel, appLink } from "/_p99/html.js?v=__P99_VERSION__";
import look, { dueShown, dueTinted, joinNames, typing, watchFields } from "/_p99/look.js?v=__P99_VERSION__";
import { stream } from "/_p99/live.js?v=__P99_VERSION__";
import { tips } from "/_p99/tip.js?v=__P99_VERSION__";
import { agentFor, agentOf, agentSvg } from "/_p99/agents.js?v=__P99_VERSION__";
import { stillOf } from "/_p99/still.js?v=__P99_VERSION__";
import { icon, laneInk, spaceEdge } from "/_p99/board-kit.js?v=__P99_VERSION__";
import { CHAIN_SVG, PEN_SVG, answerBody, composed, drafts, goFirst, goPicked, inTime, markDisc, dropdown, dropStyle, pressed, pressing, stillIn, watchBack, len, motion, scrolling, unit } from "/_p99/sheet.js?v=__P99_VERSION__";

import { clock, label, player, recorder, records } from "/_p99/voice.js?v=__P99_VERSION__";

const V = "__P99_VERSION__";
const asset = (path) => new URL(path + "?v=" + V, import.meta.url).href;
if (typeof FontFace === "function" && document.fonts) {
  const had = new Set([...document.fonts].map((f) => f.family.replace(/"/g, "") + f.weight));
  for (const [family, file, weight] of [["P99 Sans", "sans", "400"], ["P99 Sans", "sans-medium", "500"], ["P99 Sans", "sans-semi", "600"], ["P99 Sans", "sans-bold", "700"], ["P99 Verb", "verb", "400"]]) {
    if (had.has(family + weight) || had.has(family + "normal")) continue;
    try { document.fonts.add(new FontFace(family, `url(${asset(`art/${file}.woff2`)}) format("woff2")`, { weight, display: "swap" })); } catch {}
  }
}
const MAX_FILE = 20 * 1024 * 1024;
const MAX_FILES = 30;
const THUMB = 640;
const MINI = 240;
const SLOW_MS = 4000;
const GIVE_UP_MS = 20000;
const BUSY_S = [1, 2, 4, 8];
const BUSY_EVERY_S = 30;
const BUSY_GIVE_UP_MS = 10000;
const DISCORD = "https://discord.gg/XsNcn3kYzn";
const PITOMD = "https://pitomd.com";
const KINDS = ["bug", "feature", "improvement", "question", "task", "video"];
const EDITOR_KINDS = new Set(["task", "video"]);
const STATUSES = ["inbox", "doing", "review", "done"];
const PICK_KEY = "p99:pick";
const VIEWS = ["project", "needs"];
const CARD_VIEWS = ["needs"];
const MARKS = ["check", "cross", ""];
const SOURCES = ["", "human", "agent"];
const STAGES = { received: "inbox", in_progress: "doing", fixed: "done:fixed", dropped: "done:abandoned", duplicate: "done:duplicate" };
const OOXML = "application/vnd.openxmlformats-officedocument.";
const ODF = "application/vnd.oasis.opendocument.";
const TYPES = {
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", gif: "image/gif", avif: "image/avif", pdf: "application/pdf",
  mp4: "video/mp4", webm: "video/webm", mov: "video/quicktime", mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", opus: "audio/ogg", flac: "audio/flac", m4a: "audio/mp4",
  txt: "text/plain", log: "text/plain", md: "text/markdown", html: "text/html", htm: "text/html", csv: "text/csv", json: "application/json", zip: "application/zip",
  docx: OOXML + "wordprocessingml.document", xlsx: OOXML + "spreadsheetml.sheet", pptx: OOXML + "presentationml.presentation",
  odt: ODF + "text", ods: ODF + "spreadsheet", odp: ODF + "presentation",
  doc: "application/msword", xls: "application/vnd.ms-excel", ppt: "application/vnd.ms-powerpoint"
};
const WORDS = {
  board: "Board",
  close: "Close",
  loading: "Loading…",
  signing_in: "Signing you in",
  busy: "P99 is busy. Trying again in {n} s.",
  failed: "Couldn't send; try again.",
  load_failed: "Couldn't load; try again.",
  slow: "This is taking longer than usual.",
  offline: "You're offline; try again when you're back.",
  retry: "Retry",
  remove: "Remove",
  preview: "Preview",
  previous_file: "Previous file",
  next_file: "Next file",
  all_files: "All files",
  view: "View",
  download: "Download",
  new_tab: "Open in a new tab",
  copy_link: "Copy link",
  copied: "Copied",
  no_card: "There's no card {key} here for you.",
  pdf_pages: { one: "PDF · 1 page", other: "PDF · {count} pages" },
  kind_bug: "Bug",
  kind_feature: "Idea",
  kind_improvement: "Improvement",
  kind_question: "Question",
  kind_task: "Task",
  kind_video: "Video",
  status_inbox: "Received",
  status_doing: "In progress",
  status_review: "In review",
  status_fixed: "Fixed",
  status_abandoned: "Dropped",
  status_duplicate: "Duplicate",
  landed: "Landed",
  only_branch: "The fix is written but isn't in a build yet.",
  list_title: "Cards",
  view_label: "Show",
  view_project: "This project",
  view_needs: "Validating",
  source_label: "Last change by",
  source_all: "Everyone",
  source_human: "People",
  source_agent: "Agents",
  projects_none: "No projects yet.",
  cards_empty: "No cards here.",
  needs_empty: "Nothing is waiting on ✓ or ✗.",
  tab_mine: "Mine",
  tab_all: "All",
  filter_status: "Status",
  filter_kind: "Kind",
  filter_search: "Search",
  filter_search_hint: "Key, title or text",
  filter_open: "Open",
  filter_closed: "Closed",
  filter_any: "Any",
  filter_every_kind: "Any kind",
  list_empty: "Nothing here.",
  list_empty_filtered: "Nothing matches these filters.",
  list_no_match: "No cards match “{q}”.",
  unread_mark: "New for you",
  comments: { one: "1 comment", other: "{count} comments" },
  words: { one: "1 word", other: "{count} words" },
  more: "More",
  new_card: "New card",
  new_project: "Project",
  project_needed: "Pick a project.",
  new_kind: "Kind",
  new_title_label: "Title",
  new_title_hint: "What's wrong, or what you need",
  new_body_label: "Details",
  new_body_hint: "What you did, what you expected and what you saw",
  new_files: "Files",
  new_files_hint: "Add files: pick them, drop them here or paste them",
  send: "Send",
  hint_send: "{keys} to send",
  hint_save: "{keys} to save",
  hint_comment: "{keys} to comment",
  cancel: "Cancel",
  back: "Back to the list",
  live: "Live",
  connecting: "Connecting…",
  offline_live: "Offline",
  card_kept: "{why} Showing what was read {ago}.",
  new_above: "New above",
  new_below: "New below",
  filed_by: "Filed by {who}, {when}",
  filed_on: "Filed {when}",
  filed_lead: "Filed by",
  filed_word: "Filed",
  project_said: "Project: {project}",
  space_said: "Space: {space}",
  kind_in_space: "{kind} in {space}",
  filed: "Filed {when}",
  updated: "changed {when}",
  assigned_to: "assigned to {who}",
  duplicate_of: "merged into {n}",
  github_issue: "GitHub issue #{n}",
  github_pull: "GitHub pull request #{n}",
  shot_screenshot: "Screen",
  shot_page: "Whole page",
  shot_region: "Area {n}",
  comment_label: "Reply",
  comment_hint: "Write a comment",
  comment_files: "Files",
  comment_send: "Send reply",
  voice: "Voice note",
  voice_record: "Record a voice note",
  voice_stop: "Stop recording",
  voice_recording: "Recording, up to 5 minutes",
  voice_discard: "Discard the voice note",
  voice_play: "Play",
  voice_pause: "Pause",
  voice_not_allowed: "P99 can't use the microphone here: allow it for this page in the browser.",
  voice_no_mic: "No microphone was found.",
  voice_failed: "The sound can't be played",
  voice_not_made: "The voice note wasn't recorded; try again.",
  newest: "Newest first",
  oldest: "Oldest first",
  order_label: "Order of the discussion",
  reply: "Reply",
  replying_to: "Replying to {who}",
  reply_gone: "replying to a deleted comment",
  reply_cancel: "Cancel the reply",
  mention_list: "People",
  card_link: "card {key}",
  manage: "Manage",
  assignee: "Assignee",
  nobody: "Unassigned",
  assign: "Assign",
  duplicate_label: "Duplicate of",
  duplicate_hint: "Key or words",
  not_duplicate: "Not a duplicate",
  no_match: "Nothing matches",
  saved: "{key} saved",
  dismiss: "Dismiss",
  why_mention: "mentioned you",
  why_reply: "replied to you",
  react: "React",
  reacted: "{who} reacted {emoji}",
  reacted_more: "{who} and {n} more reacted {emoji}",
  reacted_n: "{n} reacted {emoji}",
  you: "You",
  due: "Due",
  due_none: "No due day",
  due_day: "Due day",
  due_said: "Due {when}",
  due_set: "Set a day",
  due_clear: "Clear the due day",
  mark_label: "Mark",
  mark_none: "No mark",
  mark_check: "Worked",
  mark_cross: "Didn't work",
  mark_cross_go: "Save",
  mark_first: "Move this card to Validating or Done first. ✓ or ✗ says how it ended.",
  mark_to_done: "Move to Done",
  mark_why: "Why?",
  mark_why_label: "Why",
  attach: "Attach",
  attach_file: "Attach file",
  files: { one: "1 file", other: "{count} files" },
  files_none: "No files",
  more_tools: "Duplicate or add a link",
  save_details: "Save",
  mark_by: "by {who}",
  edit_any: "Edit the title and details",
  delete: "Delete {key}",
  delete_warn: "Its comments, files and history go with it, and this can't be undone.",
  delete_go: "Hold to delete {key}",
  delete_hold: "Keep holding until the button fills.",
  event_system: "P99",
  pill_created: "filed the card",
  pill_unassigned: "unassigned",
  pill_title: "title edited",
  pill_body: "details edited",
  pill_project: "project edited",
  pill_due: "due {to}",
  pill_answer: "answered",
  pill_already_allowed: "accepted the plan, already allowed",
  pill_already_answered: "took the question back, already answered",
  pill_handling: "picked it up",
  agent_now: "Agent",
  working_on_it: "working on it",
  waiting_on: "waiting on @{who}",
  to_agent: "to",
  talk_run: { one: "{who}, 1 message", other: "{who}, {count} messages" },
  agreed_plan: "Agreed plan",
  agreed: "{who} agreed on a plan",
  stopped: "{who} don't agree",
  turn_of: "{agent}’s turn",
  turn_unseen: "{agent} hasn't answered yet",
  open_question: "{who} still waits for an answer",
  open_question_you: "Your question has no answer yet",
  read_it: "Read it",
  go: "Go",
  go_with: "Go with {agent}",
  no: "No",
  said_go: "Go, said on {key}.",
  said_go_with: "Go with {agent}, said on {key}.",
  said_no: "No, said on {key}.",
  pill_due_clear: "due day cleared",
  pill_landed: "reached {host}",
  pill_merge: "merged {item} in",
  pill_merge_away: "merged into another card",
  pill_merge_other: "merged another card in",
  pill_mail: "e-mailed {to}",
  pill_mail_failed: "e-mail to {to} failed",
  pill_link: "linked {ref}",
  pill_mark_check: "✓ marked",
  pill_mark_cross: "✗ marked",
  pill_mark_clear: "mark cleared",
  links: "Links",
  link_label: "Link",
  link_hint: "A request, commit, tag or URL",
  link_add: "Add",
  move_to: "Move to",
  move_drop: "Drop (close without fixing)",
  moved: "Someone moved this card at the same time. It now shows where it is.",
  too_big: "“{name}” is over 20 MB.",
  too_many_files: "A card holds up to 30 files.",
  title_needed: "Add a title.",
  too_long: "That's over {n} characters; shorten it to send.",
  sending: "Sending…",
  uploading: "Uploading {name}… {pct}%",
  upload_failed: "“{name}” didn't upload; try again.",
  upload_refused: "“{name}” didn't upload: {why}.",
  filed: "Sent as {key}. Replies show up here.",
  sent_partial: "{key} was sent, but some files didn't upload; you can add them again from the card."
};

let o = null;
let me = null;
const S = { open: false, view: null, key: null, list: null, draft: null, assets: null, files: new Map(), seq: 0, ws: null, soon: 0, link: "connecting", news: null };
let root, panel, scroller, scrim;

const phone = matchMedia("(max-width: 37.4375em)");
const small = matchMedia("(max-width: 37.4375em), (max-height: 31.1875em)");
const mid = matchMedia("(min-width: 43.75em) and (max-width: 74.9988em)");

export function open(opts) {
  const v = opts.view;
  if (typeof v === "number" && v && v !== 401 && v !== 403 && v !== 428 && (!busyView(v) || S.open || opts.me || me)) return Promise.resolve();
  if (opts.root !== root || (o && (opts.base || null) !== (o.base || null))) {
    hang();
    if (opts.root !== root) S.assets = null;
    S.list = null;
    S.open = false;
    S.view = null;
    me = null;
  }
  o = opts;
  o.host = o.root.host;
  if (opts.me) me = opts.me;
  if (v === 401 || v === 403) return Promise.resolve(gone());
  return ensure().then(() => {
    show();
    if (busyView(v)) { if (!S.view) busy(); }
    else if (opts.key) item(opts.key);
    else cardFlow();
  });
}

export function shut() {
  if (S.open) close(true);
}

export function forget() {
  if (S.open) close(true);
  drafts.drop();
  S.files.clear();
  S.markWait = null;
  S.list = S.pick = null;
  me = null;
  if (scroller) {
    clear(scroller);
    S.view = null;
  }
}

function draftId(key) { return [(me && (me.email || me.username)) || "", o.base || "", key || ""].join("|"); }

function say(key, args, n) {
  const words = (me && me.strings) || {};
  let v = key in words ? words[key] : WORDS[key];
  if (v && typeof v === "object") v = n === 1 ? v.one : v.other;
  if (typeof v !== "string") return key;
  return v.replace(/\{([a-z0-9_]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === "class") e.className = v;
      else if (k === "text") e.textContent = v;
      else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
  }
  add(e, kids);
  return e;
}
function add(e, kids) {
  for (const k of kids) {
    if (k == null || k === false) continue;
    if (Array.isArray(k)) add(e, k);
    else e.append(k);
  }
}
function clear(e) { while (e.firstChild) e.firstChild.remove(); }
const APPLE = typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || "");
function sendKey(field, verb) {
  field.setAttribute("aria-keyshortcuts", APPLE ? "Meta+Enter" : "Control+Enter");
  field.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || e.isComposing || e.shiftKey || e.altKey || !(APPLE ? e.metaKey : e.ctrlKey)) return;
    e.preventDefault();
    const form = field.form;
    const button = form && form.querySelector("button[type=submit]");
    if (!form || (button && button.disabled)) return;
    if (button) form.requestSubmit(button);
    else form.requestSubmit();
  });
  return h("div", { class: "p99-send" }, field, h("span", { class: "p99-send-hint", "aria-hidden": "true", text: say("hint_" + verb, { keys: APPLE ? "⌘ Enter" : "Ctrl+Enter" }) }));
}
const UPLOAD_LIMIT = 600000;
function enc(s) { return encodeURIComponent(s); }
function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
function uid() {
  if (crypto.randomUUID) return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64;
  b[8] = (b[8] & 63) | 128;
  const x = Array.from(b, (n) => (n + 256).toString(16).slice(1)).join("");
  return x.slice(0, 8) + "-" + x.slice(8, 12) + "-" + x.slice(12, 16) + "-" + x.slice(16, 20) + "-" + x.slice(20);
}
function size(b) {
  if (b < 1024) return b + " B";
  if (b < 1048576) return Math.round(b / 1024) + " KB";
  return (b / 1048576).toFixed(1) + " MB";
}
function when(t) {
  if (!t) return "";
  const n = Date.parse(t);
  if (!isFinite(n)) return String(t);
  return new Date(n).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }).replace(/ /g, "\u00a0");
}
function stamp(t) {
  const n = Date.parse(t);
  return isFinite(n) ? n : 0;
}
function fileType(f, name) {
  const m = /\.([a-z0-9]+)$/i.exec(name || "");
  return (m && TYPES[m[1].toLowerCase()]) || (f.type && f.type !== "text/html" ? f.type : "application/octet-stream");
}
function ghost(p) {
  if (!p) return false;
  if (typeof p === "string") return p === "unknown@users.invalid" || p === "johndoe";
  return p.username === "johndoe" || String(p.email || "").toLowerCase() === "unknown@users.invalid";
}
function projectOf(c) {
  return c.project ? tinted(h("span", { class: "p99-field-project", title: say("project_said", { project: c.project }), text: c.project }), c.project, true) : null;
}
function spaceLine(e) {
  const f = o.fields || {};
  if (f.space) e.style.setProperty("--se", spaceEdge(f.spaceKey || f.space));
  return e;
}
function keySaid(c) {
  const kind = say("kind_" + c.kind), space = o.fields && o.fields.space;
  const said = space ? say("kind_in_space", { kind, space }) : kind;
  return [h("span", { class: "p99-key", title: said, text: c.key }), h("span", { class: "p99-sr", text: said })];
}
function tinted(e, key, project) {
  const f = o.fields && (project && typeof o.fields.projectTint === "function" ? o.fields.projectTint : o.fields.tint);
  if (typeof f === "function" && key) e.style.setProperty("--tint", f(key));
  return e;
}
function nameOf(p) {
  if (!p) return say("event_system");
  if (typeof p === "string") return p.includes("@") ? say("event_system") : p;
  return p.username || p.name || say("event_system");
}
function actorOf(ev) {
  return ev.by && ev.by.username ? ev.by : null;
}
function viaOf(p, via) {
  const v = typeof via === "string" ? via : p && typeof p === "object" && typeof p.via === "string" ? p.via : "";
  return v.trim();
}
function person(p, agent, via) {
  if (ghost(p)) return [];
  if (agent !== true && !(p && typeof p === "object" && p.agent === true)) return [nameOf(p)];
  const by = agentOf(viaOf(p, via));
  const label = by.rest;
  const said = agentFor(viaOf(p, via), nameOf(p));
  const ai = h("span", { class: "p99-ai", role: "img", "aria-label": said, title: said + (label ? " · " + label : ""), "data-agent": by.id });
  ai.innerHTML = agentSvg(viaOf(p, via));
  return [nameOf(p), ai, label ? h("small", { class: "p99-via", text: label }) : null];
}
function faced(box, p, agent, via) {
  if (ghost(p) || (agent !== true && !(p && typeof p === "object" && p.agent === true))) return box;
  const label = viaOf(p, via);
  const by = agentOf(label);
  return composed(box, agentFor(label, nameOf(p)) + (by.rest ? " · " + by.rest : ""), by.id, agentSvg(label));
}
function named(p, agent, via) { return person(p, agent, via).filter((x) => !x || !x.classList || !x.classList.contains("p99-ai")); }
function sayWho(key, args, p) {
  if (ghost(p) && key === "filed_by") return [say("filed", args)];
  const [a, b] = say(key, Object.assign({}, args, { who: "\u0000" })).split("\u0000");
  const face = key === "filed_by" && p && p.username ? [faced(disc(p, 20), p), " "] : [];
  return b === undefined ? [a] : [a, ...face, ...(face.length ? named(p) : person(p)), b];
}

function api(path) {
  return (o.base ? o.base + "api" : "/_p99/api") + path;
}
function auth() {
  if (o.token) return { "X-P99-App": "1", Authorization: "Bearer " + o.token };
  return { "X-P99-App": "1" };
}
function kept() { return o.token ? "omit" : "same-origin"; }
function streamUrl() {
  return o.base ? o.base + "api/stream" : "/_p99/api/stream?app=1";
}
function listen(to) {
  return stream(streamUrl(), () => call("POST", "/stream-ticket"), o && o.heard ? o.heard(to) : to);
}
function fly(p) { return o && o.flight ? o.flight(p) : p; }
function call(method, path, body, type, signal) {
  const headers = Object.assign(auth(), { Accept: "application/json" });
  if (body != null) headers["Content-Type"] = type || "application/json";
  const card = S.living && "/issues/" + enc(S.living.key);
  if (method !== "GET") S.wrote = (S.wrote || 0) + 1;
  if (method !== "GET" && card && (path === card || path.startsWith(card + "/"))) S.living.stop.abort();
  return fly(fetch(api(path), { method, headers, body, credentials: kept(), signal }).then((r) =>
    r.text().then((t) => {
      let data = null;
      try { data = t ? JSON.parse(t) : null; } catch (x) {}
      if (r.status === 401) {
        close(true);
        gone();
      }
      if (!r.ok) {
        const e = new Error((data && (data.said || data.message)) || say("failed"));
        e.status = r.status;
        throw e;
      }
      return data;
    })
  ));
}
function retrying(fn) {
  let attempt = 0;
  const go = () =>
    fn().catch((e) => {
      if (!transient(e) || attempt >= 3) throw e;
      attempt++;
      return wait(600 * Math.pow(2, attempt - 1)).then(go);
    });
  return go();
}
function daily(e) { return !!e && e.status === 429 && /^today's limit\b/.test(e.message || ""); }
function transient(e) { return !e || !e.status || e.status >= 500 || e.status === 408 || (e.status === 429 && !daily(e)); }
function problem(e) { return !navigator.onLine ? say("offline") : (e && e.status && e.message) || say("failed"); }
function loadProblem(e) { return e && e.status ? problem(e) : navigator.onLine ? say("load_failed") : say("offline"); }

function blobOf(id) {
  if (!S.files.has(id)) {
    const p = fly(fetch(api("/files/" + enc(id)), { headers: auth(), credentials: kept() }).then((r) => {
      if (!r.ok) throw new Error(say("failed"));
      return r.blob();
    }));
    p.catch(() => S.files.delete(id));
    S.files.set(id, p);
  }
  return S.files.get(id);
}
function picture(label) { return h("canvas", { role: "img", "aria-label": label, width: 1, height: 1 }); }
function thumb(a, wide = THUMB, done = () => {}, lost = () => {}) {
  const c = picture(a.name || say("preview"));
  blobOf(a.id).then((b) => createImageBitmap(b)).then((bmp) => {
    const k = Math.min(1, wide / Math.min(bmp.width, wide === THUMB ? bmp.width : bmp.height));
    c.width = Math.max(1, Math.round(bmp.width * k));
    c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    bmp.close();
    done(c);
  }).catch(lost);
  return c;
}
const REFRESH = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="M15.8 10A5.8 5.8 0 1 1 13.9 5.7M14.2 2.6V6H10.8"/></svg>';
const IMAGE = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" d="M4.4 3.8H15.6A1.8 1.8 0 0 1 17.4 5.6V14.4A1.8 1.8 0 0 1 15.6 16.2H4.4A1.8 1.8 0 0 1 2.6 14.4V5.6A1.8 1.8 0 0 1 4.4 3.8ZM4.6 13.8L8.6 9.6L11 12L12.8 10.4L15.6 13.4M12.6 7.4H12.7"/></svg>';
const PAGE = '<svg viewBox="0 0 48 62" aria-hidden="true"><path class="sheet" d="M4.5 .5H33L47.5 15V57.5A4 4 0 0 1 43.5 61.5H4.5A4 4 0 0 1 .5 57.5V4.5A4 4 0 0 1 4.5 .5Z"/><path class="fold" d="M33 .5V12A3 3 0 0 0 36 15H47.5Z"/></svg>';
const PLAY = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="currentColor" d="M7 4.6C7 3.8 7.9 3.3 8.6 3.7L16.6 9.1C17.2 9.5 17.2 10.5 16.6 10.9L8.6 16.3C7.9 16.7 7 16.2 7 15.4Z"/></svg>';
function sign(svg, cls) {
  const e = h("span", { class: cls, "aria-hidden": "true" });
  e.innerHTML = svg;
  return e;
}
function clocked(s) { return Number.isFinite(s) && s > 0 ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : ""; }
function plays(a) { return !!a.src && /^(video|audio)\//.test(a.type || ""); }
function filmed(a) { return /^video\//.test(a.type || ""); }
function framed(a) { return /^image\//.test(a.type || "") || (plays(a) && filmed(a)); }
function drawnAs(a) { return a.id + (a.frame_src ? "f" : ""); }
const fills = new WeakMap();
function giveFrame(a, key, still) {
  return still.then((made) => made && call("PUT", "/files/" + enc(a.id) + "/frame" + (made.seconds ? "?seconds=" + made.seconds : ""), made.blob, "image/jpeg")
    .then(() => { if (S.open && num(S.key) === num(key)) later(key, true); })).catch(() => {});
}
function fillFrame(a) {
  const key = fills.get(a);
  if (!key) return;
  fills.delete(a);
  giveFrame(a, key, stillOf(a.src, !!o.token));
}
function frameFrom(it) {
  const url = URL.createObjectURL(it.blob);
  return stillOf(url).finally(() => URL.revokeObjectURL(url));
}
function nearby(e, run) {
  if (!("IntersectionObserver" in window)) return run();
  const eye = new IntersectionObserver((seen) => {
    if (!seen.some((x) => x.isIntersecting)) return;
    eye.disconnect();
    run();
  }, { rootMargin: "200px" });
  eye.observe(e);
}
function fileFace(name) {
  const e = h("span", { class: "p99-tile-page", "aria-hidden": "true" });
  e.innerHTML = PAGE;
  e.append(h("b", { text: (/\.([a-z0-9]{1,4})$/i.exec(name || "") || ["", ""])[1].toUpperCase() }));
  return e;
}
function slab(svg) { return sign(svg, "p99-tile-slab"); }
function twoLines(name, room, wide) {
  if (room <= 0 || wide(name) <= room) return [name];
  const all = Array.from(name);
  const most = (low, high, text) => {
    while (low < high) {
      const at = (low + high + 1) >> 1;
      if (wide(text(at)) <= room) low = at;
      else high = at - 1;
    }
    return low;
  };
  const full = most(1, all.length, (n) => all.slice(0, n).join(""));
  let cut = full;
  for (let n = full; n > full / 2; n--) if (/[\s_-]/.test(all[n - 1])) { cut = n; break; }
  const rest = all.slice(cut);
  if (wide(rest.join("")) <= room) return [all.slice(0, cut).join(""), rest.join("")];
  const middle = (n) => rest.slice(0, Math.floor(n / 2)).join("") + "…" + rest.slice(rest.length - Math.ceil(n / 2)).join("");
  return [all.slice(0, cut).join(""), middle(most(1, rest.length - 1, middle))];
}
const ruler = document.createElement("canvas").getContext("2d");
function nameTiles(ul) {
  for (const e of ul.querySelectorAll(".p99-tile-name")) {
    const css = getComputedStyle(e);
    ruler.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const lines = twoLines(e.p99Name, e.clientWidth - 1, (text) => ruler.measureText(text).width);
    if (lines.join("\n") !== e.p99Lines) e.replaceChildren(...lines.flatMap((line, n) => (n ? [h("br"), line] : [line])));
    e.p99Lines = lines.join("\n");
  }
}
const tilesSeen = new ResizeObserver((all) => all.forEach((x) => nameTiles(x.target)));
if (document.fonts) document.fonts.addEventListener("loadingdone", () => root && root.querySelectorAll(".p99-tiles").forEach(nameTiles));
function tileList(cls, kids) {
  const ul = h("ul", { class: "p99-tiles" + (cls ? " " + cls : "") }, kids);
  tilesSeen.observe(ul);
  return ul;
}
function tileKids(name, face, small) {
  const words = h("span", { class: "p99-tile-name", text: name });
  words.p99Name = name;
  return [h("span", { class: "p99-tile-face" }, face), words, small ? h("small", { text: small }) : null];
}
function tile(a) {
  const name = a.name || "file";
  const long = a.pages ? say("pdf_pages", { count: a.pages }, a.pages) + ", " : "";
  const kids = tileKids(name, framed(a) ? slab(plays(a) ? PLAY : IMAGE) : fileFace(name), size(a.bytes || 0));
  const shown = framed(a) || plays(a);
  const box = shown ? lensable(a, kids, "p99-tile") : h("a", { href: "#", class: "p99-tile", onclick: a.view ? seal(a) : download(a) }, kids);
  const label = name + ", " + long + size(a.bytes || 0);
  box.title = name + (long ? "\n" + long.slice(0, -2) : "");
  box.setAttribute("aria-label", label);
  if (filmed(a) ? !a.frame_src : !framed(a)) return box;
  const [face, , small] = kids;
  const come = (e, more) => {
    face.replaceChildren(h("span", { class: "p99-tile-pic" }, e, more));
    motion(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 160, easing: "cubic-bezier(0.4, 0, 0.2, 1)" });
  };
  const lost = () => {
    if (filmed(a)) return;
    box.setAttribute("data-failed", "");
    box.setAttribute("aria-label", say("retry") + ": " + name);
    small.textContent = say("retry");
    face.replaceChildren(slab(REFRESH));
  };
  const load = () => {
    box.removeAttribute("data-failed");
    box.setAttribute("aria-label", label);
    small.textContent = size(a.bytes || 0);
    if (!a.src && !filmed(a)) {
      const pic = thumb(a, MINI, () => come(pic), lost);
      return;
    }
    const img = h("img", { alt: "", decoding: "async" });
    img.addEventListener("load", () => come(img, filmed(a) ? [sign(PLAY, "p99-tile-play"), h("small", { class: "p99-tile-long", text: clocked(a.seconds) })] : []), { once: true });
    img.addEventListener("error", lost, { once: true });
    img.src = a.frame_src || a.src;
  };
  box.addEventListener("click", (e) => {
    if (!box.hasAttribute("data-failed")) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    load();
  }, true);
  nearby(box, load);
  return box;
}
function fileTiles(list, cls) {
  return tileList(cls, list.map((a) => h("li", { "data-file": String(a.id) }, tile(a))));
}
function noteFiles(list) {
  return list.length ? fileTiles(list, "p99-held") : null;
}
function citing(body, byId) {
  const ids = [];
  const name = (id) => { if (byId.has(id) && !ids.includes(id)) ids.push(id); return byId.has(id); };
  let fenced = false;
  const out = [];
  let gap = false;
  for (const line of String(body || "").replace(/\r\n?/g, "\n").split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    if (fenced || !line.includes("](p99:")) {
      if (gap && !line.trim() && !(out.length && out[out.length - 1].trim())) continue;
      gap = false;
      out.push(line);
      continue;
    }
    let taken = false;
    const left = line.split(/(`[^`]+`)/).map((part, i) => {
      if (i % 2) return part;
      const plain = part.replace(/!\[[^\]]*\]\(p99:(\d{1,12})(?:\s+"[^"]*")?\)/gi, (m, id) => {
        if (!name(Number(id))) return m;
        taken = true;
        return "";
      });
      for (const m of plain.matchAll(/(?:^|[^!])\[[^\]]+\]\(p99:(\d{1,12})\)/gi)) name(Number(m[1]));
      return plain;
    }).join("");
    gap = taken && /^\s*([-*+>]|\d+[.)])?\s*$/.test(left);
    if (!gap) out.push(taken ? left.trimEnd() : line);
  }
  return { ids, text: ids.length ? out.join("\n").trimEnd() : body };
}
function ownFiles(c, byId) {
  const own = new Set(c.attachments || []);
  for (const a of byId.values()) if (a.comment_id === c.id) own.add(a.id);
  return own;
}
function heldBy(c, byId) {
  const { ids, text } = citing(c.body, byId);
  const files = [...new Set([...ownFiles(c, byId), ...ids])].map((id) => byId.get(id)).filter(Boolean);
  return { files, text };
}
function noteTap(files) {
  return (e) => {
    const link = e.target.closest("a");
    const a = link && files.find((f) => f.src && (f.view || f.src) === link.getAttribute("href"));
    if (!a || !(framed(a) || plays(a))) return zoom(e);
    e.preventDefault();
    const list = [...files.filter(framed), ...files.filter((f) => !framed(f) && plays(f))];
    lens(list, list.indexOf(a));
  };
}
function closer(onclick) {
  return h("button", { type: "button", class: "p99-x", "aria-label": say("close"), title: say("close"), onclick }, h("span", { "aria-hidden": "true", text: "×" }));
}
function drawn(name, size, cls) {
  const e = icon(name, size);
  if (cls) e.classList.add(cls);
  return e;
}
function unview() { if (S.viewer) S.viewer(); }
function viewer(label, cls, kids, gone) {
  unview();
  const back = root.activeElement;
  const box = h("div", { class: cls, role: "dialog", "aria-modal": "true", "aria-label": label, tabindex: "-1" }, kids);
  const unwatch = watchBack(unview);
  S.viewer = () => {
    S.viewer = null;
    unwatch();
    box.remove();
    if (gone) gone();
    if (back && back.focus) back.focus();
  };
  root.append(box);
  box.focus();
  return box;
}
const EDGE = 24;
function view(a) {
  return (e) => {
    e.preventDefault();
    const from = e.currentTarget.closest ? e.currentTarget : null;
    const note = from && from.closest(".p99-held");
    const card = note || (from && from.closest("[data-view]"));
    const list = card ? [...card.querySelectorAll("a.p99-lensable")].filter((n) => note || !n.closest(".p99-held")).map((n) => n.p99Shot) : [];
    const at = list.indexOf(a);
    lens(at < 0 ? [a] : list, Math.max(0, at));
  };
}
function lensable(a, kid, cls) {
  const link = h("a", { href: "#", class: (cls ? cls + " " : "") + "p99-lensable", onclick: view(a) }, kid);
  link.p99Shot = a;
  return link;
}
const GUTTER = 18;
const SEAT = 6;
const TURN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" d="M14.5 5.5L8 12L14.5 18.5"/></svg>';
function lens(list, i) {
  const most = list.length - 1;
  const within = (n) => Math.max(0, Math.min(most, n));
  let pos = i, cut = false, skims = false, run = 0, full = false, at = [0, 0], grip = null, moved = false, last = null;
  let quiet = 0, later = 0, spent = false, rolled = 0, speed = 0, turns = 0;
  const pages = new Map();
  const row = h("div", { class: "p99-lens-row" });
  const film = h("video", { class: "p99-lens-film", controls: true, playsinline: true, hidden: true });
  const name = h("span", { class: "p99-lens-name" });
  const get = h("button", { type: "button", class: "p99-lens-get", text: say("download"), onclick: (e) => download(list[i])(e) });
  const go = (d) => {
    const b = h("button", { type: "button", class: "p99-lens-go", "aria-label": say(d < 0 ? "previous_file" : "next_file"), onclick: () => step(d) });
    b.innerHTML = TURN;
    return b;
  };
  const strip = most > 0 ? filmStrip(list, { skim, landed: (n) => glide(n, 220), jump, step }) : null;
  const drop = (p) => { if (p.url) URL.revokeObjectURL(p.url); p.el.remove(); p.said.remove(); };
  const box = viewer(say("preview"), "p99-viewer p99-lens", [row, film, strip && [go(-1), go(1), strip.el], h("div", { class: "p99-lens-bar" }, name, get, closer(unview))], () => {
    cancelAnimationFrame(run);
    clearTimeout(quiet);
    clearTimeout(later);
    pages.forEach(drop);
    film.pause();
    film.removeAttribute("src");
    removeEventListener("resize", resize);
  });
  let room = [1, 1];
  const measure = () => {
    if (strip) strip.size(box.clientWidth, box.clientWidth < 600 || box.clientHeight < 500 ? 46 : 72);
    box.style.setProperty("--foot", (strip ? strip.tall + 26 : 0) + "px");
    room = [row.clientWidth, row.clientHeight];
  };
  const one = () => 1 / (devicePixelRatio || 1);
  const stride = () => room[0] + GUTTER;
  const nat = () => (pages.get(i) || { nat: [1, 1] }).nat;
  const fit = (s = nat()) => Math.min((room[0] - 2 * EDGE) / s[0], (room[1] - 2 * EDGE) / s[1], one());
  const fitted = (s = nat()) => { const k = fit(s); return [(room[0] - s[0] * k) / 2, (room[1] - s[1] * k) / 2, k]; };
  const hold = (p) => room.map((side, n) => { const big = nat()[n] * one(); return big <= side ? (side - big) / 2 : Math.min(0, Math.max(side - big, p[n])); });
  function lay() {
    if (full) at = hold(at);
    const view = cut ? i : pos;
    for (const [n, p] of pages) {
      const off = (n - view) * stride();
      const out = Math.abs(n - view) >= 1;
      const [left, top, k] = full && n === i ? [at[0], at[1], one()] : fitted(p.nat);
      p.el.style.transform = `translate(${left + off}px,${top}px) scale(${k})`;
      p.el.style.visibility = p.ready && !out ? "" : "hidden";
      p.said.style.transform = `translate(${off}px,0)`;
      p.said.hidden = p.ready || out;
    }
    if (strip) strip.lay(pos, i);
    box.classList.toggle("is-zoomed", full);
    box.classList.toggle("can-zoom", !full && fit() < one() * 0.999);
  }
  const still = () => { box.classList.add("is-still"); lay(); if (!run && !grip) requestAnimationFrame(() => { if (!run && !grip) box.classList.remove("is-still"); }); };
  const point = (e) => [e.clientX, e.clientY];
  const flip = (p) => {
    if (run || film.hidden === false) return;
    if (full) { full = false; return lay(); }
    if (fit() >= one() * 0.999) return false;
    const [left, top, k] = fitted();
    const q = p && p[0] >= left && p[1] >= top && p[0] <= left + nat()[0] * k && p[1] <= top + nat()[1] * k ? p : room.map((v) => v / 2);
    at = [q[0] - (q[0] - left) * one() / k, q[1] - (q[1] - top) * one() / k];
    full = true;
    lay();
  };
  function page(n) {
    if (n < 0 || n > most || pages.has(n)) return;
    const a = list[n];
    const p = { nat: [1, 1], ready: false, url: null, el: h("img", { alt: a.name || "", draggable: "false" }), said: h("span", { class: "p99-lens-said", text: a.name || say("preview") }) };
    pages.set(n, p);
    p.el.onload = () => {
      p.nat = [p.el.naturalWidth || 1, p.el.naturalHeight || 1];
      p.el.style.width = p.nat[0] + "px";
      p.el.style.height = p.nat[1] + "px";
      p.ready = true;
      still();
    };
    row.append(p.el, p.said);
    const src = plays(a) ? a.frame_src : a.src;
    if (src) p.el.src = src;
    else if (!plays(a)) blobOf(a.id).then((b) => { if (pages.get(n) === p) p.el.src = p.url = URL.createObjectURL(b); }, () => {});
  }
  function around() {
    for (const [n, p] of pages) if (Math.abs(n - i) > 2) { pages.delete(n); drop(p); }
    for (const d of [0, 1, -1, 2, -2]) page(i + d);
    lay();
  }
  function rest() {
    run = 0;
    skims = cut = false;
    box.classList.remove("is-moving");
    around();
    const a = list[i];
    if (plays(a) && film.hidden) {
      film.hidden = false;
      film.setAttribute("aria-label", a.name || "");
      film.src = a.src;
      fillFrame(a);
    }
    still();
  }
  function stir() {
    cancelAnimationFrame(run);
    run = 0;
    if (!film.hidden) {
      film.hidden = true;
      film.pause();
      film.removeAttribute("src");
    }
    box.classList.add("is-still", "is-moving");
  }
  function pick(n) {
    if (n === i) return;
    full = false;
    i = n;
    title();
    page(i);
    clearTimeout(later);
    later = setTimeout(around, 90);
  }
  function title() {
    const a = list[i];
    name.textContent = (a.name || say("preview")) + (most > 0 ? "  ·  " + (i + 1) + " / " + list.length : "");
    get.hidden = !a.id;
  }
  function glide(to, ms) {
    stir();
    const from = pos, began = performance.now();
    if (from === to || matchMedia("(prefers-reduced-motion: reduce)").matches) ms = 0;
    const tick = (now) => {
      const x = ms ? Math.max(0, Math.min(1, (now - began) / ms)) : 1;
      pos = x === 1 ? to : from + (to - from) * (1 - (1 - x) ** 3);
      if (skims) pick(within(Math.round(pos)));
      if (x === 1) return rest();
      run = requestAnimationFrame(tick);
      lay();
    };
    tick(began);
  }
  function step(d) {
    if (most < 1) return;
    const to = i + d;
    if (to < 0 || to > most) return jump((to + list.length) % list.length);
    skims = cut = false;
    pick(to);
    glide(to, 260);
  }
  function jump(n) {
    if (n === i || most < 1) return;
    if (Math.abs(n - i) === 1 && !cut) return step(n - i);
    skims = false;
    cut = true;
    pick(n);
    glide(n, 260);
  }
  function skim(p) {
    stir();
    cut = skims = true;
    pos = within(p);
    pick(Math.round(pos));
    lay();
  }
  function follow(p) {
    p = Math.max(i - 1, Math.min(i + 1, p));
    const over = p - within(p);
    pos = within(p) + Math.sign(over) * 0.28 * (1 - 1 / (Math.abs(over) * 1.6 + 1));
    lay();
  }
  function letGo(speed) {
    const gone = pos - i;
    const flick = Math.abs(speed) > 0.35 && speed * gone > 0;
    const on = flick || (Math.abs(gone) > 1 / 3 && Math.abs(speed) < 0.35);
    const to = within(on ? i + Math.sign(gone) : i);
    const left = Math.abs(to - pos) * stride();
    pick(to);
    glide(to, Math.max(140, Math.min(300, flick ? 3 * left / Math.abs(speed) : 300)));
  }
  row.addEventListener("pointerdown", (e) => {
    moved = false;
    if (e.button || !e.isPrimary) return;
    grip = { x: e.clientX, y: e.clientY, at, track: [] };
  });
  box.addEventListener("pointermove", (e) => {
    last = point(e);
    if (!grip) return;
    const d = [e.clientX - grip.x, e.clientY - grip.y];
    if (!moved) {
      if (full ? Math.hypot(d[0], d[1]) <= 4 : Math.abs(d[0]) < 7 || Math.abs(d[0]) < Math.abs(d[1])) return;
      moved = true;
      if (!full && most < 1) return void (grip = null);
      row.setPointerCapture(e.pointerId);
      box.classList.add("is-dragging");
      if (!full) {
        stir();
        skims = cut = false;
        grip.from = pos;
        grip.x = e.clientX;
      }
    }
    if (full) {
      at = [grip.at[0] + d[0], grip.at[1] + d[1]];
      return lay();
    }
    grip.track = grip.track.filter((t) => e.timeStamp - t[0] < 90).concat([[e.timeStamp, e.clientX]]);
    follow(grip.from - (e.clientX - grip.x) / stride());
  });
  const dropped = (e) => {
    const was = grip;
    grip = null;
    box.classList.remove("is-dragging");
    if (was && moved && !full) letGo(e.type === "pointerup" ? pace(was.track, e.timeStamp) : 0);
  };
  row.addEventListener("pointerup", dropped);
  row.addEventListener("pointercancel", dropped);
  box.addEventListener("click", (e) => {
    if (moved) return void (moved = false);
    if (e.target.closest(".p99-lens-bar, .p99-lens-strip, .p99-lens-go") || e.target === film) return;
    if (e.target !== (pages.get(i) || {}).el) return unview();
    if (flip(point(e)) === false) unview();
  });
  box.addEventListener("wheel", (e) => {
    e.preventDefault();
    const across = e.shiftKey && !e.deltaX;
    if (strip && strip.el.contains(e.target)) {
      turns += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (Math.abs(turns) < 90) return;
      step(Math.sign(turns));
      turns = 0;
      return;
    }
    if (full) {
      at = [at[0] - (across ? e.deltaY : e.deltaX), at[1] - (across ? 0 : e.deltaY)];
      return still();
    }
    if (most < 1 || Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
    clearTimeout(quiet);
    if (!spent) {
      if (!rolled) { stir(); skims = cut = false; speed = 0; } else speed = speed * 0.6 + e.deltaX / Math.max(4, e.timeStamp - rolled) * 0.4;
      rolled = e.timeStamp;
      follow(pos + e.deltaX / stride());
      if (Math.abs(pos - i) > 0.999) { spent = true; pick(within(Math.round(pos))); glide(i, 0); }
    }
    quiet = setTimeout(() => { if (!spent) letGo(speed); spent = false; rolled = 0; }, 110);
  }, { passive: false });
  box.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || (e.key === " " && e.target !== box && e.target.tagName === "BUTTON")) return;
    if (e.key === " " && !film.hidden) { if (film.paused) film.play().catch(() => {}); else film.pause(); }
    else if (e.key === " " || e.key === "z" || e.key === "Z") flip(last);
    else if ((e.key === "ArrowLeft" || e.key === "ArrowRight") && most > 0) step(e.key === "ArrowLeft" ? -1 : 1);
    else if ((e.key === "Home" || e.key === "End") && most > 0) jump(e.key === "Home" ? 0 : most);
    else return;
    e.preventDefault();
    e.stopPropagation();
  });
  const resize = () => { measure(); still(); };
  addEventListener("resize", resize);
  measure();
  title();
  rest();
}
function pace(track, now) {
  const late = track.filter((t) => now - t[0] < 90);
  if (late.length < 2) return 0;
  const [a, b] = [late[0], late[late.length - 1]];
  return (a[1] - b[1]) / Math.max(8, b[0] - a[0]);
}
function filmStrip(list, on) {
  const most = list.length - 1;
  const ratios = list.map(() => 0.8);
  const frame = h("i", { class: "p99-lens-frame", "aria-hidden": "true" });
  const tiles = list.map((a, n) => {
    const b = h("button", { type: "button", tabindex: "-1", "aria-label": (a.name || say("preview")) + ", " + (n + 1) + " / " + list.length, onclick: (e) => { if (!e.detail) on.jump(n); } }, sign(plays(a) ? PLAY : IMAGE, "p99-lens-mini"));
    return b;
  });
  const track = h("div", { class: "p99-lens-track" }, tiles, frame);
  const el = h("div", { class: "p99-lens-strip", role: "group", "aria-label": say("all_files") }, track);
  const it = { el, tall: 72, size, lay };
  const asked = new Set();
  let seats = [], total = 0, width = 1, offset = 0, slides = false, now = [0, 0], grip = null, lag = 0, lagging = 0;
  const centre = (n) => seats[n].x + seats[n].w / 2;
  const middle = (p) => { const n = Math.max(0, Math.min(most - 1, Math.floor(p))); return centre(n) + (centre(n + 1) - centre(n)) * (p - n); };
  const breadth = (p) => { const q = Math.max(0, Math.min(most, p)), n = Math.floor(q); return seats[n].w + (seats[Math.min(most, n + 1)].w - seats[n].w) * (q - n); };
  const under = (x) => {
    if (x <= centre(0)) return 0;
    for (let n = 0; n < most; n++) if (x < centre(n + 1)) return n + (x - centre(n)) / (centre(n + 1) - centre(n));
    return most;
  };
  function size(w, tall) {
    width = w;
    it.tall = tall;
    el.style.setProperty("--tall", tall + "px");
    let x = 0;
    seats = ratios.map((r) => { const s = { x, w: Math.round(tall * Math.max(0.45, Math.min(2.1, r))) }; x += s.w + SEAT; return s; });
    total = x - SEAT;
    slides = total > width - 24;
    tiles.forEach((b, n) => { b.style.left = seats[n].x + "px"; b.style.width = seats[n].w + "px"; });
  }
  function shaped(n, w, h) {
    ratios[n] = w / h;
    size(width, it.tall);
    lay(...now);
  }
  function load(n) {
    if (asked.has(n)) return;
    asked.add(n);
    const a = list[n], src = a.frame_src || (plays(a) ? null : a.src);
    const come = (e, w, h) => { tiles[n].prepend(e); tiles[n].classList.add("is-in"); shaped(n, w, h); };
    if (src) {
      const img = h("img", { alt: "", draggable: "false", decoding: "async" });
      img.onload = () => come(img, img.naturalWidth || 1, img.naturalHeight || 1);
      img.src = src;
    } else if (!plays(a)) {
      const c = thumb(a, MINI, () => come(c, c.width, c.height));
    }
  }
  function lay(pos, at) {
    now = [pos, at];
    offset = slides ? width / 2 - middle(pos) : (width - total) / 2;
    track.style.transform = `translate(${offset}px,0)`;
    const wide = breadth(pos);
    frame.style.transform = `translate(${middle(pos) - wide / 2 - 5}px,0)`;
    frame.style.width = wide + 10 + "px";
    tiles.forEach((b, n) => {
      b.style.opacity = String(0.55 + 0.45 * Math.max(0, 1 - Math.abs(n - pos)));
      if (n === at) b.setAttribute("aria-current", "true"); else b.removeAttribute("aria-current");
      const x = seats[n].x + offset;
      if (x + seats[n].w > -width / 3 && x < width * 4 / 3) load(n);
    });
  }
  const place = (x) => (slides ? under(grip.from - (x - grip.x)) : under(x - offset));
  const put = () => on.skim(place(grip.now) + lag);
  function ease() {
    const from = lag, began = performance.now();
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return void (lag = 0);
    const tick = (t) => {
      if (!grip) return;
      const x = Math.max(0, Math.min(1, (t - began) / 140));
      lag = from * (1 - x) ** 3;
      put();
      if (x < 1) lagging = requestAnimationFrame(tick);
    };
    lagging = requestAnimationFrame(tick);
  }
  el.addEventListener("pointerdown", (e) => {
    if (e.button || !e.isPrimary) return;
    e.preventDefault();
    el.setPointerCapture(e.pointerId);
    grip = { x: e.clientX, now: e.clientX, from: 0, on: false, track: [[e.timeStamp, e.clientX]] };
  });
  el.addEventListener("pointermove", (e) => {
    if (!grip) return;
    grip.now = e.clientX;
    grip.track = grip.track.filter((t) => e.timeStamp - t[0] < 90).concat([[e.timeStamp, e.clientX]]);
    if (!grip.on) {
      if (Math.abs(e.clientX - grip.x) < 6) return;
      Object.assign(grip, { on: true, x: e.clientX, from: middle(now[0]) });
      lag = now[0] - place(e.clientX);
      ease();
    }
    put();
  });
  const end = (e) => {
    if (!grip) return;
    const was = grip, up = e.type === "pointerup";
    cancelAnimationFrame(lagging);
    if (was.on) {
      const speed = slides && up ? pace(was.track, e.timeStamp) : 0;
      const to = up ? Math.round(Math.abs(speed) > 0.35 ? under(was.from - (e.clientX - was.x) + speed * 160) : place(e.clientX)) : now[1];
      grip = null;
      on.landed(to);
      return;
    }
    grip = null;
    if (!up) return;
    const x = e.clientX - offset;
    const n = seats.findIndex((s) => x < s.x + s.w + SEAT / 2);
    on.jump(n < 0 ? most : n);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  return it;
}
function zoom(e) {
  const t = e.target;
  if (t.tagName === "IMG" && !t.closest("a")) view({ src: t.currentSrc || t.src, name: t.alt })(e);
}
function seal(a) {
  return (e) => {
    e.preventDefault();
    const name = a.name || say("view");
    viewer(name, "p99-viewer p99-sealed", [
      h("div", { class: "p99-sealed-bar" },
        h("strong", { text: name }),
        h("a", { href: a.view, target: "_blank", rel: "noopener noreferrer", text: say("new_tab") }),
        h("button", { type: "button", onclick: download(a), text: say("download") }),
        closer(unview)),
      h("iframe", { src: a.view, title: name, sandbox: a.type === "application/pdf" ? null : "allow-scripts allow-popups", referrerpolicy: "no-referrer", allow: "" })]);
  };
}
function download(a) {
  return (e) => {
    e.preventDefault();
    pressing(e.currentTarget, () => blobOf(a.id).then((b) => {
      const u = URL.createObjectURL(b.type.startsWith("text/html") ? new Blob([b], { type: "application/octet-stream" }) : b);
      const link = h("a", { href: u, download: a.name || "file" });
      root.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    }, () => {}), UPLOAD_LIMIT);
  };
}

function ensure() {
  if (S.assets) return S.assets;
  root = o.root;
  watchFields(root);
  tips(root);
  const css = fetch(asset("p99.css")).then((r) => (r.ok ? r.text() : "")).catch(() => "");
  const self = me || busyView(o.view) ? Promise.resolve(me) : fetchMe().catch(() => null);
  S.assets = Promise.all([css, self]).then(([text, m]) => {
    if (m) me = m;
    const base = new CSSStyleSheet();
    base.replaceSync(text);
    const tint = new CSSStyleSheet();
    S.tint = tint;
    try { tint.replaceSync(theme(me && me.theme)); } catch (x) {}
    chrome();
    root.adoptedStyleSheets = root.adoptedStyleSheets.concat([base, tint]);
    dropStyle(root);
    legible();
  });
  S.assets.catch(() => { S.assets = null; });
  return S.assets;
}
function theme(t) {
  if (!t || typeof t !== "object") return "";
  let out = "";
  for (const k in t) {
    const v = t[k];
    if (typeof v !== "string" && typeof v !== "number") continue;
    if (!/^[a-z0-9-]{1,40}$/.test(k) || /[;{}<>\\]/.test(String(v))) continue;
    out += "--p99-" + k + ":" + v + ";";
  }
  return ":host{" + out + "}";
}

function chrome() {
  scrim = h("div", { class: "p99-scrim", hidden: true, onclick: () => close() });
  scroller = h("div", { class: "p99-scroll" });
  scroller.addEventListener("scroll", () => scroller.style.setProperty("--top", Math.min(110, Math.round(scroller.scrollTop)) + "px"), { passive: true });
  const x = closer(() => close());
  x.append(drawn("back", 20));
  const grip = h("div", { class: "p99-grip", "aria-hidden": "true" });
  const head = h("div", { class: "p99-head" }, grip, brand(), boardOpen(), x);
  panel = h("div", { class: "p99-panel", role: "dialog", "aria-modal": "true", "aria-labelledby": "p99-title", tabindex: "-1", hidden: true }, head, scroller, foot());
  root.append(scrim, panel);
  swipe(head);
  root.addEventListener("keydown", keys);
  root.addEventListener("copy", copied);
  small.addEventListener("change", () => { if (S.open) scrim.hidden = !small.matches && !mid.matches; });
  mid.addEventListener("change", () => { if (S.open) scrim.hidden = !small.matches && !mid.matches; });
}
function brand() {
  const by = h("a", { class: "p99-by", href: PITOMD, target: "_blank", rel: "noopener noreferrer", text: "by PITOMD" });
  const lockup = h("picture", {}, h("img", { class: "p99-lockup", src: asset("art/p99.svg"), alt: "P99", width: 269.5, height: 124 }));
  return h("div", { class: "p99-brand" }, lockup, h("span", { class: "p99-logo-name", text: o.title || o.space }), h("div", { class: "p99-tags" }, by));
}
function boardOpen() {
  return team() ? h("button", { type: "button", class: "p99-board-open", text: say("board"), onclick: () => close(), onpointerenter: boardModule, onfocus: boardModule }) : null;
}
function foot() {
  return owner() ? h("p", { class: "p99-foot" }, "P99: got questions or doubts? ", h("a", { href: DISCORD, target: "_blank", rel: "noopener noreferrer", text: "Ping me on Discord" }), ".") : null;
}
function rehead() {
  const board = boardOpen();
  if (board && !panel.querySelector(".p99-board-open")) panel.querySelector(".p99-x").before(board);
  const f = foot();
  if (f && !panel.querySelector(".p99-foot")) panel.append(f);
}
function boardModule() {
  if (!S.board) S.board = import("/_p99/board.js?v=" + V).catch((e) => { S.board = null; throw e; });
  return S.board;
}
function blob(path) {
  return fly(fetch(api(path), { headers: auth(), credentials: kept() }).then((r) => (r.ok ? r.blob() : null)));
}
function keys(e) {
  if (e.key === "Escape") {
    if (S.viewer) {
      e.preventDefault();
      S.viewer();
      return;
    }
    if (S.open) {
      e.preventDefault();
      close();
    }
    return;
  }
  if (e.key !== "Tab" && typing(e)) return;
  if (S.open && S.view === "item" && !S.viewer && !e.defaultPrevented && !e.ctrlKey && !e.metaKey && !e.altKey && e.target.id === "p99-title" && panel.contains(e.target)) {
    const ev = new CustomEvent("p99:step", { detail: e.key, cancelable: true });
    dispatchEvent(ev);
    if (ev.defaultPrevented) e.preventDefault();
  }
  if (e.key !== "Tab" || !S.open) return;
  const list = Array.from(panel.querySelectorAll("a[href], button:not([disabled]), input:not([disabled]):not([type=hidden]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])")).filter((n) => n.offsetParent !== null);
  if (!list.length) return;
  const first = list[0], last = list[list.length - 1], at = root.activeElement;
  if (e.shiftKey && at === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && at === last) {
    e.preventDefault();
    first.focus();
  }
}
function swipe(grip) {
  let from = null, dy = 0, t0 = 0;
  grip.addEventListener("pointerdown", (e) => {
    if (!phone.matches || e.target.closest("button, a")) return;
    from = e.clientY;
    dy = 0;
    t0 = performance.now();
    grip.setPointerCapture(e.pointerId);
    panel.classList.add("is-dragging");
  });
  grip.addEventListener("pointermove", (e) => {
    if (from === null) return;
    dy = Math.max(0, e.clientY - from);
    panel.style.transform = "translateY(" + dy + "px)";
  });
  const end = () => {
    if (from === null) return;
    const fast = dy / Math.max(1, performance.now() - t0) > 0.6;
    from = null;
    panel.classList.remove("is-dragging");
    panel.style.transform = "";
    if (dy > 90 || (fast && dy > 30)) close();
  };
  grip.addEventListener("pointerup", end);
  grip.addEventListener("pointercancel", end);
}
function gone() { return o.gone(); }
function show() {
  if (S.open) return;
  S.open = true;
  panel.hidden = false;
  scrim.hidden = !small.matches && !mid.matches;
  panel.inert = scrim.inert = false;
  void panel.offsetWidth;
  panel.classList.add("is-open");
  scrim.classList.add("is-open");
}
function close(quiet) {
  if (!S.open) return;
  if (S.viewer) S.viewer();
  S.open = false;
  S.lanes = null;
  pointed(null);
  hang();
  panel.classList.remove("is-open");
  scrim.classList.remove("is-open");
  const done = () => {
    if (S.open) return;
    panel.hidden = true;
    scrim.hidden = true;
    clear(scroller);
    S.view = null;
  };
  if (S.ends) S.ends();
  if (panel.getAnimations().length) {
    const end = (e) => { if (e.target === panel && !panel.getAnimations().length) { S.ends(); done(); } };
    panel.addEventListener("transitionend", end);
    panel.addEventListener("transitioncancel", end);
    S.ends = () => { S.ends = null; panel.removeEventListener("transitionend", end); panel.removeEventListener("transitioncancel", end); };
  } else setTimeout(done, 300);
  const edit = scroller.querySelector(".p99-body-edit");
  if (edit && !quiet && edit.p99Same()) edit.p99Shut();
  if (S.draft && !quiet) drafts.put(draftId(), BLANK);
  S.draft = null;
  const back = o.from && o.from.isConnected && o.from;
  if (back && panel.contains(root.activeElement)) back.focus();
  panel.inert = scrim.inert = true;
  if (!quiet && o.closed) o.closed();
}
const BLANK = { title: undefined, body: undefined, kind: undefined, project: undefined, files: undefined };
function skeleton() {
  const box = h("div", { class: "p99-skeleton", "aria-busy": "true" }, h("h2", { class: "p99-sr", id: "p99-title", text: say("loading") }));
  for (let i = 0; i < 5; i++) box.append(h("div", { class: "p99-shimmer" }));
  return box;
}
function peek(c) {
  const box = h("article", { class: "p99-view p99-peek", "data-view": "peek", "data-status": stateOf(c), "data-kind": c.kind, "aria-busy": "true" },
    spaceLine(h("header", { class: "p99-item-head" },
      h("p", { class: "p99-labels" }, keySaid(c), kindPill(c.kind)))),
    h("h2", { id: "p99-title", tabindex: "-1", text: c.title }),
    h("div", { class: "p99-facts" }, projectOf(c)));
  for (let i = 0; i < 3; i++) box.append(h("div", { class: "p99-shimmer" }));
  return box;
}
function rowsSkeleton() {
  const box = h("div", { class: "p99-skeleton p99-rows-wait" }, h("p", { class: "p99-sr", text: say("loading") }));
  for (let i = 0; i < 4; i++) box.append(h("div", { class: "p99-shimmer" }));
  return box;
}
function asking() {
  if (S.ask) S.ask.abort();
  return (S.ask = new AbortController());
}
function patience(seq, box, ask, retry) {
  const slow = setTimeout(() => {
    if (seq !== S.seq || !box.isConnected) return;
    box.append(h("p", { class: "p99-slow", role: "status" }, h("span", { text: say("slow") }), " ", h("button", { type: "button", class: "p99-retry", text: say("retry"), onclick: retry })));
  }, SLOW_MS);
  const cap = setTimeout(() => ask.abort(), GIVE_UP_MS);
  return () => {
    clearTimeout(slow);
    clearTimeout(cap);
    if (S.ask === ask) S.ask = null;
  };
}
function busyView(v) { return v === 429 || (typeof v === "number" && v >= 500); }
function busyDelay(n) { return n < BUSY_S.length ? BUSY_S[n] : BUSY_EVERY_S; }
function busy() {
  let n = 0;
  let left = busyDelay(0);
  const line = h("p", { class: "p99-status-line p99-busy-line", "aria-hidden": "true" });
  const heard = h("p", { class: "p99-sr p99-busy-heard", role: "status", "aria-live": "polite" });
  const title = h("h2", { id: "p99-title", text: say("signing_in") });
  const view = h("section", { class: "p99-view p99-busy", "data-view": "busy", "aria-busy": "true" }, title, line, heard);
  const live = () => view.isConnected && S.open;
  const word = () => (navigator.onLine ? say("busy", { n: left }) : say("offline"));
  const draw = () => { line.textContent = word(); };
  const tell = () => { heard.textContent = word(); };
  const wake = () => {
    if (document.visibilityState === "hidden") return;
    document.removeEventListener("visibilitychange", wake);
    if (live()) step();
  };
  const step = () => {
    if (!live()) return;
    if (document.visibilityState === "hidden") {
      document.addEventListener("visibilitychange", wake);
      return;
    }
    if (left > 0) {
      draw();
      left--;
      setTimeout(step, 1000);
      return;
    }
    attempt();
  };
  const attempt = () =>
    fetchMe(AbortSignal.timeout(BUSY_GIVE_UP_MS)).then(() => live() && close(true), (e) => {
      if (!live()) return;
      if (e && e.status === 403) {
        close(true);
        gone();
        return;
      }
      if (e && e.status && !busyView(e.status)) {
        failure(e);
        return;
      }
      n++;
      left = busyDelay(n);
      tell();
      step();
    });
  mount(view, title);
  tell();
  step();
}
function fetchMe(signal) {
  return call("GET", "/me", null, null, signal).then((m) => {
    if (m) adopt(m);
    return m;
  });
}
function adopt(m) {
  me = m;
  if (S.tint) try { S.tint.replaceSync(theme(m && m.theme)); } catch (x) {}
  if (panel) rehead();
}
function mount(view, focus) {
  if (S.view !== "item") hang();
  clear(scroller);
  scroller.append(view);
  scroller.scrollTop = 0;
  if (focus) focusIn(focus);
}
function focusIn(focus) {
  if (!/^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(focus.tagName) && !focus.hasAttribute("tabindex")) focus.setAttribute("tabindex", "-1");
  try { focus.focus({ preventScroll: true }); } catch (x) { focus.focus(); }
}
function failure(e, retry) {
  const p = h("p", { class: "p99-error", role: "alert", id: "p99-title", text: loadProblem(e) });
  mount(h("section", { class: "p99-view p99-failed" }, S.view === "item" ? back() : null, p, retry && e.status !== 404 ? h("button", { type: "button", class: "p99-retry", text: say("retry"), onclick: retry }) : null), p);
}
function statusLine() { return h("p", { class: "p99-status-line", role: "status", "aria-live": "polite" }); }
function status(form, text, retry) {
  const line = form && form.querySelector(".p99-status-line");
  if (!line) return;
  line.textContent = text || "";
  if (retry) line.append(" ", h("button", { type: "button", class: "p99-retry", text: say("retry"), onclick: retry }));
}
function oops(at, text) {
  if (!at) return;
  const p = h("span", { class: "p99-oops", role: "alert", text });
  at.append(p);
  setTimeout(() => p.remove(), 5000);
}
function pill(cls, data, value, label) { return h("span", { class: cls, [data]: value, text: label }); }
function choiceOf(s, r) {
  const c = STAGES[s] || s || "";
  return c === "done" ? "done:" + (r || "fixed") : c;
}
function statusWord(s, r) {
  const [key, res] = choiceOf(s, r).split(":");
  return say("status_" + (res || key));
}
function stateOf(x) { return choiceOf(x.stage || x.status, x.resolution); }
function statusPill(x) {
  const c = stateOf(x);
  const res = c.split(":")[1];
  const named = x.label && team() ? x.label + (res && res !== "fixed" ? " · " + say("status_" + res) : "") : null;
  return verbed(pill("p99-status", "data-status", c.replace(":", "-"), named || statusWord(c)), x.label);
}
function verbed(e, label) {
  const verb = LANE_VERBS[String(label || "").toLowerCase()];
  if (verb) { e.dataset.verb = verb; e.dataset.lane = String(label).toLowerCase().replace(/\s+/g, "-"); }
  return e;
}
const LANE_VERBS = Object.fromEntries(look.lanes.names.map((name, i) => [name.toLowerCase(), look.lanes.verbs[i]]));
function kindPill(k) {
  const e = pill("p99-kind", "data-kind", k, say("kind_" + k));
  if (KINDS.includes(k)) e.prepend(drawn("kind-" + k, 14, "p99-kind-i"));
  return e;
}
function landing(l) {
  if (!l) return null;
  const hosts = Array.isArray(l.hosts) ? l.hosts : [];
  return [
    hosts.length
      ? h("ol", { class: "p99-landing" }, hosts.map((s) =>
          h("li", { "data-landed": !!s.at }, h("span", { class: "p99-stage", text: hosts.length > 1 ? s.host : say("landed") }), s.at ? h("small", { text: s.version || when(s.at) }) : null)
        ))
      : null,
    l.branch ? h("p", { class: "p99-branch", text: say("only_branch") }) : null
  ];
}
function defaultList() {
  if (team()) return { scope: "all", status: "open", kind: "", q: "" };
  return { scope: "mine", status: "open", kind: "", q: "" };
}
function pickOf(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  return {
    view: VIEWS.includes(p.view) ? p.view : "project",
    source: SOURCES.includes(p.source) ? p.source : ""
  };
}
function picked() {
  if (!team()) return pickOf(null);
  if (!S.pick) {
    let raw = null;
    try { raw = JSON.parse(localStorage.getItem(PICK_KEY) || "null"); } catch (x) {}
    S.pick = pickOf(raw);
  }
  return S.pick;
}
function keepPick(p) {
  S.pick = pickOf(p);
  try { localStorage.setItem(PICK_KEY, JSON.stringify(S.pick)); } catch (x) {}
  return S.pick;
}
function role() { return me ? me.role || (me.manager ? "owner" : "editor") : ""; }
function team() { return !!me; }
function owner() { return role() === "owner"; }
function edits() { return role() === "owner" || role() === "editor"; }
function can(i) { return i && typeof i.editable === "boolean" ? i.editable : edits(); }
function ownerSaid(p) { return !!p && (p.role ? p.role === "owner" : !!p.manager); }
function carded(p) { return CARD_VIEWS.includes(p.view); }
function bySource(p) { return (c) => !p.source || !!(c.changed_by && c.changed_by.agent) === (p.source === "agent"); }
function pickBar() {
  if (!team()) return null;
  const p = picked();
  const view = h("select", { name: "view" }, VIEWS.map((v) => h("option", { value: v, selected: p.view === v, text: say("view_" + v) })));
  const sources = h("fieldset", { class: "p99-sources" }, h("legend", { text: say("source_label") }), SOURCES.map((v) =>
    h("label", null, h("input", { type: "radio", name: "source", value: v, checked: p.source === v }), h("span", { text: say("source_" + (v || "all")) }))));
  const bar = h("form", { class: "p99-pick", onsubmit: (e) => e.preventDefault() }, h("label", { class: "p99-view-pick" }, h("span", { text: say("view_label") }), dropdown(view)), sources);
  const apply = () => {
    const checked = bar.querySelector("input[name=source]:checked");
    keepPick({ view: view.value, source: checked ? checked.value : "" });
    list(S.list || defaultList());
  };
  bar.addEventListener("change", apply);
  return bar;
}
function listQuery(f, cursor) {
  const p = picked();
  const scope = f.scope;
  const lane = /^lane:/.test(f.status || "") ? f.status.slice(5) : "";
  const q = new URLSearchParams({ scope, status: lane ? "any" : f.status || "open" });
  if (lane) q.set("label", lane);
  if (p.source) q.set("source", p.source);
  if (f.kind) q.set("kind", f.kind);
  if (f.q) q.set("q", f.q);
  if (cursor) q.set("cursor", cursor);
  return "/issues?" + q;
}
function pointed(key) {
  globalThis.p99Card = key;
  dispatchEvent(new Event("p99:card"));
}
function list(f) {
  pointed(null);
  if (o.shown) o.shown(null);
  const seq = ++S.seq;
  const ask = asking();
  const shown = S.view === "list" && scroller.querySelector(".p99-view[data-view=list]");
  S.view = "list";
  S.list = f;
  const view = shown || listView(f);
  const results = view.querySelector(".p99-results");
  const form = view.querySelector(".p99-filters");
  const p = picked();
  const cards = carded(p);
  form.hidden = cards;
  view.querySelector(".p99-tabs").hidden = carded(p);
  for (const a of view.querySelectorAll(".p99-tabs a")) {
    if (a.dataset.scope === f.scope) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  results.replaceChildren(rowsSkeleton());
  results.setAttribute("aria-busy", "true");
  form.classList.add("is-busy");
  if (!shown) mount(view, view.querySelector("#p99-title"));
  const again = () => { list(S.list || f); form.elements.q.focus(); };
  const done = patience(seq, results, ask, again);
  const settle = (...kids) => {
    done();
    results.removeAttribute("aria-busy");
    form.classList.remove("is-busy");
    results.replaceChildren(...kids);
  };
  const page = (cursor, signal) => call("GET", cards ? "/cards/waiting" : listQuery(f, cursor), null, null, signal).then((res) => ({
    rows: ((res && (cards ? res.cards : res.issues)) || []).filter(p.view === "needs" ? bySource(p) : () => true),
    next: res && res.next_cursor
  }));
  page(null, ask.signal).then(({ rows, next }) => {
    if (seq !== S.seq) return;
    const items = h("ol", { class: "p99-items" });
    const add = (more) => items.append(...more.map((x) => (cards ? cardRow(x) : row(x))));
    add(rows);
    const empty = cards ? say(p.view === "needs" ? "needs_empty" : "cards_empty") : f.q ? say("list_no_match", { q: f.q }) : say(f.kind || (f.status && f.status !== "open") || p.source ? "list_empty_filtered" : "list_empty");
    settle(rows.length ? items : h("p", { class: "p99-empty", text: empty }));
    more(results, add, page, next);
  }).catch((e) => {
    if (seq !== S.seq) return;
    settle(h("div", { class: "p99-failed" },
      h("p", { class: "p99-error", role: "alert", text: loadProblem(e) }),
      h("button", { type: "button", class: "p99-retry", text: say("retry"), onclick: again })));
  });
}
function listView(f) {
  const title = h("h2", { id: "p99-title", text: say("list_title") });
  const tabs = ["mine"].concat(team() ? ["all"] : []);
  const nav = h("nav", { class: "p99-tabs", "aria-label": say("list_title") }, tabs.map((t) =>
    h("a", { href: "#", "data-scope": t, text: say("tab_" + t), onclick: (e) => { e.preventDefault(); list(Object.assign({}, S.list || f, { scope: t })); } })
  ));
  return h("section", { class: "p99-view", "data-view": "list" }, title, pickBar(), nav, filters(f), h("div", { class: "p99-results" }));
}
function more(box, add, page, cursor) {
  if (!cursor) return;
  const b = h("button", { type: "button", class: "p99-more", text: say("more") });
  b.addEventListener("click", () => {
    pressing(b, () => page(cursor).then(({ rows, next }) => {
      b.remove();
      add(rows);
      more(box, add, page, next);
    }).catch(() => {}));
  });
  box.append(b);
}
function lanes() {
  const at = (o.base || "") + "|" + (o.space || "");
  if (S.lanes && S.lanesAt === at) return S.lanes;
  S.lanesAt = at;
  const got = call("GET", "/labels").then((r) => ((r && r.labels) || []).filter((l) => l && typeof l.name === "string"));
  got.catch(() => { if (S.lanes === got) S.lanes = null; });
  return (S.lanes = got);
}
function filters(f) {
  const now = f.status || "open";
  const status = h("select", { name: "status" },
    [["open", say("filter_open")], ["closed", say("filter_closed")], ["any", say("filter_any")]].concat(team() ? [] : STATUSES.filter((s) => s !== "done").map((s) => [s, statusWord(s)]))
      .map(([v, l]) => h("option", { value: v, selected: now === v, text: l })));
  if (team()) lanes().then((list) => status.append(...list.map((l) => h("option", { value: "lane:" + l.name, selected: now === "lane:" + l.name, text: l.name }))), () => {});
  const kind = h("select", { name: "kind" }, [["", say("filter_every_kind")]].concat(KINDS.map((k) => [k, say("kind_" + k)])).map(([v, l]) => h("option", { value: v, selected: f.kind === v, text: l })));
  const q = h("input", { type: "search", name: "q", value: f.q || "", placeholder: say("filter_search_hint"), autocomplete: "off", maxlength: "400" });
  let timer = 0;
  const apply = () => {
    clearTimeout(timer);
    if (S.view !== "list" || !form.isConnected) return;
    const next = Object.assign({}, S.list || f, { status: status.value, kind: kind.value, q: q.value.trim() });
    const now = S.list || {};
    const same = ["scope", "status", "kind", "q"].every((k) => (next[k] || "") === (now[k] || ""));
    if (same && !form.parentNode.querySelector(".p99-failed")) return;
    list(next);
  };
  status.addEventListener("change", apply);
  kind.addEventListener("change", apply);
  q.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(apply, 260); });
  const form = h("form", { class: "p99-filters", role: "search", onsubmit: (e) => { e.preventDefault(); apply(); } },
    h("label", null, h("span", { text: say("filter_status") }), dropdown(status)),
    h("label", null, h("span", { text: say("filter_kind") }), dropdown(kind, { mark: kindMark })),
    h("label", { class: "p99-search" }, h("span", { text: say("filter_search") }), q, h("i", { class: "p99-spin", "aria-hidden": "true" })));
  return form;
}
function row(r) {
  const meta = r.page && r.page.path ? [h("span", { class: "p99-path", text: r.page.path })] : [];
  if (team() && r.reporter && !ghost(r.reporter)) meta.push(...(meta.length ? [" ·\u00a0"] : []), h("span", { class: "p99-reporter" }, person(r.reporter, false, "")));
  meta.push(dated(r.created_at, r.comments));
  return h("li", { class: "p99-item", "data-status": stateOf(r), "data-kind": r.kind, "data-unread": !!r.unread },
    h("a", { href: "#p99=" + r.key, onclick: (e) => { e.preventDefault(); item(r.key); } },
      h("span", { class: "p99-key", text: r.key }),
      statusPill(r),
      h("b", { class: "p99-item-title", text: r.title }),
      r.unread ? h("span", { class: "p99-unread", text: say("unread_mark") }) : null,
      h("small", { class: "p99-meta" }, kindPill(r.kind), meta, dueChip(r))),
    landing(r.landing));
}

function dated(at, comments) {
  return h("span", { class: "p99-when" }, h("time", { text: when(at) }), comments > 0 ? [" ·\u00a0", h("span", { class: "p99-comments", text: say("comments", { count: comments }, comments) })] : null);
}

function cardRow(c) {
  const meta = [h("span", { class: "p99-project", text: c.project || "" })];
  if (c.changed_by && !ghost(c.changed_by)) meta.push(" ·\u00a0", h("span", { class: "p99-reporter" }, person(c.changed_by, false, "")));
  meta.push(dated(c.changed_at || c.created_at, c.comments));
  const go = { href: "#p99=" + c.key, onclick: (e) => { e.preventDefault(); item(c.key); } };
  return h("li", { class: "p99-item p99-card-row", "data-lane": c.status, "data-kind": c.kind },
    h("a", go,
      h("span", { class: "p99-key", text: c.key }),
      verbed(pill("p99-status", "data-lane", c.status, c.label || c.status), c.label),
      h("b", { class: "p99-item-title", text: c.title }),
      h("small", { class: "p99-meta" }, kindPill(c.kind), meta, dueChip(c))),
    c.reason === "mention" || c.reason === "reply" ? h("p", { class: "p99-why-row" }, h("span", { text: say("why_" + c.reason) }), h("button", { type: "button", class: "p99-dismiss", text: say("dismiss"), onclick: (e) => pressing(e.currentTarget, () => dismiss(c.key, e.currentTarget.closest("li"))) })) : null);
}
function dueChip(c) {
  const s = dueShown(c.due, c.overdue, !stateOf(c).startsWith("done"), null, c.due_from);
  return s ? dueTinted(h("span", { class: "p99-due-chip", "data-tone": s.tone || null, title: s.long, text: s.word }), s.tint) : null;
}
function slideOut(li, then) {
  if (!li) return then();
  const r = li.getBoundingClientRect();
  li.style.overflow = "hidden";
  motion(li, [{ opacity: 1, transform: "none", height: r.height + "px" }, { opacity: 0, transform: "translateX(48px)", height: r.height + "px", offset: 0.6 }, { opacity: 0, transform: "translateX(48px)", height: "0px", marginBlock: "0px", paddingBlock: "0px" }], { duration: 420, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }).finished.then(then, then);
}
function dismiss(key, li) {
  if (li) li.dataset.going = "";
  return call("POST", "/cards/" + enc(key) + "/dismiss", "{}").then(() => {
    slideOut(li, () => {
      const list = li && li.parentNode;
      if (li) li.remove();
      if (list && !list.children.length) list.replaceWith(h("p", { class: "p99-empty", text: say("needs_empty") }));
    });
    if (me && me.counts && me.counts.replies > 0) me.counts.replies--;
    later(key, true);
  }, (e) => {
    if (li) delete li.dataset.going;
    oops(li, problem(e));
  });
}
const FIVE = ["👍", "👎", "👀", "✅", "🎉"];
const SMILEY = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M20.6 11.2A8.6 8.6 0 1 1 12.8 3.4"/><path d="M8.5 14.5a4.2 4.2 0 0 0 7 0"/><path d="M9 9.6v.1M14.6 9.6v.1"/><path d="M19 2.6v5M16.5 5.1h5"/></svg>';
function giversOf(r) {
  return (r.by || r.who || []).map((g) => (typeof g === "string" ? { name: g } : g)).filter((g) => g.name);
}
function reactTip(r, named) {
  const who = giversOf(r).map(named);
  if (!who.length) return say("reacted_n", { n: r.count, emoji: r.emoji });
  const more = Math.max(0, r.count - who.length);
  return more ? say("reacted_more", { who: who.join(", "), n: more, emoji: r.emoji }) : say("reacted", { who: joinNames(who), emoji: r.emoji });
}
function reactSaid(r) {
  return reactTip(r, (g) => (g.agent ? g.name + " " + agentOf(viaOf(g)).said : g.name));
}
function reactMarks(r) {
  const givers = giversOf(r);
  return () => reactTip(r, (g, n) => g.name + (g.agent ? "\u0001" + n + "\u0001" : "")).split("\u0001").map((part, at) => (at % 2 ? person({ name: givers[part].name }, true, viaOf(givers[part]))[1] : part));
}
function selfName() { return (me && (me.name || me.username)) || say("you"); }
function reactBar(i, c) {
  const box = h("div", { class: "p99-reacts", "data-comment": c.id });
  drawReacts(box, i, c);
  return box;
}
function drawReacts(box, i, c) {
  const pills = (c.reactions || []).filter((r) => r.count > 0).map((r) => {
    const tip = reactSaid(r);
    const pill = h("button", { type: "button", class: "p99-react", "data-emoji": r.emoji, "aria-pressed": String(!!r.mine), title: tip, "aria-label": tip, onclick: () => toggleReact(box, i, c, r.emoji) }, h("span", { class: "p99-react-e", "aria-hidden": "true", text: r.emoji }), h("b", { text: String(r.count) }));
    if (giversOf(r).some((g) => g.agent)) pill.p99Tip = reactMarks(r);
    return pill;
  });
  const add = me ? h("button", { type: "button", class: "p99-react-add", "aria-label": say("react"), title: say("react"), "aria-expanded": "false", onclick: () => five(box, add, i, c) }) : null;
  if (add) add.innerHTML = SMILEY;
  box.replaceChildren(...pills, add || "");
  box.hidden = !pills.length && !add;
}
function five(box, add, i, c) {
  const was = box.querySelector(".p99-five");
  if (was) return shutFive(box);
  const row = h("span", { class: "p99-five", role: "group", "aria-label": say("react") }, FIVE.map((emoji, n) => {
    const r = (c.reactions || []).find((x) => x.emoji === emoji);
    return h("button", { type: "button", "data-emoji": emoji, "aria-pressed": String(!!(r && r.mine)), style: "--n:" + n, text: emoji, onclick: () => { shutFive(box); toggleReact(box, i, c, emoji); } });
  }));
  add.setAttribute("aria-expanded", "true");
  add.after(row);
  const away = (e) => { if (!e.composedPath().includes(box)) shutFive(box); };
  const esc = (e) => { if (e.key === "Escape") { e.stopPropagation(); shutFive(box); add.focus(); } };
  row.addEventListener("keydown", esc);
  setTimeout(() => document.addEventListener("pointerdown", away, true));
  box.p99Away = away;
  row.querySelector("button").focus({ preventScroll: true });
}
function shutFive(box) {
  const row = box.querySelector(".p99-five");
  if (box.p99Away) document.removeEventListener("pointerdown", box.p99Away, true);
  box.p99Away = null;
  const add = box.querySelector(".p99-react-add");
  if (add) add.setAttribute("aria-expanded", "false");
  if (!row) return;
  row.dataset.out = "";
  motion(row, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "scale(.85)" }], { duration: 140, easing: "cubic-bezier(0.4, 0, 0.2, 1)" }).finished.then(() => row.remove(), () => row.remove());
}
function toggleReact(box, i, c, emoji) {
  const list = (c.reactions || []).map((r) => Object.assign({}, r, { by: giversOf(r) }));
  let r = list.find((x) => x.emoji === emoji);
  if (!r) list.push(r = { emoji, count: 0, mine: false, by: [] });
  const on = !r.mine;
  const name = selfName();
  r.mine = on;
  r.count = Math.max(0, r.count + (on ? 1 : -1));
  r.by = on ? r.by.concat({ name }) : r.by.filter((g) => g.name !== name);
  const before = c.reactions;
  c.reactions = list.filter((x) => x.count > 0).sort((a, b) => FIVE.indexOf(a.emoji) - FIVE.indexOf(b.emoji));
  drawReacts(box, i, c);
  const pill = box.querySelector('.p99-react[data-emoji="' + emoji + '"]');
  if (pill && on) motion(pill, [{ transform: "scale(.6)" }, { transform: "scale(1.12)", offset: 0.6 }, { transform: "none" }], { duration: 320, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  return call(on ? "PUT" : "DELETE", "/issues/" + enc(i.key) + "/comments/" + c.id + "/reactions/" + enc(emoji)).then((res) => {
    if (!res || !Array.isArray(res.reactions)) return;
    const givers = new Map(c.reactions.map((x) => [x.emoji, x.by]));
    c.reactions = res.reactions.map((x) => Object.assign({}, x, { by: givers.get(x.emoji) || [] }));
    drawReacts(box, i, c);
  }, (e) => {
    c.reactions = before;
    drawReacts(box, i, c);
    oops(box, problem(e));
  });
}
function dueBox(i) {
  const box = h("span", { class: "p99-due" });
  const edit = can(i);
  const send = (day) => {
    if ((day || null) === (i.due || null)) return draw();
    const was = [i.due, i.overdue, i.due_from];
    i.due = day;
    i.due_from = day ? new Date().toISOString().slice(0, 10) : null;
    i.overdue = false;
    draw();
    patch(i, { due: day }).then((res) => {
      if (res && res.key) Object.assign(i, { due: res.due ?? null, due_from: res.due_from ?? null, overdue: !!res.overdue });
      draw();
      later(i.key, true);
    }, (e) => {
      [i.due, i.overdue, i.due_from] = was;
      draw();
      oops(box, problem(e));
    });
  };
  const draw = () => {
    const s = dueShown(i.due, i.overdue, !stateOf(i).startsWith("done"), null, i.due_from);
    const said = s ? say("due_said", { when: s.long + (s.tone === "late" ? ", " + s.word : "") }) : say(edit ? "due_set" : "due_none");
    const day = h("button", { type: "button", class: "p99-due-day", "data-tone": s && s.tone ? s.tone : null, "data-none": s ? null : "", disabled: edit ? null : "", "aria-label": said, title: said, onclick: () => box.p99Open(true) }, icon("calendar", 14), s ? (s.tone ? dueTinted(h("em", { text: shortDay(i.due) }), s.tint) : h("span", { text: shortDay(i.due) })) : h("span", { class: "p99-due-ask", text: say("due_day") }));
    const input = h("input", { type: "date", name: "due", class: "p99-due-in", value: i.due || "", hidden: true, "aria-label": say("due") });
    const shut = () => { if (!input.hidden) { input.hidden = true; day.hidden = false; } };
    input.addEventListener("change", () => { if (input.value) send(input.value); });
    input.addEventListener("blur", () => setTimeout(() => { if (!stillIn(input) && box.contains(input) && input.value === (i.due || "")) shut(); }, 0));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); input.value = i.due || ""; shut(); day.focus(); }
      else if (e.key === "Enter") { e.preventDefault(); if (input.value) send(input.value); }
    });
    const clear = edit && i.due ? h("button", { type: "button", class: "p99-due-clear", "aria-label": say("due_clear"), title: say("due_clear"), text: "×", onclick: () => send(null) }) : null;
    box.p99Open = (tap) => {
      if (!edit) return;
      if (tap && input.showPicker) {
        input.dataset.ghost = "";
        input.hidden = false;
        input.getBoundingClientRect();
        try { input.showPicker(); return; } catch (x) {}
      }
      delete input.dataset.ghost;
      day.hidden = true;
      input.hidden = false;
      input.focus({ preventScroll: true });
      input.scrollIntoView({ block: "nearest", behavior: scrolling() });
      try { input.showPicker(); } catch (x) {}
    };
    box.replaceChildren(day, input, clear || "");
    const row = box.closest(".p99-facts");
    if (row) row.p99Fit();
  };
  draw();
  return box;
}

function item(key) {
  const shown = S.view === "item" && !!scroller.querySelector(".p99-view[data-view=item]");
  S.view = "item";
  S.key = key;
  pointed(String(key).toUpperCase());
  const seq = ++S.seq;
  const ask = asking();
  const row = o.row && String(o.row.key).toUpperCase() === String(key).toUpperCase() ? o.row : null;
  const pre = o.early ? o.early(key) : null;
  o.row = null;
  const box = row ? peek(row) : skeleton();
  const wrote = S.wrote;
  const held = Promise.resolve(o.kept ? o.kept(key) : null).catch(() => null);
  let late = 0;
  const slide = small.matches ? [] : panel.getAnimations().filter((a) => a.playState === "running");
  let got = false, sliding = slide.length > 0;
  const landed = Promise.all(slide.map((a) => a.finished.catch(() => {}))).then(() => { sliding = false; });
  const wait = () => {
    if (seq !== S.seq || got) return;
    if (slide.length) landed.then(() => { if (seq === S.seq && !got) mount(box); });
    else mount(box);
  };
  if (!shown && !row) clear(scroller);
  if (!row) late = setTimeout(wait, shown ? 250 : 120);
  else if (o.kept) held.then((k) => { if (!k) wait(); });
  else wait();
  const done = patience(seq, box, ask, () => item(key));
  const asked = () => call("GET", "/issues/" + enc(key), null, null, ask.signal);
  const net = pre ? pre.catch(asked) : asked();
  const keep = (t) => { if (o.keep && t && t.issue) o.keep(t.issue.key, t); };
  let cold = null;
  net.then((t) => { if (!cold) keep(t); }, () => {});
  const first = Promise.any([net, held.then((k) => {
    if (!k) throw new Error();
    if (!got) cold = k;
    return k.t;
  })]).catch(() => net);
  return first.then((t) => {
    got = true;
    if (cold && cold.t !== t) cold = null;
    return sliding ? frames(3).then(() => t) : t;
  }).then((t) => {
    const view = seq === S.seq && S.open && t && t.issue ? thread(t) : null;
    const rest = view && sliding ? [...view.children] : [];
    if (!rest.length) return [t, view, rest];
    for (const e of rest) e.style.contentVisibility = "hidden";
    view.style.visibility = "hidden";
    return frames(1).then(() => {
      if (seq === S.seq && S.open) mount(view);
      return landed;
    }).then(() => [t, view, rest]);
  }).then(([t, view, rest]) => {
    clearTimeout(late);
    if (seq !== S.seq) return;
    if (!cold) done();
    if (!S.open) return;
    if (!view) throw new Error();
    if (row && !cold) view.classList.add("p99-filled");
    const title = view.querySelector("#p99-title");
    if (rest.length) {
      view.style.visibility = "";
      rest.shift().style.contentVisibility = "";
      const form = rest.findIndex((e) => e.matches(".p99-comment-form"));
      if (form >= 0) rest.splice(form, 1)[0].style.contentVisibility = "";
      focusIn(title);
    } else mount(view, title);
    const unfold = () => {
      const e = rest.shift();
      if (!e) return;
      if (e.matches("ol, ul")) {
        const kids = [...e.children];
        for (const k of kids) k.style.contentVisibility = "hidden";
        rest.unshift(...kids);
      }
      e.style.contentVisibility = "";
      requestAnimationFrame(unfold);
    };
    if (S.aim && num(S.aim.key) === num(t.issue.key)) {
      for (const e of rest.splice(0)) e.style.contentVisibility = "";
      aimed();
    }
    requestAnimationFrame(unfold);
    follow();
    pointed(t.issue.key);
    if (o.shown) o.shown(t.issue.key);
    o.refresh && o.refresh();
    if (cold) freshen(key, seq, cold, net, wrote, done, keep);
  }).catch((e) => {
    got = true;
    clearTimeout(late);
    if (seq !== S.seq) return;
    done();
    if (e && e.status === 404) e.message = say("no_card", { key: String(key).toUpperCase() });
    failure(e, () => item(key));
  });
}
function frames(n) {
  return new Promise((done) => {
    const next = () => (n-- > 0 ? requestAnimationFrame(next) : done());
    next();
  });
}
function freshen(key, seq, cold, net, wrote, done, keep) {
  net.then((t) => {
    done();
    if (!t || !t.issue) return;
    if (wrote !== S.wrote) return seq === S.seq ? later(key, true) : undefined;
    keep(t);
    if (seq !== S.seq || !S.open || S.lived === seq || JSON.stringify(t) === JSON.stringify(cold.t)) return;
    refit(key, t, true);
  }, (e) => {
    done();
    const gone = e && (e.status === 404 || e.status === 403);
    if (gone && o.keep) o.keep(key, null);
    if (seq !== S.seq || !S.open || S.lived === seq || (e && e.status === 401)) return;
    if (gone) {
      if (e.status === 404) e.message = say("no_card", { key: String(key).toUpperCase() });
      return failure(e, () => item(key));
    }
    const old = scroller.querySelector('[data-view="item"]');
    if (old) old.insertBefore(h("p", { class: "p99-slow p99-kept", role: "status" }, h("span", { text: say("card_kept", { why: loadProblem(e), ago: ago(cold.at) }) }), " ", h("button", { type: "button", class: "p99-retry", text: say("retry"), onclick: (e) => pressing(e.currentTarget, () => live(key)) })), old.querySelector(":scope > #p99-title, :scope > .p99-title-line") || old.children[1] || null);
  });
}
function num(k) { return String(k == null ? "" : k).replace(/^.*-/, ""); }
function liveWord(s) { return say(s === "live" ? "live" : s === "off" ? "offline_live" : "connecting"); }
function liveSet(s) {
  S.link = s;
  const d = scroller && scroller.querySelector('[data-view="item"] .p99-live');
  if (!d || d.dataset.state === s) return;
  d.dataset.state = s;
  d.textContent = liveWord(s);
}
function follow() {
  if (S.ws || !S.open || S.view !== "item" || !team()) return;
  S.ws = listen({ event: heard, state: liveSet, back: () => later(S.key) });
}
function hang() {
  const ws = S.ws;
  S.ws = null;
  clearTimeout(S.soon);
  clearTimeout(S.turning);
  if (ws) ws.close();
  S.link = "connecting";
}
function heard(ev) {
  if (!ev || S.view !== "item" || !ev.key || num(ev.key) !== num(S.key) || ev.type === "order") return;
  later(S.key);
}
function later(key, own) {
  if (own) S.own = true;
  clearTimeout(S.soon);
  S.soon = setTimeout(() => live(key), 250);
}
function live(key) {
  const own = S.own;
  S.own = false;
  const living = (S.living = { key, stop: new AbortController() });
  return call("GET", "/issues/" + enc(key), null, null, living.stop.signal).then((t) => {
    if (t && t.issue && o.keep) o.keep(t.issue.key, t);
    if (num(S.key) === num(key)) S.lived = S.seq;
    refit(key, t, own);
  }, () => null).finally(() => { if (S.living === living) S.living = null; });
}
function refit(key, t, own) {
  const old = scroller.querySelector('[data-view="item"]');
  if (!t || !t.issue || S.view !== "item" || num(S.key) !== num(key) || !old) return;
  const fresh = thread(t);
  const was = old.querySelector(".p99-thread");
  const now = fresh.querySelector(".p99-thread");
  if (!was || !now) return;
  const view = scroller.getBoundingClientRect();
  const lasting = Array.from(was.children).concat(Array.from(old.children).filter((e) => e.tagName === "FORM" || e.tagName === "SECTION"));
  const typing = lasting.find((e) => e.tagName === "FORM" && e.contains(root.activeElement) && getComputedStyle(e).position !== "sticky");
  const anchor = typing || lasting.map((e) => [e, e.getBoundingClientRect()]).filter(([, r]) => r.bottom > view.top).sort((a, b) => a[1].top - b[1].top).map(([e]) => e)[0] || null;
  const before = anchor ? anchor.getBoundingClientRect().top : 0;
  const ahead = (list, end) => list.filter((e) => e !== end && end.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_PRECEDING);
  const inside = old.contains(root.activeElement);
  const menu = old.querySelector(".p99-menu"), menuNow = fresh.querySelector(".p99-menu");
  if (menu && menuNow && !menu.hidden) {
    menuNow.hidden = false;
    const more = fresh.querySelector(".p99-labels .p99-more");
    if (more) more.setAttribute("aria-expanded", "true");
  }
  const fhead = fresh.querySelector(":scope > .p99-item-head");
  const head = old.querySelector(":scope > .p99-item-head");
  if (head && fhead && Array.from(head.children).some(holds)) {
    blend(head, Array.from(head.children), Array.from(fhead.children), null);
    fhead.replaceWith(h("header", { class: head.className }));
  }
  const said = new Map(CHANGES.map((q) => [q, saidIn(old, q)]));
  const counts = [old, fresh].map((e) => e.querySelector(".p99-files-count"));
  blend(old, ahead(Array.from(old.children), was), ahead(Array.from(fresh.children), now), was);
  if (counts[0] && counts[1] && counts[0].isConnected) counts[0].replaceWith(counts[1]);
  for (const [q, text] of said) {
    const e = old.querySelector(q);
    if (e && text !== null && saidIn(old, q) !== text) motion(e, [{ opacity: 0.15 }, { opacity: 1 }], { duration: 200, easing: "cubic-bezier(0.4, 0, 0.2, 1)" });
  }
  if (inside && !root.activeElement) focusIn(old.querySelector("#p99-title"));
  const arrived = merge(was, now);
  for (const cls of ["p99-manage", "p99-links", "p99-edit"]) {
    const a = old.querySelector(`:scope > .${cls}`);
    const b = fresh.querySelector(`:scope > .${cls}`);
    if (a && b && !a.contains(root.activeElement) && !Object.keys(changed(a)).length && !a.p99Busy && a.dataset.save !== "busy") a.replaceWith(b);
  }
  const feet = [old, fresh].map((e) => e.querySelector(":scope > .p99-comment-form > .p99-gate"));
  if (feet[0] && feet[1] && gateSaid(feet[0]) !== gateSaid(feet[1])) {
    feet[0].hidden = feet[1].hidden;
    feet[0].replaceChildren(...feet[1].childNodes);
  }
  old.dataset.status = fresh.dataset.status;
  old.dataset.kind = fresh.dataset.kind;
  const row = old.querySelector(".p99-facts");
  if (row && row.p99Fit) row.p99Fit();
  const shifted = anchor && anchor.isConnected ? anchor.getBoundingClientRect().top - before : 0;
  if (Math.abs(shifted) > 0.5) scroller.scrollTop += shifted;
  const below = arrived.filter((e) => e.getBoundingClientRect().top >= view.bottom - 1);
  const above = arrived.filter((e) => e.getBoundingClientRect().bottom <= view.top + 1);
  if (own) return;
  if (below.length) tidings("below", below[0]);
  else if (above.length || (!arrived.length && Math.abs(shifted) > 0.5)) tidings("above", above[0] || old.querySelector(".p99-item-head"));
}
const CHANGES = ["#p99-title", ".p99-labels", ".p99-field-status", ".p99-field-owner", ".p99-field-due", ".p99-body", ".p99-discussion > span"];
function saidIn(box, q) {
  const e = box.querySelector(q);
  return e ? e.textContent : null;
}
function holds(e) {
  if (e.matches(".p99-item-head")) return Array.from(e.children).some(holds);
  if (e.id === "p99-title") return !!e.querySelector(".p99-title-field");
  if (e.matches(".p99-body-edit")) return !e.p99Done;
  return e.contains(root.activeElement) || (e.matches(".p99-menu") && !e.hidden);
}
function blend(box, was, now, end) {
  const kin = (e) => e.tagName + "." + e.classList[0] + "#" + e.id;
  const same = (e) => e.p99Sum !== undefined && now.some((x) => x.p99Sum === e.p99Sum && kin(x) === kin(e));
  const stay = was.filter((e) => holds(e) || same(e));
  was.forEach((e) => { if (!stay.includes(e)) e.remove(); });
  for (const e of now) {
    const at = stay.findIndex((x) => kin(x) === kin(e));
    if (at >= 0) stay.splice(0, at + 1);
    else box.insertBefore(e, stay[0] || end);
  }
}
function merge(was, now) {
  const keep = new Map(Array.from(was.children).map((li) => [li.dataset.entry, li]));
  const arrived = [];
  Array.from(now.children).forEach((li, at) => {
    const mine = keep.get(li.dataset.entry);
    keep.delete(li.dataset.entry);
    let node = li;
    if (mine && mine.dataset.sum === li.dataset.sum) node = mine;
    else if (mine && li.matches(".p99-talk")) {
      const [line, list] = mine.children;
      line.replaceChildren(...li.children[0].childNodes);
      merge(list, li.children[1]);
      mine.dataset.sum = li.dataset.sum;
      node = mine;
    }
    else if (mine) mine.remove();
    else {
      li.classList.add("p99-arrive");
      arrived.push(li);
    }
    const here = was.children[at];
    if (here !== node) was.insertBefore(node, here || null);
  });
  keep.forEach((li) => li.remove());
  return arrived;
}
function tidings(where, to) {
  if (S.news) S.news.remove();
  const pill = h("button", { type: "button", class: "p99-news", "data-where": where, text: say(where === "above" ? "new_above" : "new_below") });
  S.news = pill;
  const done = () => {
    scroller.removeEventListener("scroll", seen);
    if (S.news === pill) S.news = null;
    pill.remove();
  };
  const seen = () => {
    if (!to || !to.isConnected) return done();
    const v = scroller.getBoundingClientRect();
    const r = to.getBoundingClientRect();
    if (r.top < v.bottom && r.bottom > v.top) done();
  };
  pill.addEventListener("click", () => {
    if (to && to.isConnected) to.scrollIntoView({ block: where === "above" ? "start" : "end", behavior: scrolling() });
    done();
  });
  scroller.addEventListener("scroll", seen, { passive: true });
  panel.append(pill);
}
const LINK_ICON = `<svg viewBox="0 0 20 20" aria-hidden="true">${CHAIN_SVG}</svg>`;
function copyLink(url) {
  const btn = h("button", { type: "button", class: "p99-copy", "aria-label": say("copy_link"), title: say("copy_link") });
  btn.innerHTML = LINK_ICON;
  btn.append(h("span", { class: "p99-copy-said", "aria-hidden": "true", text: say("copied") }));
  let timer = 0;
  btn.addEventListener("click", () => {
    const by = navigator.clipboard && navigator.clipboard.writeText ? navigator.clipboard.writeText(url) : Promise.reject(new Error());
    by.then(() => {
      btn.setAttribute("data-copied", "");
      btn.setAttribute("aria-label", say("copied"));
      clearTimeout(timer);
      timer = setTimeout(() => {
        btn.removeAttribute("data-copied");
        btn.setAttribute("aria-label", say("copy_link"));
      }, 1600);
    }, () => {
      const field = h("input", { class: "p99-copy-url", readonly: true, value: url, "aria-label": say("copy_link") });
      btn.replaceWith(field);
      field.focus();
      field.select();
    });
  });
  return btn;
}
function back() {
  return h("a", { class: "p99-back", href: "#", text: say("back"), onclick: (e) => {
    e.preventDefault();
    list(S.list || defaultList());
  } });
}
function ago(at) {
  const then = new Date(at).getTime();
  if (Number.isNaN(then)) return "";
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 60) return "just now";
  return (s < 3600 ? Math.floor(s / 60) + "m" : s < 86400 ? Math.floor(s / 3600) + "h" : Math.floor(s / 86400) + "d") + " ago";
}
function faceOf(author) {
  const p = author || {};
  return disc(p.avatar ? p : Object.assign({}, p, { avatar: null }), 48, "p99-disc-i");
}
function ownerName(a) {
  const e = h("span", { text: (a && (a.name || a.username)) || handle(a) });
  if (a && a.username && !a.name) avatarModule().then((m) => { e.textContent = m.fullName(a.username); }, () => {});
  return e;
}
const WORKING_MS = 30 * 60 * 1000;
function handlingNow(t) {
  const evs = (t && t.events) || [];
  const last = evs[evs.length - 1];
  if (!last || (last.kind !== "ask" && last.kind !== "handling")) return null;
  const at = stamp(last.at);
  if (((t.comments || []).some((c) => stamp(c.created_at) > at))) return null;
  if (last.kind === "handling" && Date.now() - at >= WORKING_MS) return null;
  const by = actorOf(last);
  if (!by) return null;
  return { by, agent: last.agent !== false, via: last.via, state: last.kind === "ask" ? "waiting" : "working", text: last.kind === "ask" ? say("waiting_on", { who: by.username }) : say("working_on_it") };
}
function bornOn(at) {
  const born = new Date(at);
  return Number.isNaN(born.getTime()) ? "" : born.toLocaleDateString("en-US", { month: "short", day: "numeric", year: born.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
function shortDay(day) {
  const d = new Date(String(day).slice(0, 10) + "T12:00:00");
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
}
function filed(i, w) {
  const p = i.reporter, when = bornOn(i.created_at), known = !ghost(p) && p;
  const by = known && p.agent === true ? agentFor(viaOf(p), nameOf(p)) : known ? nameOf(p) : "";
  const said = say(by ? "filed_by" : "filed_on", { when, who: by });
  return h("span", { class: "p99-filed", title: said + " · " + w.updated + " " + ago(i.updated_at) },
    h("span", { class: "p99-sr", text: said }),
    h("span", { class: "p99-filed-by", "aria-hidden": "true", text: say(by ? "filed_lead" : "filed_word") }),
    known && p.username ? h("span", { class: "p99-filed-face", "aria-hidden": "true" }, faced(disc(p, 20), p)) : null,
    by ? h("b", { class: "p99-filed-name", "aria-hidden": "true", text: nameOf(p) }) : null,
    h("time", { "aria-hidden": "true", text: when }));
}
function laneAt(name) {
  return look.lanes.names.findIndex((n) => n.toLowerCase() === String(name || "").toLowerCase());
}
function laneBox(i, w, edit) {
  const lane = laneAt(i.label), style = lane < 0 ? null : "--li:" + laneInk(lane);
  const at = { class: "p99-field-status", "data-lane": i.status, style };
  if (!edit || lane < 0) return h("span", Object.assign(at, { title: w.status + ": " + (i.label || "") }), h("i", { class: "p99-lane-dot", "aria-hidden": "true" }), h("span", { text: i.label || "" }));
  const sel = h("select", { "aria-label": w.status + ": " + i.label }, options(look.lanes.names, (n) => n, i.label));
  sel.addEventListener("change", () => {
    const to = sel.value;
    call("POST", "/move", JSON.stringify({ key: i.key, from: i.label, to })).then(() => landed(i, "p99-field-status"), (e) => {
      sel.value = i.label;
      tell(problem(e), true);
    });
  });
  const box = h("span", at, dropdown(sel, { mark: (v) => ({ colour: laneInk(laneAt(v)) }) }));
  sel.p99Drop.p99Button.title = w.status + ": " + i.label;
  return box;
}
function ownerBox(i, w, edit) {
  if (edit) return h("span", { class: "p99-field-owner", "data-none": i.assignee ? null : "", title: i.assignee ? w.assignee + ": " + nameOf(i.assignee) : say("assign") }, assigneeTop(i));
  return h("span", { class: "p99-field-owner", "data-said": "", "data-none": i.assignee ? null : "", title: w.assignee + ": " + (i.assignee ? nameOf(i.assignee) : w.no_one) }, i.assignee ? [faceOf(i.assignee), h("span", { class: "p99-owner-name" }, ownerName(i.assignee))] : w.no_one);
}
const FACT_STAGES = 4;
function facts(i, w, t, edit, pageLink) {
  const now = handlingNow(t);
  const box = h("div", { class: "p99-facts" },
    projectOf(i), laneBox(i, w, edit), ownerBox(i, w, edit),
    edit || i.due ? h("span", { class: "p99-field-due" }, dueBox(i)) : null,
    filed(i, w),
    now ? h("span", { class: "p99-field-handling" }, faced(disc(now.by, 20), now.by, now.agent, now.via), h("b", { class: "p99-sr" }, named(now.by, now.agent, now.via)), h("span", { class: "p99-pill p99-handling", "data-tone": "handling", "data-handling": now.state, text: now.text })) : null,
    i.duplicate_of ? h("a", { class: "p99-fact-link", href: "#p99=" + enc(i.duplicate_of), text: say("duplicate_of", { n: i.duplicate_of }), onclick: (e) => { e.preventDefault(); item(i.duplicate_of); } }) : null,
    pageLink);
  const owner = box.querySelector(".p99-field-owner");
  const lead = () => box.style.setProperty("--ox", owner.offsetLeft + "px");
  const rows = (stage) => {
    box.dataset.stage = stage;
    let n = 0, low = -Infinity;
    for (const e of box.children) {
      const r = e.getBoundingClientRect();
      if (!r.width) continue;
      if (r.top >= low - 2) n++;
      low = Math.max(low, r.bottom);
    }
    return n;
  };
  let wide = 0;
  box.p99Fit = () => {
    if (!box.isConnected || !box.clientWidth || (owner.contains(deepIn(box)) && deepIn(box).matches("input"))) return;
    const all = Array.from({ length: FACT_STAGES }, (_, n) => rows(n));
    const at = all.findIndex((n) => n <= 1), two = all.findIndex((n) => n <= 2);
    box.dataset.stage = at >= 0 ? at : two >= 0 ? two : FACT_STAGES - 1;
    lead();
  };
  owner.addEventListener("focusin", () => requestAnimationFrame(lead));
  owner.addEventListener("focusout", () => requestAnimationFrame(() => box.p99Fit()));
  new ResizeObserver(() => {
    if (Math.abs(box.clientWidth - wide) < 0.5) return;
    wide = box.clientWidth;
    box.p99Fit();
  }).observe(box);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => box.p99Fit());
  return box;
}
function summed(e, what) { e.p99Sum = JSON.stringify(what); return e; }
function deepIn(e) { const r = e.getRootNode(); return r.activeElement || null; }
function thread(t) {
  const i = t.issue;
  const manager = team();
  const mine = !!(me && i.reporter && i.reporter.email && me.email && i.reporter.email.toLowerCase() === me.email.toLowerCase());
  const files = t.attachments || [];
  const byId = new Map(files.map((a) => [a.id, a]));
  const page = i.page || {};
  const dest = pageUrl(page.path, i.host);
  const pageLink = dest ? h("a", { class: "p99-page", href: dest.origin + dest.pathname + "#p99=" + enc(i.key), target: "_blank", rel: "noopener noreferrer", text: page.title || dest.pathname }) : null;
  const said = new Set((t.comments || []).flatMap((c) => [...ownFiles(c, byId)]));
  const shots = files.filter((a) => !said.has(a.id) && a.role !== "file");
  const loose = files.filter((a) => !said.has(a.id) && a.role === "file");
  const edit = can(i);
  if (edit) files.filter((a) => a.frame === false && filmed(a) && plays(a)).forEach((a) => fills.set(a, i.key));
  const card = h("article", { class: "p99-view", "data-view": "item", "data-status": stateOf(i), "data-kind": i.kind, "data-order": order() },
    spaceLine(h("header", { class: "p99-item-head" },
      h("p", { class: "p99-labels" }, keySaid(i), edit ? kindPick(i) : kindPill(i.kind), edit ? markSeats(i) : markBadge(i.mark), markBy(t), h("span", { class: "p99-bar-gap" }), t.url || o.link ? copyLink(t.url || o.link(i.key)) : null, edit || owner() || o.fields.space ? moreButton() : null),
      edit && i.markable ? whyForm(i) : null,
      edit && !i.markable ? markFirst(i) : null,
      moreMenu(i, t, edit),
      foldStrip(i))),
    titleLine(i, edit),
    facts(i, o.fields, t, edit, pageLink),
    linkItems(t),
    landing(i.landing),
    i.commits && i.commits.length ? h("ul", { class: "p99-commits" }, i.commits.map((c) => h("li", { "data-fixes": c.rel === "fixes" }, h("code", { text: String(c.sha || "").slice(0, 7) }), " ", c.subject || ""))) : null,
    manager && i.github && i.github.length ? h("ul", { class: "p99-commits" }, i.github.filter((g) => /^https:\/\//.test(g.url || "")).map((g) => h("li", { "data-fixes": g.rel !== "refs" }, h("a", { href: g.url, target: "_blank", rel: "noopener noreferrer", text: say(g.kind === "pull" ? "github_pull" : "github_issue", { n: g.number }) })))) : null,
    detailsHead(i, edit),
    !i.body ? h("p", { class: "p99-empty-body", text: o.fields.no_details }) : null,
    summed(h("div", { class: "p99-body", hidden: !i.body, onclick: zoom }, cardLinked(markdown(i.body || "", document, byId, !!(i.reporter && i.reporter.agent)))), [i.body, files.map((a) => a.id)]),
    shots.length ? summed(h("div", { class: "p99-shots" }, shots.map((a) =>
      h("figure", { class: "p99-shot", "data-role": a.role }, lensable(a, thumb(a)), h("figcaption", { text: say("shot_" + a.role, { n: (a.mark || 0) + 1 }) }))
    )), shots) : null,
    edit || loose.length ? filesHead(i, edit, loose.length) : null,
    loose.length ? summed(fileTiles(loose, "p99-files"), loose.map(drawnAs)) : null,
    h("h3", { class: "p99-discussion" }, h("span", { text: say("comments", { count: (t.comments || []).length }, (t.comments || []).length) }), orderPick()),
    h("ol", { class: "p99-thread" }, entries(t, byId, mine)),
    commentForm(i, t));
  watchTurns(t);
  const details = edit ? drafts.get(draftId(i.key)).details : undefined;
  if (details !== undefined) editDetails(i, card, details);
  folds();
  card.p99Fold = () => folded(card);
  return card;
}
const PENCIL = `<svg viewBox="0 0 20 20" aria-hidden="true">${PEN_SVG}</svg>`;
function pencil(cls, label, onclick) {
  const b = h("button", { type: "button", class: "p99-pencil " + cls, "aria-label": label, title: label, onclick });
  b.innerHTML = PENCIL;
  return b;
}
function wordsOf(body) { return (String(body || "").match(/\S+/g) || []).length; }
function kindPick(i) {
  const sel = h("select", { class: "p99-kind-select", "data-kind": i.kind, "aria-label": say("filter_kind") }, options(KINDS, (k) => say("kind_" + k), i.kind));
  sel.addEventListener("change", () => {
    const kind = sel.value;
    sel.dataset.kind = kind;
    patch(i, { kind }).then((res) => {
      if (o.refresh) o.refresh();
      tell(say("saved", { key: (res && res.key) || i.key }));
      item((res && res.key) || i.key);
    }, (e) => {
      sel.value = sel.dataset.kind = i.kind;
      tell(problem(e), true);
    });
  });
  return dropdown(sel, { mark: kindMark, cls: "p99-kind p99-kind-pick", plain: true, paint: (btn, opt) => {
    btn.dataset.kind = opt ? opt.value : "";
    const was = btn.querySelector(".p99-kind-i");
    if (was) was.remove();
    if (opt) btn.prepend(drawn("kind-" + opt.value, 14, "p99-kind-i"));
  } });
}
function kindMark(v) {
  const at = KINDS.indexOf(v);
  return at < 0 ? null : { colour: "light-dark(" + look.kinds[at] + "," + look.kindsDark[at] + ")", letter: v.charAt(0).toUpperCase() };
}
function markNow(i) { return i.mark === "check" || i.mark === "cross" ? i.mark : ""; }
function patch(i, data) { return retrying(() => call("PATCH", "/issues/" + enc(i.key), JSON.stringify(data))); }
function markWait(i) { return S.markWait && S.markWait.key === i.key ? S.markWait.v : null; }
function markSeats(i) {
  const now = markNow(i);
  const shown = markWait(i) || now;
  const shut = !i.markable;
  return h("span", { class: "p99-marks", role: "group", "aria-label": say("mark_label") }, MARKS.map((v) => h("button", {
    type: "button",
    class: "p99-seat",
    "data-mark": v || "none",
    "aria-pressed": String(shown === v),
    "aria-disabled": shut && v ? "true" : null,
    "aria-label": say("mark_" + (v || "none")),
    title: shut && v ? say("mark_" + v) + ": " + say("mark_first") : say("mark_" + (v || "none")),
    onclick: (e) => {
      const view = e.currentTarget.closest("[data-view=item]");
      if (shut) {
        const first = view && view.querySelector(".p99-mark-first");
        if (!v || !first) return;
        first.hidden = false;
        first.dataset.mark = v;
        const go = first.querySelector("button");
        if (go) go.focus();
        return;
      }
      const seats = e.currentTarget.parentNode;
      const why = view.querySelector(".p99-why");
      pressSeat(seats, v);
      S.markWait = v === "cross" && v !== now ? { key: i.key, v } : null;
      if (why) {
        why.hidden = !S.markWait;
        why.dataset.mark = S.markWait ? v : "";
      }
      if (v === now) return;
      if (v !== "cross") return markTo(i, v || null, "");
      if (why) why.elements.why.focus();
    },
  }, markDisc(v))));
}
function markFirst(i) {
  const box = h("p", { class: "p99-mark-first", hidden: true, role: "status" });
  const go = h("button", { type: "button", text: say("mark_to_done") });
  go.addEventListener("click", () => {
    const mark = box.dataset.mark || "";
    pressing(go, () => lanes()
      .then((list) => {
        const done = list.filter((l) => l.closes).pop() || list[list.length - 1];
        if (!done) throw new Error(say("mark_first"));
        return call("POST", "/move", JSON.stringify({ key: i.key, from: i.label, to: done.name }));
      })
      .then(() => {
        S.markWait = mark === "cross" ? { key: i.key, v: mark } : null;
        if (mark === "check") return markTo(i, "check", "");
        return landed(i, "p99-marks");
      })
      .catch((e) => { tell(problem(e), true); }));
  });
  box.append(h("span", { text: say("mark_first") }), " ", go);
  return box;
}
function pressSeat(seats, v) {
  for (const b of seats.children) b.setAttribute("aria-pressed", String(b.dataset.mark === (v || "none")));
}
function markTo(i, mark, note) {
  const data = note ? { mark, note } : { mark };
  return patch(i, data).then(() => {
    S.markWait = null;
    if (note) drafts.put(draftId(i.key), { why: undefined });
    return landed(i, "p99-marks");
  }, (e) => tell(problem(e), true));
}
function whyForm(i) {
  const wait = markWait(i);
  const form = h("form", { class: "p99-why", hidden: !wait, "data-mark": wait || "", novalidate: true },
    h("input", { type: "text", name: "why", maxlength: 2000, placeholder: say("mark_why"), "aria-label": say("mark_why_label") }),
    h("button", { type: "submit", text: say("mark_cross_go") }));
  keepField(i, "why", form.elements.why);
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const why = form.elements.why.value.trim();
    if (!why) return form.elements.why.focus();
    pressing(form.querySelector("button[type=submit]"), () => markTo(i, form.dataset.mark, why));
  });
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    form.hidden = true;
    S.markWait = null;
    const seats = form.parentNode && form.parentNode.querySelector(".p99-marks");
    if (seats) pressSeat(seats, markNow(i));
  });
  return form;
}
function keepField(i, name, field) {
  const id = draftId(i.key);
  const was = drafts.get(id)[name];
  if (was !== undefined) field.value = was;
  field.addEventListener("input", () => drafts.put(id, { [name]: field.value || undefined }));
}
function titleLine(i, edit) {
  const t = h("h2", { id: "p99-title" }, i.title);
  if (!edit) return t;
  const id = draftId(i.key);
  const write = (typed) => {
    const field = h("textarea", { class: "p99-title-field", name: "title", rows: "1", maxlength: "400", "aria-label": say("new_title_label") });
    field.value = typeof typed === "string" ? typed : i.title;
    let done = false;
    const stop = (save) => {
      if (done) return;
      done = true;
      drafts.put(id, { title: undefined });
      const title = field.value.replace(/\s+/g, " ").trim();
      if (!save || !title || title === i.title) return t.replaceChildren(i.title, t.p99Pen);
      t.replaceChildren(title, t.p99Pen);
      patch(i, { title }).then((res) => {
        if (res && res.key) Object.assign(i, res);
        i.title = title;
        if (o.refresh) o.refresh();
        later(i.key, true);
      }, (e) => {
        t.replaceChildren(i.title, t.p99Pen);
        drafts.put(id, { title });
        write(title);
        tell(problem(e), true);
      });
    };
    field.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); stop(true); }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); stop(false); }
    });
    field.addEventListener("blur", () => { if (!stillIn(field) && field.isConnected) stop(true); });
    field.addEventListener("input", () => drafts.put(id, { title: field.value }));
    t.replaceChildren(field);
    if (typeof typed === "string") return;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  };
  t.append(pencil("p99-title-edit", say("new_title_label"), write));
  t.p99Pen = t.lastChild;
  const typed = drafts.get(id).title;
  if (typed !== undefined) write(typed);
  return t;
}
function detailsHead(i, edit) {
  const n = wordsOf(i.body);
  return h("h3", { class: "p99-details" }, h("span", { text: o.fields.details }), n ? h("small", { class: "p99-count", text: " · " + say("words", { count: n }, n) }) : null, edit ? pencil("p99-details-edit", say("new_body_label"), (e) => editDetails(i, e.currentTarget.closest("[data-view=item]"))) : null);
}
const BODY_EDIT_BELOW = 96;
function editDetails(i, view, typed) {
  const body = view && view.querySelector(":scope > .p99-body");
  if (!body || view.querySelector(".p99-body-edit")) return;
  const field = h("textarea", { name: "body", maxlength: "40000", "aria-label": say("new_body_label") });
  const id = draftId(i.key);
  field.value = typed === undefined ? i.body || "" : typed;
  drafts.put(id, { details: field.value });
  const form = h("form", { class: "p99-body-edit", novalidate: true }, sendKey(field, "save"),
    h("p", { class: "p99-body-edit-do" }, h("button", { type: "button", class: "p99-body-edit-no", text: say("cancel"), onclick: () => shut() }), h("button", { type: "submit", text: say("save_details") })),
    statusLine());
  const empty = view.querySelector(":scope > .p99-empty-body");
  const shut = () => {
    drafts.put(id, { details: undefined });
    form.p99Done = true;
    const card = form.closest("[data-view=item]") || view;
    const inside = form.contains(root.activeElement);
    form.remove();
    const text = card.querySelector(":scope > .p99-body"), none = card.querySelector(":scope > .p99-empty-body");
    if (text) text.hidden = !text.hasChildNodes() || !!none;
    if (none) none.hidden = false;
    if (inside) focusIn(card.querySelector("#p99-title"));
  };
  form.p99Shut = shut;
  form.p99Same = () => field.value === (i.body || "");
  form.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(); }
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const next = field.value.trim();
    if (next === (i.body || "").trim()) return shut();
    const send = form.querySelector("button[type=submit]");
    if (pressed(send)) return;
    status(form, say("sending"));
    pressing(send, () => patch(i, { body: next }).then(() => {
      i.body = next;
      status(form, "");
      if (field.value.trim() === next) {
        drafts.put(id, { details: undefined });
        form.p99Done = true;
      }
      if (o.refresh) o.refresh();
      later(i.key, true);
    }, (e) => status(form, problem(e))));
  });
  body.hidden = true;
  if (empty) empty.hidden = true;
  body.after(form);
  const head = view.querySelector(":scope > .p99-item-head");
  const most = Math.max((scroller ? scroller.clientHeight : 0) - (head ? head.offsetHeight : 0) - BODY_EDIT_BELOW, 0);
  const grow = () => {
    field.style.height = "auto";
    field.style.height = Math.min(field.scrollHeight + 2, most) + "px";
  };
  field.addEventListener("input", () => {
    drafts.put(id, { details: field.value });
    grow();
  });
  if (typed !== undefined) {
    const seen = new ResizeObserver(() => {
      if (!field.clientHeight) return;
      seen.disconnect();
      grow();
    });
    return seen.observe(field);
  }
  grow();
  field.focus();
}
const CLIP = `<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round" d="${look.icons.paperclip.line}"/></svg>`;
const SHIP = '<svg viewBox="0 0 20 20" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round" d="M10 16V4.4M5 9.2L10 4.2L15 9.2"/></svg>';
function clip() {
  const e = h("span", { class: "p99-clip-i", "aria-hidden": "true" });
  e.innerHTML = CLIP;
  return e;
}
function toolLabel(cls, art, input, words) {
  const face = h("span", { class: "p99-tool-i", "aria-hidden": "true" });
  face.innerHTML = art;
  return h("label", { class: "p99-tool " + cls, title: words }, input, face, h("span", { class: "p99-sr", text: words }));
}
function filesHead(i, edit, count) {
  const said = h("span", { class: "p99-files-count", "data-none": !count, text: count ? say("files", { count }, count) : say("files_none") });
  if (!edit) return h("div", { class: "p99-details-attach" }, h("h3", null, said));
  const input = h("input", { type: "file", multiple: true, "aria-label": say("attach_file") });
  const box = h("div", { class: "p99-details-attach" }, h("h3", null, said, h("label", { class: "p99-attach" }, input, clip(), h("span", { text: say("attach") }))), statusLine());
  input.addEventListener("change", () => {
    const items = Array.from(input.files || []).map((f) => ({ uid: uid(), role: "file", name: f.name || "file", blob: f }));
    input.value = "";
    if (!items.length) return;
    pressing(box.querySelector(".p99-attach"), () => uploadAll(i.key, items, box).then((failed) => {
      status(box, failed.length ? refused(failed).trim() || say("upload_failed", { name: failed[0].name }) : "");
      if (o.refresh) o.refresh();
      later(i.key, true);
    }), UPLOAD_LIMIT);
  });
  return box;
}
const DOTS = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="6" cy="12" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/><circle cx="18" cy="12" r="1.8" fill="currentColor"/></svg>';
function moreButton() {
  const b = h("button", { type: "button", class: "p99-more", "aria-label": say("more_tools"), title: say("more_tools"), "aria-expanded": "false", onclick: (e) => {
    const view = e.currentTarget.closest("[data-view=item]");
    const menu = view && view.querySelector(".p99-menu");
    if (!menu) return;
    menu.hidden = !menu.hidden;
    e.currentTarget.setAttribute("aria-expanded", String(!menu.hidden));
  } });
  b.innerHTML = DOTS;
  return b;
}
function moreMenu(i, t, edit) {
  const space = o.fields.space ? h("p", { class: "p99-menu-space" }, tinted(h("i", { "aria-hidden": "true" }), o.fields.spaceKey || o.fields.space), h("span", { text: say("space_said", { space: o.fields.space }) })) : null;
  const kind = edit ? h("div", { class: "p99-menu-kind" }, h("span", { text: say("filter_kind") }), kindPick(i)) : null;
  const parts = [].concat(space || [], kind || [], edit ? [dupForm(i), linkBox(i, t, true)] : [], owner() ? [deleteBox(i)] : []);
  if (!parts.length) return null;
  const menu = h("div", { class: "p99-menu", hidden: true }, parts);
  menu.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    menu.hidden = true;
  });
  return menu;
}
function dupForm(i) {
  const pick = duplicatePick(i);
  const form = h("form", { class: "p99-dup", novalidate: true }, pick, statusLine());
  form.addEventListener("submit", (e) => e.preventDefault());
  pick.addEventListener("change", () => {
    const into = (form.querySelector("input[name=duplicate_of]") || {}).value || "";
    if (into === (i.duplicate_of || "")) return;
    status(form, say("sending"));
    const go = into ? call("POST", "/merge", JSON.stringify({ into, items: [i.key] })) : patch(i, { duplicate_of: null });
    go.then(() => landed(i, "p99-dup"), (e) => status(form, problem(e)));
  });
  return form;
}
function foldStrip(i) {
  const first = excerpt(i.body).slice(0, 120) || o.fields.no_details;
  return h("button", { type: "button", class: "p99-fold", hidden: true, onclick: () => leap() },
    h("b", { text: o.fields.details }), h("span", { text: first }), h("kbd", { text: "t" }));
}
function folded(card) {
  const head = card.querySelector(".p99-item-head");
  const talk = card.querySelector(".p99-discussion");
  const strip = card.querySelector(".p99-fold");
  if (!head || !talk || !strip) return;
  const under = talk.getBoundingClientRect().top <= head.getBoundingClientRect().bottom + (FOLD_HIGH + 8) * unit();
  if (strip.hidden === !under) return;
  strip.hidden = !under;
  card.toggleAttribute("data-folded", under);
}
function folds() {
  if (!scroller || scroller.p99Folds) return;
  scroller.p99Folds = true;
  scroller.addEventListener("scroll", () => {
    const card = scroller.querySelector("[data-view=item]");
    if (card && card.p99Fold) card.p99Fold();
  }, { passive: true });
}
const FOLD_HIGH = 40;
export function leap() {
  const card = scroller && scroller.querySelector("[data-view=item]");
  const head = card && card.querySelector(".p99-item-head");
  const to = card && card.querySelector(card.hasAttribute("data-folded") ? ".p99-details" : ".p99-discussion");
  if (!to || !head) return;
  const at = scroller.getBoundingClientRect().top;
  const lid = head.getBoundingClientRect().height + (to.matches(".p99-details") ? 6 : FOLD_HIGH + 4) * unit();
  const top = scroller.scrollTop + to.getBoundingClientRect().top - at - lid;
  scroller.scrollTo({ top: Math.max(0, top), behavior: scrolling() });
}
function pageUrl(path, host) {
  if (typeof path !== "string" || !/^\/(?![\/\\])/.test(path) || /[\\\s\u0000-\u001f\u007f]/.test(path)) return null;
  try {
    const on = o.space === "*" ? host : o.space;
    if (!on) return null;
    const site = "https://" + on;
    const u = new URL(path, site);
    return u.origin === site ? u : null;
  } catch (x) { return null; }
}
function pillOf(ev) {
  const obj = ev.detail && typeof ev.detail === "object" ? ev.detail : {};
  const label = (k, v) => (v ? say(k + "_" + v) : "");
  const two = (tone, from, to) => ({ tone, text: from && to ? from + " → " + to : to || from });
  if (ev.kind === "label") return two("lane", laneSaid(obj.from), laneSaid(obj.to, obj.resolution));
  if (ev.kind === "status") return two("status", laneSaid(obj.from, obj.from_resolution), laneSaid(obj.to, obj.resolution));
  if (ev.kind === "assignee") return { tone: "assign", text: obj.to ? "→ " + handle(obj.to) : say("pill_unassigned") };
  if (ev.kind === "mark") return { tone: "plain", text: say(obj.to === "check" || obj.to === "cross" ? "pill_mark_" + obj.to : "pill_mark_clear") };
  if (ev.kind === "kind") return two("plain", label("kind", obj.from), label("kind", obj.to));
  if (ev.kind === "due") return { tone: "plain", text: obj.to ? say("pill_due", { to: obj.to }) : say("pill_due_clear") };
  if (ev.kind === "labels") return { tone: "plain", text: (obj.added || []).map((n) => "+" + n).concat((obj.removed || []).map((n) => "−" + n)).join(" ") };
  if (ev.kind === "mail") return { tone: "plain", text: say(obj.ok === false ? "pill_mail_failed" : "pill_mail", { to: obj.to || "" }) };
  if (ev.kind === "link") return { tone: "plain", text: say("pill_link", { ref: appLabel(obj.ref) || obj.ref || "" }) };
  if (ev.kind === "landed") return { tone: "plain", text: say("pill_landed", { host: obj.host || obj.env || obj.to || "" }) };
  if (ev.kind === "merge") return { tone: "plain", text: obj.into ? say("duplicate_of", { n: obj.into }) : obj.item ? say("pill_merge", { item: obj.item }) : say("into" in obj ? "pill_merge_away" : "pill_merge_other") };
  if (ev.kind === "answer" && typeof obj.go === "boolean") return { tone: "plain", text: obj.with ? say("go_with", { agent: agentOf(obj.with).name }) : say(obj.go ? "go" : "no") };
  if (("pill_" + ev.kind) in WORDS) return { tone: "plain", text: say("pill_" + ev.kind) };
  return null;
}
const LANE_STORED = Object.fromEntries(Object.entries({ new: "new inbox received", planned: "planned", "in-progress": "in-progress doing confirmed", validating: "validating needs-you", releasing: "releasing stuck", done: "done review in-review waiting resolved fixed abandoned dropped duplicate landed" }).flatMap(([lane, all]) => all.split(" ").map((w) => [w, look.lanes.names[look.lanes.words.indexOf(lane)]])));
function laneSaid(word, resolution) {
  const w = String(word || "").trim().toLowerCase().replace(/[_\s]+/g, "-"), lane = LANE_STORED[w];
  if (!lane) return String(word || "");
  const end = [resolution, w].map((x) => (x === "abandoned" ? "dropped" : x)).find((x) => x === "dropped" || x === "duplicate");
  return lane === LANE_STORED.done && end ? lane + ", " + end : lane;
}
const RUN_MS = 120000;
function agentMark(via) {
  const e = h("span", { class: "p99-ai", "aria-hidden": "true", "data-agent": agentOf(via).id });
  e.innerHTML = agentSvg(via);
  return e;
}
function pairOf(talk) { return [talk.agent, talk.other].filter(Boolean); }
function agentNames(list) { return joinNames(list.map((via) => agentOf(via).name)); }
function stoppedLines(ask) {
  const lines = String(ask).split("\n").filter(Boolean);
  if (lines.length < 2) return lines;
  const why = lines[0].slice(lines[0].indexOf(": ") + 2);
  return [why[0].toUpperCase() + why.slice(1), ...lines.slice(1)];
}
function gateSaid(box) { return Array.from(box.children).map((row) => row.dataset.state + row.textContent).join("|"); }
function openTurn(t) {
  const open = (t.turns || []).filter((x) => x.kind !== "agreed" && !(x.kind === "no" && x.from) && (x.state === "waiting" || x.state === "sent" || x.state === "taken"));
  return open.filter((x) => x.mine).pop() || open.pop() || null;
}
function unseen(turn) {
  return !!turn && (turn.state === "waiting" || turn.state === "sent") && !!turn.unseen_at && Date.now() >= stamp(turn.unseen_at);
}
function turnFor(t, id) { return (t.turns || []).filter((x) => x.comment === id && x.kind === "comment").pop() || null; }
function planId(t) {
  if (t.talk) return t.talk.comment || null;
  const last = (t.turns || []).at(-1);
  return last && last.kind !== "comment" ? last.comment || null : null;
}
function watchTurns(t) {
  clearTimeout(S.turning);
  const next = Math.min(...(t.turns || []).filter((x) => x.unseen_at && !unseen(x)).map((x) => stamp(x.unseen_at)).filter((at) => at > Date.now()));
  if (Number.isFinite(next)) S.turning = setTimeout(() => { if (S.open && S.view === "item" && num(S.key) === num(t.issue.key)) later(S.key, true); }, Math.min(next - Date.now() + 100, 2 ** 31 - 1));
}
function gateRow(t) {
  const talk = t.talk;
  if (talk && (talk.state === "agreed" || talk.state === "stopped")) {
    const who = pairOf(talk);
    const answer = (go, with_, second) => {
      const agent = with_ ? agentOf(with_).name : "";
      const full = with_ ? say("go_with", { agent }) : say(go ? "go" : "no");
      const press = (e) => {
        const row = e.currentTarget.parentNode;
        if (row.p99Busy) return;
        const own = e.currentTarget;
        const busy = (on) => {
          row.p99Busy = on;
          for (const b of row.querySelectorAll(".p99-gate-go,.p99-gate-no")) if (b !== own) b.disabled = on;
        };
        busy(true);
        pressing(own, () => inTime(call("POST", "/cards/" + enc(t.issue.key) + "/answer", JSON.stringify(answerBody(go, with_, talk)))).then(() => {
          goPicked(with_);
          tell(say(with_ ? "said_go_with" : go ? "said_go" : "said_no", { key: t.issue.key, agent }));
          if (o.refresh) o.refresh();
          later(t.issue.key, true);
        }, (err) => { busy(false); tell(problem(err), true); if (err && err.status === 409) later(t.issue.key, true); }));
      };
      const parts = with_ ? h("span", { class: "p99-go-face" }, say("go"), agentMark(with_)) : full;
      return h("button", { type: "button", class: "p99-gate-" + (go ? "go" : "no"), "aria-label": full, title: with_ ? full : null, "data-with": with_ || null, "data-second": second ? "" : null, onclick: press }, parts);
    };
    const to = talk.state === "agreed" ? "c" + talk.comment : "stop";
    return h("div", { class: "p99-gate-row", "data-state": talk.state }, h("span", { class: "p99-gate-marks" }, who.map(agentMark)), h("button", { type: "button", class: "p99-gate-read", title: say("read_it"), onclick: () => flashEntry(to) }, say(talk.state, { who: agentNames(who) })), goFirst(talk).map((agent, n) => answer(true, agent, n > 0)), answer(false));
  }
  const turn = openTurn(t);
  if (!turn) return null;
  const late = unseen(turn);
  return h("div", { class: "p99-gate-row", "data-state": late ? "unseen" : "turn" }, h("span", { class: "p99-gate-marks" }, agentMark(turn.to)), h("span", { class: "p99-gate-said", text: say(late ? "turn_unseen" : "turn_of", { agent: agentOf(turn.to).name }) }));
}
function gateAsked(t) {
  const asked = t.answer_to;
  if (!asked || !asked.author || !(t.comments || []).some((c) => c.to)) return null;
  const self = !!(me && me.username && asked.author.username === me.username);
  const who = asked.author.name || asked.author.username || say("event_system");
  const cm = asked.comment == null ? null : (t.comments || []).find((c) => c.id === asked.comment);
  return h("button", { type: "button", class: "p99-gate-row p99-gate-asked", "data-state": "asked", title: say("read_it"), onclick: () => (cm ? flash(cm.id) : scroller.scrollTo({ top: 0, behavior: scrolling() })) }, disc(asked.author, 18), h("span", { class: "p99-gate-said", text: self ? say("open_question_you") : say("open_question", { who }) }), h("span", { class: "p99-gate-what", text: excerpt(cm ? cm.body : t.issue.title) }));
}
function gate(t) {
  const rows = [gateAsked(t), gateRow(t)].filter(Boolean);
  return h("div", { class: "p99-gate", role: "status", hidden: !rows.length }, rows);
}
const openTalks = new Set();
function talkShown(li, open) {
  li.toggleAttribute("data-open", open);
  li.querySelector(".p99-talk-line").setAttribute("aria-expanded", String(open));
  li.querySelector(".p99-talk-list").hidden = !open;
  if (open) openTalks.add(li.dataset.talk); else openTalks.delete(li.dataset.talk);
}
function agentsIn(x) { return [agentOf(viaOf(x.c.author)).name, agentOf(x.c.to).name]; }
function talkFold(t, run, draw) {
  const here = new Set(run.flatMap(agentsIn));
  const names = [...new Set((t.comments || []).filter((c) => c.to).sort((a, b) => a.id - b.id).flatMap((c) => agentsIn({ c })))].filter((name) => here.has(name));
  const first = Math.min(...run.map((x) => x.c.id));
  const id = t.issue.key + "|" + first;
  const kids = run.map(draw);
  const late = Math.max(...run.map((x) => x.at));
  const line = h("button", { type: "button", class: "p99-talk-line", onclick: (e) => {
    const li = e.currentTarget.parentNode;
    talkShown(li, !li.hasAttribute("data-open"));
    if (li.hasAttribute("data-open")) for (const [n, k] of [...li.querySelector(".p99-talk-list").children].entries()) motion(k, [{ opacity: 0, translate: "0 -6px" }, { opacity: 1, translate: "0 0" }], { duration: 220, delay: Math.min(n, 6) * 24, easing: "cubic-bezier(0.4, 0, 0.2, 1)", fill: "backwards" });
  } }, h("span", { class: "p99-gate-marks" }, names.map(agentMark)), h("span", { class: "p99-talk-said", text: say("talk_run", { who: joinNames(names), count: run.length }, run.length) }), h("time", { text: ago(new Date(late).toISOString()) }), h("span", { class: "p99-talk-turn", "aria-hidden": "true" }));
  const li = h("li", { class: "p99-talk", "data-entry": "t" + first, "data-talk": id, "data-sum": kids.map((k) => k.dataset.entry + k.dataset.sum).join(",") }, line, h("ol", { class: "p99-talk-list" }, kids));
  talkShown(li, openTalks.has(id));
  return li;
}
function entries(t, byId, mine) {
  const out = [];
  const said = new Map((t.comments || []).map((c) => [c.id, c]));
  (t.comments || []).forEach((c) => out.push({ at: stamp(c.created_at), c }));
  (t.events || []).forEach((ev) => { const pill = ev.kind === "comment" ? null : pillOf(ev); if (pill) out.push({ at: stamp(ev.at), ev, pill }); });
  if (t.talk && t.talk.state === "stopped" && t.talk.ask) out.push({ at: stamp(t.talk.at), stop: t.talk });
  out.sort((a, b) => a.at - b.at);
  const plan = planId(t);
  const quiet = (x) => !!(x && x.c && x.c.to && x.c.id !== plan);
  const runs = [];
  for (const x of out) {
    const last = runs[runs.length - 1];
    if (x.ev && last && last.run && last.who === (x.ev.actor || "") && x.at - last.at <= RUN_MS) { last.run.push(x); last.at = x.at; }
    else if (quiet(x) && last && last.talk) last.talk.push(x);
    else if (quiet(x) && quiet(last)) runs[runs.length - 1] = { talk: [last, x] };
    else runs.push(x.ev ? { run: [x], who: x.ev.actor || "", at: x.at } : x);
  }
  if (order() === "new") {
    runs.reverse();
    for (const x of runs) if (x.talk) x.talk.reverse();
  }
  const seen = new Map();
  const saidTo = (x) => {
    const c = x.c, turn = turnFor(t, c.id), late = unseen(turn), agent = agentOf(c.to);
    const { files, text } = heldBy(c, byId);
    const agreed = c.id === plan;
    const reacts = (c.reactions || []).some((r) => r.count > 0);
    return h("li", { class: "p99-comment", "data-entry": "c" + c.id, "data-to": agent.id, "data-plan": agreed, "data-sum": [files.map(drawnAs).join("+"), c.revision || 1, late ? "late" : "", agreed ? "plan" : ""].join("|") },
      h("p", { class: "p99-meta" }, faced(faceOf(c.author), c.author), h("b", { text: nameOf(c.author) }), h("span", { class: "p99-to" }, say("to_agent"), " ", agentMark(c.to), agent.name), h("time", { text: ago(c.created_at) }), agreed ? h("span", { class: "p99-agreed", text: say("agreed_plan") }) : null, late ? h("span", { class: "p99-unseen", text: say("turn_unseen", { agent: agent.name }) }) : null),
      text ? h("div", { class: "p99-body", onclick: noteTap(files) }, cardLinked(chips(markdown(text, document, byId, true), c.mentions))) : null,
      noteFiles(files),
      reacts ? reactBar(t.issue, c) : null);
  };
  return runs.map((x) => {
    if (x.talk) return talkFold(t, x.talk, saidTo);
    if (x.stop) return h("li", { class: "p99-stopped", "data-entry": "stop", "data-sum": String(x.at) }, h("p", { class: "p99-meta" }, h("span", { class: "p99-gate-marks" }, pairOf(x.stop).map(agentMark)), h("b", { text: say("stopped", { who: agentNames(pairOf(x.stop)) }) }), h("time", { text: ago(x.stop.at) })), stoppedLines(x.stop.ask).map((line) => h("p", { class: "p99-stopped-said", text: line })));
    if (x.c && x.c.to) return saidTo(x);
    if (x.c) {
      const c = x.c;
      const self = !!(me && c.author && c.author.email && me.email && c.author.email.toLowerCase() === me.email.toLowerCase());
      const held = heldBy(c, byId);
      const sound = held.files.find((a) => a.voice_ms);
      const files = held.files, text = sound && held.text === label(sound.voice_ms) ? "" : held.text;
      const parent = c.parent_id == null ? null : said.get(c.parent_id) || false;
      return h("li", { class: "p99-comment", "data-entry": "c" + c.id, "data-sum": files.map(drawnAs).join(",") + (parent === null ? "" : parent ? "|q" : "|x"), "data-mine": self, "data-owner": ownerSaid(c.author) },
        h("p", { class: "p99-meta" }, faced(o.fields ? faceOf(c.author) : disc(c.author, 22), c.author), h("b", null, named(c.author)), h("time", { text: o.fields ? ago(c.created_at) : when(c.created_at) }), h("button", { type: "button", class: "p99-reply", text: say("reply"), onclick: () => replyTo(c) })),
        parent === null ? null : quoted(parent, c.parent_id),
        sound ? (sound.src ? player(sound.src, sound.voice_ms, voiceWords()) : h("p", { class: "p99-voice-none", text: say("voice") + ", " + clock(sound.voice_ms) })) : null,
        text ? h("div", { class: "p99-body", onclick: noteTap(files) }, cardLinked(chips(markdown(text, document, byId, !!(c.author && c.author.agent)), c.mentions))) : null,
        noteFiles(files.filter((a) => a !== sound)),
        reactBar(t.issue, c));
    }
    const ev = x.run[0].ev;
    const id = "e" + ev.kind + ev.at;
    const n = (seen.get(id) || 0) + 1;
    seen.set(id, n);
    const who = actorOf(ev);
    return h("li", { class: "p99-event", "data-entry": id + "#" + n, "data-sum": String(x.run.length), "data-event-kind": x.run.map((y) => y.ev.kind).join(" ") },
      h("p", { class: "p99-event-head" }, ghost(ev.actor) || !who ? null : [faced(disc(ev.by, 20), who, ev.agent, ev.via), h("b", null, named(who, ev.agent, ev.via))], h("time", { text: o.fields ? ago(x.run[x.run.length - 1].ev.at) : when(x.run[x.run.length - 1].ev.at) })),
      h("p", { class: "p99-pills" }, x.run.map((y) => h("span", { class: "p99-pill", "data-tone": y.pill.tone, "data-event-kind": y.ev.kind, text: y.pill.text }))),
      x.run.filter((y) => y.ev.kind.startsWith("already_") && y.ev.detail && y.ev.detail.done).map((y) => h("p", { class: "p99-stopped-said", text: y.ev.detail.done })));
  });
}
const ORDER = "p99:order";
function order() {
  try { return localStorage.getItem(ORDER) === "old" ? "old" : "new"; } catch (x) { return "new"; }
}
function orderPick() {
  const now = order();
  const b = (v) => h("button", { type: "button", "data-v": v, "aria-pressed": String(now === v), onclick: () => reorder(v) }, say(v === "new" ? "newest" : "oldest"));
  return h("span", { class: "p99-order", role: "group", "aria-label": say("order_label") }, b("new"), b("old"));
}
function reorder(v) {
  try { localStorage.setItem(ORDER, v); } catch (x) {}
  const card = scroller && scroller.querySelector('[data-view="item"]');
  if (!card || card.dataset.order === v) return;
  card.dataset.order = v;
  for (const b of card.querySelectorAll(".p99-order button")) b.setAttribute("aria-pressed", String(b.dataset.v === v));
  const list = card.querySelector(".p99-thread");
  if (!list) return;
  for (const inner of list.querySelectorAll(".p99-talk-list")) inner.append(...Array.from(inner.children).reverse());
  const kids = Array.from(list.children);
  const top = new Map(kids.map((e) => [e, e.getBoundingClientRect().top]));
  list.append(...kids.reverse());
  for (const e of kids) {
    const dy = top.get(e) - e.getBoundingClientRect().top;
    if (dy) motion(e, [{ transform: `translateY(${dy}px)` }, { transform: "none" }], { duration: 420, easing: "cubic-bezier(0.4, 0, 0.2, 1)" });
  }
}
function excerpt(body) {
  return String(body || "").replace(/```[\s\S]*?```/g, " ").replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[#>*_`~|]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 160);
}
const LINK = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>';
function quoted(p, id) {
  if (!p) return h("p", { class: "p99-quote", "data-gone": "" }, say("reply_gone"));
  const link = h("i", { class: "p99-quote-i", "aria-hidden": "true" });
  link.innerHTML = LINK;
  return h("a", { class: "p99-quote", href: "#", "aria-label": say("replying_to", { who: nameOf(p.author) }), onclick: (e) => { e.preventDefault(); flash(id); } }, link, faced(disc(p.author, 20), p.author), h("b", { text: nameOf(p.author) + ": " }), excerpt(p.body));
}
function flash(id) { flashEntry("c" + id); }
function flashEntry(entry) {
  const li = scroller && scroller.querySelector('[data-view="item"] [data-entry="' + entry + '"]');
  if (!li) return;
  const talk = li.closest(".p99-talk");
  if (talk && !talk.hasAttribute("data-open")) talkShown(talk, true);
  li.scrollIntoView({ block: "center", behavior: scrolling() });
  li.classList.remove("p99-flash");
  void li.offsetWidth;
  li.classList.add("p99-flash");
  li.addEventListener("animationend", () => li.classList.remove("p99-flash"), { once: true });
}
export function aim(key, comment) {
  S.aim = { key: String(key || ""), comment: comment == null || comment === "due" ? null : Number(comment), due: comment === "due" };
  const view = scroller && scroller.querySelector('[data-view="item"]');
  if (S.open && S.view === "item" && num(S.key) === num(key) && view && view.style.visibility !== "hidden" && view.querySelector(".p99-thread")) aimed();
}
function aimed() {
  const a = S.aim;
  S.aim = null;
  const card = a && scroller && scroller.querySelector('[data-view="item"]');
  if (!card) return;
  if (a.due) { const d = card.querySelector(".p99-due"); if (d && d.p99Open) d.p99Open(); return; }
  if (a.comment != null) return void flash(a.comment);
  const box = card.querySelector(".p99-comment-form textarea");
  if (!box) return;
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "nearest", behavior: scrolling() });
}
const TOOL = { manage: ".p99-labels .p99-more", assign: ".p99-field-owner input[role=combobox]", attach: ".p99-details-attach input[type=file]", replay: ".p99-shots a" };
export function tool(name) {
  const card = scroller && scroller.querySelector('[data-view="item"]');
  if (!card) return;
  if (name === "order") return reorder(order() === "new" ? "old" : "new");
  if (name === "reply") {
    const newest = Array.from(card.querySelectorAll(".p99-comment:not([data-to])")).reduce((a, b) => (!a || b.dataset.entry.slice(1) - a.dataset.entry.slice(1) > 0 ? b : a), null);
    const box = card.querySelector(".p99-comment-form textarea");
    return newest ? newest.querySelector(".p99-reply").click() : box && box.focus();
  }
  const el = TOOL[name] && card.querySelector(TOOL[name]);
  if (!el) return;
  if (name !== "assign") return el.click();
  el.scrollIntoView({ block: "nearest", behavior: scrolling() });
  el.focus({ preventScroll: true });
}
function replyTo(c) {
  const form = scroller && scroller.querySelector('[data-view="item"] .p99-comment-form');
  if (!form) return;
  replying(form, c);
  if (form.p99Keep) form.p99Keep();
  const box = form.elements.body;
  box.focus({ preventScroll: true });
  box.scrollIntoView({ block: "nearest", behavior: scrolling() });
}
function replying(form, c) {
  form.p99Reply = c || null;
  const was = form.querySelector(".p99-replying");
  if (was) was.remove();
  if (!c) return;
  form.querySelector(".p99-gate").after(h("p", { class: "p99-replying" }, h("span", { text: say("replying_to", { who: nameOf(c.author) }) + ": " + excerpt(c.body) }), h("button", { type: "button", class: "p99-unreply", "aria-label": say("reply_cancel"), title: say("reply_cancel"), text: "×", onclick: () => { replying(form, null); if (form.p99Keep) form.p99Keep(); form.elements.body.focus(); } })));
}
const AT = /(^|[^a-z0-9_.@-])@([a-z0-9][a-z0-9._-]{1,28}[a-z0-9])(?![a-z0-9_-])/gi;
function chips(node, list) {
  const names = new Map((list || []).filter((m) => m && m.username).map((m) => [String(m.username).toLowerCase(), m]));
  if (!names.size || !node) return node;
  if (!(node instanceof Node)) {
    const f = document.createDocumentFragment();
    f.append(...[].concat(node));
    node = f;
  }
  const skip = (n) => { for (let e = n.parentNode; e && e !== node; e = e.parentNode) if (/^(CODE|PRE|A)$/.test(e.nodeName)) return true; return false; };
  const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  const hits = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) if (n.nodeValue.includes("@") && !skip(n)) hits.push(n);
  for (const n of hits) {
    const text = n.nodeValue;
    const parts = [];
    let last = 0;
    for (const m of text.matchAll(AT)) {
      const p = names.get(m[2].toLowerCase());
      if (!p) continue;
      const at = m.index + m[1].length;
      parts.push(text.slice(last, at), mentionChip(p));
      last = at + 1 + m[2].length;
    }
    if (!parts.length) continue;
    parts.push(text.slice(last));
    n.replaceWith(...parts);
  }
  return node;
}
function cardLinked(node) {
  if (!o.cards || !node) return node;
  const f = document.createDocumentFragment();
  f.append(...(node instanceof Node ? [node] : [].concat(node)));
  const wants = drawCards(f);
  if (!wants.length) return f;
  if (!S.wants) queueMicrotask(findCards);
  S.wants = (S.wants || []).concat({ wants, part: f.firstChild });
  return f;
}
function drawCards(node) {
  const wants = [];
  for (const spot of cardSpots(node).reverse()) {
    const found = o.cards.now(spot.written);
    if (found) putCard(spot, cardAt(spot, found));
    else if (found === undefined) wants.push(spot.written);
  }
  return wants;
}
function findCards() {
  const { wants, cards } = { wants: S.wants, cards: o.cards };
  S.wants = null;
  cards.find([...new Set(wants.flatMap((w) => w.wants))]).then(() => {
    if (o.cards !== cards) return;
    for (const body of new Set([...wants.map((w) => w.part.parentNode), ...root.querySelectorAll(".p99-body")])) if (body) drawCards(body);
  });
}
function cardAt(spot, found) {
  const to = cardOf(spot.written);
  const shown = spot.shown || (found.home ? "" : found.space + "/") + to.key;
  const a = h("a", { class: "p99-card-link", href: found.url, "aria-label": say("card_link", { key: shown }), title: found.title, text: shown, onclick: (e) => {
    if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    o.cards.visit(found);
  } });
  a.p99Card = spot.shown ? "" : spot.written;
  return a;
}
function copied(e) {
  const picked = root.getSelection ? root.getSelection() : document.getSelection();
  if (!e.clipboardData || !picked || !picked.rangeCount || picked.isCollapsed) return;
  const range = picked.getRangeAt(0);
  const part = range.cloneContents();
  const were = [...root.querySelectorAll(".p99-body .p99-card-link")].filter((a) => range.intersectsNode(a));
  const links = [...part.querySelectorAll(".p99-card-link")];
  if (were.length !== links.length || !were.some((a) => a.p99Card)) return;
  links.forEach((a, n) => { if (were[n].p99Card && a.textContent === were[n].textContent) a.textContent = were[n].p99Card; });
  const box = h("div", { class: "p99-body p99-copied" });
  box.append(part);
  scroller.append(box);
  e.clipboardData.setData("text/plain", box.innerText);
  e.clipboardData.setData("text/html", box.innerHTML);
  box.remove();
  e.preventDefault();
}
function mentionChip(p) {
  const self = !!(me && ((p.email && me.email && String(p.email).toLowerCase() === String(me.email).toLowerCase()) || (me.username && p.username === me.username)));
  const name = p.name || p.username;
  return h("span", { class: "p99-mention", "data-me": self, "data-user": p.username, "data-name": name, tabindex: "0", title: name + " · @" + p.username }, disc(p, 18), h("span", { text: name }));
}
function fold(text) {
  return String(text || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
function reaches(i) {
  return (p) => !!(p && p.username) && (p.projects == null || (!!i.project && p.projects.includes(i.project)));
}
function mentionPick(form, i) {
  const box = form.elements.body;
  const list = h("ul", { class: "p99-mentions", role: "listbox", "aria-label": say("mention_list"), hidden: true });
  box.closest(".p99-field").after(list);
  let folk = null, shown = [], at = -1, from = -1;
  const load = () => folk || (folk = call("GET", "/people").then((r) => ((r && r.people) || []).filter(reaches(i)), () => { folk = null; return []; }));
  const shut = () => { list.hidden = true; shown = []; at = -1; from = -1; };
  const mark = (k) => { at = k; Array.from(list.children).forEach((li, j) => li.setAttribute("aria-selected", String(j === k))); };
  const take = (p) => {
    const before = box.value.slice(0, from) + "@" + p.username + " ";
    box.value = before + box.value.slice(box.selectionEnd);
    box.setSelectionRange(before.length, before.length);
    shut();
    box.dispatchEvent(new Event("input", { bubbles: true }));
  };
  const place = () => {
    list.hidden = false;
    const r = box.getBoundingClientRect(), f = form.getBoundingClientRect();
    const end = scroller ? Math.min(innerHeight, scroller.getBoundingClientRect().bottom) : innerHeight;
    const up = r.bottom + list.offsetHeight + 8 > end;
    list.style.left = r.left - f.left + "px";
    list.style.top = up ? "" : r.bottom - f.top + 4 + "px";
    list.style.bottom = up ? f.bottom - r.top + 4 + "px" : "";
  };
  const look = () => {
    const upto = box.value.slice(0, box.selectionStart);
    const m = /(^|\s)@([\p{L}\p{N}._-]{0,30})$/u.exec(upto);
    if (!m || !team()) return shut();
    const start = upto.length - m[2].length - 1;
    const q = fold(m[2]);
    from = start;
    load().then((people) => {
      if (from !== start || root.activeElement !== box) return;
      shown = people.filter((p) => !q || fold(p.username).includes(q) || fold(p.name).split(/\s+/).some((w) => w.startsWith(q)) || fold(p.name).startsWith(q)).slice(0, 6);
      if (!shown.length) return void (list.hidden = true);
      list.replaceChildren(...shown.map((p, j) => h("li", { role: "option", "aria-selected": String(j === 0), "data-user": p.username, onmousedown: (e) => { e.preventDefault(); take(p); } }, disc(p, 24), h("b", { text: p.username }), p.name && p.name !== p.username ? h("small", { text: p.name }) : null)));
      at = 0;
      place();
    });
  };
  box.addEventListener("keydown", (e) => {
    if (list.hidden || !shown.length) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); mark((at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length); }
    else if ((e.key === "Enter" || e.key === "Tab") && !e.ctrlKey && !e.metaKey && !e.shiftKey && at >= 0) { e.preventDefault(); e.stopPropagation(); take(shown[at]); }
    else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); shut(); }
  });
  box.addEventListener("input", look);
  box.addEventListener("click", look);
  box.addEventListener("blur", () => setTimeout(() => { if (root.activeElement !== box) shut(); }, 150));
}
function pendingFace(f) {
  if (/^video\//.test(f.file.type || "")) return slab(PLAY);
  if (!/^image\//.test(f.file.type || "")) return fileFace(f.file.name);
  if (!f.face) {
    f.face = h("span", { class: "p99-tile-pic" }, h("canvas", { width: 1, height: 1, "aria-hidden": "true" }));
    const c = f.face.firstChild;
    createImageBitmap(f.file).then((bmp) => {
      const k = Math.min(1, MINI / Math.min(bmp.width, bmp.height));
      c.width = Math.max(1, Math.round(bmp.width * k));
      c.height = Math.max(1, Math.round(bmp.height * k));
      c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
      bmp.close();
    }).catch(() => f.face.replaceWith(f.face = fileFace(f.file.name)));
  }
  return f.face;
}
function takeFiles(form, target, input, list, count, after) {
  const ul = form.querySelector(".p99-file-list");
  const paint = () => {
    clear(ul);
    list.forEach((f, i) => ul.append(h("li", { title: f.file.name || "file" }, h("span", { class: "p99-tile" }, tileKids(f.file.name || "file", pendingFace(f), size(f.file.size))),
      h("button", { type: "button", class: "p99-remove", "aria-label": say("remove") + ": " + (f.file.name || "file"), title: say("remove"), text: "×", onclick: () => { list.splice(i, 1); paint(); } }))));
    nameTiles(ul);
    if (after) after();
  };
  const add = (files) => {
    Array.from(files || []).forEach((f) => {
      if (f.size > MAX_FILE) return status(form, say("too_big", { name: f.name }));
      if (count() >= MAX_FILES) return status(form, say("too_many_files"));
      if (!list.some((x) => x.file === f)) list.push({ file: f, uid: uid() });
    });
    paint();
  };
  input.addEventListener("change", () => { add(input.files); input.value = ""; });
  target.addEventListener("dragover", (e) => { e.preventDefault(); target.classList.add("is-over"); });
  target.addEventListener("dragleave", () => target.classList.remove("is-over"));
  target.addEventListener("drop", (e) => { e.preventDefault(); target.classList.remove("is-over"); if (e.dataTransfer) add(e.dataTransfer.files); });
  form.addEventListener("paste", (e) => {
    const files = e.clipboardData && e.clipboardData.files;
    if (files && files.length) { e.preventDefault(); add(files); }
  });
  return add;
}
function voiceWords() {
  return Object.fromEntries(["voice", "record", "stop", "recording", "discard", "play", "pause", "not_allowed", "no_mic", "failed", "not_made"].map((k) => [k, say(k === "voice" ? k : "voice_" + k)]));
}
function commentForm(i, t) {
  const send = h("button", { type: "submit", class: "p99-ship", title: say("comment_send") });
  send.innerHTML = SHIP;
  send.append(h("span", { class: "p99-sr", text: say("comment_send") }));
  const input = h("input", { type: "file", name: "files", multiple: true });
  const voice = records() ? recorder({ words: voiceWords(), changed: () => form && form.p99Keep && form.p99Keep(), refused: (text) => status(form, text) }) : null;
  const form = h("form", { class: "p99-comment-form", novalidate: true },
    gate(t),
    tileList("p99-file-list"),
    voice && voice.row,
    h("div", { class: "p99-compose" },
      voice && voice.mic,
      toolLabel("p99-clip", CLIP, input, say("comment_files")),
      h("label", { class: "p99-field" }, h("span", { class: "p99-sr", text: say("comment_label") }), sendKey(h("textarea", { name: "body", maxlength: "40000", rows: "1", placeholder: say("comment_hint") }), "comment")),
      send),
    statusLine());
  form.p99Voice = voice;
  const pending = (form.p99Files = []);
  const add = takeFiles(form, form, input, pending, () => pending.length, () => form.p99Keep && form.p99Keep());
  mentionPick(form, i);
  const id = draftId(i.key);
  const kept = drafts.get(id);
  if (kept.comment) form.elements.body.value = kept.comment;
  if (kept.reply) replying(form, kept.reply);
  if (kept.files) add(kept.files);
  if (voice) voice.keep(kept.voice);
  const keep = () => {
    const files = pending.map((f) => f.file);
    const body = form.elements.body.value, c = form.p99Reply;
    drafts.put(id, {
      comment: body || undefined,
      files: files.length ? files : undefined,
      voice: voice ? voice.kept() : undefined,
      reply: c ? { id: c.id, body: c.body, author: c.author && { username: c.author.username, name: c.author.name } } : undefined,
    });
  };
  form.addEventListener("input", keep);
  form.addEventListener("change", keep);
  form.p99Keep = keep;
  form.addEventListener("submit", (e) => { e.preventDefault(); submitComment(form, i.key); });
  return form;
}
function submitComment(form, key) {
  const send = form.querySelector("button[type=submit]");
  if (form.p99Busy || pressed(send)) return;
  const body = form.elements.body.value.trim();
  const files = form.p99Files;
  const voice = form.p99Voice && form.p99Voice.any() ? form.p99Voice : null;
  if (!body && !files.length && !voice && !form.p99Comment) return form.elements.body.focus();
  if (over(body, 20000)) return refuse(form, form.elements.body, 20000);
  form.p99Busy = true;
  form.p99Uid = form.p99Uid || uid();
  status(form, say("sending"));
  const post = (sound) => retrying(() =>
    call("POST", "/issues/" + enc(key) + "/comments", JSON.stringify({ client_uid: form.p99Uid, body, parent: form.p99Reply ? form.p99Reply.id : undefined, voice: sound })));
  const made = form.p99Comment ? Promise.resolve(form.p99Comment) : voice ? spoken(voice, key, form).then(post) : post();
  pressing(send, () => made.then((res) => {
    form.p99Comment = res;
    const items = files.map((f) => ({ uid: f.uid, role: "file", name: f.file.name || "file", blob: f.file, comment: res.id, done: f.done, dead: f.dead, err: f.err, ref: f }));
    return uploadAll(key, items, form).then((failed) => {
      items.forEach((it) => { it.ref.done = it.done; it.ref.dead = it.dead; it.ref.err = it.err; });
      form.p99Busy = false;
      if (failed.length) {
        status(form, refused(failed).trim() || say("upload_failed", { name: failed[0].name }), failed.some((x) => !x.dead) ? () => submitComment(form, key) : null);
        return;
      }
      if (voice) voice.sent();
      drafts.put(draftId(key), { comment: undefined, files: undefined, voice: undefined, reply: undefined });
      form.p99Uid = form.p99Comment = null;
      files.length = 0;
      form.elements.body.value = "";
      replying(form, null);
      clear(form.querySelector(".p99-file-list"));
      status(form, "");
      if (o.refresh) o.refresh();
      later(key, true);
    });
  }).catch((e) => {
    form.p99Busy = false;
    status(form, problem(e), transient(e) ? () => submitComment(form, key) : null);
  }), files.length || voice ? UPLOAD_LIMIT : undefined);
}
function spoken(voice, key, form) {
  return voice.finish().then((clip) => {
    if (!clip) throw Object.assign(new Error(say("voice_not_made")), { status: 400 });
    const name = "voice-note." + (clip.blob.type === "audio/ogg" ? "ogg" : "m4a");
    return put(key, { uid: clip.uid, role: "file", name, blob: clip.blob, held: "voice" }, form).then(() => ({ file: clip.uid, ms: clip.ms }));
  });
}
function options(list, word, current) {
  return list.map((v) => h("option", { value: v, selected: v === current, text: word(v) }));
}
let seqId = 0;
function combo(o) {
  const id = "p99-c" + ++seqId;
  const input = h("input", { id, role: "combobox", "aria-expanded": "false", "aria-autocomplete": "list", "aria-controls": id + "l", autocomplete: "off", spellcheck: "false", placeholder: o.hint, value: o.text, maxlength: o.max });
  const lb = h("ul", { class: "p99-listbox", role: "listbox", id: id + "l", "aria-label": o.label, hidden: true });
  let opts = [], at = -1, ask = 0, typed = false, left = false;
  const mark = (k) => {
    at = k;
    Array.from(lb.children).forEach((li, j) => li.setAttribute("aria-selected", String(j === k)));
    const li = k >= 0 && lb.children[k];
    if (li) { input.setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); } else input.removeAttribute("aria-activedescendant");
  };
  const show = (on) => { lb.hidden = !on; input.setAttribute("aria-expanded", String(on)); if (!on) mark(-1); };
  const fill = () => {
    const n = ++ask;
    const q = typed ? input.value.trim() : "";
    const note = (text) => {
      if (n !== ask || root.activeElement !== input) return;
      opts = [];
      clear(lb);
      lb.append(h("li", { role: "option", "aria-disabled": "true", class: "p99-none", text }));
      show(true);
      mark(-1);
    };
    const slow = setTimeout(() => note(say("loading")), 150);
    Promise.resolve(o.find(q)).then((list) => {
      clearTimeout(slow);
      if (n !== ask || root.activeElement !== input) return;
      opts = list;
      clear(lb);
      list.forEach((x, j) => lb.append(h("li", { id: id + "-" + j, role: "option", "aria-selected": "false", class: x.make ? "is-new" : null }, x.el || h("span", { text: x.text }), x.sub ? h("small", { text: x.sub }) : null)));
      if (!list.length) lb.append(h("li", { role: "option", "aria-disabled": "true", class: "p99-none", text: say("no_match") }));
      show(true);
      mark(q && list.length ? 0 : -1);
    }, (e) => {
      clearTimeout(slow);
      note(loadProblem(e));
    });
  };
  const pick = (k) => {
    const x = opts[k];
    if (!x) return;
    o.pick(x, input);
    typed = false;
    if (o.keep) fill(); else show(false);
  };
  input.addEventListener("focus", () => { if (left) return void (left = false); typed = false; if (!o.keep) input.select(); fill(); });
  input.addEventListener("click", () => { if (lb.hidden) fill(); });
  input.addEventListener("input", () => { typed = true; fill(); });
  input.addEventListener("blur", () => { if ((left = stillIn(input))) return; ask++; show(false); if (o.reset) o.reset(input); });
  input.addEventListener("keydown", (e) => {
    const k = e.key, len = opts.length;
    if (e.isComposing) return;
    if (k === "ArrowDown" || k === "ArrowUp") {
      e.preventDefault();
      if (lb.hidden) return fill();
      if (len) mark(k === "ArrowDown" ? (at + 1) % len : (at <= 0 ? len : at) - 1);
    } else if (k === "Enter") {
      if (!lb.hidden && at >= 0) { e.preventDefault(); pick(at); } else if (o.keep && input.value.trim()) e.preventDefault();
    } else if (k === "Escape" && !lb.hidden) {
      e.preventDefault();
      e.stopPropagation();
      show(false);
    } else if (k === "Backspace" && !input.value && o.back) o.back();
  });
  lb.addEventListener("mousedown", (e) => e.preventDefault());
  lb.addEventListener("click", (e) => {
    const li = e.target.closest("[role=option]");
    if (li && li.getAttribute("aria-disabled") !== "true") pick(Array.prototype.indexOf.call(lb.children, li));
  });
  return { input, box: h("span", { class: "p99-combo" }, input, lb) };
}
const has = (q, ...words) => words.some((w) => String(w || "").toLowerCase().includes(q.toLowerCase()));
function pickOne(label, name, now, find) {
  const keep = h("input", { name, value: now.value, hidden: true });
  const c = combo({
    label,
    hint: now.hint,
    text: now.text,
    find,
    pick: (x, input) => {
      Object.assign(now, x);
      const moved = keep.value !== x.value;
      keep.value = x.value;
      input.value = x.text;
      if (moved) keep.dispatchEvent(new Event("change", { bubbles: true }));
    },
    reset: (input) => { input.value = now.text; },
  });
  return h("div", { class: "p99-picker" }, h("label", { for: c.input.id, text: label }), c.box, keep);
}
function avatarModule() {
  if (!S.avatar) {
    S.avatar = import("/_p99/avatar.js?v=" + V);
    S.avatar.catch(() => { S.avatar = null; });
  }
  return S.avatar;
}
function disc(p, size, cls) {
  const person = typeof p === "string" ? { username: p } : p || {};
  const box = h("span", { class: cls ? "p99-disc " + cls : "p99-disc", "aria-hidden": "true" });
  if (!cls) box.style.width = box.style.height = len(size);
  avatarModule().then((m) => {
    box.replaceChildren(m.avatarNode(person, size));
    return m.face(person, blob, size).then((c) => { if (c) box.replaceChildren(c); });
  }).catch(() => {});
  return box;
}
function handle(p) {
  return p && p.username ? "@" + p.username : "";
}
function assigneePick(i) {
  const none = { value: "", text: say("nobody") };
  const of = (p) => ({ value: p.username, text: handle(p), name: p.name || "", el: h("span", { class: "p99-person" }, disc(p, 20), handle(p), p.name && p.name !== p.username ? h("small", { class: "p99-person-name", text: p.name }) : null) });
  const now = i.assignee && i.assignee.username ? { value: i.assignee.username, text: handle(i.assignee) } : { ...none };
  let people = null;
  const load = () => people || (people = call("GET", "/people").then((r) => {
    const list = ((r && r.people) || []).filter(reaches(i)).map(of);
    if (now.value && !list.some((p) => p.value === now.value)) list.push(of(i.assignee));
    return list;
  }, () => (people = null, [])));
  return pickOne(say("assignee"), "assignee", now, (q) => load().then((list) => (q ? [] : [none]).concat(list.filter((p) => has(q.replace(/^@/, ""), p.text, p.name)))));
}
function duplicatePick(i) {
  const skip = new Set([i.key].concat((i.merged || []).map((m) => m.key)));
  const none = { value: "", text: say("not_duplicate") };
  const find = (q) => new Promise((ok) => setTimeout(ok, q ? 150 : 0))
    .then(() => call("GET", "/issues?scope=all&status=any&limit=20" + (q ? "&q=" + enc(q) : "")))
    .then((r) => (q || !i.duplicate_of ? [] : [none]).concat(((r && r.issues) || [])
      .filter((x) => !skip.has(x.key) && !x.duplicate_of)
      .map((x) => ({ value: x.key, text: x.key + " " + x.title, el: h("span", null, h("b", { text: x.key }), " ", x.title) }))));
  return pickOne(say("duplicate_label"), "duplicate_of", { value: i.duplicate_of || "", text: i.duplicate_of || "", hint: say("duplicate_hint") }, find);
}
function markBadge(m) {
  if (m !== "check" && m !== "cross") return null;
  return [" ", markDisc(m, say("mark_" + m))];
}
function markBy(t) {
  const e = (t.events || []).filter((x) => x.kind === "mark").pop();
  return t.issue.mark && e && actorOf(e) ? [" ", h("span", { class: "p99-mark-by", text: say("mark_by", { who: nameOf(actorOf(e)) }) })] : null;
}
function tell(text, bad, box) {
  const bar = panel && panel.querySelector(".p99-head");
  if (!bar) return;
  return avatarModule().then((m) => {
    if (typeof m.toast !== "function" || !bar.isConnected) return;
    S.toast = m.toast(bar, text, { bad, box, close: say("dismiss"), left: Array.from(bar.querySelectorAll(".p99-lockup, .p99-by")), right: Array.from(bar.querySelectorAll(".p99-board-open, .p99-x")) });
  }).catch(() => {});
}
function untell() {
  if (S.toast && S.toast.bad) S.toast.hide();
  S.toast = null;
}
function saver(form, opts) {
  let made = null;
  form.classList.add("p99-save");
  const run = (k) => () => avatarModule().then((m) => {
    if (!made) made = m.saver(form, Object.assign({ cls: "p99-save", tell, untell, wrong: (e) => (e && e.say) || problem(e), done: () => say("saved", { key: opts.key() }) }, opts));
    return made[k]();
  });
  return { now: run("now"), left: run("left"), soon: run("soon") };
}
function settle(form) {
  Array.from(form.elements).forEach((f) => {
    if (f.tagName === "SELECT") Array.from(f.options).forEach((x) => { x.defaultSelected = x.selected; });
    else if (f.type === "checkbox" || f.type === "radio") f.defaultChecked = f.checked;
    else if ("defaultValue" in f) f.defaultValue = f.value;
  });
}
function rebuilt(key, cls) {
  const top = scroller.scrollTop;
  const was = scroller.querySelector("." + cls);
  const at = was ? Array.from(was.elements || []).indexOf(root.activeElement) : -1;
  return call("GET", "/issues/" + enc(key)).then((t) => {
    if (t && t.issue && o.keep) o.keep(t.issue.key, t);
    if (!t || !t.issue || S.view !== "item") return;
    S.key = key;
    const view = thread(t);
    mount(view);
    scroller.scrollTop = top;
    const b = view.querySelector("." + cls);
    if (!b) return;
    b.dataset.save = "ok";
    const f = at >= 0 && b.elements ? b.elements[at] : null;
    if (f) f.focus({ preventScroll: true });
  });
}
function landed(i, cls) {
  if (o.refresh) o.refresh();
  tell(say("saved", { key: i.key }));
  return rebuilt(i.key, cls);
}
function assigneeTop(i) {
  const pick = assigneePick(i);
  pick.addEventListener("change", () => {
    const who = pick.querySelector("input[name=assignee]").value || null;
    patch(i, { assignee: who }).then(() => landed(i, "p99-field-owner"), (e) => tell(problem(e), true));
  });
  return [i.assignee ? faceOf(i.assignee) : null, pick];
}
function deleteBox(i) {
  const id = "p99-d" + ++seqId;
  const btn = h("button", { type: "button", class: "p99-danger", "aria-describedby": id + "w" }, h("span", { text: say("delete_go", { key: i.key }) }));
  const box = h("section", { class: "p99-delete", "aria-labelledby": id + "t" },
    h("h3", { id: id + "t", text: say("delete", { key: i.key }) }),
    h("p", { id: id + "w", text: say("delete_warn", { key: i.key }) }),
    btn,
    statusLine());
  let held = 0;
  const go = () => {
    if (box.p99Busy) return;
    box.p99Busy = true;
    status(box, say("sending"));
    pressing(btn, () => call("DELETE", "/issues/" + enc(i.key)).then(() => {
      if (o.keep) o.keep(i.key, null);
      o.refresh && o.refresh();
      list(S.list || defaultList());
    }, (e) => {
      box.p99Busy = false;
      status(box, problem(e));
    }));
  };
  const stop = () => {
    if (!held) return;
    clearTimeout(held);
    held = 0;
    btn.classList.remove("is-holding");
    if (!box.p99Busy) status(box, say("delete_hold"));
  };
  btn.addEventListener("pointerdown", (e) => {
    if (e.button || box.p99Busy) return;
    btn.classList.add("is-holding");
    held = setTimeout(() => { held = 0; btn.classList.remove("is-holding"); go(); }, 1200);
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach((n) => btn.addEventListener(n, stop));
  btn.addEventListener("contextmenu", (e) => e.preventDefault());
  btn.addEventListener("click", (e) => { if (!e.detail) go(); });
  return box;
}
function linkItems(t) {
  const links = (t.events || []).filter((ev) => ev.kind === "link" && ev.detail && typeof ev.detail.ref === "string").reverse();
  return links.length ? h("ul", { class: "p99-link-list" }, links.map((ev) => h("li", null,
    /^https?:\/\/\S+$/.test(ev.detail.ref) ? h("a", { href: ev.detail.ref, target: "_blank", rel: "noopener noreferrer", text: ev.detail.ref }) : appLink(ev.detail.ref) ? h("a", { href: ev.detail.ref, rel: "noopener noreferrer", text: appLabel(ev.detail.ref) }) : h("code", { text: ev.detail.ref }),
    ev.detail.note ? [" · ", ev.detail.note] : null,
    h("small", null, ghost(ev.actor) ? "" : [" · ", person(actorOf(ev) || "", ev.agent, ev.via)], " · ", h("time", { text: when(ev.at) }))))) : null;
}
function linkBox(i, t, bare) {
  const input = h("input", { name: "ref", maxlength: "200", autocomplete: "off", spellcheck: "false", placeholder: say("link_hint"), required: true });
  keepField(i, "ref", input);
  const form = h("form", { class: "p99-links", novalidate: true },
    h("h3", { text: say("links") }),
    bare ? null : linkItems(t),
    h("div", { class: "p99-link-add" }, h("label", { class: "p99-field" }, h("span", { text: say("link_label") }), input), h("button", { type: "submit", text: say("link_add") })),
    statusLine());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const ref = input.value.trim();
    if (!ref) return input.focus();
    if (form.p99Busy) return;
    form.p99Busy = true;
    status(form, say("sending"));
    pressing(form.querySelector("button[type=submit]"), () => call("POST", "/cards/" + enc(i.key) + "/links", JSON.stringify({ ref, note: null })).then(() => {
      form.p99Busy = false;
      drafts.put(draftId(i.key), { ref: undefined });
      input.value = "";
      status(form, "");
      if (form.contains(root.activeElement)) root.activeElement.blur();
      later(i.key, true);
    }, (e) => {
      form.p99Busy = false;
      status(form, problem(e));
    }));
  });
  return form;
}
function changed(form) {
  const out = {};
  Array.from(form.elements).forEach((f) => {
    if (!f.name || f.type === "submit" || f.type === "button" || f.type === "file") return;
    if (f.tagName === "SELECT") {
      const init = Array.from(f.options).find((x) => x.defaultSelected);
      if (f.value !== (init ? init.value : f.options[0] ? f.options[0].value : "")) out[f.name] = f.value;
    } else if (f.type === "checkbox") {
      if (f.checked !== f.defaultChecked) out[f.name] = f.checked;
    } else if (f.value !== f.defaultValue) out[f.name] = f.value.trim();
  });
  return out;
}

function put(key, it, form) {
  let q = "?name=" + enc(it.name.slice(0, 200)) + "&role=" + it.role;
  if (it.mark != null) q += "&mark=" + it.mark;
  if (it.comment != null) q += "&comment=" + enc(it.comment);
  if (it.held) q += "&for=" + it.held;
  const once = () => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("PUT", api("/issues/" + enc(key) + "/attachments/" + enc(it.uid) + q));
    const head = auth();
    for (const k in head) x.setRequestHeader(k, head[k]);
    x.setRequestHeader("Content-Type", fileType(it.blob, it.name));
    x.upload.onprogress = (e) => { if (e.lengthComputable) status(form, say("uploading", { name: it.name, pct: Math.round((e.loaded / e.total) * 100) })); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) {
        try { return resolve(JSON.parse(x.responseText)); } catch (z) { return resolve(null); }
      }
      let m = null;
      try { const d = JSON.parse(x.responseText); m = d.said || d.message; } catch (z) {}
      const e = new Error(m || say("upload_failed", { name: it.name }));
      e.status = x.status;
      reject(e);
    };
    x.onerror = () => reject(new Error(say("upload_failed", { name: it.name })));
    x.send(it.blob);
  });
  return retrying(once);
}
function uploadAll(key, items, form) {
  const failed = [];
  return items.reduce((p, it) => p.then(() => {
    if (it.done || it.dead) return;
    status(form, say("uploading", { name: it.name, pct: 0 }));
    if (!it.still && filmed({ type: fileType(it.blob, it.name) })) it.still = frameFrom(it);
    return put(key, it, form).then((a) => {
      it.done = true;
      if (a && a.frame === false && it.still) giveFrame(a, key, it.still);
    }, (e) => {
      if (!transient(e)) { it.dead = true; it.err = e; }
      failed.push(it);
    });
  }), Promise.resolve()).then(() => failed);
}
function refused(failed) {
  return failed.filter((x) => x.dead).map((x) => " " + refusal(x)).join("");
}
function refusal(x) {
  return daily(x.err) ? say("upload_refused", { name: x.name, why: x.err.message.replace(/\.$/, "") }) : say("upload_failed", { name: x.name });
}

function over(s, n) { return s.length > n && Array.from(s).length > n; }
function refuse(form, field, n) {
  status(form, say("too_long", { n: n.toLocaleString("en") }));
  field.focus();
}
function rgbOf(color) {
  const probe = h("i", { hidden: true });
  probe.style.color = color;
  if (!probe.style.color || !panel) return null;
  panel.append(probe);
  const c = getComputedStyle(probe).color;
  probe.remove();
  return /^rgb/.test(c) ? c : null;
}
function accent() {
  return (panel && getComputedStyle(panel).getPropertyValue("--p99-blue").trim()) || "#164fd0";
}
function legible() {
  o.host.style.removeProperty("--p99-on-accent");
  const t = me && me.theme;
  if (t && typeof t === "object" && "on-accent" in t) return;
  const c = rgbOf(accent());
  if (!c) return;
  const [r, g, b] = c.match(/[\d.]+/g).slice(0, 3).map((v) => {
    const x = (v * 0.8) / 255;
    return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  if (0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2) o.host.style.setProperty("--p99-on-accent", "#0c1a2b");
}

function cardFlow() {
  if (!edits()) return list(S.list || defaultList());
  const form = S.view === "card" && scroller.querySelector(".p99-new");
  if (form) return form.elements.title.focus();
  const d = (S.draft = { uid: uid(), files: [], key: null, uploads: null });
  S.view = "card";
  pointed(null);
  S.seq++;
  const f = newForm(d, drafts.get(draftId()));
  mount(f, f.elements.title);
}
function projectPick(form, project) {
  const sel = h("select", { name: "project", required: true });
  call("GET", "/projects").then((r) => {
    const want = o.project || project || "";
    const names = ((r && r.projects) || []).map((x) => x && x.name).filter((n) => typeof n === "string");
    sel.append(...names.map((n) => h("option", { value: n, selected: n === want, text: n })));
    if (!names.length) status(form, say("projects_none"));
  }, (e) => status(form, loadProblem(e)));
  return h("label", { class: "p99-field" }, h("span", { text: say("new_project") }), dropdown(sel));
}



function newForm(d, was) {
  const kinds = KINDS.filter((k) => !EDITOR_KINDS.has(k) || edits());
  const input = h("input", { type: "file", name: "files", multiple: true });
  const drop = h("div", { class: "p99-drop" }, h("label", null, clip(), h("span", { text: say("new_files_hint") }), input));
  const form = h("form", { class: "p99-view p99-new", "data-view": "card", novalidate: true },
    h("h2", { id: "p99-title", text: say("new_card") }),
    h("fieldset", { class: "p99-kinds" }, h("legend", { text: say("new_kind") }), kinds.map((k, i) =>
      h("label", { "data-kind": k }, h("input", { type: "radio", name: "kind", value: k, checked: was.kind ? k === was.kind : i === 0 }), drawn("kind-" + k, 16), h("span", { text: say("kind_" + k) })))),
    h("label", { class: "p99-field" }, h("span", { text: say("new_title_label") }), h("input", { name: "title", value: was.title || "", maxlength: "400", required: true, autocomplete: "off", placeholder: say("new_title_hint") })),
    h("label", { class: "p99-field" }, h("span", { text: say("new_body_label") }), sendKey(h("textarea", { name: "body", maxlength: "40000", rows: "5", text: was.body || "", placeholder: say("new_body_hint") }), "send")),
    h("section", { class: "p99-attach", "aria-label": say("new_files") }, drop, tileList("p99-file-list")),
    statusLine(),
    h("div", { class: "p99-actions" }, h("button", { type: "button", text: say("cancel"), onclick: () => close() }), h("button", { type: "submit", text: say("send") })));
  form.querySelector(".p99-kinds").before(projectPick(form, was.project));
  const id = draftId();
  const keep = () => {
    const title = form.elements.title.value, body = form.elements.body.value, files = d.files.map((f) => f.file);
    const some = title || body || files.length;
    if (S.draft === d && !d.key) drafts.put(id, some ? { title: title || undefined, body: body || undefined, files: files.length ? files : undefined, kind: (form.querySelector("input[name=kind]:checked") || {}).value, project: form.elements.project.value || was.project } : BLANK);
  };
  const add = takeFiles(form, drop, input, d.files, () => d.files.length, keep);
  if (was.files) add(was.files);
  form.addEventListener("input", keep);
  form.addEventListener("change", keep);
  form.addEventListener("submit", (e) => { e.preventDefault(); submitNew(form); });
  return form;
}

function submitNew(form) {
  const d = S.draft;
  if (!d || d.busy) return;
  const title = form.elements.title.value.trim();
  if (!title) {
    status(form, say("title_needed"));
    form.elements.title.focus();
    return;
  }
  if (over(title, 200)) return refuse(form, form.elements.title, 200);
  if (over(form.elements.body.value, 20000)) return refuse(form, form.elements.body, 20000);
  const project = form.elements.project.value;
  if (!project) return status(form, say("project_needed"));
  const send = form.querySelector("button[type=submit]");
  if (pressed(send)) return;
  const id = draftId();
  d.busy = true;
  status(form, say("sending"));
  const kind = form.querySelector("input[name=kind]:checked");
  const filed = d.key
    ? Promise.resolve({ key: d.key })
    : retrying(() => call("POST", "/cards", JSON.stringify({ client_uid: d.uid, project, kind: kind ? kind.value : "bug", title, body: form.elements.body.value }))).then((res) => ({ key: res.card.key }));
  pressing(send, () => filed.then((res) => {
    d.key = res.key;
    drafts.put(id, BLANK);
    status(form, say("filed", { key: res.key }));
    return Promise.resolve(d.uploads || (d.uploads = d.files.map((f) => ({ uid: f.uid, role: "file", name: f.file.name || "file", blob: f.file }))))
      .then((items) => uploadAll(res.key, items, form))
      .then((failed) => {
        d.busy = false;
        o.refresh && o.refresh();
        if (failed.length) {
          status(form, say("sent_partial", { key: res.key }) + refused(failed), failed.some((x) => !x.dead) ? () => submitNew(form) : null);
          return;
        }
        if (S.draft !== d) return;
        S.draft = null;
        if (S.view === "card") item(res.key);
      });
  }).catch((e) => {
    d.busy = false;
    status(form, problem(e), transient(e) ? () => submitNew(form) : null);
  }), d.files.length ? UPLOAD_LIMIT : undefined);
}

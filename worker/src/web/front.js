import look, { APP_DOWNLOAD, FOCUS_CSS, PROJECT_CSS, colourOf, forgetColours, syncColours, wordsOf } from "/_p99/look.js?v=__P99_VERSION__";
import { MOST_PROJECTS, PICTURE_BYTES, busy, desktopFirst, digits, drafts, cardFinder, isDesktopFirst, faceMenu, glints, figures, secret, wipe, flight, codeFontPref, fontPref, gear, h, liveTell, lookPref, overOf, pages, pressed, pressing, projectTint, seg, smart, square, tintOf as tintFor, withArchive } from "/_p99/sheet.js?v=__P99_VERSION__";
import { LONGER, LONG_INPUT, ask, askCode, checkCode, forgetAll, handleOf, hostOf, idOf, many, shelveSpaces, splitId, typedCode } from "/id/web/many.js?v=__P99_VERSION__";
import { openShelf, shelve } from "/_p99/shelf.js?v=__P99_VERSION__";
import { chipLetters, iconed, initialsOfName } from "/_p99/avatar.js?v=__P99_VERSION__";
import { tips } from "/_p99/tip.js?v=__P99_VERSION__";
tips(document);

const V = "__P99_VERSION__";
const SAID = look.words;
const DOOR_KEY = "p99:door";
const PLACES_KEY = "p99:door-places";
const RIBBON_KEY = "p99:ribbon";
const INSTALL = "https://pitomd.com/p99/install/";
const SORTS = ["manual", "activity"];
const HINTS = ["close", "help", "move", "search", "scroll", "copy"];
const SPACE_KEYS = [["s", "next space"], ["shift S", "previous space"], ["s a", "all spaces"], ["s s", "space picker"], ["s 1–9", "a space"]];
const BOARD = ":host{color-scheme:light;display:flex;flex-direction:column;min-height:0}.p99-auto{display:none!important}";
const ROUTE = /^\/([a-z0-9][a-z0-9-]{0,62})(?:\/([A-Za-z]{1,10}-\d{1,15}))?\/?$/;
const LINK = /^#p99=([\w-]+)/i;
const FRESH_MS = 120000;
const BACKS_MS = 240;
const FRESH_FOCUS_MS = 15000;
const FRESH_TICK_MS = 30000;
const FRESH_WAIT_MS = 12000;
const WORDS = {
  failed: "Something went wrong; try again.",
  offline: "You're offline; try again when you're back.",
  limited: "Too many tries. Wait a few minutes, then try again.",
  sign_in: "Sign in",
  mail_me: "Mail me a code",
  email: "E-mail",
  code: "Code",
  signin_note: "Enter your e-mail and P99 mails you a 6‑digit code.",
  code_note: "We mailed a 6‑digit code to {email}. It works once, for 10 minutes.",
  mails_capped: "Too many sign-in mails went out today. Try again tomorrow.",
  capped_note: "If a code still reached {email}, enter it here.",
  pick_title: "Your username",
  pick_note: "People see your name; your username is how they @mention you. P99 made this one for you: keep it or pick your own.",
  keep_name: "Keep",
  save_name: "Save",
  code_wrong: "That code is wrong or expired. Check the mail and try again.",
  other_email: "Use another e-mail",
  needs_email: "Enter your e-mail.",
  needs_code: "Enter the 6‑digit code from the mail.",
  ...LONGER,
  spaces: "Your spaces",
  spaces_note: "Signed in as {email}. Each space checks its own code the first time you open it.",
  spaces_none: "No space holds {email} yet. Ask the person who invited you for a P99 link.",
  open_board: "Open the board",
  joined: "Open",
  join: "Enter its code",
  invites: "Invitations",
  invites_note: "These spaces invited {email}. Check the address, then accept the ones you know: only then are they in your list.",
  invites_one: "A space invited you. See Invitations under your spaces.",
  invites_many: "{n} spaces invited you. See Invitations under your spaces.",
  invites_count: "Invitations ({n})",
  accept: "Accept",
  decline: "Decline",
  accept_name: "Accept {host}",
  decline_name: "Decline {host}",
  accepted: "{host} is in your list. It asks for the code it sent you.",
  declined: "Declined {host}.",
  left: "Left {host}.",
  old: "Older P99",
  old_title: "{name}",
  old_note: "This space runs an older P99; its owner runs p99 deploy.",
  join_title: "Open {name}",
  join_note: "Paste the P99 link you were sent, or its code. {name} checks it itself.",
  join_note_linked: "Paste the P99 link or the code that {host} sent you. {host} checks it itself.",
  join_code: "Code or link",
  join_totp: "Authenticator code",
  join_totp_note: "This code has an authenticator: enter the 6‑digit code your authenticator app shows for P99.",
  join_send: "Open {name}",
  code_refused: "That code doesn't open {name}: it's wrong, old or revoked. Ask whoever invited you for a new link.",
  totp_refused: "That authenticator code didn't work. Enter the one your app shows now.",
  signin_link: "Already set up on your computer? Enter your e-mail and P99 mails you a 6‑digit code.",
  link_elsewhere: "None of the spaces for {email} matches that link. Sign out and sign in with the e-mail it was sent to.",
  away_space: "That address names a space you can't reach, so here is the board without it.",
  away_project: "That address names a project you can't reach, so here is the board without it.",
  back: "Back",
  all_spaces: "All spaces",
  your_spaces: "Your spaces…",
  filter_space: "Filter by space",
  home: "The shared board",
  get_app: "Get the P99 app",
  open_app: "Open in the app",
  hide_ribbon: "Hide",
  settings: "Settings",
  sort_spaces: "Sort spaces",
  sort_projects: "Sort projects",
  sort_manual: "Manual",
  sort_activity: "Smart",
  drag_help: "Drag to set the order of your spaces.",
  unreachable: "unreachable",
  people: "People",
  cant_reach: "Can't reach {name} right now. P99 keeps trying.",
  sign_out: "Sign out",
  profile: "Profile",
  name: "Name",
  username: "Username",
  picture: "Picture",
  edit_picture: "Change your picture",
  choose_picture: "Choose a picture…",
  remove_picture: "Remove picture",
  save: "Save",
  profile_saved: "Profile saved. Your spaces show it within a minute.",
  picture_help: "PNG, JPEG or WebP, up to 256 KB. It's cropped square at 256 × 256.",
  picture_bad: "That file isn't a picture P99 can read; pick a PNG, JPEG or WebP.",
  picture_big: "That picture is over 256 KB even at 256 × 256; pick another.",
  picture_saved: "Picture saved. Your spaces show it within a minute.",
  picture_removed: "Picture removed.",
  name_saved: "Name saved. Your spaces show it within a minute.",
  username_saved: "Username saved. Your spaces show it within a minute.",
  taken: "That username is taken; try another.",
  bad_name: "A username is 3 to 30 letters, digits, dots, dashes or underscores.",
  bad_display: "A name is 1 to 80 characters.",
  new_card: "New card",
  new_where: "File a card in",
  none_to_file: "None of your spaces lets you file a card.",
  dropped: "{name} asks for its code again.",
  dismiss: "Dismiss",
  all_projects: SAID.all_projects,
  filter_project: SAID.filter_project,
  signins: "Signed in on",
  signins_note: "The devices signed in to the shared board with your e-mail. If you don't know one, end it, change the password of your mailbox, then ask the Owner of each space for a new P99 code.",
  signins_here: "This device",
  signins_when: "Signed in {at}, last used {seen}",
  signins_at: "Signed in {at}",
  signins_unnamed: "A device not used lately",
  signins_end: "End",
  signins_end_name: "End the sign-in on {device}",
  signins_others: "End all but this device",
  signins_ended: "Ended. That device has to sign in again.",
  order_auto_help: "Smart: recent activity first",
  order_manual_help: "Drag the boxes into your own order",
  open_one: "1 open",
  open_many: "{n} open",
};

const root = document.getElementById("app");
const S = { list: [], invites: [], declined: [], known: false, me: null, projs: [], sheetSpace: null, door: null, seq: 0, head: null, board: null, ctx: null, sheet: null, pick: null, path: null, boardMod: null, panel: null, css: null, avatar: null, mine: null, toast: null, fresh: { at: 0, tag: null, busy: false } };
const SORTED = { sort_spaces: "manual", sort_projects: "manual", space_order: [] };
S.prefs = { ...SORTED };
S.cards = cardFinder(reached);
const K = pages({
  S,
  version: V,
  board: BOARD,
  dismiss: WORDS.dismiss,
  project: () => S.projs.map(projectParam),
  home: () => (S.pick ? "/" + S.pick : "/"),
  keeps: (hash) => hash === "#spaces",
  card: onCard,
  shared: FOCUS_CSS + PROJECT_CSS,
  hints: () => {
    const rows = HINTS.filter((id) => look.keys[id]).map((id) => [look.keys[id][2], look.keys[id][1]]);
    rows.splice(2, 0, SPACE_KEYS[0]);
    rows.push(SPACE_KEYS[3]);
    return rows;
  },
});
const { here, go, boardModule, avatarModule, readView, tell, drawer, closeSheet } = K;
const M = many({
  dropped: (s) => {
    tell(say("dropped", { name: s.name }), true);
    if (S.board) reopen();
  },
  me: () => { if (S.ctx) S.ctx.me = M.mine(); },
  back: () => {
    if (S.backs) return;
    S.backs = setTimeout(() => {
      S.backs = 0;
      paintWhere();
      if (S.board) boardModule().then((m) => { M.again(); return m.reload(true); }, () => {});
    }, M.late() ? BACKS_MS : 0);
  },
});

const projectName = (p) => (typeof p === "string" ? p : p && p.name);

function projectParam(id) {
  if (id[0] === "?") return id.slice(1);
  return S.pick && id.startsWith(S.pick + "/") ? id.slice(S.pick.length + 1) : id;
}

function projectsFrom(params, handle) {
  const asked = params.getAll("project").map((v) => v.trim()).filter(Boolean);
  return [...new Set(asked.map((v) => projectFrom(v, handle)))].slice(0, MOST_PROJECTS);
}

function projectFrom(v, handle) {
  if (handle) return idOf(handle, v);
  const [space] = splitId(v);
  if (space && M.find(space)) return v;
  const named = M.joined().filter((s) => (s.projects || []).some((p) => projectName(p) === v));
  return named.length === 1 ? idOf(named[0].handle, v) : "?" + v;
}

function say(key, args) {
  const v = WORDS[key] || key;
  return v.replace(/\{([a-z]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

function read(name) {
  try { return localStorage.getItem(name); } catch (x) { return null; }
}
function write(name, value) {
  try {
    if (value == null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch (x) {}
}

function doorOf() {
  try {
    const d = JSON.parse(read(DOOR_KEY) || "null");
    return d && typeof d.token === "string" ? d : null;
  } catch (x) { return null; }
}

function problem(e) {
  if (!navigator.onLine) return say("offline");
  const over = overOf(e);
  if (over) return over;
  if (e && e.status === 429) return say("limited");
  return (e && e.status && e.message) || say("failed");
}

function calm(el, e) {
  const over = overOf(e) !== null;
  el.classList.toggle("app-pause", over);
  el.setAttribute("role", over ? "status" : "alert");
  return el;
}


function door(method, path, body) {
  return ask(path, method, body, S.door && S.door.token);
}

function invitesOf(list) {
  const out = [];
  for (const v of Array.isArray(list) ? list : []) {
    const handle = handleOf(v);
    const host = handle ? hostOf(v.url) : null;
    if (!host || M.find(handle) || out.some((x) => x.handle === handle)) continue;
    out.push({ handle, host, name: Array.from(typeof v.name === "string" ? v.name : "").slice(0, 64).join("").trim() });
  }
  return out;
}

function listed(d, fresh) {
  S.list = (d && Array.isArray(d.spaces) ? d.spaces : []).filter((s) => s && typeof s === "object");
  if (fresh) shelveSpaces(S.list);
  M.set(S.list, fresh);
  if (!fresh) return;
  S.known = true;
  S.invites = invitesOf(d && d.invites);
  S.declined = invitesOf(d && d.declined);
}

function listSign(list) {
  return JSON.stringify((Array.isArray(list) ? list : []).filter((s) => s && typeof s === "object").map((s) => [s.handle, s.name, s.url, s.slug, s.linked === true, typeof s.version === "string" ? s.version : null]));
}

function typing() {
  let at = document.activeElement;
  while (at && at.shadowRoot && at.shadowRoot.activeElement) at = at.shadowRoot.activeElement;
  return !!at && (at.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(at.tagName));
}

function pressingNow() {
  if (root.querySelector("[aria-busy=true]")) return true;
  const host = root.querySelector("p99-root");
  return !!(host && host.shadowRoot && host.shadowRoot.querySelector("[aria-busy=true]"));
}

function freshened(d) {
  const moved = listSign(d.spaces) !== listSign(S.list);
  const had = S.invites.map((v) => v.handle);
  const known = S.door.email;
  S.door.email = (typeof d.email === "string" && d.email) || S.door.email;
  if (S.door.email !== known) openShelf(S.door.email);
  listed(d, true);
  const now = S.invites.map((v) => v.handle);
  const more = now.some((x) => !had.includes(x));
  const screen = root.dataset.screen;
  if (moved) {
    colourSpaces();
    if (screen === "spaces") spacesScreen();
    else if (screen === "board" && S.pick && !(M.find(S.pick) && M.find(S.pick).token)) route();
    else if (screen === "board") reopen();
  } else if (screen === "spaces" && had.join() !== now.join()) spacesScreen();
  paintWhere();
  if (more) inviteHint();
}

function refresh(nudged) {
  const at = Date.now();
  if (!S.door || S.fresh.busy || document.visibilityState === "hidden" || at - S.fresh.at < (nudged ? FRESH_FOCUS_MS : FRESH_MS)) return null;
  if (typing() || pressingNow() || root.dataset.screen === "wait" || root.dataset.screen === "signin") return null;
  const token = S.door.token;
  const headers = { "X-P99-App": "1", Accept: "application/json", Authorization: "Bearer " + token };
  if (S.fresh.tag) headers["If-None-Match"] = S.fresh.tag;
  S.fresh.busy = true;
  S.fresh.at = at;
  let tag = null;
  return fetch("/id/api/spaces", { method: "GET", headers, credentials: "omit", cache: "no-store", signal: typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(FRESH_WAIT_MS) : undefined }).then((r) => {
    if (r.status === 304) return null;
    if (!r.ok) throw Object.assign(new Error("refused"), { status: r.status });
    tag = r.headers.get("etag");
    return r.json();
  }).then((d) => {
    S.fresh.busy = false;
    if (!d || typeof d !== "object" || !S.door || S.door.token !== token) return;
    S.fresh.tag = tag || null;
    if (typing() || pressingNow()) {
      S.fresh.tag = null;
      S.fresh.at = 0;
      return;
    }
    freshened(d);
  }, (e) => {
    S.fresh.busy = false;
    if (e && e.status === 401 && S.door && S.door.token === token) signedOut();
  });
}

function inviteHint() {
  const n = S.invites.length;
  if (n && (root.dataset.screen === "board" || root.dataset.screen === "join")) tell(say(n === 1 ? "invites_one" : "invites_many", { n }));
}

function answerInvite(v, how, button, error) {
  error.hidden = true;
  return pressing(button, () => door("POST", "/id/api/" + how, { handle: v.handle }).then((d) => {
    S.invites = S.invites.filter((x) => x.handle !== v.handle);
    if (how !== "accept") return null;
    const got = d && d.space && handleOf(d.space) === v.handle ? d.space : null;
    if (!got) return door("GET", "/id/api/spaces").then((r) => listed(r, true));
    listed({ spaces: S.list.filter((s) => s.handle !== v.handle).concat(got) }, false);
    shelveSpaces(S.list);
    return null;
  }).then(() => {
    colourSpaces();
    spacesScreen();
    tell(say(how === "accept" ? "accepted" : "declined", { host: v.host }));
  }, (e) => {
    error.textContent = problem(e);
    calm(error, e);
    error.hidden = false;
  }));
}

function leaveSpace(handle) {
  const s = M.find(handle);
  if (!s || !s.linked) return Promise.resolve(false);
  const host = s.host;
  return door("POST", "/id/api/decline", { handle }).then(() => (s.token ? ask(s.url + "app/signout", "POST", null, s.token).catch(() => null) : null)).then(() => door("GET", "/id/api/spaces").then((d) => listed(d, true), () => {
    listed({ spaces: S.list.filter((x) => handleOf(x) !== handle) }, false);
    shelveSpaces(S.list);
  })).then(() => {
    colourSpaces();
    if (S.pick === handle) {
      S.pick = null;
      S.projs = [];
      go("/", false);
    }
    if (!M.joined().length) spacesScreen();
    else {
      if (S.ctx) S.ctx.me = M.mine();
      paintWhere();
      if (S.board) boardModule().then((m) => m.reload(), () => {});
    }
    tell(say("left", { host }));
    return true;
  }, (e) => {
    tell(problem(e), true);
    return false;
  });
}

function invitesBox(email) {
  if (!S.invites.length) return null;
  const error = h("p", { class: "app-error", role: "alert", hidden: true });
  const rows = S.invites.map((v) => {
    const accept = h("button", { type: "button", class: "front-accept", "data-act": "accept", "aria-label": say("accept_name", { host: v.host }), text: say("accept") });
    const decline = h("button", { type: "button", class: "front-decline", "data-act": "decline", "aria-label": say("decline_name", { host: v.host }), text: say("decline") });
    accept.onclick = () => answerInvite(v, "accept", accept, error);
    decline.onclick = () => answerInvite(v, "decline", decline, error);
    return h("li", { class: "front-invite", "data-handle": v.handle },
      h("span", { class: "front-invite-at" }, h("b", { text: v.host }), v.name ? h("small", { text: v.name }) : null),
      h("span", { class: "front-invite-acts" }, decline, accept));
  });
  return h("section", { class: "front-invites", "aria-labelledby": "front-invites-title" },
    h("h2", { id: "front-invites-title", text: say("invites") }),
    h("p", { class: "app-note", text: say("invites_note", { email }) }),
    h("ul", { class: "front-invite-list" }, rows),
    error);
}

function lockup(cls) {
  return h("picture", {}, h("img", { class: cls, src: "/_p99/art/p99.svg?v=" + V, alt: "P99", width: 269.5, height: 124 }));
}

glints(document, ".app-mark,.app-me");

function installer() {
  const ua = navigator.userAgent;
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return INSTALL;
  const os = /Windows/i.test(ua) ? "windows-x86_64" : /Mac/i.test(ua) ? "macos-arm64" : /Linux|X11/i.test(ua) ? "linux-x86_64" : null;
  return os ? "https://pitomd.com/download/p99/" + os + "/installer" : INSTALL;
}

function appLink() {
  const m = ROUTE.exec(location.pathname);
  if (m && m[2]) return "p99://card/" + m[1] + "/" + m[2].toUpperCase();
  return m ? "p99://board?space=" + m[1] : "p99://board";
}

function ribbon() {
  const on = read(RIBBON_KEY) !== "off";
  document.documentElement.classList.toggle("has-ribbon", on);
  if (!on) {
    if (S.ribbon) S.ribbon.remove();
    S.ribbon = null;
    return;
  }
  if (!S.ribbon) {
    S.ribbon = h("div", { class: "front-ribbon", role: "region", "aria-label": "P99 app" },
      APP_DOWNLOAD ? h("a", { class: "front-ribbon-get", href: installer(), target: "_blank", rel: "noopener", text: say("get_app") }) : null,
      h("a", { class: "front-ribbon-open", text: say("open_app") }),
      h("button", { type: "button", class: "front-ribbon-x", title: say("hide_ribbon"), "aria-label": say("hide_ribbon"), onclick: () => { write(RIBBON_KEY, "off"); ribbon(); } }, h("span", { text: "×" })));
    document.body.prepend(S.ribbon);
  }
  S.ribbon.querySelector(".front-ribbon-open").href = appLink();
}

function head() {
  if (!S.head) {
    S.head = h("header", { class: "app-bar" },
      h("div", { class: "app-bar-in" },
        h("a", { class: "app-mark", href: "/", title: say("home"), "aria-label": say("home"), onclick: (e) => follow(e, "/") }, lockup("app-lockup")),
        h("button", { type: "button", class: "app-me front-me", title: say("settings"), "aria-label": say("settings"), onclick: (e) => follow(e, location.pathname + "?view=me") }, gear(), h("small", { class: "app-ver", text: "v" + V.split("-")[0] })),
        h("div", { class: "app-where" }, h("div", { class: "app-space" }))));
  }
  paintWhere();
  return S.head;
}

function spaceName() {
  const s = S.pick && M.find(S.pick);
  return s ? s.name : say("all_spaces");
}

function paintWhere() {
  const key = spaceName() + "|" + M.joined().map((s) => s.handle + ":" + (s.down || "")).join(",") + "|" + root.dataset.screen + "|" + S.invites.length;
  if (S.whereKey === key) return;
  S.whereKey = key;
  if (root.dataset.screen === "board" && S.bm) S.bm.repaint();
}

function colourSpaces() {
  const list = M.joined();
  return syncColours(S.prefs.space_colours || {}, list.map((s) => s.slug || s.handle), ((S.prefs.space_order || []).map((word) => list.find((s) => s.slug === word || s.handle === word)).find(Boolean) || {}).slug, list.map((s) => [s.handle, s.slug]), S.prefsRead && list.length > 0 && ((all) => door("PATCH", "/id/api/prefs", { space_colours: all }).then((d) => {
    if (d && d.prefs) S.prefs = { ...SORTED, ...d.prefs };
    if (colourSpaces()) repaint();
  })));
}

function loadPrefs() {
  return door("GET", "/id/api/prefs").then((d) => {
    if (!d || !d.prefs) return;
    S.prefs = { ...SORTED, ...d.prefs };
    S.prefsRead = true;
    shelve("~prefs", S.prefs);
    colourSpaces();
    paintBadges();
    paintWhere();
    repaint();
  }, () => {});
}

function savePrefs(change) {
  S.prefs = { ...S.prefs, ...change };
  paintWhere();
  repaint();
  return door("PATCH", "/id/api/prefs", change).then((d) => { if (d && d.prefs) S.prefs = { ...SORTED, ...d.prefs }; shelve("~prefs", S.prefs); }, (e) => tell(problem(e), true));
}

function spaceGroups(cards) {
  const order = S.prefs.space_order || [];
  const place = (s) => { const i = order.findIndex((word) => word === s.slug || word === s.handle); return i < 0 ? 1e6 + (s.at || 0) : i; };
  const manual = (a, b) => place(a) - place(b);
  const joined = M.joined().slice().sort(manual), rest = M.spaces.filter((s) => !s.token).sort(manual);
  if (S.prefs.sort_spaces !== "activity") return { ...smart(joined, false), rest };
  const last = new Map();
  for (const s of joined) for (const at of s.actives ? s.actives.values() : []) if (at > (last.get(s.handle) || "")) last.set(s.handle, at);
  for (const c of cards || (S.data && S.data.cards) || []) {
    const at = String(c.changed_at || "");
    if (at > (last.get(c.space) || "")) last.set(c.space, at);
  }
  const ranked = smart(joined.map((s) => ({ s, at: last.get(s.handle) || "", open: (spaceCounts(s) || [0, null])[1] })));
  return { front: ranked.front.map((x) => x.s), forgotten: ranked.forgotten.map((x) => x.s), rest };
}

function joinedInOrder() { const g = spaceGroups(); return g.front.concat(g.forgotten); }
function spacesInOrder(cards) { const g = spaceGroups(cards); return g.front.concat(g.forgotten, g.rest); }

function keepSpaces(handles) {
  const slugs = handles.map((x) => M.find(x)).filter(Boolean).map((s) => s.slug);
  return savePrefs({ space_order: slugs, sort_spaces: "manual" });
}

function sortRow(key) {
  return h("div", { class: "front-row", "data-pref": key }, h("span", { text: say(key) }),
    seg("app-seg front-seg", say(key), "data-sort", SORTS, S.prefs[key], (v) => say("sort_" + v), (v) => {
      savePrefs({ [key]: v });
    }));
}

const SIGNINS_MS = 30 * 1000;

function dayOf(iso) {
  const at = new Date(iso);
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

function signInsBox() {
  const list = h("ul", { class: "front-held-list" });
  const said = h("p", { class: "front-said", role: "status" });
  const others = h("button", { type: "button", class: "front-end", "data-others": "", hidden: true, text: say("signins_others") });
  const box = h("div", { class: "front-held" }, h("p", { class: "front-help", text: say("signins_note") }), list, h("div", { class: "front-held-foot" }, said, others));
  const tellHere = (text, bad) => {
    said.textContent = text;
    said.toggleAttribute("data-bad", !!bad);
  };
  const end = (button, body) => pressing(button, () => door("POST", "/id/api/signins/end", body).then(() => {
    tellHere(say("signins_ended"));
    return load();
  }, (e) => (e && e.status === 404 ? load() : tellHere(problem(e), true))));
  const row = (s) => {
    const device = typeof s.device === "string" && s.device ? s.device : say("signins_unnamed");
    const at = dayOf(s.at);
    const seen = s.seen_at ? dayOf(s.seen_at) : "";
    return h("li", { class: "front-held-row", "data-id": s.id },
      h("span", { class: "front-held-at" }, h("b", { text: device }), h("small", { text: seen ? say("signins_when", { at, seen }) : say("signins_at", { at }) })),
      s.current ? h("span", { class: "front-held-here", text: say("signins_here") })
        : h("button", { type: "button", class: "front-end", "aria-label": say("signins_end_name", { device }), text: say("signins_end"), onclick: (e) => end(e.currentTarget, { id: s.id }) }));
  };
  const load = () => {
    box.p99At = Date.now();
    return door("GET", "/id/api/signins").then((d) => {
      const rows = d && Array.isArray(d.signins) ? d.signins : [];
      list.replaceChildren(...rows.map(row));
      others.hidden = !rows.some((s) => s.current) || rows.length < 3;
    }, (e) => tellHere(problem(e), true));
  };
  others.addEventListener("click", () => end(others, { others: true }));
  box.p99Load = load;
  box.p99At = 0;
  return box;
}

const USERNAME = /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/;

function paintFace(face, p) {
  return avatarModule().then((m) => {
    if (!m) return;
    face.replaceChildren(m.initialsNode(m.initialsOf(p)));
    face.style.backgroundImage = m.marbleUrl(m.seedOf(p));
    if (!p.avatar || !S.door) return;
    return flight(fetch("/id/api/avatar", { headers: { "X-P99-App": "1", Authorization: "Bearer " + S.door.token }, credentials: "omit" })).then((r) => (r.ok ? r.blob() : null)).then((b) => {
      if (!b || !/^image\//.test(b.type)) return;
      if (face.dataset.url) URL.revokeObjectURL(face.dataset.url);
      face.dataset.url = URL.createObjectURL(b);
      face.style.backgroundImage = `url("${face.dataset.url}")`;
      face.textContent = "";
    });
  }).catch(() => {});
}

function spread(change) {
  for (const sp of M.joined()) if (sp.me) sp.me = Object.assign({}, sp.me, change);
  if (S.ctx) S.ctx.me = M.mine();
}

function profileBox() {
  const face = h("span", { class: "front-face" });
  const full = h("input", { name: "name", autocomplete: "name", maxlength: "80", required: true, disabled: true });
  const user = h("input", { name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", minlength: "3", maxlength: "30", required: true, disabled: true });
  const mail = h("p", { class: "front-mail", text: (S.door && S.door.email) || "" });
  const said = h("p", { class: "front-said", role: "status", "aria-live": "polite" });
  const save = h("button", { type: "submit", class: "front-save", text: say("save"), hidden: true });
  let me = S.me || null;
  const tell = (text, bad) => {
    said.textContent = text || "";
    said.toggleAttribute("data-bad", !!bad);
  };
  const changed = () => {
    const c = {};
    if (!me) return c;
    const name = full.value.trim(), username = user.value.trim().replace(/^@/, "").toLowerCase();
    if (name !== (me.name || "")) c.name = name;
    if (username !== (me.username || "")) c.username = username;
    return c;
  };
  const sync = () => { save.hidden = !Object.keys(changed()).length; };
  const paint = (p) => {
    const old = me || {};
    me = S.me = p;
    shelve("~me", p);
    for (const [f, was, now] of [[full, old.name || "", p.name || ""], [user, old.username || "", p.username || ""]]) if (f.value === was && was !== now) f.value = now;
    full.disabled = user.disabled = ctl.button.disabled = false;
    if (p.email) mail.textContent = p.email;
    paintFace(face, p);
    sync();
  };
  const take = (f) => pressing(ctl.button, () => square(f).catch(() => { throw Object.assign(new Error(say("picture_bad")), { mine: true }); }).then((b) => {
      if (b.size > PICTURE_BYTES) throw Object.assign(new Error(say("picture_big")), { mine: true });
      return ask("/id/api/avatar", "PUT", b, S.door && S.door.token, { "Content-Type": b.type });
    }).then((d) => {
      if (d && d.profile) paint(d.profile);
      tell(say("picture_saved"));
    }, (e) => {
      tell(e && e.mine ? e.message : problem(e), true);
    }));
  const drop = () => pressing(ctl.button, () => door("DELETE", "/id/api/avatar").then((d) => {
    if (d && d.profile) paint(d.profile);
    tell(say("picture_removed"));
  }, (e) => tell(problem(e), true)));
  const ctl = faceMenu({ face, cls: "front-face-ctl", has: () => !!(me && me.avatar), take, remove: drop, words: { edit: say("edit_picture"), choose: say("choose_picture"), remove: say("remove_picture"), note: say("picture_help") } });
  ctl.button.disabled = true;
  const send = () => {
    const c = changed();
    if (!Object.keys(c).length) return;
    if (c.name !== undefined && (!c.name || [...c.name].length > 80)) return tell(say("bad_display"), true);
    if (c.username !== undefined && !USERNAME.test(c.username)) return tell(say("bad_name"), true);
    const sent = [full.value, user.value];
    pressing(save, () => door("PATCH", "/id/api/profile", c).then((d) => {
      if (d && d.profile) {
        if (full.value === sent[0]) full.value = d.profile.name || "";
        if (user.value === sent[1]) user.value = d.profile.username || "";
        paint(d.profile);
      }
      spread(c);
      tell(say(c.name === undefined ? "username_saved" : c.username === undefined ? "name_saved" : "profile_saved"));
    }, (e) => {
      tell(e && e.status === 409 ? say("taken") : e && e.status === 400 ? (c.username !== undefined ? say("bad_name") : say("bad_display")) : problem(e), true);
    }))?.then(sync);
  };
  for (const f of [full, user]) {
    f.addEventListener("input", () => { sync(); if (said.hasAttribute("data-bad")) tell(""); });
    f.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); send(); } });
  }
  if (me) {
    full.value = me.name || "";
    user.value = me.username || "";
    paint(me);
  } else paintFace(face, { username: "", name: (S.door && S.door.email) || "" });
  door("GET", "/id/api/profile").then((d) => { if (d && d.profile && face.isConnected) paint(d.profile); }, (e) => tell(problem(e), true));
  return h("form", { class: "front-profile", "aria-label": say("profile"), novalidate: true, onsubmit: (e) => { e.preventDefault(); send(); } },
    ctl.el,
    h("div", { class: "front-who" },
      h("label", { class: "app-field" }, h("span", { text: say("name") }), full),
      h("label", { class: "app-field" }, h("span", { text: say("username") }), h("span", { class: "app-at" }, h("i", { "aria-hidden": "true", text: "@" }), user)),
      mail),
    said,
    h("div", { class: "front-saverow" }, save));
}

function mine() {
  const door = (S.door && S.door.email) || "";
  if (!S.mine || S.mine.dataset.door !== door) S.mine = profileBox();
  S.mine.dataset.door = door;
  if (!S.signins || S.signins.dataset.door !== door) S.signins = signInsBox();
  S.signins.dataset.door = door;
  if (Date.now() - S.signins.p99At > SIGNINS_MS) S.signins.p99Load();
  return { profile: S.mine, order: h("div", { class: "front-order" }, sortRow("sort_spaces"), sortRow("sort_projects")), more: S.signins, moreSaid: say("signins") };
}

function mount(screen, view, focus) {
  if (S.join && S.join !== view && S.join.isConnected) S.join.remove();
  wipe();
  if (screen !== "board") leaveBoard();
  if (screen !== "board" && screen !== "wait") K.warm();
  if (root.dataset.screen !== screen || root.querySelector(".app-wait")) view.classList.add("app-in");
  root.dataset.screen = screen;
  root.replaceChildren(...(screen === "signin" ? [view] : [head(), view]));
  paintWhere();
  ribbon();
  if (focus) focus.focus({ preventScroll: true });
}

function follow(e, path) {
  if (e && (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return;
  if (e) e.preventDefault();
  if (location.pathname + location.hash !== path) history.pushState(null, "", path);
  route();
}

function signIn() {
  S.seq++;
  leaveBoard();
  closeSheet();
  const field = h("input", { name: "email", type: "email", autocomplete: "username", inputmode: "email", required: true });
  const error = h("p", { class: "app-error", role: "alert", hidden: true });
  const send = h("button", { class: "app-primary", type: "submit", text: say("mail_me") });
  const form = h("form", { class: "app-card app-signin front-signin", id: "signin", novalidate: true },
    h("h1", { class: "app-brand" }, lockup("app-logo"), h("span", { text: say("sign_in") })),
    S.link ? desktopFirst() : null,
    h("p", { class: "app-note", text: say(S.link ? "signin_link" : "signin_note") }),
    h("label", { class: "app-field" }, h("span", { text: say("email") }), field),
    error,
    send);
  form.onsubmit = (e) => {
    e.preventDefault();
    const to = field.value.trim();
    if (!/^[^\s@]+@[^\s@]+$/.test(to)) {
      error.textContent = say("needs_email");
      error.hidden = false;
      return field.focus();
    }
    error.hidden = true;
    pressing(send, () => askCode(to).then((d) => codeStep(to, d), (err) => {
      error.textContent = problem(err);
      error.hidden = false;
    }));
  };
  mount("signin", form, field);
}

function codeStep(email, said, long = false) {
  const capped = said.capped === true;
  const field = h("input", long
    ? { name: "code", class: "front-long", ...LONG_INPUT }
    : { name: "code", autocomplete: "one-time-code", inputmode: "numeric", maxlength: "7", pattern: "[0-9 ]*", required: true });
  const error = h("p", { class: "app-error", role: "alert", hidden: true });
  const send = h("button", { class: "app-primary", type: "submit", text: say("sign_in") });
  const form = h("form", { class: "app-card app-signin front-signin", id: "signin", novalidate: true },
    h("h1", { class: "app-brand" }, lockup("app-logo"), h("span", { text: say("sign_in") })),
    capped ? h("p", { class: "app-error app-pause front-capped", role: "status", text: say("mails_capped") }) : null,
    h("p", { class: "app-note", text: say(long ? "long_note" : capped ? "capped_note" : "code_note", { email }) }),
    h("label", { class: "app-field" }, h("span", { text: say(long ? "long_code" : "code") }), field),
    error,
    send,
    long || said.longer === true ? h("button", { type: "button", class: "front-link front-longer", text: say(long ? "short_have" : "long_have"), onclick: () => codeStep(email, said, !long) }) : null,
    h("button", { type: "button", class: "front-link", text: say("other_email"), onclick: () => signIn() }));
  const boxes = long ? { clear() { field.value = ""; } } : digits(field, () => { if (!pressed(send)) form.requestSubmit(); });
  form.onsubmit = (e) => {
    e.preventDefault();
    if (pressed(send)) return;
    const code = typedCode(field.value, long);
    if (!code) {
      error.textContent = say(long ? "needs_long" : "needs_code");
      error.hidden = false;
      return field.focus();
    }
    error.hidden = true;
    pressing(send, () => checkCode(email, code).then((d) => {
      boxes.clear();
      S.door = { token: d.token, email: d.email || email };
      S.fresh = { at: Date.now(), tag: null, busy: false };
      write(DOOR_KEY, JSON.stringify(S.door));
      openShelf(S.door.email);
      listed(d, true);
      loadPrefs();
      return door("GET", "/id/api/profile").then((r) => (r && r.profile && r.profile.chosen === false ? nameStep(r.profile) : route()), () => route());
    }, (err) => {
      if (isDesktopFirst(err)) return firstOnDesktop(email);
      error.textContent = err && err.status === 401 ? say("code_wrong") : problem(err);
      error.hidden = false;
      field.value = "";
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }));
  };
  mount("signin", form, field);
}

function firstOnDesktop(email) {
  const back = h("button", { type: "button", class: "front-link", text: say("other_email"), onclick: () => signIn() });
  const form = h("div", { class: "app-card app-signin front-signin front-first", id: "signin" },
    h("h1", { class: "app-brand" }, lockup("app-logo"), h("span", { text: say("sign_in") })),
    desktopFirst(),
    back);
  mount("signin", form, back);
}

function nameStep(p) {
  const field = h("input", { name: "username", autocomplete: "username", autocapitalize: "none", spellcheck: "false", minlength: "3", maxlength: "30", required: true, value: p.username || "" });
  const error = h("p", { class: "app-error", role: "alert", hidden: true });
  const keep = h("button", { type: "button", class: "front-link front-keep", text: say("keep_name") });
  const save = h("button", { class: "app-primary", type: "submit", text: say("save_name") });
  const form = h("form", { class: "app-card app-signin front-signin front-name", id: "signin", novalidate: true },
    h("h1", { class: "app-brand" }, lockup("app-logo"), h("span", { text: say("pick_title") })),
    h("p", { class: "app-note", text: say("pick_note") }),
    h("label", { class: "app-field" }, h("span", { text: say("username") }), h("span", { class: "app-at" }, h("i", { "aria-hidden": "true", text: "@" }), field)),
    error,
    save,
    keep);
  const send = (name, by) => {
    if (pressed(save) || pressed(keep)) return;
    pressing(by, () => door("PATCH", "/id/api/profile", { username: name }).then((d) => {
      S.me = (d && d.profile) || S.me;
      spread({ username: name });
      route();
    }, (e) => {
      error.textContent = e && e.status === 409 ? say("taken") : e && e.status === 400 ? say("bad_name") : problem(e);
      error.hidden = false;
      field.setAttribute("aria-invalid", "true");
      field.focus();
    }));
  };
  keep.onclick = () => send(p.username, keep);
  form.onsubmit = (e) => {
    e.preventDefault();
    const name = field.value.trim().replace(/^@/, "").toLowerCase();
    if (!USERNAME.test(name)) {
      error.textContent = say("bad_name");
      error.hidden = false;
      return field.focus();
    }
    send(name, save);
  };
  mount("signin", form, field);
}

function projectColour(name, handle) {
  const s = M.find(handle);
  const n = s && s.tints ? s.tints.get(name) : undefined;
  return n === undefined ? tintFor(name, look.projects) : projectTint(n, look.projects);
}

function tintOf(s) {
  return colourOf(s.slug || s.handle);
}

function badgeOf(s) {
  const e = h("i", { class: "front-badge", "aria-hidden": "true" }, chipLetters(initialsOfName(s.name || s.handle)));
  e.style.background = tintOf(s);
  e.style.borderRadius = Math.round(look.sizes.space_corner * 1000) / 10 + "%";
  return iconed(e, s.icon, (path) => M.blob(s, path));
}

function paintBadges() {
  for (const e of root.querySelectorAll("[data-handle] .front-badge")) {
    const s = M.find(e.closest("[data-handle]").dataset.handle);
    if (s) e.style.background = tintOf(s);
  }
}

function spacesScreen() {
  const list = M.spaces;
  const email = (S.door && S.door.email) || "";
  const rows = list.map((s) => {
    const badge = badgeOf(s);
    return h("li", null, h("a", { class: "front-space", href: "/" + s.handle, "data-handle": s.handle, "data-joined": s.token ? "" : null, "data-old": s.old ? "" : null, onclick: (e) => follow(e, "/" + s.handle) },
      badge,
      h("span", { class: "front-space-name" }, h("b", { text: s.name }), h("small", { text: s.host })),
      h("span", { class: "front-space-state", text: say(s.old ? "old" : s.token ? "joined" : "join") })));
  });
  const joined = M.joined().length > 0;
  const card = h("section", { class: "app-card front-spaces", "aria-labelledby": "front-spaces-title" },
    h("h1", { id: "front-spaces-title", text: say("spaces") }),
    h("p", { class: "app-note", text: say(list.length || S.invites.length ? "spaces_note" : "spaces_none", { email }) }),
    invitesBox(email),
    list.length ? h("ul", { class: "front-list" }, rows) : null,
    joined ? h("div", { class: "app-actions" }, h("a", { class: "app-primary front-go", href: "/", text: say("open_board"), onclick: (e) => follow(e, "/") })) : null);
  mount("spaces", h("div", { class: "app-screen app-narrow" }, card), card.querySelector("a.front-space") || card.querySelector("a"));
}

function oldScreen(s) {
  const badge = badgeOf(s);
  const back = h("a", { class: "front-link", href: "#spaces", text: say("back") });
  const card = h("section", { class: "app-card front-join front-old", "data-handle": s.handle },
    h("h1", { class: "front-join-title" }, badge, h("span", { text: say("old_title", { name: s.name }) })),
    h("p", { class: "front-join-at", text: s.host }),
    h("p", { class: "app-note", role: "status", text: say("old_note") }),
    h("div", { class: "app-actions" }, back));
  mount("old", h("div", { class: "app-screen app-narrow" }, card), back);
}

function joinScreen(s, given) {
  if (S.join && !given && S.join.dataset.handle === s.handle) {
    if (S.join.isConnected) return;
    return mount("join", S.join, S.join.querySelector("input[name=code]"));
  }
  dropJoin();
  const code = h("input", { name: "code", type: "password", autocomplete: "current-password", autocapitalize: "off", spellcheck: "false", required: true });
  const hidden = secret(code, "code");
  if (given) code.value = given;
  const totp = h("input", { name: "totp", autocomplete: "one-time-code", inputmode: "numeric", maxlength: "7", pattern: "[0-9 ]*" });
  const second = h("label", { class: "app-field front-totp", hidden: true }, h("span", { text: say("join_totp") }), totp);
  const note = h("p", { class: "app-note front-totp-note", hidden: true, text: say("join_totp_note") });
  const error = h("p", { class: "app-error", role: "alert", hidden: true });
  const send = h("button", { class: "app-primary", type: "submit", text: say("join_send", { name: s.name }) });
  const badge = badgeOf(s);
  const form = h("form", { class: "app-card front-join", novalidate: true, "data-handle": s.handle },
    h("h1", { class: "front-join-title" }, badge, h("span", { text: say("join_title", { name: s.name }) })),
    h("p", { class: "front-join-at", text: s.host }),
    h("p", { class: "app-note", text: say(s.linked ? "join_note_linked" : "join_note", { name: s.name, host: s.host }) }),
    h("label", { class: "app-field" }, h("span", { text: say("join_code") }), hidden),
    note,
    second,
    error,
    h("div", { class: "app-actions" }, h("a", { class: "front-link", href: "#spaces", text: say("back"), onclick: dropJoin }), send));
  const boxes = digits(totp, () => { if (!pressed(send) && code.value.trim()) form.requestSubmit(); });
  form.onsubmit = (e) => {
    e.preventDefault();
    if (pressed(send)) return;
    if (!code.value.trim()) return code.focus();
    error.hidden = true;
    const typed = code.value;
    hidden.hide();
    pressing(send, () => M.join(M.find(s.handle) || s, typed, second.hidden ? "" : totp.value).then(() => { hidden.forget(); boxes.clear(); dropJoin(); return M.me(s).catch(() => null); }).then(() => route(), (err) => {
      if (isDesktopFirst(err)) {
        if (!form.querySelector(".app-desktop-first")) error.before(desktopFirst());
        error.hidden = true;
        hidden.forget();
        return;
      }
      if (err && err.status === 401 && /authenticator/i.test(err.message || "") && second.hidden) {
        second.hidden = false;
        note.hidden = false;
        return totp.focus();
      }
      const refused = err && (err.status === 401 || err.status === 400);
      error.textContent = refused ? say(second.hidden ? "code_refused" : "totp_refused", { name: s.name }) : problem(err);
      calm(error, err);
      error.hidden = false;
      hidden.forget();
      if (!second.hidden && refused) totp.setAttribute("aria-invalid", "true");
      boxes.clear();
      code.focus();
    }));
  };
  const view = h("div", { class: "app-screen app-narrow", "data-handle": s.handle }, form);
  mount("join", view, code);
  S.join = view;
  if (given) form.requestSubmit();
}

function dropJoin() {
  if (!S.join) return;
  for (const b of S.join.querySelectorAll(".app-secret")) b.forget();
  for (const b of S.join.querySelectorAll(".app-digits")) b.clear();
  S.join = null;
}

function intake() {
  const got = LINK.exec(location.hash);
  if (!got) return;
  history.replaceState(history.state, "", location.pathname + location.search);
  const m = ROUTE.exec(location.pathname);
  if (m && !m[2] && !/^[a-z]+-\d+$/i.test(got[1])) S.link = { handle: m[1], code: got[1] };
}

function relinked(s, code) {
  waiting();
  M.me(s).then(() => board(s.handle, null), () => (s.token ? board(s.handle, null) : joinScreen(s, code)));
}

function waiting(screen) {
  mount(screen || "wait", h("div", { class: "app-wait", role: "status", "aria-busy": "true", "aria-label": "Loading…" }));
}

function retry() { return S.door && !S.known ? location.reload() : route(); }

function failed(e) {
  busy(false);
  const again = h("button", { type: "button", class: "app-primary", text: "Try again", onclick: retry });
  mount("problem", h("div", { class: "app-screen app-narrow" }, h("section", { class: "app-card app-problem" },
    calm(h("p", { class: "app-error", role: "alert", text: problem(e) }), e),
    h("div", { class: "app-actions" }, again))), again);
}

function orderNow() { return S.prefs.sort_projects === "activity" ? "auto" : "manual"; }

function places() {
  try {
    const v = JSON.parse(read(PLACES_KEY) || "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string") : [];
  } catch (x) { return []; }
}

function projectList(cards) {
  const last = new Map();
  const shown = cards || (S.data && S.data.cards) || [];
  const open = figures(shown, { lane: (c) => c.status || null, closed: (c) => c.status === "done", chip: (c) => (c.project ? idOf(c.space, c.project) : null) }).chips;
  for (const c of shown) {
    if (!c.project) continue;
    const id = idOf(c.space, c.project);
    const at = String(c.changed_at || "");
    if (at > (last.get(id) || "")) last.set(id, at);
  }
  const all = [];
  for (const s of joinedInOrder().filter((x) => !S.pick || x.handle === S.pick)) {
    for (const p of s.projects || []) {
      const name = projectName(p);
      if (typeof name === "string" && name) all.push({ s, name, id: idOf(s.handle, name) });
    }
  }
  const names = all.map((p) => p.name);
  const kept = places();
  const list = all.map((p, i) => ({
    ...p,
    i: kept.includes(p.id) ? kept.indexOf(p.id) : kept.length + i,
    label: names.indexOf(p.name) !== names.lastIndexOf(p.name) ? p.name + " · " + p.s.name : p.name,
    open: open.get(p.id) || 0,
    at: latest(last.get(p.id), p.s.actives && p.s.actives.get(p.name)),
    archived: !!(p.s.archived && p.s.archived.has(p.name)),
  }));
  list.sort((a, b) => a.i - b.i);
  return withArchive(list, orderNow() === "auto");
}

function latest(a, b) {
  const x = a || "", y = b || "";
  return x > y ? x : y;
}

function projectsInOrder(cards) {
  const g = projectList(cards);
  return g.front.concat(g.forgotten, g.archived);
}

function projectsNow(list) {
  const all = S.projs.length ? list || projectsInOrder() : [];
  return S.projs.map((id) => all.find((p) => p.id === id)).filter(Boolean);
}

function stripOf(cards) {
  if (S.prefs.sort_spaces === "activity" && cards) boardModule().then((m) => m.pickerOrder(() => { const g = spaceGroups(cards); return [g.front.concat(g.forgotten, g.rest).map((s) => s.handle), g.forgotten.map((s) => s.handle)]; }), () => {});
  const groups = projectList(cards);
  const list = projectsInOrder(cards);
  if (!list.length) return null;
  const grouped = !S.pick && M.joined().length > 1;
  const order = joinedInOrder().map((s) => s.handle);
  const bySpace = (a) => grouped ? a.map((p, i) => [p, i]).sort((x, y) => order.indexOf(x[0].s.handle) - order.indexOf(y[0].s.handle) || x[1] - y[1]).map((x) => x[0]) : a;
  const chip = (p) => ({ name: p.id, label: p.label, short: p.name, open: p.open, tint: p.name, space: p.s.handle, group: p.s.name });
  return {
    grouped,
    few: list.length < 2,
    auto: orderNow() === "auto",
    help: say("order_" + orderNow() + "_help"),
    title: say("filter_project"),
    all: say("all_projects"),
    now: projectsNow(list).map((p) => p.id),
    list: bySpace(groups.front).map(chip),
    forgotten: bySpace(groups.forgotten).map(chip),
    archived: bySpace(groups.archived).map(chip),
    open: (k) => say(k === 1 ? "open_one" : "open_many", { n: k }),
    tip: (id) => { const p = list.find((x) => x.id === id); return p ? p.s.name : ""; },
    pick: (ids) => pickProjects(ids),
    move: keepOrder,
  };
}

function repaint() {
  return S.board ? boardModule().then((m) => m.repaint(), () => {}) : Promise.resolve();
}

function addProject(name, handle) {
  const joined = M.joined();
  const s = handle ? M.find(handle) : S.pick ? M.find(S.pick) : joined.length === 1 ? joined[0] : null;
  if (!s || !s.token) return Promise.reject(new Error(say("cant_reach", { name: (s && s.name) || handle || S.pick || "" })));
  return M.call(s, "POST", "/projects", JSON.stringify({ name }), "application/json").then((r) => {
    const made = (r && r.project && r.project.name) || name;
    return boardModule().then((m) => m.reload()).then(() => {
      pickProjects([idOf(s.handle, made)]);
      return made;
    });
  });
}

function pickProjects(ids) {
  if (S.projs.join("\n") === ids.join("\n")) return;
  S.projs = ids;
  go(location.pathname, true, undefined, null);
  repaint();
}

function checkProject() {
  if (!S.projs.length) return;
  const list = projectsInOrder();
  const found = S.projs.map((id) => {
    const named = list.filter((p) => (id[0] === "?" ? p.name === id.slice(1) : p.id === id));
    return named.length === 1 ? named[0].id : null;
  });
  const next = [...new Set(found.filter(Boolean))];
  if (next.join("\n") === S.projs.join("\n")) return;
  S.projs = next;
  go(location.pathname, false);
  if (!found.includes(null)) return;
  tell(say("away_project"), true);
  repaint();
}

function keepOrder(ids) {
  write(PLACES_KEY, JSON.stringify(ids));
  const list = projectsInOrder();
  for (const s of M.joined()) {
    const mine = ids.filter((id) => id.startsWith(s.handle + "/")).map((id) => id.slice(s.handle.length + 1));
    if (!mine.length) continue;
    const rest = (s.projects || []).filter((n) => !mine.includes(n));
    s.projects = mine.concat(rest);
    M.call(s, "PUT", "/project-order", { projects: mine }).catch((e) => { if (!(e && e.status === 401)) tell(problem(e), true); });
  }
  if (list.length) repaint();
  return Promise.resolve();
}

function projectHeld(id) {
  const [space, name] = splitId(id);
  const s = space && M.find(space);
  return !!(s && s.token && (!S.pick || s.handle === S.pick) && (s.projects || []).some((p) => projectName(p) === name));
}

function kept(x) {
  if (S.pick && x.space !== S.pick) return false;
  if (S.projs.includes(idOf(x.space, x.project))) return true;
  if (S.projs.some(projectHeld)) return false;
  const s = x.project && M.find(x.space);
  return !(s && s.archived && s.archived.has(x.project));
}

function narrow(e, handle) {
  if (e) e.preventDefault();
  S.pick = handle;
  if (handle) S.projs = S.projs.filter((id) => id.startsWith(handle + "/"));
  go(handle ? "/" + handle : "/", true, undefined, null);
  paintWhere();
  busy(true);
  repaint().then(() => busy(false));
}

function board(handle, key) {
  const seq = ++S.seq;
  const was = S.pick;
  const projs = S.projs.join("\n");
  S.pick = handle;
  S.projs = projectsFrom(new URLSearchParams(location.search), handle);
  if (root.dataset.screen === "board" && S.board && S.board.isConnected) {
    paintWhere();
    const at = history.state && history.state.scroll;
    readView().then((m) => {
      if (was !== handle || projs !== S.projs.join("\n")) {
        busy(true);
        repaint().then(() => { busy(false); if (m) m.scroll(at); });
      } else if (m) m.scroll(at);
    }, () => {});
    if (key) openItem(idOf(handle, key));
    else closeSheet();
    return;
  }
  waiting("board");
  if (!M.joined().some((s) => s.copy || (s.kept && s.kept.size))) K.cold(K.viewAsked());
  busy(true);
  boardModule().catch(() => {});
  const each = M.joined().map((s) => M.me(s).catch(() => null));
  const asked = Promise.all(each);
  asked.then(() => { if (S.ctx) S.ctx.me = M.mine(); });
  Promise.race([asked, Promise.any(each.map((p) => p.then((m) => m || Promise.reject()))).catch(() => null)]).then(() => {
    if (seq !== S.seq) return;
    if (!M.joined().length) return busy(false), spacesScreen();
    drawBoard();
    if (key) openItem(idOf(handle, key));
  }, (e) => { if (seq === S.seq) failed(e); });
}

function picked(away, fresh) {
  return (S.pick && Array.isArray(away) && away.find((x) => x.space === S.pick && !(fresh && x.kept))) || null;
}

function ofSpace(handle, method, path, data) {
  const s = M.find(handle);
  return s && s.token ? M.call(s, method, path, data == null ? undefined : JSON.stringify(data)) : Promise.reject(new Error(say("cant_reach", { name: handle })));
}

function drawBoard() {
  K.showBoard("app-board front-host", (el) => mount("board", h("div", { class: "app-screen app-wide" }, el)), {
    call: (method, path, body) => M.boardCall(method, path, body).then((d) => {
      if (method !== "GET" || !d || !Array.isArray(d.cards)) return d;
      S.data = d;
      paintWhere();
      if (!d.cold && !(d.pending || []).length) checkProject();
      const lost = picked(d.away, true);
      return lost ? Object.assign({}, d, { down: say("cant_reach", { name: lost.name }) }) : d;
    }, (e) => {
      const lost = picked(e && e.away);
      throw lost ? Object.assign(new Error(say("cant_reach", { name: lost.name })), { status: 503 }) : e;
    }),
    seek: (path, stop) => {
      const whose = S.door;
      return M.seek(path.split("?")[1] || "", stop).then((d) => { if (whose === S.door) shelve("~sought", { path, d }); return d; });
    },
    sought: (path) => (S.sought && S.sought.path === path && S.sought.d ? S.sought.d : null),
    folks: () => M.folk || null,
    me: M.mine(),
    query: () => "",
    keep: kept,
    cardId: (k) => (S.sheetSpace ? idOf(S.sheetSpace, k) : k),
    item: (id, from) => openItem(id, from),
    ahead: (id) => {
      const [handle, key] = splitId(id);
      const s = M.find(handle);
      if (s && s.token && key) K.ahead(id, () => M.call(s, "GET", "/issues/" + encodeURIComponent(key)));
    },
    add: (from) => newCard(from),
    strip: stripOf,
    projectTint: projectColour,
    projectIcon: (name, handle) => { const s = M.find(handle); return (s && s.icons && s.icons.get(name)) || null; },
    spaceIcon: (handle) => (M.find(handle) || {}).icon || null,
    phone: () => ({ space: spaceName(), project: projectsNow().map((p) => p.label).join(", "), switchable: true, homeTitle: say("home"), spaceTitle: say("filter_space"), settingsTitle: say("settings") }),
    gear,
    blob: (path, p) => M.blob(M.from(p), path),
    version: "v" + V.split("-")[0],
    projects: () => boardModule().then((m) => m.projects(), () => {}),
    spaces: pickSpace,
    order: keepSpaces,
    pick: pickSpace,
    only: (handle) => narrow(null, handle || null),
    next: () => stepSpace(1),
    prev: () => stepSpace(-1),
    jump: jumpSpace,
    spaceKeys: SPACE_KEYS,
    mine,
    every: () => (projectsNow().length ? pickProjects([]) : narrow(null, null)),
    addProject,
    live: liveTell,
    look: lookPref,
    font: fontPref,
    codeFont: codeFontPref,
    where: () => ({ pick: S.pick || null, invites: S.invites.length, spaces: spacesInOrder().map((s) => ({ handle: s.handle, slug: s.slug, name: s.name, joined: !!s.token, down: s.down || null, role: (s.me && s.me.role) || null, roles: (s.me && s.me.roles) || null, whole: !(s.me && s.me.whole === false), linked: s.linked === true, host: s.host })) }),
    leave: leaveSpace,
    connections: {
      spaces: () => spacesInOrder().filter((s) => s.token).map((s) => ({ handle: s.handle, name: s.name })),
      read: (handle) => ofSpace(handle, "GET", "/connections"),
      end: (handle, id) => ofSpace(handle, "POST", "/connections/" + id + "/end"),
      shared: {
        read: () => door("GET", "/id/api/connections"),
        end: (id) => door("POST", "/id/api/connections/" + id + "/end", {}),
        add: (id, handle, client) => ofSpace(handle, "POST", "/connections/grant", { client }).then((d) => door("POST", "/id/api/connections/" + id + "/spaces", { space: handle, grant: d.grant })),
        remove: (id, handle) => door("POST", "/id/api/connections/" + id + "/spaces/" + encodeURIComponent(handle) + "/end", {}),
      },
    },
    spaceTint: (handle) => { const s = M.find(handle); return s ? tintOf(s) : null; },
    team: ofSpace,
    profile: () => (S.me ? Object.assign({ space: (M.joined()[0] || {}).handle }, S.me) : null),
    signOut,
    app: () => ({ open: appLink(), get: installer() }),
    listen: (to) => M.listen({ event: (ev) => { if (ev.type === "people") M.folk = null; to.event(ev); }, state: to.state, back: to.back, version: to.version }),
  }).catch(failed);
}

function reopen() {
  if (!S.board || !S.ctx) return;
  S.ctx.me = M.mine();
  if (!M.joined().length) return spacesScreen();
  boardModule().then((m) => m.open(S.ctx), () => {});
}

function leaveBoard() {
  S.data = null;
  K.leaveBoard();
}

function spaceCounts(s) {
  const d = s.token && s.copy && s.copy.d;
  if (!d || !Array.isArray(d.cards)) return null;
  let wait = 0, open = 0;
  for (const c of d.cards) {
    if (c.status === "done") continue;
    open++;
    if (c.status === "validating") wait++;
  }
  return [wait, open];
}

function pickSpace(anchor) {
  if (root.dataset.screen !== "board") return;
  const g = spaceGroups();
  const list = g.front.concat(g.forgotten, g.rest);
  const gone = new Set(g.forgotten);
  const counts = new Map(list.map((s) => [s, spaceCounts(s)]));
  const sum = M.joined().some((s) => !counts.get(s) && !s.down) ? null : [0, 0];
  if (sum) for (const n of counts.values()) if (n) { sum[0] += n[0]; sum[1] += n[1]; }
  boardModule().then((m) => m.picker({
    title: say("filter_space"),
    centre: true,
    anchor: anchor instanceof Element ? anchor : null,
    cursor: Math.max(0, list.findIndex((s) => s.handle === S.pick) + 1),
    foot: ["a " + SPACE_KEYS[2][1], "1–9 " + SPACE_KEYS[4][1]],
    help: say("drag_help"),
    move: list.length > 1 ? keepSpaces : null,
    entries: [{ value: "", label: say("all_spaces"), current: !S.pick, key: "a", counts: sum, spot: "" }].concat(list.map((s, i) => ({ value: s.handle, label: s.name, counts: counts.get(s), spot: s.slug || s.handle, current: S.pick === s.handle, key: i < 9 ? String(i + 1) : "", quiet: s.token ? "" : say(s.old ? "old" : "join"), note: s.token && s.down ? say("unreachable") : "", why: s.token && s.down ? s.down : "", joined: !!s.token, movable: true, forgot: gone.has(s) }))),
    pick: (entry) => (entry.value && !entry.joined ? follow(null, "/" + entry.value) : narrow(null, entry.value || null)),
    actions: (M.joined().length ? [{ id: "people", label: say("people"), icon: "people", run: () => m.people(S.pick || null) }] : []).concat(S.invites.length ? [{ id: "invites", label: say("invites_count", { n: S.invites.length }), icon: "plus", run: () => follow(null, "/#spaces") }] : []),
  }));
}

function stepSpace(by) {
  const ring = joinedInOrder().map((s) => s.handle).concat(null);
  narrow(null, ring[(ring.indexOf(S.pick || null) + by + ring.length) % ring.length]);
}

function jumpSpace(n) {
  if (!n) return narrow(null, null);
  const s = spacesInOrder()[n - 1];
  if (s) return s.token ? narrow(null, s.handle) : follow(null, "/" + s.handle);
}

function newCard(from) {
  const need = joinedInOrder().filter((s) => !s.down && (!s.me || !s.projects));
  if (!need.length) return pickNew(from);
  const ready = Promise.all(need.map((s) => Promise.all([M.me(s).catch(() => null), M.landed(s)])));
  Promise.race([ready, new Promise((ok) => setTimeout(ok, 3000))]).then(() => pickNew(from));
}

function pickNew(from) {
  const entries = [];
  for (const s of joinedInOrder()) {
    if (!s.me || s.me.role === "viewer") continue;
    const names = (s.projects || []).map(projectName).filter((n) => typeof n === "string" && n);
    names.forEach((p, i) => entries.push({ heading: i === 0 ? s.name : null, value: idOf(s.handle, p), label: p, note: s.name, s, project: p }));
  }
  if (!entries.length) return tell(say("none_to_file"), true);
  if (entries.length === 1) return openItem(null, from, entries[0]);
  const chosen = entries.findIndex((x) => x.value === S.projs[0]);
  const first = chosen >= 0 ? chosen : S.pick ? Math.max(0, entries.findIndex((x) => x.s.handle === S.pick)) : 0;
  boardModule().then((m) => m.picker({ title: say("new_where"), cursor: first, search: true, entries, pick: (entry) => openItem(null, from, entry) }));
}

function openItem(id, from, pick) {
  const [handle, key] = id ? splitId(id) : [pick.s.handle, null];
  const s = M.find(handle);
  if (!s) return;
  if (!s.token) {
    history.pushState(null, "", "/" + handle + (key ? "/" + key : ""));
    return route();
  }
  S.sheetSpace = handle;
  K.card("app-sheet front-host", key, (k) => showKey(handle, k), M.me(s).catch(() => s.me || null).then((me) => ({
    space: "*",
    base: s.url,
    token: s.token,
    me: me || undefined,
    title: s.name,
    view: key ? "item" : "card",
    key,
    from,
    row: key && from && from.p99Row ? from.p99Row : null,
    early: key ? K.taken(id) : null,
    kept: (k) => M.cardKept(s, k),
    keep: (k, t) => M.keepCard(s, k, t),
    project: pick ? pick.project : null,
    fields: Object.assign({ space: s.name, spaceKey: s.slug || s.handle, tint: wordsOf, projectTint: (name) => projectColour(name, s.handle) }, SAID),
    link: (k) => location.origin + "/" + handle + "/" + k,
    cards: { now: (w) => nearby(S.cards.now(handle, w), handle), find: (list) => S.cards.find(handle, list), visit },
    gone: () => {
      S.sheet.open = false;
      drawer(false);
      M.drop(s);
      history.replaceState(null, "", "/" + handle + (key ? "/" + key : ""));
      route();
    },
  })), (e) => tell(problem(e), true));
  const row = (from && from.p99Row) || ((S.data && S.data.cards) || []).find((c) => c.space === handle && c.key === key);
}

function nearby(found, handle) {
  return found && Object.assign(found, { home: found.space === handle });
}

function reached() {
  return M.joined().map((s) => ({
    handle: s.handle,
    names: [s.handle, s.slug],
    held: (key) => ((S.data && S.data.cards) || []).find((c) => c.space === s.handle && c.key === key),
    ask: (keys) => M.call(s, "GET", "/known?keys=" + keys.join(",")),
    url: (key) => location.origin + "/" + s.handle + "/" + key,
    at: (url, space) => (new URL(url).origin === location.origin ? space === s.handle : new URL(url).origin === s.origin && !space),
  }));
}

function visit(found) {
  K.further("/" + found.space + "/" + found.key);
  openItem(idOf(found.space, found.key));
}

function onCard() {
  const m = ROUTE.exec(location.pathname);
  return !!(m && m[2]);
}

function showKey(handle, key) {
  const path = "/" + handle + (key ? "/" + key : "");
  if (location.pathname === path) return;
  if (history.state && history.state.p99new) go(path, false, { p99back: 1 });
  else if (onCard()) go(path, false);
  else go(path, true, { p99back: 1 });
  ribbon();
}

function signedOut() {
  forgetAll();
  for (const s of M.spaces) { M.hang(s); s.token = null; s.me = null; }
  M.folk = null;
  S.cards = cardFinder(reached);
  S.door = null;
  S.me = null;
  S.mine = null;
  S.link = null;
  S.list = [];
  S.invites = [];
  S.declined = [];
  S.known = false;
  S.fresh = { at: 0, tag: null, busy: false };
  S.sought = null;
  S.prefs = { ...SORTED };
  S.prefsRead = false;
  forgetColours();
  M.set([]);
  dropJoin();
  K.forget();
  history.replaceState(null, "", "/");
  signIn();
}

function signOut() {
  const token = S.door && S.door.token;
  return Promise.all([M.signOut(), token ? ask("/id/api/signout", "POST", null, token).catch(() => null) : null]).then(signedOut);
}

function route() {
  colourSpaces();
  ribbon();
  if (!S.door) return signIn();
  S.path = here();
  if (location.hash === "#spaces") return spacesScreen();
  if (location.pathname === "/") return M.joined().length ? board(null, null) : spacesScreen();
  const m = ROUTE.exec(location.pathname);
  const s = m && M.find(m[1]);
  const link = S.link && m && !m[2] && S.link.handle === m[1] ? S.link : null;
  if (link) S.link = null;
  if (!s && link && !S.known) {
    S.link = link;
    return waiting();
  }
  if (!s && link && S.declined.some((v) => v.handle === link.handle)) {
    waiting();
    return door("POST", "/id/api/accept", { handle: link.handle }).then(() => door("GET", "/id/api/spaces")).then((d) => {
      listed(d, true);
      S.link = link;
      route();
    }, failed);
  }
  if (!s && m && !S.known) return waiting();
  if (!s) {
    const params = new URLSearchParams(location.search);
    params.delete("project");
    const rest = params.toString();
    history.replaceState(null, "", "/" + (rest ? "?" + rest : ""));
    route();
    tell(link ? say("link_elsewhere", { email: S.door.email }) : say("away_space"), true);
    return;
  }
  if (s.old) return oldScreen(s);
  if (link) return s.token ? relinked(s, link.code) : joinScreen(s, link.code);
  if (!s.token) return joinScreen(s);
  return board(s.handle, m[2] ? m[2].toUpperCase() : null);
}

function tokened() {
  try { return Object.keys(localStorage).some((k) => k.startsWith(DOOR_KEY + ":")); } catch (x) { return false; }
}

function start() {
  lookPref.set(lookPref.now());
  fontPref.set(fontPref.now());
  codeFontPref.set(codeFontPref.now());
  ribbon();
  intake();
  S.door = doorOf();
  if (!S.door) {
    drafts.drop();
    return signIn();
  }
  waiting();
  loadPrefs();
  const kept = openShelf(S.door.email || "");
  const sign = listSign;
  let early = null;
  kept.then((k) => {
    const list = k.get("~spaces");
    S.sought = k.get("~sought") || null;
    if (!S.prefsRead && k.has("~prefs")) S.prefs = { ...SORTED, ...k.get("~prefs") };
    if (!S.me && k.has("~me")) S.me = k.get("~me");
    if (early !== null) return;
    if (!Array.isArray(list) || !list.length) {
      if (!S.link && root.dataset.screen === "wait" && tokened()) K.cold(K.viewAsked());
      return;
    }
    early = sign(list);
    listed({ spaces: list }, false);
    M.warm(k);
    route();
  });
  door("GET", "/id/api/spaces").then((d) => kept.then((k) => {
    if (!S.door) return;
    S.fresh.at = Date.now();
    S.door.email = (d && d.email) || S.door.email;
    const same = early === sign(d && d.spaces);
    early = sign(d && d.spaces);
    listed(d, true);
    if (!same) {
      M.warm(k);
      route();
    } else if (S.link || root.dataset.screen === "wait") route();
    else if (S.invites.length && root.dataset.screen === "spaces") spacesScreen();
    inviteHint();
  }), (e) => kept.then(() => {
    if (e && e.status === 401) {
      forgetAll();
      S.door = null;
      S.me = null;
      S.sought = null;
      S.prefs = { ...SORTED };
      S.list = [];
      M.set([]);
      dropJoin();
      K.forget();
      return signIn();
    }
    if (early === null || S.link || root.dataset.screen === "wait") failed(e);
  }));
}

addEventListener("hashchange", () => {
  intake();
  if (S.door) route();
  else if (S.link) signIn();
});
addEventListener("popstate", () => { if (S.door && here() !== S.path) route(); });
addEventListener("pageshow", (e) => { if (e.persisted && S.door && !doorOf()) signedOut(); });
addEventListener("focus", () => { refresh(true); });
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") refresh(true); });
setInterval(() => { refresh(false); }, FRESH_TICK_MS);
addEventListener("storage", (e) => { if ((e.key === DOOR_KEY || e.key === null) && S.door && !doorOf()) signedOut(); });
start();

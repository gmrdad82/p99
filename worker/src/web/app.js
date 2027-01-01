import look, { FOCUS_CSS, PROJECT_CSS, syncColours, wordsOf } from "/_p99/look.js?v=__P99_VERSION__";
import { MOST_PROJECTS, PICTURE_BYTES, busy, desktopFirst, digits, cardFinder, isDesktopFirst, dropdown, dropStyle, faceMenu, codeFontPref, fontPref, glints, flight, gear, glyph, h, sortable, liveDot, liveTell, lookPref, pages, pressed, pressing, projectTint, seg, square, tintOf, withArchive, tracked, overOf, whyOf } from "/_p99/sheet.js?v=__P99_VERSION__";
import { stream } from "/_p99/live.js?v=__P99_VERSION__";
import { saver as autosave } from "/_p99/avatar.js?v=__P99_VERSION__";
import { tips } from "/_p99/tip.js?v=__P99_VERSION__";
import { cardPage, openShelf, pageOf, shelve, shelvePage, shutShelf, unshelve } from "/_p99/shelf.js?v=__P99_VERSION__";
tips(document);

const V = "__P99_VERSION__";

const SAID = look.words;
const WORDS = {
  failed: "Something went wrong; try again.",
  offline: "You're offline; try again when you're back.",
  denied: "That e-mail and code don't match. Check the e-mail, wait for the next code and try again.",
  limited: "Too many tries. Wait a few minutes, then try again.",
  needs: "Enter your e-mail and the 6-digit code.",
  sign_in: "Sign in",
  loading: "Loading…",
  retry: "Try again",
  none: "Nothing in this space is open to you yet. Ask the person who invited you for a P99 link.",
  away_project: "That address names a project you can't reach, so here is the board without it.",
  home: "The space's board",
  all_projects: SAID.all_projects,
  filter_project: SAID.filter_project,
  order_auto_help: "Smart: recent activity first",
  order_manual_help: "Drag the boxes into your own order",
  open_one: "1 open",
  open_many: "{n} open",
  in_project: SAID.in_project,
  close: look.keys.close[1],
  profile: "Profile",
  name: "Name",
  name_saved: "Name saved",
  bad_display: "Use 1 to 80 characters for your name.",
  username: "Username",
  username_saved: "Username saved",
  username_help: "3 to 30 lowercase letters, digits, dots, dashes or underscores, starting and ending with a letter or digit. People see it as @username.",
  taken: "That username is taken; try another.",
  bad_name: "Use 3 to 30 lowercase letters, digits, dots, dashes or underscores, starting and ending with a letter or digit.",
  edit_picture: "Change your picture",
  choose_picture: "Choose a picture…",
  remove_picture: "Remove picture",
  save: "Save",
  picture_help: "PNG, JPEG or WebP. It's cropped square and sent at 256 × 256.",
  picture_bad: "That file isn't a picture P99 can read; pick a PNG, JPEG or WebP.",
  picture_big: "That picture is over 256 KB even at 256 × 256; pick another.",
  picture_saved: "Picture saved",
  picture_removed: "Picture removed",
  sign_out: "Sign out",
  people: "People",
  people_help: "Each person's role and the projects their code opens. Owners also choose who has access; Editors file, move and change cards; Viewers see the cards and comment.",
  people_none: "No one else has a code for these projects yet.",
  access_saved: "{name}'s access saved",
  people_empty: "Tick a project or the whole space: with none, their code opens nothing.",
  role: "Role",
  role_owner: "Owner",
  role_editor: "Editor",
  role_viewer: "Viewer",
  whole_space: "The whole space",
  switch_space: "Change space",
  dismiss: "Dismiss",
  sort_title: "Order",
  sort_spaces: "Sort spaces",
  sort_projects: "Sort projects",
  sort_manual: "Manual",
  sort_activity: "Smart",
  drag_help: "Drag to set the order of your spaces.",
  move_space: "{name}: drag, or Alt+↑ and Alt+↓, to move",
  email_me: "Email me",
  email_me_help: "A digest of the cards you filed, follow or are assigned, and new cards in your projects. Never at night.",
  email_on: "Email on",
  email_off: "Email off",
};
const ROLES = ["owner", "editor", "viewer"];
const ROW_PAUSE = 600;
const HAND_MS = 240;
const HAND_HOLD_MS = 10000;
const PICK_KEY = "p99:page-project";
const HINTS = ["close", "help", "move", "search", "scroll", "copy", "space"];
const SPACE_KEYS = [["s", "next space"], ["shift S", "previous space"], ["s s", "space picker"], ["s 1–9", "a space"]];
const BOARD = `:host{color-scheme:light;display:flex;flex-direction:column;min-height:0}`;

const HOME = location.pathname.startsWith("/_p99") ? "/_p99/" : "/";
const CARD_AT = /^\/(?:_p99\/)?([A-Za-z]{1,10}-\d{1,15})$/;
const root = document.getElementById("app");
const SHEET = "app";
const S = { stats: null, spaces: null, me: null, space: null, panel: null, avatar: null, boardMod: null, css: null, seq: 0, head: null, board: null, ctx: null, sheet: null, pick: null, order: null, mine: null, mineMore: null, boards: new Map(), shown: null, ready: null };
let mark = root.dataset.kept || "";
let shelf = mark ? openShelf(mark) : null;
S.cards = cardFinder(reached);
const K = pages({
  S,
  version: V,
  board: BOARD,
  dismiss: WORDS.dismiss,
  project: () => S.pick || [],
  home: () => HOME,
  card: () => !!pathKey(),
  shared: FOCUS_CSS + PROJECT_CSS,
  hints: () => HINTS.flatMap((id) => (id === "space" ? [SPACE_KEYS[0], SPACE_KEYS[2]] : [[look.keys[id][2], look.keys[id][1]]])),
});
const { here, go, boardModule, panelModule, avatarModule, readView, tell, untell, drawer, closeSheet, leaveBoard } = K;
const link = document.getElementById("app-css");
const styled = new Promise((done) => {
  if (!link) return done();
  const ready = () => {
    link.media = "all";
    done();
  };
  if (link.sheet) return ready();
  link.addEventListener("load", ready, { once: true });
  link.addEventListener("error", done, { once: true });
});

function say(key, args) {
  const v = WORDS[key] || key;
  return v.replace(/\{([a-z]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

function call(method, path, body, type, stop) {
  const headers = { "X-P99-App": "1", Accept: "application/json" };
  let sent = body;
  if (body !== undefined && body !== null) {
    if (type) headers["Content-Type"] = type;
    else {
      headers["Content-Type"] = "application/json";
      if (typeof body !== "string") sent = JSON.stringify(body);
    }
  }
  return flight(fetch(path, { method, headers, body: sent == null ? undefined : sent, credentials: "same-origin", signal: stop }).then((r) =>
    r.text().then((t) => {
      let data = null;
      try { data = t ? JSON.parse(t) : null; } catch (x) {}
      if (!r.ok) {
        const e = new Error((data && (data.said || data.message)) || say("failed"));
        e.status = r.status;
        if (data && typeof data.error === "string") Object.assign(e, { code: data.error, body: data });
        throw e;
      }
      return data;
    }),
  ));
}

function reachable() {
  const d = S.spaces || {};
  return Array.isArray(d.projects) && d.projects.length > 0;
}

function at(path) {
  return "/_p99/api" + path;
}

function api(method, path, body, type) {
  return call(method, at(path), body, type);
}

function boardCall(method, path, body) {
  if (method === "GET" && /^\/board\?/.test(path)) return keptBoard(path).then((d) => {
    if (d && Array.isArray(d.archived)) for (const p of projects()) p.archived = d.archived.includes(p.name);
    return d;
  });
  return call(method, at(path), body).catch((e) => {
    signedOut(e);
    throw e;
  });
}

const BOARD_SHELF = "here|";
const RETRY_MS = 15000;

function readBoard(path) {
  const whose = shelf, began = performance.now();
  return call("GET", at(path)).then((d) => {
    if (whose === shelf && d && d.board && Array.isArray(d.board.lanes) && Array.isArray(d.cards)) {
      const kept = { d, at: Date.now() };
      S.boards.set(path, kept);
      shelvePage(BOARD_SHELF + path, kept);
    }
    return d && Object.assign({}, d, { asked: { "": began } });
  }, (e) => {
    signedOut(e);
    throw e;
  });
}

function sought(path, stop) {
  const whose = shelf;
  return call("GET", at(path), undefined, undefined, stop).then((d) => {
    if (whose === shelf) shelve("~sought", { path, d });
    return d;
  });
}

function outOfReach(path, e) {
  const kept = S.boards.get(path);
  if (!kept || (e && e.status && e.status < 500 && e.status !== 429)) throw e;
  clearTimeout(S.retry);
  S.retry = setTimeout(() => { if (S.shown === path && S.board) boardModule().then((m) => m.reload(true), () => {}); }, RETRY_MS);
  const slug = (S.space && S.space.space && S.space.space.slug) || "here";
  return Object.assign({}, kept.d, { away: [{ space: slug, name: spaceName(), why: whyOf({ url: location.origin }, e && e.status ? e : null), kept: true, paused: overOf(e) !== null, read: kept.at }] });
}

function keptBoard(path) {
  if (S.ready && S.ready.path === path) {
    const got = S.ready.got;
    S.ready = null;
    return got;
  }
  const first = S.shown !== path && S.boards.get(path);
  S.shown = path;
  if (!first) return readBoard(path).catch((e) => outOfReach(path, e));
  const got = readBoard(path).catch((e) => outOfReach(path, e));
  const again = () => {
    if (S.shown !== path || !S.board) return;
    S.ready = { path, got };
    boardModule().then((m) => m.reload(true)).then(() => { S.ready = null; }, () => {});
  };
  got.then(again, again);
  return Promise.resolve(Object.assign({}, first.d, { cold: true }));
}

function keptCard(key) {
  return pageOf(cardPage("here", key)).then((v) => (v && v.t && v.t.issue ? v : null));
}

function keepCard(key, t) {
  if (t) shelvePage(cardPage("here", key), { t, at: Date.now() });
  else unshelve([cardPage("here", key)]);
}

function blob(path) {
  return flight(fetch(at(path), { headers: { "X-P99-App": "1" }, credentials: "same-origin" }).then((r) => (r.ok ? r.blob() : null)));
}

function problem(e) {
  if (!navigator.onLine) return say("offline");
  if (e && e.status === 401) return say("denied");
  if (e && e.status === 429) return say("limited");
  if (e && e.status === 400) return say("needs");
  return say("failed");
}

function owner() {
  const m = S.me;
  return !!m && (m.role ? m.role === "owner" : !!m.manager);
}

function spaceName() {
  const of = (x) => (x && typeof x === "object" && typeof x.name === "string" ? x.name : "");
  return of(S.space && S.space.space) || of(S.me && S.me.space) || of(S.spaces && S.spaces.space) || "";
}

function projects() {
  const list = S.space && Array.isArray(S.space.projects) ? S.space.projects : [];
  return list.filter((p) => p && typeof p.name === "string");
}

function disc(person, size) {
  const p = person || {};
  const name = typeof p.username === "string" ? p.username : "";
  const letter = (p.name || name || spaceName() || "?").slice(0, 1).toUpperCase();
  const fallback = h("span", { class: "app-disc app-disc-letter", "aria-hidden": "true", text: letter });
  if (!name) return fallback;
  const img = h("img", { class: "app-disc", alt: "", width: size, height: size });
  avatarModule().then((m) => {
    if (!m || typeof m.avatarSrc !== "function") return null;
    img.src = m.avatarSrc(p, size);
    fallback.replaceWith(img);
    return typeof m.picture === "function" ? m.picture(p, blob) : null;
  }).then((u) => { if (u) img.src = u; }, () => {});
  return fallback;
}

glints(document, ".app-mark,.app-me");

function head() {
  if (!S.head) {
    S.head = h("header", { class: "app-bar" },
      h("div", { class: "app-bar-in" },
        h("a", { class: "app-mark", href: HOME, title: say("home"), "aria-label": say("home"), onclick: toBoard },
          h("picture", {}, h("img", { class: "app-lockup", src: "/_p99/art/p99.svg?v=" + V, alt: "P99", width: 269.5, height: 124 }))),
        h("a", { class: "app-me", href: "#profile", title: say("profile"), "aria-label": say("profile") }, gear(), h("small", { class: "app-ver", text: "v" + V.split("-")[0] })),
        h("div", { class: "app-where" }, h("div", { class: "app-space" }), h("button", { type: "button", class: "app-sub", hidden: true, onclick: () => projectPicker() }))));
  }
  repaintHead();
  return S.head;
}

function repaintHead() {
  if (!S.head) return;
  paintSpace(S.head.querySelector(".app-space"));
  paintSub();
  S.head.querySelector(".app-me").dataset.who = (S.me && S.me.username) || "";
}

function paintSub() {
  const sub = S.head && S.head.querySelector(".app-sub");
  if (!sub) return;
  const name = root.dataset.screen === "board" ? picked().join(", ") : "";
  const stats = S.stats;
  const counted = (n, one, many) => n + " " + (n === 1 ? one : many);
  const text = name ? say("in_project", { name }) : stats ? counted(stats.projects, SAID.project, SAID.projects) + " · " + counted(stats.people, SAID.person, SAID.persons) : "";
  sub.hidden = !text || root.dataset.screen !== "board";
  if (sub.textContent !== text) sub.textContent = text;
  sub.toggleAttribute("data-picked", !!name);
  sub.title = say("filter_project");
}

function toBoard(e) {
  if (e) e.preventDefault();
  if (location.hash || pathKey()) go(HOME, true);
  route();
}

function switchList() {
  const list = S.spaces && Array.isArray(S.spaces.switch) ? S.spaces.switch : [];
  const order = (S.me && Array.isArray(S.me.space_order) && S.me.space_order) || [];
  const place = (x, i) => { const n = order.indexOf(x.slug); return n < 0 ? 1e6 + i : n; };
  return list.filter((x) => x && typeof x.name === "string" && typeof x.url === "string" && /^https:\/\//.test(x.url))
    .map((x, i) => [x, place(x, i)]).sort((a, b) => a[1] - b[1]).map((p) => p[0]);
}

function paintSpace(box) {
  const name = spaceName();
  const list = switchList();
  const key = name + "\n" + list.map((x) => x.name + " " + x.url).join("\n");
  if (box.dataset.key === key) return;
  box.dataset.key = key;
  if (list.length < 2) return box.replaceChildren(liveDot(), h("span", { class: "app-space-name", text: name }));
  const stay = (e) => e.preventDefault();
  const movable = !(S.me && S.me.sort_spaces === "activity");
  const menu = h("ul", { class: "app-switch", id: "app-switch", hidden: true },
    list.map((x) => {
      const here = new URL(x.url).origin === location.origin;
      return h("li", { "data-movable": movable ? "" : null, "data-slug": x.slug || "" }, movable ? h("span", { class: "p99-drag-grip", "aria-hidden": "true" }, glyph("grip", 18)) : null,
        h("a", { href: x.url, draggable: "false", "aria-current": here ? "page" : null, "aria-description": movable ? say("move_space", { name: x.name }) : null, onclick: here ? stay : (e) => carry(e, x.url, x.name) }, h("span", { text: x.name })));
    }),
    movable ? h("li", { class: "app-switch-help", role: "presentation", text: say("drag_help") }) : null);
  if (movable) sortable(menu, { rows: "li[data-movable]", hold: 380, done: () => {
    const space_order = [...menu.querySelectorAll("li[data-movable]")].map((li) => li.dataset.slug).filter(Boolean);
    S.me = Object.assign({}, S.me, { space_order });
    box.dataset.key = spaceName() + "\n" + switchList().map((x) => x.name + " " + x.url).join("\n");
    keepSorts({ space_order });
  } });
  const open = (on) => {
    menu.hidden = !on;
    btn.setAttribute("aria-expanded", String(on));
    if (on) addEventListener("pointerdown", away, true);
    else removeEventListener("pointerdown", away, true);
  };
  const away = (e) => { if (!box.contains(e.target)) open(false); };
  const btn = h("button", { type: "button", class: "app-space-name app-space-pick", "aria-haspopup": "true", "aria-expanded": "false", "aria-controls": "app-switch", title: say("switch_space"), onclick: () => open(menu.hidden) }, h("span", { text: name }), h("kbd", { "aria-hidden": "true", text: SPACE_KEYS[0][0] }));
  box.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || menu.hidden) return;
    e.preventDefault();
    e.stopPropagation();
    open(false);
    btn.focus();
  });
  box.replaceChildren(liveDot(), btn, menu);
}

function carry(e, url, name) {
  if (e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  busy(true);
  const say = document.querySelector(".app-hand-say b");
  if (say) say.textContent = name;
  if (document.activeElement) document.activeElement.blur();
  document.documentElement.classList.add("p99-hand");
  const faded = new Promise((done) => setTimeout(done, HAND_MS));
  const ticket = call("POST", "/_p99/app/ticket", { to: url }).then((r) => r && r.url, () => null);
  Promise.all([ticket, faded]).then(([to]) => location.assign(to || url + "#hop="));
}

function settle() {
  document.documentElement.classList.remove("p99-hand");
}

function mount(screen, view, focus, hold) {
  if (root.dataset.screen !== screen) untell();
  if (screen !== "board" && screen !== "wait") K.warm();
  if (root.dataset.screen !== screen || root.querySelector(".app-wait")) view.classList.add("app-in");
  root.dataset.screen = screen;
  root.replaceChildren(head(), view);
  if (focus) focus.focus({ preventScroll: true });
  if (!hold && !view.classList.contains("app-wait")) settle();
}

function waiting(screen) {
  mount(screen || "wait", h("div", { class: "app-wait", role: "status", "aria-busy": "true", "aria-label": say("loading") }));
}

function failed(e) {
  busy(false);
  if (signedOut(e)) return;
  const seq = S.seq;
  styled.then(() => {
    if (seq !== S.seq) return;
    const again = h("button", { type: "button", text: say("retry"), onclick: route });
    mount("problem", h("div", { class: "app-screen" }, h("section", { class: "app-card app-problem" },
      h("p", { class: "app-error", role: "alert", text: problem(e) }),
      h("div", { class: "app-actions" }, again))), again);
  });
}

function signedOut(e) {
  if (e && e.status === 401) {
    forgetAll();
    signIn();
    return true;
  }
  return false;
}

function forgetAll() {
  K.forget();
  K.warm();
  shutShelf();
  shelf = null;
  mark = "";
  clearTimeout(S.retry);
  S.boards.clear();
  S.shown = S.ready = S.sought = S.shared = null;
  S.cards = cardFinder(reached);
  S.mine = S.mineMore = null;
  S.spaces = null;
  S.me = null;
  S.space = null;
}

function signIn(note, invited = false) {
  K.forget();
  leave();
  let form = document.getElementById("signin");
  if (!form) {
    form = h("form", { class: "app-card app-signin", id: "signin", method: "post", action: "/_p99/app/signin", novalidate: true },
      h("h1", { class: "app-brand" }, h("picture", {}, h("img", { class: "app-logo", src: "/_p99/art/p99.svg?v=" + V, alt: "P99", width: 269.5, height: 124 })), h("span", { text: "Sign in" })),
      h("p", { class: "app-note", text: "Use the e-mail your P99 link was sent to and the 6‑digit code your authenticator app shows for P99." }),
      h("label", { class: "app-field" }, h("span", { text: "E-mail" }), h("input", { name: "email", type: "email", autocomplete: "username", inputmode: "email", required: true })),
      h("label", { class: "app-field" }, h("span", { text: "Code" }), h("input", { name: "totp", autocomplete: "one-time-code", inputmode: "numeric", maxlength: "7", pattern: "[0-9 ]*", required: true })),
      h("p", { class: "app-error", role: "alert", hidden: true }),
      h("button", { class: "app-primary", type: "submit", text: say("sign_in") }));
    form.classList.add("app-in");
    root.replaceChildren(form);
  }
  root.dataset.screen = "signin";
  settle();
  const email = form.elements.email;
  const totp = form.elements.totp;
  const error = form.querySelector(".app-error");
  const send = form.querySelector("button[type=submit]");
  const boxes = totp.closest(".app-digits") || digits(totp, () => { if (!pressed(send) && email.value.trim()) form.requestSubmit(); });
  if (note) {
    error.textContent = note;
    error.hidden = false;
  }
  const first = form.querySelector(".app-desktop-first");
  if (invited && !first) form.querySelector(".app-note").before(desktopFirst());
  (email.value ? totp : email).focus({ preventScroll: true });
  form.onsubmit = (e) => {
    e.preventDefault();
    if (pressed(send)) return;
    error.hidden = true;
    totp.removeAttribute("aria-invalid");
    pressing(send, () => call("POST", "/_p99/app/signin", { email: email.value.trim(), totp: totp.value.replace(/\s/g, "") })
      .then((r) => {
        if (boxes.clear) boxes.clear();
        forgetAll();
        keepFor(r);
        route();
      })
      .catch((err) => {
        if (isDesktopFirst(err)) {
          if (!form.querySelector(".app-desktop-first")) form.querySelector(".app-note").before(desktopFirst());
          if (boxes.clear) boxes.clear();
          else totp.value = "";
          return;
        }
        error.textContent = problem(err);
        error.hidden = false;
        email.value = "";
        totp.setAttribute("aria-invalid", "true");
        totp.value = "";
        email.focus();
      }));
  };
}

function merged(rows) {
  const names = new Set();
  const projects = [];
  let space = null;
  for (const r of rows.slice().sort((a, b) => (b.space ? b.projects.length : -1) - (a.space ? a.projects.length : -1))) {
    if (!r.space) continue;
    space = space || r.space.space || null;
    for (const p of r.projects) {
      if (!p || typeof p.name !== "string" || names.has(p.name)) continue;
      names.add(p.name);
      projects.push(p);
    }
  }
  return { space, projects };
}

function keepFor(r) {
  if (!r || typeof r.kept !== "string" || !r.kept || r.kept === mark) return;
  mark = r.kept;
  shelf = openShelf(mark);
}

function recall() {
  if (!shelf) return Promise.resolve();
  const mine = shelf;
  return mine.then((k) => {
    if (shelf !== mine || S.recalled === mine) return;
    S.recalled = mine;
    for (const [key, v] of k) if (String(key).startsWith(BOARD_SHELF) && v && v.d && v.d.board && Array.isArray(v.d.cards)) S.boards.set(key.slice(BOARD_SHELF.length), v);
    S.sought = k.get("~sought") || null;
    const f = k.get("~first");
    if (S.spaces || S.space || S.me || !f || !f.spaces || !f.space || !f.me) return;
    Object.assign(S, { spaces: f.spaces, space: f.space, me: f.me });
    freshen(f);
  });
}

function keepFirst() {
  if (S.spaces && S.space && S.me) shelve("~first", { spaces: S.spaces, space: S.space, me: S.me });
}

function freshen(was) {
  Promise.all([call("GET", "/_p99/app/spaces"), reachFrom(), call("GET", at("/me"))]).then(([spaces, space, me]) => {
    if (S.spaces !== was.spaces) return;
    const next = { spaces: spaces || {}, space: space.space ? space : S.space, me: S.me === was.me ? me || {} : S.me };
    const same = JSON.stringify([next.spaces, next.space, next.me]) === JSON.stringify([was.spaces, was.space, was.me]);
    Object.assign(S, next);
    keepFirst();
    if (same) return;
    if (S.mine && !S.mine.contains(document.activeElement)) S.mine = null;
    if (!reachable()) return route();
    if (S.ctx) S.ctx.me = S.me;
    repaintHead();
    colourSpaces();
    if (S.board) boardModule().then((m) => m.repaint(), () => {});
  }, signedOut);
}

function reachFrom() {
  return call("GET", at("/space")).then((space) => merged([{ space: space || {}, projects: Array.isArray(space && space.projects) ? space.projects : [] }]), (e) => {
    if (e && e.status === 401) throw e;
    return merged([]);
  });
}

function ready() {
  return recall().then(asked);
}

function asked() {
  const held = S.spaces && S.space && S.me;
  const spaces = S.spaces ? Promise.resolve(S.spaces) : call("GET", "/_p99/app/spaces").then((d) => {
    S.spaces = d || {};
    return S.spaces;
  });
  return Promise.all([spaces, styled]).then(() => {
    if (!reachable()) return;
    const space = S.space ? Promise.resolve(S.space) : reachFrom().then((x) => (S.space = x));
    const first = S.me ? Promise.resolve(S.me) : call("GET", at("/me")).then((m) => m || {});
    const me = Promise.all([first, space]).then(([m]) => S.me || (S.me = m));
    return Promise.all([me, space]).then(() => { if (!held) keepFirst(); });
  });
}

function leave() {
  leaveBoard();
  closeSheet();
}

function picked() {
  if (S.pick === null) {
    let v = [];
    if (location.search) v = askedProjects();
    else try { v = keptPick(localStorage.getItem(PICK_KEY) || ""); } catch (x) {}
    S.pick = v.slice(0, MOST_PROJECTS);
  }
  if (S.pick.length) {
    const here = S.pick.filter((name) => projects().some((p) => p.name === name));
    if (here.length === S.pick.length) return S.pick;
    S.pick = here;
    if (askedProjects().length) {
      go(location.pathname, false);
      tell(say("away_project"), true);
    }
  }
  return S.pick;
}

function askedProjects() {
  return [...new Set(new URLSearchParams(location.search).getAll("project").filter(Boolean))];
}

function keptPick(v) {
  try {
    const list = JSON.parse(v);
    if (Array.isArray(list)) return list.filter((x) => typeof x === "string");
  } catch (x) {}
  return v ? [v] : [];
}

function keepPick(names) {
  S.pick = names;
  try { localStorage.setItem(PICK_KEY, names.length > 1 ? JSON.stringify(names) : names[0] || ""); } catch (x) {}
}

function order() {
  return S.me && S.me.sort_projects === "activity" ? "auto" : "manual";
}

function keepSorts(change) {
  const was = S.me;
  S.me = Object.assign({}, S.me, change);
  repaintHead();
  boardModule().then((m) => m.repaint(), () => {});
  return api("PATCH", "/me", change).then((r) => {
    if (r && typeof r.sort_spaces === "string") S.me = Object.assign({}, S.me, { sort_spaces: r.sort_spaces, sort_projects: r.sort_projects, space_order: r.space_order });
  }, (e) => {
    S.me = was;
    repaintHead();
    boardModule().then((m) => m.repaint(), () => {});
    if (!signedOut(e)) tell(problem(e), true);
  });
}

function sorted() {
  return withArchive(projects().map((p) => ({ name: p.name, label: p.name, tint: p.name, open: openOf(p), at: p.active, archived: p.archived === true })), order() === "auto");
}

function spacePicker() {
  const list = switchList();
  if (list.length < 2) return;
  const here = (x) => new URL(x.url).origin === location.origin;
  boardModule().then((m) => m.picker({
    title: say("switch_space"),
    cursor: Math.max(0, list.findIndex(here)),
    entries: list.map((x) => ({ value: x.url, label: x.name, current: here(x), movable: true })),
    help: say("drag_help"),
    move: S.me && S.me.sort_spaces === "activity" ? null : (urls) => keepSorts({ space_order: urls.map((u) => (list.find((x) => x.url === u) || {}).slug).filter(Boolean) }),
    pick: (entry) => {
      const x = list.find((s) => s.url === entry.value);
      if (x && !here(x)) carry({ preventDefault: () => {} }, x.url, x.name);
    },
  }));
}

function stepSwitch(by) {
  const list = switchList();
  if (list.length < 2) return;
  const at = Math.max(0, list.findIndex((x) => new URL(x.url).origin === location.origin));
  const x = list[(at + by + list.length) % list.length];
  carry({ preventDefault: () => {} }, x.url, x.name);
}

function stepTo(n) {
  const x = switchList()[n - 1];
  if (x && new URL(x.url).origin !== location.origin) carry({ preventDefault: () => {} }, x.url, x.name);
}

function openOf(p) {
  return typeof p.open === "number" ? p.open : 0;
}

function projectPicker() {
  if (root.dataset.screen !== "board" || !S.board) return;
  boardModule().then((m) => m.projects());
}


function projectColour(name) {
  const p = S.space && Array.isArray(S.space.projects) ? S.space.projects.find((x) => x && x.name === name) : null;
  return p && p.tint !== undefined ? projectTint(p.tint, look.projects) : tintOf(name, look.projects);
}

function projectIconOf(name) {
  const p = S.space && Array.isArray(S.space.projects) ? S.space.projects.find((x) => x && x.name === name) : null;
  return (p && p.icon) || null;
}

function heard(cards) {
  if (!Array.isArray(cards)) return;
  const last = new Map(), open = new Map();
  for (const c of cards) {
    if (!c || !c.project) continue;
    const when = String(c.changed_at || "");
    if (when > (last.get(c.project) || "")) last.set(c.project, when);
    if (c.status !== "done") open.set(c.project, (open.get(c.project) || 0) + 1);
  }
  for (const p of projects()) {
    const when = last.get(p.name);
    if (when && when > (typeof p.active === "string" ? p.active : "")) p.active = when;
    p.open = open.get(p.name) || 0;
  }
}

function stripOf(cards) {
  if (!projects().length) return null;
  heard(cards);
  const groups = sorted();
  return {
    few: projects().length < 2,
    auto: order() === "auto",
    help: say("order_" + order() + "_help"),
    title: say("filter_project"),
    all: say("all_projects"),
    now: picked(),
    list: groups.front,
    forgotten: groups.forgotten,
    archived: groups.archived,
    open: (n) => say(n === 1 ? "open_one" : "open_many", { n }),
    pick: (names) => narrow(names),
    move: keepOrder,
  };
}

function addProject(name) {
  return api("POST", "/projects", { name }).then((r) => {
    const made = (r && r.project && r.project.name) || name;
    return reachFrom().then((x) => {
      S.space = x;
      narrow([made]);
      return made;
    });
  }, (e) => {
    signedOut(e);
    throw e;
  });
}

function keepOrder(names) {
  const list = projects();
  const named = names.map((n) => list.find((p) => p.name === n)).filter(Boolean);
  const next = named.concat(list.filter((p) => !names.includes(p.name)));
  if (S.space) S.space.projects = next;
  call("PUT", at("/project-order"), { projects: next.map((p) => p.name) }).catch((e) => {
    if (signedOut(e)) return;
    tell((e && e.message) || say("failed"), true);
  });
  return boardModule().then((m) => m.repaint());
}

function narrow(names, quiet) {
  if (picked().join("\n") === names.join("\n")) return;
  keepPick(names);
  if (!quiet) go(location.pathname, true, undefined, null);
  paintSub();
  if (S.ctx) boardModule().then((m) => m.repaint(), () => {});
}

function query() {
  return picked().map((p) => "project=" + encodeURIComponent(p)).join("&");
}

function board(card) {
  const seq = ++S.seq;
  if (root.dataset.screen === "board" && S.board && S.board.isConnected) {
    const at = history.state && history.state.scroll;
    const want = askedProjects().slice(0, MOST_PROJECTS);
    readView().then((m) => {
      if (want.join("\n") !== picked().join("\n")) {
        narrow(want, true);
        picked();
      }
      m.scroll(at);
    }, () => {});
    if (card) openItem(card);
    else closeSheet();
    return;
  }
  if (!S.me && !root.querySelector(".app-wait")) waiting("board");
  busy(true);
  recall().then(() => { if (seq === S.seq && !S.me && !S.boards.size) K.cold(K.viewAsked()); });
  ready().then(() => {
    if (seq !== S.seq) return;
    if (!reachable()) return busy(false), mount("board", h("div", { class: "app-screen" }, h("p", { class: "app-empty", text: say("none") })));
    picked();
    drawBoard();
    if (card) openItem(card);
  }, (e) => { if (seq === S.seq) failed(e); });
}

function colourSpaces() {
  const own = (S.space && S.space.space && S.space.space.slug) || "";
  const slugs = switchList().map((x) => x.slug).filter(Boolean);
  if (own && !slugs.includes(own)) slugs.push(own);
  const read = S.me && typeof S.me.sort_spaces === "string";
  const first = ((S.me && S.me.space_order) || []).find((slug) => slugs.includes(slug));
  return syncColours((S.me && S.me.space_colours) || {}, slugs, first, null, read && ((all) => api("PATCH", "/me", { space_colours: all }).then((r) => {
    if (r && r.space_colours) S.me = Object.assign({}, S.me, { space_colours: r.space_colours });
    recolour();
  })));
}
function recolour() {
  if (colourSpaces()) boardModule().then((m) => m.repaint(), () => {});
}

function drawBoard() {
  colourSpaces();
  K.showBoard("app-board", (el) => mount("board", h("div", { class: "app-screen app-wide" }, el), null, true), { call: boardCall, listen: (to) => stream("/_p99/api/stream?app=1", () => boardCall("POST", "/stream-ticket"), tracked(to)), spaceKey: () => (S.space && S.space.space && S.space.space.slug) || spaceName(), spaceName, seek: sought, sought: (path) => (S.sought && S.sought.path === path ? S.sought.d : null), me: S.me, blob, query, item: (key, from) => openItem(key, from), ahead: (key) => K.ahead(SHEET + "|" + key, () => call("GET", "/_p99/api/issues/" + encodeURIComponent(key))), add: (from) => openItem(null, from),
    look: lookPref, font: fontPref, codeFont: codeFontPref, stats: (x) => { S.stats = x; paintSub(); }, live: liveTell, strip: stripOf, projectTint: projectColour, projectIcon: projectIconOf, spaceIcon: () => (S.space && S.space.space && S.space.space.icon) || null, phone: () => ({ space: spaceName(), project: picked().join(", "), switchable: switchList().length > 1, homeTitle: say("home") }), projects: () => projectPicker(), spaces: spacePicker, mine, connections: { spaces: () => [{ handle: "here", name: spaceName() }], read: () => boardCall("GET", "/connections"), end: (handle, id) => boardCall("POST", "/connections/" + id + "/end") }, signOut, gear, version: "v" + V.split("-")[0],
    next: () => stepSwitch(1), prev: () => stepSwitch(-1), jump: (n) => (n ? stepTo(n) : null), get spaceKeys() { return switchList().length > 1 ? SPACE_KEYS : []; },
    every: () => narrow([]), keep: (c) => (S.pick && S.pick.length ? S.pick.includes(c.project) : !projects().some((p) => p.archived === true && p.name === c.project)), addProject }).then(settle, (e) => {
    settle();
    if (e) failed(e);
  });
}

function openItem(key, from) {
  K.card("app-sheet", key, showKey, {
    space: SHEET,
    title: spaceName(),
    view: key ? "item" : "card",
    key,
    from,
    row: key && from && from.p99Row ? from.p99Row : null,
    early: key ? K.taken(SHEET + "|" + key) : null,
    kept: keptCard,
    keep: (k, t) => {
      if (t.url) S.shared = t.url.slice(0, t.url.lastIndexOf("/") + 1).toLowerCase();
      keepCard(k, t);
    },
    me: S.me && S.me.email ? S.me : null,
    project: picked()[0] || "",
    fields: Object.assign({ space: switchList().length > 1 ? spaceName() : null, spaceKey: (S.space && S.space.space && S.space.space.slug) || spaceName(), tint: wordsOf, projectTint: projectColour }, SAID),
    link: cardLink,
    cards: { now: (w) => { const found = S.cards.now(SHEET, w); return found && Object.assign(found, { home: true }); }, find: (list) => S.cards.find(SHEET, list), visit },
    gone: () => {
      S.sheet.open = false;
      forgetAll();
      signIn();
    },
  }, failed);
}

function saver(box, o) {
  return autosave(box, Object.assign({ cls: "app-save", tell, untell, wrong: (e) => sentence((e && e.say) || problem(e)) }, o));
}

function sentence(t) {
  const v = String(t || "").trim();
  return v ? v[0].toUpperCase() + v.slice(1) + (/[.!?]$/.test(v) ? "" : ".") : v;
}

function plain(e, words) {
  if (e && e.quiet) return e;
  return Object.assign(e instanceof Error ? e : new Error(""), { say: words });
}

function profileForm() {
  const m = S.me;
  const input = h("input", { name: "username", value: m.username || "", autocomplete: "username", autocapitalize: "none", spellcheck: "false", minlength: "3", maxlength: "30", pattern: "[A-Za-z0-9][A-Za-z0-9._\\-]{1,28}[A-Za-z0-9]", required: true, "aria-describedby": "app-username-help" });
  const full = h("input", { name: "name", value: m.name || "", autocomplete: "name", maxlength: "80", required: true });
  const face = h("span", { class: "app-face-img" }, disc(m, 80));
  const save = h("button", { type: "submit", class: "app-save-btn", text: say("save"), hidden: true });
  const sync = () => { save.hidden = full.value.trim() === (S.me.name || "") && input.value.trim().toLowerCase() === (S.me.username || ""); };
  const at = h("span", { class: "app-at" }, h("i", { "aria-hidden": "true", text: "@" }), input);
  const form = h("form", { class: "app-card app-profile", novalidate: true });
  const named = saver(form, {
    field: input,
    done: say("username_saved"),
    send: () => {
      const name = input.value.trim().toLowerCase();
      return api("PATCH", "/me", { username: name }).then((r) => {
        S.me = Object.assign({}, S.me, r && typeof r === "object" ? r : {}, { username: (r && r.username) || name });
        if (input.value.trim().toLowerCase() === name) input.value = S.me.username;
        repaintHead();
      }, (err) => {
        if (signedOut(err)) throw { quiet: true };
        throw plain(err, err.status === 409 ? say("taken") : err.status === 400 ? say("bad_name") : problem(err));
      });
    },
    ready: () => {
      const name = input.value.trim().toLowerCase();
      if (name === (S.me.username || "")) return false;
      return /^[a-z0-9][a-z0-9._-]{1,28}[a-z0-9]$/.test(name) ? null : say("bad_name");
    },
  });
  const titled = saver(form, {
    field: full,
    done: say("name_saved"),
    send: () => {
      const name = full.value.trim();
      return api("PATCH", "/me", { name }).then((r) => {
        S.me = Object.assign({}, S.me, { name: r && typeof r.name === "string" ? r.name : name });
        repaintHead();
      }, (err) => {
        if (signedOut(err)) throw { quiet: true };
        throw plain(err, err.status === 400 ? say("bad_display") : problem(err));
      });
    },
    ready: () => {
      const name = full.value.trim();
      if (name === (S.me.name || "")) return false;
      return name.length >= 1 && name.length <= 80 ? null : say("bad_display");
    },
  });
  input.addEventListener("input", () => {
    const typed = input.value.trim().toLowerCase();
    face.replaceChildren(disc(typed === (S.me.username || "") ? S.me : { username: typed, name: S.me.name, avatar: null }, 80));
    sync();
  });
  full.addEventListener("input", sync);
  form.append(
    h("div", { class: "app-id" },
      pictureBox(face, form),
      h("div", { class: "app-id-fields" },
        h("label", { class: "app-field" }, h("span", { text: say("name") }), full),
        h("label", { class: "app-field" }, h("span", { text: say("username") }), at),
        h("p", { class: "app-mail", text: m.email || "" }))),
    h("p", { id: "app-username-help", class: "app-note", text: say("username_help") }),
    h("div", { class: "app-actions" }, save));
  form.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" || (e.target !== input && e.target !== full)) return;
    e.preventDefault();
    form.requestSubmit();
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    pressing(save, () => Promise.all([titled.now(), named.now()]))?.then(sync, sync);
  });
  return form;
}

function mine() {
  const who = (S.me && S.me.email) || "";
  if (!S.mine || S.mine.dataset.who !== who) {
    S.mine = profileForm();
    S.mine.dataset.who = who;
    S.mineMore = h("div", { class: "app-mine-more" }, mailBox(), owner() ? peopleBox() : null);
  }
  return { profile: S.mine, order: sortBox(), more: S.mineMore };
}

function sortBox() {
  const row = (key) => h("div", { class: "app-sort-row", "data-pref": key }, h("b", { text: say(key) }),
    seg("app-seg", say(key), "data-sort", ["manual", "activity"], (S.me && S.me[key]) || "manual", (v) => say("sort_" + v), (v) => keepSorts({ [key]: v })));
  return h("div", { class: "app-card app-sort" }, row("sort_spaces"), row("sort_projects"));
}

function mailBox() {
  const on = h("input", { type: "checkbox", name: "email_me", role: "switch", checked: !!(S.me && S.me.email_me), "aria-describedby": "app-mail-help" });
  const form = h("form", { class: "app-card app-mailbox", novalidate: true },
    h("label", { class: "app-toggle" },
      h("span", { class: "app-toggle-text" }, h("b", { text: say("email_me") }), h("span", { id: "app-mail-help", class: "app-note", text: say("email_me_help") })),
      on));
  const keep = saver(form, {
    send: () => {
      const want = on.checked;
      return api("PATCH", "/me", { email_me: want }).then((r) => {
        const now = r && typeof r.email_me === "boolean" ? r.email_me : want;
        S.me = Object.assign({}, S.me, { email_me: now });
        on.checked = now;
        return say(now ? "email_on" : "email_off");
      }, (err) => {
        on.checked = !!(S.me && S.me.email_me);
        if (signedOut(err)) throw { quiet: true };
        throw plain(err, problem(err));
      });
    },
    ready: () => (on.checked === !!(S.me && S.me.email_me) ? false : null),
  });
  on.addEventListener("change", () => keep.now());
  form.addEventListener("submit", (e) => e.preventDefault());
  return form;
}

function pictureBox(face, form) {
  let next = null;
  const pic = saver(form, { send: () => next() });
  const fresh = (avatar) => {
    const old = S.me;
    S.me = Object.assign({}, S.me, { avatar });
    return avatarModule().then((m) => {
      if (m && typeof m.forget === "function") { m.forget(old); m.forget(S.me); }
      face.replaceChildren(disc(S.me, 80));
    });
  };
  const take = (f) => {
    next = () => square(f).catch(() => { throw plain(null, say("picture_bad")); }).then((b) => {
      if (b.size > PICTURE_BYTES) throw plain(null, say("picture_big"));
      return api("PUT", "/me/avatar", b, b.type).catch((e) => {
        if (signedOut(e)) throw { quiet: true };
        throw plain(e, problem(e));
      });
    }).then((r) => {
      const url = r && typeof r.avatar === "string" ? r.avatar : r && typeof r.url === "string" ? r.url : undefined;
      return fresh(url === undefined ? "/avatars/" + encodeURIComponent(S.me.username || "") + "?t=" + Date.now() : url);
    }).then(() => say("picture_saved"));
    pressing(ctl.button, () => pic.now());
  };
  const remove = () => {
    next = () => api("DELETE", "/me/avatar").catch((e) => {
      if (signedOut(e)) throw { quiet: true };
      throw plain(e, problem(e));
    }).then(() => fresh(null)).then(() => say("picture_removed"));
    pressing(ctl.button, () => pic.now());
  };
  const ctl = faceMenu({ face, has: () => !!(S.me && S.me.avatar), take, remove, words: { edit: say("edit_picture"), choose: say("choose_picture"), remove: say("remove_picture"), note: say("picture_help") } });
  return ctl.el;
}

function peopleBox() {
  const list = h("ul", { class: "app-people", "aria-busy": "true" });
  call("GET", at("/codes")).then((r) => {
    const codes = r && Array.isArray(r.codes) ? r.codes : [];
    list.removeAttribute("aria-busy");
    if (!codes.length) return void list.replaceWith(h("p", { class: "app-note", text: say("people_none") }));
    list.replaceChildren(...codes.map((c) => personRow(c, r)));
  }, (e) => {
    list.removeAttribute("aria-busy");
    if (signedOut(e)) return;
    tell(problem(e), true);
  });
  return h("section", { class: "app-card app-team", "aria-labelledby": "app-people-title" },
    h("h2", { id: "app-people-title", text: say("people") }),
    h("p", { class: "app-note", text: say("people_help") }),
    list);
}

function personRow(code, team) {
  const names = Array.isArray(team.projects) ? team.projects : [];
  const grant = code.grant && typeof code.grant === "object" ? code.grant : {};
  const granted = Array.isArray(grant.projects) ? grant.projects : [];
  const mine = ROLES.indexOf(code.role);
  const role = h("select", { name: "role" }, ROLES.map((v, i) => h("option", { value: v, selected: code.role === v, disabled: !!code.self && mine >= 0 && i > mine, text: say("role_" + v) })));
  const tick = (name, value, checked, text) => {
    const box = h("input", { type: "checkbox", name, value, checked });
    return { box, label: h("label", { class: name === "space" ? "app-check app-whole" : "app-check" }, box, h("span", { text })) };
  };
  const whole = team.space ? tick("space", "1", !!grant.space, say("whole_space")) : null;
  const boxes = names.map((n) => tick("project", n, !!grant.space || granted.includes(n), n));
  const follow = () => { for (const b of boxes) { b.box.disabled = !!whole && whole.box.checked; if (b.box.disabled) b.box.checked = true; } };
  if (whole) whole.box.addEventListener("change", follow);
  follow();
  const form = h("form", { class: "app-person", novalidate: true, "data-code": code.id },
    h("p", { class: "app-who app-person-who" }, h("b", { text: code.name || code.email || "" }), h("span", { text: code.email || "" })),
    h("label", { class: "app-field" }, h("span", { text: say("role") }), dropdown(role)),
    h("fieldset", { class: "app-grant" }, h("legend", { text: say("projects") }), whole ? whole.label : null, boxes.map((b) => b.label)));
  const asked = () => whole && whole.box.checked ? { space: true } : { projects: boxes.filter((b) => b.box.checked).map((b) => b.box.value) };
  const who = String(code.name || code.email || "").trim().split(/[\s@]/)[0];
  const keep = saver(form, {
    pause: ROW_PAUSE,
    done: say("access_saved", { name: who }),
    send: () => call("PATCH", at("/codes/" + code.id), { role: role.value, grant: asked() }).then(() => "", (err) => {
      if (signedOut(err)) throw { quiet: true };
      throw plain(err, err.status === 400 || err.status === 403 || err.status === 409 ? err.message : problem(err));
    }),
    ready: () => {
      const g = asked();
      return g.space || g.projects.length ? null : say("people_empty");
    },
  });
  form.addEventListener("change", () => keep.soon());
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    keep.now();
  });
  return h("li", { class: "app-person-row" }, form);
}

function signOut() {
  return call("POST", "/_p99/app/signout").catch(() => null).then(() => {
    forgetAll();
    history.replaceState(null, "", HOME);
    signIn();
  });
}

function route() {
  const hash = location.hash;
  const old = /^#space=(.+)$/.exec(hash);
  if (old) {
    go(HOME, false, null);
    leaveBoard();
    return board();
  }
  S.path = here();
  if (hash === "#profile") {
    history.replaceState(null, "", location.pathname + "?view=me");
    return board(pathKey());
  }
  return board(pathKey());
}

function pathKey() {
  const m = CARD_AT.exec(location.pathname);
  return m ? m[1].toUpperCase() : null;
}

function reached() {
  return [{
    handle: SHEET,
    names: [S.space && S.space.space && S.space.space.slug],
    held: (key) => [...S.boards.values()].flatMap((v) => v.d.cards).find((c) => c.key === key),
    ask: (keys) => api("GET", "/known?keys=" + keys.join(",")),
    url: cardLink,
    at: (url, space) => (!space && new URL(url).origin === location.origin) || (!!S.shared && url.toLowerCase().startsWith(S.shared)),
  }];
}

function visit(found) {
  K.further(HOME + found.key);
  openItem(found.key);
}

function cardLink(key) {
  return location.origin + HOME + key;
}

function showKey(key) {
  if (pathKey() === key) return;
  if (!key) return go(HOME, false, null);
  if (history.state && history.state.p99new) go(HOME + key, false, { p99back: 1 });
  else if (pathKey()) go(HOME + key, false);
  else go(HOME + key, true, { p99back: 1 });
}

addEventListener("hashchange", () => { if (root.dataset.screen !== "signin") route(); });
addEventListener("popstate", () => { if (root.dataset.screen !== "signin" && here() !== S.path) route(); });
addEventListener("pageshow", (e) => {
  if (!e.persisted) return;
  settle();
  if (root.dataset.screen !== "signin") call("GET", "/_p99/app/spaces").then(() => {}, signedOut);
});
const invited = /^#p99=/.test(location.hash);
if (invited) history.replaceState(null, "", location.pathname + location.search);
const hop = /^#hop=([A-Za-z0-9_-]{43})?$/.exec(location.hash);
if (hop) {
  history.replaceState(null, "", location.pathname + location.search);
  waiting("board");
  setTimeout(settle, HAND_HOLD_MS);
  (hop[1] ? call("POST", "/_p99/app/hop", { ticket: hop[1] }) : Promise.resolve()).then((r) => { keepFor(r); route(); }, route);
} else if (root.dataset.screen === "signin") signIn(null, invited);
else route();

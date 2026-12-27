import look, { APP_DOWNLOAD, deepFocus } from "/_p99/look.js?v=__P99_VERSION__";
import { chipLetters, initialsOfName } from "/_p99/avatar.js?v=__P99_VERSION__";
import { FAN_OPEN_MS, MOST_PROJECTS, spaceFan, dropdown, glyph, lookRadios, sortable, pressing, shortNum, watchBack, len, scrolling, unit } from "/_p99/sheet.js?v=__P99_VERSION__";
import { agentOf, agentSvg } from "/_p99/agents.js?v=__P99_VERSION__";
import { B, EASE, SAID, WORDS, addPlaces, adds, ago, awaited, closes, cls, disc, h, icon, inSpace, laneAt, lanes, live, markDot, narrow, note, openCount, person, projectColour, projectIcon, spaceIcon, put, qs, real, said, spaceBadge, spaceColour, spacesNow, t, waitingCards, who } from "/_p99/board-kit.js?v=__P99_VERSION__";
import { HOLD_MS, fuzzy, go, noteView, paint } from "/_p99/board.js?v=__P99_VERSION__";

const FOLD_KEYS = { forgotten: "p99:forgotten", archived: "p99:archived", spaces: "p99:forgotten-spaces" };
function foldKey(k) { return FOLD_KEYS[k] || "p99:fold:" + k; }

function readFolds() {
  return new Proxy({}, { get: (x, k) => { try { return localStorage.getItem(foldKey(String(k))) === "open"; } catch (e) { return false; } } });
}

function setFold(k, open) {
  try { if (open) localStorage.setItem(foldKey(k), "open"); else localStorage.removeItem(foldKey(k)); } catch (x) {}
}

const RAIL_KEY = "p99:rail";

export function railFolded() {
  try { return localStorage.getItem(RAIL_KEY) === "folded"; } catch (e) { return false; }
}

export function foldRail(focus) {
  if (cls() !== "wide") return false;
  const on = !railFolded();
  try { if (on) localStorage.setItem(RAIL_KEY, "folded"); else localStorage.removeItem(RAIL_KEY); } catch (e) {}
  B.el.setAttribute("data-fold-ease", "");
  markFold();
  paint();
  if (focus) requestAnimationFrame(() => { const b = B.root.querySelector(on ? ".irail .unfold-rail" : ".rail .fold-rail"); if (b) b.focus({ preventScroll: true }); });
  return true;
}

export function markFold() {
  if (!B.el) return;
  const on = railFolded();
  B.el.toggleAttribute("data-fold", on);
  const wide = cls() === "wide";
  B.rail.inert = wide && on;
  B.irail.inert = wide && !on;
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

function brand(size) {
  return h("div", { class: "brand" }, h("img", { src: "/_p99/art/p99-64.png?v=__P99_VERSION__", alt: "", width: size, height: size, style: { "--s": len(size) } }), h("b", { text: "P99" }));
}

function myRole() {
  const w = spacesNow();
  const mine = w ? w.spaces.filter((s) => s.joined && (!w.pick || s.handle === w.pick)) : [];
  const roles = [...new Set((mine.length ? mine : [meNow()]).map((s) => s.role).filter(Boolean))];
  return roles.length ? ["owner", "editor", "viewer"].filter((r) => roles.includes(r)).map((r) => t("role_" + r)).join(", ") : t("me");
}

function lookBar(auto) {
  const me = meNow();
  return h("div", { class: "lookbar" },
    h("button", { type: "button", class: "me-row", "aria-current": String(B.view === "me"), title: [me.name && me.name !== me.username ? me.name : "", me.username ? "@" + me.username : "", t("me")].filter(Boolean).join(" · "), onclick: () => go("me") },
      disc(me, 34), h("span", { class: "grow" }, h("b", { class: "el", text: me.username || me.name || t("me") }), h("span", { class: "small faint el", text: myRole() }))),
    cogButton(),
    themeSeg(auto));
}

export function meNow() {
  const me = (B.ctx && B.ctx.me) || {};
  const p = typeof B.ctx.profile === "function" ? B.ctx.profile() : null;
  return Object.assign({}, me, p || {});
}

export function fanOf(slot, size, most, order, tight) {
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
  for (const i of el.querySelectorAll("i[data-space]")) spaceIcon(i, i.dataset.space);
  const rec = { el, shown: !!(run || (was && was.shown)) };
  if (open) el.addEventListener("animationstart", () => { rec.shown = true; });
  if (slot) B.fans[slot] = rec;
  return el;
}

function inviteCount() {
  const w = spacesNow();
  return w && Number.isInteger(w.invites) && w.invites > 0 ? w.invites : 0;
}

export function inviteBadge(cls) {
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
    const cur = s.now.includes(p.name) && B.view === "board";
    const tint = projectColour(p.tint, p.space);
    const label = s.grouped ? p.short : p.label;
    if (compact) return h("button", { type: "button", class: "spot", "data-project": p.name, "data-space": p.space, "aria-pressed": String(cur), title: p.label + (p.open ? " · " + t("open_n", { n: p.open }) : ""), style: { "--pi": tint }, onclick: () => { if (!B.swallow) pickProject(p.name); } }, projectIcon(h("span", { class: "pi" }, chipLetters(initialsOfName(label))), p.tint, p.space));
    return h("button", { type: "button", class: "rrow" + (quiet ? " quiet" : ""), "data-project": p.name, "data-name": p.name, "data-space": p.space, "aria-pressed": String(cur), title: s.tip ? s.tip(p.name) : null, style: { "--pi": tint }, onclick: () => { if (!B.swallow) pickProject(p.name); } }, projectIcon(h("span", { class: "dot" }), p.tint, p.space), h("span", { class: "el", text: label }), quiet && s.grouped ? h("span", { class: "rnote small faint el", text: p.group }) : null, p.open ? h("span", { class: "pill", text: shortNum(p.open) }) : null);
  };
  let group = null;
  for (const p of s.list) {
    if (s.grouped && p.space !== group) {
      group = p.space;
      rows.push(compact ? h("span", { class: "sgroup", "data-group": p.space, title: p.group }, spaceBadge(p.space, p.group, 28)) : h("div", { class: "rgroup", "data-group": p.space }, spaceBadge(p.space, p.group, 8, true), h("span", { class: "el", text: p.group })));
    }
    rows.push(rowOf(p));
  }
  const fold = (key, list, label, tip, ic) => {
    if (!list.length) return;
    const shown = !!readFolds()[key] || list.some((p) => s.now.includes(p.name));
    if (compact) {
      rows.push(h("button", { type: "button", class: "spot", "data-fold": key, title: label + " · " + list.length, "aria-expanded": String(shown), onclick: (e) => foldPicker(label, list, e.currentTarget) }, icon(ic, 22)));
      return;
    }
    rows.push(h("button", { type: "button", class: "rrow fold" + (rows.folds ? "" : " first"), "data-fold": key, title: tip, "aria-expanded": String(shown), onclick: () => { setFold(key, !shown); paint(); } }, icon(ic, 18), h("span", { class: "el", text: label }), h("span", { class: "pill", text: shortNum(list.length) }), icon("fold", 14)));
    rows.folds = true;
    if (shown) for (const p of list) rows.push(rowOf(p, true));
  };
  fold("forgotten", s.forgotten || [], t("forgotten"), t("forgotten_tip"), "waiting");
  fold("archived", s.archived || [], t("archived"), t("archived_tip"), "archive");
  return rows;
}

function foldPicker(label, list, anchor) {
  const s = B.strip;
  picker({ title: label, entries: list.map((p) => ({ value: p.name, label: s.grouped ? p.short : p.label, note: [s.grouped ? p.group : "", p.open ? t("open_n", { n: shortNum(p.open) }) : ""].filter(Boolean).join(" · "), current: s.now.includes(p.name), toggle: true, project: p.tint, space: p.space, tint: projectColour(p.tint, p.space) })), anchor: anchor instanceof Element ? anchor : null, on: chosenNow, pick: (e) => pickProject(e.value) });
}

function chosenNow(id) { return !!B.strip && B.strip.now.includes(id); }

function pickProject(id) {
  const s = B.strip;
  const on = chosenNow(id);
  if (id && !on && s && s.now.length >= MOST_PROJECTS) return note(t("most_projects", { n: MOST_PROJECTS }));
  const shown = B.view === "board" || !!over;
  B.view = "board";
  B.kind = B.kind || "";
  if (s && s.pick) {
    if (!id) { if (B.ctx.every && s.now.length) B.ctx.every(); else paint(); }
    else if (!on || shown) {
      s.now = on ? s.now.filter((x) => x !== id) : [...s.now, id];
      s.pick(s.now);
    }
  }
  noteView(true);
  paint();
}

export function paintRail() {
  if (cls() !== "wide") return put(B.rail, );
  const some = awaited();
  const all = openCount(live);
  const nw = waitingCards().length;
  const s = B.strip;
  const rows = projectRows(false);
  const was = B.rail.querySelector(".rscroll");
  const top = was ? was.scrollTop : 0;
  put(B.rail, 
    h("div", { class: "rhead" }, brand(28), h("button", { type: "button", class: "btn icon fold-rail", "data-go": "fold", title: t("fold_rail") + "  [", "aria-label": t("fold_rail"), "aria-keyshortcuts": "[", onclick: () => foldRail(true) }, icon("rail_fold", 18))),
    spaceButton(false),
    h("button", { type: "button", class: "rrow rview", "data-go": "board", "aria-current": String(B.view === "board"), onclick: () => go("board") }, icon("board"), h("span", { class: "el", text: t("board") })),
    h("button", { type: "button", class: "rrow rview", "data-go": "waiting", "aria-current": String(B.view === "waiting"), onclick: () => go("waiting") }, icon("waiting"), h("span", { class: "el", text: t("waiting_on_you") }), some ? null : h("span", { class: "pill filled", text: shortNum(nw) })),
    s ? h("div", { class: "rlabel" }, h("span", { class: "el", text: t("projects") }), adds() ? h("button", { type: "button", class: "btn ghost icon add-project", "data-go": "new-project", title: t("new_project"), onclick: (e) => newProject(e.currentTarget) }, icon("plus"), h("span", { class: "sr", text: t("new_project") })) : null) : null,
    s ? h("button", { type: "button", class: "rrow", "data-project": "", "aria-current": String(!s.now.length && B.view === "board"), onclick: () => pickProject("") }, icon("all"), h("span", { class: "el", text: t("all_projects") }), some ? null : h("span", { class: "pill", text: shortNum(all) })) : null,
    pane(h("div", { class: "rlist" }, rows)),
    h("div", { class: "rfoot" }, lookBar(t("system"))));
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
  const at = B.view + "|" + (w ? w.pick || "" : "");
  const now = B.strip ? B.strip.now : [];
  const last = B[slot];
  if (list.clientHeight > 0 && !(last && last.at === at && last.now.join("\n") === now.join("\n"))) {
    const eased = last !== undefined;
    B[slot] = { at, now };
    const to = now.filter((x) => !last || last.at !== at || !last.now.includes(x)).pop();
    const cur = to ? list.querySelector(`[data-project="${qs(to)}"][aria-pressed=true]`) : null;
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

export function railEdges() {
  if (!B.root) return;
  for (const list of B.root.querySelectorAll(".rscroll")) edges(list);
}

export function paintIrail() {
  if (cls() === "narrow") return put(B.irail, );
  const nw = awaited() ? 0 : waitingCards().length;
  const s = B.strip;
  const me = meNow();
  const was = B.irail.querySelector(".rscroll");
  const top = was ? was.scrollTop : 0;
  put(B.irail, 
    cls() === "wide" ? h("button", { type: "button", class: "spot unfold-rail", "data-go": "unfold", title: t("open_rail") + "  [", "aria-label": t("open_rail"), "aria-keyshortcuts": "[", onclick: () => foldRail(true) }, icon("rail_open", 22)) : null,
    spaceButton(true),
    h("button", { type: "button", class: "spot rview", "data-go": "board", "aria-current": String(B.view === "board"), title: t("board"), "aria-label": t("board"), onclick: () => go("board") }, icon("board", 22)),
    h("button", { type: "button", class: "spot rview", "data-go": "waiting", "aria-current": String(B.view === "waiting"), title: t("waiting_on_you"), "aria-label": t("waiting_on_you") + (awaited() ? "" : " " + nw), onclick: () => go("waiting") }, icon("waiting", 22), nw ? h("span", { class: "badge", text: shortNum(nw) }) : null),
    h("hr"),
    s ? h("button", { type: "button", class: "spot", "data-project": "", "aria-current": String(!s.now.length && B.view === "board"), title: t("all_projects"), "aria-label": t("all_projects"), onclick: () => pickProject("") }, icon("all", 22)) : null,
    pane(h("div", { class: "ilist" }, projectRows(true),
      s && adds() ? h("button", { type: "button", class: "spot add-project", "data-go": "new-project", title: t("new_project"), "aria-label": t("new_project"), onclick: (e) => newProject(e.currentTarget) }, icon("plus", 22)) : null)),
    h("hr"),
    h("button", { type: "button", class: "spot round", "data-go": "me", "aria-current": String(B.view === "me"), title: t("me"), "aria-label": t("me"), onclick: () => go("me") }, disc(me, 32)));
  settle(B.irail, top, "irailAt");
}

export function paintTabs() {
  if (!narrow()) return put(B.tabs, );
  const nw = awaited() ? 0 : waitingCards().length;
  put(B.tabs, [["board", t("board")], ["waiting", t("waiting")], ["search", t("search")], ["me", t("me")]].map(([id, n]) =>
    h("button", { type: "button", "data-go": id, "aria-current": String(B.view === id), onclick: () => go(id) }, id === "me" ? glyph("cog", 24) : icon(id, 24), h("span", { text: n }), id === "waiting" && nw ? h("span", { class: "badge", text: shortNum(nw) }) : null)));
}

function roleSaid(p) {
  if (Array.isArray(p.roles) && p.roles.length > 1) return p.roles.map((r) => (r.projects ? t("role_in", { role: t("role_" + r.role), projects: r.projects.join(", ") }) : t("role_else", { role: t("role_" + r.role) }))).join(", ");
  return p.role ? t("role_" + p.role) : "";
}

export function mePage() {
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
    cls() === "wide" ? null : brand(36),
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
    mine && mine.more ? (mine.moreSaid ? section(mine.moreSaid, h("div", { class: "list mine" }, h("slot", { name: "me-more" }))) : h("div", { class: "section" }, h("slot", { name: "me-more" }))) : null,
    h("div", { class: "section actions" },
      h("button", { type: "button", class: "btn", text: t("keys"), onclick: keysSheet }),
      app ? h("a", { class: "btn", href: app.open, text: t("open_app") }) : null,
      app && APP_DOWNLOAD ? h("a", { class: "btn", href: app.get, target: "_blank", rel: "noopener", text: t("get_app") }) : null,
      typeof B.ctx.signOut === "function" ? h("button", { type: "button", class: "btn", text: t("sign_out"), "aria-describedby": "sign-out-help", onclick: (e) => pressing(e.currentTarget, () => B.ctx.signOut()) }) : null),
    typeof B.ctx.signOut === "function" ? h("p", { class: "shelp small faint", id: "sign-out-help", text: t("sign_out_help") }) : null,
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

export function startSort(e, row) {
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


export function projects(anchor) {
  const s = B.strip || (typeof B.ctx.strip === "function" && B.data ? B.ctx.strip(B.data.cards) : null);
  const w = spacesNow();
  const entries = [];
  const spaceLine = w && w.spaces.filter((x) => x.joined).length > 1 ? [{ value: "~space", label: t("spaces") + " · " + (w.pick ? (w.spaces.find((x) => x.handle === w.pick) || {}).name : t("all_spaces")), note: "", name: w.pick ? (w.spaces.find((x) => x.handle === w.pick) || {}).name : "", spot: w.pick || "" }] : [];
  if (s) {
    entries.push({ value: "", label: t("all_projects"), current: !s.now.length, note: awaited() ? "" : String(openCount(live)) });
    const label = (p) => s.grouped ? p.short : p.label;
    const where = (p, n) => [s.grouped ? p.group : "", n].filter(Boolean).join(" · ");
    let group = null;
    for (const p of s.list) {
      const head = s.grouped && p.space !== group ? p.group : null;
      group = p.space;
      entries.push({ heading: head, headSpace: head ? p.space : null, value: p.name, label: label(p), current: s.now.includes(p.name), toggle: true, note: p.open ? String(p.open) : "", project: p.tint, space: p.space, tint: projectColour(p.tint, p.space) });
    }
    for (const p of s.forgotten || []) entries.push({ value: p.name, label: label(p), current: s.now.includes(p.name), toggle: true, note: where(p, p.open ? String(p.open) : ""), project: p.tint, space: p.space, tint: projectColour(p.tint, p.space), forgot: true });
    (s.archived || []).forEach((p, i) => entries.push({ heading: i === 0 ? t("archived") : null, value: p.name, label: label(p), current: s.now.includes(p.name), toggle: true, note: where(p, ""), project: p.tint, space: p.space, tint: projectColour(p.tint, p.space) }));
  }
  if (s && adds()) entries.push({ value: "~new", label: t("new_project"), icon: "plus", tone: "add" });
  entries.push(...spaceLine);
  if (!entries.length) return;
  picker({ title: s ? s.title || t("filter_project") : t("spaces"), search: entries.length > 8, entries, anchor: anchor instanceof Element ? anchor : null, on: chosenNow, pick: (e) => {
    if (e.value === "~space") return (B.ctx.pick || B.ctx.spaces || (() => {}))();
    if (e.value === "~new") return newProject(anchor instanceof Element ? anchor : null);
    pickProject(e.value);
  } });
}

export let over = null;

export function shutOver() {
  const o = over;
  if (!o) return;
  over = null;
  o.unwatch();
  removeEventListener("keydown", o.keys, true);
  if (o.anchor) o.anchor.setAttribute("aria-expanded", "false");
  o.back.classList.add("out");
  setTimeout(() => o.back.remove(), 160);
  const back = o.from && (o.from.isConnected ? o.from : redrawn(o.from));
  if (back) back.focus({ preventScroll: true });
}

function redrawn(e) {
  const card = e.closest(".p99-card[data-id]"), keep = e.closest("[data-keep]");
  const now = card ? B.content.querySelector(`.p99-card[data-id="${qs(card.dataset.id)}"]`) : keep && B.root.querySelector(`[data-keep="${qs(keep.dataset.keep)}"]`);
  return now && e !== card && e.matches(".more") ? now.querySelector(".more") || now : now;
}

export function overlay(title, body, focus, o = {}) {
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
  const w = Math.min(Math.max(at.width, (box.querySelector(".counts") ? 320 : 240) * unit()), frame.width - 16);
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

function ticked(b, on) {
  if (b.getAttribute("aria-selected") === String(on)) return;
  b.setAttribute("aria-selected", String(on));
  if (!on) return b.querySelector(":scope>.tick").remove();
  b.append(icon("tick", 16));
  b.lastChild.classList.add("tick");
}

export function picker(o) {
  if (!B.el) return;
  let at = Math.max(0, o.cursor ?? o.entries.filter((e) => !e.heading || e.value !== undefined).findIndex((e) => e.current));
  let typed = "";
  let typedAt = 0;
  const items = [];
  const list = h("ul", { class: "plist", role: "listbox", "aria-multiselectable": o.on ? "true" : null });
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
    const dot = entry.mark ? entry.mark : entry.icon ? icon(entry.icon, 18) : entry.tint ? projectIcon(h("span", { class: "dot", style: { "--pi": entry.tint } }), entry.project, entry.space) : entry.spot !== undefined ? (entry.spot ? spaceBadge(entry.spot, entry.name || entry.label, 24) : fanOf("", 24, 5)) : null;
    const count = !!entry.note && !entry.why && /^\d+$/.test(entry.note);
    const b = h("button", { type: "button", class: "prow", role: "option", "aria-selected": String(!!entry.current), "aria-label": entry.aria || null, "data-value": entry.value, "data-forgot": entry.forgot ? "" : null },
      dot, h("span", { class: "grow" }, h("span", { class: "el lab", text: entry.label || "" }), entry.why || (entry.note && !count) ? h("span", { class: "small faint el", title: entry.why || null, text: entry.note || "" }) : null),
      count ? h("span", { class: "pnum small faint", text: shortNum(Number(entry.note)) }) : null,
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
    if (b && o.on && b.p99Entry.toggle) {
      o.pick(b.p99Entry, items.indexOf(b));
      for (const x of items) if (x.p99Entry.toggle || x.p99Entry.value === "") ticked(x, x.p99Entry.toggle ? o.on(x.p99Entry.value) : !items.some((y) => y.p99Entry.toggle && o.on(y.p99Entry.value)));
      return;
    }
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

export function keysSheet() {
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

export const FRAME_CSS = `
.rail,.irail{--fan-ring:var(--d-rail)}
.space:hover,.prow[data-cursor],.prow:hover{--fan-ring:var(--d-raised)}
.brand{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0;font-size:calc(17*var(--u));letter-spacing:.01em}
.brand img{flex:none;display:block;width:var(--s);height:var(--s);border-radius:var(--d-r-chip)}
.brand b{font-weight:700}
.page .brand{font-size:calc(20*var(--u));padding:0 calc(4*var(--u))}
.page .brand+.section{margin-top:calc(14*var(--u))}
.field::placeholder{color:var(--d-faint);opacity:1}
.lookbar{display:flex;flex-wrap:wrap;align-items:center;gap:calc(10*var(--u)) calc(4*var(--u))}
.lookbar .me-row{flex:1 1 0;min-width:0}
.lookbar .looks{flex:1 0 100%}
.lookbar .looks button{flex:1;width:auto}
.looks{display:flex;gap:calc(2*var(--u));padding:calc(2*var(--u));border-radius:var(--d-r-control);background:var(--d-raised)}
.looks button{display:grid;place-items:center;width:calc(32*var(--u));height:calc(28*var(--u));min-height:0;padding:0;border:0;border-radius:var(--d-r-chip);background:transparent;color:var(--d-soft);transition:background-color .16s ${EASE},color .16s ${EASE}}
.looks button:hover{color:var(--d-ink)}
.looks button[aria-checked=true]{background:var(--d-accent);color:var(--d-on-accent)}
.looks-list .looks{display:inline-flex}
.looks-list .p99-dd+.p99-dd{border-top:1px solid var(--d-hair)}
.btn.cog{flex:none;color:var(--d-soft)}
.btn.cog .i{width:calc(18*var(--u))!important;height:calc(18*var(--u))!important}
@media (pointer:coarse){.looks button{width:var(--touch);height:var(--touch)}.btn.cog{width:var(--touch);height:var(--touch);min-width:var(--touch)}}
.plist li[data-movable]{display:flex;align-items:stretch;gap:calc(2*var(--u))}
.plist li[data-movable] .prow{flex:1;min-width:0}
.plist li.sorting{position:relative;z-index:2}
.plist li.sorting .p99-drag-grip{cursor:grabbing}
.phelp{margin:0;padding:calc(4*var(--u)) calc(16*var(--u)) 0}
.shelp{margin:calc(6*var(--u)) calc(4*var(--u)) 0}
.srow[data-movable]{justify-content:space-between}
.srow[data-movable] .who-name{min-width:0}
.srow.sorting{position:relative;z-index:2;background:var(--d-panel);box-shadow:0 4px 14px var(--d-shadow)}
.srow[data-movable]:focus-visible{background:color-mix(in srgb,currentColor 8%,transparent)}
.rail,.irail{flex:none;display:none;flex-direction:column;background:var(--d-rail);border-right:1px solid var(--d-hair);min-height:0}
.rail{width:calc(234*var(--u));padding:calc(14*var(--u)) calc(14*var(--u)) calc(12*var(--u));gap:calc(3*var(--u));overflow:hidden}
.irail{width:calc(64*var(--u));padding:calc(12*var(--u)) 0;align-items:center;gap:calc(6*var(--u));overflow:hidden}
.rpane{position:relative;flex:1 1 auto;min-height:0;display:flex;flex-direction:column;align-self:stretch}
.rscroll{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:calc(2*var(--u))}
.rail .rpane{margin:0 calc(-14*var(--u))}
.rail .rscroll{padding:0 calc(14*var(--u));scrollbar-width:thin}
.irail .rscroll{align-items:center;scrollbar-width:none}
.irail .rscroll::-webkit-scrollbar{display:none}
.rfade{position:absolute;left:0;right:0;height:calc(28*var(--u));pointer-events:none;opacity:0;transition:opacity .2s ${EASE}}
.rfade.fade-up{top:0;background:linear-gradient(var(--d-rail),color-mix(in srgb,var(--d-rail) 0%,transparent))}
.rfade.fade-down{bottom:0;background:linear-gradient(color-mix(in srgb,var(--d-rail) 0%,transparent),var(--d-rail))}
.rpane[data-above] .fade-up,.rpane[data-below] .fade-down{opacity:1}
.space{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(52*var(--u));padding:0 calc(8*var(--u));border-radius:var(--d-r-control);border:0;background:transparent;text-align:left;margin-bottom:calc(10*var(--u));width:100%;flex:none;transition:background-color .14s ${EASE}}
.space:hover{background:var(--d-raised)}
.space .n{font-weight:600;font-size:calc(15*var(--u))}
.rrow{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(36*var(--u));padding:0 calc(8*var(--u)) 0 calc(10*var(--u));border-radius:var(--d-r-control);border:0;background:transparent;color:var(--d-soft);text-align:left;width:100%;flex:none;font-weight:500;transition:background-color .14s ${EASE},color .14s ${EASE}}
@media (pointer:coarse){.rrow{min-height:var(--touch)}}
.rrow:hover{background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.rrow:is([aria-current=true],[aria-pressed=true]){background:color-mix(in srgb,var(--d-accent) 15%,transparent);color:var(--d-ink);font-weight:600}
.rrow.rview[aria-current=true],.spot.rview[aria-current=true]{background:color-mix(in srgb,var(--d-accent) 15%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--d-accent) 45%,transparent);color:var(--d-ink)}
.rview[aria-current=true]>.i{color:var(--d-accent)}
.rrow .pill:not(.filled){background:none;padding:0 calc(4*var(--u));font-weight:500}
.rrow .dot{width:calc(8*var(--u));height:calc(8*var(--u));border-radius:50%;margin:0 calc(6*var(--u));flex:none;background:var(--pt)}
.rrow .el{flex:1}
.rrow.quiet{color:var(--d-faint)}
.rrow.fold svg:last-child{transition:transform .16s ${EASE}}
.rrow.fold[aria-expanded=false] svg:last-child{transform:rotate(-90deg)}
.rrow.fold.first{position:relative;margin-top:calc(17*var(--u))}
.rrow.fold.first::before{content:"";position:absolute;left:0;right:0;top:calc(-9*var(--u));height:1px;background:var(--d-hair)}
.rrow.sorting{background:var(--d-panel);box-shadow:0 4px 14px var(--d-shadow);position:relative;z-index:1}
.rlist{display:flex;flex-direction:column;gap:calc(2*var(--u))}
.rgroup{display:flex;align-items:center;gap:calc(16*var(--u));margin:calc(10*var(--u)) 0 calc(2*var(--u));padding:0 calc(8*var(--u)) 0 calc(16*var(--u));min-height:calc(24*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.rgroup .sbadge[data-pic]{--s:calc(20*var(--u))!important;margin:0 calc(-6*var(--u))}
.rrow .rnote{flex:none;max-width:45%}
.sgroup{display:flex;justify-content:center;margin:calc(8*var(--u)) 0 0;padding:calc(8*var(--u)) 0}
.sgroup .sbadge{font-size:calc(12*var(--u))}
.rlabel{flex:none;display:flex;align-items:center;justify-content:space-between;min-height:calc(28*var(--u));margin:calc(14*var(--u)) 0 calc(2*var(--u));padding:0 calc(4*var(--u)) 0 calc(10*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.rfoot{flex:none;margin-top:calc(8*var(--u));padding-top:calc(10*var(--u));border-top:1px solid var(--d-hair)}
.irail hr{border:0;border-top:1px solid var(--d-hair);margin:0;width:100%}
.irail hr{width:calc(28*var(--u))}
.me-row{display:flex;align-items:center;gap:calc(10*var(--u));min-height:calc(48*var(--u));padding:0 calc(6*var(--u));text-align:left;border-radius:var(--d-r-control);border:0;background:transparent;width:100%}
.me-row b{font-weight:600}
.me-row:hover,.me-row[aria-current=true]{background:var(--d-raised)}
.spot{position:relative;flex:none;width:var(--ctl);height:var(--ctl);border-radius:50%;margin:calc(8*var(--u)) 0;border:0;background:transparent;color:var(--d-soft);display:grid;place-items:center}
.spot:hover{background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.spot:is([aria-current=true],[aria-pressed=true]){background:color-mix(in srgb,var(--d-accent) 15%,transparent);color:var(--d-ink)}
.spot.round{border-radius:50%}
.spot .sbadge{width:var(--ctl);height:var(--ctl);font-size:calc(11*var(--u))}
.spot .pi{width:var(--ctl);height:var(--ctl);border-radius:50%;font-size:calc(11*var(--u));display:grid;place-items:center;font-size:calc(12*var(--u));font-weight:700;background:var(--pg);color:var(--pt)}
.spot[aria-pressed=true] .pi{box-shadow:0 0 0 2px var(--d-accent)}
.spot .badge{position:absolute;right:calc(-8*var(--u));top:calc(-7*var(--u));min-width:calc(18*var(--u));height:calc(18*var(--u));box-sizing:border-box;padding:0 calc(4*var(--u));border-radius:var(--d-r-chip);background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700;display:grid;place-items:center}
.spot .badge.invites{right:calc(-4*var(--u));top:calc(-4*var(--u));box-shadow:0 0 0 2px var(--d-panel)}
.ilist{display:flex;flex-direction:column;gap:calc(6*var(--u));align-items:center}
.rhead{display:flex;align-items:center;justify-content:space-between;gap:calc(4*var(--u));min-height:calc(32*var(--u));margin-bottom:calc(6*var(--u));padding-left:calc(8*var(--u));flex:none}
.rhead .fold-rail{flex:none;width:var(--ctl);height:var(--ctl);min-width:var(--ctl);border-radius:50%;border:0;background:transparent;color:var(--d-faint)}
.rhead .fold-rail:hover{color:var(--d-soft);background:color-mix(in srgb,var(--d-raised) 70%,transparent)}
.rhead .fold-rail .i{width:calc(18*var(--u))!important;height:calc(18*var(--u))!important}
.p99-board[data-cls=wide] .irail{display:flex;width:0;padding-left:0;padding-right:0;opacity:0;visibility:hidden;border-right-width:0;overflow:hidden}
.p99-board[data-cls=wide][data-fold] .irail{width:calc(64*var(--u));opacity:1;visibility:visible;border-right-width:1px}
.p99-board[data-cls=wide][data-fold] .rail{margin-left:calc(-234*var(--u));opacity:0;visibility:hidden}
.p99-board[data-fold-ease] .rail{transition:margin-left .2s ${EASE},opacity .2s ${EASE},visibility .2s}
.p99-board[data-fold-ease] .irail{transition:width .2s ${EASE},opacity .2s ${EASE},visibility .2s}
.list{background:var(--d-panel);border:1px solid var(--d-hair);border-radius:var(--d-r-menu);overflow:hidden}
.list.pad{padding:calc(10*var(--u))}
.list.mine{overflow:visible}
.section{margin-top:calc(24*var(--u))}
.section>.lbl{font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint);min-height:calc(28*var(--u));display:flex;align-items:center;padding:0 calc(4*var(--u))}
.section.actions{display:flex;flex-wrap:wrap;gap:calc(8*var(--u));align-items:center}
.srow{display:flex;align-items:center;justify-content:space-between;min-height:calc(52*var(--u));padding:calc(6*var(--u)) calc(16*var(--u));border:0;border-bottom:1px solid var(--d-hair);gap:calc(12*var(--u));width:100%;background:transparent;text-align:left}
.srow:last-child{border-bottom:0}
.srow.link:hover{background:color-mix(in srgb,var(--d-raised) 45%,transparent)}
.who-name{display:flex;align-items:center;gap:calc(10*var(--u));min-width:0}
.profile{display:flex;align-items:center;gap:calc(16*var(--u));min-height:calc(96*var(--u));padding:0 calc(4*var(--u))}
.profile .uname{font-size:calc(20*var(--u));font-weight:600}
.ver{margin:calc(24*var(--u)) calc(4*var(--u))}
.keys{display:flex;gap:calc(4*var(--u))}
kbd{display:inline-grid;place-items:center;min-width:calc(22*var(--u));height:calc(22*var(--u));padding:0 calc(5*var(--u));border-radius:var(--d-r-chip);border:1px solid var(--d-hair);background:var(--d-raised);font:600 calc(11*var(--u))/1 var(--font-mono,"P99 Mono",ui-monospace,monospace);color:var(--d-soft)}
.tabs{flex:none;display:none;height:calc(58*var(--u) + var(--sb));padding-bottom:var(--sb);background:var(--d-panel);border-top:1px solid var(--d-hair)}
.tabs button{flex:1;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:calc(3*var(--u));font-size:calc(11*var(--u));color:var(--d-faint);position:relative;min-height:var(--touch)}
.tabs button[aria-current=true]{color:var(--d-accent);font-weight:600}
.tabs .badge{position:absolute;top:calc(5*var(--u));left:calc(50% + 4*var(--u));min-width:calc(20*var(--u));height:calc(20*var(--u));padding:0 calc(4*var(--u));border-radius:var(--d-r-chip);background:var(--d-accent);color:var(--d-on-accent);font-size:calc(11*var(--u));font-weight:700;display:grid;place-items:center;border:calc(2*var(--u)) solid var(--d-panel)}
.fab{display:none;position:absolute;right:calc(16*var(--u));bottom:calc(58*var(--u) + var(--sb) + 16*var(--u));width:calc(48*var(--u));height:calc(48*var(--u));border-radius:50%;border:0;background:var(--d-accent);color:var(--d-on-accent);place-items:center;box-shadow:0 4px 14px var(--d-shadow);z-index:3;transition:background-color .14s ${EASE}}
.fab:hover{background:var(--d-accent-hover)}
.fab:active{background:var(--d-accent-press)}
.over{position:fixed;inset:0;z-index:50;background:var(--d-scrim);display:flex;align-items:flex-start;justify-content:center;padding:12vh calc(16*var(--u)) calc(16*var(--u));animation:fade .16s ${EASE};transition:opacity .16s ${EASE}}
.over.out{opacity:0}
.p99-board:has(>.over) .notes{z-index:60}
.over.drop{background:transparent;display:block;padding:0;animation:none}
.over.drop .dialog.drop{position:absolute;max-height:min(60vh,420*var(--u));border-radius:var(--d-r-menu);box-shadow:0 12px 32px -8px var(--d-shadow),0 2px 6px var(--d-shadow);animation:drop .14s cubic-bezier(.33,1,.68,1);transform-origin:top center}
.over.drop .dialog.drop[data-from=below]{transform-origin:bottom center}
.over.drop.out .dialog.drop{transform:translateY(calc(-4*var(--u))) scale(.98);transition:transform .14s cubic-bezier(.33,1,.68,1)}
.over.drop .dialog.drop .dh{display:none}
.over.drop .plist{padding:calc(6*var(--u))}
@keyframes drop{from{opacity:0;transform:translateY(calc(-4*var(--u))) scale(.98)}}
.prow .tick{flex:none;color:var(--d-accent)}
.prow[data-tone=bad]{color:var(--d-bad)}
.prow[data-tone=add]{color:var(--d-accent)}
.rlabel .add-project{color:var(--d-soft)}
.rlabel .add-project:hover{color:var(--d-accent)}
.spot.add-project{color:var(--d-accent)}
.why .said{margin:0;color:var(--d-bad)}
@keyframes fade{from{opacity:0}}
.dialog{width:min(440*var(--u),100%);max-height:76vh;display:flex;flex-direction:column;background:var(--d-panel);border:1px solid var(--d-hair);border-radius:var(--d-r-menu);box-shadow:0 20px 60px var(--d-shadow);outline:none;overflow:hidden}
.dh{flex:none;display:flex;align-items:center;gap:calc(8*var(--u));min-height:calc(52*var(--u));padding:0 calc(6*var(--u)) 0 calc(16*var(--u));border-bottom:1px solid var(--d-hair)}
.dh h3{margin:0;font-size:calc(15*var(--u));font-weight:600;flex:1}
.dh h3>.p99-tick{margin-right:calc(8*var(--u))}
@media (pointer:coarse){.dh{padding-right:calc(8*var(--u))}}
.pbody{display:flex;flex-direction:column;min-height:0;overflow:hidden}
.pbody>.field{margin:calc(10*var(--u)) calc(12*var(--u)) calc(4*var(--u));width:auto}
.plist{list-style:none;margin:0;padding:calc(6*var(--u));overflow-y:auto;min-height:0}
.phead.pgroup{display:flex;align-items:center;gap:calc(8*var(--u))}
.phead.pgroup .sbadge{font-size:calc(8*var(--u));letter-spacing:0}
.phead{margin:0;padding:calc(10*var(--u)) calc(10*var(--u)) calc(4*var(--u));font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.prow{display:flex;align-items:center;gap:calc(10*var(--u));width:100%;min-height:calc(36*var(--u));padding:calc(4*var(--u)) calc(10*var(--u)) calc(4*var(--u)) calc(12*var(--u));border:0;border-radius:var(--d-r-chip)!important;background:transparent;text-align:left;margin-bottom:calc(2*var(--u))}
@media (pointer:coarse){.prow{min-height:var(--touch)}}
.prow[data-cursor],.prow:hover{background:var(--d-raised)}
.prow[aria-selected=true]{color:var(--d-accent)}
.prow[aria-selected=true] .lab{font-weight:600}
.prow .i{flex:none;color:var(--d-soft)}
.prow .dot{flex:none;width:calc(10*var(--u));height:calc(10*var(--u));margin:0 calc(1*var(--u));border-radius:50%;background:var(--pt)}
.prow{position:relative}
.prow .pnum{flex:none;font-variant-numeric:tabular-nums}
.prow .counts{display:flex;gap:calc(8*var(--u));font-size:calc(12*var(--u));font-variant-numeric:tabular-nums}
.prow .counts .w{color:var(--d-bad)}
.prow .counts .o{color:var(--d-accent)}
.prow.fold{color:var(--d-soft)}
.prow.fold[aria-expanded=false] svg:last-child{transform:rotate(-90deg)}
.prow[data-forgot] .lab{color:var(--d-soft)}
li.sorting .prow{background:var(--d-raised);box-shadow:0 4px 14px var(--d-shadow)}
.pfoot{margin:0;padding:calc(8*var(--u)) calc(16*var(--u)) calc(12*var(--u))}
.pacts{display:flex;flex-wrap:wrap;gap:calc(8*var(--u));padding:calc(8*var(--u)) calc(12*var(--u)) 0}
.dialog.wide{width:min(560*var(--u),100%)}
.team{overflow-y:auto;padding-bottom:calc(12*var(--u))}
.team>*{flex-shrink:0}
.team .plist{overflow:visible;min-height:auto}
.team-top{display:flex;padding:calc(14*var(--u)) calc(16*var(--u)) calc(6*var(--u))}
.team>.phead{padding-inline:calc(16*var(--u))}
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
.srow.connhead{flex-wrap:wrap;gap:calc(2*var(--u)) calc(12*var(--u))}
.connhead .el{white-space:normal;overflow-wrap:anywhere}
.srow.conn{align-items:flex-start;padding-block:calc(10*var(--u))}
.srow.conn>.connmark{margin-top:calc(1*var(--u))}
.srow.conn>.btn,.srow.conn>.space-acts{align-self:center}
.connuses{display:flex;flex-wrap:wrap;gap:calc(6*var(--u));padding-top:calc(6*var(--u))}
.connuse{display:inline-flex;align-items:center;gap:calc(6*var(--u));min-width:0;max-width:100%;padding:calc(3*var(--u)) calc(9*var(--u)) calc(3*var(--u)) calc(5*var(--u));border-radius:var(--d-r-chip);background:var(--d-raised);color:var(--d-soft)}
.connone>.srow:last-child{border-bottom:1px solid var(--d-hair)}
.connplaces{padding-left:calc(46*var(--u));border-bottom:1px solid var(--d-hair)}
.srow.connplace{justify-content:flex-start;flex-wrap:nowrap;padding-left:0}
.srow.connplace>.btn{margin-left:auto}
.connplace:not([data-on])>:first-child{opacity:.55}
.connone:has(.connplaces)>.srow.conn{border-bottom:0}
@container p99 (max-width:30em){
  .connone>.srow.conn{flex-wrap:wrap}
  .connone>.srow.conn>.grow{flex-basis:calc(100% - 40*var(--u))}
  .connone>.srow.conn>.space-acts{flex-basis:100%;padding-left:calc(30*var(--u))}
  .conns .space-sure>.grow{flex-basis:100%}
}
[data-how] .i{color:var(--d-faint)}
[data-how][aria-expanded=true] .i{transform:rotate(180deg)}
.connmark{width:calc(18*var(--u));height:calc(18*var(--u))}
.connhow{display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(2*var(--u)) calc(16*var(--u)) calc(14*var(--u))}
.connline{display:flex;align-items:center;gap:calc(8*var(--u));min-width:0}
.connline code{flex:1;min-width:0;padding:calc(6*var(--u)) calc(10*var(--u));border-radius:var(--d-r-chip);background:var(--d-raised);font-family:var(--font-mono,"P99 Mono",ui-monospace,monospace);font-size:calc(12*var(--u));overflow-wrap:anywhere;user-select:all}
.connhow p{margin:0 0 calc(4*var(--u))}
.connhow ol{margin:0;padding-left:calc(22*var(--u));display:flex;flex-direction:column;gap:calc(4*var(--u))}
.connhow li .connline{margin-top:calc(6*var(--u))}
.team-sure{display:flex;flex-wrap:wrap;align-items:center;gap:calc(6*var(--u));padding:calc(8*var(--u)) calc(10*var(--u)) calc(8*var(--u)) calc(42*var(--u));background:color-mix(in srgb,var(--d-bad) 8%,transparent);border-radius:var(--d-r-card)}
.team-form{display:flex;flex-direction:column;gap:calc(8*var(--u));padding:calc(12*var(--u));margin:calc(8*var(--u)) calc(12*var(--u));border:1px solid var(--d-hair);border-radius:var(--d-r-menu);background:var(--d-ground)}
.team-two{display:flex;gap:calc(8*var(--u));flex-wrap:wrap}
.team-two .field{flex:1 1 calc(180*var(--u))}
.team-form .lbl{margin:calc(4*var(--u)) calc(2*var(--u)) 0;font-size:calc(11*var(--u));font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--d-faint)}
.team-roles{align-self:flex-start}
.team-scope{display:flex;flex-wrap:wrap;gap:calc(6*var(--u))}
.team-scope .chip{max-width:100%;height:auto;min-height:calc(28*var(--u));padding-block:calc(4*var(--u));line-height:1.3;white-space:normal;text-align:left}
@media (pointer:coarse){.section.actions{row-gap:var(--reach)}.team-scope{gap:var(--reach) calc(6*var(--u))}.team-acts{row-gap:var(--reach);padding-block:0 calc(8*var(--u))}}
.team-go{display:flex;align-items:center;justify-content:flex-end;gap:calc(8*var(--u));margin-top:calc(4*var(--u))}
.team-note{margin:calc(12*var(--u)) calc(16*var(--u))}
select.team-role{--sh:calc(28*var(--u));flex:none;height:calc(28*var(--u));border:1px solid var(--d-hair);background:var(--d-raised);padding:0 calc(12*var(--u));font-weight:600;font-size:calc(13*var(--u))}
.why{display:flex;flex-direction:column;gap:calc(10*var(--u));padding:calc(14*var(--u))}
.why .where{display:flex;flex-direction:column;gap:calc(6*var(--u))}
.why .where .p99-dd,.why .where .p99-dd-btn{width:100%}
.why .where .p99-dd-btn{justify-content:space-between}
.why .where select{--sh:var(--ctl);width:100%;height:var(--ctl);border:1px solid var(--d-hair);border-radius:var(--d-r-control);background-color:var(--d-raised);padding:0 calc(14*var(--u));font-weight:600}
.why .row{display:flex;align-items:center;justify-content:flex-end;gap:calc(8*var(--u))}
.keysheet{border:0;border-radius:0;overflow-y:auto;display:flex;gap:calc(28*var(--u));padding:calc(8*var(--u)) calc(20*var(--u)) calc(16*var(--u));max-height:min(72vh,720*var(--u));align-items:flex-start}
.keysheet .keycol{flex:1 1 0;min-width:0}
.keysheet .keygroup{padding:0 0 calc(14*var(--u))}
.keysheet h4{margin:calc(6*var(--u)) 0 calc(6*var(--u));font-size:calc(11*var(--u));font-weight:600;line-height:1.2;text-transform:uppercase;letter-spacing:.06em;color:var(--d-faint)}
.keysheet .srow{display:grid;grid-template-columns:calc(128*var(--u)) 1fr;gap:calc(12*var(--u));align-items:center;padding:calc(3*var(--u)) 0;min-height:0;border:0}
.keysheet .keys{display:flex;flex-wrap:wrap;gap:calc(4*var(--u))}
.keysheet .says{color:var(--d-soft);display:block;line-height:1.5}
.keysheet .says .p99-tick{display:inline-grid;vertical-align:calc(-3*var(--u));margin:0 calc(2*var(--u))}
@container p99 (min-width:85.7142em){
  .rail{display:flex}
}
@container p99 (min-width:50em) and (max-width:85.7128em){
  .irail{display:flex}
}
@container p99 (max-width:49.9984em){
  .tabs{display:flex}
  .fab{display:grid}
  .page[data-view=me] .inner{padding:calc(16*var(--u)) calc(14*var(--u)) 0}
  .over{align-items:flex-end;padding:0}
  .p99-board:has(>.over) .notes{top:calc(16*var(--u) + env(safe-area-inset-top,0px));bottom:auto}
  .dialog{width:100%;max-height:82vh;border-radius:var(--d-r-lane) var(--d-r-lane) 0 0;padding-bottom:var(--sb);border-width:1px 0 0}
}
@container p99 (max-width:17em){
  .tabs button{font-size:calc(8.5*var(--u));min-width:0}
  .page[data-view=me] .inner{padding-inline:0}
  .profile{flex-direction:column;align-items:flex-start}
  .srow{flex-wrap:wrap}
  .connspace>.srow.conn>.grow{flex-basis:calc(100% - 40*var(--u))}
  .connspace>.srow.conn>.btn{margin-left:calc(30*var(--u))}
}
`;

import sizing, { colourOf, syncColours } from "/_p99/look.js?v=__P99_VERSION__";
import { chipLetters, iconed, initialsOfName } from "/_p99/avatar.js?v=__P99_VERSION__";
import { desktopFirst, digits, h, isDesktopFirst, overOf, pressed, pressing, secret } from "/_p99/sheet.js?v=__P99_VERSION__";
import { LONGER, LONG_INPUT, ask, askCode, checkCode, forgetAll, many, typedCode, whyOf } from "/id/web/many.js?v=__P99_VERSION__";

const DOOR_KEY = "p99:door";
const ANSWER_MS = 15000;
const MOST = 20;
const ROLES = { owner: "Owner", editor: "Editor", viewer: "Viewer" };
const WORDS = {
  title: "{client} wants to connect to P99",
  signin_note: "Sign in to P99 to choose the spaces it may use. P99 mails you a 6‑digit code.",
  email: "E-mail",
  needs_email: "Enter your e-mail.",
  mail_me: "Mail me a code",
  code: "Code",
  code_title: "Check your mail",
  ...LONGER,
  code_note: "We mailed a 6‑digit code to {email}. It works once, for 10 minutes.",
  code_wrong: "That code is wrong or expired. Check the mail and try again.",
  capped: "Too many sign-in mails went out today. If a code still reached {email}, enter it here.",
  sign_in: "Sign in",
  other_email: "Use another e-mail",
  wait: "Loading your spaces…",
  signed_in: "Signed in as {email}.",
  sign_out: "Sign out",
  spaces: "Spaces it may use",
  spaces_note: "Take the tick off a space to leave it out. You can add it later.",
  none: "No space holds {email} yet. Ask the person who invited you for a P99 link.",
  invited: "A space invited you. Accept it on the shared board, then look again.",
  open_board: "Open the shared board",
  again: "Look again",
  checking: "Checking",
  locked: "Not open here yet",
  off: "Can't be added",
  enter_code: "Enter its code",
  join_note: "{host} asks for its own code: paste the P99 link you were sent, or its code.",
  join_code: "Code or link",
  join_totp: "Authenticator code",
  join_totp_note: "Enter the 6‑digit code your authenticator app shows for P99 {name}.",
  join_send: "Open {name}",
  code_refused: "That code doesn't open {name}: it's wrong, old or revoked. Ask whoever invited you for a new link.",
  totp_refused: "That authenticator code didn't work. Enter the one your app shows now.",
  old: "It runs an older P99. Its owner runs p99 deploy.",
  can: "What it can do",
  can_note: "It has your own rights in each space, and no more:",
  can_read: "Read the cards you can see, with their comments.",
  can_write: "Write comments, in your name and with its mark.",
  can_edit: "Where you are an Editor or Owner, file, move, assign and mark cards.",
  never: "It can never delete anything, invite anyone, or change people, projects or settings.",
  care: "Allow this only if you started it yourself, just now.",
  care_more: "{client} reads what people wrote on cards and can be misled by it. It can see every space you tick, so let it ask you before each change.",
  goes: "The answer goes to",
  until: "How it ends",
  until_where: "By itself after 90 days, or when you end it in P99, Settings, Agents.",
  have: "{client} is connected already",
  have_note: "End one you no longer use, or didn't make.",
  since: "Since {date}",
  used: "last used {date}",
  unused: "not used yet",
  end: "End",
  end_name: "End the connection of {date}",
  ended: "Ended.",
  cancel: "Cancel",
  allow: "Allow",
  pick_one: "Tick at least one space.",
  most: "Tick at most 20 spaces. You can use {client} with the others in a second connection.",
  going: "Connected",
  going_note: "Going back to {client}…",
  go_on: "Go on to {client}",
  missed: "Connected, with a space missing",
  missed_many: "Connected, with {n} spaces missing",
  missed_note: "Add it later in P99, Settings, Agents.",
  missed_note_many: "Add them later in P99, Settings, Agents.",
  none_yes: "Nothing was connected",
  none_yes_note: "No space said yes. Go back to {client} and connect again when this is solved.",
  too_old: "This page is too old",
  too_old_note: "It stays good for 10 minutes. Go back to {client} and connect again.",
  used_page: "This page was used already",
  used_note: "Go back to {client}. If it isn't connected, connect it again there.",
  back: "Back to {client}",
  broken: "This page can't go on",
  broken_note: "Go back to {client} and connect again.",
  no_answer: "It didn't answer.",
  failed: "Something went wrong; try again.",
  offline: "You're offline; try again when you're back.",
  limited: "Too many tries. Wait a minute, then try again.",
};

const root = document.getElementById("connect");
const ASKED = { ...root.dataset };
const head = document.querySelector(".way-head");
const S = { door: null, invites: 0, rows: new Map(), mine: [], prefs: {}, over: false };
const M = many({ dropped: () => {} });

function say(key, args) {
  const all = { client: ASKED.name, ...args };
  return WORDS[key].replace(/\{([a-z]+)\}/g, (m, k) => (k in all ? String(all[k]) : m));
}

function read(name) {
  try { return localStorage.getItem(name); } catch (x) { return null; }
}

function keepDoor(door) {
  S.door = door;
  try {
    if (door) localStorage.setItem(DOOR_KEY, JSON.stringify(door));
    else localStorage.removeItem(DOOR_KEY);
  } catch (x) {}
}

function doorOf() {
  try {
    const d = JSON.parse(read(DOOR_KEY) || "null");
    return d && typeof d.token === "string" ? d : null;
  } catch (x) { return null; }
}

const board = (method, path, body) => ask(path, method, body, S.door && S.door.token);
const lostSignIn = (e) => e && e.status === 401;

function problem(e) {
  if (!navigator.onLine) return say("offline");
  const over = overOf(e);
  if (over) return over;
  if (e && e.status === 429) return say("limited");
  return (e && e.status && e.message) || say("failed");
}

function show(screen, title, kids, focus) {
  if (S.over && screen !== "over") return;
  root.dataset.screen = screen;
  const h1 = h("h1", { id: "connect-title", tabindex: "-1", text: title });
  root.replaceChildren(h1, ...kids.filter(Boolean));
  document.title = title;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) root.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 240, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  (focus || h1).focus({ preventScroll: true });
  scrollTo({ top: 0 });
}

function sentence(text) {
  const said = String(text || "").trim();
  return said && said[0].toUpperCase() + said.slice(1) + (/[.!?…]$/.test(said) ? "" : ".");
}

function addressShown(address) {
  return h("code", null, address.split(/(?<=[^:/]\/)(?!\/)/).flatMap((part, i) => (i ? [h("wbr"), part] : [part])));
}

const note = (key, args) => h("p", { class: "soft", text: say(key, args) });
const fault = () => h("p", { class: "bad", role: "alert", hidden: true });
function tell(box, text) {
  box.textContent = text;
  box.hidden = !text;
}

function sendWhenFree(form, send, ready) {
  if (!form.isConnected || !ready()) return;
  if (pressed(send)) setTimeout(() => sendWhenFree(form, send, ready), 50);
  else form.requestSubmit();
}

function wait() {
  show("wait", say("title"), [h("p", { class: "soft", role: "status", "aria-busy": "true", text: say("wait") })]);
}

function over(title, text, more = [], state = "stopped") {
  S.over = true;
  head.dataset.state = state;
  show("over", say(title), [note(text), ...more, h("a", { class: "button main", href: ASKED.cancel, text: say("back") })]);
}

function signIn(was = "") {
  const email = h("input", { name: "email", type: "email", autocomplete: "username", inputmode: "email", required: true, maxlength: "254" });
  email.value = was;
  const error = fault();
  const send = h("button", { class: "main", type: "submit", text: say("mail_me") });
  const form = h("form", { novalidate: true }, h("label", null, say("email"), email), error, h("div", { class: "row way-end" }, h("a", { class: "button", href: ASKED.cancel, text: say("cancel") }), send));
  form.onsubmit = (event) => {
    event.preventDefault();
    if (pressed(send)) return;
    const typed = email.value.trim();
    if (!typed || !email.checkValidity()) {
      tell(error, say("needs_email"));
      return email.focus();
    }
    tell(error, "");
    pressing(send, () => askCode(typed).then((d) => codeScreen(typed, d), (e) => tell(error, problem(e))));
  };
  show("signin", say("title"), [note("signin_note"), form], email);
}

function codeScreen(email, sent, long = false) {
  const code = h("input", long ? { name: "code", class: "way-long", ...LONG_INPUT } : { name: "totp", inputmode: "numeric" });
  const error = fault();
  const send = h("button", { class: "main", type: "submit", text: say("sign_in") });
  const other = h("button", { class: "way-link", type: "button", text: say("other_email"), onclick: () => signIn(email) });
  const swap = long || sent.longer === true ? h("button", { class: "way-link", type: "button", text: say(long ? "short_have" : "long_have"), onclick: () => codeScreen(email, sent, !long) }) : null;
  const field = long
    ? h("label", { class: "way-field" }, h("span", { text: say("long_code") }), code)
    : h("div", { class: "way-field", role: "group", "aria-label": say("code") }, h("span", { text: say("code") }), code);
  const first = h("div", { class: "way-first" });
  const form = h("form", { novalidate: true }, field, error, first, send, swap, other);
  const boxes = long ? null : digits(code, () => sendWhenFree(form, send, () => typedCode(code.value, false)));
  const start = long ? code : boxes.querySelector("input");
  form.onsubmit = (event) => {
    event.preventDefault();
    if (pressed(send)) return;
    const typed = typedCode(code.value, long);
    if (!typed) {
      if (long) tell(error, say("needs_long"));
      return start.focus();
    }
    tell(error, "");
    pressing(send, () => checkCode(email, typed).then((d) => {
      keepDoor({ token: d.token, email: d.email });
      return listed(d).catch(stuck);
    }, (e) => {
      if (isDesktopFirst(e)) return first.replaceChildren(desktopFirst());
      tell(error, e && e.status === 401 ? say("code_wrong") : problem(e));
      if (e && e.status === 401) code.setAttribute("aria-invalid", "true");
      if (!long) return boxes.clear();
      code.value = "";
      return start.focus();
    }));
  };
  show("code", say("code_title"), [note(long ? "long_note" : sent.capped === true ? "capped" : "code_note", { email }), form], start);
}

function signedOut() {
  const email = (S.door && S.door.email) || "";
  forgetAll();
  keepDoor(null);
  M.set([]);
  S.rows.clear();
  signIn(email);
}

function start() {
  S.door = doorOf();
  if (!S.door) return signIn();
  wait();
  return look();
}

function look() {
  return board("GET", "/id/api/spaces").then(listed).catch(stuck);
}

function stuck(e) {
  if (lostSignIn(e)) return signedOut();
  const again = h("button", { class: "main", type: "button", text: say("again"), onclick: () => pressing(again, look) });
  return show("wait", say("title"), [h("p", { class: "bad", role: "alert", text: problem(e) }), again]);
}

function listed(d) {
  if (d.email) keepDoor({ ...S.door, email: d.email });
  S.invites = Array.isArray(d.invites) ? d.invites.length : 0;
  M.set(Array.isArray(d.spaces) ? d.spaces : [], true);
  return Promise.all([
    board("GET", "/id/api/prefs").then((p) => { S.prefs = (p && p.prefs) || {}; }, () => {}),
    board("GET", "/id/api/connections").then((c) => { S.mine = ((c && c.connections) || []).filter((one) => one.kind === ASKED.kind && !one.ended_at); }, () => { S.mine = []; }),
  ]).then(choose);
}

function rowOf(s, alone) {
  const row = { s, on: !!s.token, why: s.old ? say("old") : null };
  const tick = h("input", { type: "checkbox", name: "space", value: s.handle });
  const badge = h("span", { class: "way-badge", "aria-hidden": "true" }, chipLetters(initialsOfName(s.name || s.handle)));
  badge.style.background = colourOf(s.slug || s.handle);
  badge.style.borderRadius = `${Math.round(sizing.sizes.space_corner * 1000) / 10}%`;
  const state = h("span", { class: "way-state" });
  const why = h("p", { class: "way-why", role: "status", hidden: true });
  const open = h("button", { class: "way-link way-open", type: "button", "aria-expanded": "false", text: say("enter_code") });
  const place = h("div", { class: "way-join", hidden: true });
  const item = h("li", { class: "way-space", "data-handle": s.handle }, h("label", null, tick, badge, h("span", { class: "way-name" }, h("b", { text: s.name }), h("small", { text: s.host })), state), why, open, place);
  row.paint = () => {
    const locked = !s.token || !!row.why;
    tick.disabled = locked;
    tick.checked = row.on && !locked;
    const role = s.me && ROLES[s.me.role];
    state.textContent = row.why ? say("off") : !s.token ? say("locked") : role || say("checking");
    item.toggleAttribute("data-off", locked);
    tell(why, sentence(row.why));
    open.hidden = !!s.token || !!row.why;
    if (s.token) place.hidden = true;
  };
  row.check = () => {
    if (!s.token || row.why) return Promise.resolve();
    M.call(s, "GET", "/space").then((d) => iconed(badge, d && d.space && d.space.icon, (path) => M.blob(s, path)), () => {});
    return M.me(s).then(() => {}, (e) => {
      if (s.token) row.why = whyOf(s, e);
    }).then(row.paint);
  };
  row.gone = (text) => {
    row.why = text;
    row.on = false;
    row.paint();
  };
  tick.addEventListener("change", () => {
    row.on = tick.checked;
    S.count();
  });
  const unfold = () => {
    if (!place.firstChild) place.append(joinForm(row));
    place.hidden = !place.hidden;
    open.setAttribute("aria-expanded", String(!place.hidden));
  };
  open.addEventListener("click", () => {
    unfold();
    if (!place.hidden) place.querySelector("input").focus();
  });
  row.el = item;
  row.paint();
  if (alone && !s.token && !row.why) unfold();
  return row;
}

function joinForm(row) {
  const { s } = row;
  const code = h("input", { name: "code", autocomplete: "current-password" });
  const field = h("label", null, say("join_code"), code);
  const hidden = secret(code, "code");
  const totp = h("input", { name: "totp" });
  const second = h("div", { class: "way-field", hidden: true }, h("span", { text: say("join_totp") }), h("p", { class: "soft", text: say("join_totp_note", { name: s.name }) }), totp);
  const error = fault();
  const first = h("div", { class: "way-first" });
  const send = h("button", { type: "submit", text: say("join_send", { name: s.name }) });
  const form = h("form", { novalidate: true }, note("join_note", { host: s.host }), field, second, error, first, send);
  const boxes = digits(totp, () => sendWhenFree(form, send, () => code.value.trim() && /^\d{6}$/.test(totp.value)));
  form.onsubmit = (event) => {
    event.preventDefault();
    if (pressed(send)) return;
    if (!code.value.trim()) return code.focus();
    tell(error, "");
    const typed = code.value;
    hidden.hide();
    pressing(send, () => M.join(s, typed, second.hidden ? "" : totp.value).then(() => {
      hidden.forget();
      boxes.clear();
      row.on = true;
      row.paint();
      S.count();
      row.el.querySelector("input").focus();
      return row.check();
    }, (e) => {
      if (isDesktopFirst(e)) return first.replaceChildren(desktopFirst());
      if (e && e.status === 401 && /authenticator/i.test(e.message || "") && second.hidden) {
        second.hidden = false;
        return boxes.querySelector("input").focus();
      }
      const refused = e && (e.status === 401 || e.status === 400);
      tell(error, refused ? say(second.hidden ? "code_refused" : "totp_refused", { name: s.name }) : e && e.status ? problem(e) : whyOf(s, e));
      if (!second.hidden && refused) totp.setAttribute("aria-invalid", "true");
      boxes.clear();
      if (second.hidden || !refused) code.focus();
    }));
  };
  return form;
}

const dated = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

function haveOf(one) {
  const line = say("since", { date: dated(one.started_at) }) + ", " + (one.last_used_at ? say("used", { date: dated(one.last_used_at) }) : say("unused"));
  const where = one.spaces.filter((x) => !x.ended_at).map((x) => x.name).join(", ");
  const end = h("button", { type: "button", "aria-label": say("end_name", { date: dated(one.started_at) }), text: say("end") });
  const why = h("p", { class: "way-why", role: "status", hidden: true });
  const item = h("li", null, h("span", { class: "way-name" }, h("b", { text: line }), h("small", { text: where })), end, why);
  end.addEventListener("click", () => pressing(end, () => board("POST", "/id/api/connections/" + one.id + "/end", {}).then(() => {
    item.dataset.off = "";
    end.remove();
    tell(why, say("ended"));
  }, (e) => (lostSignIn(e) ? signedOut() : tell(why, problem(e))))));
  return item;
}

function choose() {
  const list = M.spaces;
  syncColours(S.prefs.space_colours || {}, list.map((s) => s.slug || s.handle), undefined, list.map((s) => [s.handle, s.slug]));
  S.rows = new Map(list.map((s) => [s.handle, rowOf(s, list.length === 1)]));
  const rows = [...S.rows.values()];
  const error = fault();
  const allow = h("button", { class: "main", type: "button", text: say("allow") });
  S.count = () => tell(error, "");
  const me = h("p", { class: "way-me" }, h("span", { text: say("signed_in", { email: S.door.email }) }), h("button", { class: "way-link", type: "button", text: say("sign_out"), onclick: (event) => pressing(event.currentTarget, () => Promise.all([M.signOut(), board("POST", "/id/api/signout").catch(() => {})]).then(signedOut)) }));
  if (rows.length === 0) {
    const again = h("button", { class: "main", type: "button", text: say("again"), onclick: () => pressing(again, look) });
    return show("none", say("title"), [me, note(S.invites ? "invited" : "none", { email: S.door.email }), S.invites ? h("a", { class: "button", href: "/", target: "_blank", rel: "noopener", text: say("open_board") }) : null, h("div", { class: "row way-end" }, h("a", { class: "button", href: ASKED.cancel, text: say("cancel") }), again)]);
  }
  const body = h("div", { class: "way-choose" },
    h("section", { "aria-labelledby": "way-spaces" }, h("h2", { id: "way-spaces", text: say("spaces") }), rows.length > 1 ? note("spaces_note") : null, h("ul", { class: "way-list" }, rows.map((row) => row.el))),
    h("section", { "aria-labelledby": "way-can" }, h("h2", { id: "way-can", text: say("can") }), note("can_note"), h("ul", null, ["can_read", "can_write", "can_edit"].map((key) => h("li", { text: say(key) }))), h("p", { text: say("never") })),
    h("div", { class: "box way-care" }, h("p", null, h("b", { text: say("care") })), h("p", { class: "soft", text: say("care_more") })),
    h("dl", null,
      h("div", null, h("dt", { text: say("goes") }), h("dd", { text: ASKED.goes }), h("dd", null, addressShown(ASKED.address))),
      h("div", null, h("dt", { text: say("until") }), h("dd", { text: say("until_where") }))),
    S.mine.length ? h("section", { "aria-labelledby": "way-have" }, h("h2", { id: "way-have", text: say("have") }), note("have_note"), h("ul", { class: "way-list way-have" }, S.mine.map(haveOf))) : null,
    error,
    h("div", { class: "row way-end way-last" }, h("a", { class: "button", href: ASKED.cancel, text: say("cancel") }), allow));
  allow.onclick = () => {
    if (pressed(allow)) return;
    tell(error, "");
    const picked = rows.filter((row) => row.on && row.s.token && !row.why);
    if (picked.length === 0 || picked.length > MOST) return tell(error, say(picked.length ? "most" : "pick_one"));
    pressing(allow, () => allowed(picked, error), Infinity);
  };
  show("choose", say("title"), [me, body]);
  return Promise.all(rows.map((row) => row.check()));
}

function granted(row) {
  return M.call(row.s, "POST", "/connections/grant", { client: ASKED.kind }, null, AbortSignal.timeout(ANSWER_MS)).then((d) => {
    if (!d || typeof d.grant !== "string") throw new Error(say("no_answer"));
    return { row, grant: d.grant };
  }).catch((e) => ({ row, said: e && e.status === 404 ? say("old") : e && e.status ? e.message : say("no_answer") }));
}

const nameOf = (handle) => (S.rows.get(handle) ? S.rows.get(handle).s.name : handle);
const missedList = (missed) => h("ul", { class: "way-missed" }, missed.map((one) => h("li", null, h("b", { text: nameOf(one.space) }), ": " + sentence(one.said))));

function allowed(picked, error) {
  return Promise.all(picked.map(granted)).then((got) => {
    const missed = got.filter((one) => !one.grant).map((one) => ({ space: one.row.s.handle, said: one.said }));
    const spaces = got.filter((one) => one.grant).map((one) => ({ space: one.row.s.handle, grant: one.grant }));
    if (spaces.length === 0) {
      for (const one of got) {
        if (one.row.s.token) one.row.gone(one.said);
        else one.row.paint();
      }
      return tell(error, say("none_yes") + ". " + missed.map((one) => nameOf(one.space) + ": " + sentence(one.said)).join(" "));
    }
    return board("POST", "/connect/allow", { request: ASKED.request, spaces }).then((d) => sent(d, missed.concat(d.missed || [])), (e) => {
      if (lostSignIn(e)) return signedOut();
      if (e.status === 422 && e.body) return over("none_yes", "none_yes_note", [missedList(missed.concat(e.body.missed || []))]);
      if (e.code === "too_old") return over("too_old", "too_old_note");
      if (e.code === "used") return over("used_page", "used_note");
      return tell(error, problem(e));
    });
  });
}

function sent(d, missed) {
  if (typeof d.to !== "string" || !d.to.startsWith(ASKED.address + "?")) return over("broken", "broken_note");
  S.over = true;
  head.dataset.state = "done";
  const go = h("a", { class: "button main", href: d.to, text: say("go_on") });
  if (missed.length === 0) {
    show("over", say("going"), [h("p", { class: "soft", role: "status", text: say("going_note") }), go]);
    return location.assign(d.to);
  }
  return show("over", say(missed.length === 1 ? "missed" : "missed_many", { n: missed.length }), [missedList(missed), note(missed.length === 1 ? "missed_note" : "missed_note_many"), go], go);
}

setTimeout(() => { if (!S.over) over("too_old", "too_old_note"); }, Number(ASKED.lasts) || 600000);
start();

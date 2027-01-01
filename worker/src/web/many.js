import { stream } from "/_p99/live.js?v=__P99_VERSION__";
import { flight, laneOrder, numOf, overOf, tracked, whyOf } from "/_p99/sheet.js?v=__P99_VERSION__";
import { cardPage, pageOf, shelfEdit, shelve, shelvePage, shutShelf, spaceOfPage, unshelve, unshelveSpace } from "/_p99/shelf.js?v=__P99_VERSION__";
const PREFIX = "p99:door:";
const WORDS = ["new", "planned", "in progress", "validating", "releasing", "done"];
const RANK = { viewer: 0, editor: 1, owner: 2 };
const WAIT = 12000;
const FIRST = 250;
const KEEP_MS = 300;
const V = "__P99_VERSION__";

function stored(name) {
  try { return localStorage.getItem(name); } catch (x) { return null; }
}
function store(name, value) {
  try {
    if (value == null) localStorage.removeItem(name);
    else localStorage.setItem(name, value);
  } catch (x) {}
}

export { whyOf };
export const OLDEST_SPACE = "1.8.11";
const HANDLE = /^[a-z0-9][a-z0-9-]{0,62}$/;

export function originOf(url, plain = typeof location === "object" && location.protocol === "http:") {
  if (typeof url !== "string" || url.length > 300) return null;
  let u = null;
  try { u = new URL(url); } catch (x) { return null; }
  if (u.username || u.password || u.search || u.hash || u.pathname !== "/_p99/" || !u.hostname) return null;
  if (u.protocol === "https:" && !u.port) return u.origin;
  return plain && u.protocol === "http:" ? u.origin : null;
}

export function hostOf(url) {
  const origin = originOf(url);
  return origin ? origin.slice(origin.indexOf("//") + 2) : null;
}

export function handleOf(v) { return v && typeof v.handle === "string" && HANDLE.test(v.handle) ? v.handle : null; }

function parts(v) {
  const m = /^(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?![0-9])/.exec(typeof v === "string" ? v : "");
  return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}

export function olderThan(version, floor = OLDEST_SPACE) {
  const a = parts(version), b = parts(floor);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

export function tokenOf(handle, origin, linked) {
  const raw = stored(PREFIX + handle);
  if (!raw || !origin) return null;
  if (raw[0] !== "{") {
    if (linked) return null;
    keepToken(handle, origin, raw);
    return raw;
  }
  try {
    const v = JSON.parse(raw);
    return v && typeof v.t === "string" && v.t && v.o === origin ? v.t : null;
  } catch (x) { return null; }
}
export function keepToken(handle, origin, token) { store(PREFIX + handle, token && origin ? JSON.stringify({ t: token, o: origin }) : null); }

export function idOf(space, key) { return space + "/" + key; }
export function splitId(id) {
  const at = String(id).indexOf("/");
  return at < 0 ? [null, String(id)] : [id.slice(0, at), id.slice(at + 1)];
}

export function shelveSpaces(list) {
  if (Array.isArray(list)) shelve("~spaces", list.filter((s) => s && typeof s === "object").map((s) => ({ handle: s.handle, name: s.name, url: s.url, slug: s.slug, linked: s.linked === true, version: typeof s.version === "string" ? s.version : null })));
}

function folkOf(r, keep) {
  return r && Array.isArray(r.people) ? { people: r.people.filter((p) => p && keep.has(p.space)) } : null;
}

function trimFolk(st, joined) {
  const folk = st.get("~people");
  folk.onsuccess = () => {
    const now = folkOf(folk.result, joined);
    if (!folk.result) return;
    if (!now || !now.people.length) st.delete("~people");
    else if (now.people.length !== folk.result.people.length) st.put(now, "~people");
  };
}

function sweep(keep, joined) {
  const gone = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX) && !keep.has(k.slice(PREFIX.length))) gone.push(k);
    }
  } catch (x) {}
  for (const k of gone) store(k, null);
  shelfEdit((st) => {
    const all = st.getAllKeys();
    all.onsuccess = () => {
      for (const k of all.result) {
        const handle = spaceOfPage(k);
        if (handle !== null && !keep.has(handle)) st.delete(k);
      }
    };
    trimFolk(st, joined);
  });
}

export function forgetAll() {
  shutShelf();
  const gone = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && (k === "p99:door" || k.startsWith(PREFIX))) gone.push(k);
    }
  } catch (x) {}
  for (const k of gone) store(k, null);
}

function failure(r, data, fallback) {
  const e = new Error((data && (data.said || data.message || data.error)) || fallback);
  e.status = r.status;
  e.bare = !data;
  if (data && typeof data.error === "string") Object.assign(e, { code: data.error, body: data });
  return e;
}

export function ask(url, method, body, token, extra, stop) {
  const headers = Object.assign({ "X-P99-App": "1", Accept: "application/json" }, extra || {});
  if (token) headers.Authorization = "Bearer " + token;
  let sent = body;
  if (body != null && typeof body !== "string" && !(body instanceof Blob)) sent = JSON.stringify(body);
  if (sent != null && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
  let signal = method === "GET" && typeof AbortSignal.timeout === "function" ? AbortSignal.timeout(WAIT) : undefined;
  if (stop) signal = signal && typeof AbortSignal.any === "function" ? AbortSignal.any([signal, stop]) : stop;
  return flight(fetch(url, { method, headers, body: sent == null ? undefined : sent, credentials: "omit", mode: "cors", signal }).then((r) =>
    r.text().then((t) => {
      let data = null;
      try { data = t ? JSON.parse(t) : null; } catch (x) {}
      if (!r.ok) throw failure(r, data, "Something went wrong; try again.");
      if (t && data === null) throw pageError(r.status);
      return data;
    }),
  ));
}

const BROWSER_KEY = "p99:device";
function browserKey() {
  const held = stored(BROWSER_KEY);
  if (held && /^[A-Za-z0-9_-]{43}$/.test(held)) return held;
  const made = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
  store(BROWSER_KEY, made);
  return made;
}
export function askCode(email) { return ask("/id/api/code", "POST", { email, browser: browserKey() }).then((d) => d || {}); }
export function checkCode(email, code) { return ask("/id/api/check", "POST", { email, code, browser: browserKey() }); }

export const LONGER = {
  long_have: "I have a longer code",
  long_code: "Longer code",
  long_note: "When codes are asked for many times, P99 mails one longer code to {email}, maybe earlier today. It works once, for 12 hours.",
  needs_long: "Enter the longer code from the mail: 16 letters and digits.",
  short_have: "I have a 6‑digit code",
};
export function typedCode(raw, long) {
  const code = String(raw).replace(/[\s-]/g, "");
  return (long ? /^[0-9A-Za-z]{16}$/ : /^\d{6}$/).test(code) ? code : null;
}
export const LONG_INPUT = { autocomplete: "one-time-code", autocapitalize: "characters", spellcheck: "false", maxlength: "40", required: true };

function pageError(status) { return Object.assign(new Error("answered with a web page, not P99"), { status, page: true }); }
function backoff(n) { return Math.min(30000, 1000 * Math.pow(2, n || 0)) * (0.75 + Math.random() * 0.5); }

const byProject = (d, list, field) => new Map((Array.isArray(d.projects) ? d.projects : []).map((p, i) => [typeof p === "string" ? p : p && p.name, Array.isArray(d[list]) ? d[list][i] : p && p[field]]));
const tintsOf = (d) => byProject(d, "tints", "tint");
const activesOf = (d) => byProject(d, "actives", "active");
const iconsOf = (d) => byProject(d, "icons", "icon");
const archivedOf = (d) => new Set(Array.isArray(d.archived) ? d.archived : []);

function merged(was, d) {
  const drop = new Set([...(d.gone || []), ...(d.deleted || []), ...d.cards.map((c) => c.key)].map(numOf));
  const cards = was.cards.filter((c) => !drop.has(numOf(c.key))).concat(d.cards).sort(laneOrder);
  return Object.assign({}, d, { cards, projects: Array.isArray(d.projects) ? d.projects : was.projects, tints: Array.isArray(d.projects) ? d.tints : was.tints, icon: Array.isArray(d.projects) ? d.icon : was.icon, icons: Array.isArray(d.projects) ? d.icons : was.icons, actives: Array.isArray(d.projects) ? d.actives : was.actives, archived: Array.isArray(d.projects) ? d.archived : was.archived, done: d.done && Array.isArray(d.done.groups) ? d.done : was.done });
}

function lost(e) { return !e || !e.status || e.page || e.status >= 500 || e.status === 429; }

export function wordOf(card) {
  const at = WORDS.indexOf(String(card.status || ""));
  return at < 0 ? null : WORDS[at];
}

export function many(o) {
  const M = { spaces: [], lanes: null, socks: new Map(), live: null };

  M.set = (list, fresh) => {
    const was = new Map(M.spaces.map((s) => [s.handle, s]));
    const next = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const handle = handleOf(raw);
      const origin = handle ? originOf(raw.url) : null;
      if (!origin || next.some((s) => s.handle === handle)) continue;
      const old = was.get(handle);
      const s = old && old.origin === origin ? old : {};
      const name = Array.from(typeof raw.name === "string" ? raw.name : "").slice(0, 64).join("").trim() || handle;
      const linked = raw.linked === true;
      const version = typeof raw.version === "string" ? raw.version.slice(0, 32) : null;
      next.push(Object.assign(s, { handle, name, url: origin + "/_p99/", origin, host: origin.slice(origin.indexOf("//") + 2), slug: handleOf({ handle: raw.slug }) || handle, linked, version, old: linked && olderThan(version), at: next.length }));
    }
    for (const old of was.values()) {
      if (next.includes(old)) continue;
      clearTimeout(old.keeping);
      Object.assign(old, { token: null, me: null, copy: null, kept: null });
      M.hang(old);
    }
    M.spaces = next;
    for (const s of next) {
      const raw = stored(PREFIX + s.handle);
      s.token = s.old ? null : tokenOf(s.handle, s.origin, s.linked);
      if (raw && !s.token && !s.old) {
        store(PREFIX + s.handle, null);
        unshelveSpace(s.handle);
        Object.assign(s, { me: null, copy: null, kept: null });
        M.hang(s);
      }
    }
    const joined = new Set(next.filter((s) => s.token).map((s) => s.handle));
    if (M.folk) M.folk = folkOf(M.folk, joined);
    if (fresh) sweep(new Set(next.map((s) => s.handle)), joined);
    M.say();
  };
  M.joined = () => M.spaces.filter((s) => s.token && s.origin && !s.old);
  M.find = (handle) => M.spaces.find((s) => s.handle === handle) || null;

  M.call = (s, method, path, body, type, stop) =>
    ask(s.url + "api" + path, method, body, s.token, type ? { "Content-Type": type } : null, stop).catch((e) => {
      if (e && e.status === 401) M.drop(s);
      throw e;
    });

  M.drop = (s) => {
    if (!s.token) return;
    s.token = null;
    s.me = null;
    s.copy = null;
    s.kept = null;
    keepToken(s.handle, null, null);
    unshelveSpace(s.handle);
    const joined = new Set(M.joined().map((x) => x.handle));
    if (M.folk) M.folk = folkOf(M.folk, joined);
    shelfEdit((st) => trimFolk(st, joined));
    M.hang(s);
    if (o.dropped) o.dropped(s);
  };

  M.join = (s, code, totp) => {
    const body = { code: String(code || "").trim() };
    if (totp) body.totp = String(totp).replace(/\s/g, "");
    if (!s.origin || s.old || M.find(s.handle) !== s) return Promise.reject(Object.assign(new Error("Open that space from your list."), { status: 409 }));
    return ask(s.url + "app/session", "POST", body, null).then((d) => {
      if (!d || typeof d.token !== "string" || !d.token || d.token.length > 4096) throw new Error("That space didn't sign you in. Try again.");
      if (M.find(s.handle) !== s) throw Object.assign(new Error("Open that space from your list."), { status: 409 });
      unshelveSpace(s.handle);
      Object.assign(s, { copy: null, kept: null });
      s.token = d.token;
      s.me = { email: d.email, name: d.name, role: d.role };
      keepToken(s.handle, s.origin, d.token);
      return d;
    });
  };

  M.warm = (kept) => {
    if (kept.has("~people")) M.folk = folkOf(kept.get("~people"), new Set(M.joined().map((s) => s.handle)));
    for (const s of M.joined()) {
      const me = kept.get(s.handle);
      if (me && !s.me) { s.me = me; s.meCold = true; }
      const views = new Map();
      for (const [k, v] of kept) if (k.startsWith(s.handle + "|") && v && v.o === s.origin && v.d && v.d.board && Array.isArray(v.d.board.lanes) && Array.isArray(v.d.cards)) views.set(k.slice(s.handle.length + 1), v);
      if (!s.copy) s.kept = views;
      const any = views.values().next().value;
      if (any && !s.lanes) {
        s.lanes = any.d.board.lanes;
        s.projects = Array.isArray(any.d.projects) ? any.d.projects : [];
        s.tints = tintsOf(any.d);
        s.icon = any.d.icon || null;
        s.icons = iconsOf(any.d);
        s.actives = activesOf(any.d);
        s.archived = archivedOf(any.d);
      }
    }
  };

  const keepNow = (s) => {
    clearTimeout(s.keeping);
    s.keeping = 0;
    const c = s.copy;
    if (!s.token || !c || c.cold || M.find(s.handle) !== s) return;
    shelvePage(s.handle + "|" + c.base, { v: V, o: s.origin, cursor: c.cursor, d: c.d, at: c.at || null });
  };
  const keep = (s) => {
    clearTimeout(s.keeping);
    s.keeping = setTimeout(keepNow, KEEP_MS, s);
  };
  addEventListener("pagehide", () => { for (const s of M.spaces) if (s.keeping) keepNow(s); });

  M.cardKept = (s, key) => pageOf(cardPage(s.handle, key)).then((v) => (v && v.o === s.origin && s.token && v.t && v.t.issue ? v : null));
  M.keepCard = (s, key, t) => {
    if (!s.token || M.find(s.handle) !== s) return;
    if (t) shelvePage(cardPage(s.handle, key), { o: s.origin, t, at: Date.now() });
    else unshelve([cardPage(s.handle, key)]);
  };

  const asked = (s) => {
    if (!s.meAsked) s.meAsked = M.call(s, "GET", "/me").then((m) => {
      s.me = Object.assign({}, s.me || {}, m || {});
      s.meCold = false;
      if (s.token && M.find(s.handle) === s) shelve(s.handle, s.me);
      if (o.me) o.me(s);
      return s.me;
    }).finally(() => { s.meAsked = null; });
    return s.meAsked;
  };

  M.me = (s) => {
    if (s.me && s.meCold) asked(s).catch(() => {});
    if (s.me && s.me.username !== undefined) return Promise.resolve(s.me);
    return asked(s);
  };

  const cold = (s, base) => {
    if (s.copy || !s.kept || !s.kept.has(base)) return;
    const v = s.kept.get(base);
    s.kept.delete(base);
    s.copy = { base, cursor: (v.v === V && v.cursor) || null, d: v.d, cold: true, at: v.at || null };
  };

  M.again = () => { M.still = true; };
  M.late = () => M.spaces.some((s) => s.late);
  M.landed = (s) => (s.flight ? s.flight.p.then(() => {}, () => {}) : Promise.resolve());

  M.mine = () => {
    const list = M.joined().map((s) => s.me).filter(Boolean);
    let role = "viewer";
    for (const m of list) if ((RANK[m.role] ?? 1) > (RANK[role] ?? 0)) role = m.role || "editor";
    const first = list.find((m) => m.username) || list[0] || {};
    const from = M.joined().find((s) => s.me === first);
    return { role, username: first.username, name: first.name, email: first.email, space: from ? from.handle : undefined };
  };

  const askedAt = new WeakMap();

  const boardOf = (s, base) => {
    if (s.flight && s.flight.base === base) return s.flight.p;
    const copy = s.copy && s.copy.base === base && s.copy.cursor ? s.copy : null;
    const q = copy ? (base ? base + "&" : "") + "since=" + encodeURIComponent(copy.cursor) : base;
    const f = { base }, began = performance.now();
    f.p = M.call(s, "GET", "/board" + (q ? "?" + q : "")).then((d) => {
      if (!d || !d.board || !Array.isArray(d.board.lanes) || !Array.isArray(d.cards)) throw pageError(200);
      const now = copy && s.copy === copy && d.cursor ? merged(copy.d, d) : copy ? null : d;
      if (!now) {
        if (s.flight === f) s.flight = null;
        s.copy = null;
        return boardOf(s, base);
      }
      askedAt.set(now, began);
      if (s.flight === f || !s.copy || s.copy.cold) {
        s.copy = { base, cursor: d.cursor || null, d: now, at: Date.now() };
        keep(s);
      }
      s.lanes = now.board.lanes;
      s.projects = Array.isArray(now.projects) ? now.projects : [];
      s.tints = tintsOf(now);
      s.icon = now.icon || null;
      s.icons = iconsOf(now);
      s.actives = activesOf(now);
      s.archived = archivedOf(now);
      clearTimeout(s.retry);
      s.retry = null;
      s.misses = 0;
      s.down = null;
      return now;
    }, (e) => {
      if (copy && !lost(e)) {
        if (s.flight === f) s.flight = null;
        s.copy = null;
        return boardOf(s, base);
      }
      if (lost(e)) M.lost(s, base, e);
      throw e;
    }).finally(() => { if (s.flight === f) s.flight = null; });
    s.flight = f;
    return f.p;
  };

  const decorated = (s, lanes, c) => {
    const at = WORDS.indexOf(String(c.status || ""));
    const label = at >= 0 && lanes[at] ? lanes[at].label : c.label;
    const sig = label + "|" + s.name + "|" + s.at + "|" + (s.down || "");
    if (!s.made) s.made = new WeakMap();
    const was = s.made.get(c);
    if (was && was.sig === sig) return was.out;
    const who = c.assignee && Object.assign({}, typeof c.assignee === "string" ? { username: c.assignee } : c.assignee, { space: s.handle });
    const out = Object.assign({}, c, { label, space: s.handle, spaceName: s.name, spaceSlug: s.slug || s.handle, assignee: who || c.assignee }, s.down ? { away: s.down } : {});
    s.made.set(c, { sig, out });
    return out;
  };

  M.board = (query) => {
    const base = query || "";
    const list = M.joined();
    if (!list.length) return Promise.resolve({ board: { lanes: M.lanes || [] }, cards: [], projects: [], away: [] });
    const rows = new Map();
    const still = M.still;
    M.still = false;
    const kept = (s, e) => (lost(e) && s.copy ? { s, d: s.copy.d, stale: true } : { s, e });
    return new Promise((done) => {
      let grace = 0;
      const check = () => {
        if (rows.size === list.length) return done();
        if (!grace && Array.from(rows.values()).some((r) => r.d && !r.stale)) grace = setTimeout(done, FIRST);
      };
      for (const s of list) {
        cold(s, base);
        if (s.copy && s.copy.base === base && (still || s.ready || s.copy.cold)) {
          s.ready = false;
          rows.set(s, { s, d: s.copy.d, stale: !!s.down });
        } else if (s.down && s.retry && !s.flight) rows.set(s, kept(s, s.fail));
        else boardOf(s, base).then((d) => rows.set(s, { s, d }), (e) => rows.set(s, kept(s, e))).then(check);
      }
      check();
    }).then(() => {
      for (const s of list) {
        if (rows.has(s) && !(s.copy && s.copy.cold)) continue;
        if (s.copy && !rows.has(s)) rows.set(s, { s, d: s.copy.d, stale: !!s.down });
        if (s.late || (s.down && s.retry)) continue;
        s.late = true;
        boardOf(s, base).then(() => { s.ready = true; }, () => {}).then(() => {
          s.late = false;
          if (o.back) o.back(s);
        });
      }
      const ok = list.map((s) => rows.get(s)).filter((r) => r && r.d);
      const away = list.filter((s) => s.down).map((s) => ({ space: s.handle, name: s.name, why: s.down, paused: overOf(s.fail) !== null, kept: ok.some((r) => r.s === s && r.stale), read: (s.copy && s.copy.at) || null }));
      if (!ok.length) {
        const hard = list.map((s) => rows.get(s)).find((r) => r && r.e && !lost(r.e));
        if (hard) throw hard.e;
        throw Object.assign(new Error(`Can't reach ${away.map((x) => x.name).join(", ")} right now. P99 keeps trying.`), { status: 503, away });
      }
      const pending = list.filter((s) => !s.down && !ok.some((r) => r.s === s)).map((s) => s.handle);
      const lanes = ok[0].d.board.lanes;
      M.lanes = lanes;
      const cards = [];
      const mentioned = [];
      const asks = {};
      const waits = {};
      const settled = {};
      const turns = {};
      const pins = {};
      const seen = [];
      const due = [];
      const dated = [];
      const asked = {};
      let today = null;
      let done = { count: 0, q: null, groups: [] };
      for (const { s, d } of ok) {
        asked[s.handle] = askedAt.get(d) || 0;
        if (done && d.done && Array.isArray(d.done.groups)) {
          done.count += d.done.count || 0;
          done.q = d.done.q;
          for (const g of d.done.groups) done.groups.push(Object.assign({}, g, { space: s.handle }));
        } else done = null;
        s.lanes = d.board.lanes;
        s.projects = Array.isArray(d.projects) ? d.projects : [];
        s.tints = tintsOf(d);
        s.icon = d.icon || null;
        s.icons = iconsOf(d);
        s.actives = activesOf(d);
        s.archived = archivedOf(d);
        for (const c of d.cards) cards.push(decorated(s, lanes, c));
        for (const k of Array.isArray(d.mentioned) ? d.mentioned : []) mentioned.push(idOf(s.handle, k));
        for (const [k, v] of Object.entries(d.asks && typeof d.asks === "object" ? d.asks : {})) asks[idOf(s.handle, k)] = String(v);
        for (const [k, v] of Object.entries(d.waits && typeof d.waits === "object" ? d.waits : {})) waits[idOf(s.handle, k)] = v;
        for (const [k, v] of Object.entries(d.settled && typeof d.settled === "object" ? d.settled : {})) settled[idOf(s.handle, k)] = v;
        for (const [k, v] of Object.entries(d.turns && typeof d.turns === "object" ? d.turns : {})) turns[idOf(s.handle, k)] = v;
        const soon = Array.isArray(d.due) ? d.due : [];
        for (const k of soon) due.push(idOf(s.handle, k));
        for (const k of Array.isArray(d.dated) ? d.dated : soon) dated.push(idOf(s.handle, k));
        for (const [k, v] of Object.entries(d.pins && typeof d.pins === "object" ? d.pins : {})) pins[idOf(s.handle, k)] = String(v);
        for (const k of Array.isArray(d.seen) ? d.seen : []) seen.push(idOf(s.handle, k));
        if (!today && typeof d.today === "string") today = d.today;
      }
      return { board: { lanes }, cards, projects: [], done, away, mentioned, asks, waits, settled, turns, pins, seen, due, dated, today, pending, asked, cold: ok.some((r) => r.s.copy && r.s.copy.cold) };
    });
  };

  M.seek = (query, stop) => Promise.all(M.joined().map((s) => M.call(s, "GET", "/board?" + query, null, null, stop).then((d) => ({ s, d }), () => null))).then((rows) => {
    const ok = rows.filter((r) => r && r.d && r.d.board && Array.isArray(r.d.cards));
    const lanes = M.lanes || (ok[0] && ok[0].d.board.lanes) || [];
    const cards = [];
    let done = { count: 0, q: null, groups: [] };
    for (const { s, d } of ok) {
      if (done && d.done && Array.isArray(d.done.groups)) {
        done.count += d.done.count || 0;
        done.q = d.done.q;
        for (const g of d.done.groups) done.groups.push(Object.assign({}, g, { space: s.handle }));
      } else done = null;
      for (const c of d.cards) cards.push(decorated(s, lanes, c));
    }
    return { board: { lanes }, cards, done: ok.length ? done : null };
  });

  M.lost = (s, base, e) => {
    s.down = whyOf(s, e);
    s.fail = e;
    if (s.retry) return;
    const wait = backoff(s.misses);
    s.misses = (s.misses || 0) + 1;
    s.retry = setTimeout(() => {
      s.retry = null;
      if (!s.token) return;
      boardOf(s, base).then(() => {
        s.ready = true;
        if (o.back) o.back(s);
      }, () => {});
    }, wait);
  };

  M.move = (raw) => {
    const body = typeof raw === "string" ? JSON.parse(raw) : raw;
    const [handle, key] = splitId(body.key);
    const s = M.find(handle);
    if (!s || !s.token) return Promise.reject(Object.assign(new Error("Open that space first."), { status: 409 }));
    const out = { key, to: body.to };
    const at = (M.lanes || []).findIndex((l) => l.label === body.from);
    if (at >= 0 && s.lanes && s.lanes[at]) out.from = s.lanes[at].label;
    for (const side of ["before", "after"]) {
      if (!body[side]) continue;
      const [h, k] = splitId(body[side]);
      if (h === handle) out[side] = k;
    }
    for (const side of ["over", "under"]) if (body[side]) out[side] = body[side];
    return M.call(s, "POST", "/move", out);
  };

  M.moveMany = (m) => {
    const by = new Map();
    for (const id of m.keys) {
      const [handle, key] = splitId(id);
      if (!by.has(handle)) by.set(handle, []);
      by.get(handle).push(key);
    }
    return Promise.all([...by].map(([handle, keys]) => {
      const s = M.find(handle);
      const missed = (why) => keys.map((key) => ({ key: idOf(handle, key), error: why }));
      if (!s || !s.token) return missed("Open that space first.");
      return M.call(s, "POST", "/move", { keys, lane: m.lane }).then(
        (r) => ((r && r.cards) || []).map((x) => Object.assign({}, x, { key: idOf(handle, x.key) })),
        (e) => { if (e && e.status === 401) throw e; return missed((e && e.message) || "Not moved. Try again."); },
      );
    })).then((parts) => ({ cards: parts.flat() }));
  };

  M.people = () => {
    const was = M.folk;
    const fresh = askPeople().then((r) => {
      if (!M.joined().length) return r;
      M.folk = r;
      shelve("~people", r);
      if (was && JSON.stringify(was) !== JSON.stringify(r) && M.live && M.live.event) M.live.event({ type: "people" });
      return r;
    });
    if (!was) return fresh;
    fresh.catch(() => {});
    return Promise.resolve(was);
  };

  const askPeople = () => Promise.all(M.joined().map((s) => M.call(s, "GET", "/people").then((d) => ((d && d.people) || []).filter((p) => p && p.username).map((p) => Object.assign({}, p, { space: s.handle })), () => []))).then((lists) => ({ people: lists.flat() }));

  M.from = (p) => (p && typeof p.space === "string" && M.joined().find((s) => s.handle === p.space)) || null;

  M.blob = (s, path) => {
    if (!s || !s.token || !s.origin || typeof path !== "string" || !/^\/(?!\/)/.test(path)) return Promise.resolve(null);
    let to = null;
    try { to = new URL(s.url + "api" + path.replace(/^\/_p99\/api(?=\/)/, "")); } catch (e) { to = null; }
    if (!to || to.origin !== s.origin || !to.pathname.startsWith("/_p99/api/")) return Promise.resolve(null);
    return flight(fetch(to.href, { headers: { "X-P99-App": "1", Authorization: "Bearer " + s.token }, credentials: "omit", mode: "cors" }).then((r) => (r.ok ? r.blob() : null), () => null));
  };

  M.boardCall = (method, path, body) => {
    if (method === "GET" && /^\/board(\?|$)/.test(path)) return M.board(path.split("?")[1] || "");
    if (method === "GET" && path === "/people") return M.people();
    const onCard = (id, send) => {
      const [handle, key] = splitId(decodeURIComponent(id));
      const s = M.find(handle);
      if (!s || !s.token) return Promise.reject(Object.assign(new Error("Open that space first."), { status: 409 }));
      return send(s, encodeURIComponent(key));
    };
    const quiet = method === "POST" && /^\/cards\/([^/?]+)\/dismiss$/.exec(path);
    if (quiet) return onCard(quiet[1], (s, key) => M.call(s, "POST", "/cards/" + key + "/dismiss", "{}", "application/json"));
    const answered = method === "POST" && /^\/cards\/([^/?]+)\/answer$/.exec(path);
    if (answered) return onCard(answered[1], (s, key) => M.call(s, "POST", "/cards/" + key + "/answer", typeof body === "string" ? body : JSON.stringify(body), "application/json"));
    const unseen = method === "DELETE" && /^\/cards\/([^/?]+)\/dismiss$/.exec(path);
    if (unseen) return onCard(unseen[1], (s, key) => M.call(s, "DELETE", "/cards/" + key + "/dismiss", null));
    const pinned = (method === "PUT" || method === "DELETE") && /^\/cards\/([^/?]+)\/pin$/.exec(path);
    if (pinned) return onCard(pinned[1], (s, key) => M.call(s, method, "/cards/" + key + "/pin", null));
    const finished = method === "POST" && /^\/cards\/([^/?]+)\/status$/.exec(path);
    if (finished) return onCard(finished[1], (s, key) => M.call(s, "POST", "/cards/" + key + "/status", typeof body === "string" ? body : JSON.stringify(body), "application/json"));
    const marked = method === "PATCH" && /^\/issues\/([^/?]+)$/.exec(path);
    if (marked) return onCard(marked[1], (s, key) => M.call(s, "PATCH", "/issues/" + key, typeof body === "string" ? body : JSON.stringify(body), "application/json"));
    if (method === "POST" && path === "/move") {
      const m = typeof body === "string" ? JSON.parse(body) : body;
      if (m.keys) return M.moveMany(m);
      return M.move(m);
    }
    return Promise.reject(Object.assign(new Error("This card isn't on the shared board."), { status: 404 }));
  };

  M.listen = (to) => {
    M.live = to;
    for (const s of M.joined()) M.hook(s);
    M.say();
    return { close: () => { M.live = null; for (const s of M.spaces) M.hang(s); } };
  };

  M.say = () => {
    if (!M.live || !M.live.state) return;
    const list = M.joined();
    const open = (s) => s.line && s.line.state === "live";
    const up = list.filter(open).length;
    const trying = list.some((s) => !open(s) && s.line && s.line.tries < 2);
    const away = list.filter((s) => !open(s) && s.line && s.line.tries).map((s) => s.name || s.handle);
    const now = !list.length || navigator.onLine === false ? "off" : up ? "live" : trying ? (list.some((s) => s.line && s.line.state === "reconnecting") ? "reconnecting" : "connecting") : "off";
    M.live.state(now, up ? away : []);
  };

  M.hook = (s) => {
    if (!M.live || !s.token || s.line) return;
    s.line = stream(s.url + "api/stream", () => M.call(s, "POST", "/stream-ticket"), tracked({
      state: () => M.say(),
      back: () => { if (M.live && M.live.back) M.live.back(); },
      version: (v) => { if (M.live && M.live.version) M.live.version(v); },
      event: (ev) => {
        if (!M.live) return;
        if (ev.type === "delete" && s.copy && typeof ev.key === "string") {
          s.copy.d = Object.assign({}, s.copy.d, { cards: s.copy.d.cards.filter((c) => c.key !== ev.key) });
          keep(s);
        }
        if (typeof ev.key === "string") ev.key = idOf(s.handle, ev.key);
        ev.space = s.handle;
        delete ev.host;
        M.live.event(ev);
      },
    }));
    M.say();
  };

  M.hang = (s) => {
    clearTimeout(s.retry);
    s.retry = null;
    const line = s.line;
    s.line = null;
    if (line) line.close();
    M.say();
  };

  M.signOut = () => Promise.all(M.joined().map((s) => ask(s.url + "app/signout", "POST", null, s.token).catch(() => null))).then(() => {
    M.folk = null;
    for (const s of M.spaces) { M.hang(s); s.token = null; s.me = null; }
  });

  return M;
}

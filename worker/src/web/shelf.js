export const SHELF = "p99-boards";
export const SHELF_FORM = 2;
export const MOST_PAGES = 120;
export const MOST_BYTES = 24e6;
const FIRST = "~form";
const PAGES = "~pages";
const GIVE_UP_MS = 800;

let db = null;
let owner = null;

function opened() {
  if (!db) db = new Promise((ok, no) => {
    const r = indexedDB.open(SHELF, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("b");
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
  }).catch(() => null);
  return db;
}

function run(mode, fn) {
  return Promise.resolve().then(opened).then((d) => d && new Promise((ok) => {
    const t = d.transaction("b", mode);
    const out = {};
    fn(t.objectStore("b"), out);
    t.oncomplete = () => ok(out.value === undefined ? null : out.value);
    t.onerror = t.onabort = () => ok(null);
  })).catch(() => null);
}

const ours = (v, who) => !!v && v.form === SHELF_FORM && v.who === who;

function guarded(mode, fn) {
  const who = owner;
  if (who === null) return Promise.resolve(null);
  return run(mode, (st, out) => {
    const first = st.get(FIRST);
    first.onsuccess = () => { if (owner === who && ours(first.result, who)) fn(st, out); };
  });
}

export function openShelf(who) {
  if (!who) {
    owner = null;
    return Promise.resolve(new Map());
  }
  owner = String(who);
  const mine = owner;
  const read = run("readwrite", (st, out) => {
    out.value = new Map();
    const first = st.get(FIRST);
    first.onsuccess = () => {
      if (owner !== mine) return;
      if (!ours(first.result, mine)) {
        st.clear();
        st.put({ form: SHELF_FORM, who: mine }, FIRST);
        return;
      }
      const at = st.openCursor(IDBKeyRange.lowerBound('"'));
      at.onsuccess = () => {
        const c = at.result;
        if (!c) return;
        if (c.key !== FIRST && c.key !== PAGES) out.value.set(c.key, c.value);
        c.continue();
      };
    };
  });
  const late = new Promise((ok) => setTimeout(ok, GIVE_UP_MS, null));
  return Promise.race([read, late]).then((v) => (owner === mine && v) || new Map());
}

export function shutShelf() {
  owner = null;
  return run("readwrite", (st) => st.clear());
}

export function shelve(key, value) {
  return guarded("readwrite", (st) => { if (value == null) st.delete(key); else st.put(value, key); });
}

export function shelfEdit(fn) { return guarded("readwrite", fn); }

export function shelvePage(key, value) {
  const size = JSON.stringify(value).length;
  if (size > MOST_BYTES / 4) return unshelve([key]);
  return guarded("readwrite", (st) => {
    st.put(value, key);
    const had = st.get(PAGES);
    had.onsuccess = () => {
      const list = (Array.isArray(had.result) ? had.result : []).filter((p) => p[0] !== key).concat([[key, size]]);
      let bytes = list.reduce((n, p) => n + p[1], 0);
      while (list.length > MOST_PAGES || bytes > MOST_BYTES) {
        const [old, n] = list.shift();
        bytes -= n;
        st.delete(old);
      }
      st.put(list, PAGES);
    };
  });
}

export function pageOf(key) {
  return guarded("readonly", (st, out) => {
    const r = st.get(key);
    r.onsuccess = () => { out.value = r.result; };
  });
}

export function unshelve(keys) {
  return guarded("readwrite", (st) => { for (const k of keys) st.delete(k); });
}

export const cardPage = (space, key) => "!" + space + "|" + String(key).toUpperCase();

export function spaceOfPage(key) {
  const k = String(key);
  return k[0] === "~" ? null : k.replace(/^!/, "").split("|")[0];
}

export function unshelveSpace(space) {
  return guarded("readwrite", (st) => {
    st.delete(space);
    for (const from of [space + "|", "!" + space + "|"]) st.delete(IDBKeyRange.bound(from, from + "\uffff"));
  });
}

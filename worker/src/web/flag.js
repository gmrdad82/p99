export const FLAG_WORDS = {
  report: "Report…",
  report_title: "Report",
  reason_spam: "Spam",
  reason_abuse: "Abuse or harassment",
  reason_other: "Something else",
  report_note: "Anything the Owners should know (optional)",
  report_send: "Send report",
  report_offline: "Reporting needs a connection.",
  cancel: "Cancel",
  card_actions: "Card actions",
  comment_actions: "Comment actions",
  more: "More",
  block_who: "Block {first}…",
  unblock_who: "Unblock {first}…",
  block_title: "Block {name}?",
  block_body: "You won't see their cards and comments, and their mentions and replies won't notify you. They aren't told. You can unblock them in Settings › Account › Blocked people.",
  block: "Block",
  unblock: "Unblock",
  blocking_offline: "Blocking needs a connection.",
  blocked_done: "{name} is blocked.",
  unblocked_done: "{name} is unblocked.",
  delete_comment: "Delete comment…",
  delete_comment_go: "Delete comment",
  delete_comment_body: "Delete this comment? It goes for everyone, with its reactions and files. Replies to it stay.",
  comment_deleted: "Comment deleted.",
  blocked_line: "Comment from a person you blocked",
  show: "Show",
  blocked_people: "Blocked people",
  blocked_none: "You haven't blocked anyone. Block a person from their name on a comment or in People.",
  reports: "Reports",
  reports_of: "Reports in {space}",
  reports_none: "No open reports. When someone reports a card or a comment in {space}, it shows here.",
  card_itself: "The card itself",
  written_by: "By {name}",
  flagged_by: "Flagged by {name} · {ago}",
  dismiss: "Dismiss",
  open_card: "Open card",
  close: "Close",
  failed: "Something went wrong; try again.",
  loading: "Loading…",
};

const CSS = `
:host{all:initial;position:fixed;inset:0;z-index:2147483600;display:grid;place-items:center;font:14px/1.45 var(--p99-font-text,system-ui,sans-serif);color:var(--d-ink,CanvasText)}
.scrim{position:absolute;inset:0;background:var(--d-scrim,rgba(0,0,0,.42))}
.box{position:relative;box-sizing:border-box;width:min(440px,calc(100vw - 24px));max-height:calc(100vh - 32px);overflow:auto;padding:20px;border-radius:14px;background:var(--d-panel,Canvas);color:var(--d-ink,CanvasText);box-shadow:0 18px 48px rgba(0,0,0,.28)}
h2{margin:0 0 12px;font-size:17px;line-height:1.3;font-weight:650}
p{margin:0 0 12px}
.faint{color:var(--d-faint,GrayText);font-size:13px}
.choices{display:grid;gap:6px;margin:0 0 12px}
.choices label{display:flex;gap:10px;align-items:center;padding:9px 12px;border:1px solid var(--d-hair,rgba(127,127,127,.35));border-radius:10px;cursor:pointer}
.choices label:has(input:checked){border-color:var(--d-accent,#5b54e8)}
textarea,input[type=text]{box-sizing:border-box;width:100%;margin:4px 0 12px;padding:8px 10px;border:1px solid var(--d-hair,rgba(127,127,127,.45));border-radius:8px;background:transparent;color:inherit;font:inherit}
textarea{min-height:72px;resize:vertical}
.acts{display:flex;flex-wrap:wrap;gap:8px;justify-content:flex-end;margin-top:4px}
.list .acts{justify-content:flex-start}
button{min-height:34px;padding:0 14px;border:1px solid var(--d-hair,rgba(127,127,127,.45));border-radius:999px;background:transparent;color:inherit;font:inherit;font-weight:600;cursor:pointer}
button.primary{border-color:transparent;background:var(--d-accent,#5b54e8);color:var(--d-on-accent,#fff)}
button.danger{border-color:transparent;background:var(--d-bad,#c43d4b);color:#fff}
button[disabled]{opacity:.5;cursor:default}
button.item{display:block;width:100%;margin:0 0 6px;border-radius:10px;text-align:left}
button.item.danger{background:transparent;color:var(--d-bad,#c43d4b);border-color:var(--d-hair,rgba(127,127,127,.45))}
.said{min-height:1em;margin:8px 0 0;color:var(--d-bad,#c43d4b);font-size:13px}
.said:empty{display:none}
ul{list-style:none;margin:0;padding:0}
li.row{padding:12px 0;border-top:1px solid var(--d-hair,rgba(127,127,127,.3))}
li.row:first-child{border-top:0}
.row b{font-weight:650}
.row q{display:block;margin:4px 0;color:var(--d-ink,CanvasText);quotes:"“" "”"}
.pill{display:inline-block;margin-right:6px;padding:1px 8px;border-radius:999px;background:var(--d-raised,rgba(127,127,127,.15));font-size:12px;font-weight:600}
`;

let sheetCss = null;
function styled() {
  if (!sheetCss) {
    sheetCss = new CSSStyleSheet();
    sheetCss.replaceSync(CSS);
  }
  return sheetCss;
}

export function say(key, args, words) {
  const v = (words && key in words ? words[key] : FLAG_WORDS[key]) || key;
  return v.replace(/\{([a-z]+)\}/g, (m, k) => (args && k in args ? String(args[k]) : m));
}

export function h(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k === "class") e.className = v;
    else if (k === "text") e.textContent = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else e.setAttribute(k, v === true ? "" : v);
  }
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) e.append(kid);
  return e;
}

export function firstName(p) {
  const name = String((p && (p.name || p.username)) || "").trim();
  return name.split(/\s+/)[0] || name;
}

export function ago(at) {
  const then = Date.parse(at);
  if (Number.isNaN(then)) return "";
  const s = Math.max(0, (Date.now() - then) / 1000);
  if (s < 60) return "just now";
  return (s < 3600 ? Math.floor(s / 60) + "m" : s < 86400 ? Math.floor(s / 3600) + "h" : Math.floor(s / 86400) + "d") + " ago";
}

function offline() {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

function wrong(e, fallback) {
  return offline() ? say(fallback) : (e && e.message) || say("failed");
}

export function dialog(title, build, o = {}) {
  const host = document.createElement("p99-flag");
  const shadow = host.attachShadow({ mode: "open" });
  shadow.adoptedStyleSheets = [styled()];
  const back = document.activeElement;
  const said = h("p", { class: "said", role: "alert" });
  const box = h("div", { class: "box", role: "dialog", "aria-modal": "true", "aria-label": title, tabindex: "-1" }, h("h2", { text: title }));
  const d = {
    host,
    shadow,
    box,
    said: (text) => { said.textContent = text || ""; },
    close: () => {
      if (!host.isConnected) return;
      host.remove();
      if (o.closed) o.closed();
      try { if (back && back.focus) back.focus({ preventScroll: true }); } catch (x) {}
    },
  };
  box.append(...[].concat(build(d) || []).flat(Infinity).filter((x) => x != null && x !== false), said);
  shadow.append(h("div", { class: "scrim", onclick: () => d.close() }), box);
  for (const kind of ["keydown", "keyup", "keypress"]) host.addEventListener(kind, (e) => e.stopPropagation());
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { e.preventDefault(); d.close(); return; }
    if (e.key !== "Tab") return;
    const all = Array.from(box.querySelectorAll("button, input, textarea, a[href]")).filter((x) => !x.disabled && x.getClientRects().length);
    if (!all.length) return;
    const at = all.indexOf(shadow.activeElement);
    if (e.shiftKey && at <= 0) { e.preventDefault(); all[all.length - 1].focus(); }
    else if (!e.shiftKey && at === all.length - 1) { e.preventDefault(); all[0].focus(); }
  });
  document.body.append(host);
  const first = box.querySelector("input:checked, input, textarea, button.primary, button") || box;
  first.focus({ preventScroll: true });
  return d;
}

export function actions(title, items) {
  return dialog(title, (d) => [
    items.filter(Boolean).map((it) => h("button", { type: "button", class: "item" + (it.danger ? " danger" : ""), text: it.label, onclick: () => { d.close(); it.run(); } })),
    h("div", { class: "acts" }, h("button", { type: "button", text: say("cancel"), onclick: () => d.close() })),
  ]);
}

export function reportSheet({ send, key, comment = null, told }) {
  return dialog(say("report_title"), (d) => {
    const reasons = ["spam", "abuse", "other"];
    const choices = h("div", { class: "choices", role: "radiogroup", "aria-label": say("report_title") },
      reasons.map((r, i) => h("label", null, h("input", { type: "radio", name: "reason", value: r, checked: i === 0 }), h("span", { text: say("reason_" + r) }))));
    const note = h("textarea", { name: "note", maxlength: "500", "aria-label": say("report_note"), placeholder: say("report_note") });
    const go = h("button", { type: "button", class: "primary", "data-act": "send-report", text: say("report_send") });
    go.addEventListener("click", () => {
      const picked = choices.querySelector("input:checked");
      go.disabled = true;
      d.said("");
      send("POST", "/cards/" + encodeURIComponent(key) + "/report", { comment, reason: picked ? picked.value : "spam", note: note.value.trim() }).then((r) => {
        d.close();
        if (told) told((r && r.said) || "");
      }, (e) => {
        go.disabled = false;
        d.said(wrong(e, "report_offline"));
      });
    });
    return [choices, h("label", null, h("span", { class: "faint", text: say("report_note") }), note), h("div", { class: "acts" }, h("button", { type: "button", text: say("cancel"), onclick: () => d.close() }), go)];
  });
}

export function blockSheet({ send, person, blocked, done }) {
  const name = (person && (person.name || person.username)) || "";
  if (blocked) {
    return send("DELETE", "/blocks/" + encodeURIComponent(person.username)).then(() => { if (done) done(false, say("unblocked_done", { name })); }, (e) => { if (done) done(null, wrong(e, "blocking_offline")); });
  }
  return dialog(say("block_title", { name }), (d) => {
    const go = h("button", { type: "button", class: "danger", "data-act": "block", text: say("block") });
    go.addEventListener("click", () => {
      go.disabled = true;
      d.said("");
      send("PUT", "/blocks/" + encodeURIComponent(person.username)).then(() => {
        d.close();
        if (done) done(true, say("blocked_done", { name }));
      }, (e) => {
        go.disabled = false;
        d.said(wrong(e, "blocking_offline"));
      });
    });
    return [h("p", { text: say("block_body") }), h("div", { class: "acts" }, h("button", { type: "button", text: say("cancel"), onclick: () => d.close() }), go)];
  });
}

export function deleteCommentSheet({ send, key, comment, done }) {
  return dialog(say("delete_comment_go"), (d) => {
    const go = h("button", { type: "button", class: "danger", "data-act": "delete-comment", text: say("delete_comment_go") });
    go.addEventListener("click", () => {
      go.disabled = true;
      d.said("");
      send("DELETE", "/cards/" + encodeURIComponent(key) + "/comments/" + encodeURIComponent(comment)).then((r) => {
        d.close();
        if (done) done(r, say("comment_deleted"));
      }, (e) => {
        go.disabled = false;
        d.said(wrong(e, "failed"));
      });
    });
    return [h("p", { text: say("delete_comment_body") }), h("div", { class: "acts" }, h("button", { type: "button", text: say("cancel"), onclick: () => d.close() }), go)];
  });
}

export function commentMenu({ send, key, comment, author, mine, owner, blocked, told, changed }) {
  const first = firstName(author);
  return actions(say("comment_actions"), [
    { label: say("report"), run: () => reportSheet({ send, key, comment, told }) },
    !mine && author && author.username ? { label: say(blocked ? "unblock_who" : "block_who", { first }), run: () => blockSheet({ send, person: author, blocked, done: (on, text) => { if (told) told(text, on === null); if (on !== null && changed) changed(); } }) } : null,
    owner ? { label: say("delete_comment"), danger: true, run: () => deleteCommentSheet({ send, key, comment, done: (r, text) => { if (told) told(text); if (changed) changed(); } }) } : null,
  ]);
}

export function personMenu({ send, person, blocked, told, changed }) {
  const first = firstName(person);
  return actions(person.name || person.username, [
    { label: say(blocked ? "unblock_who" : "block_who", { first }), danger: !blocked, run: () => blockSheet({ send, person, blocked, done: (on, text) => { if (told) told(text, on === null); if (on !== null && changed) changed(); } }) },
  ]);
}

export function blockedLine(show) {
  return h("p", { class: "p99-blocked-line" }, h("span", { text: say("blocked_line") }), " ", h("button", { type: "button", class: "p99-blocked-show", text: say("show"), onclick: show }));
}

export function blockedList({ spaces, changed }) {
  const box = h("div", { class: "p99-blocked-list" }, h("p", { class: "faint", text: say("loading") }));
  const draw = () => Promise.all(spaces.map((s) => s.send("GET", "/blocks").then((r) => ((r && r.blocked) || []).map((b) => ({ ...b, space: s })), () => []))).then((lists) => {
    const byName = new Map();
    for (const b of lists.flat()) {
      const had = byName.get(b.username) || { username: b.username, name: b.name, at: b.at, spaces: [] };
      had.spaces.push(b.space);
      byName.set(b.username, had);
    }
    const people = [...byName.values()].sort((a, b) => a.username.localeCompare(b.username));
    if (!people.length) return box.replaceChildren(h("p", { class: "faint", text: say("blocked_none") }));
    box.replaceChildren(h("ul", null, people.map((p) => h("li", { class: "row", "data-username": p.username },
      h("b", { text: p.name || p.username }), " ", h("span", { class: "faint", text: "@" + p.username }),
      h("div", { class: "faint", text: p.spaces.map((s) => s.name).filter(Boolean).join(", ") }),
      h("div", { class: "acts" }, h("button", { type: "button", "data-act": "unblock", text: say("unblock"), onclick: (e) => {
        e.currentTarget.disabled = true;
        Promise.all(p.spaces.map((s) => s.send("DELETE", "/blocks/" + encodeURIComponent(p.username)))).then(() => { if (changed) changed(); return draw(); }, () => draw());
      } }))))));
    return people.length;
  });
  box.p99Ready = draw();
  return box;
}

export function blockedSheet({ spaces, changed }) {
  return dialog(say("blocked_people"), (d) => [h("div", { class: "list" }, blockedList({ spaces, changed })), h("div", { class: "acts" }, h("button", { type: "button", text: say("close"), onclick: () => d.close() }))]);
}

export function reportsSheet({ send, space, open }) {
  return dialog(say("reports_of", { space }), (d) => {
    const list = h("div", { class: "list" }, h("p", { class: "faint", text: say("loading") }));
    const draw = () => send("GET", "/reports").then((r) => {
      const all = ((r && r.reports) || []).filter((x) => x.state === "open");
      if (!all.length) return list.replaceChildren(h("p", { class: "faint", text: say("reports_none", { space }) }));
      list.replaceChildren(h("ul", null, all.map((x) => {
        const act = (label, cls, run) => h("button", { type: "button", class: cls || null, "data-act": label, text: say(label), onclick: run });
        return h("li", { class: "row", "data-report": String(x.id) },
          h("span", { class: "pill", text: say("reason_" + x.reason) }), h("b", { text: x.key }), " ", h("span", { text: x.title || "" }),
          h("q", { text: x.comment ? x.excerpt || "" : say("card_itself") }),
          x.author ? h("div", { class: "faint", text: say("written_by", { name: x.author.name || x.author.username || "" }) }) : null,
          h("div", { class: "faint", text: say("flagged_by", { name: (x.by && (x.by.name || x.by.username)) || "", ago: ago(x.at) }) }),
          x.note ? h("p", { text: x.note }) : null,
          h("div", { class: "acts" },
            act("dismiss", null, () => send("POST", "/reports/" + x.id + "/dismiss", {}).then(draw, (e) => d.said(wrong(e, "failed")))),
            x.comment
              ? act("delete_comment_go", "danger", () => deleteCommentSheet({ send, key: x.key, comment: x.comment, done: () => draw() }))
              : act("open_card", null, () => { d.close(); if (open) open(x.key); })));
      })));
    }, (e) => list.replaceChildren(h("p", { class: "faint", text: wrong(e, "failed") })));
    draw();
    return [list, h("div", { class: "acts" }, h("button", { type: "button", text: say("close"), onclick: () => d.close() }))];
  });
}

export function blocksOf(send) {
  return send("GET", "/blocks").then((r) => new Set(((r && r.blocked) || []).map((b) => b.username)), () => new Set());
}

export function withoutBlocked(d, blocked) {
  if (!d || !Array.isArray(d.cards) || !blocked || !blocked.size) return d;
  return Object.assign({}, d, { cards: d.cards.filter((c) => !(c && typeof c.reporter === "string" && blocked.has(c.reporter))) });
}

const LINES = new Map();
const WAIT = 15000;

export function stream(url, ticket, to) {
  const at = new URL(url, location.href);
  at.protocol = at.protocol === "https:" ? "wss:" : "ws:";
  let line = LINES.get(at.href);
  if (!line) LINES.set(at.href, (line = open(at)));
  const me = { ticket, to };
  line.subs.add(me);
  if (line.state && to.state) to.state(line.state);
  line.go();
  return {
    close() { if (line.subs.delete(me) && !line.subs.size) line.end(); },
    get state() { return line.state; },
    get tries() { return line.tries; },
  };
}

function open(at) {
  const L = { subs: new Set(), ws: null, tries: 0, was: false, timer: 0, beat: 0, heard: 0, pinged: 0, state: "" };
  const each = (f) => { for (const m of Array.from(L.subs)) f(m.to); };
  const tell = (s) => { L.state = s; each((to) => to.state && to.state(s)); };
  const link = () => (L.tries > 2 || navigator.onLine === false ? "off" : L.was ? "reconnecting" : "connecting");
  const drop = () => {
    const ws = L.ws;
    L.ws = null;
    clearInterval(L.beat);
    clearTimeout(L.timer);
    if (ws) { ws.onclose = null; try { ws.close(1000); } catch (x) {} }
  };
  const again = () => {
    drop();
    if (!L.subs.size) return;
    const wait = Math.min(30000, 1000 * Math.pow(2, L.tries++)) * (0.75 + Math.random() * 0.5);
    tell(link());
    L.timer = setTimeout(L.go, wait);
  };
  const ping = (sock) => {
    if (L.ws !== sock) return;
    if (L.pinged && L.heard < L.pinged) return again();
    L.pinged = Date.now();
    try { sock.send("ping"); } catch (x) {}
  };
  const wake = () => {
    if (navigator.onLine === false) { drop(); return tell("off"); }
    if (!document.hidden && !L.ws) L.go();
  };
  L.go = () => {
    if (L.ws || !L.subs.size) return;
    clearTimeout(L.timer);
    tell(link());
    const mark = { close() {} };
    L.ws = mark;
    const late = new Promise((_, no) => setTimeout(() => no(new Error("no answer")), WAIT));
    Promise.race([L.subs.values().next().value.ticket(), late]).then((r) => {
      const t = r && (r.ticket || r.t);
      if (L.ws !== mark) return;
      if (!t) throw new Error("no ticket");
      if (typeof r.version === "string") each((to) => to.version && to.version(r.version));
      const u = new URL(at.href);
      u.searchParams.set("t", t);
      const sock = new WebSocket(u.href);
      L.ws = sock;
      const stall = setTimeout(() => { if (sock.readyState === 0) sock.close(); }, WAIT);
      sock.onopen = () => {
        clearTimeout(stall);
        if (L.ws !== sock) return;
        const back = L.was;
        L.tries = 0;
        L.was = true;
        L.heard = Date.now();
        L.pinged = 0;
        clearInterval(L.beat);
        L.beat = setInterval(() => ping(sock), 20000);
        tell("live");
        if (back) each((to) => to.back && to.back());
      };
      sock.onmessage = (m) => {
        L.heard = Date.now();
        if (m.data === "pong") return;
        each((to) => {
          let ev = null;
          try { ev = JSON.parse(m.data); } catch (x) { return; }
          if (ev && typeof ev === "object") to.event(ev);
        });
      };
      sock.onclose = () => { clearTimeout(stall); if (L.ws === sock) { L.ws = null; again(); } };
    }).catch(() => { if (L.ws === mark) { L.ws = null; again(); } });
  };
  L.end = () => {
    drop();
    LINES.delete(at.href);
    removeEventListener("online", wake);
    removeEventListener("offline", wake);
    document.removeEventListener("visibilitychange", wake);
  };
  addEventListener("online", wake);
  addEventListener("offline", wake);
  document.addEventListener("visibilitychange", wake);
  return L;
}

import look from "/_p99/look.js?v=__P99_VERSION__";

export const MOST_MS = 300000;
const BITS = 32000;
const TICK_MS = 200;
const KINDS = [
  ["audio/mp4;codecs=mp4a.40.2", "audio/mp4"],
  ["audio/ogg;codecs=opus", "audio/ogg"],
  ["audio/webm;codecs=opus", "audio/webm"],
];
const svg = (body) => `<svg viewBox="0 0 20 20" aria-hidden="true">${body}</svg>`;
const drawn = ({ line, fill }) => svg((line ? `<path fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" d="${line}"/>` : "") + (fill ? `<path fill="currentColor" d="${fill}"/>` : ""));
const MIC = drawn(look.icons.microphone);
const STOP = drawn(look.icons.stop);
const PLAY = svg('<path fill="currentColor" d="M7 4.6C7 3.8 7.9 3.3 8.6 3.7L16.6 9.1C17.2 9.5 17.2 10.5 16.6 10.9L8.6 16.3C7.9 16.7 7 16.2 7 15.4Z"/>');
const PAUSE = svg('<path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" d="M7 5V15M13 5V15"/>');

export function clock(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}

export function label(ms) { return "Voice note, " + clock(Math.max(1000, ms)); }

function made(tag, attrs, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "onclick") e.addEventListener("click", v);
    else if (k === "art") e.innerHTML = v;
    else if (v !== null) e.setAttribute(k, v);
  }
  e.append(...kids.filter(Boolean));
  return e;
}
function face(b, art, words) {
  b.innerHTML = art;
  b.title = words;
  b.setAttribute("aria-label", words);
}

let sounding = null;
export function hush() { if (sounding) sounding.pause(); }

export function player(src, ms, words) {
  let audio = null, frame = 0;
  const fill = made("i", {});
  const line = made("span", { class: "p99-voice-line", role: "slider", tabindex: "0", "aria-label": words.voice, "aria-valuemin": "0", "aria-valuemax": String(Math.round(ms / 1000)), "aria-valuenow": "0" }, fill);
  const time = made("small", { class: "p99-voice-time" });
  const button = made("button", { type: "button", class: "p99-voice-b", onclick: () => press() });
  const box = made("div", { class: "p99-voice", "data-state": "still" }, button, line, time);
  const whole = () => (audio && Number.isFinite(audio.duration) && audio.duration > 0 ? audio.duration : ms / 1000);
  const show = () => {
    const at = audio ? Math.min(1, audio.currentTime / whole()) : 0;
    fill.style.transform = `scaleX(${at})`;
    time.textContent = clock(at > 0 ? at * ms : ms);
    line.setAttribute("aria-valuenow", String(Math.round((at * ms) / 1000)));
  };
  const step = () => {
    show();
    if (!box.isConnected) return audio.pause();
    frame = audio.paused ? 0 : requestAnimationFrame(step);
  };
  const state = (now) => {
    box.dataset.state = now;
    face(button, now === "playing" ? PAUSE : PLAY, now === "playing" ? words.pause : words.play);
  };
  const ready = () => {
    if (audio) return audio;
    audio = new Audio();
    audio.preload = "auto";
    audio.src = src;
    audio.addEventListener("play", () => {
      if (sounding && sounding !== audio) sounding.pause();
      sounding = audio;
      state("playing");
      if (!frame) step();
    });
    audio.addEventListener("pause", () => { if (sounding === audio) sounding = null; state("still"); });
    audio.addEventListener("ended", () => { audio.currentTime = 0; state("still"); show(); });
    audio.addEventListener("seeked", show);
    audio.addEventListener("error", () => { state("still"); time.textContent = words.failed; audio = null; });
    return audio;
  };
  const press = () => {
    const a = ready();
    if (a.paused) a.play().catch(() => {});
    else a.pause();
  };
  const seek = (part) => {
    ready().currentTime = Math.max(0, Math.min(0.999, part)) * whole();
    show();
  };
  line.addEventListener("click", (e) => {
    const r = line.getBoundingClientRect();
    if (r.width) seek((e.clientX - r.left) / r.width);
  });
  line.addEventListener("keydown", (e) => {
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
    if (!way) return;
    e.preventDefault();
    e.stopPropagation();
    seek((ready().currentTime + way * 5) / whole());
  });
  state("still");
  show();
  box.p99Stop = () => { if (audio) audio.pause(); };
  return box;
}

export function kindOf(can = (type) => typeof MediaRecorder === "function" && MediaRecorder.isTypeSupported(type)) {
  return KINDS.find(([type]) => can(type)) || null;
}
export function records() {
  return !!(typeof navigator === "object" && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && kindOf());
}

export function recorder({ words, changed, refused }) {
  let stage = "none", clip = null, taking = null, box = null, born = false;
  const row = made("div", { class: "p99-voice-row", hidden: "" });
  const mic = made("button", { type: "button", class: "p99-tool p99-mic", onclick: () => press() });
  const drop = (word) => {
    const b = made("button", { type: "button", class: "p99-voice-b p99-voice-x", title: word, "aria-label": word, onclick: () => discard() });
    b.textContent = "×";
    return b;
  };
  const paint = () => {
    const on = stage === "recording";
    face(mic, on ? STOP : MIC, on ? words.stop : words.record);
    mic.dataset.state = stage;
    mic.disabled = stage === "ready" || stage === "asking";
    row.hidden = stage !== "recording" && stage !== "ready";
    if (box) box.p99Stop();
    box = null;
    if (on) row.replaceChildren(made("i", { class: "p99-voice-dot", "aria-hidden": "true" }), made("span", { class: "p99-voice-on", role: "timer" }, "0:00"), made("small", {}, words.recording), drop(words.discard));
    else if (stage === "ready") {
      box = player(clip.url, clip.ms, words);
      row.replaceChildren(box, drop(words.discard));
    } else row.replaceChildren();
    if (born && stage !== "asking") changed();
  };
  const close = () => {
    if (!taking) return;
    clearInterval(taking.tick);
    for (const track of taking.stream.getTracks()) track.stop();
  };
  const holding = (blob, ms, uid) => {
    clip = { blob, ms: Math.max(1, Math.min(MOST_MS, Math.round(ms))), uid: uid || crypto.randomUUID(), url: URL.createObjectURL(blob) };
    stage = "ready";
    paint();
  };
  const none = () => {
    if (clip) URL.revokeObjectURL(clip.url);
    clip = null;
    taking = null;
    stage = "none";
    paint();
  };
  async function start() {
    hush();
    stage = "asking";
    paint();
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      if (stage !== "asking") return void stream.getTracks().forEach((t) => t.stop());
      const [mimeType, type] = kindOf();
      const from = new MediaRecorder(stream, { mimeType, audioBitsPerSecond: BITS, audioBitrateMode: "constant" });
      const parts = [];
      const it = (taking = { stream, from, type, parts, began: performance.now(), tick: 0 });
      from.addEventListener("dataavailable", (e) => { if (e.data.size) parts.push(e.data); });
      it.over = new Promise((done) => from.addEventListener("stop", done, { once: true }));
      from.addEventListener("start", () => { it.began = performance.now(); });
      from.start();
      stream.getAudioTracks()[0].addEventListener("ended", () => { if (taking === it) finish(); });
      stage = "recording";
      paint();
      it.tick = setInterval(() => {
        const ms = performance.now() - it.began;
        const time = row.querySelector(".p99-voice-on");
        if (time) time.textContent = clock(Math.min(MOST_MS, Math.floor(ms / 1000) * 1000));
        if (ms >= MOST_MS || !row.isConnected) finish();
      }, TICK_MS);
    } catch (e) {
      if (stream) stream.getTracks().forEach((t) => t.stop());
      none();
      refused(e && (e.name === "NotFoundError" || e.name === "OverconstrainedError") ? words.no_mic : words.not_allowed);
    }
  }
  function finish() {
    const it = taking;
    if (!it) return Promise.resolve(clip);
    return (it.done ??= (async () => {
      const ms = performance.now() - it.began;
      if (it.from.state !== "inactive") it.from.stop();
      await it.over;
      close();
      if (taking !== it) return null;
      taking = null;
      try {
        const raw = new Blob(it.parts, { type: it.type });
        if (!raw.size) throw new Error();
        if (it.type === "audio/mp4") holding(raw, ms);
        else {
          let bytes = new Uint8Array(await raw.arrayBuffer());
          if (it.type === "audio/webm") bytes = oggOf(bytes);
          holding(new Blob([bytes], { type: "audio/ogg" }), oggMs(bytes) || ms);
        }
      } catch (e) {
        none();
        refused(words.failed);
      }
      return clip;
    })());
  }
  function discard() {
    const it = taking;
    taking = null;
    if (it) {
      clearInterval(it.tick);
      if (it.from.state !== "inactive") it.from.stop();
      it.stream.getTracks().forEach((t) => t.stop());
    }
    none();
    if (mic.isConnected) mic.focus();
  }
  function press() {
    if (stage === "none") start();
    else if (stage === "recording") finish();
  }
  paint();
  born = true;
  return {
    mic, row, finish,
    any: () => stage === "recording" || stage === "ready",
    kept: () => (clip ? { blob: clip.blob, ms: clip.ms, uid: clip.uid } : undefined),
    keep: (was) => { if (was && was.blob) holding(was.blob, was.ms, was.uid); },
    sent: none,
  };
}

const MASTERS = new Set([0x1a45dfa3, 0x18538067, 0x1654ae6b, 0xae, 0x1f43b675, 0xa0]);
const PRIVATE = 0x63a2, SIMPLE = 0xa3, BLOCK = 0xa1;
const PACKETS = 50;
const PRE_SKIP_AT = 10;

function packetsOf(webm) {
  let at = 0, head = null;
  const packets = [];
  const vint = (keep) => {
    const first = webm[at];
    let size = 1;
    for (let bit = 0x80; size <= 8 && !(first & bit); bit >>= 1) size++;
    if (size > 8 || at + size > webm.length) throw new Error("not a WebM sound");
    let value = keep ? first : first & (0xff >> size), full = (first & (0xff >> size)) === 0xff >> size;
    for (let k = 1; k < size; k++) {
      value = value * 256 + webm[at + k];
      full &&= webm[at + k] === 0xff;
    }
    at += size;
    return !keep && full ? Infinity : value;
  };
  while (at < webm.length) {
    const id = vint(true), size = vint(false);
    if (id !== 0x1a45dfa3 && MASTERS.has(id)) continue;
    const end = Math.min(webm.length, at + size);
    if (id === PRIVATE) head = webm.slice(at, end);
    if (id === SIMPLE || id === BLOCK) {
      vint(false);
      if (webm[at + 2] & 0x06) throw new Error("laced sound");
      if (end > at + 3) packets.push(webm.subarray(at + 3, end));
    }
    at = end;
  }
  if (!head || !packets.length) throw new Error("no sound in it");
  return { head, packets };
}

export function samplesOf(packet) {
  const kind = packet[0] >> 3, code = packet[0] & 3;
  const each = kind < 12 ? [480, 960, 1920, 2880][kind & 3] : kind < 16 ? [480, 960][kind & 1] : [120, 240, 480, 960][kind & 3];
  return each * (code === 0 ? 1 : code < 3 ? 2 : packet[1] & 63);
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  let r = n << 24;
  for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
  return r >>> 0;
});

function page(packets, { flags, granule, serial, n }) {
  const lacing = packets.flatMap((p) => [...Array(Math.floor(p.length / 255)).fill(255), p.length % 255]);
  const out = new Uint8Array(27 + lacing.length + packets.reduce((sum, p) => sum + p.length, 0));
  const view = new DataView(out.buffer);
  out.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
  view.setBigInt64(6, BigInt(granule), true);
  view.setUint32(14, serial, true);
  view.setUint32(18, n, true);
  out[26] = lacing.length;
  out.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  let crc = 0;
  for (const byte of out) crc = ((crc << 8) ^ CRC[(crc >>> 24) ^ byte]) >>> 0;
  view.setUint32(22, crc, true);
  return out;
}

export function oggOf(webm, serial = Math.floor(Math.random() * 0xffffffff)) {
  const { head, packets } = packetsOf(webm);
  const vendor = new TextEncoder().encode("P99");
  const tags = new Uint8Array(16 + vendor.length);
  tags.set(new TextEncoder().encode("OpusTags"));
  tags[8] = vendor.length;
  tags.set(vendor, 12);
  const pages = [page([head], { flags: 2, granule: 0, serial, n: 0 }), page([tags], { flags: 0, granule: 0, serial, n: 1 })];
  let granule = 0;
  for (let at = 0; at < packets.length; ) {
    const some = [];
    let laces = 0;
    while (at < packets.length && some.length < PACKETS && laces + Math.floor(packets[at].length / 255) + 1 <= 255) {
      laces += Math.floor(packets[at].length / 255) + 1;
      granule += samplesOf(packets[at]);
      some.push(packets[at++]);
    }
    pages.push(page(some, { flags: at === packets.length ? 4 : 0, granule, serial, n: pages.length }));
  }
  const out = new Uint8Array(pages.reduce((sum, p) => sum + p.length, 0));
  let to = 0;
  for (const p of pages) {
    out.set(p, to);
    to += p.length;
  }
  return out;
}

export function oggMs(ogg) {
  const view = new DataView(ogg.buffer, ogg.byteOffset, ogg.byteLength);
  let at = 0, skip = null, last = 0;
  while (at + 27 <= ogg.length && view.getUint32(at) === 0x4f676753) {
    const laces = ogg[at + 26];
    let size = 27 + laces;
    for (let k = 0; k < laces; k++) size += ogg[at + 27 + k];
    if (skip === null) skip = view.getUint16(at + 27 + laces + PRE_SKIP_AT, true);
    const granule = view.getBigInt64(at + 6, true);
    if (granule > 0n) last = Number(granule);
    at += size;
  }
  return Math.max(0, Math.round((last - (skip || 0)) / 48));
}

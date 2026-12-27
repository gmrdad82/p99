const RANGE = /^bytes=(\d{0,15})-(\d{0,15})$/;
const PLAYS = /^(image\/(png|jpeg|webp|gif|avif)|video\/(mp4|webm|quicktime)|audio\/(mpeg|wav|ogg|opus|flac|mp4))$/;
const VIEWS = /^(text\/html|application\/pdf)$/;
const KIND = /^[a-z0-9][a-z0-9!#$&^_.+-]{0,126}\/[a-z0-9][a-z0-9!#$&^_.+-]{0,126}$/;
const LIFE_SECONDS = 3600;

const LINKED_BOARD = /^(https:\/\/[a-z0-9.-]+(:\d{1,5})?|http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?)$/;

export function sealFor(board) {
  const from = LINKED_BOARD.test(board || "") ? ` ${board}` : "";
  return `sandbox allow-scripts allow-popups; default-src 'unsafe-inline' data: blob:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'self'${from}`;
}

export function viewable(type) {
  return VIEWS.test(type || "");
}

export function playable(type) {
  return PLAYS.test(type || "");
}

export function isVideo(type) {
  return /^video\//.test(type || "");
}

export const MAX_FRAME_BYTES = 128 * 1024;
const MAX_FRAME_SIDE = 1024;

export function frameOf(row) {
  return { ...row, r2_key: `${row.r2_key}/frame`, bytes: row.frame, type: "image/jpeg", name: `${row.name}.jpg` };
}

export function jpegSize(bytes) {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
  for (let at = 2; at + 9 < bytes.length; ) {
    if (bytes[at] !== 0xff) return null;
    const mark = bytes[at + 1];
    if (mark >= 0xc0 && mark <= 0xc2) return { width: (bytes[at + 7] << 8) | bytes[at + 8], height: (bytes[at + 5] << 8) | bytes[at + 6] };
    if (mark < 0xc3 || mark === 0xd9 || mark === 0xda) return null;
    at += 2 + ((bytes[at + 2] << 8) | bytes[at + 3]);
  }
  return null;
}

export function isFrame(bytes) {
  const size = jpegSize(bytes);
  return size !== null && size.width > 0 && size.height > 0 && Math.max(size.width, size.height) <= MAX_FRAME_SIDE;
}

export function previews(type) {
  return playable(type) || viewable(type);
}

export function fileKind(raw) {
  const type = String(raw || "").split(";")[0].trim().toLowerCase();
  return KIND.test(type) ? type : "application/octet-stream";
}

export function contentDisposition(name) {
  const ascii = name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  const encoded = encodeURIComponent(name).replace(/[!'()*]/g, (ch) => `%${ch.charCodeAt(0).toString(16).toUpperCase()}`);
  return `attachment; filename="${ascii}"; filename*=UTF-8''${encoded}`;
}

export function downloadHeaders(row) {
  return {
    "content-type": row.type,
    "content-disposition": contentDisposition(row.name),
    "x-content-type-options": "nosniff",
    "content-security-policy": "default-src 'none'; sandbox",
    "cache-control": "private, no-store",
    "x-content-sha256": row.sha256,
  };
}

export function rangeOf(header, size) {
  if (!header) return null;
  const m = RANGE.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "")) return null;
  let start;
  let end;
  if (m[1] === "") {
    const tail = Number(m[2]);
    if (tail === 0) return { bad: true };
    start = Math.max(0, size - tail);
    end = size - 1;
  } else {
    start = Number(m[1]);
    end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1);
  }
  if (start >= size || start > end) return { bad: true };
  return { start, end };
}

export async function served(bucket, row, request, headers) {
  const range = rangeOf(request.headers.get("range"), row.bytes);
  const base = { ...headers, "accept-ranges": "bytes" };
  if (range && range.bad) return new Response(null, { status: 416, headers: { ...base, "content-range": `bytes */${row.bytes}` } });
  const object = await bucket.get(row.r2_key, range ? { range: { offset: range.start, length: range.end - range.start + 1 } } : undefined);
  if (!object) return null;
  if (!range) return new Response(object.body, { status: 200, headers: { ...base, "content-length": String(row.bytes) } });
  return new Response(object.body, {
    status: 206,
    headers: { ...base, "content-length": String(range.end - range.start + 1), "content-range": `bytes ${range.start}-${range.end}/${row.bytes}` },
  });
}

export function expiry(now) {
  const at = Math.floor(Date.parse(now) / 1000) + LIFE_SECONDS;
  return Math.ceil(at / LIFE_SECONDS) * LIFE_SECONDS;
}

export const MEDIA_PATH = /^\/_p99\/media\/(\d{1,12})\/(\d{1,12})\/(\d{10,12})\/([0-9a-f]{32})$/;

export const FRAME_PATH = /^\/_p99\/media\/frame\/(\d{1,12})\/(\d{1,12})\/(\d{10,12})\/([0-9a-f]{32})$/;

export const VIEW_PATH = /^\/_p99\/view\/(\d{1,12})\/(\d{1,12})\/(\d{10,12})\/([0-9a-f]{32})$/;

export function pageCounter() {
  const latin = new TextDecoder("latin1");
  const page = /\/Type\s*\/Page[^A-Za-z0-9]/g;
  let tail = "";
  let n = 0;
  return {
    feed(chunk) {
      const text = tail + latin.decode(chunk, { stream: true });
      page.lastIndex = 0;
      for (let m; (m = page.exec(text)); ) if (m.index + m[0].length > tail.length) n++;
      tail = text.slice(-24);
    },
    count: () => (n > 0 ? n : null),
  };
}

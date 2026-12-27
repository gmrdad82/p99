const SIDE = 480;
const AIM = 40 * 1024;
const QUALITIES = [0.82, 0.7, 0.55, 0.4];
const SHORT = 6;
const AROUND = [5, 6, 7, 8, 4, 3, 2];
const PARTS = [0.5, 0.65, 0.8, 0.35, 0.2];
const LIMIT_MS = 12000;

export function times(seconds) {
  return seconds < SHORT ? PARTS.map((part) => part * seconds) : AROUND.filter((t) => t < seconds);
}

export function judge(data) {
  const count = Math.max(1, data.length / 4);
  const light = new Array(256).fill(0);
  const sum = [0, 0, 0], square = [0, 0, 0];
  let total = 0;
  for (let at = 0; at + 3 < data.length; at += 4) {
    for (let c = 0; c < 3; c++) {
      sum[c] += data[at + c];
      square[c] += data[at + c] ** 2;
    }
    const y = 0.2126 * data[at] + 0.7152 * data[at + 1] + 0.0722 * data[at + 2];
    total += y;
    light[Math.min(255, Math.round(y))]++;
  }
  const mean = total / count;
  let top = 255;
  for (let above = light[255]; top > 0 && above < count * 0.05; ) above += light[--top];
  const spread = Math.max(...sum.map((s, c) => Math.sqrt(Math.max(0, square[c] / count - (s / count) ** 2))));
  return { good: top >= 40 && mean >= 12 && spread >= 6, worth: spread + Math.min(64, mean) / 4 };
}

function heard(film, name, stop) {
  return new Promise((resolve, reject) => {
    film.addEventListener(name, resolve, { once: true, signal: stop });
    film.addEventListener("error", () => reject(new Error("unreadable")), { once: true, signal: stop });
    stop.addEventListener("abort", () => reject(new Error("too long")), { once: true });
  });
}

async function seek(film, at, stop) {
  const there = heard(film, "seeked", stop);
  film.currentTime = at;
  await there;
}

function draw(film) {
  const k = Math.min(1, SIDE / Math.max(film.videoWidth, film.videoHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(film.videoWidth * k));
  canvas.height = Math.max(1, Math.round(film.videoHeight * k));
  const pen = canvas.getContext("2d", { willReadFrequently: true });
  pen.imageSmoothingQuality = "high";
  pen.drawImage(film, 0, 0, canvas.width, canvas.height);
  return { canvas, ...judge(pen.getImageData(0, 0, canvas.width, canvas.height).data) };
}

async function pressed(canvas) {
  let blob = null;
  for (const quality of QUALITIES) {
    blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
    if (!blob || blob.type !== "image/jpeg") return null;
    if (blob.size <= AIM) break;
  }
  return blob;
}

export async function stillOf(src, shared = false) {
  const film = document.createElement("video");
  const stop = new AbortController();
  const late = setTimeout(() => stop.abort(), LIMIT_MS);
  let best = null, seconds = 0;
  try {
    film.muted = true;
    film.playsInline = true;
    film.preload = "auto";
    if (shared) film.crossOrigin = "anonymous";
    const known = heard(film, "loadeddata", stop.signal);
    film.src = src;
    await known;
    if (!film.videoWidth) return null;
    if (!Number.isFinite(film.duration)) await seek(film, 1e7, stop.signal);
    seconds = Number.isFinite(film.duration) ? film.duration : film.currentTime;
    for (const at of times(seconds)) {
      await seek(film, at, stop.signal);
      const got = draw(film);
      if (!best || got.good || got.worth > best.worth) best = got;
      if (got.good) break;
    }
  } catch {
  } finally {
    clearTimeout(late);
    stop.abort();
    film.removeAttribute("src");
    film.load();
  }
  const blob = best && (await pressed(best.canvas));
  return blob && { blob, seconds: seconds > 0 ? Math.max(1, Math.round(seconds)) : null };
}

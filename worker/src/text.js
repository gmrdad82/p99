export function fold(text) {
  return String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

export function chars(text) {
  let n = 0;
  for (const _ of text) n += 1;
  return n;
}

export function isChars(value, min, max) {
  if (typeof value !== "string" || value.length > max * 2) return false;
  const n = chars(value);
  return n >= min && n <= max;
}

export function sameFolded(a, b) {
  return typeof a === "string" && typeof b === "string" && fold(a) === fold(b);
}

export function sameCase(a, b) {
  return typeof a === "string" && typeof b === "string" && asciiLower(a) === asciiLower(b);
}

export function namedBy(list, asked, nameOf) {
  const exact = list.filter((x) => sameCase(nameOf(x), asked));
  return exact.length > 0 ? exact : list.filter((x) => sameFolded(nameOf(x), asked));
}

function asciiLower(text) {
  return text.replace(/[A-Z]/g, (ch) => ch.toLowerCase());
}

export function findPhrase(text) {
  const folded = fold(text);
  return chars(folded) >= 3 ? `"${folded.replace(/"/g, '""')}"` : null;
}

export function findIds(phrase, bind) {
  return `SELECT rowid FROM items_find WHERE items_find MATCH ${bind(phrase)}`;
}

export function searchMatch(column, text, bind, item = "i") {
  const exact = `instr(${column}, ${bind(fold(text))}) > 0`;
  const phrase = findPhrase(text);
  return phrase ? `${item}.id IN (${findIds(phrase, bind)}) AND ${exact}` : exact;
}

export const MAX_SPACE_NAME = 64;

export function spaceNamed(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  return Array.from(raw.trim()).slice(0, MAX_SPACE_NAME).join("").trim();
}

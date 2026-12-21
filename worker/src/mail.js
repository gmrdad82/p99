const LIGHT = {
  accent: "#3b7dd8",
  "on-accent": "#ffffff",
  ink: "#0c1a2b",
  muted: "#2b405a",
  rule: "#6d87a4",
};

const COLOUR = /^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([0-9.,%\s]{1,60}\)|[a-zA-Z]{3,20})$/;

export function escapeHtml(text) {
  return String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function palette(theme) {
  const out = { ...LIGHT };
  if (theme && typeof theme === "object") {
    for (const name of Object.keys(LIGHT)) {
      const value = theme[name];
      if (typeof value === "string" && COLOUR.test(value.trim())) out[name] = value.trim();
    }
  }
  return out;
}

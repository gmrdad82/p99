const PAGE = new Set(["/_p99", "/_p99/", "/_p99/app.js", "/_p99/app.css"]);

export function appAt(env) {
  const raw = typeof env.APP_HOST === "string" ? env.APP_HOST.trim().toLowerCase() : "";
  if (!raw) return null;
  const cut = raw.indexOf("/");
  if (cut < 0) return { host: raw, mounted: false };
  return { host: raw.slice(0, cut), mounted: true };
}

export function claims(env, url, request) {
  if (url.hostname.endsWith(".workers.dev")) return true;
  const at = appAt(env);
  if (at === null || url.hostname !== at.host) return false;
  if (!at.mounted) return true;
  const path = url.pathname;
  if (PAGE.has(path) || path.startsWith("/_p99/app/") || (path.startsWith("/_p99/") && CARD_PATH.test(path))) return true;
  if (path === "/_p99/api/stream") return url.searchParams.get("app") === "1";
  return path.startsWith("/_p99/api/") && request.headers.get("x-p99-app") === "1";
}

export function rootHop(env, url, request) {
  const at = appAt(env);
  if (!at?.mounted || url.hostname !== at.host || url.pathname !== "/") return null;
  return request.method === "GET" || request.method === "HEAD" ? `/_p99${url.search}` : null;
}

export const CARD_PATH = /^\/(?:_p99\/)?[A-Za-z]{1,10}-\d{1,15}$/;

export function toHttps(env, request) {
  if (env.HTTPS_ONLY !== "1") return null;
  const url = new URL(request.url);
  if (url.protocol !== "http:") return null;
  if (request.method !== "GET" && request.method !== "HEAD") {
    return new Response(JSON.stringify({ error: "https_only", message: "use https" }), { status: 403, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
  }
  url.protocol = "https:";
  return new Response(null, { status: 301, headers: { location: url.toString(), "cache-control": "no-store" } });
}

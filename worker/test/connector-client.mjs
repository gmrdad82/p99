import { createHash, createHmac, randomBytes } from "node:crypto";

export const RETURNS = {
  claude: "https://claude.ai/api/mcp/auth_callback",
  "claude-code": "http://localhost:53123/callback",
  chatgpt: "https://chatgpt.com/connector_platform_oauth_redirect",
  codex: "http://127.0.0.1:53124/callback",
};
export const NAMES = { claude: "Claude", "claude-code": "Claude Code (example)", chatgpt: "ChatGPT", codex: "Codex" };
export const NEWEST = "2026-07-28";

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32(bytes) {
  let bits = "";
  for (const b of bytes) bits += b.toString(2).padStart(8, "0");
  return (bits.match(/.{1,5}/g) ?? []).map((five) => ALPHABET[parseInt(five.padEnd(5, "0"), 2)]).join("");
}

function fromBase32(text) {
  const bits = [...text].map((ch) => ALPHABET.indexOf(ch).toString(2).padStart(5, "0")).join("");
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
}

export function digitsOf(key, atMs = Date.now(), steps = 0) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(atMs / 30000) + steps));
  const mac = createHmac("sha1", typeof key === "string" ? fromBase32(key) : key).update(counter).digest();
  const at = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(at) & 0x7fffffff) % 1000000).padStart(6, "0");
}

export function newVerifier() {
  const verifier = randomBytes(32).toString("base64url");
  return { verifier, challenge: createHash("sha256").update(verifier).digest("base64url") };
}

export const unescaped = (text) => text.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

export function hiddenOf(html, name) {
  const found = new RegExp(`<input type="hidden" name="${name}" value="([^"]*)">`).exec(html);
  return found ? unescaped(found[1]) : null;
}

export function goingTo(html) {
  const found = /<meta http-equiv="refresh" content="0;url=([^"]*)">/.exec(html);
  return found ? new URL(unescaped(found[1])) : null;
}

export function visitor(origin, send, { client = "claude", address = RETURNS[client], id = null, ip = "203.0.113.10" } = {}) {
  const issuer = `${origin}/_p99`;
  const resource = `${issuer}/mcp`;
  const read = async (response) => {
    const text = await response.text();
    let json = null;
    try {
      json = JSON.parse(text);
    } catch {}
    return { status: response.status, headers: response.headers, text, json };
  };
  const go = async (method, path, { headers = {}, body } = {}) => read(await send(`${origin}${path}`, { method, headers: { "cf-connecting-ip": ip, ...headers }, body, redirect: "manual" }));
  const form = (path, fields, headers = {}) => go("POST", path, { headers: { "content-type": "application/x-www-form-urlencoded", ...headers }, body: new URLSearchParams(fields).toString() });
  const v = { origin, issuer, resource, address, client, id, cookie: null, pair: null, ...newVerifier(), go, form };

  v.register = async (more = {}) => {
    const done = await go("POST", "/_p99/connect/register", { headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [address], client_name: NAMES[client], ...more }) });
    if (done.status === 201) v.id = done.json.client_id;
    return done;
  };
  v.query = (more = {}) => {
    const fields = { response_type: "code", client_id: v.id, redirect_uri: address, code_challenge: v.challenge, code_challenge_method: "S256", resource, state: "a-state", scope: "cards", ...more };
    return new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== null)).toString();
  };
  v.open = async (more = {}) => {
    const page = await go("GET", `/_p99/connect/authorize?${v.query(more)}`);
    v.request = hiddenOf(page.text, "request");
    return page;
  };
  v.signIn = async (email, totp, more = {}, headers = {}) => {
    const page = await form("/_p99/connect/signin", { request: v.request ?? "", email, totp, ...more }, { origin, ...headers });
    v.pass = hiddenOf(page.text, "pass");
    const cookie = /^(__Host-p99-connect=[^;]+);/.exec(page.headers.get("set-cookie") ?? "");
    if (cookie) v.cookie = cookie[1];
    return page;
  };
  v.decide = async (decision = "allow", more = {}, headers = {}) => {
    const page = await form("/_p99/connect/allow", { pass: v.pass ?? "", decision, ...more }, { origin, cookie: v.cookie ?? "", ...headers });
    const to = goingTo(page.text);
    v.code = to?.searchParams.get("code") ?? null;
    return { ...page, to };
  };
  const keep = (done) => {
    if (done.status === 200) v.pair = { access: done.json.access_token, refresh: done.json.refresh_token };
    return done;
  };
  v.exchange = async (more = {}) => {
    const fields = { grant_type: "authorization_code", code: v.code, client_id: v.id, redirect_uri: address, resource, code_verifier: v.verifier, ...more };
    return keep(await form("/_p99/connect/token", Object.entries(fields).filter(([, value]) => value !== null)));
  };
  v.renew = async (refresh = v.pair.refresh, more = {}) => {
    const fields = { grant_type: "refresh_token", refresh_token: refresh, client_id: v.id, resource, ...more };
    return keep(await form("/_p99/connect/token", Object.entries(fields).filter(([, value]) => value !== null)));
  };
  v.revoke = (token = v.pair.refresh) => form("/_p99/connect/revoke", { token, client_id: v.id });
  v.rpc = (message, { token = v.pair?.access, headers = {} } = {}) =>
    go("POST", "/_p99/mcp", { headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: typeof message === "string" ? message : JSON.stringify(message) });
  v.call = (name = "list_projects", given = {}, how = {}) => v.rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: given } }, how);
  v.connect = async (email, totp) => {
    if (!v.id) await v.register();
    for (const [step, run] of [["open", () => v.open()], ["sign in", () => v.signIn(email, totp)], ["allow", () => v.decide()], ["exchange", () => v.exchange()]]) {
      const done = await run();
      if (done.status !== 200) throw new Error(`${step}: ${done.status} ${done.text.replace(/<style>[\s\S]*?<\/style>/, "").slice(0, 2000)}`);
    }
    return v;
  };
  return v;
}

export function modern(method, params = {}, { id = 1, headers = {} } = {}) {
  const meta = { "io.modelcontextprotocol/protocolVersion": NEWEST, "io.modelcontextprotocol/clientCapabilities": {}, "io.modelcontextprotocol/clientInfo": { name: "example", version: "1" } };
  return [
    { jsonrpc: "2.0", id, method, params: { ...params, _meta: meta } },
    { headers: { "mcp-protocol-version": NEWEST, "mcp-method": method, ...(params.name ? { "mcp-name": params.name } : {}), ...headers } },
  ];
}

export function pageData(html) {
  const tag = /<div id="connect"([^>]*)>/.exec(html);
  return tag ? Object.fromEntries([...tag[1].matchAll(/ data-([a-z]+)="([^"]*)"/g)].map((m) => [m[1], unescaped(m[2])])) : null;
}

export function boardVisitor(origin, send, { client = "claude", address = RETURNS[client], sessionOf = (who) => who } = {}) {
  const resource = `${origin}/mcp`;
  const v = { origin, resource, client, address, id: null, pair: null, ...newVerifier() };
  const keep = (done) => {
    if (done.status === 200) v.pair = { access: done.json.access_token, refresh: done.json.refresh_token };
    return done;
  };
  const form = (path, fields) => send(path, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(fields).toString() });
  v.register = async (more = {}) => {
    const done = await send("/connect/register", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ redirect_uris: [address], client_name: NAMES[client], ...more }) });
    if (done.status === 201) v.id = done.json.client_id;
    return done;
  };
  v.query = (more = {}) => {
    const fields = { response_type: "code", client_id: v.id, redirect_uri: address, code_challenge: v.challenge, code_challenge_method: "S256", resource, state: "a-state", scope: "cards", ...more };
    return new URLSearchParams(Object.entries(fields).filter(([, value]) => value !== null)).toString();
  };
  v.open = async (more = {}) => {
    if (!v.id) await v.register();
    const page = await send(`/connect/authorize?${v.query(more)}`);
    v.data = pageData(page.text);
    return page;
  };
  v.allow = async (who, chosen, { request = v.data?.request, headers = {} } = {}) => {
    const done = await send("/connect/allow", { method: "POST", headers: { origin, "content-type": "application/json", authorization: `Bearer ${sessionOf(who)}`, ...headers }, body: JSON.stringify({ request, spaces: chosen }) });
    if (done.status === 200) {
      v.to = new URL(done.json.to);
      v.code = v.to.searchParams.get("code");
    }
    return done;
  };
  v.exchange = async (more = {}) => keep(await form("/connect/token", { grant_type: "authorization_code", code: v.code, client_id: v.id, redirect_uri: address, resource, code_verifier: v.verifier, ...more }));
  v.renew = async (refresh = v.pair.refresh) => keep(await form("/connect/token", { grant_type: "refresh_token", refresh_token: refresh, client_id: v.id, resource }));
  v.revoke = () => form("/connect/revoke", { token: v.pair.refresh, client_id: v.id });
  v.rpc = (message, { token = v.pair?.access, headers = {} } = {}) =>
    send("/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers }, body: JSON.stringify(message) });
  v.call = (name = "list_cards", given = {}, how = {}) => v.rpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: given } }, how);
  v.use = async (name, given) => {
    const done = await v.call(name, given);
    if (done.status !== 200) throw new Error(`${name}: ${done.status} ${done.text}`);
    const { content, isError } = done.json.result;
    const text = content[0].text;
    return { text, isError: isError === true, value: text.startsWith("{") ? JSON.parse(text) : null };
  };
  v.connect = async (who, chosen) => {
    for (const [step, run] of [["open", () => v.open()], ["allow", () => v.allow(who, chosen)], ["exchange", () => v.exchange()]]) {
      const done = await run();
      if (done.status !== 200) throw new Error(`${step}: ${done.status} ${done.text.replace(/<style>[\s\S]*?<\/style>/, "").slice(0, 1000)}`);
    }
    return v;
  };
  return v;
}

import { base64Url, derived, encoder, fromBase64Url as decoded, open, seal } from "./bytes.js";
import { spaceNamed } from "./text.js";
import { escapeHtml, palette } from "./mail.js";

const RESEND_API = "https://api.resend.com";
const LOCAL_API = /^http:\/\/(127\.0\.0\.1|localhost)(:\d{1,5})?$/;
const MAX_FORM_BYTES = 4096;

function fromBase64Url(text) {
  return typeof text === "string" && text.length >= 1 && text.length <= 700 ? decoded(text) : null;
}

function optOutKey(env) {
  return derived(env, "p99 mail opt-out", { name: "HMAC", hash: "SHA-256", length: 256 }, ["sign", "verify"]);
}

export async function sealCode(env, secret) {
  return seal(env, "p99 code", secret);
}

export async function openCode(env, sealed) {
  try {
    const secret = new TextDecoder().decode(await open(env, "p99 code", sealed));
    return /^[0-9a-z]{12}$/.test(secret) ? secret : null;
  } catch {
    return null;
  }
}

const PROVIDERS = {
  resend: {
    batch: 100,
    ready: (env) => typeof env.RESEND_API_KEY === "string" && env.RESEND_API_KEY.length > 0,
    async send(env, from, messages, idempotency) {
      const base = LOCAL_API.test(env.RESEND_API_URL || "") ? env.RESEND_API_URL : RESEND_API;
      const shaped = messages.map((m) => ({
        from,
        to: [m.to],
        subject: m.subject,
        text: m.text,
        html: m.html,
        ...(m.replyTo ? { reply_to: m.replyTo } : {}),
        ...(m.headers ? { headers: m.headers } : {}),
        ...(m.attachments ? { attachments: m.attachments } : {}),
      }));
      const single = shaped.length === 1 && shaped[0].attachments;
      const response = await fetch(`${base}/emails${single ? "" : "/batch"}`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${env.RESEND_API_KEY}`,
          "content-type": "application/json; charset=utf-8",
          "idempotency-key": idempotency,
        },
        body: JSON.stringify(single ? shaped[0] : shaped),
      });
      return { ok: response.ok, status: response.status };
    },
  },
};

export function mailSettings(env, row) {
  if (row) {
    const provider = PROVIDERS[row.provider];
    return provider && row.sender && provider.ready(env) ? { provider: row.provider, from: row.sender } : null;
  }
  return PROVIDERS.resend.ready(env) && env.MAIL_FROM ? { provider: "resend", from: env.MAIL_FROM } : null;
}

export function mailer(env, settings) {
  const provider = settings && PROVIDERS[settings.provider];
  if (!provider) return null;
  return {
    batch: provider.batch,
    send: (messages, idempotency) => provider.send(env, settings.from, messages, idempotency),
  };
}

async function signed(env, message) {
  return base64Url(await crypto.subtle.sign("HMAC", await optOutKey(env), encoder.encode(message)));
}

async function verified(env, message, mac) {
  const bytes = fromBase64Url(mac);
  if (!bytes || bytes.length !== 32) return false;
  return crypto.subtle.verify("HMAC", await optOutKey(env), bytes, encoder.encode(message));
}

export async function offToken(env, email) {
  return `${base64Url(encoder.encode(email))}.${await signed(env, `p99 email me off\n${email}`)}`;
}

export async function readOff(env, token) {
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== 2) return null;
  const bytes = fromBase64Url(parts[0]);
  if (!bytes) return null;
  let email;
  try {
    email = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
  return (await verified(env, `p99 email me off\n${email}`, parts[1])) ? email : null;
}

export async function imageToken(env, id, email) {
  return `${id}.${base64Url(encoder.encode(email))}.${await signed(env, `p99 mail image\n${id}\n${email}`)}`;
}

export async function readImage(env, token) {
  const parts = typeof token === "string" ? token.split(".") : [];
  if (parts.length !== 3 || !/^[1-9]\d{0,14}$/.test(parts[0])) return null;
  const bytes = fromBase64Url(parts[1]);
  if (!bytes) return null;
  const email = new TextDecoder().decode(bytes);
  return (await verified(env, `p99 mail image\n${parts[0]}\n${email}`, parts[2])) ? { id: Number(parts[0]), email } : null;
}

function page(status, title, body, theme, scriptPolicy = "'none'", head = "") {
  const c = palette(theme);
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="referrer" content="no-referrer"><title>${escapeHtml(title)}</title>${head}<style>body{margin:0;padding:48px 16px;background:#ffffff;color:${c.ink};font:15px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,Arial,sans-serif}main{max-width:480px;margin:0 auto}h1{font-size:20px;margin:0 0 12px}p{margin:0 0 16px;color:${c.muted}}button,a.b{display:inline-block;padding:8px 14px;border:0;border-radius:6px;background:${c.accent};color:${c["on-accent"]};font:600 15px system-ui,sans-serif;text-decoration:none;cursor:pointer}</style></head><body><main>${body}</main></body></html>`;
  return new Response(html, {
    status,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
      "x-content-type-options": "nosniff",
      "content-security-policy": `default-src 'none'; style-src 'unsafe-inline'; script-src ${scriptPolicy}; form-action 'self'; base-uri 'none'; frame-ancestors 'none'`,
    },
  });
}

function notFound(theme) {
  return page(404, "P99", "<h1>This link isn't valid</h1><p>It may be cut short or meant for another site.</p>", theme);
}

async function formOf(request) {
  const declared = Number(request.headers.get("content-length") || "0");
  if (!Number.isFinite(declared) || declared > MAX_FORM_BYTES) return null;
  const text = await request.text();
  if (text.length > MAX_FORM_BYTES) return null;
  return new URLSearchParams(text);
}

async function imagePage(request, env, url, reads) {
  if (request.method !== "GET" && request.method !== "HEAD") return notFound(null);
  const claim = await readImage(env, url.searchParams.get("i"));
  const row =
    claim === null
      ? null
      : await env.DB.prepare(
          "SELECT item_id, internal, r2_key, type, bytes FROM attachments WHERE id = ?1 AND internal = 0 AND stored_at IS NOT NULL AND role IN ('screenshot', 'region', 'page')",
        )
          .bind(claim.id)
          .first();
  const shown = row && /^image\/(webp|png|jpeg)$/.test(row.type) && (await reads(claim.email.toLowerCase(), row));
  const object = shown ? await env.BUCKET.get(row.r2_key) : null;
  if (!object) return notFound(null);
  return new Response(request.method === "HEAD" ? null : object.body, {
    status: 200,
    headers: {
      "content-type": row.type,
      "content-length": String(row.bytes),
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
      "content-security-policy": "default-src 'none'; sandbox",
    },
  });
}

async function emailOffPage(request, env, url, theme) {
  if (request.method !== "GET" && request.method !== "POST") return notFound(theme);
  const email = await readOff(env, url.searchParams.get("off"));
  if (!email) return notFound(theme);
  let off = true;
  if (request.method === "POST") {
    const form = await formOf(request);
    if (!form) return notFound(theme);
    off = form.get("undo") !== "1";
  }
  await (off
    ? env.DB.prepare("DELETE FROM email_on WHERE email = ?1").bind(email)
    : env.DB.prepare("INSERT OR IGNORE INTO email_on (email, at) VALUES (?1, ?2)").bind(email, new Date().toISOString())
  ).run();
  const space = spaceNamed(env.SPACE_NAME) ? `in ${escapeHtml(spaceNamed(env.SPACE_NAME))}` : "in this space";
  const body = off
    ? `<h1>Email me is off ${space}</h1><p>P99 mails ${escapeHtml(email)} nothing more ${space}. Turn it back on from your Profile, or here.</p><form method="post"><input type="hidden" name="undo" value="1"><button>Turn it back on</button></form>`
    : `<h1>Email me is on ${space}</h1><p>${escapeHtml(email)} gets a digest of their cards ${space} again.</p><form method="post"><button>Turn it off</button></form>`;
  return page(200, "P99: Email me", body, theme);
}

export async function mailPage(request, env, url, keyOf, reads) {
  const app = typeof env.APP_HOST === "string" && env.APP_HOST.trim().toLowerCase() === url.hostname;
  if (!app) return notFound(null);
  if (url.pathname === "/_p99/mail" && url.searchParams.has("i")) return imagePage(request, env, url, reads);
  if (url.pathname === "/_p99/mail" && url.searchParams.has("off")) return emailOffPage(request, env, url, null);
  return notFound(null);
}

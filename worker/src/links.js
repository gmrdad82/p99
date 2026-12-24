import { HANDLE_RULE, K, boardLinks, directBoard, doorUrl } from "./kit.js";
import { base64 } from "./bytes.js";
import { spaceNamed } from "./text.js";
import { escapeHtml } from "./mail.js";
import { mailer, mailSettings, sealCode } from "./mailer.js";
import { LOGO_HEIGHT, LOGO_ID, LOGO_PNG, LOGO_WIDTH } from "./mail-logo.js";
import { qrPng } from "./qr.js";
import { APP_DOWNLOAD } from "./look.js";

export function boardLink(door, handle, secret) {
  return `${door}/${handle}#p99=${secret}`;
}

export function inviteLink(env, secret) {
  const own = directBoard(env);
  if (own) return `${own}/#p99=${secret}`;
  const door = doorOf(env);
  return door ? boardLink(door.url, door.handle, secret) : null;
}

export function doorOf(env) {
  if (directBoard(env)) return null;
  const door = doorUrl(env);
  const handle = typeof env.HANDLE === "string" ? env.HANDLE.trim() : "";
  if (!door || !HANDLE_RULE.test(handle)) return null;
  return { url: door, host: new URL(door).host, handle };
}

export const QR_ID = "p99-authenticator";
const QR_SHOWN = 120;
const DOWNLOAD = "https://pitomd.com/p99/download/";
const FONT = "font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif";
const MONO = "font-family:Menlo,Consolas,'Courier New',monospace";
const BLUE = "#0b4dff";
const GREEN = "#17a34a";
const LINK = `color:${BLUE};font-weight:600`;
const SIGN_IN = "Type this code to sign in to the P99 app or the P99 website.";
const SIGN_IN_FIRST = "Type this code in the P99 app on your computer.";
export const ON_COMPUTER = "Open this on your computer. P99 is set up in its desktop app, on Linux or macOS; after that you can sign in on your phone, your tablet or the web.";
const ADD_KEY = "Add it once to an authenticator: scan the QR code with your phone, or paste the key into 1Password. After your code, P99 asks for the 6-digit number it shows.";
const NO_FORWARD = "Don't forward this mail.";

const bare = (url) => url.replace(/^https?:\/\//, "").replace(/\/$/, "");
const p = (style, html) => `<p style="${style}">${html}</p>`;
const heading = (words, colour) => p(`margin:0;font-size:12px;font-weight:700;letter-spacing:.06em;color:${colour}`, escapeHtml(words));

function leadOf({ first, kind, space, key, carried }) {
  const say = (who, at) => {
    if (kind === "added") return `Hi ${who}, here is your new P99 authenticator key for ${at}: any old one no longer works.`;
    if (kind === "relink") {
      if (key) return `Hi ${who}, here is your new P99 access for ${at}: the old code and key no longer work.`;
      return `Hi ${who}, here is your new P99 code for ${at}: the old one no longer works.${carried ? " Your authenticator stays as it is." : ""}`;
    }
    return `Hi ${who}, you're invited to ${at} on P99. Here is what you need.`;
  };
  return { text: say(first, space), html: say(escapeHtml(first), `<b>${escapeHtml(space)}</b>`) };
}

function codeSection(n, secret, own, first) {
  const words = `${n} · YOUR P99 CODE`;
  const line = own ? `In the P99 app${first ? " on your computer" : ""}, choose Join a space and type this code with the space's address, ${bare(own)}.` : first ? SIGN_IN_FIRST : SIGN_IN;
  return {
    text: [words, secret, line].join("\n"),
    html: [
      heading(words, BLUE),
      `<div style="${MONO};font-size:26px;font-weight:700;letter-spacing:2px;margin:4px 0 8px">${escapeHtml(secret)}</div>`,
      p("margin:0 0 22px", escapeHtml(line)),
    ].join(""),
  };
}

function keySection(n, key) {
  const words = `${n} · YOUR AUTHENTICATOR KEY`;
  return {
    text: [words, key, ADD_KEY].join("\n"),
    html: [
      heading(words, GREEN),
      `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 8px;border-collapse:collapse"><tr>`,
      `<td style="vertical-align:middle;width:${QR_SHOWN}px;padding:0 16px 0 0"><img src="cid:${QR_ID}" width="${QR_SHOWN}" height="${QR_SHOWN}" alt="QR code for your authenticator" style="display:block;width:${QR_SHOWN}px;height:${QR_SHOWN}px;border:0"></td>`,
      `<td style="vertical-align:middle;${MONO};font-size:17px;font-weight:700;letter-spacing:1px;word-break:break-all">${escapeHtml(key)}</td>`,
      "</tr></table>",
      p("margin:0 0 22px", escapeHtml(ADD_KEY)),
    ].join(""),
  };
}

function getSection(page, appLink) {
  if (!APP_DOWNLOAD) {
    const lines = [page ? ["Open the space on the web: ", page, bare(page)] : null, appLink ? [page ? "Or in the P99 app: " : "Open the space in the P99 app: ", appLink, appLink] : null].filter(Boolean);
    return {
      text: lines.map(([words, url]) => words + url).join("\n"),
      html: lines.map(([words, url, shown]) => p("margin:0 0 4px", `${escapeHtml(words)}<a href="${escapeHtml(url)}" style="${LINK}">${escapeHtml(shown)}</a>`)).join(""),
    };
  }
  const app = `<a href="${DOWNLOAD}" style="${LINK}">${escapeHtml(bare(DOWNLOAD))}</a>`;
  const web = page ? ` · or use the website: <a href="${escapeHtml(page)}" style="${LINK}">${escapeHtml(bare(page))}</a>` : "";
  const open = appLink ? `Once it's installed, open the space in the app: ${appLink}` : "";
  return {
    text: `Get the P99 app: ${DOWNLOAD}${page ? ` · or use the website: ${page}` : ""}${open ? `\n${open}` : ""}`,
    html: p("margin:0 0 4px", `Get the P99 app: ${app}${web}`) + (appLink ? p("margin:0 0 4px", `Once it's installed, open the space in the app: <a href="${escapeHtml(appLink)}" style="${LINK}">${escapeHtml(appLink)}</a>`) : ""),
  };
}

export function composeLinkMail({ name, kind = "invite", space, secret = null, key = null, carried = false, page = null, app = null, own = null }) {
  const first = name.trim().split(/\s+/)[0] || name;
  const lead = leadOf({ first, kind, space, key, carried });
  const sections = [];
  const newcomer = kind === "invite";
  if (secret) sections.push(codeSection(sections.length + 1, secret, own, newcomer));
  if (key) sections.push(keySection(sections.length + 1, key));
  const get = getSection(page, app);
  const subject = kind === "added" ? `Your P99 authenticator key for ${space}` : kind === "relink" ? `Your new P99 code for ${space}` : `Your P99 access for ${space}`;
  const text = [newcomer ? ON_COMPUTER : null, lead.text, ...sections.map((s) => s.text), get.text, `${NO_FORWARD}\n— P99`].filter(Boolean).join("\n\n") + "\n";
  const html = [
    `<div style="background:#f4f4f6;padding:24px 12px">`,
    `<div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:10px;padding:24px 28px;${FONT};font-size:15px;line-height:1.55;color:#15171a">`,
    newcomer ? p("margin:0 0 14px;font-weight:700", escapeHtml(ON_COMPUTER)) : "",
    p("margin:0 0 18px", lead.html),
    ...sections.map((s) => s.html),
    get.html,
    p("margin:14px 0 10px;font-size:13px;color:#777777", escapeHtml(NO_FORWARD)),
    `<img src="cid:${LOGO_ID}" width="${LOGO_WIDTH}" height="${LOGO_HEIGHT}" alt="P99" style="display:block;width:${LOGO_WIDTH}px;height:${LOGO_HEIGHT}px;border:0">`,
    "</div></div>",
  ].join("");
  return { subject, text, html };
}

function escaped(text) {
  return [...new TextEncoder().encode(text)]
    .map((b) => (/[A-Za-z0-9._~-]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : `%${b.toString(16).toUpperCase().padStart(2, "0")}`))
    .join("");
}

export function otpauthLink(email, key, space) {
  const issuer = escaped(["P99", ...String(space ?? "").split(/[\s:]+/)].filter(Boolean).join(" "));
  return `otpauth://totp/${issuer}:${escaped(email).replace(/%40/g, "@")}?secret=${key}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

export function spaceName(env) {
  return spaceNamed(env.SPACE_NAME);
}

function pageOf(env, door) {
  const board = boardLinks(env);
  if (board) return board.url;
  const app = typeof env.APP_HOST === "string" ? env.APP_HOST.trim().toLowerCase() : "";
  if (app) return `https://${app}/`;
  return door ? `${door.url}/${door.handle}` : null;
}

async function postman(c, row) {
  const settings = mailSettings(c.env, c.dir.mail);
  const provider = mailer(c.env, settings);
  if (!provider) return { skip: "off" };
  const to = String(row.email).toLowerCase();
  if (to.endsWith(".invalid")) return { skip: "skipped" };
  const replyTo = c.actor && K.isEmail(c.actor.email) && !c.actor.email.endsWith(".invalid") ? c.actor.email : null;
  return { provider, to, extra: replyTo ? { replyTo } : {} };
}

async function deliver(provider, message, idempotency, what, id) {
  try {
    const outcome = await provider.send([message], idempotency);
    if (outcome.ok) return "sent";
    console.error(`the ${what} mail for code ${id} failed with ${outcome.status}`);
  } catch (error) {
    console.error(`the ${what} mail for code ${id} failed: ${error.message}`);
  }
  return "failed";
}

async function accessMessage(c, row, post, door, parts) {
  const known = spaceName(c.env) || (door ? door.handle : null);
  const attachments = [{ filename: `${LOGO_ID}.png`, content: LOGO_PNG, content_type: "image/png", content_id: LOGO_ID }];
  if (parts.key) {
    const { png } = await qrPng(otpauthLink(row.email, parts.key, known));
    attachments.unshift({ filename: `${QR_ID}.png`, content: base64(png), content_type: "image/png", content_id: QR_ID });
  }
  const space = known || "P99";
  return {
    to: post.to,
    ...composeLinkMail({ name: row.name, space, page: pageOf(c.env, door), app: boardLinks(c.env)?.app_url ?? null, own: directBoard(c.env), ...parts }),
    attachments,
    ...post.extra,
  };
}

export async function mailTotp(c, row, key) {
  const post = await postman(c, row);
  if (post.skip) return post.skip;
  const message = await accessMessage(c, row, post, doorOf(c.env), { kind: "added", key });
  const nonce = String(row.totp_secret || "").slice(0, 24);
  return deliver(post.provider, message, `p99-totp-${row.id}-${nonce}`, "authenticator", row.id);
}

export async function mailLink(c, row, secret, { renewed = false, totpKey = null } = {}) {
  const post = await postman(c, row);
  if (post.skip) return { mail: post.skip };
  const door = doorOf(c.env);
  const message = await accessMessage(c, row, post, door, {
    kind: renewed ? "relink" : "invite",
    secret,
    key: totpKey,
    carried: !totpKey && Boolean(row.totp_secret),
  });
  const mail = await deliver(post.provider, message, `p99-link-${row.id}`, "link", row.id);
  return totpKey && mail === "sent" ? { mail, totp_mail: mail } : { mail };
}

export async function relinkCode(c, rawId, given) {
  const body = given ?? await K.readJson(c, K.MAX_JSON_BYTES);
  const id = Number(rawId);
  const uid = body.client_uid ?? null;
  if (uid !== null) K.requireUid(uid);
  const newTotp = body.new_totp ?? false;
  if (typeof newTotp !== "boolean") K.fail(400, "new_totp must be a boolean");
  const wantsMail = body.mail ?? false;
  if (typeof wantsMail !== "boolean") K.fail(400, "mail must be a boolean");
  const { DB } = c.env;
  if (uid !== null) {
    const row = await DB.prepare("SELECT * FROM codes WHERE client_uid = ?1").bind(uid).first();
    if (row && row.created_by !== c.actor.email) K.fail(409, "client_uid is already used");
    if (row) return K.json(200, { code: K.codeOf(row, c.dir) });
  }
  const secret = K.newSecret();
  const hash = await K.codeHash(c.env, secret);
  const sealed = await sealCode(c.env, secret);
  const totp = newTotp ? await K.newTotp(c.env) : null;
  const [, inserted, , old] = await DB.batch([
    DB.prepare("UPDATE codes SET revoked_at = ?2 WHERE id = ?1 AND revoked_at IS NULL").bind(id, c.now),
    DB.prepare(
      `INSERT INTO codes (hash, hint, name, email, manager, role, created_at, created_by, client_uid, totp_secret, totp_step, totp_fails, sealed_code, grant_json)
       SELECT ?2, ?3, name, email, manager, role, ?4, ?5, ?6, COALESCE(?7, totp_secret), CASE WHEN ?7 IS NULL THEN totp_step ELSE 0 END, 0, ?8, grant_json
       FROM codes WHERE id = ?1 AND changes() > 0
       RETURNING *`,
    ).bind(id, hash, secret.slice(-4), c.now, c.actor.email, uid, totp && totp.sealed, sealed),
    DB.prepare("DELETE FROM code_devices WHERE code_id = ?1 AND EXISTS (SELECT 1 FROM codes WHERE id = ?1 AND revoked_at IS NOT NULL)").bind(id),
    DB.prepare("SELECT * FROM codes WHERE id = ?1").bind(id),
  ]);
  K.forgetCodes();
  const row = inserted.results[0];
  if (!row) K.fail(404, "no such code, or it is revoked");
  await K.codesRevoked(c.env);
  const sent = wantsMail ? await mailLink(c, row, secret, { renewed: true, totpKey: totp && totp.key }) : null;
  const board = inviteLink(c.env, secret);
  return K.json(201, {
    code: K.codeOf(row, c.dir),
    secret,
    ...(board ? { board } : {}),
    ...(totp ? { totp_key: totp.key } : {}),
    ...(row.totp_secret ? { totp: totp ? "new" : "carried" } : {}),
    ...(sent ? sent : {}),
    revoked: K.codeOf(old.results[0], c.dir),
  });
}

import { test } from "node:test";
import assert from "node:assert/strict";
import { ON_COMPUTER, boardLink, composeLinkMail, doorOf, inviteLink, otpauthLink } from "../src/links.js";
import { boardLinks } from "../src/kit.js";
import { APP_DOWNLOAD } from "../src/look.js";

const NOW = "2026-10-29T10:00:00.000Z";
const SECRET = "abcdefghjkmn";

const DOOR = { url: "https://p99.example.com", host: "p99.example.com", handle: "example" };
const BOARD = `https://p99.example.com/example#p99=${SECRET}`;

test("the shared board comes from DOOR and HANDLE, and anything else falls back to the space's own wording", () => {
  assert.deepEqual(doorOf({ DOOR: "https://p99.example.com/", HANDLE: "example" }), DOOR);
  assert.deepEqual(doorOf({ DOOR: "http://door.example", HANDLE: "alpha-handle" }), { url: "http://door.example", host: "door.example", handle: "alpha-handle" });
  for (const env of [{}, { DOOR: "https://p99.example.com" }, { HANDLE: "example" }, { DOOR: "p99.example.com", HANDLE: "example" }, { DOOR: "https://p99.example.com/x", HANDLE: "example" }, { DOOR: "https://p99.example.com", HANDLE: "Bad Handle" }]) {
    assert.equal(doorOf(env), null, JSON.stringify(env));
  }
  assert.equal(boardLink(DOOR.url, DOOR.handle, SECRET), BOARD);
});

test("the otpauth link encodes the e-mail as the CLI does", () => {
  assert.equal(otpauthLink("grace+p99@example.com", "AB"), "otpauth://totp/P99:grace%2Bp99@example.com?secret=AB&issuer=P99&algorithm=SHA1&digits=6&period=30");
  assert.equal(otpauthLink("ada@example.com", "AB", " Lab:  north & co "), "otpauth://totp/P99%20Lab%20north%20%26%20co:ada@example.com?secret=AB&issuer=P99%20Lab%20north%20%26%20co&algorithm=SHA1&digits=6&period=30");
});

test("the invite names no site: the code signs in to the app and the website, and no address takes a #p99= tail", () => {
  const mail = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: "https://p99.pitomd.com/example", app: null });
  for (const part of [mail.text, mail.html]) {
    assert.ok(part.includes(SECRET), part);
    assert.equal(part.includes("#p99="), false, part);
    assert.equal(part.includes("P99's buttons"), false, part);
  }
});

test("a space on no shared sign-in invites to its own page and the app, with the code on its own address", () => {
  const env = { SPACE: "abbey", APP_HOST: "p99.abbey.example.com" };
  const board = boardLinks(env);
  assert.deepEqual(board, { url: "https://p99.abbey.example.com/", app_url: "p99://board?space=abbey" });
  assert.equal(inviteLink(env, SECRET), `https://p99.abbey.example.com/#p99=${SECRET}`);
  assert.equal(inviteLink({ ...env, APP_HOST: "example.com/_p99" }, SECRET), `https://example.com/_p99/#p99=${SECRET}`);
  assert.equal(inviteLink({ ...env, PROFILES_KEY: "k", DOOR: "https://p99.example.com", HANDLE: "abbey" }, SECRET), `https://p99.example.com/abbey#p99=${SECRET}`);
});

test("a space on no shared sign-in mails the code with its own address to type in the app's Join a space", () => {
  const mail = composeLinkMail({ name: "Grace Hopper", space: "Abbey", secret: SECRET, page: "https://p99.abbey.example.com/", own: "https://p99.abbey.example.com" });
  assert.match(mail.text, /In the P99 app on your computer, choose Join a space and type this code with the space's address, p99\.abbey\.example\.com\./);
  assert.ok(!/pitomd/.test(mail.text + mail.html));
  const linked = composeLinkMail({ name: "Grace Hopper", space: "Abbey", secret: SECRET, page: "https://p99.example.com/abbey" });
  assert.match(linked.text, /Type this code in the P99 app on your computer\./);
  const again = composeLinkMail({ name: "Grace Hopper", kind: "relink", space: "Abbey", secret: SECRET, page: "https://p99.example.com/abbey" });
  assert.match(again.text, /Type this code to sign in to the P99 app or the P99 website\./);
});

test("a linked space's invite points to the space on the shared board and in the app, never the space's own Worker host", () => {
  for (const [env, handle] of [[{ SPACE: "acme", HANDLE: "acme", APP_HOST: "p99.acme.example.com", PROFILES_KEY: "k" }, "acme"], [{ SPACE: "abbey", APP_HOST: "p99.abbey.example.com", PROFILES_KEY: "k" }, "abbey"], [{ SPACE: "ini", HANDLE: "initech", APP_HOST: "p99.initech.example.com", PROFILES_KEY: "k" }, "initech"]]) {
    const board = boardLinks(env);
    assert.deepEqual(board, { url: `https://p99.pitomd.com/${handle}`, app_url: `p99://board?space=${handle}` });
    const mail = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: board.url, app: board.app_url });
    for (const part of [mail.text, mail.html]) {
      assert.ok(part.includes(`https://p99.pitomd.com/${handle}`) && part.includes(`p99://board?space=${handle}`), part);
      assert.equal(part.includes(`//${env.APP_HOST}`), false, part);
    }
  }
});

test("until a public download exists the mail offers no app download: it opens the space on the web and in the app", () => {
  assert.equal(APP_DOWNLOAD, false);
  const both = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: "https://p99.pitomd.com/example", app: "p99://board?space=example" });
  const web = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: "https://p99.pitomd.com/example", app: null });
  const app = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: null, app: "p99://board?space=example" });
  const none = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: null, app: null });
  for (const mail of [both, web, app, none]) {
    for (const part of [mail.text, mail.html]) {
      assert.equal(/Get the P99 app|pitomd\.com\/p99\/download|installed/i.test(part), false, part);
    }
    assert.equal(mail.text.includes("\n\n\n"), false, mail.text);
  }
  assert.ok(both.text.includes("Open the space on the web: https://p99.pitomd.com/example\nOr in the P99 app: p99://board?space=example\n"), both.text);
  assert.ok(both.html.includes('Open the space on the web: <a href="https://p99.pitomd.com/example"') && both.html.includes(">p99.pitomd.com/example</a>") && both.html.includes('Or in the P99 app: <a href="p99://board?space=example"'), both.html);
  assert.ok(web.text.includes("Open the space on the web: https://p99.pitomd.com/example\n") && !web.text.includes("P99 app:"), web.text);
  assert.ok(app.text.includes("Open the space in the P99 app: p99://board?space=example\n") && !app.text.includes("on the web"), app.text);
  assert.ok(!none.text.includes("Open the space"), none.text);
});

test("an invitation says up front to open it on the computer; a new code or key for someone already in says nothing of it", () => {
  const mail = composeLinkMail({ name: "Grace Hopper", space: "Example", secret: SECRET, page: "https://p99.pitomd.com/example", app: "p99://board?space=example" });
  assert.ok(mail.text.startsWith("Open this on your computer. "), mail.text);
  assert.ok(ON_COMPUTER.startsWith("Open this on your computer."));
  const html = mail.html.indexOf("Open this on your computer.");
  assert.ok(html > 0 && html < mail.html.indexOf("invited to"), "the HTML says it before anything else");
  for (const kind of ["relink", "added"]) {
    const other = composeLinkMail({ name: "Grace Hopper", kind, space: "Example", secret: kind === "relink" ? SECRET : null, key: "ABCD", page: null, app: null });
    assert.equal((other.text + other.html).includes("on your computer"), false, kind);
  }
});

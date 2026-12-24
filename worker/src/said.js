export const SAID = {
  "says": {
    "no such card": "This card is gone. It may have been deleted or merged.",
    "a check or a cross goes only on a card in Validating or Done": "Move this card to Validating or Done first. ✓ or ✗ says how it ended.",
    "no card {key}": "{key} is not on this board. It may have been deleted or merged.",
    "no such card {key}": "{key} is not on this board. It may have been deleted or merged.",
    "{space} has no card {key}": "{key} is not in {space}. It may have been deleted or merged.",
    "{space} is not a space of yours": "You are not in the space {space}. Ask its owner for an invite.",
    "{space}'s sync has stopped": "{space} stopped syncing. Close and reopen P99 to start it again.",
    "this card moved; refreshed": "Someone moved this card at the same time. The board now shows where it is.",
    "the issue is being opened; try again in a minute": "This card is still being filed. Try again in a minute.",
    "client_uid is already used": "This was already sent once. Refresh to see it.",
    "uid is already a file of another card": "This file is already attached to another card.",
    "sign in again": "You were signed out. Sign in again.",
    "sign in first": "Sign in first.",
    "sign in first, then join a space it lists": "Sign in first, then join one of the spaces it lists.",
    "the sign-in lists no space {space}": "Your sign-in does not list the space {space}. Ask its owner for an invite.",
    "the joined space was not kept": "The space was joined but not saved. Try joining again.",
    "the board has no Done lane": "This board has no Done lane. Ask the space's owner to run p99 deploy.",
    "P99 was opened offline, so nothing can be sent": "P99 is offline, so nothing can be sent. Try again when you are back online.",
    "no such invite {id}": "That invite is gone. It may have been removed.",
    "no such code": "That invite is gone. It may have been removed.",
    "no such code {id}": "That invite is gone. It may have been removed.",
    "no such code, or it is revoked": "That invite is gone or was revoked. Ask an Owner for a new one.",
    "this space's board has no six lanes yet; run p99 deploy": "This space needs an update before cards can move. Ask its owner to run p99 deploy.",
    "no lane closes cards; run p99 deploy": "This space has no Done lane yet. Ask its owner to run p99 deploy.",
    "this Worker has no cards yet; run p99 deploy": "This space needs an update. Ask its owner to run p99 deploy.",
    "this Worker has no push yet; run p99 deploy": "This space cannot send phone notifications yet. Ask its owner to run p99 deploy.",
    "the Worker has no CODE_PEPPER secret; run p99 deploy": "This space is not fully set up. Ask its owner to run p99 deploy.",
    "the Cards board has no {lane} lane": "This board has no {lane} lane. Ask the space's owner to run p99 deploy.",
    "the space doesn't answer its member check": "The space did not answer. Try again in a minute.",
    "the profile store doesn't answer; the space asks you to sign in": "Sign-in is not answering right now. Try again in a minute.",
    "the profile store has no secret yet; deploy it again": "Sign-in is not set up on this space yet. Ask its owner to run p99 deploy.",
    "this space has no member check yet; deploy it again": "This space is not fully set up. Ask its owner to run p99 deploy.",
    "this request needs the X-P99-App header": "This request did not come from the P99 app. Update P99 and try again.",
    "this request must come from the P99 page": "Open this from the P99 page and try again.",
    "the body does not match X-Content-SHA256": "The change was damaged on the way. Try again.",
    "the signature does not verify": "This device's sign-in no longer works. Sign in again.",
    "unknown or missing X-P99-Key-Id": "This device's sign-in no longer works. Sign in again.",
    "unknown space or key": "This space does not know this device. Sign in again.",
    "the signature's timestamp is more than a minute away from the Worker's clock; check this computer's clock": "This device's clock is more than a minute off. Set it to the right time and try again.",
    "a valid stream ticket is required": "The live link was refused. P99 keeps trying in the background.",
    "the stream ticket is unknown, used or expired": "The live link was refused. P99 keeps trying in the background.",
    "the database is unreachable": "The space's database did not answer. Try again in a minute.",
    "internal error": "Something went wrong on the space. Try again in a minute.",
    "the body is too large": "That is too large to send. Make it shorter and try again.",
    "the body is larger than {n} bytes": "That is too large to send. Make it shorter and try again.",
    "a file may be at most 20 MB": "A file can be at most 20 MB. Pick a smaller file.",
    "a card holds at most {n} files": "A card holds at most {n} files. Remove one before adding another.",
    "an avatar is a PNG, JPEG or WebP image": "A picture must be a PNG, JPEG or WebP image.",
    "an avatar is at most 256 KB; the page makes it 256×256": "A picture can be at most 256 KB. Pick a smaller one.",
    "a cross comes with a comment saying why; a check needs none": "A ✗ needs a comment saying why. Write one and try again.",
    "this card has a cross: moving it on needs a comment saying why": "This card has ✗. Add a comment saying why before you move it on.",
    "what this code reaches changed; reconnect": "What you can see in this space changed. Sign in again.",
    "only an Owner may do this": "Only an Owner can do this.",
    "a Viewer sees cards and comments on them; only an Editor or an Owner changes a card": "You can read cards and comment on them. Only an Editor or an Owner can change a card.",
    "update P99: this space needs version 5 or newer": "This space needs P99 version 5 or newer. Update P99.",
    "a parked code opens nothing; p99 invites set <id> --space or --project gives it a grant": "This invite opens nothing yet. Ask an Owner to give it a project or the whole space.",
    "this code reaches no project yet": "This invite opens no project yet. Ask an Owner to give it one.",
    "project must name a project: a card moves to another project, never out of one": "A card always belongs to a project. Pick the project to move it to.",
    "project must name a project; p99 projects add makes one": "Pick a project. An Owner or an Editor can add one with p99 projects add.",
    "no project is called {name}": "There is no project called {name}.",
    "no project is called {name}; p99 projects add makes one": "There is no project called {name}. An Owner or an Editor can add it with p99 projects add.",
    "this name can't be used here; pick another": "This name cannot be used here. Pick another name.",
    "{key} is merged into another card; pick a different one": "{key} is already merged into another card. Pick a different one.",
    "a project called {name} exists": "A project called {name} already exists. Pick another name.",
    "a label called {name} exists": "A lane called {name} already exists. Pick another name.",
    "due must be a day like 2026-12-24, today, tomorrow, a weekday such as fri, or none": "Pick a due day like 2026-12-24, or none.",
    "date must be YYYY-MM-DD": "Pick a day like 2026-12-24.",
    "{day} is not a day like 2026-12-24": "{day} is not a day. Use a day like 2026-12-24.",
    "no such person": "That person is not in this space.",
    "no such space": "That space is not here anymore.",
    "no such project": "That project is not here anymore.",
    "no such lane": "That lane is not on the board anymore. Refresh and try again.",
    "no such comment on this card": "That comment is gone. It may have been deleted.",
    "no such file": "That file is gone. It may have been deleted.",
    "no such avatar": "That picture is gone.",
    "no such route": "This space needs an update. Ask its owner to run p99 deploy.",
    "the lanes are the space's; only a code of the whole space renames one": "Lanes belong to the whole space. Only someone who reaches the whole space can rename one.",
    "an internal note needs a code that reaches this card's project": "Only people in this card's project can write an internal note.",
    "nobody revokes their own code; another Owner can": "You cannot remove your own access. Ask another Owner.",
    "this person has signed in; revoke the code instead": "This person has already signed in. Remove their access instead.",
    "this needs a person; set your e-mail in the config": "This needs your e-mail. Add it in Settings and try again.",
    "title must be 1 to {n} characters": "A title needs 1 to {n} characters.",
    "body must be 1 to {n} characters": "The text needs 1 to {n} characters.",
    "body must be at most {n} characters": "The text can be at most {n} characters.",
    "note must be at most {n} characters": "The comment can be at most {n} characters.",
    "name must be 1 to 200 characters": "A name needs 1 to 200 characters.",
    "name must be 1 to 200 characters, no slashes": "A name needs 1 to 200 characters and no slashes.",
    "kind is not known": "That kind is not known.",
    "a duplicate needs duplicate_of": "Say which card this one repeats.",
    "duplicate_of names no card": "That card does not exist. Check its key.",
    "duplicate_of must name another card": "A card cannot repeat itself. Pick another card.",
    "into must name a card": "Pick the card to merge into.",
    "give an e-mail": "Enter an e-mail address.",
    "email must be an e-mail address": "That is not an e-mail address.",
    "{email} is not an e-mail": "{email} is not an e-mail address.",
    "today's limit of {what} is reached": "Today's limit of {what} is reached. Try again tomorrow.",
    "{key} waits to be filed and has no key yet": "{key} is still being filed. Try again in a moment.",
    "say the person's name": "Enter the person's name.",
    "a name needs words": "Enter a name.",
    "a comment needs words": "Write a comment first.",
    "name the cards that repeat it": "Pick the cards that repeat it.",
    "@{who} is taken, or too close to someone else's username": "The username @{who} is taken, or too close to someone else's. Pick another one."
  },
  "examples": [
    ["no such card (404)", "This card is gone. It may have been deleted or merged."],
    ["no card BUG-12", "BUG-12 is not on this board. It may have been deleted or merged."],
    ["acme has no card TSK-9", "TSK-9 is not in acme. It may have been deleted or merged."],
    ["too many tries; wait a few minutes and try again", "Too many tries. Wait a few minutes and try again."],
    ["a card needs a title", "A card needs a title."],
    ["config.toml: line 3, key me: not a string", "config.toml: line 3, key me: not a string."],
    ["The space is paused. Your cards are safe.", "The space is paused. Your cards are safe."],
    ["", ""]
  ]
};

const STATUS = / \(\d{3}\)$/;
const KEEP_CASE = /[._/@0-9]/;
const ENDS = /[.!?…:]$/;

function pieces(pattern) {
  const out = [];
  let at = 0;
  while (true) {
    const open = pattern.indexOf("{", at);
    const shut = open < 0 ? -1 : pattern.indexOf("}", open);
    if (shut < 0) {
      out.push(pattern.slice(at));
      return out;
    }
    out.push(pattern.slice(at, open), pattern.slice(open + 1, shut));
    at = shut + 1;
  }
}

function matched(pattern, text) {
  const p = pieces(pattern);
  if (!text.startsWith(p[0])) return null;
  let at = p[0].length;
  const got = {};
  for (let i = 1; i < p.length; i += 2) {
    const lit = p[i + 1];
    const last = i + 2 >= p.length;
    let end;
    if (last) {
      if (!text.endsWith(lit) || text.length - lit.length < at) return null;
      end = text.length - lit.length;
    } else {
      end = lit.length ? text.indexOf(lit, at) : -1;
      if (end < 0) return null;
    }
    if (end <= at) return null;
    got[p[i]] = text.slice(at, end);
    at = end + lit.length;
  }
  return p.length === 1 ? (text === p[0] ? got : null) : got;
}

function filled(out, got) {
  return out.replace(/\{([a-z]+)\}/g, (all, name) => (name in got ? got[name] : all));
}

function sentence(part) {
  const first = part.split(" ")[0];
  return KEEP_CASE.test(first) ? part : part.charAt(0).toUpperCase() + part.slice(1);
}

export function said(raw) {
  const text = String(raw ?? "").trim().replace(STATUS, "");
  if (!text) return "";
  let best = null;
  for (const [pattern, out] of Object.entries(SAID.says)) {
    const got = matched(pattern, text);
    if (!got) continue;
    const weight = pieces(pattern).filter((_, i) => i % 2 === 0).join("").length;
    if (!best || weight > best.weight || (weight === best.weight && pattern < best.pattern)) best = { pattern, weight, shown: filled(out, got) };
  }
  if (best) return best.shown;
  const shown = text.split("; ").map(sentence).join(". ");
  return ENDS.test(shown) ? shown : shown + ".";
}

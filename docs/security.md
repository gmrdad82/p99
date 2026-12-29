# Security of the P99 page

The P99 page is the space's web board at its own address (`p99 app` prints it), where a person signs in with their e-mail and an authenticator code and reaches the cards of every project their codes cover. This page lists what it defends against and how.

## Sign-in

- **Who can sign in.** Only a live code with an authenticator (TOTP) signs in, with the e-mail it was minted for and the current 6-digit code. There are no passwords and no mailed links. Agents have no sign-in; they use the CLI's signed key.
- **Guessing codes.** Tries are counted in D1 per e-mail (5 in 15 minutes) and per client address (30 in 15 minutes; an IPv6 address counts by its /64), before any lookup, and 10 wrong codes in a row lock that authenticator until an Owner sets it up again (`p99 invites totp <id>`). D1 rather than the `RATE` binding: the counts are exact across Cloudflare's locations and survive a restart, and the binding stays for the per-code request limit. Someone who knows an e-mail can spend that person's tries and, slowly, lock their authenticator; already-trusted browsers on the sites keep working, and an Owner can reset it.
- **Telling people apart.** An unknown e-mail, a code without an authenticator, a locked one and a wrong code get the same 401 with the same words. Each runs the same steps (one lookup, the authenticator check against a stand-in key when there is none, one update), so their timing is alike.
- **Replay.** A 30-second step that has signed in once can't sign in again: the step is claimed in the same statement that opens the session.
- **Compares.** The 6-digit code is compared in constant time. Session tokens are looked up by their keyed hash, never compared as text.
- **Assistants sign in apart.** Claude, Claude Code, ChatGPT and Codex connect once, at the shared board, and get tokens that open nothing here. A person allows it there with their mailed code, and each space they tick gives a one-time grant, good for 2 minutes, on that person's own sign-in to it, so the shared board's sign-in alone opens no space. The shared board keeps hashes of the tokens it gave out, who they are for, which spaces and dates, and nothing a space would accept as a sign-in. Every call it makes to a space is signed with its own Ed25519 key for that one space and link, and the space checks its own row, the person's rights as they are now and its daily limits each time. An assistant can't delete, invite, or change people, projects or settings.
- **A space on its own.** A space that isn't linked to the shared sign-in has a connector at its own address, with the same e-mail, authenticator and counted tries as this page. [The P99 connector](connector.md) holds the rules of both.

## Session

- An opaque 256-bit random token in the cookie `__Host-p99`: `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, 30 days. Only its HMAC (keyed with the Worker's `CODE_PEPPER`) is stored, so the database alone can't sign anyone in.
- Each sign-in makes a new token and deletes the one the browser held; sign-out deletes it on the server and clears the cookie. [Switching spaces](#switching-spaces) covers the second cookie a sign-in sets.
- It ends the moment the code it signed in with is revoked or relinked (every request checks), and when that code's authenticator is set up again.
- A space is reached with the person's live codes, the projects they grant and their roles: each code gives its role on its own projects, and none narrows another; a card in a project no code reaches answers 404. Nothing the browser sends picks the code, the project or the role.
- **A known limit: names of projects.** A project's name is one per space, so an Owner of some projects who renames one of them to a name that a hidden project holds is refused. The refusal says only that the name can't be used, but it tells them that the name is taken. They learn it one guess at a time, each wrong guess renames their own project for everyone to see, and nothing else of the hidden project shows: not its cards, its people or how many there are. An invite or a grant says the same for a hidden project and an unknown one.
- Without a session the page shows only its sign-in form, and every request to its API, the board's and the cards' included, answers 401 before anything else is checked, so it carries no card.
- **The kept copy.** The web board keeps the last boards, cards and people it read in the browser's IndexedDB (`p99-boards`), so a page opens with content before the server answers. It holds no code, token or password. It belongs to one person: the shared board marks it with the signed-in e-mail, a space's own page with the cookie `__Host-p99-kept`, an HMAC of the code's id that opens nothing. Signing out or an ended session wipes it, another person's sign-in starts it empty, and a copy of another format is dropped. It holds at most 120 pages or 24 MB; the oldest leave first.

## Switching spaces

With a shared profile store ([One profile for every space](guides/deploy.md#one-profile-for-every-space)), picking a space in the header's switcher restores the person's sign-in there. It restores a browser that space already knows and never grants a first sign-in.

- **The browser.** Each sign-in with an authenticator code also sets the cookie `__Host-p99-device`: a random 256-bit token, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, one year from that sign-in. A switch never sets or extends it. Only its HMAC is stored, in `code_devices`, tied to the code that signed in.
- **The ticket.** The space the person is on asks the store for a ticket for their e-mail. The store hands one out only for an e-mail that space holds a seat for, and only when that space's own Worker answers that the person is signed in on it. A ticket works once, for 60 seconds, and only on the space picked.
- **Both, together.** The space picked opens a session only when the ticket's e-mail and the browser's own cookie are the same person's, whose code there is live and has an authenticator. A ticket without that cookie answers 401, so holding another space's keys, which is enough to invite any e-mail there and read its authenticator key, signs nobody in anywhere else.
- **Forgetting.** Signing out on a space deletes its token on the server and clears the cookie. Revoking or relinking the code, or setting up its authenticator again, forgets it too.

## Companions and the computer

Accounts and first setup happen on a computer: the desktop app and `p99`. The phone and tablet app and every browser are companions, which sign in only to an e-mail already set up ([companions.md](companions.md)). This is a product rule, not a security boundary.

- **How a request is told apart.** A request carrying `Sec-Fetch-Mode` or `Origin` comes from a browser. Pages and scripts can't remove those headers, so the web board is always a companion, whatever else it claims. The app and `p99` send `X-P99-Client`: `desktop` on Linux and macOS, and `android` or `ios` on a phone or tablet, fixed when the app is built. Any other value counts as a companion.
- **Its limit.** Anyone who writes their own HTTP client can send `X-P99-Client: desktop`, or no header at all, which counts as the computer so that apps from before 1.7 keep working. Doing that gains nothing a computer couldn't do with the same code: the code, the authenticator and the mailed code are checked exactly as before. The rule decides where a first setup happens. It doesn't decide who may get in.
- **What it guards.** A companion that is refused learns nothing more than whoever holds the code already knew. The shared sign-in says "set up on your computer" only after the mailed code is right, and a space says it only after the personal code is right. A wrong code gets the same answer as before. The refusal doesn't use up the mailed code.

## Cross-site requests

- Every request to the page's API carries the header `X-P99-App: 1`, which another site can't send without a CORS preflight the Worker never grants, and every state change must come with an `Origin` equal to the page's own. With a `SameSite=Strict` cookie that is enough, so there are no CSRF tokens.
- When the page opens on a host that also serves something else (`https://<host>/_p99`), it shares that host's origin: that host's own scripts could make the same requests while a person is signed in, so put the page there only on a host you run and trust, and keep it on a host of its own otherwise.
- The live board's WebSocket can't carry a header; it uses a one-time, 60-second ticket, minted through the API above. A ticket whose code is revoked or relinked opens nothing, and a board already open closes at once and hears nothing more.

## Content-Security-Policy and headers

The page and its files are served with:

```text
Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self' 'sha256-…'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
X-Frame-Options: DENY
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Strict-Transport-Security: max-age=31536000
```

The page has no inline script and one inline `<style>` block: the small style its first paint needs (the colours, the layout, the sign-in card and the loading shimmer), allowed by its own `'sha256-…'` hash and nothing else, so `'unsafe-inline'` stays out. The rest of the style, `app.css`, loads without holding up that paint. The Worker's `npm test` checks that the hash in the header is the hash of the block as served. Its own files (`app.js`, `app.css`) are served only on the page's address, and the sites' loader isn't served there. Uploaded files keep their own `default-src 'none'; sandbox` policy.

## HTML in cards and comments

A card's text and its comments may hold Markdown and HTML. The text is stored exactly as written; only what the web board and the app draw is cleaned. The browser's own parser reads the HTML into a detached document, and only these elements are rebuilt on the page: paragraphs, breaks, rules, headings, bold, italic, underline, strike, code, preformatted text, quotes, lists, tables, links, and the card's own pictures, clips and sounds. Any other element is dropped and its text kept; scripts, styles, frames, objects, embeds, forms, inputs, SVG, MathML, `base`, `meta` and `link` are dropped with what they hold. Every attribute goes but a link's address, a picture's address and alt text, a title, and a table cell's `colspan` and `rowspan`. A link opens in a new tab with `rel="noopener noreferrer"` and only for `http`, `https` and `mailto` addresses. The page loads nothing from another site: a picture, a clip or a sound shows only when it is one of the card's own files (`p99:<id>`), lazily and without a referrer. One at an outside `https` address is drawn as a link that shows its words and its site, such as `Shot (img.example.com)`, and is asked for only when someone opens the link, so what the address carries reaches nobody because a card was read. A link in a text that an agent wrote shows its site after its words in the same way, such as `the plan (example.com)`, on the board and in the app, so its address can't hide behind them. The page's policy allows no other site either. The shared board shows files that come from each space's own address, so its policy allows `https:` for pictures and media, and there the drawing rule above alone keeps outside ones out.

## The shared board

The shared board (`p99.pitomd.com`, or your own address) signs a person in by e-mail, lists their spaces and forwards phone banners. It holds no card. This is what guards it.

**Signing in.** A 6-digit code is mailed, works once and lives 10 minutes.

- Whoever asked for a code has five tries at it, and a fifth wrong one burns it. Everyone else together has three, which burn nothing: they only stop working for others. A try is taken in the same statement that reads the code, so guesses sent all at once from many places get no more.
- Codes that strangers ask for are kept apart from yours. A code belongs to the client address that asked for it, and a new request from elsewhere leaves it valid. One client address gets 3 mails an hour and 6 a day for one e-mail, all of them together 5 an hour and 15 a day; one client address also gets 10 code requests and 30 tries in 15 minutes, and 60 code requests a day.
- A browser, app or `p99` that signed in with that e-mail before has its own share of 5 mails an hour and 15 a day, which nobody else can use up.
- When the shared share is used up, P99 mails one longer code of 16 letters and digits. It lives 12 hours, works once, isn't replaced by a later request and isn't burned by guesses. So someone who only knows your e-mail can cause at most 15 short mails and 2 or 3 longer ones in a day, and can't keep you out, on a new device either. An e-mail that is only invited gets one short code and one longer one a day; once that longer one has ended, the next comes the day after.
- An unknown e-mail and a wrong code get the same words after the same steps.
- Whoever can read your mailbox can sign in as you. Protect the mailbox first.

**The sign-in.** A random 256-bit token, stored at the shared board only as a hash.

- It ends after 30 days without use. The app and `p99` renew it in its last 7 days, for a year at most from the day you signed in. In a browser it ends after 30 days.
- It isn't swapped for a new token at each renewal: an app that lost the answer would be signed out for nothing.
- Settings, Signed in on, and `p99 signins` list every one with its device and dates, and end one or all others. Its phone gets no more banners from that moment.
- A sign-in on a device not seen before is mailed to you, with the device, the time and how to end it.
- A browser keeps the token where the page's own script can read it, so the page's policy is what protects it.

**The page.** Its policy allows scripts and styles from the shared board only, no inline script, no form post and no worker. No page can frame it, and it can frame only the signed address of a file on a space (`/_p99/view/`), which is how the viewer opens a PDF or an HTML page from a card. Camera, place and USB are off. The microphone is open to the page itself, for voice notes, and to nothing it frames; the browser asks the person first, and it records only between their two presses. It may talk to any `https` address, because a space can live on any; that is the widest part of the policy. Requests that another site's page makes to the sign-in are refused.

**A file in the viewer.** A space lets its own board and the one shared board it is linked to frame such a file, and no other site. The file opens in a sandbox with no origin of its own: it can read neither board, send nothing and post no form.

**Between spaces.** A space can invite an e-mail, and nothing more until that person accepts. It is told which of its own members accepted, and nothing about other spaces. It can't sign anyone in elsewhere, read another space's cards, or send a banner to a phone whose person didn't accept it. A space that the owner linked with `P99_PROFILES` can change the name and picture of the people it seats, and can learn which of the owner's other linked spaces hold an e-mail.

**What a break-in could still reach.** Someone who controls the shared board's Worker, its database or its page could:

- read the e-mails, names, usernames and pictures it holds, and which spaces each person belongs to;
- sign in there as anyone, and mail in its name;
- serve a changed page, which would run in the browser of everyone who opens it, with their open spaces: it could read and change cards as them until it is taken down;
- send a false banner to registered phones, and read the words of banners passing through;
- use whatever the [P99 connector](connector.md) lets the shared board ask of a space, within the rights of the people who connected.

They couldn't read cards from its database or backups, since none are there, nor use a stolen copy of the database to sign in: it holds hashes of random tokens, and the short mailed codes are hashed with a key kept outside it. They couldn't delete a space or reach its Cloudflare account.

**How to shut it.** On the machine where `p99 setup` ran, for the space that holds the profile store:

1. `p99 shared shut` stops every relayed banner, every phone registration and every connector at once, with no deploy. The board, signing in and the apps go on working.
2. `p99 shared` shows the last 90 days: sign-ins and their ends, spaces linked and unlinked, connections. `--email` shows one person's.
3. `p99 shared open` starts it again. Linked spaces send banners again within an hour.

If the page or the Worker itself was changed, the switch isn't enough: take the address off the Worker in the Cloudflare dashboard, change the token, then deploy again from a clean copy. An Owner's new code for a person (`p99 relink`) ends that person's sign-ins to the space.

## Same host as the CLI

When `app` names the host the CLI's `url` reaches, the signed API (`/_p99/v1/*`) keeps answering there, and only to signed requests; the page's session never reaches it.

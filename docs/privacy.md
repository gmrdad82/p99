
# Privacy

P99 has no analytics, telemetry, crash uploads or tracking in the app, the `p99` command line, the Worker or the web board. What it stores is listed here, by where it lives.

## Your space: your own Cloudflare account

A space is a Worker, a D1 database and an R2 bucket that `p99 setup` puts on the Cloudflare account of whoever runs the space. The author of P99 has no access to it. Cloudflare's own terms and privacy policy apply to that account.

- **D1** holds the cards, comments, reactions, labels, events (who did what, when), projects and the people in the space: each person's name, e-mail, role and personal codes. It also holds the flags people raise with `Report…` on a card or a comment (who raised it, the card or comment, the reason, an optional note, when, and whether an Owner dismissed it or removed what was flagged), which only the space's Owners see with who raised them, and each person's own list of the people they blocked, which only they see; the blocked person is never told. Codes, session tokens and authenticator tries are stored only as keyed hashes. To slow down guessing, failed sign-ins are counted per e-mail and per client IP address (an IPv6 address by its /64) for 15 minutes.
- **R2** holds the files attached to cards and the space's backups.
- **Mail** is off until the owner runs `p99 email set` with a Resend key: then invites, sign-in notices and replies are sent through Resend to the people they are for.
- **Push** to the iPhone and iPad app is off until the owner adds an Apple push key ([push.md](push.md)). Then the space keeps, per device, its push token, platform, app id, device name and when it was last seen, and sends banners straight to Apple's push service.
- **GitHub**: when the owner links a project to a repository ([guides/github.md](guides/github.md)), `p99 github` copies a card's title and text into an issue there. The e-mail of the person who filed it, the details and internal notes stay in P99.

The owner can export a space with its backups, delete any card with its files (`p99 delete`) or any comment (`Delete comment…`, `p99 delete <KEY> --comment <id>`), go through the flags in `Reports` (`p99 reports`), and remove the whole space from the Cloudflare account.

## The shared sign-in

The app and `p99` point at a shared sign-in, by default `https://p99.pitomd.com`, run by the author of P99. It is a Worker with its own D1 and R2 (the profile store) that signs a person in by e-mail, lists the spaces they belong to, finds the space a pasted code belongs to, and serves the shared board. It knows only the spaces whose owners linked them to it when they deployed (`P99_PROFILES`); a space you set up yourself is not linked to it unless you do that.

What reaches it:

- the e-mail you type to sign in by e-mail, and a code you paste to join a linked space (it asks each linked space whether the code is theirs; it keeps neither); a space joined by its address, or by an invite link on its own address, is never asked about there, and nothing about it reaches it;
- your IP address, as the key of rate-limit counters on tries, deleted after a day.

What it stores, for the e-mails seated in a linked space:

- a name, a username, a picture and display preferences (how your spaces and projects are sorted);
- which linked spaces the e-mail has a seat in, and for each linked space its handle, name and address; a space is asked before a seat is added, and a seat goes when the person's last code in that space is revoked;
- mailed sign-in codes, sessions and the short-lived hand-offs from the shared board to a space, only as keyed hashes; codes are deleted when they expire and tries after a day.

It does not store cards, comments or files: those stay in each space. It runs without Workers Logs, mails its sign-in codes through Resend, and keeps a daily backup in its own R2. Anyone signed in by e-mail can delete their profile in the app (Settings › Account › `Delete my profile…`), on the web board (Settings › `Delete my profile…`) or with `p99 profile delete --yes`. That removes their name, username, picture, preferences (sort order, space order and colours) and seats, ends their sessions and mailed codes there, and each linked space drops its copy of their picture. Their personal codes, cards, comments, reactions and files stay in each space, under its Owners, until an Owner revokes the code or deletes them. In the app, the same step also signs that device out: it removes the device's push token from every space and leaves the spaces the device joined with a code.

A linked space's card and board links (in mail, in `--json` and the app's Copy link) point at the shared board address, so opening one sends its space handle and card key to that address. A space that is not linked links to its own address instead.

To use your own, deploy a space with `P99_PROFILES` and `P99_DOOR_HOST` so the profile store and sign-in run on your account ([guides/setup.md](guides/setup.md#the-shared-sign-in)), and set `[door] address` in the config or `P99_DOOR` to its address; `none` turns the shared sign-in off ([config.md](config.md)). The app on iPhone, iPad and Android uses the default only for signing in by e-mail; joining a space by its address never reaches it.

## On your device

- The config (`~/.config/p99/config.toml`, or the platform's equivalent) and the local copy of each space (`p99.db`), with the queue of changes not yet sent. Keys, codes and sessions are kept in the system keychain or in the source the config names ([secrets.md](secrets.md)).
- An install from releases.pitomd.com asks that address for the signed release list, every six hours from the background sync and when you run `p99 update --check`. The request carries nothing about you or your spaces. A build from source, an Android or an iPhone install makes no such request.

## Questions

Write to <pito@hey.com>.

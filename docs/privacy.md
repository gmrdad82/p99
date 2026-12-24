
# Privacy

P99 has no analytics, telemetry, crash uploads or tracking in the app, the `p99` command line, the Worker or the web board. What it stores is listed here, by where it lives.

## Your space: your own Cloudflare account

A space is a Worker, a D1 database and an R2 bucket that `p99 setup` puts on the Cloudflare account of whoever runs the space. The author of P99 has no access to it. Cloudflare's own terms and privacy policy apply to that account.

- **D1** holds the cards, comments, reactions, labels, events (who did what, when), projects and the people in the space: each person's name, e-mail, role and personal codes. Codes, session tokens and authenticator tries are stored only as keyed hashes. To slow down guessing, failed sign-ins are counted per e-mail and per client IP address (an IPv6 address by its /64) for 15 minutes.
- **R2** holds the files attached to cards and the space's backups.
- **Mail** is off until the owner runs `p99 email set` with a Resend key: then invites, sign-in notices and replies are sent through Resend to the people they are for.
- **Push** to the phone apps: the space keeps, per device that signed in to it, its push token, platform, app id, device name and when it was last seen. With an Apple or Firebase key of its own ([push.md](push.md)) it sends banners straight to Apple's or Google's push service. With none, a space linked to the shared sign-in by itself sends them through it ([below](#the-shared-sign-in)), and any other space sends none.
- **GitHub**: when the owner links a project to a repository ([guides/github.md](guides/github.md)), `p99 github` copies a card's title and text into an issue there. The e-mail of the person who filed it, the details and internal notes stay in P99.

The owner can export a space with its backups, delete any card with its files (`p99 delete`), and remove the whole space from the Cloudflare account.

## The shared sign-in

The app and `p99` point at a shared sign-in, by default `https://p99.pitomd.com`, run by the author of P99. It is a Worker with its own D1 and R2 (the profile store) that signs a person in by e-mail, lists the spaces they belong to, finds the space a pasted code belongs to, and serves the shared board. It knows the spaces whose owners linked them to it with a token of its own account when they deployed (`P99_PROFILES`), and the spaces that linked themselves: `p99 setup` links a new space by itself, unless you pass `--no-shared-sign-in` or the shared sign-in address is `none`.

What reaches it:

- the e-mail you type to sign in by e-mail, and a code you paste to join a linked space (it asks each linked space whether the code is theirs; it keeps neither); a space joined by its address, or by an invite link on its own address, is never asked about there, and neither its code nor its address is sent; after such a join the app and `p99`, when signed in there, read your own list of invitations and accept the one that names that address, if there is one, so the only space ever named is one the shared sign-in already listed for you;
- your IP address, as the key of rate-limit counters on tries, deleted after a day.

What it stores, for the e-mails seated in a linked space:

- a name, a username, a picture and display preferences (how your spaces and projects are sorted);
- which linked spaces the e-mail has a seat in, and for each linked space its handle, name and address; a space is asked before a seat is added, and a seat goes when the person's last code in that space is revoked;
- mailed sign-in codes, sessions and the short-lived hand-offs from the shared board to a space, only as keyed hashes; codes are deleted when they expire and tries after a day;
- for each sign-in, the kind of device (such as `Chrome on Linux` or `P99 on Android`), when it was made and when it was last used, to the hour, until it ends. You see them in Settings, Signed in on, and with `p99 signins`, and can end each;
- for a browser you signed in from, a keyed hash of a random mark that browser keeps, so that it is not mailed about again; it is deleted 400 days after its last sign-in, or when you end that sign-in;
- a record of sign-ins made and ended, spaces linked and unlinked, and connections made and ended: the time, the kind of device or the space's handle, and a short keyed hash in place of the e-mail. No IP address, no card and no text is in it. It is deleted after 90 days.

It mails you when your e-mail signs in on a device it has not seen: the kind of device, the time and how to end it.

A space can also link itself to the shared sign-in with no key of its author (a self-linked space). `p99 setup` does it for a new space: it sends the space's address, its name, the handle it asks for and the hash of a link key it made, and then asks the shared sign-in to read that hash at the space's own address. The link key itself goes only to the space's Worker, as its secret `LINK_KEY`; the Cloudflare token never leaves your machine but for Cloudflare. Of such a space the shared sign-in stores:

- its address, the handle it was granted, its name, its P99 version and when it was last heard from, with a hash of the link key it proved at that address;
- the e-mails of its members, which the space sends, each as a seat that is pending, accepted or declined, with the time of that state.

A self-linked space sends that list (the e-mails of its Owners and of everyone holding an unrevoked code, at most 200), its name and its P99 version, and nothing else: no name, username, picture, role, card or comment. It sends it when the list, its name or its version changes, and once a day, and only to a shared sign-in at an https address. It keeps a hash of what it last sent among its own settings, outside its backups, so a restore sends the list again. Its own address serves, at `/_p99/link`, its handle and a hash of its link key, which is how the shared sign-in knows the address is the space's.

A handle is reserved for 15 minutes before the space proves itself. During them only the caller who presents the same link key hash replaces the reservation; anyone else who names that address is told how long the hold still lasts, and the hold is neither replaced nor made longer. A caller address whose reservations were never confirmed waits before the next one: 15 minutes after the second, and twice as long after each one more, whatever address it names. That count is kept per caller address as a keyed hash among the rate counters, never per space, so a stranger cannot hold someone else's address for good, and a confirmed link takes one off it.

A self-linked space is told one thing back, in the answer to its own member-list call, signed with its link key: which of the e-mails it just sent have accepted it (`accepted`). It is told nothing about an e-mail it did not send, nothing about another space, not who declined or is still pending, and nothing else about a person. It cannot create, read or change a profile, and the shared sign-in never calls it when someone signs in or lists their spaces. A seat a space sends is only an invitation: it is shown apart, with the space's address, to the person signed in with that e-mail, and the space is listed among their spaces only after they accept it themselves. Accepting the first one makes a profile with an empty name and a username the shared sign-in picks from the e-mail; declining removes the space from the list and stays declined whatever the space sends later, and the profile goes with the last accepted space when no other linked space seats the e-mail, whether the person declined it, the space took them off its list or the space unlinked. Someone who signed in on an invitation alone and declines it leaves no setting behind. A space that is not heard from for 3 days is not listed, and after 30 days its link, its seats and those profiles are deleted; its handle is kept so no other address can take it.

Accepting an invitation makes a profile, and so holds a username, for at most 5 new e-mails a day of one mail domain (the registrable domain: `mail.example.org` counts as `example.org`); the sixth is answered `too many new people from this mail domain joined today; try again tomorrow` and its invitation stays as it was. So a domain that takes mail for every address cannot collect usernames by accepting under made-up e-mails. Someone who already has a profile is never counted, and neither are the public mail providers on a short built-in list (`MAIL_PROVIDERS` in `worker/src/door-id.js`: Gmail, Outlook, iCloud, Yahoo, Proton and the like), where one person holds one address. The count is kept per domain as a keyed hash among the rate counters and deleted after a day.

A space the shared sign-in has not heard from for more than 3 days is left out of people's lists until it calls again; someone who accepted it is still mailed their sign-in code. An e-mail whose only seat is a pending invitation is mailed a sign-in code at most once a day, within 20 such mails a day for the inviting space and 100 a day overall; a declined seat, or none, gets no mail. On a day those 100 are used up, every code request is answered with the same note, whatever the e-mail, so the answer never says whether an address is known; the space's member-list call is told when its own 20 or the 100 are used up, and nothing about anyone.

The shared sign-in also forwards phone banners for a self-linked space that holds no Apple or Firebase key, with keys of its own:

- a phone signed in at the shared sign-in registers its push token there, under its own sign-in. Stored of it: a hash of the token, never the token; the e-mail; the platform (iOS or Android); the environment; when it registered; which sign-in registered it, as that sign-in's own hash; and how many banners it took in the current hour. No device name is kept. At most 10 phones are kept a person. A token is registered for a person only after the phone itself proves it holds it: the shared sign-in pushes a one-time challenge to that token, with nothing to show, and the app sends it back on its own sign-in ([push.md](push.md#proof-that-the-phone-holds-its-token)). So a space that knows a phone's token cannot claim the phone under an e-mail of its own. While a proof waits, at most 10 minutes, the shared sign-in holds the same hash of the token, the e-mail, the platform, the environment, the sign-in's hash and a keyed hash of the challenge, never the challenge; a proof that never comes leaves no registration. A registration goes when the phone removes it, when the sign-in that made it signs out, when Apple or Google says the token is dead, and when its person has no accepted space and no seat left; and no banner is forwarded to a phone whose sign-in has run out, until it signs in again;
- a banner is forwarded only when its token is registered and that phone's person accepted the space that sends it. Any other is refused, and the space is not told which of the two failed. Declining a space, or being taken off its member list, ends it at once;
- each banner is rebuilt from a fixed set of fields before it leaves: the app id is fixed, the platform and environment are the ones the phone registered, the handle and name are the ones the shared sign-in holds for that space, the card link is made from that handle, and a picture or a Mark as read address is kept only on the space's own address under `/_p99/push/`;
- nothing of a banner is stored. The card title and the first lines of a comment pass through the shared sign-in's Worker in memory on their way to Apple or Google; no token and no text is written to its database or its log, which gets one line of counts (asked, sent, gone, refused) and, for a banner Apple or Google refused, its place in the call with their status and reason. A space is told only which tokens are gone, never Apple's or Google's answer;
- at most 25 banners a call, 2,000 a day for a space, 20,000 a day overall and 60 an hour for one phone. A space that is over its day takes nothing from a phone's hour.

What such a space sends for a banner is the phone's push token, the card's key, the banner's words, the first name, initials, colour and username of the person who did it, the link to their picture, the Mark as read token and the badge number; only for the phones of people who accepted the space. The space keeps the list of who accepted among its own settings, outside its backups, and a phone whose person is not on it is posted nowhere; when a banner is due for such a person the space asks the shared sign-in again with its member-list call (freely up to 200 times a day, then once in 15 minutes), so someone who has just accepted gets the banner. A space Worker older than this posts every phone's token, and so does one whose shared sign-in does not say who accepted; the shared sign-in refuses the ones that did not accept, as before. A space linked with `P99_PROFILES` never sends a banner this way, and nor does a space for a platform it holds a push key of its own for.

It does not store cards, comments or files: those stay in each space. It runs without Workers Logs, mails its sign-in codes through Resend, and keeps a daily backup in its own R2.

A linked space's card and board links (in mail, in `--json` and the app's Copy link) point at the shared board address, so opening one sends its space handle and card key to that address. A space that is not linked, or that linked itself, links to its own address instead, and its invites say to join with that address.

To use your own, deploy a space with `P99_PROFILES` and `P99_DOOR_HOST` so the profile store and sign-in run on your account ([guides/setup.md](guides/setup.md#the-shared-sign-in)), and set `[door] address` in the config or `P99_DOOR` to its address; `none` turns the shared sign-in off ([config.md](config.md)). The app on iPhone, iPad and Android uses the default only for signing in by e-mail; joining a space by its address never reaches it.

## On your device

- The config (`~/.config/p99/config.toml`, or the platform's equivalent) and the local copy of each space (`p99.db`), with the queue of changes not yet sent. Keys, codes and sessions are kept in the system keychain or in the source the config names ([secrets.md](secrets.md)).
- In a browser, the shared board keeps your sign-in there, each space's session beside the address that issued it, and a copy of the boards you opened, in that browser's own storage. It also keeps a random mark that tells the shared board this browser has signed in before; it signs nobody in, and stays when you sign out. A space's session is sent only to that address: it is dropped, with the copy of that space's board, when the space leaves your list or is listed at another address, and all of it goes when you sign out. A listed address is used only in the form `https://<host>/_p99/`; any other is not shown and never called. An invitation calls no space: the board only shows its address and name until you accept it.
- An install from releases.pitomd.com asks that address for the signed release list, every six hours from the background sync and when you run `p99 update --check`. The request carries nothing about you or your spaces. A build from source, an Android or an iPhone install makes no such request.

## Questions

Write to <pito@hey.com>.

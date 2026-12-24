---
title: Invite people
description: Mint personal codes with p99 invite, mail their links, renew one with p99 relink, list who holds one and revoke a code.
sidebar:
  order: 3
---

P99 has no passwords and no sign-up. Each person you invite gets a **personal code**, 12 characters, that grants either the whole space or some of its projects.

## Mint a code

```sh
p99 invite --project Shop --project Blog --name "Grace Hopper" --email grace@example.com
```

`--space` alone grants the whole space; `--project` repeats, and with `--space <slug>` names which space when the config has several. Without a space named, P99 uses the one that holds the projects. `--space <slug>` with no `--project` grants that whole space too, and P99 says so before it sends anything.

```text
Grace Hopper <grace@example.com>
secret: <code>
board:  https://p99.example.com/#p99=<code>
this is the only time the secret is shown
```

That is the output when mail is off or you invite yourself; with mail on, the person gets the link by mail instead (see [Access links](#access-links)). In place of `<code>` it prints the 12 characters of the new code, and `board:` is the space's own address with the code in the link's fragment (for a space linked to a shared sign-in, the space on its shared board). Send the person the link, or the code to type into the P99 app. The web board keeps the code in the browser and takes it out of the address bar at once, so they never need the link again. The fragment never reaches a server, so the code stays out of your server's, Cloudflare's and any analytics' logs and `Referer` headers. Treat the link as the secret it is. P99 keeps only the code's SHA-256, so a lost secret can't be shown again: mint a new code.

Pasting the link into the P99 app's Join a space, or `p99 join --code <link>`, joins the space at that address, with nothing asked of any shared sign-in; `p99 join --url <address> --code <code>` does the same with the code alone. Opened in a browser, the space's own web board signs the person in with their e-mail and an authenticator, so invite people who use the web board with `--totp`.

`--json` prints the code object, the secret, the links and `mail` (`sent`, `off`, `failed` or `skipped`, when mail was asked), for a script that sends the invitations.

## Access links

With mail on for the space (`p99 email set`, in [Set up P99](setup.md)), `p99 invite` mails the person their link through the space's mail provider:

```text
Grace Hopper <grace@example.com>
mailed the link to grace@example.com (Shop, Blog)
```

The mail, "Your P99 access for <space>", is short. "Hi <first name>, you're invited to <space> on P99. Here is what you need." Then two sections, each under a coloured label. 1 · YOUR P99 CODE shows the code exactly as P99 takes it, lowercase with no dashes or spaces and says to type it to sign in to the P99 app or the P99 website. 2 · YOUR AUTHENTICATOR KEY, only when the code has an authenticator (`--totp`), shows the key's QR code as an inline picture beside the key written out with no spaces, and says to add it once to an authenticator, by scanning the QR code or pasting the key into a password manager; after the code, P99 asks for the 6-digit number it shows. Last, the mail points to `https://pitomd.com/p99/download/` for the P99 app, to the space on the shared board (`https://p99.pitomd.com/<space>`) for the website, and to the space in the app once it is installed (`p99://board?space=<space>`), says not to forward it and is signed with P99's logo. Its styles are inline, so Gmail, Apple Mail and Outlook draw it alike, and its plain-text part says the same. Replies go to the e-mail of whoever sent the invite. Add `--no-mail` to print the code (`secret:`), the shared board's link (`board:`) and the key in the terminal instead, for you to send apart. When the space has no mail, or the mail doesn't go out, the terminal prints what didn't go once, with one line that says so.

Your own links never go by mail: inviting the e-mail in your config's `[me]` prints it in the terminal, and `--mail-me` also mails them to you. P99 writes it nowhere, so save it in your password manager if you keep them there.

### Renew a link

```sh
p99 relink 3
p99 relink grace@example.com
p99 relink grace@example.com
p99 relink --self
```

`p99 relink` mints a new code for the same person, with the same name, e-mail, grant and role, and revokes the old one in the same request, so there is no moment when both work or neither does. It mails the new code, "Your new P99 code for <space>", saying the old one no longer works, as `p99 invite` does (with `--no-mail` and `--mail-me` the same way), and the old link answers 401 from then on. Name the code by its id from `p99 invites`, or by the person's e-mail when they hold one code, and `--self` takes your own e-mail from the config. Cards, comments and history follow the e-mail, so nothing is lost. A code with an authenticator keeps it: the new code gets the same secret, still encrypted in the Worker, so the person's app keeps giving the right 6-digit codes; each browser asks for one again, once. `--new-totp` gives the new code a new authenticator and mails its setup separately, as `p99 invite --totp` does.

### Open your own link

```sh
p99 link
p99 link --print
```

`p99 link` opens your link in the default browser, built from the `code` your config keeps for the space, which `p99 setup` writes for the first Owner: the 12 characters inline (the config file at mode 600), or a source that P99 reads at that moment, as it reads a token or a key: `{ file = "…" }`, `{ env = "…" }` or `{ command = ["…"] }`. `p99 link` only reads it:

```toml
[spaces.acme]
code = { command = ["pass", "show", "p99/code"] }
```

It opens the space's shared board. `--print` prints the link instead of opening it; `P99_BROWSER` names another program to open it with.

## Roles

An invite gives a role, as sharing a document does. It holds on the projects the code grants:

| Role | What the person does |
|---|---|
| Owner | everything, and manages people: invites, changes a person's role or projects, revokes |
| Editor | files, edits, moves, assigns, comments on, closes and reopens cards, runs the board, and creates projects when the code reaches the whole space (New project on the web board and in the app, or `p99 projects add`); only an Owner renames, archives or removes a project |
| Viewer | sees every card and its comments, and comments; files, moves and edits nothing |

Someone with several codes has each code's role on that code's projects: an Editor of the whole space whom you invite as the Owner of Shop owns Shop and edits the rest.

A code is an Editor's unless you say otherwise. `--role` picks another, and `--owner` is the same as `--role owner`:

```sh
p99 invite --space --name "Ada Lovelace" --email ada@example.com --role owner
p99 invite --project Shop --name "Mary Jackson" --email mary@example.com --role viewer
```

Without a code the board page asks to sign in. The e-mail you gave `p99 setup` is an Owner from the start: it is in the Worker's `MANAGERS` secret, and so is anyone you add there. A space may have several Owners.

Each code is limited to 120 requests a minute, and an Editor or a Viewer to 30 cards, 200 comments and 100 MiB of files a day. Owners have no daily limits.

## Change a role

```sh
p99 invites set 3 --role viewer
```

```text
code 3 of Grace Hopper <grace@example.com> is now a Viewer; no one was mailed
```

The change holds from the person's next click; no one is mailed. With `--project`, `--space` or `--park` beside `--role`, the grant changes in the same step. An Owner can do the same on the board page: Profile lists the people whose codes reach only that Owner's projects, each with a role and the projects to tick.

## See who holds a code

```sh
p99 invites
p99 invites --project Shop
p99 invites set 3 --project Shop
p99 invites set 3 --space
p99 invites set 3 --park
p99 invites set 3 --role editor
p99 codes --role owner
p99 invites -q "grace editor"
```

```text
   1  active  Ada Lovelace <ada@example.com>  Owner  ...7k2q  2026-09-14 12:00  grant: the whole space  last used: 2026-10-14 11:48
   2  revoked  Grace Hopper <grace@example.com>  Editor  ...3fpd  2026-09-19 12:00  grant: projects: Shop  last used: 2026-09-22 12:00
   3  active  Grace Hopper <grace@example.com>  Editor  ...m9xa  2026-09-23 12:00  grant: projects: Shop, Blog  last used: 2026-10-14 11:48
```

Each line is the code's id, its state, the person, the role (Owner, Editor or Viewer), the secret's last four characters, when it was made, its grant and when it was last used. `p99 codes` is the same command. `--role` keeps one role, `owner`, `editor` or `viewer`, and `--query` (`-q`) keeps the codes whose person, grant, role or state hold all the words given, in any case. With `--json`, each code carries `"role":"owner"`, `"editor"` or `"viewer"` beside the older `"manager"`, true for an Owner.

## Revoke a code

```sh
p99 revoke 3
```

```text
revoked code 3 of Grace Hopper <grace@example.com>
```

The next request with that code answers 401, and the app and the web board sign that person out. The person's cards and comments stay. To give someone a new code in place of the old one, use `p99 relink`; a code can't be changed or shown again. With an authenticator on the code, a forwarded link alone opens nothing in another browser, so revoking is for a link you want gone, or a person who should no longer file.

## Delete a revoked code

A revoked code stays in `p99 invites` until you delete it:

```sh
p99 invites delete 2
```

```text
   2  revoked  Grace Hopper <grace@example.com>  Editor  ...3fpd
Deleting it removes the code and its browsers' sign-ins for good; the person's cards and comments stay.
Type 3fpd to delete it: 3fpd
deleted code 2 of Grace Hopper <grace@example.com>
```

It asks for the code's last four characters, the ones `p99 invites` shows after `...`, typed back. An invite never used is revoked and deleted in one step, as the app's Delete does; a code that has signed in is refused (`code 3 has signed in: revoke it first, p99 revoke 3`), so revoke it first. `p99 invites resend <id>` mails a pending invite again, the same code and link, as the web board's Resend does (`--json`: `{"code","mail"}`); an invite whose code the space can no longer read is refused (`this invite can't be sent again; send a new link instead`), and `p99 invites --json` marks the ones it can mail again with `"resend": true`. `--yes` deletes without asking, for scripts and agents, and is needed when no one is at a terminal; there is no undo. `p99 codes delete 2` is the same command.

## Add an authenticator

A code can ask for a 6-digit code from an authenticator app the first time each browser uses it. Mint it that way with `--totp`, or add an authenticator to a code someone already holds, keeping their link:

```sh
p99 invite --project Shop --name "Grace Hopper" --email grace@example.com --totp
p99 invites totp 3
```

With mail on, P99 mails the person their new key in the invite's short form with its authenticator section alone: "Your P99 authenticator key for <space>", the QR code to scan and the key written out with no spaces to paste. The account shows as "P99 <space>: <their e-mail>", with a 6-digit code that changes every 30 seconds. Someone in two spaces has one entry for each, and the space's name tells them apart; an older entry says only "P99", so ask them to rename it in their app. The terminal says the key went and prints it nowhere. With `--no-mail`, or when the mail doesn't go out, the terminal prints the setup instead:

```text
key:    <32 base32 characters>   (paste it as a one-time password or setup key; totp is the same as a link)
totp:   otpauth://totp/P99%20Main:grace@example.com?secret=<32 base32 characters>&issuer=P99%20Main&algorithm=SHA1&digits=6&period=30
```

Both lines carry the same secret, shown this once. Paste the key: in your password manager as the entry's one-time-password key, or in Google Authenticator or Authy under "enter a setup key". The `otpauth://` line is for apps that take a setup link; if an app shows codes P99 refuses, set it up from the key instead. Send both apart from the link, so one forwarded message never carries both.

The first time a browser or the app uses the code, P99 asks for the 6-digit code; after that the browser is remembered. Another browser, or one whose site data was cleared, asks again. After 10 wrong codes the authenticator locks; `p99 invites totp <id>` sets a new one, which also makes every browser of that code ask again, so it is the way to recover a lost phone too. `p99 invites` marks such codes `totp`.

## Move a person to a new e-mail

```sh
p99 people rename grace@example.com grace.hopper@example.org
```

```text
moved grace@example.com to grace.hopper@example.org: 2 cards, 0 assigned, 1 comments, 3 events, 0 attachments, 1 codes
```

Everything under the old e-mail moves in one transaction on the whole space: cards, assignments, comments, events, attachments and codes, with their authenticators and links unchanged. Set the new e-mail in your config's `[me]` too, so your own new work lands under it.

## Next

[Work your cards](inbox.md): read and answer what people file.

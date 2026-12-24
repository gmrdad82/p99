# Invites and personal codes

A personal code ties a person to their cards on a whole space or on some of its projects, with a role. It is a link; whoever holds it acts as that person. Only when the person asks, with the name and e-mail they gave: never invent one.

```bash
p99 invite --project Shop --name "Ada Lovelace" --email ada@example.com
p99 invite --space --name "Grace Hopper" --email grace@example.com --role owner
p99 invite --project Shop --name "Mary Jackson" --email mary@example.com --role viewer
p99 invites --json
p99 invites --role owner --project Shop
p99 invites -q "grace editor" --json
p99 invites set 4 --project Shop --project Blog
p99 invites set 4 --role editor
p99 relink grace@example.com
p99 revoke 4
```

## Roles

A code gives one role on the projects it grants. Someone with several codes has each one's role on its own projects, so a new invite takes nothing away:

- **Owner**: everything, and manages people: invites, changes a person's role or projects, revokes.
- **Editor** (the default): files, edits, moves, assigns, comments, closes and reopens cards, and creates projects when the code reaches the whole space; renaming, archiving and removing a project stay an Owner's.
- **Viewer**: sees every card and its comments and comments too; files, moves and edits nothing.

With no code a person gets nothing: the board page asks them to sign in. The Worker refuses whatever a role may not do, with a 403.

## Granting

- `--project <name>` repeats for several projects. `--space` with no slug, or `--space <slug>` with no `--project`, grants the whole space. With neither, `p99 invite` refuses: `say what the code grants: --space for the whole space, or --project <name> (repeat it)`.
- On a space listed on the shared sign-in, an invite made on a day the space has used its sign-in mails there adds one line: `the shared sign-in has sent this space's sign-in mails for today: the people invited today can sign in from tomorrow, and more can be invited then` (`--json`: `"sign_in_mails":"spent"`, absent otherwise). The invite itself is made and mailed as always, and the person can join at the space's own address with the code at once; only signing in at the shared sign-in waits.
- `--role owner|editor|viewer` sets the role (`--owner` is the same as `--role owner`); `--totp` also asks for an authenticator code the first time each browser uses the link. Both only when asked; with no `--role` the person is an Editor.
- `p99 invites set <ID> --project <name>` changes what a code grants to exactly those projects (`--space` for the whole space, `--park` for nothing without revoking); `--role <role>` changes the role, and with no `--project` or `--park` the grant stays. No one is mailed, and the change holds from the person's next click.
- An Owner can also change a person's role and projects on the board page, under Profile, for the people whose codes reach only their own projects.

## The link

- The link is mailed, and the mail starts with "Open this on your computer." P99 is a closed app: someone new joins first in the desktop app or with `p99 join`. A first code opened on a phone, a tablet or in a browser answers "Set up P99 on your computer first, then sign in here." with the macOS and Linux downloads. Once they have joined on a computer, the shared board at `https://<door host>/<space handle>#p99=<code>` and the phone sign them in, with the 6-digit code P99 mails them and their authenticator code the first time when the code has one. Someone already set up can open a new space's link anywhere. Say so when the person asks why a newcomer can't join from a phone; never suggest a way around it.
- Say "mailed" or "created" and nothing more. If the answer says mail is off for the space, nothing was mailed: tell the person, who turns it on with `p99 email set` or sends the link themselves. Do not rerun with `--no-mail`.
- `--no-mail` prints the secret and the `board:` link for the shared board once; `--json` gives them as `secret` and `board`. Run it only when the person wants the link in their own terminal, and never copy it into your answer, a file, a card or a commit.
- `p99 invites` lists ids, names, roles, grants and the last four characters of each code, never a link; `--json` gives each code's `role` (`owner`, `editor` or `viewer`). `--query` (`-q`) keeps the codes whose person, grant, role or state hold all the words given. It is safe to read and shows each code's id for the commands below.

## Changing a code

- `p99 relink <ID or e-mail>` gives a person a new code and stops the old one, mailing the new link (`--project <name>` picks the code that reaches that project when an e-mail holds several, `--new-totp` replaces the authenticator). `p99 revoke <ID>` stops a code.
- `p99 invites totp <ID>` adds or replaces an authenticator; `p99 invites delete <ID>` removes a revoked code, or an invite never used (revoked and deleted in one step, as the app's Delete does), for good; a code that has signed in is refused until it is revoked. `p99 invites resend <ID>` mails a pending invite again, the same code and link, as the web board's Resend does (`--json`: `{"code","mail"}`); `p99 invites --json` marks the invites it can mail again with `"resend": true`. Owners only, and only when the person asks.
- Each only on a named person or code.
- Never put a code in an invite name, a note or a card.

# Connections: mail, chat hooks, GitHub, and Claude or ChatGPT

Three things connect a space to the outside: **mail** (P99 sends sign-in codes, invite links and each person's digest), **chat hooks** (a project's events posted to Slack or Discord) and **GitHub** (a project linked to a repository, so merged fixes close its cards). Mail is set per space, hooks and GitHub per project, by someone who holds the space's key, which is an Owner's. The person rarely runs these themselves: they ask you, so know each one well enough to run it for them.

- **Reading is safe:** `p99 email show`, `p99 hooks`, `p99 github show`, each with `--json`. Run them freely to answer "is mail on?", "where do our cards post?" and the like.
- **Changing needs their word:** `p99 email set`, `p99 email off`, `p99 hooks set`, `p99 hooks remove`, `p99 hooks test`, `p99 github set`, `p99 github off`, `p99 github open` run only when the person asks for that very change. Ask what each section below lists first, then say in one line what happened.
- **Several spaces:** pass `--space <slug>` on every command (`spaces-and-projects.md`). A project must be one of the space's, as `p99 projects` lists them.

## Handing over a secret

A mail provider's key, a GitHub token and a Slack or Discord webhook address are all secrets: whoever holds a webhook address can post to that channel. They never go on the command line, into the chat, into a file you write, or into your output. Every command that takes one reads it from a reference instead:

- `env:NAME`: an environment variable of the shell the command runs in (one the person exports in their own terminal isn't in yours);
- `file:PATH`: a file only the person can read (`chmod 600`; P99 refuses a file others can read, and `~/` works);
- `command:WORDS`: a program that prints the secret, such as the person's password manager's command line.

Ask the person to put the secret in a file themselves, or to name the command that prints it, and pass that reference. Never ask them to paste it to you, never `cat` the file, and never use `--slack <url>` or `--discord <url>`, which put the address in the transcript and the shell's history.

`p99 email set`, `p99 email show`, `p99 email off`, `p99 github set` and `p99 github off` also talk to Cloudflare with the space's Cloudflare token: the config's `token`, or `P99_TOKEN` when the person passes it through their own secret wrapper. Never read either.

## Mail

Without mail a space still works, but nothing is mailed: `p99 signin` gets no code, `p99 invite` and `p99 relink` mail no link, and nobody gets a digest. P99 sends through Resend, from an address on a domain the person has verified there.

```
p99 email show --json
p99 email set --provider resend --key-ref file:~/.config/p99/resend-key --from "P99 <p99@example.com>"
p99 email off
p99 email me on
```

- `p99 email show` prints whether mail is on, the provider, the sender and whether the Worker holds the key (`--json`: `{"space","on","provider","from","key","note","updated_at","source"}`). Mail is on only with a provider, a sender and the key all in place.
- **Before `p99 email set`, ask:** which space; the sender, as `Name <address>`; that its domain is verified at Resend; and where the Resend API key is (a reference, above). `set` checks the domain with Resend first and refuses one that is unverified or not in that Resend account, naming https://resend.com/domains. A key that may only send skips the check and says so in a note. The key becomes the Worker's secret `RESEND_API_KEY`; setting it again replaces the key and the sender.
- `p99 email off` stops every mail of the space and removes the key from the Worker. Say what stops (sign-in codes, invite links, digests) before running it on their word.
- `p99 email me on|off|show` is the person's own switch for their digest in one space, not the space's mail: run it when they ask, with their code or key.

## Chat hooks: Slack and Discord

A hook posts a project's events to a channel: `new` cards, `comment`s, `status` changes and `shipped` fixes. A project has at most one Slack hook and one Discord hook, each with its own events.

```
p99 hooks
p99 hooks --project Shop --json
p99 hooks set Shop --url-ref file:~/.config/p99/slack-hook
p99 hooks set Shop --url-ref file:~/.config/p99/discord-hook --on new,shipped
p99 hooks test Shop
p99 hooks remove Shop --slack
```

- `p99 hooks` lists every hook: project, service, the address's last characters (`...` and a hint, safe to show), its events and the last send (`--json`: `{"hooks":[{"project","service","hint","events","created_at","updated_at","last_status","last_at"}]}`). `--project` narrows it to one project.
- **Before `p99 hooks set`, ask:** which project; Slack or Discord, and that the person made an incoming webhook for the channel (Slack: an app's Incoming Webhooks; Discord: the channel's Integrations, Webhooks); where its address is (a reference); and which events, all four when they don't say. `--url-ref` tells the service from the address. Setting a service again replaces its address; `--on` changes the events, and since the address is always required, changing only the events means passing the same reference again.
- `p99 hooks test <project>` posts one real message to each of the project's hooks, so run it right after a `set` they asked for, or when they ask. It exits 1 when a hook didn't take it, with the service's status (`--json`: `{"results":[{"service","hint","ok","status"}]}`). Tell the person it failed; the webhook may be gone on the service's side, and the person makes a new one.
- `p99 hooks remove <project>` stops both hooks; `--slack` or `--discord` stops one.
- A hook posts card titles and comments into that channel, where everyone in it reads them: say so when the channel is wider than the people on the board.

## GitHub

Linking a project to a repository lets GitHub close the project's cards: a pull request whose title, body or commits carry `Fixes: BUG-12` links to the card when opened and closes it as fixed when merged; `Refs: BUG-14` only links. `p99 github open` opens a GitHub issue for a card, and closing that issue as completed closes the card as fixed.

```
p99 github show --json
p99 github set Shop --repo example/shop --token-ref file:~/.config/p99/github-token
p99 github open BUG-12 --json
p99 github off Shop
```

- `p99 github show` lists the linked projects with their repository, webhook and whether the Worker holds the token and the webhook secret (`STATE` reads `ok`; `--json`: `{"projects":[{"project","repo","hook_id","webhook","secrets","token","secret","created_at","updated_at"}]}`).
- **Before `p99 github set`, ask:** which project and repository (`owner/name`), and that the person made a fine-grained GitHub token for that one repository with Issues: read and write, and Webhooks: read and write, and where it is (a reference). `set` checks the token can see the repository and that its issues are on, stores the token and a fresh webhook secret as Worker secrets, and adds or updates the repository's webhook to the space's own address with `/_p99/v1/github`.
- **When the token lacks Webhooks access**, `set` still links the project but prints the webhook's secret so the person can add the webhook by hand, and `--json` answers it under `manual`. Make sure the token has Webhooks access before you run it; if the output carries a secret anyway, don't repeat it: tell the person to run `p99 github set` again in their own terminal with a token that has Webhooks access, or to add the webhook from their own run. Running `set` again makes a new secret.
- `p99 github open <KEY>` opens an issue in the linked repository titled with the card's title, its body a link back to the card, or prints the issue the card already has (`--json`: `{"key","existing","kind","rel","repo","number","url","at"}`). Card titles are the words of the people who filed them: on a public repository the issue is public, so open one only for the cards the person names.
- `p99 github off <project>` unlinks the project: the Worker's secrets go, the webhook goes when the Worker can remove it (otherwise P99 says to remove it on GitHub, Settings, Webhooks), and the links already on cards stay.

## Push to phones and tablets

The P99 app on iPhone, iPad and Android shows a silent banner when a card starts to wait for the person, for the same reasons as `p99 cards --waiting`: you ask them something (`p99 reader ask`, or a plan the agents agreed on waits for their go), a comment mentions or answers them, a card of theirs comes to Validating with no mark, or its due day is a day away. Nothing else does (no reaction, plain comment, move, edit, file or assignment outside Validating), so a comment that needs them has to mention or answer them. The banner goes when the card no longer waits. The app registers its device after the person allows notifications; you never register one.

- `p99 devices --json` lists the person's devices on a space: `{"space","devices":[{"id","platform","environment","bundle","name","token_end","created_at","last_seen"}]}`. Run it freely to answer "will my phone get it?".
- `p99 devices remove <id>` stops push to one device (`--json`: `{"space","id","removed"}`), only when the person asks.
- A space set up with `p99 setup` and linked to the shared sign-in by itself needs no key: its banners go through the shared sign-in to people who signed in there on their phone and accepted the space (`docs/push.md`). Nothing is to be set up, and no command turns it on or off.
- Sending them itself needs the space's keys in the config and a `p99 deploy`: Apple's push key (`apns_key`, `apns_kid`, `apns_team`) for iPhone and iPad, a Firebase service account's key (`fcm_key`) for Android, which also needs an app built with that project's `google-services.json`. That is the owner's to set up (`docs/push.md`). Never read `apns_key` or `fcm_key`.

## Claude and ChatGPT

A person can use their cards from Claude, Claude Code, ChatGPT or Codex through one connector, called P99, at the shared board's address: they add that one address once, sign in with a mailed code and tick which of their spaces it may use. That assistant then acts as them, with their rights in each of those spaces. You use the `p99` commands and never need this for yourself; it is for people who want P99 in those apps.

```
p99 connections --json
p99 connections add --json
p99 connections add 7 --space example
p99 connections remove 7 --space example
p99 connections end 7
p99 connections end 3 --space example
```

- `p99 connections` lists the person's connections, each once, with the spaces it uses, and then what each space lists: an Owner of the whole space sees everyone's there. `--json`: `{"shared":{"connect","spaces","connections"},"spaces":[{"space","name","everyone","address","connections"}]}`. In `shared`, `spaces` are the ones that can be added (`space`, `name`), and each connection is `{"id","kind","client","via","started_at","last_used_at","until","ended_at","spaces":[{"space","name","added_at","ended_at"}]}`. `shared` is null when the person isn't signed in at the shared board on this computer, and `shared_why` says so: they run `p99 signin <their e-mail>`.
- Under `spaces`, a connection is `{"id","client","via","person","yours","started_at","last_used_at","ended_at"}`, and `"shared":true` marks the part of the one connector that reaches this space. One that P99 ended because an old sign-in was used again stays listed for 90 days with `ended_at`. `--space` narrows `spaces` to one.
- **Two lists, two ids.** An id in `shared` is good for `add`, `remove` and `end` without a space. An id in a space's own list is good only for `end` with that `--space`.
- `p99 connections add` shows the one address to paste and the steps for each app (`--json`: `shared` as above with its `connect`, and `{"space","name","connect"}` for each space). `connect` has `name`, `address`, `shared` and `ways`. A space that isn't on the shared sign-in has a connector of its own at its own address, for that space alone, or null when it has no address. Give the person those steps as they are. For ChatGPT, name no plan beyond the ones the steps name.
- `p99 connections add <ID> --space <space>` lets a connection use one more space (`--json`: `{"id","space","added"}`), and `p99 connections remove <ID> --space <space>` takes one off (`{"id","space","ended","left"}`). With `left` 0 it was the last one, and the connection ended.
- `p99 connections end <ID>` disconnects one in every space: its next call is refused, and it can be connected again with a new sign-in (`{"id","ended"}`). With `--space` it ends the one with that id in that space's list, there only (`{"space","id","ended"}`), which is how an Owner disconnects someone else's.
- An agent can list and changes nothing: `add <ID>`, `remove` and `end` refuse `--agent`, so give the person the command. Settings, Agents, in the app and on the web board does the same.
- A connection the person doesn't recognise: tell them to end it, and, if they think someone has their authenticator, to ask an Owner for a new one with `p99 invites totp`, which also ends their connections in that space.

## Sign-ins on the shared board, and its switch

```
p99 signins --json
p99 signins end 0123456789abcdef
p99 shared --json
```

- `p99 signins` lists the devices signed in to the shared board with the person's e-mail (`--json`: `{"email","signins":[{"id","device","at","seen_at","expires_at","current"}]}`). `device` and `seen_at` are null for a sign-in not used since the list began. P99 mails the person when a new device signs in.
- `p99 signins end <ID>` ends one, `p99 signins end --others` all but this device's (`--json`: `{"ended"}`). It refuses `--agent`: give the person the command. If they don't know a device, tell them to change their mailbox's password too, and to ask each space's Owner for a new P99 code, since a space opened on that device keeps its own sign-in.
- `p99 shared` works only for the owner of the shared board, with the key of the space that holds the profile store (`--json`: `{"shut","since","sign_ins","record":[{"at","kind","who","what"}]}`; `--email` for one person). `p99 shared shut` stops every relayed banner and every connector at once, with no deploy; run it only when the owner asks. `p99 shared open` starts them again and refuses `--agent`.

---
title: Set up a space
description: Run p99 setup to put a P99 space on your own Cloudflare account, what it needs and creates, and how to update, back up and remove it.
sidebar:
  order: 1
---

A space is one P99 installation on one Cloudflare account: a Worker, a D1 database, an R2 bucket and a Durable Object. `p99 setup` makes it, step by step. Every step checks what exists before it creates anything, and the config is saved after each step, so it is safe to run again: it picks up where it stopped.

## What you need

- A Cloudflare account. The free plan is enough: a space reads D1 in proportion to what it returns ([d1-reads.md](../d1-reads.md)), and its Durable Object is SQLite-backed, which the Workers free plan includes.
- `p99` on your machine ([install.md](../install.md)).
- An API token for the account. Create it in the dashboard under **My Profile › API Tokens › Create Token › Custom token** (or **Manage Account › Account API Tokens** for a token the account owns), limited to that account, with these permissions:

| Permission | Why P99 needs it |
| --- | --- |
| Account › Workers Scripts: Edit | upload the P99 Worker with its Durable Object, set its secrets and its cron schedule |
| Account › D1: Edit | create the D1 database and apply its migrations |
| Account › Workers R2 Storage: Edit | create the R2 bucket that keeps attachments and backups |
| Zone › Workers Routes: Edit | only for a custom address: add the route `<host>/_p99/*` on its zone |
| Zone › Zone: Read | only for a custom address: find the zone the hostname belongs to |

Setup prints this list when it asks for the token and checks the token against Cloudflare before it creates anything; a missing permission is named, and setup waits for you to edit the token and paste it again. The two zone permissions are checked only on the zones of the hostnames you give, and P99 never calls the API on any other zone.

## Run it

```sh
p99 setup
```

1. **You.** The space's slug (`main` for the first), your name as P99 shows it, and your e-mail, which becomes the space's first Owner. The CLI and the app act as you.
2. **The Cloudflare token.** Pasted without echo, or where it comes from: a file, an environment variable or a command ([where the secrets go](#where-the-secrets-go)). When the token reaches several accounts, setup asks which one.
3. **The D1 database** `p99`: cards, comments, events, people and codes.
4. **The schema.** The migrations are applied in order and recorded in `d1_migrations`.
5. **The R2 bucket** `p99`: attachments and the daily backups.
6. **The key.** 32 random bytes the CLI and the app sign every request with, or a key you already keep (`--key-from`). The Worker holds the same key as its secret `KEY_P99`.
7. **Mail (optional).** P99 sends no mail by default. Answer yes to give a Resend API key and a sender such as `P99 <p99@example.com>`, whose domain Resend has verified; P99 then mails invites, and mails people about the cards they follow when they turn Email me on. The key goes to the Worker as its secret `RESEND_API_KEY`. `p99 email` changes it later ([mail later](#mail-later)).
8. **The Worker** `p99`, with its bindings (`DB`, `BUCKET`, `RATE`, `VERSION`, `BUNDLE`, `SPACE`, `SPACE_NAME`, `DOOR`, `HANDLE` and `HUB`, the P99Hub Durable Object that carries live updates), its secrets (`KEY_P99`, `MANAGERS`, and `CODE_PEPPER`, which keys the stored hashes of codes and sessions) and its cron schedule. Daily backups are on from here: one a day into the space's own R2, keeping the last 7. Setup picks a rate-limiting namespace no other Worker of the account uses.
9. **Custom addresses (optional).** Hostnames on the account's zones where the space should answer, comma separated: each gets the route `<host>/_p99/*`, and a Custom Domain or Worker already on the hostname is named and left as it is. Leave it blank to use the Worker's workers.dev address: setup turns it on (and, when the account has no workers.dev name yet, names it `<slug>-p99`) and keeps the address in the config as the space's `url`.
10. **Your sign-in.** You get a personal code for the whole space with an authenticator. Setup prints neither: it keeps them where it keeps the key and says where in one line. A run that finds an active code for your e-mail leaves it as it is.

It ends with a summary: the account, the Worker and its version, the database, the bucket, backups, where the key is kept, mail, any custom address and the config file, then the next command, `p99 invite`.

## Your first sign-in

The app and `p99` on this machine read the same config, so the space is there at once: open the P99 app, or run `p99 board`. `p99 app` prints the address of the space's web board; sign in there with your e-mail and the 6-digit number from your authenticator. Your code and the `otpauth://` link of your authenticator are in the config (mode 0600) or in your keychain; add that link to an authenticator app.

## Invite people

```sh
p99 invite --space --totp --name "Grace Hopper" --email grace@example.com
p99 invite --project Checkout --totp --name "Ada Lovelace" --email ada@example.com --role viewer
```

`--space` grants the whole space and `--project` some of its projects; `--role` is `owner`, `editor` (the default) or `viewer`. `--totp` gives the code an authenticator, which signing in on the space's own web board needs. With mail on, the person gets their code by mail; otherwise `p99 invite` prints it once, for you to hand over. `p99 invites` lists the codes, and `p99 revoke` ends one ([invite.md](invite.md)).

## How you and the people you invite get in

Nothing here needs the shared sign-in or anything of the author's: the space runs on your Cloudflare account, and the app and `p99` talk to it directly.

- You, the owner, reach the space through your config.
- An invited person joins by the space's address. With mail on, the invite mail gives their P99 code and the space's address, to type into the P99 app's Join a space (Space address and P99 code). With mail off, `p99 invite` prints a link on the space's own address that carries both (`board: https://<your space>/#p99=<code>`): pasted into Join a space, or given to `p99 join --code <link>`, it joins. On the command line, `p99 join --url <address> --code <code>` takes them apart; `p99 app` prints the address. A code made with `--totp` also asks for the authenticator's 6 digits.
- In the browser, the person signs in on the space's own web board with their e-mail and the 6 digits of their authenticator, so invite people who use the web board with `--totp`.
- The person's name and picture come from the space, and card links in mail, `--json` (`url`) and the app's Copy link open on the space's own board.

## The shared sign-in

The app and `p99` also know a shared sign-in, by default `https://p99.pitomd.com`, run by the author of P99. It signs a person in by e-mail, lists the spaces linked to it that they belong to, and serves a shared board for those spaces. A space joined by its address is never asked about there: its code and its address go only to that space. A person can use both at once: spaces from the shared sign-in and spaces joined by address sit side by side, in one space list, one order, one set of colours, All spaces and one Waiting list.

`p99 setup` of a new space links it there by itself, with your own Cloudflare token and nothing of anyone else's:

1. once the space has its address, setup asks the shared sign-in for a handle: the space's slug, or, for a space called `main`, the name of its address; when another space holds it, the shared sign-in adds a number (`acme-2`) and that is the handle the config keeps;
2. it uploads the Worker with that handle and gives it a link key of its own, the secret `LINK_KEY`, which is kept nowhere else;
3. the shared sign-in reads the hash of that key at the space's own address, which is all it trusts, and the space sends it the e-mails of its members, its name and its version ([privacy.md](../privacy.md)).

Anyone may ask the shared sign-in to read a space's address again, so the tries are counted twice over: a caller whose own tries failed 6 times in an hour is refused for the rest of it, and an address the shared sign-in has read 6 times in an hour, whatever it answered, is read at most once every 10 seconds, each reading answering everyone who asks in that time. An answer from an earlier reading is counted against no one and says how many seconds it stands (`wait`), and `p99` waits that long before it asks again. A stranger who knows an address can therefore not lock its owner out, and cannot make the shared sign-in call the space over and over: once the space shows its key's hash, the next reading confirms the link, whoever asked for it.

A person finds the space in their list there only after they accept it once, signed in with their own e-mail; until then it is an invitation shown apart, with the space's address. Everyone still joins the space once on each device with the code the space gave them, and its invites and links stay on its own address.

A linked space also needs no Apple or Firebase key for phone banners: the P99 app on a member's iPhone, iPad or Android phone shows them once that member accepted the space, and they pass through the shared sign-in, which keeps none of them ([push.md](../push.md#a-space-with-no-keys)).

That goes for you, the owner, too, so setup ends with your own list:

- Signed in at the shared sign-in already (`p99 signin`, or the app), setup accepts the new space for you at once.
- Otherwise, at a terminal, it has the shared sign-in mail a 6-digit code to your e-mail and asks for it: typed, it signs this machine in there and accepts the space; Enter skips it. A wrong code is asked again, three times at most. A run mails one code at most. On a space that was already on the shared sign-in before this run and that you have not accepted yet, it asks first (`Mail a code to <e-mail> now? [y/N]`), and Enter mails nothing, so running setup again never mails a code you did not ask for.
- With `--yes`, `--json` or no terminal it mails nothing and prints the two commands instead: `p99 signin <your e-mail>`, then `p99 spaces accept <handle>`.

Signing in this way is a sign-in from a computer, so the phone app and the web board then let you in with the same e-mail.

On the shared board in a browser, Your spaces shows the invitations in a block of their own above the list, each with the space's address first, its name under it, and Accept and Decline; an invitation has no code field. Every listed space shows its address under its name, and the screen that asks for the code of a self-linked space names the address that sent it. A self-linked space on a P99 older than the board works with shows "This space runs an older P99; its owner runs p99 deploy." instead of loading, until its owner deploys.

`p99 spaces` lists, under your spaces, the invitations that wait for your e-mail at the shared sign-in, each with the space's address, its name and the command that accepts it (`--json`: `invites`, each `{"handle","name","url"}`; none when you are not signed in there). `p99 spaces accept <handle>` puts that space in your list, and `p99 spaces decline <handle>` declines an invitation or takes a space you accepted off your list again; the space is told neither. Accepting joins nothing: a device still joins with the space's own code, and when you join a space by its address while signed in, P99 accepts its invitation for you. It waits 3 seconds at most for the shared sign-in: past that it prints the spaces this machine knows and one line saying the shared sign-in did not answer (`--json`: `"shared_sign_in":"no_answer"`; `answered` when it did, `not_asked` with no sign-in).

- `--no-shared-sign-in` keeps a new space off it and writes `link = "none"` for the space in the config.
- The link goes to the address `[door] address` or `P99_DOOR` names; `none` there links nothing.
- Before it asks for the confirmation, setup waits up to half a minute for the space's own address to show the link, since a new address can take that long to answer. An address behind Cloudflare Access can't be read by the shared sign-in, so such a space is not linked, and setup says so.
- When the shared sign-in can't be reached, refuses the space or can't confirm it yet, setup says so in one line and ends as it always does. The space works without it, and running `p99 setup` again tries again.
- Only a new space is linked by `p99 setup`. A space that existed before is left as it is by `p99 setup` and by `p99 deploy`, which says so in one line; a deploy keeps the link of a space that has one, never changes its link key, and reads the handle from the Worker into a config that lacks it.
- `p99 spaces link <slug>` links a space that exists, from any machine that holds its Cloudflare token, in the same four steps; it uploads the Worker once, so a space whose database waits for a deploy is refused, with the command to run first printed on a line of its own: `p99 deploy --space <slug>` (with `--json`, `{"space","state":"refused","reason":"deploy_first","why","next"}`). It accepts the space for you when this machine is signed in at the shared sign-in, and names `p99 signin` and `p99 spaces accept` otherwise; it mails no code. Run again on a linked space it only checks the link and says `already linked as <handle>`. When `[door] address` changed since the space was linked, it links the space to the new shared sign-in first, where its members accept it again, and takes it off the old one only once the new link stands: when the new one refuses, the space stays listed on the old one and nothing is changed. A move that stops between the two keeps the old listing in the config (`leaving`) until `p99 spaces link <slug>` is run again and finishes it. It is also how a link that stopped half-way is finished.
- `p99 spaces unlink <slug>` takes a space off the shared sign-in: it deletes the Worker's `LINK_KEY`, so the space no longer proves the link, then tells the shared sign-in, which reads the space's address, drops the listing and every seat it held and keeps the handle for that address alone. It writes `link = "none"`. The space, its people and their codes are untouched. If the shared sign-in can't be told, the listing stops being shown after 3 days without word from the space and is removed within 30.
- A space linked with the profile store's token (below) is neither linked nor unlinked this way: both commands refuse it.
- With `--json`, `shared_sign_in` says how it went: `state` is `linked` (with `handle` and `door`), `none` or `failed` (each with `why`). A linked one carries `why` only when there is something to say, such as that the space has used its day's sign-in mails at the shared sign-in (the people invited today can sign in from tomorrow, and more can be invited then). It also carries `accepted`, true once the space is in your own list there, and, while it is not, `next`: the commands that put it there. `p99 spaces link --json` carries the same two.

To run your own shared sign-in, deploy a space with `P99_PROFILES=<profiles host>` and `P99_DOOR_HOST=<sign-in host>` (both hostnames on the account's zones): the deploy puts the profile store, a small Worker `p99-profiles` with its own D1 and R2, on your account and links the space to it ([deploy.md](deploy.md#one-profile-for-every-space)). Everyone who uses the space then sets `address = "https://<sign-in host>"` under `[door]` in their config, or `P99_DOOR`. `none` there turns the shared sign-in off; joining by address works either way. The app on iPhone, iPad and Android has no setting for this address and uses the default only for signing in by e-mail.

When the shared sign-in can't be reached, signing in by e-mail fails with a message; joining by address and every space already joined keep working, since the app and `p99` talk to each space's Worker directly. What the shared sign-in stores is in [privacy.md](../privacy.md).

## Where the secrets go

For the Cloudflare token, the P99 key and the Resend key, setup asks where each comes from:

1. **Paste it** (for the key, make a new one). It is kept in the system keychain or in `~/.config/p99/config.toml` with mode 0600 (`--store keychain` or `--store config`), and P99 refuses a config file anyone else can read. The Resend key goes to the Worker and nowhere else.
2. **A file only you can read.**
3. **An environment variable.**
4. **A command that prints it**, such as `pass show p99/token`. P99 runs it with no shell and gives it 20 seconds.

The config then holds the source, never the value:

```toml
[spaces.main]
token = { command = ["pass", "show", "p99/token"] }
key = { file = "~/.config/p99/key" }
```

[secrets.md](../secrets.md) and [config.md](../config.md) cover every form.

## Without questions

Every question has a flag, and `--yes` takes the default for the rest. Pass the token in the environment (`P99_TOKEN`) or on standard input (`--token-stdin`), never as a flag value, so it stays out of the shell history:

```sh
export P99_TOKEN=…
p99 setup --yes --name "Ada Lovelace" --email ada@example.com \
  --account-id 0123456789abcdef0123456789abcdef --no-mail
```

`--host <hostname>` adds a custom address and repeats. `--no-shared-sign-in` keeps the new space off the shared sign-in. `--token`, `--resend-key` and `--key-from` also take a source: `env:NAME`, `file:PATH` or `command:WORDS`. `--json` prints the summary as one JSON document and the step lines on standard error.

## Mail later

```sh
p99 email set --provider resend --key-ref env:RESEND_API_KEY --from "P99 <p99@example.com>"
p99 email show
p99 email off
```

`p99 email set` checks with Resend that the sender's domain is verified, puts the key in the Worker and the sender in the database; the key never touches a file. Each person has an Email me switch per space, off until they turn it on (`p99 email me on`, or Settings in the app and on the web board); with it on, P99 sends a digest of what happened on their cards.

## Updates

After `p99 update` installs a newer P99, carry its Worker to each space:

```sh
p99 migrate --plan --space main
p99 deploy --space main
```

`p99 migrate --plan` changes nothing: it prints what this version's data-changing migrations would do to the space and ends with a hash. A deploy that carries such a migration needs that hash, `p99 deploy --accept-plan <hash>`. A deploy uploads the Worker, applies the migrations and checks that the space answers the new version ([deploy.md](deploy.md)).

## Backups and export

```sh
p99 backups
p99 restore --date 2026-12-20
p99 export --to ./main-dump
p99 backup
```

The Worker keeps one backup a day in the space's R2, the last 7. `p99 backups` lists them, and `p99 restore --date` puts the space back as one of them holds it, after you type the space's slug back (`--yes` for scripts; there is no undo). `p99 export --to` dumps every D1 table as SQL and every R2 file into a folder of yours, read-only; run again, it fetches only what changed. `p99 backup` keeps a night of every space and the profile store in a folder you name once, encrypted to your public key and checked ([deploy.md](deploy.md#keep-a-night-of-every-space)).

## More than one space

`p99 setup --slug <slug>` adds another space, on the same or another Cloudflare account, beside the first. Every command then takes `--space <slug>`.

## Removing a space

`p99 spaces delete <slug>` deletes a space for good, from the machine that set it up. There is no undo, so keep a copy first:

```bash
p99 export --to ~/p99-export --space main
p99 spaces delete main --dry-run
p99 spaces delete main
```

It lists what it will delete and asks for the space's slug typed back; `--dry-run` shows the list and changes nothing, and `--yes` skips the question where no one is at a terminal. A space that linked itself to the shared sign-in is taken off it first, while its address still answers: its link key is deleted and the shared sign-in is told, as `p99 spaces unlink` does. If the shared sign-in can't be told, the delete goes on and says the listing lapses by itself within 30 days. Then, in this order:

1. the routes, Custom Domains and placeholder DNS records the space's Worker holds;
2. the Worker, with its Durable Object and secrets;
3. the D1 database, with every card, comment and code;
4. every file in the R2 bucket, backups included, then the bucket;
5. the space's link in the shared profile store, when the space was linked to one and its token reaches the store (set `P99_PROFILES_TOKEN` for a store on another Cloudflare account); otherwise it says the link stays;
6. the `[spaces.<slug>]` table and its hosts in the config, the secrets P99 kept for it in the keychain, and its local copy.

It deletes only the Worker, database and bucket the config names, and refuses a Worker of that name that uses another database. Every step checks what exists first, so a run that stopped half-way is finished by running it again. It ends with what was deleted and what was left: the Cloudflare API token stays valid until you delete it in the dashboard, secrets in your own password manager stay there, a keychain secret another space in the config also reads stays, and a profile store on the same account stays for the other spaces that use it. `--json` prints one line per step and a final `{"done":true,"space","deleted","left"}`.

A space you only joined, by code or by the shared sign-in, is refused: leaving a joined space is not deleting it. The space that holds a profile store is refused while other spaces are linked to that store, with the store's token or by themselves: unlink or delete those first.

## Next

- [Invite people](invite.md): personal codes, roles and authenticators.

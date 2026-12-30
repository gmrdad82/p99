---
title: Deploy updates
description: Upgrade the P99 Worker on each space with p99 deploy after installing a new p99, and see what a build carries with p99 bundle.
sidebar:
  order: 8
---

The Worker is built into the `p99` binary: each version of `p99` carries the Worker of the same version, its web files and its database migrations. So upgrading P99 is two steps: install the new binary, then deploy it to each space.

## See what this build carries

```sh
p99 bundle
```

```text
P99 0.1.0: the Worker this build uploads (main module worker.js)
  worker.js                                    108462 bytes  f42d92d3…  application/javascript+module
  mail.js                                        2600 bytes  d54d3c92…  application/javascript+module
  web/panel.js                                  74458 bytes  ee44a630…  text/plain
  web/p99.css                                   27189 bytes  93828479…  text/plain
  web/art/concrete.webp                         53096 bytes  5c65ce39…  application/octet-stream
  web/art/concrete-dark.webp                    23080 bytes  a799f770…  application/octet-stream
migrations
  0001_p99.sql
```

It lists every module with its size and SHA-256, and the migrations, without touching Cloudflare; `--json` prints the same as `{"version","main","modules","migrations"}`.

## Deploy

After installing a new `p99` ([Install](../install.md)):

```sh
p99 deploy
p99 deploy --space shop
```

`p99 deploy` works on one space, the default one or the one `--space` names. It:

1. applies the migrations the database hasn't had yet, in order, recording each in `d1_migrations` (the ones that change data wait for an accepted plan: [Migrations that change data](#migrations-that-change-data));
2. uploads the Worker with its bindings, keeping its secrets (`KEY_P99`, `MANAGERS`, the mail key) as they are, and creates its Durable Object, `P99Hub`, the first time, and says `daily backups on`: every space backs itself up once a day, with nothing to set up ([Backups and restore](#backups-and-restore));
3. checks the route `<host>/_p99/*` of each of the space's own addresses and adds a missing one;
4. gives the P99 page its address: the route `<app>/*` when the space sets `app` in the config (or `<app>/_p99` when `app` is one of the space's own addresses, where the page opens at `https://<app>/_p99`), or else the Worker's `workers.dev` address, which it turns on, and prints it (`p99 app` prints it later). When `app` is one of the space's own addresses and that host has no server behind it (its only DNS records are proxied `100::` or `192.0.2.x` placeholders), it also adds `<app>/*`, so the bare host opens the page; remove that route before serving anything else there. Deploy reads those records with the token's Zone › DNS: Read, and when it can't read them it stops there, naming the space;
5. checks that every host answers the new version on `/_p99/health`;
6. reads the P99 page back, and always its bare host too: the page must answer 200, or a Cloudflare Access login, and so must the bare host when the whole host is routed to the Worker. A bare host that serves something else may answer as it likes (a redirect, a sign-in, a 404), but not a 5xx such as 522, and not nothing.

A deploy never links a space to the shared sign-in and never unlinks one. A space `p99 setup` linked there keeps its link, its handle, its link key and the address of the shared sign-in it is on as they are, also when this machine names another shared sign-in (`p99 spaces link <slug>` moves it), and nothing is sent to the shared sign-in; when the config has no handle for it, the deploy writes the one the Worker holds. When the Worker's link key is gone, the deploy writes `link = "none"` for the space and says so. For a space that was never linked it prints one line saying it isn't on the shared sign-in, unless its config says `link = "none"` or the shared sign-in address is `none`.

Before its first write it reads everything it needs: the migrations already applied, the plan when one is needed, the Worker's bindings and secrets, the account's zones, each host's zone and routes, and the P99 page's address (with the DNS records of its host when that is one of the space's own). A deploy refused on any of those (a plan not accepted, a hash that no longer matches, a token Cloudflare turns away on one of those reads, a rate-limiting namespace it can't pick, a host on no zone the token reaches, a route another Worker already holds) changes nothing: no migration, no table, no upload, no secret and no route. Cloudflare only checks a write permission on the write itself, so a token that can read but not edit the Worker, its secrets or its routes is turned away after the migrations are in, and the space keeps them. The Worker stays as it was when its upload was the write refused; when a secret or a route was refused, the new Worker is already up. Run `p99 deploy` again with a token that can write them; it needs no `--accept-plan` then, since nothing is left to accept.

It fails, naming the hosts, when a route can't be added or a host doesn't answer the new version; It also fails when the P99 page or its bare host doesn't answer as step 6 asks, naming the address and what it answered. `--no-check` skips both checks. `--json` prints a summary with the modules, the migrations applied, each route, each host's health, each page address read back (`boards`), and `"ok"`.

Run it once for each space in the config. The pages fetch every file by version, so an open board picks up the new build within five minutes of a deploy, with nothing to clear.

### One profile for every space

When one e-mail is a member of several spaces, it can carry the same name, username and picture to all of them. Set `P99_PROFILES` to a host for the shared profile store, such as `profiles.example.com`, when you deploy:

```sh
P99_PROFILES=profiles.example.com p99 deploy --space shop
P99_PROFILES=profiles.example.com P99_PROFILES_TOKEN=… p99 deploy --space studio
```

- Without `P99_PROFILES_TOKEN`, the deploy puts the store on the space's own Cloudflare account: a small Worker `p99-profiles` with its own D1 and R2 of the same name, serving the host as a Custom Domain. It holds, per e-mail, a name, a username and a picture, and nothing else.
- A space on another account sets `P99_PROFILES_TOKEN` to a token of the store's account; its deploy only links it.
- Each deploy gives the space a new key of its own for the store (its secrets `PROFILES_KEY` and `PROFILES_URL`); the store keeps only its hash. One space's key never works for another.
- The store holds no key of any space. It signs each question it asks a space, at the space's `url` (`/_p99/profiles/member`), with a private key only the store's Worker holds (its secret `SIGN_KEY`), and each deploy gives the space the public half (`PROFILES_SIGN_PUBLIC`); the space answers only a request signed for itself within the last minute. Before the store seats an e-mail in a space, it asks that space's own Worker whether the e-mail is a member; holding a space's key isn't enough to read anyone.
- The store keeps sign-in tries and mailed codes only as HMACs keyed with a secret of its own (`CODE_PEPPER`, made by the deploy that uploads it and kept only by its Worker), deletes codes once they expire and tries after a day, and runs without Workers Logs.
- A space reads, changes and fetches the picture of only the e-mails seated in it. No space can list e-mails or learn which other spaces an e-mail belongs to.
- The store also keeps which e-mails are set up on a computer, its table `set_up`. A space marks an e-mail there when its person joins or signs in from the desktop app or `p99`, and asks it, through `POST /id/store/setup`, before it lets a phone, a tablet or a browser redeem that person's first code. The store answers only for an e-mail that space holds a seat for ([Companions](../companions.md)).
- A seat goes when its member's last code is revoked, and at the latest at the space's next read; when an e-mail has no seat left, the store forgets its profile and picture.
- Each member's first profile comes from the spaces in the order they were first linked: the first space's profile wins over the second's, and so on, until the person changes it. A username belongs to one e-mail across every space.
- A change on a Profile page, or with `p99 profile`, writes to the store, and every space picks it up within about 30 seconds. When the store doesn't answer, a space shows its last copy, and a change answers that the store doesn't answer.
- Every name a space shows for a person comes from their profile when it is shown: on cards they filed, their comments, status moves and every other change, the board, mail digests, the app and the CLI's JSON, older ones included. A new name shows everywhere at once. A person with no profile name shows the name stored with each card or comment.

## Export a space

```sh
p99 export --to ~/backups/p99
p99 export --space shop --to ~/backups/p99-shop
p99 export --all --to ~/backups/p99-all
```

`p99 export` copies one space off Cloudflare, reading only: it runs `SELECT`s on D1 and `GET`s on R2, and changes nothing in the space. Into the folder it writes:

- `d1.sql`: every table of the database, its schema and rows, the key counters (`sqlite_sequence`) and `d1_migrations` included, then its indexes and triggers. The search index `items_find` and its `items_find_*` tables are left out, being made from the cards: the dump creates it empty and ends with `INSERT INTO "items_find" ("items_find") VALUES ('rebuild');`, which fills it from the loaded cards. `p99 restore` needs no such step: the Worker puts the cards back through their triggers, which keep the index and the open counts in step. `sqlite3 p99.db < d1.sql` loads it whole into a local SQLite file;
- `r2/<key>`: every file in the bucket (screenshots, attachments, pictures), byte for byte, with a video's still, `<key>/frame`, kept beside it as `<key>.frame`, except `backups/`, which holds the Worker's own daily copies of the same tables (Backups, in the API reference);
- `manifest.json`: the space, when the dump was taken, the rows of each table, and each file's ETag and size.

Run it again into the same folder and it brings the dump up to date: `d1.sql` is written whole again, a file whose ETag and size are unchanged isn't fetched again, and a file gone from the bucket is removed from `r2/`. Only files an earlier dump wrote are removed; anything else in the folder stays. Each file is written beside its place and then moved in, so a dump cut short leaves the last whole one, and the files are readable by their owner alone (0600), since the tables hold the codes' hashes and sealed hook addresses (the `KEY_P99` secret that opens those isn't in the dump).

The tables are read one after another, not in one transaction, so a card filed while the export runs can be in `items` and miss a comment written a moment later; run it when the space is quiet. It takes the token from `P99_TOKEN` when set, as `p99 deploy` does, so a timer runs it unattended; the token needs D1 and R2 read, which the setup token already has. `--json` prints the counts.

`--all` takes every space in the config, one after another, each with the token its own entry names; `P99_TOKEN` isn't read, and `--space` can't go with it. Each space becomes three files in the folder: `<space>-d1.sql`, `<space>-files.tar` (the files under `r2/` above) and `<space>-manifest.json`, so a backup job that keeps only a folder's top-level files keeps everything. Every run fetches each file again. A space that can't be exported whole leaves none of its three files, not even an earlier run's; the others are still written, and the command fails, naming it. With `--json` it prints `to` and `spaces`: each space's counts, or its `error`.

## Keep a night of every space

```sh
p99 backup --folder /mnt/nas/Backups/P99 --mount /mnt/nas --recipient ~/.config/p99/recipient
p99 backup
p99 backup --status
```

`p99 backup` keeps one night of everything, off Cloudflare: every space this machine set up and the shared profile store (its D1 and its R2), read as `p99 export --all` reads them, each with the token its own entry names. The first line above says once where the nights go and copies nothing; it writes `backup.toml` beside the config:

- `--folder` is the folder the nights are kept in;
- `--mount` is the mount point that folder is under. Nothing is written while it isn't mounted: an empty folder in its place, or an automount that hasn't mounted, doesn't count. Leave it out for a folder on this computer's own disk;
- `--recipient` is a file with your [age](https://age-encryption.org) public key (`age1…`). `age` or `rage` does the encrypting, so one of them must be installed. The private key is never needed to keep a night.

Each space becomes `<space>-d1-<night>.sql.age`, `<space>-files-<night>.tar.age` and `<space>-manifest-<night>.json.age`, the profile store the same under `p99-profiles`; a night is named by its UTC time, such as `20261225T043000Z`. Before a space is encrypted its tables are loaded and counted and its files measured against its own manifest; each file is read back from the folder before it gets its name. Once everything is there, `p99-set-<night>.json` lists the files with their sizes and sums, and only then is the night whole.

A space that fails doesn't stop the others: it is tried again after 1, 5 and 15 minutes, then named in a warning, and that night isn't whole. A night older than 14 days goes only when a newer whole one is there, and the last night that holds a space stays even when the space is gone from here. The profile store is looked for on the Cloudflare accounts of your spaces; set `P99_PROFILES_TOKEN` for one on another account. A space you only joined isn't yours to keep and is left out.

`--status` says how the last night went, which whole nights there are and what is wrong now. `--dry-run` says what a night would hold and asks Cloudflare nothing. `--to <folder>` is a trial into another folder: no mount to check, nothing old removed, nothing remembered. With `--json` a run answers `{"ok","at","ended","stamp","folder","trial","spaces","joined","last_good","warnings"}`; `--status` adds `nights`, `older` and `running`. `ok` is true with no warning, and the command exits 1 otherwise.

To open a night, give the private key on standard input, never as an argument:

```sh
pass show age-key | p99 backup --verify
pass show age-key | p99 backup --restore newest --into ./night
```

`--verify` decrypts the newest whole night and checks it against its own lists. `--restore <night>` (its time, or `newest`) brings it into an empty folder: `<space>-d1.sql`, `<space>-files/` and `<space>-manifest.json`. Neither changes a space; `p99 restore`, below, does.

## Backups and restore

Every space backs itself up, with nothing to set up: once a day, after 03:00 UTC, the Worker copies every table into the space's own R2 under `backups/<date>/`, and keeps the last 7. A new space gets them from `p99 setup`, an existing one from its next `p99 deploy`.

```sh
p99 backups
p99 restore --date 2026-11-04
```

`p99 backups` lists the backups held, newest first, each done or partial (still running, or stopped half-way), with its size and rows, under the line `Backups: one a day, keeping the last 7`; only an Owner of the whole space reads it. Once a backup finishes, the oldest beyond 7 go; a partial backup never counts and never pushes a finished one out. `--json` prints `{"backups":[{"date","done","started_at","finished_at","pages","rows","bytes"}],"restoring"}`.

The shared profile store (each person's name, username, picture, space seats and preferences, behind the shared sign-in) backs itself up the same way, into its own R2 in the Cloudflare account that holds it, from the next deploy of the space that holds it, and keeps the last 14. Through that space, an Owner of the whole space lists those backups with `p99 backups --store` and restores one with `p99 restore --store --date <date>`, which asks for `p99-profiles` typed back. A store restore leaves the spaces' links to the store, the shared board's list of spaces and everyone's sign-ins as they are, and pictures stay in R2 as they are. The spaces that linked themselves to the shared sign-in come back as the backup holds them, each with its members' seats; one linked since the backup links again, and one unlinked since the backup stays unlinked. Any other space is refused.

```sh
p99 backups --store
p99 restore --store --date 2026-11-04
```

`p99 restore --date <date>` puts the space back as that backup holds it: its cards, comments, events, lanes, projects, codes, people, hooks and settings. Everything changed since is lost; card keys handed out since are never handed out again. Files aren't part of it: screenshots and attachments stay in R2 as they are, so the files of a card deleted since the backup are gone. Sign-ins on the P99 page stay for the codes the backup holds. It shows what it will do and asks for the space's slug typed back (`--yes` skips that, for scripts), then runs in steps, a large board included; backups wait until it is done. If it stops half-way, run it again with the same date and it goes on. It needs the space's key, so it runs where `p99 setup` ran. Run it when no one is working in the space: what anyone changes while it runs can be lost.

## Migrations that change data

Most migrations add tables, columns and indexes, and `p99 deploy` applies them on its own. One that changes data waits until you have read what it will do:

1. Read the plan. It only reads the database, through the same Cloudflare API calls `p99 setup` uses, and changes nothing:

   ```sh
   p99 migrate --plan
   p99 migrate --plan --space shop --json
   ```

   It lists the migrations waiting, the people who act through agents and the @username they show under and the kinds with their key counts. It ends with the decisions needed, one line each, and the plan hash, the SHA-256 of the plan's JSON with its keys sorted.

2. Answer the decisions and read the plan again: any change to the data gives a new hash.

3. Deploy with the hash:

   ```sh
   p99 deploy --accept-plan <hash>
   ```

   Deploy works out the plan again first and refuses when the hash is missing or no longer matches the database, and refuses at once a hash that isn't the 64 characters the plan ends with. A deploy refused for its plan or its hash changes nothing in the space, not even the migrations that need no plan. A new space, or one already past every migration that changes data, needs no `--accept-plan`.

The deploy also binds the Worker to its space, as `SPACE` (its short name) and `SPACE_NAME` (the config's `name`, or the short name when there is none). When the config holds two or more spaces with an `app` address, it also binds `SPACES`: their names and page addresses, nothing else. The space's Owners see its name in the page's header as a switcher that links to each space's own page; Editors and Viewers see the plain name. Picking a space carries the sign-in there, on any domain, in a browser where the person has signed in there before: the space mints a one-time ticket for their e-mail through the profile store, good once, for about a minute and only on the space picked, and that space restores their sign-in ([Switching spaces](../security.md#switching-spaces)). A first sign-in there still takes that space's own authenticator code. A space where the sign-in still holds opens as it is; otherwise a used, expired or refused ticket shows the usual sign-in page. No card, person or key of one space is stored in or read from another.

## Change the setup

`p99 deploy` changes only the Worker and its database. To change the token, mail, the space's own addresses or the names of the Worker, database or bucket, run `p99 setup` again: it checks each step and does only what is missing.

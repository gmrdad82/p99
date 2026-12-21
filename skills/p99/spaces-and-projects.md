# Spaces and projects

A **space** is one P99 installation: a Cloudflare account's Worker with its D1 database, R2 bucket and one key. A **project** groups a space's cards: every card belongs to one, a code grants the whole space or some of its projects, and Slack and Discord hooks and GitHub are set per project (`connections.md`).

```bash
p99 spaces
p99 spaces --json
p99 spaces zone main
p99 spaces zone main Europe/Madrid --json
p99 projects
p99 labels
p99 app
```

- `p99 spaces` lists each space's slug, name, Worker and projects. `--json` prints `{"spaces":[{"slug","name","url","default","projects","colour":{"slot","light","dark"}}]}`: `colour` is the space's own colour, the same on the web board and in the app, on every device: its `slot` (0 to 11) is kept for the person in their profile (`space_colours`), and `light` and `dark` are its hex for each look. A space with no slot yet takes the lowest free one, and reordering spaces never changes a colour. `p99 projects` lists the projects with their open and closed counts, an archived one marked `archived` at the end of its line; `--json` prints `{"space","projects":[{"name","open","closed","tint","active","archived"}]}`, `tint` the project's colour slot, `active` the time of its last card, comment, move or mention (null when none) and `archived` true for an archived project. `p99 projects add <name>` creates a project (`--json` prints `{"project":{"name","open","closed"},"space"}`): an Owner or an Editor may, when their code reaches the whole space; a Viewer is refused (`a Viewer sees cards and comments on them; only an Editor or an Owner changes a card`), and so is a code that reaches only some projects. Renaming, archiving and removing a project stay an Owner's. `p99 projects remove <name>` removes an empty project: only an Owner of the whole space may, and while the project holds cards it is refused with them named. `p99 projects archive <name>` archives a project and `p99 projects unarchive <name>` brings it back (`--json` prints `{"project","archived","space"}`): an archived project leaves the board's project row for the Archived chip, and its cards leave the board, the card lists and search until that project is named with `--project`. Run either only when the person asks. `p99 projects order <name>…` puts the projects in the person's own order, kept for them in the app, on the board page and in `p99 projects` (a project left out follows the ones named, a name the space lacks is refused, `--reset` forgets the order, `--json` prints `{"projects":[name],"space"}`); it moves nobody else's order, and an agent with no e-mail is refused. Run it when the person asks for an order. `p99 labels` lists the six lanes with their words. `p99 app` prints the address of the space's P99 page: its own host, or `https://<host>/_p99` when the space's `app` names one of its addresses.
- P99 does not count a space's use. When Cloudflare refuses a space because its account's daily limit is used up, every command on that space says `This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.`, and a command across spaces says it for that space and shows the others.
- `p99 spaces zone <slug>` shows the time zone a space's due days follow (the config's `zone` under `[spaces.<slug>]`, UTC when unset): a card is due today, tomorrow or overdue by that zone's day. `p99 spaces zone <slug> <IANA zone>` sets it after checking the name is a real IANA zone (`Europe/Madrid`, `America/New_York`, `UTC`) and refuses anything else; the space's Worker takes it on its next deploy. `--json` prints `{"slug","zone","set"}`. Set it only when the person names the zone or asks for one.
- `p99 people` lists the people of every space, each line and each `--json` entry with its space: `{"people":[{"space","username","name","role","projects","avatar"}]}`, `projects` null for a whole-space code and `avatar` the address of the picture they uploaded (null without one); one person in two spaces is listed once in each. `--space <slug>` lists that space's alone. It reads P99's copy of each space, like `p99 list`: with a space out of reach it lists that space's people from the copy and adds `as_of` (`{"<slug>":"<time>"}`). These are the people a card of that space can mention or be assigned to; a person of one space is never offered on another's card.
- `p99 people picture <username>` gets the picture a person uploaded, the one the app and the board show: fetched once per version through the space, kept under the cache folder (`~/.cache/p99/faces/<space>/<username>/<version>`), read from there after, a WebP kept as a PNG so every app can show it; `--out <file>` also writes it out. `--json`: `{"space","username","version","path","fetched","bytes"}`; a person with no picture answers `version` and `path` null.
- Each space keeps its own local copy, and every write goes only to the space it was made in, waiting writes and `~<n>` keys included: `~<n>` means its card only in the space it was filed in. Once a space is taken out of the config, the next `p99 sync` removes that space's copy, waiting writes and kept files, and says so (`left` in `--json`); every other space keeps its own.
- With one space in the config it is implied. With several, name it with `--space <slug>`, or the config's `default_space` is used. Otherwise a command refuses with `several spaces; name one with --space`. `p99 spaces` names them.
- A repo's cards usually belong to one space: check `p99 spaces --json` before assuming, and pass `--space` on every command once there are several.
- A card command names its card by key; `--project <name>` narrows a list or the board to one project, and `p99 card new --project <name>` files into one.

## Signing in without a key

- Someone with no space key joins with their P99 code: `p99 join --url <the space's address> --code <their P99 code> [--totp <6 digits>]` joins the space at that address and talks only to it; an invite link on the space's own address (`https://<space>/#p99=<code>`) needs no `--url`; a bare code with no address asks the shared sign-in which linked space it belongs to. No sign-in first; a code with an authenticator refuses without `--totp` and says so. The handle is optional: when given, the code must belong to that space.
- To list every space that holds their e-mail, they sign in: `p99 signin <email>` mails a 6-digit code, `p99 signin <email> --code <code>` saves a sign-in under `[door]` and lists the spaces that hold the e-mail, each with its handle and whether it is joined (`--json`: `{"email","spaces":[{"handle","name","url","joined"}]}`).
- `p99 join [<handle>] --code <their P99 code or its link> [--totp <6 digits>]` adds `[spaces.<handle>]` with the space's address and a session of its own; every command then reaches it with `--space <handle>`, with the person's role (`--json`: `{"space","handle","name","email","role","expires_at"}`). A space that also has a key in the config keeps using the key.
- Run them only when the person asks and gives the codes; never read the `token` or `session` lines.

## The key

Every command that reads or writes cards signs its request with the space's key. It comes from the config's `key` (a value, or where to read it from) or from `P99_KEY`. A config value `secret:<name>` is read through the config's secret command (`[secrets] command = ["pass", "show", "{name}"]`), with no shell, once per command.

- `P99_KEY` belongs to the one space `P99_KEY_SPACE` names, else the default space; every other space signs with its own key and never receives it. Set `P99_KEY_SPACE` whenever the command's space is not the default.
- If the person keeps keys in a password manager, run the command through its wrapper with every key it needs in one call, so nothing prompts halfway.
- Never echo, log, write or paste a key, and never read the config's `key` line. A password-manager prompt means the key is not in the call: stop and say so.

## Where secrets live

A secret in the config is the value, `env`, `file`, `command`, a 1Password reference, `secret:NAME` (the person's password manager through `[secrets] command`) or `keychain:NAME` (the system keychain, service `p99`). The app keeps new sign-ins in the keychain; the CLI keeps what it always kept unless `--store keychain` or `[secrets] default = "keychain"`. Never change where a secret lives on your own: `p99 secrets move <name> --to keychain|command[:<name>]` only when the person asks; it never prints the value. A person who wants a password manager uses `[secrets] command` (`docs/secrets.md`).

## Setting up a space

`p99 setup` is the person's to run. It ends with a sign-in for its first Owner, the e-mail `--email` names: a personal code of the whole space with an authenticator. Neither is printed, and one line says where they went:

- with `--vault <name>` (or the vault that keeps the space's key), one item `P99 sign-in (<space>)` with the e-mail, the code and a one-time password;
- else the config (mode 0600), as `code` and `authenticator` under `[spaces.<slug>]`.

The person signs in on the P99 page (`p99 app`) with that e-mail and the 6-digit code. Nothing is mailed unless mail is on and they pass `--mail-me`. A rerun leaves an active code for that e-mail as it is. If an Owner can't sign in on a space set up earlier, tell them to run `p99 setup` again. Never read the config's `code` or `authenticator` line. When the person asks an agent to set a space up without questions, they pipe the token in themselves: `p99 setup --json --token-stdin --name … --email … --slug <slug> [--space-name …] [--account <id>] [--store keychain]` prints one JSON line per step and a final `{"done":true,"space":{…}}` or `{"error":{"code","message"}}` (`docs/secrets.md`).

## Not from this skill

The commands that change or dump a space are listed once, under Never deploy or change a space in `SKILL.md`; `p99 export` dumps one space, or every one with `--all`. Run them only when the person asks, and tell them the command otherwise. A space without its own address lives on its Worker's workers.dev address (`p99 app` prints it). `p99 deploy` lists the routes and Custom Domains its Worker still holds for addresses the space no longer uses and removes nothing; `p99 deploy --remove-unused` removes them, a DNS change on that domain, so only when the person asks for it.

Mail, Slack and Discord hooks, GitHub are in `connections.md`.

`p99 bundle` lists the Worker build this `p99` carries, offline and read-only: the Web lane's version (what `/health` answers once it is deployed), each module with its bytes and SHA-256, and the migrations (`--json`: `{"version","main","modules","migrations"}`). Use it to say what a `p99 deploy` with this binary would upload, for instance when a refusal says the space's Worker is older; it never touches Cloudflare and is safe to run.

## Backups

Every space backs itself up once a day, after 03:00 UTC, into its own R2, and keeps the last 7; nothing needs setting up. `p99 backups` lists what is held, newest first, each `done` or `partial`, under the line `Backups: one a day, keeping the last 7` (`--json`: `{"backups":[{"date","done","started_at","finished_at","pages","rows","bytes"}],"restoring"}`); only an Owner of the whole space may read it. `p99 restore --date <YYYY-MM-DD>` puts the whole space back as that backup holds it and loses everything changed since; files stay in R2 as they are. It asks for the space's slug typed back, or `--yes` with no terminal, and needs the space's key. It changes a space: only when the person asks, and never add `--yes` yourself. The shared profile store backs itself up the same way, in the Cloudflare account that holds it, and keeps the last 14: `p99 backups --store` lists them under `The profile store's backups: one a day, keeping the last 14` (same JSON), and `p99 restore --store --date <YYYY-MM-DD>` puts every person's name, username, picture, seats and preferences back, asking for `p99-profiles` typed back (`--yes --json` prints `{"store","date","rows","total"}`). Both go through the space that holds the store; any other space is refused. The same rules hold: read freely, restore only when the person asks.

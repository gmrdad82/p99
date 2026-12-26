# Configuration

`p99 setup` writes `~/.config/p99/config.toml` (`$XDG_CONFIG_HOME/p99/config.toml` when that is set, or the file `P99_CONFIG` names) with mode 0600, and every command reads it. On Windows the file is `%APPDATA%\p99\config.toml`, and `P99_CONFIG` still wins.

```toml
default_space = "main"

[me]
name = "Ada Lovelace"
email = "ada@example.com"

[spaces.main]
name = "Example"
account_id = "0123456789abcdef0123456789abcdef"
token = "<the Cloudflare API token, or a reference to it>"
worker = "p99"
database = "p99"
database_id = "00000000-0000-0000-0000-000000000000"
bucket = "p99"
key = "<the key setup made, or a reference to it>"
app = "p99.example.com"
```

One person on two spaces, under a different e-mail on the second:

```toml
default_space = "main"

[me]
name = "Ada Lovelace"
email = "ada@example.com"

[spaces.main]
account_id = "0123456789abcdef0123456789abcdef"
token = "<the token, or a reference to it>"
key = "<the key, or a reference to it>"

[spaces.client]
account_id = "fedcba9876543210fedcba9876543210"
token = "<the token, or a reference to it>"
key = "<the key, or a reference to it>"

[spaces.client.me]
name = "Ada"
email = "ada@example.org"
```

Commands on the space `main` act as Ada Lovelace <ada@example.com>, and on `client` (`--space client`) as Ada <ada@example.org>. An agent on another machine that acts as someone else sets its own `[me]`, or `agent = true` in `[spaces.<name>.me]` to mark only that space's commands.

- **Secrets** (`token`, `key`, `resend_key`, `access_client_secret`, `code`, `authenticator`, `apns_key`, `fcm_key`) say where the value comes from, so the config need not hold the value. Each takes one of four forms:
  - a string, the value itself. An inline secret makes P99 refuse a config file anyone else can read;
  - `{ file = "~/.config/p99/token" }`, a file only you can read. P99 refuses a file the group or others can read, and reads its text without the surrounding whitespace;
  - `{ env = "CF_TOKEN" }`, an environment variable;
  - `{ command = ["pass", "show", "p99/token"] }`, a command whose output is the secret: `pass show …`, `bw get password …` or any tool that prints it. P99 runs it with no shell, the words exactly as written, and waits 20 seconds. A command that fails, prints nothing or doesn't answer in time stops the run with one line naming it.

  `p99 setup` asks where each of the token, the P99 key and the Resend key comes from, and writes the answer: the source, never the value. A password-manager reference string (`op://vault/item/field`) is read through the `op` command when it is installed; nothing needs a password manager. A string `secret:<name>` reads the value through the config's secret command, once per command: `[secrets] command` is the command's words with `{name}` where the name goes, such as `command = ["pass", "show", "p99/{name}"]`; P99 runs it with no shell and reads the value from its output. A name may not start with a dash. A string `keychain:<name>` reads the system keychain (the service `p99`, the account `<name>`); `[secrets] default = "keychain"` makes it where `p99 signin`, `p99 join` and `p99 setup` keep a new secret, and `p99 secrets move` moves one there or to the secret command. [Secrets](secrets.md) has the sources, which is the default where, and how to keep every key in a password manager.
- **`P99_TOKEN` and `P99_KEY`.** `P99_TOKEN` in the environment comes first for every command that talks to Cloudflare (`p99 setup`, `p99 deploy`), over the configured token or its source, so an unattended run needs no password-manager unlock: `P99_TOKEN=… p99 deploy --space main`. P99 never prints it. `P99_KEY` does the same for the space's `key`: for every command that signs a request to the Worker (`p99 list`, `show`, `file`, `comment`, `status`, `move`, `cards` and the rest), P99 signs with it as given, over the configured key or its source, and reads no source, so a scheduler or an agent drives P99 without a password-manager prompt: `P99_KEY=… p99 list`. It belongs to one space: the one `P99_KEY_SPACE` names, else the default space (`default_space`, or the only space). P99 signs with it only when the command's space is that one, so name it: `P99_KEY=… P99_KEY_SPACE=main p99 …`. Every other space signs with its own key or source and never receives `P99_KEY`, whether `--space` names it or a command spans spaces (`p99 list --all`, `p99 sync`). That is a quiet fallback, never an error; an empty `P99_KEY_SPACE`, or one that names no space, means `P99_KEY` is never used. Set but empty, `P99_KEY` is refused with one line. `p99 setup` still hands the Worker the configured key. P99 never prints it, and never writes it to the config.
- **`code`**, optional in a space, is your own personal code for that space, which `p99 link` opens in the browser. `p99 setup` writes it when it makes the first Owner's code, and P99 reads it from any of the four forms. Nothing else writes it: after `p99 relink --self`, put the new code there yourself.
- **`authenticator`**, optional in a space, is the `otpauth://` link of that code's authenticator, as `p99 setup` made it. It is there for you to add to an authenticator app; P99 never reads it. After `p99 invites totp` or `p99 relink --new-totp` on your code, it is out of date.
- **`apns_key`, `apns_kid`, `apns_team`**, optional in a space, turn on push to the P99 app on iPhone and iPad: the `.p8` key Apple made (a secret, in any of the four forms), its Key ID and the Team ID. `p99 deploy` hands them to the Worker as `APNS_KEY`, `APNS_KEY_ID` and `APNS_TEAM_ID`; set all three or none ([push](push.md)).
- **`fcm_key`**, optional in a space, turns on push to the P99 app on Android: the JSON key of a Firebase service account (Project settings > Service accounts > Generate new private key), a secret in any of the four forms. `p99 deploy` reads its `project_id`, `client_email` and `private_key` and hands them to the Worker as `FCM_PROJECT_ID`, `FCM_CLIENT_EMAIL` and `FCM_KEY`; without it the space sends no Android push ([push](push.md)). The app's own half, `google-services.json`, is given to the build as `P99_GOOGLE_SERVICES`, never to the config.
- **`[me]`** is who the CLI and the app act as, on every space that doesn't say otherwise. An agent acting as that person marks its cards, comments, reactions and changes, which then read as `Ada Lovelace ✻` (or `Ada Lovelace ⬡ Codex` for Codex) in every view and in mail: `--agent` marks one command, `P99_AGENT=1` (any value but empty or `0`) the commands of a shell, and `agent = true` here every command; `P99_AGENT=0` turns the config's mark off. Only signed requests carry the mark; the browser never does.
- **A space** is one Cloudflare account with its Worker, D1 database and R2 bucket. `[spaces.<slug>]` is named by its slug, `--space <slug>` picks it, and `name` (optional) is how P99 shows it. `p99 spaces` lists them. `zone` (optional) is the space's time zone, an IANA name such as `Europe/Madrid`, in which a card's due day is read and its day before begins; without it, or with a name Cloudflare doesn't know, the space keeps UTC, and `p99 deploy` hands it to the Worker. `p99 spaces zone <slug>` shows it, and `p99 spaces zone <slug> <IANA zone>` sets it after checking the name. The cloud-side `account_id` and `token` stay named for Cloudflare. The CLI reaches the Worker at the space's `url`, which `p99 deploy` writes as its board's address plus `/_p99`, or, without one, at `https://<host>/_p99` of one of the space's own addresses (`[hosts."<host>"]`, each a hostname on a zone of the space's Cloudflare account that `p99 setup --host` routes to the Worker), in name order. An address that answers with Cloudflare Access's login, or redirects elsewhere, is skipped for the next, and the one that answered is used from then on; `url` replaces that list with one address. Mail isn't in the config: `p99 email set` puts the key in the Worker and the sender in its database. When every address of the space sits behind Cloudflare Access, either set `url` to an address of the Worker that isn't behind Access, or set `access_client_id` and `access_client_secret` to an Access service token's pair: every request of the CLI, the app and `p99 announce` then carries them as `CF-Access-Client-Id` and `CF-Access-Client-Secret`. Set both or neither. P99's own signature still guards every request. `app` (optional) is the host of the space's web board: `p99 deploy` adds the route `<app>/*` on its zone (the host needs a proxied DNS record on Cloudflare, as any route does). It may be the same host `url` reaches. When `app` names one of the space's own addresses that already serves something else, the board opens at `https://<app>/_p99` instead: `p99 deploy` adds only the route `<app>/_p99` beside `<app>/_p99/*`, and the rest of that host stays as it is. A host with no server behind it (only proxied `100::` or `192.0.2.x` DNS records) gets `<app>/*` too, and its `/` opens the board; to tell, `p99 deploy` reads the records, so the token needs Zone › DNS: Read on that zone. Without `app`, the board answers on the Worker's `workers.dev` address, which `p99 deploy` turns on. `p99 app` prints the address. `board` (optional) is written by joining a space by its address: the space's own board, where its card links open in place of the shared board.
- **`handle`** and **`link`**, optional in a space, are about the shared sign-in. `handle` is the name the space is listed under there; for a space that linked itself it is the one the shared sign-in granted, which `p99 setup` writes and `p99 deploy` reads back from the Worker. `link` is what was asked for: `"self"` when `p99 setup` linked the space with your own token, `"none"` when you kept it off with `--no-shared-sign-in`, took it off with `p99 spaces unlink`, or its link key is gone. `p99 spaces link <slug>` links a space that exists and writes both. Whether a space is linked is decided by its Worker, not by this line. `leaving`, which `p99 spaces link` writes and removes by itself, lists a shared sign-in address and handle the space is still listed under while it moves to another address.
- **`[spaces.<name>.me]`** (`name`, `email`, `agent`, each optional) is who P99 acts as on that space, field by field over `[me]`: its commands (`p99 assign <key> me` included), `p99 announce`, `p99 import`, and who `p99 setup` names as Owner. `p99 setup --space <slug> --name … --email …` writes it when `[me]` already holds someone else, and never changes `[me]`. Its `name` shows only for a person with no profile name; once `p99 profile --name` sets one, every space shows that.
- **`[door]`** is the shared sign-in. `address` (optional) is where it is; without it P99 uses `https://p99.pitomd.com`, the one the author of P99 runs. `P99_DOOR` in the environment comes first. `none`, in either, uses no shared sign-in: signing in by e-mail and joining with a bare code then refuse, while joining by a space's address (`p99 join --url`, the app's Space address, or an invite link on the space's own address) works as always. A space knows a shared sign-in only when it is linked to its profile store ([setup](guides/setup.md#the-shared-sign-in)).

## The local copy and the queue

P99 keeps files, in `~/.local/share/p99` (`$XDG_DATA_HOME/p99` when that is set), or `%LOCALAPPDATA%\p99` on Windows. Only you can read what P99 makes there.

- `p99.db` is P99's copy of every space, one SQLite database: each space's board, cards, people and projects as its Worker last gave them, with `read_at`, and the comments and events of each card read with `p99 show`. Each space is read with its own key. `p99 sync`, the app and a read whose copy is over a minute old catch up from the space's cursor: the Worker sends the open cards and only the Done cards that changed since. `p99 list`, `p99 show` and `p99 board` read the copy, so they answer at once; with the space out of reach they still answer, from the copy, and say `<Space> is out of reach; this is P99's copy as of <time>`. A space P99 has no copy of yet is read from its Worker until the first `p99 sync`. `--mine`, `--page`, `--label` and `--source` on `p99 list` still ask the Worker. Between syncs P99 keeps each card's lane in the copy current: after it moves, closes or merges a card from the command line or the app, after it sends a waiting move, and when a refusal says where the card is. So a move made offline starts where you last left the card.
- `sync.json`, `sync.lock` and `sync.log` belong to the machine's one sync process. It keeps each space's live stream open, writes every change into `p99.db` as it lands, then tells every open app on this machine, which read the change from the copy. A write that waits in the outbox, from the command line or the app, tells it too: it sends what waits when the space answers, and every open app shows the write at once, with nothing read on a timer. The app starts it when none runs, and so does `p99 reader claim`; it stops five minutes after the last of them closes and no reader claims. It answers only on this machine, and only to a caller that read the token in `sync.json`.
- Every write from the command line and the app goes into one outbox in `p99.db` first, in order: a new card, a move, a lane's status change, a comment, an edit, a due day, an assignment, a mark, a file attached. A file that waits is kept in `outbox/` beside it until it is sent. It shows in the copy at once, marked as sending (`(sending)` in `p99 list`, `"sending": true` in `--json`, a waiting mark on the app's card), and is sent straight away when the space answers, else by `p99 sync` or the sync process once the space answers again. A card filed while the space is out of reach takes a temporary key, `~<n>`, until it is sent; writes on `~<n>` wait behind it, and once it is sent they and the temporary key go to its real key. What waits exists nowhere else until it is sent, so keep this folder in your backup.
- `files/<space>/` keeps each attachment opened or attached once, so it opens again in the app and with `p99 download` while the space is out of reach. It holds up to 512 MB; past that the file opened longest ago goes first. Deleting the folder only means files are fetched again.

`p99 sync` sends what waits and refreshes the copies, `p99 queue` lists what waits and `p99 queue drop <n>` drops one; all take `--space <slug>` and `--json`, except that `drop` goes by number alone. After a waiting move is dropped, the next waiting move of that card starts where the dropped one would have. A write to a space with writes waiting sends those first. A write the Worker refuses, such as a move of a card that moved meanwhile, stays in the queue with the reason and the card as it is then, and isn't sent again. The Worker checks a card's lane before a move; a waiting move of a card someone moved earlier than you is sent from where the card is now, and one moved after you waits with the reason. A waiting mark set again by someone after yours waits the same way. A waiting edit of a title or details someone changed meanwhile goes in by time: when yours is newer it replaces theirs, when theirs is newer theirs stays; either way both texts are in the card's history and `p99 sync` says so. An assignment sent from the queue replaces what is there when it arrives. A comment, and a status change's note, is sent under one id however many tries it takes, so the card carries it once, even when the card has moved on since it arrived.

## The app's settings

The P99 app keeps its settings under `[window]` in the same file:

```toml
[window]
notifications = true
look = "auto"
font = "default"
code_font = "jetbrains-mono"
rail = "open"
waiting = "oldest"
```

`notifications` is on by default, `look` is `light`, `dark` or `auto`, the default, which follows the device, `font` is `default`, P99's own font, or `system`, the font the device uses, `code_font`, chosen apart from it, is `jetbrains-mono` or `system`, the device's fixed-width font, and `rail` is `open`, the default, or `folded`: whether the side panel of a wide window is folded to its icon strip, remembered on this machine and never synced. `waiting` is `oldest`, the default, or `newest`: which card comes first in Waiting on you, kept the same way. `go_with` is `claude`, the default, or `codex`: the agent you gave a go to last, whose Go comes first; the app writes it by itself. A config where nothing was changed has no `[window]` lines. `p99 settings notifications on|off`, `p99 settings look light|dark|auto`, `p99 settings font default|system`, `p99 settings code-font jetbrains-mono|system`, `p99 settings rail open|folded` and `p99 settings waiting oldest|newest` set them, each with `--json`. P99 has no sounds.

## Windows

Windows has no mode bits, so P99 can't ask a file whether others can read it. What it does instead:

- **Where the files live.** The config is `%APPDATA%\p99\config.toml`, inside your user profile folder. Windows gives that folder to you, the administrators and the system alone, and a file made inside it inherits that. P99 writes nothing there that is wider than the folder.
- **What P99 checks.** A config that holds a secret, and a `{ file = … }` secret, load only from inside your user profile folder (`%USERPROFILE%`). A file anywhere else is refused in one line, because P99 can't tell who can read it; move it under your profile folder, or use `env` or `command` for the secret. Nothing is checked or warned about on every run.
- **What P99 doesn't check.** P99 reads no access list. A profile folder someone has opened to other users, or a file in it whose inherited access was changed, isn't noticed. `p99 export` files are written without a mode and carry the access of the folder they go in.
- **Paths.** `~\` and `~/` both mean your profile folder. `P99_CONFIG`, `file:` and attachment paths take `C:\…` paths, with backslashes written as they are.
- **Commands.** A `command` secret runs with no shell, as on Linux and macOS. A program is found by its `.exe` name; a script such as `bw.cmd` needs its extension written out, and a name that isn't found says so.

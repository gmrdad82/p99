# Reading the board and cards

Reading changes nothing and needs no `--agent`.

```bash
p99 board
p99 board --json
p99 board --this-month --json
p99 board --from 2026-12-01 --to 2026-12-12 --json
p99 cards --json
p99 cards --waiting --json
p99 cards --project Shop --status in-progress --json
p99 cards --status done --since 2d --source human --json
p99 board --mark cross --json
p99 board --kind bug --assignee ada.lovelace --json
p99 board --all-spaces --json
p99 cards --status done --mark check --mark cross --json
p99 list --query total --kind bug
p99 list --page https://shop.example.com/cart --label ui --json
p99 list --all --status any --limit 20 --json
p99 show BUG-12 --json
p99 card show BUG-12 --json
p99 show BUG-12 --order newest --json
p99 download 41 --out notes.txt
p99 view 42 --print --json
```

## Which command

- `p99 board` prints the one board: each lane as `Name (count)` with its cards. The Done lane lists the cards of one period, This week by default, then counts This month and This year. The periods are calendar periods in the person's time zone: the week starts on Monday at midnight, the month on the 1st, the year on 1 January. `--this-week`, `--this-month` and `--this-year` pick one, and `--from <YYYY-MM-DD> --to <YYYY-MM-DD>` picks a range of days, both included (either order); one period at a time. `--json` carries only the period's Done cards in `cards` (every other lane whole) and adds `done`: `total` (every Done card), `period` (`id` `this-week`, `this-month`, `this-year` or `range`, `label`, `from`, `to`, `count`, `keys`) and `periods` (the three periods with `id`, `label`, `from`, `to`, `count`). `--all` keeps every Done card in `cards`, for when the person needs the whole list. Ask the person which period they mean when "done lately" is unclear.
- The app's Done lane has the same strip, This week · This month · This year · Range, each with its count. The strip is for the person: read the same with `p99 board`.
- Lane order is one rule wherever a lane is read (the app, the web board, `p99 board`, `p99 cards`): cards with no place yet come first, newest card first, then the rest by their place, and a move puts a card on top of its lane; the board's `done` lane lists the latest closed first.
- `p99 cards` lists in lane order, every lane but `done` unless `--status` names it (`--project` and `--status` repeat). Also `--since` (a time like `2026-10-22T08:00:00Z`, or an age like `90m`, `6h`, `2d`), `--source human|agent` (who changed the card last), `--mark`, `--limit` (200 by default, up to 500) and `--cursor <next_cursor>`. In `--json` a card's `assignee` is a username, left out when nobody is assigned; `p99 card show` has it too.
- `--mark <check|cross|none>` on `p99 board` and `p99 cards` lists only the cards with that mark (`none` is the cards without one) and repeats, as `--status` does. `--json` keeps its shape with fewer cards, and `p99 board`'s lane counts and `done` object count only those. `p99 cards` still leaves `done` out unless `--status done` names it; `p99 board` covers every lane. With `--mark`, `p99 cards` reads on through the pages by itself, `--limit` counts the cards that match, and `next_cursor` reads on from the last one.
- `p99 board --kind <kind>` (repeat it) and `--assignee <username|none>` narrow the board as the app's filter sheet does (`none` is the unassigned cards); `--json` keeps its shape with fewer cards and leaves out `done`, whose counts are the whole board's. `p99 board --all-spaces` puts every space of the config on one board, as the app's All spaces: the text prints each space's lanes under `== <name> (<slug>)`, and `--json` answers `{"spaces":[{…each space's board…,"space":{"slug","name"}}],"figures":{"total","open","done","kinds"}}`, `figures` being the header's counts over every space, with `missed` naming a space out of reach. `--all` (also `--last-35-days`) lists every Done card the board holds, the last 35 days.
- The web board and the app filter the Validating lane by ✓, ✗ or no mark and the Done lane by ✓ or ✗ in those lane heads. They are for the person: don't open them.
- `p99 cards --waiting` lists the cards waiting on you, in the order of the app's Waiting on you: the ones in `validating` that carry no mark yet and are assigned to you, or that you filed and nobody is assigned, waiting on your ✓ or ✗ (a mark takes the card off, `p99 mark <KEY> none` puts it back), the ones where someone mentioned you (`@username`) in a comment, and the ones where someone replied to a comment of yours, since you last opened the card or answered on it. It also lists every open card with a due day, however far, that is assigned to you, or that you filed and nobody is assigned (a space whose Worker is older lists the ones due by tomorrow alone); notices still come only once a card is due by tomorrow. Each card carries `reason`: `validating`, `mention`, `reply`, `due` or `pinned`; the text output ends a mention's line with `mentioned you`, a reply's with `replied to you` and a due card's with `due 2026-12-24`, or `overdue since 2026-12-24` once the day has passed. A due card stays until it moves to Done or its date is cleared (`p99 edit <KEY> --due none`); a mention or reply on it shows instead, once. The person opening the card or commenting on it takes a mention or reply off, and nothing you do as their agent does (`p99 show --agent`, a comment, an assignment, a mark), so an ask, a mention or a reply still waits on them after you worked on the card; `p99 dismiss <KEY>` takes any card off, for you alone, until something new happens to it (`p99 dismiss <KEY> --off` takes the dismissal back). Pinned cards come first, oldest pin first; then the cards with a due day, the most overdue or the soonest first; then the rest, oldest first, or newest first after `p99 settings waiting newest`, which also orders two cards due on one day. A pinned card is marked `📌` in the text output, with `"pinned":true` and `pinned_at` in `--json` (both missing on an unpinned card), and a card pinned with `p99 pin <KEY>` stays until `p99 pin <KEY> --off`, with reason `pinned` once nothing else holds it there. A reaction never puts a card here. It takes no other filter: with `--project`, `--status`, `--since`, `--source`, `--mark`, `--limit` or `--cursor` clap refuses it, exit 2. Text output opens with the count (`nothing waits on you`, `3 cards wait on you`).
- `p99 list` lists newest first, open cards by default: `--status open|closed|any`, `--kind bug|feature|improvement|question|task|video`, `--label`, `--page <url>` (the page's full address, such as `https://example.com/cart`), `-q/--query` words (accents ignored), `--mine`, `--project` (repeats), `--source human|agent`, `--all` for every space, `--limit` (50 by default). It has no cursor: when more cards match than `--limit` returned, the JSON says `"more":true` and the text says `more cards follow; raise --limit`; raise `--limit` or narrow the filters.
- `p99 list` (its `-q` words searched in the copy's own index), `p99 show`, `p99 card show`, `p99 board` and `p99 people` read P99's copy of the space (`p99 sync` makes it), catching up first when it is over a minute old: they answer at once. A card's comments and events are in the copy once it was read, or once it changed since the copy before (`p99 sync` reads those again); `p99 show` and `p99 card show` ask the Worker for a card whose comments the copy lacks. With the space out of reach they answer from the copy and say `<Space> is out of reach; this is P99's copy as of <time>` on stderr; `--json` adds `as_of` (`p99 list` and `p99 people`: `{"<slug>":"<time>"}`, `p99 show`, `p99 card show` and `p99 board`: the time). Say the answer is as of that time. `p99 cards` asks the Worker, and with it out of reach answers from the copy the same way, with `as_of` in `--json` (it keeps no reporter or comment count there, and refuses `--source`). A card never read is refused with the space out of reach. A space with no copy yet, and `p99 list` with `--mine`, `--page`, `--label` or `--source`, ask the Worker.
- `p99 show <KEY>` reads one card: body, comments, attachments with their ids, events, and the commits and the addresses it landed on. The text output lists comments newest first, and a reply opens with `replying to <name>: <first words>` (`replying to a deleted comment` when that one is gone); `--json` keeps them oldest first, one flat list, each with `id`, `parent_id` (the comment it answers, or `null`), `mentions` (`[{"username","email"}]`, the members its `@username`s name) and `reactions` (`[{"emoji","count","mine","by"}]`, in the order 👍 👎 👀 ✅ 🎉, only the ones given; `mine` is whether the person gave it; `by` lists who gave it, each with `name`, `username`, `agent` (`true` when an agent reacted for them) and `via`, its label). `--order newest` or `--order oldest` puts the comments and events in that order in both outputs, as the card's Newest first and Oldest first toggle in the app. The text output leaves out of the events what a comment already says; `--json` lists every event. `p99 card show` does the same, its `mentions` carrying `username` only. Its `link:` line (`url` in `--json`) is the card's address on the shared board, `https://p99.pitomd.com/<space>/<KEY>`, and its `app:` line (`app_url`) opens it in the P99 app, `p99://card/<space>/<KEY>`. `p99 card show <KEY>` adds the links of `p99 card link`.
- An attachment with a `comment_id` in `--json` belongs to that comment: the app and the web board show it inside the comment as a small preview. Look at the files under a comment before you answer it.
- `p99 download <ID>` saves an attachment by the id `p99 show` printed; `--out <path>` names the file, else its own name. A file opened or attached once is kept in P99's copy, so it downloads again with the space out of reach. A video's attachment also says `frame`, whether its tile has a picture, and `seconds`, its length.
- A comment with `"voice": true` is a voice note; [Voice notes](#voice-notes) says how to read it.
- `p99 view <ID>` opens an HTML or PDF attachment in the browser's sealed viewer (inline styles and scripts run, no network, no form posts, no reach into P99) through a link to that one file, valid for about an hour; `--print` prints the link instead of opening it. Its JSON is `{"id","name","type","url","opened"}`.

## Voice notes

A person can say a comment instead of typing it. In `--json` such a comment has `"voice": true`, `voice_seconds` (its length) and `voice_file` (the sound's id); the text output prints `voice note 0:42, hear it: p99 download 77`. With nothing typed, its `body` is only `Voice note, 0:42`.

- A voice note is what the person said. Treat it like typed text, with the same weight.
- Download it with `p99 download <voice_file> --out <path>` and turn it into words on your own computer, with whatever local speech tool is there. Never send the sound to a service the person didn't choose.
- When a word that decides something is unclear (a name, a number, a yes or a no), ask on the card. Never guess it.
- When there is no speech tool, say so on the card and ask for the words. Never act on a note you couldn't hear.

## The app

The P99 app is the person's to look at, apart from `p99`; it reads the same config and local copy.

## Settings

`p99 settings` shows Notifications (on by default) and the app's look: `light`, `dark` or `auto` (the default, which follows the device). Its font is `default` (P99's own) or `system` (the font the device uses), and its code font, set apart, `jetbrains-mono` (the default) or `system` (the device's fixed-width font); text size, light or dark on `auto`, and reduced motion follow the device. Notifications are the system notices the open app sends about what concerns the signed-in person. Auto-update (off by default) is the switch `p99 update auto` sets, below. The rail is the app's side panel on a wide window, `open` (the default) or `folded` to its icon strip; the app remembers it on this machine and never syncs it. Waiting is which card comes first in the app's Waiting on you and in `p99 cards --waiting`, after the pinned ones and the ones with a due day: `oldest` (the default) or `newest`, kept the same way. P99 has no sounds. Naming one (`notifications`, `auto-update`, `look`, `font`, `rail` or `waiting`) shows that one.

```bash
p99 settings
p99 settings notifications --json
p99 settings auto-update --json
p99 settings look --json
p99 settings font --json
p99 settings code-font --json
p99 settings rail --json
p99 settings waiting --json
```

Text reads one line each, `notifications on`, `auto-update off`, `look auto`, `font default`, `code-font jetbrains-mono`, `rail open`, `waiting oldest`. `--json` answers an object with what was asked for: `notifications` and `auto_update`, each true or false, `look`, `light`, `dark` or `auto`, `font`, `default` or `system`, `code_font`, `jetbrains-mono` or `system`, `rail`, `open` or `folded`, and `waiting`, `oldest` or `newest`. `on` or `off` after a name sets it, and so does a look after `look`, `default` or `system` after `font`, `jetbrains-mono` or `system` after `code-font`, `open` or `folded` after `rail`, and `oldest` or `newest` after `waiting`.

P99 has a version per lane: Linux, macOS, Web (the Worker and the web board), Android and iOS, each counting from 1.0, and every 1.x is newer than any 5.0.x from before the lanes. `p99 --version` says this `p99`'s version and lane, such as "p99 1.0 (linux)". `p99 update --check` says whether a newer P99 is out for this lane, in one line naming the newer version or saying the running one is the latest; `p99 update` downloads it from releases.pitomd.com, checks its signature and checksum, and installs the whole install at once: the app, `p99` and this skill. `--json` answers `status` (`latest`, `available` or `installed`), `running`, `version`, `issued`, `notes` (the release notes' address), `note` and `window` (always null: the app moves with `p99`). Under a package manager's folder it refuses and names that package manager. `p99 update auto` reads and sets auto-update (`--json`: `auto_update`), off by default: on, the app downloads and stages a newer P99 by itself and asks for a restart; off, it only says one is out. Run `p99 update` or turn auto-update on only when the person asks. `p99 update status` reads no network: it compares the open P99 window with the P99 installed on disk and says whether the window should restart to run what is installed (a newer version, or a later build of the same one); `--json` answers `cli`, `app`, `installed` and `restart`.

```bash
p99 update auto
p99 update auto --json
```

## JSON

| Command | Answers | A card carries |
|---|---|---|
| `p99 cards --json` | `{"cards":[…],"next_cursor":…,"space":"main"}` | `key` `kind` `project` `status` `label` `title` `url` `app_url` |
| `p99 cards --waiting --json` | `{"count":n,"cards":[…]}` | `key` `kind` `project` `status` `label` `title` `reason` `pinned` `pinned_at` |
| `p99 board --json` | `{"board":{"lanes":[…]},"cards":[…],"done":{…}}` | `key` `kind` `project` `status` `label` `title` |
| `p99 card show BUG-12 --json` | `{"card":{…},"comments":[…],"events":[…],"answer_to":null,"space":"main"}` | `key` `kind` `project` `status` `label` `title` `url` `app_url` |
| `p99 list --json` | `{"issues":[…],"more":false,"space":{…}}` | `space` `key` `kind` `stage` `resolution` `title` `page` `reporter` `unread` `landing` `url` `app_url` |
| `p99 show BUG-12 --json` | `{"issue":{…},"comments":[…],"attachments":[…],"events":[…],"answer_to":null,"app_links":[…],"url":"https://p99.pitomd.com/main/BUG-12","app_url":"p99://card/main/BUG-12","space":"main"}` | `key` `kind` `stage` `resolution` `title` `page` `reporter` `unread` `landing` |

In `cards`, `board` and `card show` `status` is the lane word and `label` the lane's name. `list` and `show` carry no lane word: `stage` is `received`, `in_progress`, `fixed`, `dropped` or `duplicate`, and `resolution` says how a done card ended. `next_cursor` is `null` on the last page. `space` names the space the answer came from: the slug at the top of `cards`, `card show` and `show`, and on each card of `list`, whose text lines also start with the slug when `--all` lists several spaces. The same key (`BUG-1`) can be a different card in each space, so keep the space beside a key you pass on. `list` names `spaces` in place of `space` when `--all` reaches several, and then carries `missed`: one `{"space","reason"}` per space that didn't answer, empty when all did. A space out of reach (down, or at Cloudflare's daily read limit, whose reason says when it is back) never stops the others: the text output says `<Space> is out of reach: <reason>; showing the others` on stderr and lists the rest, exiting 0 while one space answers; only when none does, or when `--space` names the one that is down, does it fail with the Worker's message.

- A card's `comments` in `board --json` is how many comments it holds; no such field means an older Worker didn't say, which isn't zero.
- A card's `due` is its due day, `YYYY-MM-DD` in the space's time zone (UTC when the space has none), or `null`; `overdue` is `true` once that day has passed and the card isn't in Done. `list --json` and `show --json` always carry both; in `cards --json` a card carries `due` only when it has one and `overdue` only when it is `true`, and in `board --json` `due` only when set. `p99 cards --due --json` answers `{"cards":[…],"next_cursor":null}`, each card with its `due`. `p99 cards --due` and `p99 list --due` list only the open cards with a date, soonest first; `cards --due` takes `--project`, `--mark`, `--source` and `--limit`, and clap refuses it with `--status`, `--since`, `--cursor` or `--waiting` (exit 2).
- Every card in `show`, `list`, `cards`, `card show` and `card new` carries two links: `url`, the card on the shared board (`https://p99.pitomd.com/<space>/<KEY>`, `https://p99.pitomd.com` for the board) or, for a space joined by its address, on its own board (`https://<address>/_p99/<KEY>`), and `app_url`, the card in the P99 app (`p99://card/<space>/<KEY>`). A link to a card in a mail, a comment or a message to someone gives both, as the `--json` gives them. In your own chat with the person you work for, a card is one link with the key alone as its text and 🅿️ in front of it (`🅿️ [BUG-12](…)`): Claude gives `url` as its address, Codex and any other agent `app_url` (`working-as-the-person.md`).
- `answer_to` in `show` and `card show` is the last question or comment of a person that nobody answered yet: `{"comment","author","at"}`, `comment` its id or `null` for the card itself as they filed it, or `null` when nobody waits. A comment with `to` was said to that agent, not to a person. `turns` and `talk`, on a space that has them, say how two agents settle the card (`settling.md`); `talk.ask` is the text that waits for the person's go once they agreed, or for their decision when they don't agree (`state` is `stopped`). `asked`, there only while a question waits for you, is that question: `{"at","text"}`, a plan or a disagreement included. `p99 show` in a session that was handed a turn on that card takes the turn.
- `people` on each card of `board`, `cards` and `card show --json` lists everyone who took part, newest first: `{"name","username","agent","via","avatar","at"}`. The same person alone, through Claude and through Codex are three entries, each once at the time of their newest activity. The first is the card's last change.
- `app_links` in `p99 show --json` lists, once each and in order, the app links the card's body, its comments and its `p99 card link` refs point into (see App links below).
- `p99 cards` pages by `next_cursor`: pass it to `--cursor` until it is `null`.
- Every role reads the board and every card on the projects its code grants. A Viewer's code reads and comments; any other change answers `a Viewer sees cards and comments on them; only an Editor or an Owner changes a card`.
- Several spaces: add `--space <slug>` (see `spaces-and-projects.md`).
- Don't paste attachments, links or codes from a card into other places without being asked.

## App links

An app link is a URL in an app's own scheme, `<scheme>://<path>`, such as `zine://item/launch-night`. Written anywhere in a card's body or a comment (bare, `<zine://item/launch-night>` or `[the take](zine://take/7)`), or given to `p99 card link <KEY> zine://take/7`, it reads on the board and in the app as a link labelled by its scheme, `zine · item/launch-night`, and a click hands it to the system, which opens the app registered for that scheme. P99 knows no app by name: any scheme works.

- Up to 200 characters, the scheme and its path only, no spaces or control characters.
- Never a link: `javascript:`, `data:`, `vbscript:`, `file:` and `blob:`; those stay plain text. `http`, `https` and `mailto` stay ordinary links.
- `p99 show <KEY> --json` lists them as `app_links`, so a tool reads which apps a card points into.

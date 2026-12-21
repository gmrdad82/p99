# Working as the person

An agent uses the same commands the person does and signs with the same space key. Mark every write so it shows as the person's name marked as Claude's work: the Claude Code logo in the app, the web board and HTML mail, the spark ✻ (`Ada Lovelace ✻`) in the CLI, plain-text mail, Slack and Discord.

```bash
p99 card comment BUG-12 "Found it: the cart reads the total once." --agent
p99 card comment BUG-12 "Reproduced on the second item." --agent=reviewer
```

`--agent=<label>` (the `=` is needed) adds a label that `p99 show` displays, `Ada Lovelace ✻ (reviewer)`. `P99_AGENT=1` marks every command of a shell, `P99_AGENT=<label>` marks with a label, `P99_AGENT=0` turns a configured mark off, and `--agent=<label>` beats `P99_AGENT`. Never turn the mark off to look like the person.

## Work a card

Only the card the person named, and only when asked. The lanes follow the work:

```bash
p99 card status BUG-12 in-progress --agent
p99 card link BUG-12 3f2a9c1 --note "the fix" --agent
p99 card status BUG-12 done --agent
```

- `in-progress` when you start, and while you wait for anyone's answer; `validating` when the work is built and being checked (tests, staging, a look); back to `in-progress` when the check fails; `releasing` during the deploy; `done` when it is shipped: it closes the card as fixed, and you move it there yourself.
- A card's mark is `check`, `cross` or none, and lives only in `validating` and `done`: `p99 mark BUG-12 check --agent` sets it, `p99 mark BUG-12 none --agent` clears it. A check needs no note (`--note` still adds one); a cross needs `--note` saying why; the card names who set it (`mark_by` in `--json`). A mark leaves when the card changes lane, except into `done`, where it stays; a card reaches `done` with or without a mark, and one dropped or a duplicate gets a cross. Editors and Owners only; the history records each change.
- `p99 card status BUG-12 done --mark cross --note "Iceboxed: out of scope" --agent` closes it with a cross in one write; `--mark` goes with `validating` or `done`, and `--mark cross` needs `--note`.
- A crossed card does not move on (to a later lane, or closed) until a comment says why: pass `--note` with `p99 card status`, or comment first.
- `p99 card status BUG-12 BUG-13 BUG-14 planned --agent` moves several cards together in one write, wherever each one is, on top of the lane in the order given. With `--json` it answers one list, an entry per key: `{"key","label","title","order"}` when it moved, `{"key","error"}` when not; it exits 1 naming each card not moved, and the others stay moved.
- `p99 card move` takes several keys and moves each in turn, and so does `p99 card status` with `--note`, `--mark`, `abandoned` or `duplicate`: `p99 card status BUG-12 BUG-13 done --note "Shipped in 3.1" --agent`. With `--json`, several keys answer one list.
- `p99 card status BUG-12 abandoned --agent` closes it unfixed; `p99 card status BUG-14 duplicate --duplicate-of BUG-12 --agent` closes it as a repeat.
- `p99 card move BUG-15 --to in-progress --before BUG-12 --agent` places a card in a lane (`--before` or `--after` a card; priority is the place in the lane). `p99 card status` puts it at the top.
- `p99 card link <KEY> <REF>` ties a card to a request id, a commit, a tag, a URL or an app link (`zine://take/7`, see `reading.md`), with `--note`; both up to 200 characters.
- Name cards in commit messages with `Fixes: BUG-12` or `Refs: BUG-14` trailers. `p99 announce <host>` is what tells P99 a build carried them, and runs from the person's build: only when asked.

## What the person says

```bash
p99 card comment BUG-12 "Fixed in the next build." --agent                 # "answer BUG-12 with …"
p99 card comment BUG-12 "Checked with the team." --internal --agent       # "note it for the team, mailing no one"
p99 card comment BUG-12 "Yes, on Firefox too." --reply 812 --agent         # "answer Grace's comment"
p99 card comment BUG-12 "@ada.lovelace can you check the export?" --agent  # "ask Ada on BUG-12"
p99 react BUG-12 812 👍 --agent                                            # "thank Grace for that comment"
p99 dismiss BUG-12 --agent                                                 # "that reply needs nothing from me"
p99 pin BUG-12 --agent                                                     # "keep that one at the top of my waiting list"
p99 card status BUG-12 validating --note "Built; check the export" --agent  # "move BUG-12 to validating"
p99 mark BUG-12 check --note "Export checked" --agent                      # "it passed"
p99 card status BUG-14 duplicate --duplicate-of BUG-12 --agent             # "it repeats BUG-12"
p99 card new --project Shop --title "Checkout hangs on the coupon step" --kind bug --body "The page stalls after Apply." --agent  # "file a card for this"
p99 edit BUG-12 --title "The total stays at zero" --agent                  # "retitle it"
p99 assign BUG-12 me --agent                                               # "give it to me"
p99 edit BUG-12 --due fri --agent                                          # "BUG-12 is due Friday"
```

- A link to a card for a person (a mail, a comment, a message) gives both, `url` and `app_url` from the card's `--json` (the shared board `https://p99.pitomd.com/<space>/<KEY>`, or the space's own board for a space joined by its address, and the app's `p99://card/<space>/<KEY>`).
- `p99 card new` needs `--title` and `--project <name>`; it starts in `new`, and `--kind` is `feature` when left out. A card filed with `--agent` starts assigned to the person the agent acts for; one the person files without `--agent` starts unassigned. `--page <url>` says which page it is about, by its full address (`https://example.com/checkout`), `--attach <file>` adds a file (repeat it; any type, up to 20 MB each and 30 on a card; pictures, clips and audio show in place, HTML and PDFs open in the sealed viewer, and everything else, SVG, fonts, archives and code included, is only ever downloaded, so attach it as it is, no zip), and `--body -` reads the details from standard input. A body cites one of the card's own files as `p99:<id>` (`![shot](p99:42)`, `<video src="p99:43"></video>`, `[review](p99:44)`): it shows in place on the web, never expires, and never pastes a short-lived media address.
- `p99 card comment` takes `--internal` (Editors and Owners), `--attach <file>` and `--reply <comment-id>` (the `id` from `p99 show --json`), which answers that comment: the reply sits in the card's one list of comments with a quote of the one it answers, and a reply to an internal comment is internal too. A reply answers a comment on the same card; any other id is refused (`parent must name a comment on this card`). Write `@username` to mention a member: the card then waits on them (`p99 cards --waiting`, reason `mention`) until they open it or answer; a mention mails no one beyond what a comment already mails. A comment is mailed to the people on the card: keep it short, plain and true, never a key, a code, a link with a code or a stack trace with secrets. `-` reads the text from standard input, and so do `--note -` and `p99 edit --text -`.
- To acknowledge a comment, react 👍 (`p99 react <KEY> <comment-id> 👍 --agent`) rather than posting a comment that says thanks or ok.
- `p99 react <KEY> <comment-id> <emoji>` gives a comment one of five reactions: 👍 agree, 👎 disagree, 👀 looking, ✅ done, 🎉 nice; the word works in place of the emoji (`p99 react BUG-12 812 done`), and anything else is refused before it is sent. Each person gives each reaction once per comment (the person and their agent are one person); `--off` takes it back. `--json` answers `{"key","comment","emoji","on","reactions"}`, `reactions` being that comment's counts, each `{"emoji","count","mine"}`. A reaction never puts the card on anyone's waiting list and writes nothing to its history; the comment's author is told, and nobody is told of their own reaction.
- `p99 edit <KEY> --due <day>` sets the day a card is due: `2026-12-24`, `today`, `tomorrow` or a weekday (`fri`, `friday`: the next one, today included), read in the space's time zone; `--due none` clears it. A day only, never a time. From the day before, the card waits on its assignee, or on its filer when nobody is assigned (`p99 cards --waiting`, reason `due`), and the app tells them; past the day it stays there, overdue, until it moves to Done or the date is cleared. Editors and Owners set it; the card's history keeps each change. It goes through the outbox like any write: when the space does not answer it waits, `due` resolved to its day (`"kind":"due"`, `"due":"2026-12-24"`, or `null` to clear), and shows on the card in P99's copy at once. The text output says `BUG-12 due 2026-12-24` or `BUG-12 has no due date`; `--json` answers the card with `due` and `overdue`. Any other day is refused before it is sent (`due must be a day like 2026-12-24, today, tomorrow, a weekday such as fri, or none`).
- A reply to one of the person's comments puts the card on their waiting list (`p99 cards --waiting`, reason `reply`), as a mention does. `p99 dismiss <KEY>` (seen) takes any card off their list, whatever it waits for (a mention, a reply, an ask, Validating or a due day), without telling anyone and writes nothing to its history; it is theirs alone, so a Validating card still waits on everyone else. `--json` answers `{"key","dismissed","reason"}`, `dismissed` being `false` when the card did not wait on them. `p99 dismiss <KEY> --off` takes it back; `--json` answers `{"key","dismissed":false,"restored","reason"}`, `restored` being `false` when nothing of theirs was dismissed there. The card waits again on its own when something new happens to it: a new mention, reply or ask, a move to another lane and back, or a changed due day. Dismiss only when the person says the card needs nothing from them.
- `p99 pin <KEY>` pins a card at the top of the person's waiting list, any card and any number of them, oldest pin first; it stays there until `p99 pin <KEY> --off`, even once the reason it waited is gone. A pin is the person's own: nobody is told, nothing goes to the card's history, no mail or event. A pin wins over a dismissal: a dismissed card that is pinned stays, as pinned, and unpinning it leaves it dismissed. `--json` answers `{"key","pinned":true,"pinned_at"}`, or `{"key","pinned":false,"unpinned"}` with `--off`, `unpinned` being `false` when it was not pinned. A space whose Worker is older says it needs its Worker updated (`p99 deploy`). Pin only when the person asks.
- `p99 edit` changes a title or details (`--title`, `--text`, `--text-file <path>`), what the card is (`--kind bug|feature|improvement|question|task|video`: its key takes the kind's letters, and the old key still finds it) or files the card under another project (`--project`); the history keeps both texts and no one is mailed.
- `p99 assign <KEY> --none` leaves a card unassigned.
- Several cards at once, as the app's select bar does: `p99 mark BUG-12 BUG-13 check`, `p99 assign BUG-12 BUG-13 @ada.lovelace` (`--none` leaves them all unassigned), `p99 edit BUG-12 BUG-13 --due fri` or `--kind task`; every key is checked before anything is written, the text output says one line per card and `--json` answers a list of the cards, one per key, as `p99 card status` does with several. `--title`, `--text` and `--project` change one card at a time.
- `p99 card attach <KEY> <file>...` attaches files to a card with no comment, as the app's paperclip does (Editors and Owners); `--json` answers `{"key","space","attachments"}`, and a file the space can't take yet waits in the outbox (`"waiting"`).
- `p99 merge` and `p99 delete` only when the person names the cards.
- `p99 merge --into <KEY> <KEYS>...` folds duplicates into one card; `p99 merge --off <KEYS>...` takes cards out again, as the web's Not a duplicate (`<KEY> is no longer a duplicate`; `--json` is the card, an array for several). A card closed as a duplicate is refused until it is back in a lane: `p99 card status <KEY> new` first.
- After a write, run `p99 show <KEY> --json` and report what it now says.

## Reporting, deleting a comment and blocking

These are the person's own safety tools, the same as the app's Report, Delete comment and Block. Run each only when the person asks for that very thing, on the card, comment or person they name.

- `p99 report BUG-12 --reason spam` flags a card to the space's Owners; `p99 report BUG-12 --comment 103 --reason abuse --note "Third time this week"` flags one comment (its `id` from `p99 show --json`). `--reason` is `spam`, `abuse` or `other`; `--note` is optional, up to 500 characters. Anyone who can see the card may report it. Only the Owners see who reported it; the person reported is never told. The same person reporting the same card or comment again while it is open gets the same report back. `--json` answers `{"space","report","said"}`: `said` is the thanks to pass on, and `report` is `{"id","space","key","title","comment","excerpt","author","reason","note","at","state","by"}` (`author` and `by` each `{"username","name"}`, `state` `open`, `dismissed` or `removed`). At most 20 a day per person (`today's limit of reports is reached`).
- `p99 reports` lists the space's open reports, newest first, for an Owner (anyone else is refused); `p99 reports --all` adds the 50 most recent closed ones after them. `--json` answers `{"space","reports"}`. `p99 reports dismiss 3` closes one without changing anything else (`--json`: `{"space","report"}`). Act on a report only on the Owner's word.
- `p99 delete BUG-12 --comment 103` deletes one comment for everyone, with its reactions and files, for an Owner; replies to it stay, and the open reports on it close as `removed`. It asks for the comment id typed back, or `--yes` with no terminal: never add `--yes` yourself. `--json` answers `{"key","comment","files","reports"}`.
- `p99 block lena.b` blocks a person in every space of the person's that holds them (`--space` limits it to one): their cards leave the person's board, waiting list and search in the app, their comments fold to one quiet line, and their mentions and replies stop notifying the person. Nobody else's view changes, and the blocked person is never told. `p99 unblock lena.b` takes it back; `p99 blocked` lists who is blocked, with the spaces each is blocked in. `p99 block` and `p99 unblock` answer `{"username","name","spaces","at"}` with `--json`, and `p99 blocked --json` answers `{"blocked"}`, a list of the same. Blocking yourself is refused (`You can't block yourself.`), and so is a username none of the spaces hold (`No one called nobody is in your spaces.`).

## A card from a screenshot

People often hand over only a picture: "make a card from this" with a screenshot, and few words or none. Never file the picture alone. A card that is only an image is unreadable in a list, can't be searched and leaves the next person guessing. Look at the image yourself and write the card:

1. **Read the screenshot.** Note which screen or page it is, what it shows, any error message or toast (quote its text exactly, in its own language, with an English gloss if it isn't English), the data involved, and anything circled or pointed at.
2. **Write the title** as one line saying what's wrong or what's wanted ("Adding a user to a client fails with 'The user could not be added'"), never "screenshot" or "bug".
3. **Write the details** in a few lines: what the screenshot shows, what the problem or request appears to be, and what to check or try. Add what the person said in their own words. Say only what the image and the person show; mark a guess as a guess.
4. **Pick the kind** from what it shows: `bug` for something broken, `feature` or `improvement` for a request, `question` when it asks something, `video` for a video to make.
5. **Attach the screenshot** with `--attach <file>`, and show it in the details as `![screenshot](p99:<id>)` when the card has it. Then file it, as the person, with `--agent`:

```
p99 card new --project Shop --kind bug --title "Adding a user to a client fails with 'The user could not be added'" --body - --attach ./shot.png --agent
```

6. **Keep secrets out.** If the screenshot shows a password, a token, a key or someone's private details, don't copy them into the text, and tell the person before attaching it, so they can crop it first.

The same goes for a card someone already filed as only a picture. Read its file with `p99 show <KEY>` and `p99 download <ID>`, look at it, and add the details with `p99 edit <KEY> --text -` (no one is mailed), starting with "Described from the attached screenshot:".

## When a space is out of reach

Every write goes into P99's outbox first and shows in its copy at once, marked as sending (`(sending)` in `p99 list`, `"sending": true` in `--json`); it is sent straight away when the space answers. `p99 card new` (without `--page`), `p99 card move`, `p99 card status` (to a lane, `--note` included), `p99 card comment`, `p99 edit` (`--due` included), `p99 assign` and `p99 mark` wait in the outbox when the space does not answer or answers with a server error (5xx, such as Cloudflare's daily read limit). They exit 0, print the space's own message and say `queued, not sent yet`; with `--json` they answer `{"queued":true,"write":{…},"why":"…"}` in place of their usual document, so look for `queued` before reporting a write as done. Each `--attach` file waits behind its card or comment as its own write (`"kind":"attach"`), listed in `attachments` of that answer, and goes to the card's real key and under its comment once sent. When the card or comment was sent but a file could not be, the usual document carries the files that wait in `waiting`. A refusal (4xx) still fails at once. Do not run the command again: that queues it twice. A card filed while the space is out of reach has a temporary key, `~<n>` (`write.key`), until it is sent: `p99 list` shows it, and a comment, move, mark, assignment or edit on `~<n>` waits behind it and goes to its real key once it is filed; after it, `p99 sync` prints `the card filed as ~<n> is <KEY>` (`renamed` in `--json`, each `{"n","temp","key"}`) and `~<n>` keeps meaning that card.

```bash
p99 queue
p99 queue --json
p99 sync --space main --json
```

- `p99 sync` sends each space's waiting writes in order, then catches P99's copy of its board, cards and people up from where it last read, and reads again the comments and events of each card that changed since (`threads` in `--json` counts them; `file` is the copy's database). `--space <slug>` does one space. It exits 1 when a space did not answer. A new write to a space that answers again sends what waits for it first.
- A waiting edit carries `seen_title` and `seen_body`, the text it was written over. When someone changed that text meanwhile, the newer of the two stays, both end up in the card's history, and `p99 sync` says which (`notices` in `--json`): tell the person.
- `p99 queue` lists what waits, each with its number. A write the Worker refused stays there with `refused` (why) and `now` (the card's lane, title and assignee), and is never sent again: tell the person, read the card, and only on their word make the write again and `p99 queue drop <n>` the old one. Dropping a waiting move makes the next waiting move of that card start where the dropped one would have.
- A move can be queued only for a card in P99's copy, which `p99 sync` makes. P99's own moves keep the card's lane in that copy current between syncs, so a move queued after one starts where it left the card; a card someone else moved after the move was made is refused as `moved to <lane> meanwhile`, and one moved before it is moved from where it is now. A mark someone set again after yours is refused the same way. Closing as `abandoned` or `duplicate` and a new card with `--page` are not queued: they fail while the space is out of reach. So do the commands only the space can do (invites, codes, `p99 people rename`, hosts, `p99 view`, `announce`, `import`, `merge`, `feed`, `delete`, backups, labels, hooks, `github`): they say `<command> needs the space itself, so run it again once it answers`.

## The person's profile

- `p99 profile` shows the person's name, username and picture, read from the shared sign-in when signed in, else from the first of their spaces that answers (a space that is down, resting for the day or on an older P99 is skipped, with a `skipped …` line on standard error); `--json` reads it, `space` naming where it came from (`shared` for the shared sign-in). `--space` asks that space only.
- Only when the person asks: `p99 profile --name "Ada Lovelace" --username ada.lovelace --picture ada.png` sets any of them (the picture a PNG, JPEG or WebP of at most 256 KB), and `p99 profile --no-picture` removes the picture, so P99 shows their marble again. `--json` also gives `space_colours`, each space's colour slot as the app and the web board draw it. Where the spaces share a profile store, the change reaches every space the person's e-mail is a member of, and a username taken by another e-mail is refused.
- `p99 profile` also shows how the person's spaces and projects are sorted. Only when the person asks: `p99 profile --sort-spaces smart --sort-projects manual` sets either, to `smart` (active in the last 14 days first, newest first; the forgotten ones, with no activity in 14 days whether or not they hold open cards, folded under one Forgotten chip, by open cards, most first) or `manual` (their own order); `--json` reads them back as `smart` or `manual`, and `--space-order main,shop` sets their own order of spaces by slug. It follows them to the shared board, every space's page and the app.
- Only when the person asks, after saying it can't be undone: `p99 profile delete --yes` deletes their profile from the shared sign-in (`--json`: `{"email","deleted"}`). It needs `p99 signin` first and removes their name, username, picture, preferences and seats from the shared profile store, ends every sign-in they have there and drops each space's copy of their picture; their codes, cards and comments stay in each space. No space claims the profile again until the person signs in at the shared board or sets their profile in a space. Without `--yes` it refuses and changes nothing.
- Every card, comment, status move and event shows the person's profile name, older ones included; the config's `name` shows only until a profile name is set.

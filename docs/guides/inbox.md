---
title: Work your cards
description: Read, answer, assign and close cards in the P99 app, on the P99 page or with the CLI, and read them as JSON in scripts.
sidebar:
  order: 4
---

Every card people file lands in its space, and you see them all, across the projects your code reaches. Work it in the P99 app, on the P99 page, or one command at a time from the CLI.

## Cards

A card is a `bug`, `feature` (an idea), `improvement`, `question`, `task` or `video` (tasks and videos are filed by Editors and Owners). Its key is three letters and a number, `BUG-12`, `FTR-7`, `IMP-5`, `ASK-10`, `TSK-6`, `VID-3`, over one numbering per space: any of these prefixes with the right number, or the bare number, names the same card, so `12`, `bug-12` and `BUG-12` all work.

A card carries one **label**, its state: the lanes of the space's one board, `New`, `Planned`, `In progress`, `Validating`, `Releasing` and `Done`, each renameable. A card in Validating or Done may also carry a mark, a check or a cross, which Editors and Owners set; a cross comes with a comment saying why, a check needs none. A new card gets New, and Done **closes** it; a closed card says how it ended: `fixed`, `abandoned` (dropped) or `duplicate` (of another card). The panel also words each card's stage: Received while the card is in New, In progress in any other open lane, then Fixed, Dropped or Duplicate. Every change is recorded as an event, and the person who filed it is mailed about replies and about the card closing or reopening when mail is on; other lane changes mail no one.

## The one board

Each space has one board. Its six lanes are the labels above, and it shows every card the person's code reaches, whatever their role; a code scoped to some projects sees only theirs. The order within a lane is the space's one priority, the top mattering most, and every Editor and Owner moves cards between lanes and within one; a Viewer sees the board and moves nothing. On the web board a card is dragged within its lane, onto another lane or onto a lane's heading (on a phone, a short press lifts it, a swipe slides between lanes, and a card held at the screen's side slides to the next lane after a moment), and the first time an Editor or Owner points at a card a tip says so; a long press on a card (or a firm press where the screen feels pressure) selects it instead, a tap or click then adds cards from any lane or takes them out, and dragging any selected card drops them all on one lane, on top in the order picked; Esc or a tap on empty board space clears the selection; an open card moves through Move to under Manage, links and edit, its Assignee field at the top is the control that changes who is on it, and Manage, links and edit sits open under the details on a large screen.

```sh
p99 board
p99 board --project Catalog --project Paper
p99 card move BUG-12 --to in-progress
p99 card move BUG-12 --to "In progress" --after BUG-9
p99 labels
p99 labels rename validating "Checking"
```

`p99 board` prints each lane as `Name (count)` with its cards below, each with its project; `--project` repeats and keeps those projects' cards and `--mark check`, `cross` or `none` (it repeats) the cards with that mark or without one. `--to` takes a lane's word (`new`, `planned`, `in-progress`, `validating`, `releasing`, `done`) or its name, in any case; `--before` or `--after` also places the card beside another in that lane. `p99 labels` lists the six lanes with their words, and `p99 labels rename` renames one, by its name or its word, for everyone; the word stays.

## The app and the P99 page

The P99 app (Linux, macOS, iPhone, iPad and Android) shows the boards of the spaces in your config, each alone or all on one board; the P99 page (`p99 app` prints its address) is the same board in a browser. `p99` alone prints every command, one line each, and exits 0.

Every board follows changes as they happen, with no reload: the board on the P99 page and the app. A dot in its header says whether it follows changes: green with "Live" while changes show up the moment they happen, yellow-orange with "Connecting…" while it first connects and "Reconnecting…" while it tries again after losing the link, and red with "Offline" when the space is out of reach. Hovering the word explains it in the app's own rounded tip. It reconnects by itself, waiting longer between tries, and reads the board again once it is back, so nothing missed meanwhile stays missing. The P99 page's board follows everything your code reaches.

Each card is its own rounded block: its left edge is coloured by its kind, its first row holds its key, project and due day, and its people sit on one row of equal avatars. On the board of all spaces, a card's outline is its space's colour; a space has one name and colour on every device, and Settings drags your spaces into the order every list uses.

On a wide window (the desktop app, an iPad or Android tablet held wide, and the P99 page 1200 pixels wide or more) the sidebar folds to the icon rail and opens again: the sidebar-and-arrow button beside the space switcher folds it, the same button at the top of the icon rail opens it, and `[` does both. The board slides into the room it leaves. The icon rail offers everything the sidebar does, the space switcher, Waiting on you with its count, All projects, each project by its initials, New project, Forgotten, Archived and your settings, and hovering any of them names it. The app remembers the fold on that machine (`p99 settings rail`) and the P99 page in that browser; neither syncs it. Narrower windows and phones are as before.

On the board of all spaces the project list (the sidebar, the icon rail and the project sheet or picker) lists each space's projects under that space's name, All projects counts the open cards of every space, and Forgotten and Archived gather those of every space, each naming its space. Picking a project in the app opens it in its own space; on the P99 page the board stays on all spaces. There each project is a toggle, in one space too: up to three at the same time, from any of the spaces in view, are shown together, a second click takes one off, and All projects clears the choice. The address keeps the choice, with `project` once for each.

By touch and mouse, in the app and on the P99 page:

- swipe sideways to slide between lanes on a phone;
- press and hold a card to lift it, then drag it to sort it in its lane or move it to another, onto a lane's tab, or to the edge of the screen to reach the next lane;
- a long press picks a card; tap others to pick several, and drag them together.

### Waiting on you

The Waiting list holds the cards that wait on you: a mention, a reply to your comment, a card in Validating that is assigned to you and carries no ✓ or ✗ yet (one assigned to nobody waits on whoever filed it), a reader's ask, and every open card with a due day that is assigned to you, or that you filed and nobody is assigned, however far the day is. A notice about a due day still comes only the day before and on the day. A mark answers a card in Validating, so it leaves the list; clear the mark and it waits again. A marked card still waits for a mention, a reply, a due day or an ask of its own, and a pinned one stays.

They are the board's own cards, each as tall as what it holds, in as many columns as fit (one on a phone held upright). Each next card goes to the column that is shortest at that point, the leftmost on a tie, and search lays its cards the same way. The up and down keys walk a column, left and right go to the nearest card of the next one, and `j` and `k` go through the cards in order. Pinned cards come first, the oldest pin first; then the cards with a due day, the soonest or most overdue first; the rest follow by when each began to wait, or by its last change when that isn't known, the oldest first. **Newest first** and **Oldest first** above the cards turn the rest round, and two cards due the same day, remembered apart from the order of a card's comments: by the browser on the web, and on that machine in the app (`p99 settings waiting`). The foot of each card says why it waits, and its buttons act without opening the card:

- **✓** on a card in Validating marks it as worked, at once, and the card leaves the list. Undo clears the mark and brings it back.
- **✗** on a card in Validating asks why, then sets the cross with that comment, and the card leaves the list. Undo clears the cross and brings the card back; the comment stays.
- **Drop…** on a card in Validating asks why, then moves it to Done with a cross and that reason. On the other cards it is in the ⋯ menu.
- **Seen**, the eye on the other cards and in the ⋯ menu of a card in Validating, takes the card off your list, with Undo. A pinned card has Unpin in the eye's place.

A Viewer sees no ✓, ✗ or Drop, and has Seen on every card. Press a reader's question to read it whole; it is answered in that agent's session. A plan two agents agreed on, or a talk of theirs that stopped without one, has **Go with Claude**, **Go with Codex** and **No** at the foot of its card, there and on the opened card: the one you pick builds it, and the other is told to build nothing. The one you picked last comes first. With one agent on it there is one **Go**. No opens the plan with room for a note. The arrow keys move between cards in both directions, and Enter opens one.

When you told your agents to [settle a card](agents.md#tell-an-agent-to-answer-or-to-settle-a-card), it comes here once, for your go or your no: when both accepted one plan, or when they stopped with two positions. What they say to each other before that brings nothing here.

Two marks are yours alone:

- **Seen** takes a card off your list without telling anyone: swipe it right (with Undo), press the eye, use its key in the app (`e`), or `p99 dismiss <KEY>` (`--off` takes it back).
- **Pin** keeps a card at the top of your list until you unpin it, even once the reason it waited is gone: swipe it left, use the card's ⋯ menu on the web board or its button or key in the app, or `p99 pin <KEY>` (`--off` unpins).

## The CLI

The same work, one command at a time:

```sh
p99 list example.com
p99 list --all --status any --kind bug
p99 list --mine -q checkout
p99 show BUG-12
p99 card comment BUG-12 "Fixed on dev, can you check?"
p99 card comment BUG-12 "The cart caches the total." --internal
p99 card status BUG-12 done
p99 card status BUG-14 abandoned
p99 card status BUG-13 duplicate --duplicate-of BUG-12
p99 merge BUG-14 BUG-15 --into BUG-12
p99 assign BUG-12 @grace.hopper
p99 assign BUG-12 me
p99 assign BUG-12 --none
p99 list --all --label "In progress"
p99 cards --waiting
p99 mark BUG-12 check
p99 edit BUG-12 --title "The total doesn't update after removing a line"
p99 card link BUG-12 https://example.com/pull/12
p99 card new --project Catalog --kind task --title "Move product images to the new bucket"
p99 download 41 -o receipt.png
p99 view 42
p99 delete BUG-16
```

`p99 card status BUG-12 done` is `p99 card move BUG-12 --to done`; `abandoned` and `duplicate` close a card that way too. `p99 card new` files a card in a project with `--project` (`--page` names the full address of the page it is about, and without it the card is on no page), with `--kind`, `--title`, `--body` and `--attach`.

`p99 list` takes `--project <name>` (repeatable); without it it lists every project of the space, and `--all` every space in the config. `--status` is `open` (the default), `closed` or `any`, `--label` keeps one label, and `--limit` caps the lines at 50 unless you raise it. Its lines read:

```text
*BUG-11   New         shop.example.com The total doesn't update after removing a line  [4 comments]
 TSK-6   In progress shop.example.com Move product images to the new bucket  -> ada@example.com
 BUG-8    In progress dev.example.com Search box loses focus on mobile  -> ada@example.com  [3 comments]  fixed on a branch
 IMP-5    In progress shop.example.com Show delivery dates on product pages  -> ada@example.com  landed: dev.example.com
```

Everyone is a username on the space, made from their name when they get a code (`Grace Hopper` is `@grace.hopper`); each person changes only their own ([usernames](../reference/formats.md#usernames)), and an agent acting for them shows as their name with that agent's mark, never a username of its own. `p99 assign` takes a username, with or without the `@`, or `me`; the assignee must hold a code for the card's site or be an Owner.

A `*` before the key marks it unread. `p99 show` prints the card, the commits that named it, its files with the ids `p99 download` and `p99 view` take (`p99 view` opens an HTML page or PDF in the browser's sealed viewer, `--print` prints its link instead), its comments (internal ones marked) and its events. `p99 delete` removes a card for good, with its comments, internal notes, history and every file, after you type its key back; `--yes` skips the question for scripts and agents, and without a terminal it is required. Cards merged into it reopen in New, and GitHub keeps its own issue. In the panel, an Owner finds **Delete** with the card's key at the bottom of a card, under Manage: type the key back, then hold the button until it fills, or press Enter. Manage picks the assignee from the people who hold a code for the site, each shown as @username with a disc drawn from it, never an e-mail; the card it duplicates from the site's cards by key or words, and labels from the space's, with a new one made from what you type. The [API reference](../reference/formats.md#deleting-a-card) says what goes and when. A comment or a file body of `-` is read from standard input, and `--attach <file>` adds files to `p99 card new` and `p99 card comment`: files of any type, up to 20 MiB each and 30 on a card.

## JSON for scripts

Every command takes `--json` and then prints one JSON document on standard output: `p99 list --json` prints `{"issues":[…]}` with each card's summary, and `p99 show --json` the whole thread, `{"issue","comments","attachments","events"}`. The objects are the Worker's own, described field by field in [the API reference](../reference/formats.md#cards); the names `issues` and `issue` stay as they are:

```sh
p99 list --all --json | jq -r '.issues[] | select(.unread) | .key'
```

## Next

- [Let agents work your cards](agents.md): the same commands, marked as an agent's.
- [Announce builds and landings](announce.md): show on each card where its fix is.

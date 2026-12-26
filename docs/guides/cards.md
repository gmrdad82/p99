---
title: Keep a plan as cards
description: File cards in projects, move them through the six lanes of the one board and link them to requests and commits, from the CLI, as a person or an agent.
sidebar:
  order: 10
---

Everything people file is a card: from New card in the app or on the web board, or with `p99 card new` from the terminal or an agent. You and your agents file cards in a project, move them through the six lanes of the space's one board, and link them to what moved them: a request id, a commit, a tag or a URL. Everyone with a code sees the cards of the projects it grants, on the board and in the panel; a Viewer reads and comments, and the changes below need an Editor or an Owner.

## Markdown and HTML

In the app and on the web board, a card's body and its comments read as Markdown and HTML, mixed as you like: headings, bold, italic, underline and strike, inline code and code blocks, quotes, bullet and numbered lists, links, tables and pictures. Anything else in the HTML is dropped and its words kept, and nothing in it runs: no scripts, styles, frames, forms or event handlers. Links go only to `http`, `https` and `mailto` addresses and open in a new tab; a picture, a clip or a sound shows when it is a file of the card, and one on another site is a link that names the site, so opening a card never tells that site anything. A link that an agent wrote shows where it goes after its words: the site, the people an e-mail link writes to, or the address of a link that opens an app. A numbered list keeps the numbers typed; one that repeats a number counts on from it. The text is stored exactly as written.

The P99 app reads the Markdown the same way. `p99 show` and `--json` output keep the text as written.

## The lanes

Each space has one board, and its lanes are the only statuses. Their words are fixed, by position:

| Word | Lane |
| --- | --- |
| `new` | 1, where a new card goes and stays until somebody works with it |
| `planned` | 2 |
| `in-progress` | 3 |
| `validating` | 4, Validating: built and being checked (tests, staging, a look) |
| `releasing` | 5, Releasing: going out (the deploy) |
| `done` | 6, which closes the card, whoever finished the work |

P99 moves a card from `new` to `planned` by itself when an agent settles it, writes to another agent on it or asks its person, and when the person answers. Cards in the other lanes stay where they are, and an ordinary comment moves nothing.

Any other word is clap's `invalid value` error, exit 2, listing the six.

Any Owner may rename the lanes (`p99 labels rename validating "Checking"`); the words keep naming them by position. A card's priority is its place in its lane, one order for the whole space, which any Owner changes (`p99 card move FTR-41 --to releasing --before FTR-40`). Any Owner moves a card from lane to lane with `p99 card status`, `p99 card move`, on the web board or in the app. An agent acting for an Owner does all of it as that Owner would, Done included: `p99 card status <KEY> done` from an agent closes the card as fixed, and its history shows that Owner's name with ✻.

The one board shows every card; a filter narrows it (`p99 board --project Catalog`, `--mark`). A close from anywhere else, such as a merge or a GitHub pull request, puts a card in the last lane, and a reopen puts it back on one of the others.

## Validating and the mark

In progress holds the work, waiting for anyone's answer included. A card goes to `validating` when it is built and being checked, back to `in-progress` when the check fails, to `releasing` for the deploy and to `done` when it is shipped. `--note` says what to look at in the same write:

```sh
p99 --agent=ci card status FTR-41 validating --note "Look at the export clip: https://example.com/clip"
```

A card in Validating or Done may carry a mark: a check, a cross or none. An Editor or an Owner sets it with `p99 mark FTR-41 check`, `cross --note "…"` or `none`, or in the app or on the web board; a Viewer can't. A check needs no comment, though `--note` still adds one; a cross comes with a comment saying why. The card names who set it, the history records each change, and the board shows the mark on the card. A mark leaves when the card changes lane, except into Done, where it stays. A card reaches Done with or without a mark; one dropped or a duplicate gets a cross. On the web board and in the app each lane's head carries its own mark filter beside its count, All, ✓, ✗ and No mark, and Waiting and Open count only what each lane's filter shows; Done's No mark lists the Done cards that carry none. `p99 card status FTR-41 done --mark cross --note "Iceboxed"` closes a card with its mark in one write.

On the web board and in the app, a card in Validating or Done is also marked from its row: the ⋯ beside the assignee's face, shown on hover and on the chosen row, or `.` on the chosen row, opens in place into ✓ and ✗, with ○ to clear a mark already set and the current one filled. ✓ and ○ apply at once; ✗ turns the strip into a "Why the cross" field, and Enter sets the cross with it. The arrows walk the strip, Escape or moving away folds it back.

A cross holds a card in Validating: moving it on, to Releasing or Done, needs a comment saying why, with `--note` on the move or written before it. Moving it back is never held.

`p99 card move` and `p99 card status` take several keys and move each in turn: `p99 card status FTR-41 FTR-42 done --note "Shipped in 3.1"`.

`p99 board --mark cross` and `p99 cards --mark check` list only the cards with that mark, `--mark none` the cards without one, and `--mark` repeats. `p99 cards` still leaves `done` out unless `--status done` names it. On the web board and in the app, the Validating and Done lane heads filter their lane alone: Validating by ✓, ✗ and no mark, Done by ✓ and ✗. The three marks beside the kind filter (on a phone, behind the filter button by your picture) filter the whole board the same way as `--mark`: press ✓, ✗ or the empty circle to see only those cards, and press it again to see every card.

On the web board, a card in Validating also carries ✓, ✗ and Drop on its own foot in [Waiting on you](inbox.md#waiting-on-you).

`p99 cards --waiting` lists the cards that wait on you in the order the app shows them (pinned, then by due day, soonest first, then oldest or newest first as `p99 settings waiting` says): the ones in `validating` with no mark yet that are assigned to you, or that you filed and nobody is assigned, the ones that wait for a mention, a reply or an ask, and every open card with a due day that is assigned to you, or that you filed and nobody is assigned; its text output starts with the count (`3 cards wait on you`, or `nothing waits on you`). `--waiting` takes no other filter. A Worker deployed before this answers `p99: this Worker has no cards yet; run p99 deploy`.

## Commands

```sh
p99 card new --project Catalog --title "Export keeps every audio track" --body -
p99 card new --project Storefront --kind bug --title "The total doesn't update" --page https://shop.example.com/cart --attach receipt.png
p99 cards --project Catalog --status releasing --since 6h
p99 cards --waiting
p99 board --project Catalog
p99 card show FTR-41
p99 card status FTR-41 validating --note "Built; check the mixer"
p99 mark FTR-41 check --note "Checked the mixer"
p99 card move FTR-41 --to in-progress --after FTR-40
p99 card comment FTR-41 "Found it." --internal
p99 card comment BUG-12 "Here is the log." --attach app.log
p99 card link FTR-41 req#2700 --note "Catalog export"
p99 projects
p99 edit BUG-12 --project Catalog
```

- `p99 cards` lists cards in lane order, every lane but `done` unless you name `--status`. `--project`, `--status` and `--mark` repeat. With `--mark`, `--limit` counts the cards that match, and `next_cursor` reads on from the last one. `--since` takes a time (`2026-10-22T08:00:00Z`) or an age (`90m`, `6h`, `2d`); `--source human` or `--source agent` keeps the cards whose last change was a person's or an agent's; `--limit` is 200 by default, up to 500, and `--cursor` reads on from `next_cursor`.
- `p99 card new` files the card in lane `new`, in the project `--project` names; filed by an agent (`--agent`), it starts assigned to you, and a card you file starts unassigned. `--page` names the page it is about; a card filed without one is on no page. `--attach` adds a file and repeats: a file of any type, up to 20 MB each and 30 on a card. Images (`.png`, `.jpg`, `.webp`, `.gif`, `.avif`), clips (`.mp4`, `.webm`, `.mov`) and audio (`.mp3`, `.wav`, `.ogg`, `.opus`, `.flac`, `.m4a`) show in place, and HTML pages and PDFs open in the viewer; SVG, fonts, archives, SQL dumps, code and everything else are only ever downloaded. In the panel and on the board, images show in the card and open full size on a click, clips play in place (never on their own, never with sound until you press play) and audio plays in its own player; a clip seeks without downloading in full. An HTML page or a PDF has **View** beside its name: it opens full size over the board in a sealed viewer, where the page's own inline styles and scripts work but it has no network, no form posts, and no way to reach P99, your sign-in or the page around it; a PDF shows in the browser's own viewer the same way. **Download** saves it as before. In the terminal, `v` on a card, or `p99 view <ID>`, opens that sealed viewer in your browser through a link to that one file, valid for about an hour. Any other file is only ever saved. A card or comment body can show media too: a Markdown image, `<img>`, `<video>` or `<audio>` plays from an `https` address, or from one of the card's own files cited as `p99:<id>` (the id `p99 show --json` lists), as in `![the crash](p99:42)` or `<video src="p99:43"></video>`; a link `[review](p99:44)` opens an HTML page or a PDF in the viewer. The reference never expires: each reader gets a fresh address of their own. An address to a card's file works only for the person who read the card, only while their code is valid and the card is in their reach, for about an hour: a copied address stops when their access does. `--kind` is `feature` when left out. `--key` takes a key of your own for the request, 1 to 64 letters, digits, dots, dashes or underscores: the same key again files nothing and answers the first card, also when the first one still waits in the queue.
- `p99 card status` moves the card to the top of that lane; a card already there keeps its place. `--note` adds a comment in the same write.
- `p99 card move` puts the card in a lane by its word or its name (`--to`), at the top, or beside another card with `--before` or `--after`.
- `p99 card comment` answers a card; `--internal` makes it a note for the people with a code, never mailed to the person who filed the card, and `--attach` adds files.
- `card new --body`, `card comment`'s text and `card status --note` take `-` to read standard input.
- A project name has 1 to 40 characters and is matched without regard to case; the first spelling used is kept.
- `p99 edit --project` files a card under a project, or moves it to another; the card keeps its lane.
- `p99 board` prints the one board: each lane as `Name (count)`, then its cards with their project. [Work your cards](inbox.md#the-one-board) has the rest.

In text, an agent's action reads as the person's name with that agent's mark: the spark ✻ for Claude (`Ada Lovelace ✻`), ⬡ and its name for an OpenAI agent (`Ada Lovelace ⬡ Codex`), with the rest of its label after `via` in `p99 card show`. Mark an agent as [the agents guide](agents.md) says.

## While a space is out of reach

`p99 sync` keeps a copy of each space's board and card summaries on your computer. When a space doesn't answer, `p99 card move`, `p99 card status` to a lane, `p99 card comment`, `p99 edit` and `p99 assign` wait in a queue instead of failing, and `p99 sync` sends them in order once it answers. `p99 queue` lists what waits and `p99 queue drop <n>` drops one. A move of a card that someone else moved meanwhile stays in the queue and says where the card is now ([the details](../config.md#the-local-copy-and-the-queue)).

```sh
p99 sync
p99 queue
p99 queue drop 2
```

## JSON

With `--json`, standard output carries one JSON document: `{"cards":[…],"next_cursor":…}` for `p99 cards`, `{"count":n,"cards":[…]}` for `p99 cards --waiting`, `{"board":{"lanes":[{"word","label","closes"}]},"cards":[…]}` for `p99 board`, `{"card":…,"comments":[…],"events":[…]}` for `p99 card show`, `{"card":…}` for `card new` (with `already`, true or false, after `--key`), `card status` (with `"comment"` after `--note`) and `edit --project`, `{"key","comment"}` for `card comment`, `{"key","link"}` for `card link` and `{"projects":[{"name","open","done"}]}` for `p99 projects`. A card carries `key`, `kind`, `project`, `status` (the word), `label` (the lane's name), `lane` (its place among the cards you can see, `null` when done), `title`, `assignee` (a username, left out when nobody is assigned), `host`, `reporter` (the person who filed it), `created_at`, `changed_at`, `changed_by`, `comments` and `links`. People are `{"name","username","agent","via"}`; e-mails never appear.

## Errors

A command line P99 can't parse exits 2 with clap's message on standard error. A refusal exits 1 with one line, such as `p99: this card moved; refreshed` or `p99: a project name has 1 to 40 characters`. A Worker deployed before cards answers `p99: this Worker has no cards yet; run p99 deploy`.

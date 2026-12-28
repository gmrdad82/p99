# D1 rows read

A space must stay on Cloudflare's free plan: 5,000,000 D1 rows read a day. This page holds what each common request reads and what a day costs.

## How it is measured

`worker/test/reads.mjs` seeds a space on a local `wrangler dev` (made-up data: 3 projects, 5 people, 3,500 cards of which about 750 are open, 15,000 comments, their events and reads) and reads D1's `meta.rows_read` for every request through the `x-p99-rows` header that `LOOP_TEST` turns on. It runs in `npm test` and fails when a request reads more than its bound: idle sync, opening the board, opening a card, a search and the waiting list. It seeds once and measures on two copies of the space at the same time, one of them after the old rows are purged and with an empty cache, against the same bounds, and ends with `PRAGMA foreign_key_check` on the database file.

The seed must not follow the calendar. Its due days are written from the day the test runs: of the open cards with a due day, one in six is 1 to 5 days overdue and the rest are due 8 to 32 days ahead, so the same cards of Ada's wait for their due day on any day and the waiting list always holds 42 cards. `reads.mjs` fails when that count moves. A card with a due day waits however far the day is since 2026-12-25; before, only one due by tomorrow did, 3 of them, and the list held 84. It held 113 until a card in Validating or with a due day came to wait only on the person it is assigned to, or on its filer when nobody is assigned. Until 2026-12-23 the seed wrote fixed due days from 2026-12-22 to 2027-01-19: before the first of them no card was due, and from then on each passing day put more of Ada's cards on the waiting list, at about 58 rows a card. That alone took "waiting list with 5 pins" from 2,441 rows to 2,615, over its bound of 2,600, with no change to a query: the commit that first measured 2,441 measures 2,613 when run on 2026-12-23.

## Per request

| Request | Rows read |
| --- | ---: |
| Board, cold (`GET /v1/board`) | 10,714 |
| Board, warm | 118 |
| Idle sync, board with `If-None-Match` (304) | 9 |
| Idle sync, `board?since=<cursor>` | 2,500 cold, then 9 |
| Idle sync after someone else read a card | 9 |
| Board `done=50`, cold | 2,763 |
| Open a card (`GET /v1/cards/{key}`) | 508 |
| Read a card (`GET /v1/issues/{key}`) | 88 |
| Find the cards 10 keys in a text name (`GET /v1/known`) | 21: two for each key; 41 when all ten changed their kind |
| The same card again with `If-None-Match` | 2 |
| Card list (`GET /v1/cards`), cold | 8,158 |
| Card list again, nothing changed | 5 |
| Search (`GET /v1/issues?q=`) | 683 |
| Search on the board (`board?done=50&q=`) | 8,371 |
| Waiting list (`GET /v1/cards/waiting`), cold, 42 cards | 1,251 |
| Waiting list again, nothing changed | 9 |
| `GET /v1/space` and `GET /v1/projects` | 26 |
| `GET /app/spaces` (signed in) | 12 |
| Web `GET /api/me` | 284 |
| Web board `done=50`, cold / warm / 304 | 2,766 / 121 / 12 |
| Web waiting list, cold | 1,254 |
| Web card (`GET /api/cards/{key}`) | 523 |
| Catch-up after a write (`board?since`) | 227 |
| The changed card read after a write | 82 |
| Comment (write) | 113 |
| An agent writes to another on a card / accepts its plan | 80 / 85 |
| An agent accepts a plan its person had allowed / writes a last note / takes its question back | 78 / 85 / 82 |
| An agent asks its person on a card in New, which goes to Planned with it | 103 |
| A voice note: its sound goes up / the comment with it | 51 / 139 |
| An agent's files are checked / one goes up / the comment with it | 42 / 50 / 99 |
| A video's frame is stored / sent again / read | 9 / 3 / 3 |
| The open turns of a person's agents / one is sent or taken | 4 / 37 |
| Catch-up after a turn (`board?since`) | 229 |
| Go on an agreed plan | 90 |
| A go straight to an agent on a card in New / the same go again | 123 / 51 |
| Cron, first four runs of the daily backup | 43,556 |
| An assistant lists the projects ([the connector](connector.md)) | 38 |
| An assistant lists 25 cards, cold / warm | 5,785 / 15 |
| An assistant lists one short lane / 25 cards of Done | 670 / 19,620 |
| An assistant asks what waits, cold / warm | 2,435 / 19 |
| An assistant searches, a rare word / a word on every card, open and closed | 274 / 14,397 |
| An assistant reads a card | 528 |
| An assistant lists the people | 45 |
| An assistant files a card / the same card sent again | 1,468 / 47 |
| An assistant files the first card into a lane whose cards have no place yet | 3,973 |
| An assistant comments / assigns a card | 228 / 232 |
| An assistant moves / marks a card, with a comment | 684 / 313 |
| An assistant renews its token | 4 |
| Settings' list of connections, an Owner's or one's own, with one connection | 8 |

An assistant's change writes 27 to 53 rows, its count among them; the first card into a lane with no places wrote 2,003, once. Each other call of an assistant writes 1.

How it stays low:

- Reading a card doesn't move the space's tag. `reads` is written only when the card has activity the reader hasn't seen, or when a person (not their agent) opens one with a mention of them, so one person reading a card doesn't make every other client's next sync recompute.
- `board?since=<cursor>` reads the open cards from a kept snapshot plus what changed since (`updated_at`, deletions by seq), and only the Done cards changed after the cursor. The answer is every open card, the changed Done cards, `deleted` and a new cursor.
- The board's tag follows cards and mentions only; the card list and a card follow cards and reads; the waiting list follows cards, mentions and pins. Repeated answers come from the Cache API by that tag, and `If-None-Match` answers 304. `GET /v1/issues/{key}` carries an ETag.
- Open counts come from `open_counts`, `done_counts` and `follow_counts`, tables kept by triggers per project, not from counting open cards.
- A list of cards reads the board's lanes once (`lane_map`, a materialized row every part of the query reads, about 27 rows) in place of once per part, finds each card's last change once and carries it from the pick to the page, and finds links through `events_link`, an index of the link events alone (migration 0053), so a card with no link costs a lookup, not a walk over its events. On the seed these took the waiting list from 2,382 rows to 1,957 and the cold card list from 8,508 to 8,034. A card has since come to say who it is assigned to, which costs one row for each assigned card: 8,158 and 2,008.
- The cards with a due day come through a partial index on open cards alone, `items_due_for`, by who a card is for (`items_due_filed`, migration 0059, is no longer read). Each costs about 25 rows on the waiting list, as any other card there, about 4 in its count and about 3 on the board, so what they add grows with the person's own dated cards and never with the board. The seed's list is 42 cards and 1,251 rows.
- Search finds its candidates through `items_find`, an FTS5 trigram index on `search_text`, then checks the exact match; words under 3 characters, and words with a digit or a dash on the board (card keys), still scan.

- Who took part in a card is a column of the card (`items.people`, migration 0055), so the board, the card list, a card and the waiting list read no row more for it. The trigger that keeps it adds 3 to 5 rows read and 2 written to each activity: a comment went from 126 rows to 131, an ask from 54 to 57, an answer from 57 to 61.

Migration 0055 fills that column once, for every card. Measured on a local D1: 66,507 rows read and 3,004 written on 3,000 cards with 12,000 events and 12,000 comments; 120,507 read and 5,004 written on 5,000 cards with 25,000 events and 20,000 comments, in about 50 ms. That is under 3% of a day's 5,000,000 reads and about 5% of its 100,000 writes.

Migration 0064 turns the old private notes into ordinary comments, once. Measured on the seeded space of 3,500 cards and 15,000 comments with 118 private notes on 114 cards: 47,558 rows read and 700 written.

Still costly: a cold board (every open card with its place), opening a card (its place counts the cards before it in its lane), the cold card list, and search on the board (it answers every open card too). Each of these is read once per change, then answered from the cache.

## A day

Three people with the app open and two agent sessions with a sync process each: five clients, each syncing every 5 minutes and catching up after each change. 200 changes a day; each person opens the web board 10 times and reads 30 cards; each agent asks for the waiting list 30 times, the card list 20 times, reads 30 cards, opens 10, searches 10 times and opens the board 5 times; the space list 30 times; the daily backup.

| Part | Rows read |
| --- | ---: |
| Idle syncs, 5 clients × 288 | 12,960 |
| Catch-up after 200 changes, 5 clients | 309,000 |
| People on the web board | 102,180 |
| Agents | 260,697 |
| Space lists | 600 |
| Backup cron | 44,000 |
| **Total** | **729,437** |

About 15% of the free plan's daily reads.

## For the clients

`p99-core` keeps idle reads near zero: while a space's stream is live, its sync thread runs no timed catch-up and no people read, and runs them again when the stream drops or reconnects. It sends every kept ETag back as `If-None-Match` and answers a 304 from its copy; a Worker that sends no ETag is read whole. It keeps the `board?since` catch-up after a stream event rather than reading only the named card: the board answer carries `mentioned`, `actives`, `dated` and `due`, which a comment changes, so a card read alone would leave them stale, and the catch-up after a write costs 227 rows.

## Backups and the export

The Worker's daily backup and restore name their tables. `items_find` and the counting tables are neither saved nor restored: the triggers rebuild them as a restore writes the cards back. `p99 export` dumps every table `sqlite_master` lists, so it must leave out `items_find` and its shadow tables (`items_find_data`, `items_find_idx`, `items_find_docsize`, `items_find_config`), write the `CREATE VIRTUAL TABLE` once, and end the dump with `INSERT INTO items_find (items_find) VALUES ('rebuild');`. Cloudflare's own D1 export refuses a database with a virtual table.

## Pins and taking back a seen

A pin is one row per person and card in `pins`, read through its primary key by the person's e-mail; a dismissal sets `mentions.dismissed_at` instead of deleting the row, so `p99 dismiss --off` can take it back. Measured on the same seed:

| Request | Rows read |
| --- | ---: |
| Waiting list, cold, no pins | 2,809 |
| Waiting list, cold, 5 pins | 2,978 |
| Pin, unpin, take back a seen (each) | 34 to 36 |

Five pinned cards add about 28 rows each, a little more than any other card the list answers (about 25); the pins themselves cost a lookup each. The bound for the list with 5 pins is 3,400.

Seen on any waiting card is one row per person and card in `seen`, cleared by triggers when the card moves lane, its due day changes or a new mention, reply or ask arrives; each waiting candidate checks it through the primary key.

| Request | Rows read |
| --- | ---: |
| Waiting list, cold, nothing seen | 2,809 |
| Waiting list, cold, 5 Validating cards seen | 2,752 |
| Waiting list, cold, 5 pins | 2,978 |
| Seen a Validating card | 67 |


## Push badges and Mark as read

A write that can change what waits for someone reads that card's rows in `mentions` and `seen` before and after it, through their indexes, and only in a space that can push; a phone is told only when something newly waits or no longer does. It then counts that person's waiting cards for the badge: one query per person told (not per device), the same count `p99 cards --waiting` answers, run once for everyone in one batch. The picture link a push carries reads nothing (the person's row is already read for their name). Mark as read from a banner (`POST /_p99/push/read`) reads the device by its token (the unique index), the card's waiting reason and the person's codes, writes one `seen` row when the card waits, counts the person's waiting cards again for the badge and reads their other devices through `devices_email`. The picture route (`/_p99/push/face/…`) reads no D1 row at all. Measured on the same seed, with two people told:

| Request | Rows read |
| --- | ---: |
| A comment that tells two devices, with both badges | 320 |
| Mark as read from a banner | 241 |
| A push picture | 0 |

## The shared sign-in

The shared sign-in has a database of its own (`worker/profiles.sql`), and every space that linked itself and every person who signs in reads it. `worker/test/store-reads.mjs` runs in `npm test` beside `reads.mjs`: it starts the store Worker on a local `wrangler dev` through `worker/test/store-entry.js`, which counts D1's `meta.rows_read` the same way, seeds it with made-up data (199 self-linked spaces, one short of the 200 the store takes so that a reservation can be measured; 5,174 seats; 1,501 proven phones; 1,000 sign-ins; 823 profiles; 3,000 rate counters) and fails when a call reads more than its bound. The person measured is seated in 2 own spaces and 12 self-linked ones: 5 accepted, 4 invitations, 3 declined.

| Call | Rows read | Bound |
| --- | ---: | ---: |
| List my spaces (`GET /id/api/spaces`) | 50 | 100 |
| The same with `If-None-Match` (304) | 50 | 100 |
| Accept an invitation (`POST /id/api/accept`) | 9 | 40 |
| Decline a space (`POST /id/api/decline`) | 19 | 40 |
| Decline an only space, and the profile goes | 31 | 80 |
| Relay 3 banners (`POST /id/link/push`) | 25 | 60 |
| A member list of 26 (`POST /id/link/seats`) | 215 | 400 |
| A member list that drops one person | 221 | 400 |
| Reserve a handle (`POST /id/link/reserve`) | 208 | 400 |
| Ask for a sign-in code (`POST /id/api/code`) | 10 | 20 |
| Renew a sign-in (`POST /id/api/renew`) | 2 | 10 |
| Refresh a proven phone (`PUT /id/api/device`) | 6 | 30 |
| Cron, a run with nothing to do | 9 | 30 |
| Cron, the run that takes the daily backup | 13,912 | 20,000 |
| List my connections (`GET /id/api/connections`) | 71 | 160 |
| A call of an assistant to 5 spaces, or to 1 (`POST /mcp`), beside what each space reads | 23 | 60 |
| Take a space off a connection | 20 | 60 |
| End a connection | 33 | 60 |
| An assistant renews its token (`POST /connect/token`) | 2 | 10 |
| Cron, the hourly look at 1,000 connections | 5,019 | 9,000 |
| Cron, the daily look at 1,000 connections | 25,915 | 30,000 |

What the first measurement showed, and what changed:

- A member list that dropped one person read 6,627 rows: the store looked for profiles no seat holds any more by reading every profile, every own seat and every self-linked seat. It now looks only at the e-mails that list dropped, and asks for each through the seats' own indexes (`NOT EXISTS` in place of `NOT IN` over the whole table), so the call reads what an unchanged list reads. The same rewrite serves a decline, a leave and an unlink.
- The cron read every link twice in each run, 404 rows every 15 minutes, to find a reservation that ran out and a space silent for 30 days. Two partial indexes answer both: `links_held` on `held_until` for held rows, and `links_seen` on `coalesce(seen_at, linked_at)` for live ones. An idle run now reads 9 rows, and a reservation 208 in place of 406; what it still reads is the count of links, once.
- The list of a person's spaces needed no index: it goes from the person's seats (`link_seats_email`) to each link by its handle, about 4 rows a seat, and doesn't grow with the number of links or of other people's seats. A 304 reads the same rows, since the tag is made from them; it saves the answer, not the reads.
- A member list costs about 8 rows an e-mail, so the largest one a space may send, 200 e-mails, reads about 1,700.

A day at this size: 1,000 people who each read their list 30 times (the app reads it at start, on coming back to the front and every two minutes while open, mostly as a 304) is about 1,470,000 rows; 199 spaces syncing a list of 26 five times is 214,000; 2,000 relayed banners are about 17,000; the cron is 864 idle and one backup of 13,912. About 1,710,000 of the 5,000,000 a day the free plan gives, nearly all of it the list.

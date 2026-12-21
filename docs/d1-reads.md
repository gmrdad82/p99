# D1 rows read

A space must stay on Cloudflare's free plan: 5,000,000 D1 rows read a day. This page holds what each common request reads and what a day costs.

## How it is measured

`worker/test/reads.mjs` seeds a space on a local `wrangler dev` (made-up data: 3 projects, 5 people, 3,500 cards of which about 750 are open, 15,000 comments, their events and reads) and reads D1's `meta.rows_read` for every request through the `x-p99-rows` header that `LOOP_TEST` turns on. It runs in `npm test` and fails when a request reads more than its bound: idle sync, opening the board, opening a card, a search and the waiting list. It then restarts `wrangler dev` with an empty cache, measures every request again against the same bounds, and ends with `PRAGMA foreign_key_check` on the database file.

## Per request

| Request | Rows read |
| --- | ---: |
| Board, cold (`GET /v1/board`) | 10,636 |
| Board, warm | 36 |
| Idle sync, board with `If-None-Match` (304) | 5 |
| Idle sync, `board?since=<cursor>` | 2,418 cold, then 5 |
| Idle sync after someone else read a card | 5 |
| Board `done=50`, cold | 2,681 |
| Open a card (`GET /v1/cards/{key}`) | 508 |
| Read a card (`GET /v1/issues/{key}`) | 88 |
| The same card again with `If-None-Match` | 2 |
| Card list (`GET /v1/cards`), cold | 8,512 |
| Card list again, nothing changed | 5 |
| Search (`GET /v1/issues?q=`) | 683 |
| Search on the board (`board?done=50&q=`) | 8,295 |
| Waiting list (`GET /v1/cards/waiting`), cold | 2,206 |
| Waiting list again, nothing changed | 5 |
| `GET /v1/space` and `GET /v1/projects` | 26 |
| `GET /app/spaces` (signed in) | 12 |
| Web `GET /api/me` | 184 |
| Web board `done=50`, cold / warm / 304 | 2,684 / 39 / 8 |
| Web waiting list, cold | 2,209 |
| Web card (`GET /api/cards/{key}`) | 523 |
| Catch-up after a write (`board?since`) | 144 |
| The changed card read after a write | 82 |
| Comment (write) | 113 |
| Cron, first four runs of the daily backup | 43,556 |

How it stays low:

- Reading a card does not move the space's tag. `reads` is written only when the card has activity the reader has not seen, or a mention of them, so one person reading a card does not make every other client's next sync recompute.
- `board?since=<cursor>` reads the open cards from a kept snapshot plus what changed since (`updated_at`, deletions by seq), and only the Done cards changed after the cursor. The answer is every open card, the changed Done cards, `deleted` and a new cursor.
- The board's tag follows cards and mentions only; the card list and a card follow cards and reads; the waiting list follows cards, mentions and pins. Repeated answers come from the Cache API by that tag, and `If-None-Match` answers 304. `GET /v1/issues/{key}` carries an ETag.
- Open counts come from `open_counts`, `done_counts` and `follow_counts`, tables kept by triggers per project, not from counting open cards.
- Search finds its candidates through `items_find`, an FTS5 trigram index on `search_text`, then checks the exact match; words under 3 characters, and words with a digit or a dash on the board (card keys), still scan.

Still costly: a cold board (every open card with its place), opening a card (its place counts the cards before it in its lane), the cold card list, and search on the board (it answers every open card too). Each of these is read once per change, then answered from the cache.

## A day

Three people with the app open and two agent sessions with a sync process each: five clients, each syncing every 5 minutes and catching up after each change. 200 changes a day; each person opens the web board 10 times and reads 30 cards; each agent asks for the waiting list 30 times, the card list 20 times, reads 30 cards, opens 10, searches 10 times and opens the board 5 times; the space list 30 times; the daily backup.

| Part | Rows read |
| --- | ---: |
| Idle syncs, 5 clients × 288 | 7,200 |
| Catch-up after 200 changes, 5 clients | 226,000 |
| People on the web board | 96,390 |
| Agents | 212,637 |
| Space lists | 600 |
| Backup cron | 44,000 |
| **Total** | **586,827** |

About 12% of the free plan's daily reads.

## For the clients

`p99-core` keeps idle reads near zero: while a space's stream is live, its sync thread runs no timed catch-up and no people read, and runs them again when the stream drops or reconnects. It sends every kept ETag back as `If-None-Match` and answers a 304 from its copy; a Worker that sends no ETag is read whole. It keeps the `board?since` catch-up after a stream event rather than reading only the named card: the board answer carries `mentioned`, `actives` and `due`, which a comment changes, so a card read alone would leave them stale, and the catch-up after a write costs 144 rows.

## Backups and the export

The Worker's daily backup and restore name their tables. `items_find` and the counting tables are neither saved nor restored: the triggers rebuild them as a restore writes the cards back. `p99 export` dumps every table `sqlite_master` lists, so it must leave out `items_find` and its shadow tables (`items_find_data`, `items_find_idx`, `items_find_docsize`, `items_find_config`), write the `CREATE VIRTUAL TABLE` once, and end the dump with `INSERT INTO items_find (items_find) VALUES ('rebuild');`. Cloudflare's own D1 export refuses a database with a virtual table.

## Pins and taking back a seen

A pin is one row per person and card in `pins`, read through its primary key by the person's e-mail; a dismissal sets `mentions.dismissed_at` instead of deleting the row, so `p99 dismiss --off` can take it back. Measured on the same seed:

| Request | Rows read |
| --- | ---: |
| Waiting list, cold, no pins | 2,208 |
| Waiting list, cold, 5 pins | 2,441 |
| Pin, unpin, take back a seen (each) | 34 to 36 |

Five pinned cards add about 40 rows each, the same as any other card the list answers; the pins themselves cost a lookup each.

Seen on any waiting card is one row per person and card in `seen`, cleared by triggers when the card moves lane, its due day changes or a new mention, reply or ask arrives; each waiting candidate checks it through the primary key.

| Request | Rows read |
| --- | ---: |
| Waiting list, cold, nothing seen | 2,210 |
| Waiting list, cold, 5 Validating cards seen | 2,143 |
| Waiting list, cold, 5 pins | 2,443 |
| Seen a Validating card | 67 |


## Push badges and Mark as read

A write that tells someone's phone also counts that person's waiting cards for the badge: one query per person told (not per device), the same count `p99 cards --waiting` answers, run once for everyone in one batch. The picture link a push carries reads nothing (the person's row is already read for their name). Mark as read from a banner (`POST /_p99/push/read`) reads the device by its token (the unique index), the card's waiting reason and the person's codes, writes one `seen` row when the card waits, counts the person's waiting cards again for the badge and reads their other devices through `devices_email`. The picture route (`/_p99/push/face/…`) reads no D1 row at all. Measured on the same seed, with two people told:

| Request | Rows read |
| --- | ---: |
| A comment that tells two devices, with both badges | 557 to 563 |
| Mark as read from a banner | 184 |
| A push picture | 0 |


## Flags and blocks

A flag is one row in `reports`, found through `reports_state` (`state`, `id`) for the Owners' list and `reports_item` (`item_id`, `comment_id`) for a repeat; a block is one row per person and blocked person in `blocks`, read by the blocker's e-mail through its primary key, and by the actor's e-mail through `blocks_blocked` when a write tells people (push and mail skip whoever blocked the actor) or puts a mention or reply on someone's waiting list. The waiting list itself reads nothing new. Measured on the same seed, with 100 open flags:

| Request | Rows read |
| --- | ---: |
| Flag a card or a comment (`POST /cards/{key}/report`), with its mail and push planning | 87 to 98 |
| The Owner's list of 100 open flags (`GET /reports`) | 364 |
| Dismiss a flag | 18 to 21 |
| Block, unblock, the list of my blocks | 11, 7, 8 |
| Delete a comment, with its files and flags | 102 to 109 |

The Owner's list reads each open flag with its card and comment, about 3.5 rows a flag, and stops at 200 open ones; it is read when an Owner opens it, not on a sync.

# D1 rows read

A space must stay on Cloudflare's free plan: 5,000,000 D1 rows read a day. This page holds what each common request reads and what a day costs.

## How it is measured

`worker/test/reads.mjs` seeds a space on a local `wrangler dev` (made-up data: 3 projects, 5 people, 3,500 cards of which about 750 are open, 15,000 comments, their events and reads) and reads D1's `meta.rows_read` for every request through the `x-p99-rows` header that `LOOP_TEST` turns on. It runs in `npm test` and fails when a request reads more than its bound: idle sync, opening the board, opening a card, a search and the waiting list. It then restarts `wrangler dev` with an empty cache, measures every request again against the same bounds, and ends with `PRAGMA foreign_key_check` on the database file.

The seed must not follow the calendar. Its due days are written from the day the test runs: of the open cards with a due day, one in six is 1 to 5 days overdue and the rest are due 8 to 32 days ahead, so the same 3 of Ada's cards wait as due on any day and the waiting list always holds 84 cards (69 in Validating, 12 mentions, 3 due). `reads.mjs` fails when that count moves. Until 2026-12-23 the seed wrote fixed due days from 2026-12-22 to 2027-01-19: before the first of them no card was due, and from then on each passing day put more of Ada's cards on the waiting list, at about 58 rows a card. That alone took "waiting list with 5 pins" from 2,441 rows to 2,615, over its bound of 2,600, with no change to a query: the commit that first measured 2,441 measures 2,613 when run on 2026-12-23.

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
| Card list (`GET /v1/cards`), cold | 8,034 |
| Card list again, nothing changed | 5 |
| Search (`GET /v1/issues?q=`) | 683 |
| Search on the board (`board?done=50&q=`) | 8,295 |
| Waiting list (`GET /v1/cards/waiting`), cold, 84 cards | 1,957 |
| Waiting list again, nothing changed | 5 |
| `GET /v1/space` and `GET /v1/projects` | 26 |
| `GET /app/spaces` (signed in) | 12 |
| Web `GET /api/me` | 173 |
| Web board `done=50`, cold / warm / 304 | 2,684 / 39 / 8 |
| Web waiting list, cold | 1,960 |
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
- A list of cards reads the board's lanes once (`lane_map`, a materialized row every part of the query reads, about 27 rows) in place of once per part, finds each card's last change once and carries it from the pick to the page, and finds links through `events_link`, an index of the link events alone (migration 0053), so a card with no link costs a lookup, not a walk over its events. On the seed these took the waiting list from 2,382 rows to 1,957 and the cold card list from 8,508 to 8,034.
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
| Waiting list, cold, no pins | 1,986 |
| Waiting list, cold, 5 pins | 2,122 |
| Pin, unpin, take back a seen (each) | 34 to 36 |

Five pinned cards add about 27 rows each, a little more than any other card the list answers (about 20); the pins themselves cost a lookup each. The bound for the list with 5 pins stays 2,600.

Seen on any waiting card is one row per person and card in `seen`, cleared by triggers when the card moves lane, its due day changes or a new mention, reply or ask arrives; each waiting candidate checks it through the primary key.

| Request | Rows read |
| --- | ---: |
| Waiting list, cold, nothing seen | 1,986 |
| Waiting list, cold, 5 Validating cards seen | 1,901 |
| Waiting list, cold, 5 pins | 2,122 |
| Seen a Validating card | 67 |


## Push badges and Mark as read

A write that tells someone's phone also counts that person's waiting cards for the badge: one query per person told (not per device), the same count `p99 cards --waiting` answers, run once for everyone in one batch. The picture link a push carries reads nothing (the person's row is already read for their name). Mark as read from a banner (`POST /_p99/push/read`) reads the device by its token (the unique index), the card's waiting reason and the person's codes, writes one `seen` row when the card waits, counts the person's waiting cards again for the badge and reads their other devices through `devices_email`. The picture route (`/_p99/push/face/…`) reads no D1 row at all. Measured on the same seed, with two people told:

| Request | Rows read |
| --- | ---: |
| A comment that tells two devices, with both badges | 467 |
| Mark as read from a banner | 139 |
| A push picture | 0 |

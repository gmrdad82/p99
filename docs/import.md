# Importing cards

`p99 import` brings cards over from another tracker into P99 and keeps their keys: `BUG-3` stays `BUG-3`, with its comments, files, history, landings and who has read it. Text stays UTF-8 from end to end, so accents and diacritics arrive as they left.

```
p99 import ./bundle --project "Example ops" --dry-run
p99 import ./bundle --project "Example ops"
```

`--project` files every imported card in that project, the way `p99 card new --project` does (`p99 projects add` first). A card's `page` keeps its full address (`url`, with `path` and `title`), or none. `--json` prints the summary as JSON and sends the progress lines to standard error. Imports sign with the space's own key, so they run from the CLI only, and the daily limits never apply to them.

## The bundle

A bundle is a directory with a `bundle.jsonl` and the files its attachments name beside it:

```
bundle/
  bundle.jsonl
  files/receipt.png
```

`bundle.jsonl` holds one JSON object per line, `"type"` first. A card is an `item` record, and the other records name their card in `item`; these are the bundle's field names and stay as they are. Blank lines are skipped. Times are ISO 8601 (`2025-03-01T10:00:00Z`); the Worker stores them in UTC.

| Type | Fields |
| --- | --- |
| `item` | `key` (`BUG-3`; the number is taken from it, the prefix must match the kind), `kind`, `title`, `body`, `status` (`inbox`, `doing`, `review` or `done`, or a P99 1.x status such as `resolved`), `lane` (one of the six lanes: `new`, `planned`, `in-progress`, `validating`, `releasing` or `done`; it wins over `status`), `resolution` (with done: `fixed`, `abandoned` or `duplicate`; `fixed` when left out), `duplicate_of` (a key or null), `reporter` `{email, name, agent, via}` (the person who filed it), `assignee` (an e-mail or null; it shows as that person's username, made from the e-mail when they have none), `page` `{url, path, title}` (null: the card is on no page), `context` `{}`, `marks` `[]`, `created_at`, `updated_at`, `closed_at` |
| `comment` | `item` (a key), `uid` (a stable id of your own), `author` `{email, name, agent, via, manager}`, `body`, `created_at` |
| `attachment` | `item`, `uid`, `comment` (a comment's `uid`, or null), `role` (`file`, `screenshot`, `page` or `region`), `mark` (a region's mark index), `name` (null: the file's name), `content_type`, `file` (a path inside the bundle directory), `created_at` |
| `event` | `item`, `actor` `{email, agent, via}` (or null for the system), `kind`, `detail` `{}`, `internal`, `at` |
| `landing` | `item`, `host` (the deploy target it reached; required), `sha`, `at` |
| `read` | `item`, `email`, `at` |
| `manager` | `email` |

A comment or a file with `"internal": true` is refused, since P99 has no private notes; an event's `internal` hides it from people outside the card's project.

`via` is the label of the agent that acted (`ci`, say), kept only when `agent` is true and cut to 80 characters. The limits are P99's own: a title of 1 to 200 characters, a body of up to 20 000, files of any type, up to 20 MB and 30 per card; only a picture, clip, audio file, PDF or HTML page must match its `content_type` in its first bytes, and every other file is only ever downloaded. A card that isn't open gets `closed_at` from `updated_at` when the bundle leaves it out. Imported cards land in the lane their `lane` names; with no `lane`, by their status (`inbox` in `New`, `doing` in `In progress`, `review` and `done` in `Done`). They have no place of their own, so each sits at the top of its lane, newest first. A card in `Done` is closed, with its `resolution`.

A `manager` line imports nothing. It names an Owner: P99's Owners are people with an Owner code, or e-mails in the Worker's `MANAGERS` secret; the summary lists every Owner in the bundle who has neither yet, with the `p99 invite --owner` line to mint one.

A `landing` records when a card first reached a deploy target, so P99 never announces that landing again. The card shows the target at once. A landing with no `host` answers 400.

## A complete example

`bundle/bundle.jsonl`:

```json
{"type":"item","key":"BUG-7","kind":"bug","title":"The café menu shows the wrong price","body":"The crème brûlée costs 12,50 € on the menu and 13 € at checkout.","status":"resolved","duplicate_of":null,"reporter":{"email":"ada@example.com","name":"Ada Lovelace","agent":false},"assignee":"grace@example.com","env":"production","page":{"url":"https://example.com/menu","path":"/menu","title":"Menu"},"context":{},"marks":[],"created_at":"2025-03-01T10:00:00Z","updated_at":"2025-03-04T08:00:00Z","closed_at":"2025-03-04T08:00:00Z"}
{"type":"comment","item":"BUG-7","uid":"old-comment-41","author":{"email":"grace@example.com","name":"Grace Hopper","agent":false,"manager":true},"body":"Confirmed, the menu reads an old price list.","created_at":"2025-03-02T09:00:00Z"}
{"type":"attachment","item":"BUG-7","uid":"old-file-12","comment":"old-comment-41","role":"file","mark":null,"name":"receipt.png","content_type":"image/png","file":"files/receipt.png","created_at":"2025-03-02T09:00:00Z"}
{"type":"event","item":"BUG-7","actor":{"email":"grace@example.com","agent":false},"kind":"status","detail":{"from":"confirmed","to":"resolved"},"internal":false,"at":"2025-03-04T08:00:00Z"}
{"type":"landing","item":"BUG-7","host":"example.com","sha":"4f1c2a9e0b7d","at":"2025-03-04T07:30:00Z"}
{"type":"read","item":"BUG-7","email":"ada@example.com","at":"2025-03-04T09:00:00Z"}
{"type":"manager","email":"grace@example.com"}
```

```
$ p99 import ./bundle --project "Example ops"
item: 1 of 1 sent
comment: 1 of 1 sent
attachment: 1 of 1 sent
event: 1 of 1 sent
landing: 1 of 1 sent
read: 1 of 1 sent
manager: 1 of 1 sent
example.com: 7 records imported
  type             new  existing  conflicts
  item               1         0          0
  comment            1         0          0
  attachment         1         0          0
  event              1         0          0
  landing            1         0          0
  read               1         0          0
  manager            1         0          0
  files uploaded: 1
  cards recounted: 1, duplicates linked: 0
these Owners have no Owner code yet; mint one each, or list them in MANAGERS:
  p99 invite example.com --owner --name "<name>" --email grace@example.com
```

## John Doe

John Doe (`@johndoe`, behind the address `unknown@users.invalid`) is the person P99 puts in place of anyone an import can't name: a `reporter` or comment `author` with no e-mail, an empty or a malformed one, an `assignee` that is not an e-mail, and every Jira person not given with `--person`. John Doe is never mailed and can't sign in: `p99 invite` refuses any `.invalid` address. To hand John Doe's cards to a real person, move his address to theirs:

```sh
p99 people rename unknown@users.invalid grace@example.com
```

Every card he filed, every comment he wrote, every card assigned to him and every event of his moves to that e-mail at once, under that person's name. It moves all of them: to hand over only one card, assign it instead, `p99 assign BUG-12 @grace.hopper`.

## Checking first

Before it sends anything, `p99 import` reads the whole bundle and checks every line; it lists each problem with its line number (`line 12: comment: body must be 1 to 20000 characters`) and stops. `--dry-run` then asks the Worker what would happen, type by type, `{new, existing, conflicts}`, and writes nothing.

## Running it again

An import can stop and run again at any point, and running it twice changes nothing the second time:

- a card whose key already exists with the same title is left as it is; with another title it is a conflict, listed and never overwritten;
- comments and attachments are matched by `uid`, so keep each `uid` stable between runs; a file is uploaded only when the Worker doesn't hold it yet;
- events are matched by card, kind and time, landings by card and target, reads by card and person.

The command ends with a summary (JSON with `--json`) and exits with an error when there were conflicts.

## Numbering

P99 keys every card `<PREFIX>-<number>` over one numbering for all kinds (`BUG` `FTR` `IMP` `ASK` `TSK` `VID`). An imported card keeps its number, so a bundle must not use one number twice, even across kinds. New cards continue above the highest number in the space: after importing `BUG-7`, the next card filed is 8 or higher. A number already held by a card with another title is a conflict; import into a fresh space, or renumber the bundle, to avoid them.

## From Jira

`p99 import jira` fetches issues from Jira Cloud, keeps them in a local cache, turns them into a bundle there and imports it, all in one command:

```
export JIRA_EMAIL=ada@example.com
export JIRA_TOKEN=…
p99 import jira --site https://example.atlassian.net --jql 'project = SHOP' \
  --project "Example shop" --cache ./jira-cache \
  --person 5b10ac8d82e05b22cc7d4ef5=ada@example.com \
  --title-prefix 'API=[shop-api] ' --lane 'Staging=validating' --offset 4000 --dry-run
```

The login is your Atlassian e-mail and an API token, read from `JIRA_EMAIL` and `JIRA_TOKEN` only, never from a flag or the config: make the token at id.atlassian.com, Security, API tokens, Create API token. Jira is only read.

| Flag | Does |
| --- | --- |
| `--site` | the Jira Cloud site |
| `--jql` | which issues, as a Jira search |
| `--project` | where the cards go, as for a bundle |
| `--cache` | where the issues, comments, history and files are kept (`jira-cache` by default); a second run fetches only the issues whose `updated` changed or whose files are missing, and waits out Jira's 429 and 5xx answers |
| `--person` | a Jira accountId or e-mail and the P99 e-mail it becomes, repeated per person; everyone else becomes `--others`, an e-mail shown as John Doe (`unknown@users.invalid` by default) |
| `--title-prefix` | `<component>=<text>` put before the title of a card in that Jira component, repeated per component |
| `--lane` | `<Jira status>=<lane>`, repeated per status; any other status lands by its Jira category: to do in `New`, in progress in `In progress`, done in `Done` |
| `--offset` | added to a Jira number a card in the space already holds; only those move, and the summary names each one. Without it, a held number stops a real run before anything is sent |
| `--download-only` | fetch into the cache and import nothing |
| `--dry-run` | fetch, show the plan (cards, the lane each status went to, the moved numbers, the files left out) and what the Worker would do, and write nothing to P99 |

Each card keeps its Jira number with P99's prefix for its kind: Bug `BUG`, Story and New Feature `FTR`, Improvement `IMP`, anything else `TSK`. Its text starts with the Jira key and link and its components, then the description, turned from Jira's format into Markdown; comments keep their author and time, and a file a comment shows is attached to that comment. A file of any type goes in; one whose name or Jira type says picture, clip, PDF or HTML page but whose bytes aren't goes in as a plain download. A file over 20 MB or past 30 on one card stays in the cache and is named at the end of the card's text, which says it is still in Jira and where it sits in the cache. A comment Jira shows to some people only is left out and named there the same way, since every comment on a P99 card is read by everyone who reads the card. Jira issues resolved as won't do, can't reproduce or declined, or in an icebox status, close as abandoned, duplicates as duplicate, the rest as fixed.

To add your own note to an imported card, put a `notes.md` in that issue's cache folder (`<project>/<key>/notes.md`): its text goes in the card's text under the description, or in its place when there is none.

The cache holds `<project>/<key>/issue.json` (every field, the rendered fields, the whole history and every comment) and `<project>/<key>/attachments/`, plus the `bundle.jsonl` of the last run and the keys it gave each issue, so the next run keeps them.

## The routes

The CLI talks to three signed routes, which take the key `p99` only:

| Route | Does |
| --- | --- |
| `POST /_p99/v1/import?project=&dry_run=1\|0` (`project=` on all three) | a JSON array of up to 500 records (the CLI sends 200); answers `{"dry_run","counts":{"<type>":{"new","existing","conflicts":[{"ref","reason"}]}},"upload":[uid],"managers":[email]}`. `attachment` records are only checked here: `upload` lists the ones whose files the Worker doesn't hold yet. |
| `PUT /_p99/v1/import/attachments/{uid}?project=&item=&comment=&role=&mark=&name=&created_at=` | one file as the raw body, `Content-Type` its type; `comment` is the comment's `uid`; 201 attachment, or 200 when it is already stored |
| `POST /_p99/v1/import/finish?project=` | `{"items":[key],"duplicates":[{"item","duplicate_of"}]}` links duplicates and recounts the cards' comments, files and activity; answers `{"recounted","duplicates":{"linked","conflicts"}}` |

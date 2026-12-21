---
title: Import existing cards
description: Move cards over from another tracker into P99 with p99 import, keeping their keys, comments, files and history, and run it again safely.
sidebar:
  order: 7
---

`p99 import` brings cards over from another tracker into P99 and keeps their keys: `BUG-3` stays `BUG-3`, with its comments, files, history, landings and who has read it. Text stays UTF-8 from end to end, so accents arrive as they left.

Moving from Jira Cloud? Skip the bundle: [From Jira](#from-jira) does it in one command.

## 1. Add the host or the project

Every imported card goes into one project:

```sh
p99 projects add "Storefront"
```

## 2. Write the bundle

Export the other tracker into a **bundle**: a directory with a `bundle.jsonl`, one JSON object per line, and the files its attachments name beside it.

```text
bundle/
  bundle.jsonl
  files/receipt.png
```

Each line has a `"type"`: `item` (a card), `comment`, `attachment`, `event`, `landing`, `read` or `manager`. A minimal card with one comment:

```json
{"type":"item","key":"BUG-7","kind":"bug","title":"The café menu shows the wrong price","body":"The crème brûlée costs 12,50 € on the menu and 13 € at checkout.","status":"resolved","duplicate_of":null,"reporter":{"email":"ada@example.com","name":"Ada Lovelace","agent":false},"assignee":"grace@example.com","env":"production","page":{"url":"https://example.com/menu","path":"/menu","title":"Menu"},"context":{},"marks":[],"created_at":"2025-03-01T10:00:00Z","updated_at":"2025-03-04T08:00:00Z","closed_at":"2025-03-04T08:00:00Z"}
{"type":"comment","item":"BUG-7","uid":"old-comment-41","author":{"email":"grace@example.com","name":"Grace Hopper","agent":false,"manager":true},"body":"Confirmed, the menu reads an old price list.","internal":false,"created_at":"2025-03-02T09:00:00Z"}
```

[The bundle format](../reference/formats.md#importing-cards) lists every type and field, with a complete example.

Keep these in mind while you write the exporter:

- A key's prefix must match its kind (`BUG` bug, `FTR` feature, `IMP` improvement, `ASK` question, `TSK` task, `VID` video), and P99 numbers all kinds in one sequence, so no two cards may share a number, even across kinds.
- Give every comment and attachment a `uid` that stays the same between runs: that is how a second run knows what it already sent.
- Put a card in one of the six lanes with `lane`: `new`, `planned`, `in-progress`, `validating`, `releasing` or `done`. Without it, `status` decides: `inbox` in `New`, `doing` in `In progress`, `review` and `done` in `Done`.
- P99's own limits apply: a title of 1 to 200 characters, a body of up to 20 000, files of up to 20 MiB and 30 per card, and each file's first bytes must match its `content_type`.

## 3. Check it

```sh
p99 import ./bundle --project "Storefront" --dry-run
```

`p99 import` first reads the whole bundle and checks every line; a problem is listed with its line number (`line 12: comment: body must be 1 to 20000 characters`) and nothing is sent. `--dry-run` then asks the Worker what would happen, type by type, new, existing and conflicts, and writes nothing.

## 4. Import

```sh
p99 import ./bundle --project "Storefront"
```

It sends the records in batches, uploads the files the Worker doesn't hold yet, links duplicates, recounts each card's comments and files, and ends with a summary per type. `--json` prints the summary as JSON and sends the progress lines to standard error.

Imports sign with the space's own key, so they run from the CLI only, and the daily limits never apply to them. New cards filed afterwards continue above the highest number in the space: after importing `BUG-7`, the next card is 8 or higher.

## 5. Make the Owners

A `manager` line imports nothing: it names an Owner, and P99's Owners are people with an Owner code or e-mails in the Worker's `MANAGERS` secret. The summary lists each Owner in the bundle who has neither yet, with the line that mints their code:

```sh
p99 invite example.com --owner --name "Grace Hopper" --email grace@example.com
```

## Run it again

An import can stop and run again at any point, and a second run of the same bundle changes nothing:

- a card whose key already exists with the same title is left as it is; with another title it is a **conflict**, listed and never overwritten;
- comments and attachments are matched by `uid`, events by card, kind and time, landings by card and host, reads by card and person.

The command exits with an error when there were conflicts. Import into a fresh space, or renumber the bundle, to avoid them.

## From Jira

`p99 import jira` reads issues from Jira Cloud, keeps them in a local cache, builds the bundle there and imports it. Jira is only read.

### 1. Make a Jira API token

Sign in at id.atlassian.com, open **Security**, then **API tokens**, and choose **Create API token**. Give it a name and copy it. P99 reads the login from the environment only, never from a flag or the config:

```sh
export JIRA_EMAIL=ada@example.com
export JIRA_TOKEN=<the token>
```

### 2. Look before you write

```sh
p99 import jira --site https://example.atlassian.net --jql 'project = SHOP' \
  --project "Example shop" --cache ./jira-cache --dry-run
```

It fetches every issue the search finds into `./jira-cache` (each issue's fields, history, comments and files), then shows the plan: how many cards, the lane each Jira status goes to, the Jira numbers a card in the space already holds, and the files that stay in the cache. Then it asks the Worker what would happen, and writes nothing to P99.

### 3. Fit it to your board

- `--person <accountId or e-mail>=<p99 e-mail>`, once per person, keeps who filed, who is assigned and who commented; everyone else becomes one person shown as John Doe (`--others` names its e-mail).
- `--lane '<Jira status>=<lane>'`, once per status, places that status; any other status lands by its Jira category: to do in `New`, in progress in `In progress`, done in `Done`.
- `--title-prefix '<component>=<text>'` puts text before the titles of a component's cards, such as `'API=[shop-api] '`.
- `--offset <n>` moves only the Jira numbers a card in the space already holds, by `n`: `SHOP-80` becomes `BUG-4080` when 80 is taken. Without it, a taken number stops the import before anything is sent.

Each card keeps its Jira number with the prefix for its kind (Bug `BUG`, Story and New Feature `FTR`, Improvement `IMP`, anything else `TSK`), starts with the Jira key and link, and carries the description and comments turned into Markdown, with the time each was written. A file of any type goes in; a file over 20 MB or past 30 on one card stays in the cache and is named in the card's text.

### 4. Import

Run the same command without `--dry-run`. A second run fetches only the issues that changed since the first, keeps the keys it gave, and changes nothing that already landed. `--download-only` fetches into the cache and imports nothing, to keep a copy of issues that are not moving to P99.


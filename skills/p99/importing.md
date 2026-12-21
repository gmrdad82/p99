# Importing cards

Bring a team's cards over from another tracker into a P99 space: from Jira Cloud with `p99 import jira`, from anything else with `p99 import <bundle-dir>`. Imports sign with the space's own key, so they run from the CLI only. `p99 import --help` and `p99 import jira --help` are the source of truth.

## Rules

- **The person drives, you run the commands.** Ask them which issues come over, where they land, and who is who. Then fetch, plan and dry-run, show them the plan, and run the real import only once they've said go.
- **The Jira login never enters the transcript.** `p99 import jira` reads the person's Atlassian e-mail and API token from `JIRA_EMAIL` and `JIRA_TOKEN` only, never from a flag or the config. Ask the person to set them in their own shell or pass them from their own secret store in the same command. Never echo, print, save or paste the token.
- **Jira is only read.** Nothing in Jira is changed or deleted, and an import never mails anyone.
- **An import can run again.** Cards whose key and title already exist are left as they are, comments and files are matched by their ids, and a cache keeps each issue's P99 key between runs. A stopped run is resumed by running the same command again.

## Getting a Jira API token

The person makes it themselves:

1. Sign in at id.atlassian.com, open Security, then API tokens.
2. Click Create API token, give it a name and an expiry date, and click Create.
3. Copy the token at once, because Atlassian shows it only once.

The same token reads Jira and Confluence. The person sets `JIRA_EMAIL` to the e-mail of that Atlassian account and `JIRA_TOKEN` to the token.

## From Jira, step by step

1. **Fetch first.** Run `p99 import jira --site <url> --jql '<search>' --cache <dir> --download-only`, for example with `--jql 'project = SHOP'`. It saves every issue, comment, history entry and file under `<dir>/<project>/<key>/`, with `issue.json` and `attachments/`. A second run fetches only the issues whose `updated` changed.
2. **Read the cache to plan.** From the `issue.json` files, list:
   - the people: `fields.reporter`, `fields.assignee` and each comment's `author`, with their `accountId` and `displayName`;
   - the statuses: `fields.status.name`;
   - the components: `fields.components[].name`.
   Then agree the mapping with the person:
   - `--person <accountId>=<p99 e-mail>` for each person who has a P99 code; everyone else becomes `--others`, shown as John Doe;
   - `--lane '<status>=<lane>'` for a status whose Jira category doesn't say where it belongs (lanes: `new`, `planned`, `in-progress`, `validating`, `releasing`, `done`);
   - `--title-prefix '<component>=[repo] '` when the space's titles carry a prefix.
3. **Pick the landing.** `--project <name>` files the cards in that project. Jira numbers are kept. If the space already holds some of them, `--offset <n>` moves only those, so pick an `n` above every number in the space and in Jira.
4. **Describe the cards that are only a screenshot.** Find the issues whose description is empty or a few words but which have image attachments. Look at each image and write a short description in `<dir>/<project>/<key>/notes.md`: what the screen shows, any error text quoted exactly, what the problem looks like and what to check. Keep passwords, tokens and other people's private details out of it. A `notes.md` goes in the card's text under the description, or in its place.
5. **Dry run.** Run the same command with your flags and `--dry-run`. It prints the cards, comments and files; the lane each Jira status went to; each number `--offset` moves; the files left out; and what the space would do, as new, existing and conflicting, type by type. Show the person that plan.
6. **Import.** On their word, run the same command without `--dry-run`. It ends with the counts. Read a few cards back with `p99 show <key>`, including one that only had a screenshot.

Files of any type go in. A file over 20 MB or past 30 on one card stays in the cache. Its card names it, says it's still in Jira and gives its place in the cache. A Jira issue closed as won't do, cannot reproduce, declined or iceboxed lands in Done marked `cross`, a duplicate as a duplicate, and any other closed issue as done with `check`.

## John Doe

John Doe (`@johndoe` on the board, behind the address `unknown@users.invalid`) stands in for anyone an import can't name: a Jira person not given with `--person`, and in a bundle a `reporter` or comment `author` with no e-mail, an empty or a malformed one, or an `assignee` that is not an e-mail. John Doe is never mailed and can't sign in; `p99 invite` refuses any `.invalid` address. He never shows: `p99 people` and the board's people, filters, pickers and mentions leave him out, his cards show no person (`assignee` and `changed_by` are null in `--json`), and his events show only what happened. The cards and comments stay as they are. To hand John Doe's cards to a real person, on the person's word run `p99 people rename unknown@users.invalid <their e-mail>`: every card he filed, comment he wrote, card assigned to him and event of his moves to that e-mail, under their name. It moves everything; to hand over a single card, `p99 assign <KEY> <username>` instead.

## From another tracker

Write a bundle: a folder holding `bundle.jsonl`, one JSON record per line (`item`, `comment`, `attachment`, `event`, `landing`, `read`), and the files the attachment records name. The import guide in P99's docs gives every field. Then run `p99 import <dir> --project <name> --dry-run`, show the person the counts, and run it again without `--dry-run` on their word. An item may carry `lane` with one of the six lanes. Its key keeps its number, and the prefix must match its kind (`BUG`, `FTR`, `IMP`, `ASK`, `TSK`, `VID`).

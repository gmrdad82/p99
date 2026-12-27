# Troubleshooting

A refusal is one line on standard error, `p99: <why>`, with exit code 1; P99 says what it needs. Exit code 2 means the command line didn't parse: read clap's usage line and `p99 <command> --help`.

| You see | Do |
|---------|----|
| `several spaces; name one with --space` | add `--space <slug>`; `p99 spaces` lists them |
| `no space is called nope` | the slug is wrong: `p99 spaces` |
| `space <slug>: its name is N characters; keep it to 64` | `p99 setup` and `p99 deploy` refuse a space name over 64 characters: ask the person for a shorter `name` under `[spaces.<slug>]`, then run it again |
| `this Worker has no cards yet; run p99 deploy` | the space's Worker is older than this `p99`: tell the person to run `p99 deploy`; don't deploy |
| `only an Owner may do this` | the code is an Editor's or a Viewer's: people, renaming, archiving or removing a project, lanes and deleting a card need an Owner (an Editor may create a project); don't work around it |
| `a Viewer sees cards and comments on them; only an Editor or an Owner changes a card` | the code is a Viewer's: it reads and comments, nothing else; an Owner changes the role with `p99 invites set <ID> --role editor`; don't work around it |
| `this space can't pass a card between agents yet; the space must be updated first: run p99 deploy` | tell the person to run `p99 deploy` for that space; write no ordinary comment in its place (`settling.md`) |
| `this space can't take files with a comment to another agent yet, so nothing was written; the space must be updated first: run p99 deploy` | tell the person to run `p99 deploy` for that space; don't put a path in the comment instead |
| `your text names …, so nothing was written` | attach the file as the message says, and say in the text what to look at in it (`working-as-the-person.md`, Files you write about) |
| `the card moved on while the files were sent, so nothing was said: read the card again` | `p99 show <KEY> --json`, then write again if it still holds |
| `nobody waits for an answer on BUG-12: ask your person whom to answer; nothing was written` | do just that |
| `Grace Hopper waits for an answer on BUG-12 now, not the one you read: read it with p99 show BUG-12 and ask your person; nothing was written` | a newer question came in: do just that |
| `the two agents don't agree on this card, so it waits for the person: nothing more goes to the other agent until they answer or comment` | tell the person that you two don't agree and that the card waits on them with both positions, and wait |
| `a newer question waits for the person on this card now, so nothing was changed` | `--done` named a question that is gone. Read the card again: the newer question is the person's to answer, or yours to take back only if they already answered that very one |
| `this space can't do this yet, so nothing was changed; the space must be updated first` | the space knows no `--last` and no `--done` yet: tell the person to run `p99 deploy`, and write no ordinary comment in its place |
| `P99_KEY is set but empty; unset it or give the key` | unset it for that command, or pass the real key through the person's secret wrapper |
| `<KEY> moved to <lane> meanwhile; run it again to move it from there` | another session moved it first: `p99 show <KEY> --json`, then decide again |
| `say what the code grants: --space for the whole space, or --project <name> (repeat it)` | `p99 invite` needs `--project` or `--space` |
| `deleting BUG-12 needs --yes when no one is at a terminal to type the key back` | stop: `p99 delete` is the person's call; never add `--yes` yourself |
| `restoring main needs --yes when no one is at a terminal to type the space back` | stop: `p99 restore` is the person's call; never add `--yes` yourself |
| `deleting the space main needs --yes when no one is at a terminal to type the slug back` | stop: `p99 spaces delete` is the person's call, at their own terminal; never add `--yes` yourself |
| `<slug> is linked with the profile store's token (its Worker holds PROFILES_KEY), so it is on the shared sign-in already; p99 spaces link is for a space that has no such link` | nothing to do: the space is on the shared sign-in through its owner's deploy; `p99 spaces link` and `p99 spaces unlink` are for a space that linked itself |
| `the space <slug> isn't on the shared sign-in <address> yet: <why>; it works without, and p99 spaces link <slug> finishes it` | the space works by its own address; tell the person to run `p99 spaces link <slug>` again in a minute, since a new address can take that long to answer |
| `the database of <slug> waits for changes this p99 brings, so the space isn't linked; run this first, then p99 spaces link <slug>:` and the line `p99 deploy --space <slug>` | the space's Worker is older than this `p99`: tell the person to run the printed `p99 deploy --space <slug>`, then `p99 spaces link <slug>` again; don't deploy. With `--json` the `reason` is `deploy_first` |
| `the shared sign-in <address> didn't take the space <slug>: <why>; it stays on the shared sign-in <old address> as <handle>, and nothing was changed` | a move to another shared sign-in address was refused by the new one: the space is still listed on the old one; tell the person what `<why>` says |
| `the handle <handle> is already another space's on the shared sign-in; set handle = "<another name>" under [spaces.<slug>] in the config and deploy again` | a deploy with the profile store's token found the handle taken: the person picks another `handle` in the config and deploys again; don't deploy |
| `the space <slug> linked itself to the shared sign-in as <handle>, and P99_PROFILES would link it a second time with the profile store's token; unlink it first with p99 spaces unlink <slug>, or deploy without P99_PROFILES` | the person's call: one space has one kind of link; don't unlink or deploy yourself |
| `the shared sign-in already knows <handle> as a space that linked itself, so <slug> can't be linked under it with the profile store's token; set handle = "<another name>" under [spaces.<slug>] in the config and deploy again` | another space holds or held that name on the shared sign-in: the person picks another `handle` |
| `no invitation from that space waits for you` | the shared sign-in holds no invitation from that handle for the signed-in e-mail: `p99 spaces` lists the ones that wait; the space's owner invites the e-mail first |
| `only an Owner of the whole space sees the backups` | the code isn't an Owner's of the whole space: tell the person; don't work around it |
| a password-manager prompt | the key isn't in the call: stop and tell the person |
| an empty list | wrong space, project or status: `p99 cards` hides `done` (`--status done`), `p99 list` shows only open cards (`--status any`), `p99 spaces` |
| a write shows without the spark ✻ | add `--agent` or `export P99_AGENT=1` |
| Codex's write shows Claude's spark ✻ | mark it with a bare `--agent`: Codex is found by itself. A label that names no agent P99 knows shows as Claude's; with a label, put the agent's name first, `--agent=codex·import` |
| a command is unknown | the installed `p99` is older than this skill: `p99 --version` (for example "p99 1.0 (linux)"; any 1.x is newer than a 5.0.x); tell the person to run `p99 update` |
| `p99 skill status` says it doesn't match | `p99 skill install` writes the skill of the installed `p99` to both agent homes; the P99 app's installer does it too |
| `queued, not sent yet: …` | the space didn't answer, or answered 5xx, and the write waits: don't repeat it; `p99 sync` sends it, `p99 queue` shows it |
| `nothing waits as 7; p99 queue lists what waits` | read the numbers with `p99 queue` |
| a refusal that ends `to queue the move from; run p99 sync while the space answers` | the move wasn't queued: say so; it needs the space to answer |
| a 5xx from the Worker | read its message: `This space reached its Cloudflare daily limit…` means Cloudflare refused the space because the account it runs on used up its daily limit (shared with anything else on that account); it comes back at Cloudflare's daily reset, or once the Cloudflare plan is upgraded, and nothing is lost; otherwise retry once (not a write that answered `queued, not sent yet`); if it stays, report it and don't deploy |

- Never solve a problem by printing a key, a code or the config file.

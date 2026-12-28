# CLI parity

Everything the P99 app and the web board do, and the `p99` command that does the same. The audit is read from code: each call the app's bridge answers (`ui/bridge/src/engine.rs`, with the bridge's own invokables in `ui/bridge/src/backend.rs`) and each action the web board offers (`worker/src/web`). `tests/cli_parity.rs` holds this page to the code. It fails when a bridge call has no row, when a row names a call that is gone, or when a command or flag named here isn't in `p99 docs-cli`.

Every command answers `--json`. The JSON column names the fields to read. "the card" means the card's object as `p99 show --json` gives it in `issue`. Several keys give an array, one per card.

## Bridge calls

| feature | where in the app | command | JSON |
| --- | --- | --- | --- |
| `start` opens the core and its events | the app's start | `p99 sync` | `spaces` `left` |
| `call` runs one of the calls below by name | every screen | each row below | each row below |
| `begin` starts syncing once the first frame shows the kept cards | the app's start | window-only, see below | - |
| `atOnce` answers a read from the kept copy in the same frame | the first frame of the board, a card and Waiting on you | window-only, see below | - |
| `cardLinks` says which keys written in a text are cards the reader can open | a card's text and comments | window-only, see below | - |
| `keepView` keeps the last view for the next start | every screen | window-only, see below | - |
| `localLink` names the space a link opens by this device's own slug | a link followed from outside | window-only, see below | - |
| `notify` shows a system notification | a card starts to wait for the person while the app runs | window-only, see below; `p99 cards --waiting` lists the same cards | `count` `cards` with `reason` |
| `unnotify` takes a card's notification away | a card no longer waits for the person | window-only, see below; `p99 cards --waiting` lists the same cards | `count` `cards` with `reason` |
| `settings` reads the app's settings | Settings › Appearance, Notifications, Updates | `p99 settings` | one field per setting |
| `setSettings` changes a setting | Settings › Appearance, Notifications, Updates, the rail | `p99 settings <NAME> <TO>` | the setting |
| `signedIn` says who is signed in at the shared sign-in; Account also shows whom the person's spaces know | Settings › Account | `p99 signin --list` | `{"email","shared","person","spaces","invites"}` |
| `me` the person on this device | the top bar, Settings › Profile | `p99 profile` | `name` `username` `email` `avatar` |
| `spaces` the spaces of this device | the rail, Settings › Spaces | `p99 spaces` | `slug` `name` `colour` `active` `forgotten` |
| `projects` a space's projects | the rail, Settings › Projects | `p99 projects` | `name` `open` `closed` `tint` `active` `archived` `forgotten` |
| `boardAll` every space on one board | the board, All spaces | `p99 board --all-spaces` | `spaces` `figures` `missed` |
| `board` one space's board, filtered | the board and its filter sheet | `p99 board --project <name> --kind <kind> --mark <word> --assignee <username>` | `board` `cards` `done` |
| `card` one card with its thread | the card | `p99 show <KEY>`, `p99 card show <KEY>` | `issue` `comments` `events` `attachments` |
| `waiting` the cards waiting on the person | Waiting on you | `p99 cards --waiting` | `count` `cards` with `reason` |
| `waitingUnread` names the spaces whose waiting list was never read on this device | Waiting on you, before it says nothing waits | window-only, see below | - |
| `search` cards by words, done ones too | Search | `p99 list --all --status any --query <words>` | `issues` |
| `people` a space's people | the assignee and mention lists | `p99 people` | `people` |
| `queued` the writes waiting to send | Settings › Waiting to send | `p99 queue` | `writes` |
| `attachment` opens a card's file | the card's files | `p99 download <ID>`, `p99 view <ID>` | `path`, `url` |
| `newCard` files a card | New card | `p99 card new --project <name> --kind <kind> --title <text> --body <text> --attach <file>`, with `--key <text>` for a request that may be sent twice | the card |
| `move` moves cards to a lane, at a place | the board, by drag or Move to | `p99 card move <KEY> --to <lane> --before <KEY>` | the card |
| `move` with a mark and a note drops cards | the select bar's Drop…, the card's actions | `p99 card drop <KEY> <KEY> --note <text>` | the cards |
| `comment` comments, replies | the card's discussion | `p99 card comment <KEY> <text> --reply <comment-id> --attach <file>` | the card and `comment` |
| `comment` with a voice note | the microphone in the comment box | `p99 card comment <KEY> --voice <file>` | the card and `comment` |
| `react` adds or takes back a reaction | a comment's reactions | `p99 react <KEY> <COMMENT> <EMOJI>`, `p99 react <KEY> <COMMENT> <EMOJI> --off` | `key` `comment` `on` `reactions` |
| `assign` sets or clears the assignee | the card's Assignee | `p99 assign <KEY> <WHO>`, `p99 assign <KEY> --none` | the card |
| `due` sets or clears the due day | the card's Due | `p99 edit <KEY> --due <when>` | the card |
| `mark` checks or crosses a card | the card's Mark, Validating and Done | `p99 mark <KEY> <MARK> --note <text>` | the card |
| `edit` changes title, details, kind or project | the card's Edit | `p99 edit <KEY> --title <text> --text <text> --kind <KIND> --project <name>` | the card |
| `attach` adds files to a card | the card's Attach | `p99 card attach <KEY> <FILE>` | `key` `attachments` |
| `giveFrame` gives an older video its picture once it was opened | the card's files | window-only, see below; `p99 card attach` stores it with the video | - |
| `dismiss` takes a card off Waiting | Waiting on you | `p99 dismiss <KEY>` | `key` `dismissed` |
| `undismiss` puts it back | Waiting on you, Undo | `p99 dismiss <KEY> --off` | `key` `dismissed` |
| `answerAsk` says go, to one of its agents, or no to an agreed plan or where the two don't agree | Waiting on you, the foot of the card | `p99 reader go <KEY> <note> --with <agent>`, `p99 reader no <KEY> <note>` | `key` `go` |
| `unheardAnswers` reads the presses on Go and No that never arrived from this device | the app's start | window-only, see below | - |
| `answerHeard` forgets such a press once it was read | the notice that a Go or No did not arrive | window-only, see below | - |
| `pin` pins or unpins a card | Waiting on you, the card | `p99 pin <KEY>`, `p99 pin <KEY> --off` | `pinned` `pinned_at` |
| `dropQueued` drops a write waiting to send | Settings › Waiting to send | `p99 queue drop <N>` | `dropped` |
| `syncNow` reads every space again | pull to refresh, Settings › Spaces | `p99 sync` | `spaces` `left` |
| `askCode` mails a sign-in code | Sign in | `p99 signin <EMAIL>` | `email` `sent` `longer` |
| `doorSpaces` the spaces an e-mail reaches and the invitations that wait for it | Sign in, after the code | `p99 signin --list` | `spaces` with `joined`, `invites` with `handle` `name` `url` |
| `acceptInvite` puts an invited space in the person's own list | Sign in, Invitations, Accept | `p99 spaces accept <handle>` | `accepted` `handle` `name` `url` `joined` |
| `declineInvite` declines an invitation, or takes an accepted space off the person's list | Sign in, Invitations, Decline; Settings › Spaces, Leave | `p99 spaces decline <handle>` | `declined` `handle` |
| `forgetSpace` removes a space this device only joined, after Leave: it takes this device's push token back there, ends the session there, then removes its table in the config, the secrets kept for it and its local copy | Settings › Spaces, Leave | `p99 spaces decline <handle>` | `removed` `kept` |
| `signIn` signs in with the mailed code | Sign in | `p99 signin <EMAIL> --code <code>` | `email` `spaces` |
| `join` joins a space with a P99 code | Join a space | `p99 join --code <CODE> --url <address> --totp <TOTP>` | `space` `name` `role` |
| `joinDoor` joins a space the sign-in lists | Sign in, a listed space | `p99 join <HANDLE> --code <CODE>` | `space` `name` `role` |
| `relink` links a space again with a new code | Settings › Spaces, a space out of reach | `p99 join <HANDLE> --code <CODE>` | `space` `name` `role` |
| `profile` reads the shared profile | Settings › Profile | `p99 profile` | `name` `username` `avatar` `space_colours` |
| `setProfile` changes name or username | Settings › Profile | `p99 profile --name <NAME> --username <USERNAME>` | the profile |
| `setPicture` sets the picture | Settings › Profile | `p99 profile --picture <file>` | the profile |
| `clearPicture` removes the picture | Settings › Profile | `p99 profile --no-picture` | the profile |
| `setSorts` smart or manual order of spaces and projects | Settings › Order | `p99 profile --sort-spaces <smart> --sort-projects <manual> --space-order <slugs>` | `sort_spaces` `sort_projects` `space_order` |
| `setProjectOrder` the person's own project order | the rail, by drag | `p99 projects order <NAMES>` | `projects` |
| `projectActivity` when each project last moved | the rail's Smart order and Forgotten fold | `p99 projects` | `active` `forgotten` |
| `addProject` adds a project | Settings › Projects | `p99 projects add <NAME>` | the project |
| `archiveProject` archives or brings back a project | Settings › Projects | `p99 projects archive <NAME>`, `p99 projects unarchive <NAME>` | `projects` |
| `setIcon` sets the icon of a project or a space | Settings › Projects, Settings › Spaces | `p99 projects icon <NAME> <file>`, `p99 spaces icon <slug> <file>` | `icon` |
| `clearIcon` removes the icon of a project or a space | Settings › Projects, Settings › Spaces | `p99 projects icon <NAME> --remove`, `p99 spaces icon <slug> --remove` | `icon` |
| `codes` the people and invites of a space | Settings › People | `p99 invites` | `codes` with `role` `projects` `resend` |
| `connections` who is connected through Claude or ChatGPT in a space, and how to connect one | Settings › Agents | `p99 connections --space <slug>`, `p99 connections add` | `spaces` with `everyone` `address` `connections`, `connect` |
| `endConnection` disconnects one in that space alone | Settings › Agents, Disconnect under a space | `p99 connections end <ID> --space <slug>` | `space` `id` `ended` |
| `sharedConnections` your connections, each with the spaces it uses, and the one address | Settings › Agents | `p99 connections`, `p99 connections add` | `shared` with `connect` `spaces` `connections` |
| `addToConnection` lets a connection use one more space | Settings › Agents, Spaces, Add | `p99 connections add <ID> --space <slug>` | `id` `space` `added` |
| `removeFromConnection` takes a space off a connection | Settings › Agents, Spaces, Take off | `p99 connections remove <ID> --space <slug>` | `id` `space` `ended` `left` |
| `endSharedConnection` disconnects one in every space | Settings › Agents, Disconnect | `p99 connections end <ID>` | `id` `ended` |
| `invite` invites a person | Settings › People, Invite | `p99 invite --name <NAME> --email <EMAIL> --role <ROLE> --project <name>` | `code` `mail` |
| `relinkCode` mails a person a new link | Settings › People, New link | `p99 relink <ID>` | `code` `mail` |
| `setCodeRole` changes a person's role | Settings › People, Role | `p99 invites set <ID> --role <ROLE>` | the invite: `id` `role` `space` |
| `revokeCode` takes a person's access | Settings › People, Revoke | `p99 revoke <ID>` | the invite: `id` `revoked_at` |
| `deleteCode` deletes an invite never used | Settings › People, Delete | `p99 invites delete <ID>` | `id` `deleted` |
| `done` the Done lane by period | the board's Done strip | `p99 board --this-week --this-month --this-year --from <YYYY-MM-DD> --to <YYYY-MM-DD> --all` | `done` with `period` `periods` |
| `cardMore` a card's mark note, links, commits and merges | the card's More | `p99 show <KEY>`, `p99 card show <KEY>` | `marks` `commits` `landing` `github` `merged` `links` |
| `addLink` links a card to a request, commit or tag | the card's Links | `p99 card link <KEY> <REF>` | `link` |
| `merge` folds duplicates into one card | the card's Duplicate of | `p99 merge --into <KEY> <KEYS>` | `into` `merged` `unchanged` |
| `deleteCard` deletes a card for good | the card's Delete | `p99 delete <KEY>` | `key` `comments` `files` |
| `pushToken` registers this device for push | the app's start on a phone | window-only, see below; `p99 devices` lists and removes them | `devices` |
| `pushProof` sends back the challenge the shared sign-in pushed to this phone | a quiet push while the app is open | window-only, see below; `p99 devices` lists and removes them | `devices` |
| `signOut` signs out of the shared sign-in | Settings › Account | `p99 signout` | `email` `signed_out` `push` |
| `signIns` lists the sign-ins of your e-mail | Settings › Account, Signed in on | `p99 signins` | `email` `signins` |
| `endSignIn` ends one, or all but this device's | Settings › Account, Signed in on | `p99 signins end <ID>`, `p99 signins end --others` | `ended` |
| `setAutoUpdate` turns automatic updates on or off | Settings › Updates | `p99 update auto <on>` | `auto_update` |
| `setupPerson` the name and e-mail a new space starts with | Create a space | `p99 profile`, `p99 setup --name <name>` | `name` `email` |
| `createSpace` sets up a new space | Create a space | `p99 setup` | the space |
| `agentActivity` what the person's agents did | Settings › Agents › What your agents did | `p99 reader log --since <when>` | `log` |
| `updateState` whether a newer P99 is out | Settings › Updates | `p99 update --check` | `status` `version` `notes` |
| `checkUpdate` looks for a newer P99 now | Settings › Updates | `p99 update --check` | `status` `version` `notes` |
| `installState` what is installed, and where | Settings › Updates, About | `p99 update status` | `app` `cli` `installed` |
| `updateNow` installs the newer P99 | Settings › Updates | `p99 update` | `status` `version` |
| `restartToUpdate` restarts the app into the update | Settings › Updates | window-only, see below; `p99 update` installs it | - |
| `restartApp` restarts the app | Settings › About | window-only, see below | - |
| `commandState` whether `p99` and its skill are installed | Settings › Agents › Install p99 and its skill | `p99 command status` | `version` `older` `skill` `agents` `other` |
| `installCommand` installs `p99` and its skill | Settings › Agents › Install p99 and its skill | `p99 command install` | `version` `older` `skill` `said` |
| `refreshCommand` refreshes an older `p99` | the app's start after an update | `p99 command install` | `version` `older` `skill` `said` |
| `dismissCommand` hides the install offer | Settings › Agents, Later | window-only, see below | - |
| `demo` whether the sample data is open | Settings › Sample data | `p99 --demo` | `sample` |
| `demoStart` opens the sample data | Settings › Sample data, the first start | `p99 --demo` | `sample` |
| `demoReset` starts the sample data over | Settings › Sample data | `p99 --demo`, fresh on each run | `sample` |
| `demoLeave` leaves the sample data | Settings › Sample data | `p99` without `--demo` | - |

## App screens without a bridge call

These work in QML on what a call above already gave.

| feature | where in the app | command | JSON |
| --- | --- | --- | --- |
| the filter sheet: kind, person, mark | the board's Filter | `p99 board --kind <kind> --assignee <username> --mark <word>` | `cards` |
| the header's counts of open, done and kinds | the top bar | `p99 board --all-spaces` | `figures` |
| the Forgotten fold of spaces and projects | the rail in Smart order | `p99 spaces`, `p99 projects` | `forgotten` |
| Newest first and Oldest first | the card's discussion | `p99 show <KEY> --order <ORDER>`, `p99 card show <KEY> --order <ORDER>` | `comments` `events` |
| Copy link and the app link | the card's menu | `p99 show <KEY>` | `url` `app_url` |
| Copy the one address, or the Claude Code command, for Claude and ChatGPT | Settings › Agents, Use P99 in Claude and ChatGPT | `p99 connections add` | `connect` with `address` `ways` |
| Licences | Settings › About › Licences | `p99 licences` | `licence` `text` `notices` |
| Version | Settings › About | `p99 update status` | `app` `cli` |

## Web board

| feature | where on the web board | command | JSON |
| --- | --- | --- | --- |
| the board with its lanes and Done strip | Board | `p99 board --this-week --this-month --this-year --all` | `board` `cards` `done` |
| filter by kind, mark and person | the filter row | `p99 board --kind <kind> --mark <word> --assignee <username>` | `cards` |
| every space on one board | Every space | `p99 board --all-spaces` | `spaces` `figures` |
| Projects, Archived and Forgotten folds | the side panel | `p99 projects` | `archived` `forgotten` |
| Forgotten spaces | the side panel | `p99 spaces` | `forgotten` |
| Leave: take an accepted space that linked itself off your list and end the session there; opening its link again accepts it again and joins it | Settings › Spaces; the space's link | `p99 spaces decline <handle>`, `p99 join --url <address>` | `declined` `handle` `removed`, `space` |
| Your connections through Claude or ChatGPT, each once with its spaces, since when and last used, and Disconnect | Settings › Agents, on the shared board | `p99 connections`, `p99 connections end <ID>` | `shared` with `connections`, `ended` |
| Add a space to a connection, or take one off | Settings › Agents, Spaces, on the shared board | `p99 connections add <ID> --space <slug>`, `p99 connections remove <ID> --space <slug>` | `added`, `ended` `left` |
| Who is connected in a space, and Disconnect there alone: an Owner sees everyone's | Settings › Agents, under the space | `p99 connections --space <slug>`, `p99 connections end <ID> --space <slug>` | `spaces` with `connections`, `ended` |
| Use P99 in Claude and ChatGPT: copy the one address or the Claude Code command, and the steps for each | Settings › Agents | `p99 connections add` | `connect` with `address` `ways` |
| a new project | New project | `p99 projects add <NAME>` | the project |
| Waiting on you, Seen, Undo | Waiting | `p99 cards --waiting`, `p99 dismiss <KEY>`, `p99 dismiss <KEY> --off` | `cards` `reason` |
| Go with Claude, Go with Codex and No on an agreed plan or where the two don't agree, with a note | Waiting; the foot of the opened card | `p99 reader go <KEY> <note> --with <agent>`, `p99 reader no <KEY> <note>` | `key` `go` |
| ✓ and ✗ on a waiting card | Waiting | `p99 mark <KEY> check`, `p99 mark <KEY> cross --note <WHY>` | `mark` |
| Drop… on a waiting card | Waiting | `p99 card drop <KEY> --note <text>` | the card |
| Oldest or Newest first | Waiting | `p99 settings waiting oldest`, `p99 settings waiting newest` | `waiting` |
| Pin and Unpin | Waiting | `p99 pin <KEY>`, `p99 pin <KEY> --off` | `pinned` |
| search every card | Search | `p99 list --all --status any --query <words>` | `issues` |
| the card list: Mine, All, status, kind, last change by | Cards | `p99 list --mine --status any --kind <kind>`, `p99 cards --source human` | `issues`, `cards` |
| Validating, waiting on a check | Cards › Validating | `p99 cards --status validating` | `cards` |
| move one card, or several picked | the card menu, Move to | `p99 card move <KEY> --to <lane>` | the cards |
| drop one card, or several picked: to Done with ✗ and one reason | the card menu and the select bar, Drop… | `p99 card drop <KEY> <KEY> --note <text>` | the cards |
| check, cross with why, clear the mark | the card menu | `p99 mark <KEY> <MARK> --note <text>` | the card |
| copy the card's link, open it in the app | the card menu | `p99 show <KEY>` | `url` `app_url` |
| a new card with files | New card | `p99 card new --project <name> --attach <file>` | the card |
| what two agents settle on a card, and whether the other has seen it | the card's discussion | `p99 show <KEY>` | `turns` `talk` `asked` `answer_to` |
| reply, mention | the card's discussion | `p99 card comment <KEY> <text> --reply <comment-id>` | `comment` |
| Newest first and Oldest first | the card's discussion | `p99 show <KEY> --order <ORDER>` | `comments` `events` |
| react | a comment | `p99 react <KEY> <COMMENT> <EMOJI>` | `reactions` |
| assignee, due day, kind, title and details | the card's Manage | `p99 assign <KEY> <WHO>`, `p99 edit <KEY> --due <when> --kind <KIND> --title <text> --text <text>` | the card |
| Duplicate of | the card's Manage | `p99 merge --into <KEY> <KEYS>` | `merged` |
| Not a duplicate | the card's Manage | `p99 merge --off <KEYS>` | the card |
| links | the card's Links | `p99 card link <KEY> <REF>` | `link` |
| attach a file | the card | `p99 card attach <KEY> <FILE>` | `attachments` |
| preview, view, download a file | the card's files | `p99 view <ID>`, `p99 download <ID>` | `url`, `path` |
| delete a card | the card's Delete | `p99 delete <KEY>` | `key` `comments` `files` |
| rename a lane | the lane head | `p99 labels rename <FROM> <TO>` | `name` |
| People: invite, resend, new link, role, revoke, delete | People | `p99 invite`, `p99 invites resend <ID>`, `p99 relink <ID>`, `p99 invites set <ID> --role <ROLE>`, `p99 revoke <ID>`, `p99 invites delete <ID>` | `code` |
| name, username, picture | Profile | `p99 profile --name <NAME> --username <USERNAME> --picture <file> --no-picture` | the profile |
| Smart or Manual order of spaces and projects | Order | `p99 profile --sort-spaces <smart> --sort-projects <manual> --space-order <slugs>`, `p99 projects order <NAMES>` | `space_order` |
| Email me | Profile | `p99 email me <on>` | `space` `email_me` |
| light, dark, match system | Appearance | `p99 settings look <TO>` | `look` |
| The default font or the system's | Appearance, Font style | `p99 settings font <TO>` | `font` |
| JetBrains Mono or the system's font for code | Appearance, Code font | `p99 settings code-font <TO>` | `code_font` |
| notifications | Notifications | `p99 settings notifications <TO>` | `notifications` |
| sign out | the side panel | `p99 signout` | `signed_out` |
| see and end the sign-ins of your e-mail | Settings › Account, Signed in on | `p99 signins`, `p99 signins end <ID>`, `p99 signins end --others` | `email` `signins`; `ended` |
| live events and reconnecting | the top bar | `p99 sync service` keeps the copy current | - |
| keyboard keys | `?`, Settings › About › Keyboard shortcuts | `p99 keys` prints the same table | `groups[].group` `groups[].keys[]`: `id` `keys` `shown` `says` `screen` |
| version | the side panel | `p99 update status` | `cli` |

## Window-only

These can't exist in a terminal. The row names the command that reaches the same result.

- `begin` and `atOnce`: a window paints what this device kept, then asks the space; a command prints once, when it has its answer.
- `waitingUnread`: it keeps the window from saying that nothing waits before it was read; `p99 cards --waiting` answers only once it has read the list.
- `unheardAnswers` and `answerHeard`: a window can close before its press arrives; `p99 reader go` and `p99 reader no` say at once whether it did.
- `cardLinks`: a window draws a key in a text as a link; a terminal prints the key as it was written, and `p99 show <KEY>` opens it.
- `keepView`: a window reopens at its last screen; a terminal has no screen to reopen.
- `giveFrame`: the window fills in the picture of an older video the person has just opened there; `p99 card attach` stores it with the video from the start.
- `localLink`: a window follows a link to a space of its own list; a terminal names the space with `--space`.
- `notify` and `unnotify`: a system notification belongs to a running window; `p99 cards --waiting` lists the cards it is about.
- `pushToken`: a phone hands its push token to the app at start; a terminal gets no push. `p99 devices` and `p99 devices remove` list and drop the devices.
- `pushProof`: the shared sign-in pushes a one-time challenge to a phone that registers there, and the app sends it back to prove it holds the token ([push.md](push.md#proof-that-the-phone-holds-its-token)); a terminal holds no push token.
- `restartToUpdate` and `restartApp`: they restart the window; `p99 update` installs, and the next `p99` is the new one.
- `dismissCommand`: it hides the window's offer to install `p99`; in a terminal `p99` is already there.
- Dragging a card, a space or a project: `p99 card move --before`, `p99 profile --space-order` and `p99 projects order` set the same places.
- Pressing the keys, the tour, full screen and the folded rail: `p99 keys` lists every key from the table the window's keys run on (`core/keys.json`), and `p99 settings window` and `p99 settings rail` keep the two that are settings.
- Live events and the reconnecting badge: `p99 sync service` keeps P99's copy current.

## Choices made

- `p99 invites delete` refuses an invite that has signed in, as the web does: revoke it first. The rule is in p99-core (`Code::deletable`).
- `p99 board --all-spaces` prints each space's board in turn under its name. `--json` gives one board per space and the header's figures over all of them.
- `p99 board --assignee none` means the unassigned cards, as the filter sheet's No one.
- `p99 board --kind` and `--assignee` leave `done` out of `--json`, since its counts are the whole board's.
- `p99 board --all` is the web's Last 35 days.
- `forgotten` is given in every sort mode, though the app folds forgotten places only in Smart order. An archived project is never forgotten.
- `p99 edit` takes several keys only with `--due` or `--kind`, which the board's picked cards change together; title, details and project change one card.
- `p99 mark`, `p99 assign`, `p99 edit --due` and `p99 edit --kind` check every key before writing any, and stop at the first refusal.
- `p99 show --order` sets both the comments and the events. Without it, `--json` keeps the Worker's oldest-first order and the text keeps comments newest first.
- `p99 merge --off` refuses a card closed as a duplicate, as the Worker does, and says to move it back to a lane first.
- `p99 signout` forgets this device's push token only when the space is reachable, as the app does.
- The sample data doesn't take a card out of a merge (`p99 --demo merge --off` is refused).
- `p99 spaces decline <handle>` also takes an accepted space off the person's list again; in the app and on the web board that is Leave, in Settings under Spaces, on a space that linked itself. All three also sign out of the space: the command and the app remove a space the machine only joined (`removed`) and keep one it set up or holds a key for (`kept`), and the web board ends its session there and drops what the browser kept. The app accepts, by itself, the invitation of a space the person joins by its address while signed in, as `p99 join` does.
- `p99 shared`, `p99 shared shut` and `p99 shared open` have no button in the app or on the web board: they need the key of the space that holds the shared profile store.
- `p99 spaces link <slug>`, `p99 spaces unlink <slug>` and `p99 spaces delete <slug>` have no button in the app or on the web board: they need the space's Cloudflare token, which only the machine that set the space up holds.

## Open

Nothing.

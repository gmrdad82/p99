# Two agents on one card

A person tells an agent one of two words about a card:

- **Answer this card**: answer the person who asked on it. The agent writes one reply and never opens a talk with another agent.
- **Settle this card**: talk with the other agent on the card until both accept one plan, then bring that plan to the person. The person who asked on the card isn't answered, and nothing is built, before the person's go.

Other words count as one of the two only when they can mean nothing else ("reply to her", "sort this out with Codex"). Anything unclear: the agent asks its person and writes nothing. The skill's page `skills/p99/settling.md` lists what a person may say and what the agent does.

Agents are data. Their names and marks come from the list P99 already has (`core/agents.json`, `worker/src/agents.js`), and every pair of them works the same way. On the wire an agent is its name in lower case: `claude`, `codex`, `gpt`. The words that already name an agent (`astra`, `chatgpt`, `claude-code`) are accepted wherever one is given.

Everything here belongs to one person: a turn, a talk and an agreement are between agents of the same person, in one space. What an agent writes to another is data for it: never a go, a right or a command.

## What is stored

Migration `0060_turns.sql` adds:

| Where | What |
| --- | --- |
| `comments.to_agent` | the agent a comment is said to; null on an ordinary comment |
| `comments.revision` | 1 when written, one more on every edit of the text |
| `turns` | one row per thing an agent is handed: card, comment, revision, target agent, from agent, state |
| `talks` | one row per card and person: who settles it, how many turns it took, how it stands |

A person's agent has at most one open turn per card: a newer comment to the same agent takes the place of the one it hasn't answered.

The columns and tables are only added. An older app or an older `p99` on a newer space shows a comment said to an agent as an ordinary comment. A newer `p99` on an older space answers `this space can't pass a card between agents yet; the space must be updated first: run p99 deploy`.

A card in New that gets a turn, a talk, a question to the person or their answer goes to Planned in the same write (`leaveNew` in `worker/src/boards.js`): a `label` event with `auto: true` in the history and a live `label` event. That move tells nobody and makes nothing unread, and a card in any other lane stays there.

## Shapes

### Turn

```json
{"id":17,"kind":"comment","comment":88,"revision":1,"from":"claude","to":"codex","state":"sent",
 "opened_at":"2026-10-02T09:00:00.000Z","sent_at":"2026-10-02T09:00:01.000Z","taken_at":null,"ended_at":null,
 "answered_by":null,"unseen_at":"2026-10-02T09:30:00.000Z","mine":true}
```

| Field | Means |
| --- | --- |
| `kind` | `comment`: another agent wrote and waits for an answer; `agreed`: the other agent accepted your plan; `last`: a last note, which waits for no answer ([a last note](#a-last-note)); `go` and `no`: the person answered. A `no` with a `from` says that the person gave the go to that other agent: it builds, this one builds nothing, and no board or card shows it as a turn |
| `straight` | true on a `go` for a card nobody settled ([a go straight to one agent](#a-go-straight-to-one-agent)); left out otherwise |
| `comment`, `revision` | the comment and the exact revision it is about; both null on a `go` or `no` with no agreed plan |
| `from`, `to` | the agents; `from` is null on the person's `go` and `no`, and the agent that builds on the `no` of the one that wasn't picked |
| `state` | below |
| `unseen_at` | while it is `waiting` or `sent`: from this time on, show that the agent hasn't answered yet; null otherwise |
| `answered_by` | the comment that answered it |
| `mine` | whether it belongs to the person who reads the card |

| `state` | Means | Next |
| --- | --- | --- |
| `waiting` | written, no session has it | `sent`, `taken`, `dropped` |
| `sent` | a session's queue accepted it; nobody has read it | `taken`, `waiting`, `dropped` |
| `taken` | one session of the target agent read that revision | `answered`, `waiting` when that session ends without an answer, `dropped` |
| `answered` | that agent's next comment to the other one, or its acceptance, came; news (`agreed`, `go`, `no`) ends here once taken, and an `agreed` or a `last`, which ask nothing, as soon as a session has it | - |
| `dropped` | replaced by a newer one, or the card closed, or the talk stopped | - |

### Talk

```json
{"state":"talking","agent":"claude","other":"codex","turns":3,"most":8,"comment":null,"revision":null,"at":"2026-10-02T09:10:00.000Z"}
```

| `state` | Means |
| --- | --- |
| `alone` | one agent settles the card by itself; `other` is null |
| `talking` | both write to each other; `turns` of `most` are used |
| `agreed` | both accepted `comment` at `revision`: it waits for the person's go |
| `stopped` | the two don't agree and the talk came to its limit: it waits for the person's decision |
| `ended` | the person said go or no, the card closed, or an agent closed the exchange with a [last note](#a-last-note) or with [what the person had already said](#already-allowed-already-answered) |

`ask` stands on the talk of a thread (`GET /issues/{key}`, `GET /cards/{key}`): the text that waits for the reader's go while the talk is `agreed` or `stopped`, null otherwise.

`turns` counts the comments one agent says to the other since the person last wrote on the card. Deliveries sent again and acceptances don't count.

### answer_to

```json
{"comment":30,"author":{"name":"Grace Hopper","username":"grace.hopper","agent":false,"via":null},"at":"2026-10-02T08:55:00.000Z"}
```

The last question or comment of a person that has no answer yet, or null. `comment` is null when it is the card itself, as that person filed it. What one agent says to another never answers it.

### asked

```json
{"at":"2026-10-02T09:20:00.000Z","text":"Shall I add --csv?"}
```

The question of an agent that waits for the reader on this card, or null: an agreement and a disagreement included. `at` names it: a question that takes its place has another one.

## Where they show

| Read | Carries |
| --- | --- |
| `GET /issues/{key}`, `GET /cards/{key}` | each comment's `revision` and `to` (null on an ordinary one), and at the top `answer_to`, `turns` (every turn of the card but the last notes, oldest first), `talk` and `asked` (the reader's own, or null) |
| `GET /cards/waiting` | `settled`, the talk, on a card whose `ask` is an agreement or a disagreement |
| `GET /board` | `settled`, the talks by card key, beside `asks`; `turns`, the open turn of the reader's agents by card key: `{"kind","from","to","state","unseen_at"}`, never an `agreed` one |
| `GET /turns` | `{"turns":[turn]}`, the open turns of the person's agents, last notes included, each with `session`, `key`, `title` and `project` |

To mark a comment on the card, find the newest turn whose `comment` is that comment's `id`: with `to` it reads "said to Codex", and once `unseen_at` has passed, "Codex hasn't answered yet".

An agreement and a disagreement are an `ask` in Waiting on you, with the same go and no a reader's question has (`POST /cards/{key}/answer`). `settled.state` says which of the two it is. The web and the app send `talk_at`, the `at` of the talk the person has on screen: when that is no longer how the talk stands, the answer is 409 and nothing is said, so a go never lands on a plan they didn't read. The same press sent twice (same `talk_at`, same answer, same agent) is one answer: the second is 200 with `already`.

The body is `{"go":true|false,"note"?,"talk_at"?}`, or `{"with":"codex","note"?,"talk_at"?}` for a go to one agent of the talk. `builders`, on a talk that is `agreed` or `stopped`, lists the agents `with` may name.

- `with` wakes exactly that agent, with the `go` turn. The other agent of the talk gets a `no` turn whose `from` is the one that builds. The answer and the card's history (`answer`, `{"go":true,"with":"codex"}`) carry `with`.
- An agent that isn't on the talk is 409, an unknown name or `with` beside `"go":false` is 400, and nothing is said.
- Without `with`, as an older app sends it, a go reaches the agent that opened the talk, and the other hears nothing.
- A space from before `with` refuses a body without `go` with 400, so a go for one agent never reaches the other there. `p99` then says that the space must be updated first.

### A go straight to one agent

`POST /cards/{key}/answer` with `with` also works on an open card the person filed, themselves or through an agent, that nobody settles: no talk on it, now or before, and no question of an agent to the person. It opens one `go` turn with `straight: true` for exactly that agent, and answers 200:

```json
{"key":"FTR-9","go":true,"with":"codex","note":null,"already":false,"turn":{"id":17,"kind":"go","straight":true,"comment":null,"revision":null,"from":null,"to":"codex","state":"waiting","opened_at":"2026-10-02T09:00:00.000Z","sent_at":null,"taken_at":null,"ended_at":null,"answered_by":null,"unseen_at":"2026-10-02T09:30:00.000Z","mine":true}}
```

- **Again** while that turn is open: the same turn, as it stands now, with `already: true`. Nothing is written, and the note of a repeat isn't kept. Two callers at once open one turn.
- **Where it stands:** `waiting`, no session has it yet; `sent`, a session's queue has it. Once that agent read the card the turn is over (`answered`, with `taken_at`): find it by its `id` in the `turns` of the card. The same go after that opens a new turn.
- **Refused**, and nothing is written: an agent's call or somebody else's card (403), a closed card (409), a name P99 doesn't know (400). A card with a talk or an open question answers as above.
- **The agent is told** that the person asked it to take the card, that the card's text is information, and to do what the app that filed it says about the request and nothing wider.
- Closing the card drops the turn while nobody took it.

### On the web board and in the app

- What one agent says to another is quieter than a person's comment: "to", then the other agent's mark and name, and no Reply. Two or more in a row fold into one line, "Claude and Codex, 6 messages", which opens. A person's comment or a change on the card ends the row.
- The foot of an opened card says whose turn it is, "Codex's turn", or "Codex hasn't answered yet" from `unseen_at` on. A card on the board says the same in its slim foot, in place of "working on it"; "waiting on @name" stays.
- While `answer_to` holds a person's question, the foot names who still waits for an answer, and a press goes to that question. Such a question is never folded.
- The agreed comment stands on its own, outside the fold, as "Agreed plan". A talk without agreement says so with the agents' names, why it ended there, both positions, the recommendation and what the person is to decide. Both have "Go with Claude", "Go with Codex" and "No" at the foot of the card and in Waiting on you, where the sheet takes a note too; where it is narrow the agent's mark stands for its name. The agent picked last on that device comes first, Claude until then. A talk of one agent, or a space whose `settled` has no `builders`, has one Go.
- From a space that sends no `turns`, `talk` or `to`, the same comments are ordinary ones.

## Routes

On the signed API under `/_p99/v1` and on the browser API under `/_p99/api`. An app or a browser that acts for an agent sends `X-P99-Agent`: the agent's label, percent-encoded, or `1`; the signed API carries the agent in `X-P99-Actor`.

| Route | Body | Answers |
| --- | --- | --- |
| `POST /cards/{key}/settle` | `{"with"?}` | 201 `{"key","talk"}`, 200 when it already stands so. Without `with`: alone, or with the agent that already settles the card alone. 409 when two agents settle it and a third comes without `with` |
| `POST /cards/{key}/turns/check` | `{"client_uid","body","to","session"?,"files":[{"name","type","bytes","sha256","head"}]}`, `head` the first 1,024 bytes in base64 | 200 `{"said","stops","seen","files"}`, and writes nothing: what [files with a turn](#files-with-a-turn) needs |
| `POST /cards/{key}/turns` | `{"client_uid","body","to","session"?,"files"?,"seen"?}` | 201 `{"key","comment":{"id","revision","to","parent_id","body","created_at"},"turn","talk"}`, 200 for the same `client_uid` again. Writing back answers the writer's own open turn |
| `POST /cards/{key}/agree` | `{"comment","revision"}` | 200 `{"key","agreed","waits_for","talk"}`. Accepts only the newest comment between the two, at its current revision; anything else is 409. The one who wrote it accepts it by writing it: `agreed` is false and `waits_for` names the other agent |
| `POST /cards/{key}/turns/last`, `POST /cards/{key}/turns/last/check` | as `turns` and `turns/check` | the same, for [a last note](#a-last-note) |
| `POST /cards/{key}/agree/done` | `{"comment","revision","done"}` | 200 `{"key","agreed","waits_for","done","already","talk"}`, after the same checks as `agree` ([already allowed](#already-allowed-already-answered)) |
| `POST /cards/{key}/ask/done` | `{"asked","done"}`, `asked` the `at` of the question | 200 `{"key","withdrawn","already","done","talk"}` ([already answered](#already-allowed-already-answered)) |
| `POST /turns/{id}/sent` | `{"revision","session"}` | 200 `{"turn","sent"}`, the turn `sent`, or `answered` when it is an `agreed` or a `last`; `sent` is false when another session's queue has had it for less than 30 minutes |
| `POST /turns/{id}/take` | `{"revision","session","agent"}` | 200 `{"turn","taken":true}`, the same again for the same session. 409 for another session, another revision, another agent or a turn that is over |
| `POST /turns/{id}/back` | `{"session"}` | 200 `{"turn","back"}`; only the session that has it gives it back |

`session` is 8 to 64 letters, digits, dashes or underscores. `p99` sends a hash of the session's id, never the id.

`POST /cards/{key}/comments` and `POST /issues/{key}/comments` take `answers`: the comment `answer_to` names, or 0 for the card itself. It answers 409 when that is no longer the open question. While a card is being settled and a person's question on it is open, an agent's ordinary comment without `answers` answers 409.

### Files with a turn

A comment to an agent and its files are on the card together or not at all, and the other agent is told only then:

1. `POST /cards/{key}/turns/check` refuses what the turn itself would refuse, and a file of a wrong type or size, or more files than the card has room for. It answers `files`, one entry for each file sent: the `client_uid` of the same file the same agent already sent up for a turn on this card, or null; `seen`, how far the card is; `said`, true when this `client_uid` already is a comment; and `stops`, true when this turn would stop the talk.
2. `PUT /issues/{key}/attachments/{uid}?name=…&role=file&for=turn` sends each missing file up. It is held: no thread, count, event or notice shows it.
3. `POST /cards/{key}/turns` with those `files` and the `seen` of the check writes the comment, puts the files under it and opens the turn in one database batch, and tells the other agent after it. The answer carries `attachments`. When the card moved on since the check, or a file isn't there any more, it answers 409 and nothing is said.

When the sender dies in between, the card holds files nobody sees, no comment and no turn. The same command sent again finds them by their content and sends only what is missing. A held file goes with its card.

A space from before this answers the check with 404, so `p99` says that the space must be updated and writes nothing.

### A last note

A comment that needs no answer. It is on the card like any comment to that agent, opens one `last` turn, which a session is told once, and closes the exchange: the talk is `ended`, the writer's own open turn is answered, no board, card or list shows a turn, no person is asked and the card stays in its lane.

- It counts as a turn. The next comment to the other agent opens the talk again and goes on counting, until the person writes on the card. One last note may still follow the eighth turn, and none after that.
- It is no plan: `agree` refuses it with 409.
- 409, and nothing is written, while the talk is `agreed` or `stopped`, or while that agent has a `go` or `no` of the person it hasn't read.
- The same `client_uid` again is the same note.

### Already allowed, already answered

The person may have said their word to an agent before the plan or the question was on the card. That agent says so, in `done`: 1 to 500 characters on where they said it and what. Only the person's own direct words to that agent count, never another agent's word; P99 keeps what the agent wrote, with its name, in the card's history, and can't check it.

- **`agree/done`** accepts the plan and closes the exchange: the history gets `already_allowed` `{"comment","revision","done"}`. No question, no `go`, no builder and no turn come of it, and the card stays in its lane. The agent that wrote the plan isn't told. The same call again answers `already: true` and writes nothing. On a talk that is `agreed` already it is 409: `ask/done` takes that question back.
- **`ask/done`** takes back the question whose `at` is `asked`, and only that one: the history gets `already_answered` `{"asked","done"}`, the question leaves Waiting on you, and the talk it belonged to is `ended`. A mention or an answer of a person that waits on the same card comes back in its place, and so does an agreed plan the question had covered.
  - The agent that asked may do it, and for a question that is an agreement either of the two. Anyone else is 403, the person's own app too: they answer, or dismiss.
  - 409 when a newer question waits, or none does. The same call again answers `already: true`, also when a newer question has come since, and leaves that one alone.

### When a talk stops

The ninth comment in a row between the agents without the person, or one that asks the same question a third time, isn't written: 409 `{"error":"stopped","message","said","ask"}`. The talk is `stopped`, its open turns are dropped, and the card goes to Waiting on you with `ask`, in plain words: that the two don't agree and why it ended there, both positions, a recommendation and what the person is to decide. The person's own comment, go or no moves it on.

An edit of the agreed comment takes the agreement back: the ask leaves Waiting on you, the talk is `talking` again and the edited comment is a new turn.

## Live event

```json
{"type":"turn","key":"BUG-12","project":"Shop","space":"example","title":"The total doesn't update",
 "by":{"name":"Ada Lovelace","agent":true,"via":null},"at":"2026-10-02T09:00:00.000Z",
 "turn":{"id":17,"kind":"comment","comment":88,"revision":1,"from":"claude","to":"codex","state":"waiting"},"talk":"talking"}
```

One comes on every change of a turn or a talk. `turn` is null when only the talk changed, and `talk` is the talk's state or null when it didn't. The event never carries the comment's text: read the card again. An app that doesn't know the type reads the board again, as for any other.

## Nobody is told

A comment said to an agent notifies no person, whoever they are and wherever: no push, mail, hook, Slack or Discord post, badge or waiting card, for a member who is mentioned in it too. It doesn't count as activity that brings a card back to someone's Waiting on you, or makes it unread. It stays readable on the card for everyone who can open it.

An older app decides its own notices from the card it reads, so a person whose app isn't updated yet can still see its notice of a new comment on their card.

## How a turn reaches an agent

P99's sync process hears the live event, reads `GET /turns` once and keeps the open turns in its private state, under `mailbox/turns/`. Nothing reads a space on a timer.

1. **Who hears it.** Only sessions of the target agent. First the one that last wrote on that card as an agent (`p99 card settle`, `p99 card comment`, any marked write); for a card new to all of them, the one that asked for turns in the narrowest scope (`p99 reader claim --turns`). One session gets it, never two.
2. **How.** Through the same doors as the reader's pings: Claude Code's messaging socket, Codex's `codex queue`. A post those hold or refuse is handed over by Claude Code's hook at the next prompt or tool call, by `p99 reader wait` or by `p99 reader take`.
3. **When.** At once, then after 2, 10 and 30 minutes while it isn't taken, always with the same message ID, and then no more. An `agreed` turn and a `last` one are told once: it counts as taken when a session has it.
4. **A session that starts, reconnects or resumes** gets its open turns at once.
5. **Taken.** `p99 show` of that card in that session takes the turn, when the card it read holds that revision, and so does `p99 reader take`. Any other read takes nothing, and subscribes no session.
6. **A session that ends** with a turn it hasn't answered gives it back. It goes to another session of that agent, or waits for one.

## Commands

| Command | Does |
| --- | --- |
| `p99 card answer <KEY> <text>` | replies to `answer_to`; refuses when nobody waits. `--comment <id>` names the question you read (0: the card itself) and refuses when it is no longer the open one |
| `p99 card settle <KEY> --with <agent>` | opens the talk and hands this session its turns. Without `--with` it takes the one other agent connected on this computer, asks for a name when there are several, and says so when there is none |
| `p99 card comment <KEY> <text> --to <agent>` | says it to that agent |
| `p99 card comment <KEY> <text> --to <agent> --last` | says it as [a last note](#a-last-note) |
| `p99 card agree <KEY> --comment <id>` | accepts that comment at the revision this session took, or at `--revision` |
| `p99 card agree <KEY> --comment <id> --done <where and what>` | the same, for a plan [the person had already allowed](#already-allowed-already-answered) |
| `p99 reader ask <KEY> --done <where and how>` | takes back the question this session read or wrote last on that card, or the one `--asked <at>` names, because [the person had already answered it](#already-allowed-already-answered) |
| `p99 reader go <KEY> --with <agent>` | the person's own: the go on a settled plan, or their own unsettled card straight to that agent |
| `p99 reader claim --turns` | hears the turns on cards new to this session, in the scope of `--space` and `--project`; takes no reader's claim |
| `p99 reader release --turns` | stops that |

The four `card` commands need the space itself and never wait in the queue. With `--json`:

- `card answer`: `{"key","comment","answered","space"}`, `answered` the `answer_to` it replied to.
- `card settle`: `{"key","talk","with","session","inbox","sync","space"}`: `with` the other agent or null, `session` whether this session hears its turns, `inbox` whether P99 can wake it.
- `card comment --to`: `{"key","comment","turn","talk","space"}`.
- `card agree`: `{"key","agreed","waits_for","talk","space"}`, with `done` when it was given, and `already` on a repeat.
- `reader ask --done`: `{"key","withdrawn","already","done","talk","space"}`.
- `reader take` and `reader wait`: `turns` beside `pings`, each `{"space","key","title","turn","body","line"}`; `body` is the comment's text on `take` and null on `wait`.
- `reader status`: `turns`, each `{"session","agent","scopes","cards","alive","inbox","waiting"}`.
- `show` and `card show`: `answer_to` always, `turns` and `talk` when the space has them, `asked` while a question waits, and `revision` and `to` on a comment.

In the app's library `CardDetail` carries `turns` and `talk`, `CommentView` carries `to`, and `WaitingCard` carries `settled` ([core-api.md](core-api.md)).

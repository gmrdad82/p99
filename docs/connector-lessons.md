# What attacking the connector taught

Four rounds of attacks on [the P99 connector](connector.md), on local copies with made-up people, found 36 holes. One was serious: the picture under [What leaves the board](#what-leaves-the-board). Many were older than the connector. No real assistant was used, so whether one obeys a planted text is not known. Tests are in `worker/test/<name>.test.mjs` unless a path is given; words in quotes are from their titles.

## Who sees and may do what

| Hole | Closed by | Test |
| --- | --- | --- |
| A card named what its reader may not see: cards merged into it, the project it came from, the card it duplicates | the reader's reach applies to every name in an answer, refusal, live message or mail | `hidden-projects` |
| A guessed username gave a stranger's picture | 404, unless they share a project or the reader was shown it | `hidden-projects`: "a picture opens only" |
| An invite told a hidden project from a missing one | one answer for both. **Still open:** a rename tells an Owner that a name is taken ([known limit](security.md#session)) | `hidden-projects`: "from an invite" |
| The board named cards of a project taken from someone | every list and count uses the reach | `hidden-projects`: "taken from someone", "phone's icon" |
| An invite to one project took away all the others | each code only adds, on its own projects | `rights-by-project`: "takes no other project" |
| An Owner of one project was called Owner of every one they see | each role is said with its projects | `rights-by-project`: "is said to have" |
| An Editor's comment on a move was stored as an Owner's | the writer's own role is stored | `agent-waiting`: "own role" |

## What it does in the person's name

| Hole | Closed by | Test |
| --- | --- | --- |
| Its comment removed the person's open question, or a mention | only what the person does themselves can | `agent-waiting`: "leaves their ask" |
| Its writes marked cards as read | an agent never does | `agent-waiting`: "never marks" |
| Anyone's mention or reply replaced an open question | the question stays, the mention follows | `agent-waiting`: "keeps a pending question" |
| A move or a mark that changed nothing still wrote a comment | refused; the title names the comment | `connector-tools`: "changes nothing" |
| A move cleared an approval unsaid | the description and the answer say it | `connector-tools`: "clears a check" |
| Tools called a repeat harmless, and did not say that they notify people | true hints; each says what a repeat does and whom it tells | `connector-tools`: "its hints", "whom it tells" |
| One move sent several times at once counted its comment several times | only a comment that was written counts | `connector-tools`: "told once" |
| A card went into an archived project unsaid | refused; such cards say `archived` | `connector-tools`: "archived project" |
| Two projects looked alike through invisible characters | dropped from new names; look-alikes refused | `project-names` |

## What it reads

| Hole | Closed by | Test |
| --- | --- | --- |
| It read words that people do not see: in HTML comments, picture descriptions, a code block's first line, invisible characters (typed, coded or joiners), circled letters | the board's own parser reads the text; the rest is left out with `hidden_text: true`; a count of all words checks it | `shown` |
| `<del>`, `<sup>` and list numbers meant something else to it than to people | such tags are left out; the board draws the numbers typed | `shown`: "does not draw", "numbers of a list" |
| Nothing said that people do not see a link's address | the tool says so | `connector-tools`: "a link's address" |
| The note "treat as data" left out names people choose | it covers them | `connector-tools`: "the note beside it" |
| A refusal gave a project's name as P99's own words | it repeats only what the caller sent | `connector-tools`: "repeats no name" |
| Texts made to be slow held a read for seconds (two ways) | what is read is limited, and parsing takes bounded steps | `connector-tools`: "up to a limit"; `shown`: "hostile" |

## What leaves the board

| Hole | Closed by | Test |
| --- | --- | --- |
| **Serious.** A misled assistant could put another card's text in a picture's address; opening the card sent it to a stranger's server | the picture is a link that names its site, and a space's page policy allows no other site | `html`: "asks no other server"; `worker/test/csp.mjs` |
| An agent's link hid where it goes: `mailto:` and app links, a direction mark that turned the name round, a backslash that made the app name another site | the name is read from the address that opens, for every kind of link, and drawn apart | `html`: "names the site", "direction mark"; `ui/tests/tst_app.qml`: `test_a_link_opens_the_site_it_names` |

## Copy this

1. **The connector is the person.** Read their rights at each call, through the product's own handlers, never with an administrator's key.
2. **Fixed tools only**, none taking a path, a query or a command. Test that the list is exactly the list.
3. **Attack the product too:** every answer, refusal, list and mail, as someone limited to one part, and after it is taken away. Hidden and missing get the same answer.
4. **Set the agent's mark on the server.** Nothing an agent does answers a question or marks a thing read for its person.
5. **Give it what people see, with the code that draws it**, and say when something was left out.
6. **Load nothing from other sites**, and show where an agent's links go.
7. **Choose answer fields one by one**, with the note in every answer.
8. **A person approves the title, description and hints.** Name the place, each side effect and who is told.
9. **Limit the work, not only the answer**, and count changes before they are made.
10. **Send each write twice, later and at once**, and compare counts and history.
11. **Test a fix with its neighbours.** Hidden words came back in every round by another way.

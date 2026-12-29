# p99-core: the API the app calls

`p99-core` (folder `core/`, crate `p99_core`) is everything P99 knows that isn't a command line or a screen: the Worker client, the local copy (SQLite), sync, the offline queue, the config, people, search and sign-in. The `p99` command line is a thin layer over it, and the Qt app's Rust bridge (`ui/`) calls the facade below, `p99_core::api`.

Rules of the facade:

- Plain data only: every type is a `serde` struct or enum (`Serialize + Deserialize + Clone + Debug`), owned `String`s, `Vec`s, `Option`s, `PathBuf`s, no UI type. A bridge can hand any of them to QML as JSON (`serde_json::to_string`) or map them field by field.
- Reads are synchronous and answer from the local copy at once (no network on the calling thread). Writes are synchronous only as far as the queue: they validate, put the write in the local copy and the offline queue, and return; the outcome arrives as an `Event`.
- Changes come as `Event`s on one listener given at `open`, called from core's own threads. The bridge forwards them to the UI thread (a queued signal) and then reads again.
- One `Core` per process. It is `Send + Sync`; every method takes `&self`.
- Times are RFC 3339 UTC strings (`2026-12-19T08:00:00Z`); due days are `YYYY-MM-DD`.
- A card is named by `CardRef { space, key }`: `space` is the space's slug, `key` its key (`BUG-12`). `new_card` answers with the write's `client_uid`; `Event::CardFiled` carries the same uid and the key the card got (a temporary `~N` while it waits in the queue; the next `BoardChanged` shows its real key).
- Errors are `CoreError { kind, message }`; `message` is one sentence a person can read.

## Opening

```rust
pub struct OpenOptions {
    pub config: Option<PathBuf>,   // None: the same file `p99` uses (p99_core::config::path())
    pub data: Option<PathBuf>,     // None: the same local copy `p99` uses (p99_core::local::data_dir())
    pub offline: bool,             // true: never reach the network (fixtures, tests, a plane)
}

impl Core {
    pub fn open(
        options: OpenOptions,
        listener: impl Fn(Event) + Send + Sync + 'static,
    ) -> Result<Core, CoreError>;
    pub fn open_still(options: OpenOptions, listener: impl Fn(Event) + Send + Sync + 'static) -> Result<Core, CoreError>; // the local copy alone: no sync, no keychain
    pub fn begin(&self);                          // what `open` does after that: the keychain and the sync threads; a second call does nothing
    pub fn sync_now(&self);                       // ask every space to read again now
    pub fn close(self);                           // stops the sync threads; Drop does the same
}
```

`open` never waits on the network: it loads the config, opens the local copy and starts one sync thread per space (`p99_core::merged::Merged`) plus the live link to the Worker's hub. With no space in the config it still opens: `spaces()` is empty and the app shows sign-in or join.

The app opens with `open_still`, draws its first frame from the local copy, and calls `begin` after that frame, so neither the network nor the keychain stands in front of the first cards.

One parsed copy of each space stays in memory (`p99_core::local::Shelf`) and is read again only when the database file has changed since, so the board, its counts, the projects, the people and an opened card come from one reading. `at_hand(space)` says whether that copy is in memory and current, `space_slugs()` lists the spaces without reading a card, and `shelf_reads()` counts the readings. The app's bridge answers the reads of the page on show in the window's own turn (`at_once`): at the start in any case, later only when the copy is at hand.

`Board.read_at` and `Space.read_at` are `None` for a space this device has never read, and `waiting_unread()` lists the spaces whose waiting list it has never read. A screen says "no cards" or a count only once these say the answer is known.

## Sample data (demo mode)

```rust
impl Core {
    pub fn open_demo(listener: impl Fn(Event) + Send + Sync + 'static) -> Core; // the sample, no config, no network
    pub fn is_demo(&self) -> bool;
    pub fn reset_demo(&self) -> Result<(), CoreError>;  // the sample as it was; events say what changed
}
```

`open_demo` answers every method below from `core/demo/sample.json` (`p99_core::demo`): writes change it in memory and send their events, nothing is queued, sent or written, and sign-in, joining and invites refuse in one sentence. Dropping the `Core` drops the sample. [demo-mode.md](demo-mode.md) holds the whole shape.

## Reads

```rust
impl Core {
    pub fn spaces(&self) -> Vec<Space>;
    pub fn projects(&self, space: &str) -> Result<Vec<Project>, CoreError>;
    pub fn board(&self, query: &BoardQuery) -> Result<Board, CoreError>;
    pub fn card(&self, card: &CardRef) -> Result<CardDetail, CoreError>;
    pub fn card_links(&self, space: &str, written: &[String]) -> Result<Vec<Named>, CoreError>;  // which of the keys and links written in a text of that space are cards this person can open
    pub fn waiting(&self) -> Result<Vec<WaitingCard>, CoreError>;
    pub fn search(&self, query: &str) -> Result<Vec<CardSummary>, CoreError>;
    pub fn people(&self, space: &str) -> Result<Vec<PersonEntry>, CoreError>;
    pub fn connections(&self, space: &str) -> Result<Connected, CoreError>;  // who is connected through Claude or ChatGPT, asked from that space, never kept: Offline without a connection
    pub fn end_connection(&self, space: &str, id: i64) -> Result<(), CoreError>; // ends it in that space alone; never queued
    pub fn shared_connections(&self) -> Result<Option<Shared>, CoreError>; // the person's connections of the one connector with their spaces, asked from the shared board; None when not signed in there
    pub fn add_to_connection(&self, id: i64, space: &str) -> Result<Added, CoreError>; // asks the space for a one-time grant and hands it to the shared board
    pub fn remove_from_connection(&self, id: i64, handle: &str) -> Result<TakenOff, CoreError>; // `left` 0: it was the last space, so the connection ended
    pub fn end_shared_connection(&self, id: i64) -> Result<(), CoreError>; // ends it in every space
    pub fn me(&self) -> Vec<MeEntry>;
    pub fn queued(&self) -> Result<Vec<QueuedWrite>, CoreError>;
    pub fn attachment(&self, card: &CardRef, id: i64) -> Result<Option<PathBuf>, CoreError>;
    pub fn give_frame(&self, card: &CardRef, id: i64) -> Result<(), CoreError>;
    pub fn agent_activity(&self, since: &str) -> Result<Vec<AgentEntry>, CoreError>;
    pub fn settings(&self) -> Settings;
}
```

- `card` answers from the local copy when the card has been read before (`CardDetail::fresh == false`) and asks the space to read it again; `Event::CardChanged` follows when the read lands. A card never read before comes back with what the board knows (title, lane, people) and an empty thread, with `read: false`, then the event. A card this device doesn't have at all answers `NoCard` and is asked for at once: `CardChanged` follows when it arrives, `CardMissed` when the space says it has no such card.
- `waiting` is the space's own answer to `GET /v1/cards/waiting`, kept in the local copy: cards in Validating that carry no mark and are assigned to the signed-in person (or filed by them, when nobody is assigned), cards whose comments mention or reply to the signed-in person, and every open card with a due day, however far, that is assigned to them, or that they filed and nobody is assigned, unless its project is archived, minus what they dismissed (any of these, until something new happens to the card). The sync process reads it again after every change it reads (an ETag makes an unchanged answer a 304), once for a burst of changes, so it is instant and works offline; when that request fails the last list stays, and it is asked for again after each of the usual gaps, or after the reset when the space reached its daily limit; a dismiss still waiting in the queue already hides its card, and so does a mark for a card that waits as `validating`. `reason` is the server's: `ask`, `mention`, `reply`, `due`, or the lane (`validating`). There is no second definition in the client: an older space lists the cards due by tomorrow alone, and the client shows just those. Pinned cards come first, oldest pin first (`pinned: true`, `pinned_at`), then the cards with a due day, the most overdue or the soonest first, then the rest; the settings' `waiting` orders the rest, and two cards due on one day, by `waits_at`, else by their last change (`p99_core::waits::order`, which `p99 cards --waiting` uses too). On a card whose `reason` is `ask` the person's reader asks for their go, and `ask` holds its text (who wants what, and what the reader proposes); `answer_ask` answers it. A pin is the person's own and keeps its card here until it is unpinned, with `reason` `pinned` once nothing else holds it; it wins over a dismissal. A pin, unpin or taken-back dismissal still waiting in the queue already shows.
- `agent_activity` is `p99 reader log` for the app: what the person's agents did on this computer since `30m`, `12h`, `7d` or a date, oldest first. An `AgentEntry` has `at`, `what` (`ping`, `asked`, `answer`, `did`), `space`, `key`, `text`, for a ping its `reason` and `by`, and `agent`, the label of the agent that did it (absent for Claude).
- A `CardSummary` carries `handling: Option<Handling>` when the person's reader is on the card: `Handling { state: "working" | "waiting", on: Option<String>, at: String }`, shown "working on it" (for 30 minutes from `at`, or until the reader's next comment or move) or "waiting on @<on>" (until he answers, comments or dismisses). Core drops a working state older than 30 minutes, so a `Some` is always one to show.
- `search` matches words in titles, bodies and comments across every space, from the local copy's full-text index, newest first, at most 200.
- `spaces` lists the spaces in the person's own order when `sort_spaces` is `manual` (`space_order`, which names each space by its handle, the one the shared sign-in lists it under, and by the space's own slug when the config holds no handle; `set_sorts` takes the config's names and writes it so, an order written under a space's own slug is still read, and `p99 profile --space-order` reads and writes the same list), else by slug. The switcher, the sidebar's groups and All spaces all list them in this order.
- `attachment` gives the file's path in the local copy when it is there, else `None` and asks for it: `Event::AttachmentReady` follows. A video's frame is asked for under the video's id with a minus sign (`-41`), and `AttachmentReady` answers with the same; when it can't be read `Event::FrameMissed` follows and nothing is said to the person.
- `give_frame` is for a video with `frame: Some(false)` that the person has opened: when this device can read it, one picture of it is taken off the calling thread and stored in the space, and `Event::CardChanged` follows. Nothing follows when it can't. Call it only for someone who may write to the card. A video attached from this device has its frame taken with the upload (`p99_core::frame`).

```rust
pub struct Space {
    pub slug: String,          // "acme"
    pub name: String,          // "Acme Co": the space's own name, as GET /v1/space last said it, kept in space-names.json; the config's name until then
    pub tint: Option<usize>,   // the space's colour slot 0..=11, from the profile's space_colours (the web board's), keyed as space_order is: by the space's handle, else its own slug; a space without one takes the slot its slug hashes to (the next free one past it), saved by profile()
    pub me: Option<String>,    // the signed-in person's username in this space
    pub sync: SyncState,
    pub read_at: Option<String>,   // when the local copy last heard from the Worker
    pub board: Option<String>,     // the space's own board, for a space joined by its address: its card links open there
    pub icon: Option<PathBuf>,     // the space's icon, from the pictures cache; None until it is fetched, or with none set
}

pub struct Project {
    pub name: String,
    pub tint: usize,           // colour slot 0..=11; the same slot the web board uses
    pub archived: bool,
    pub cards: u64,            // open cards (every lane but Done)
    pub icon: Option<PathBuf>, // the project's icon, as the space's
}

pub struct BoardQuery {
    pub space: String,
    pub projects: Vec<String>, // empty: every project that isn't archived
    pub kinds: Vec<String>,    // empty: every kind; see KINDS
    pub marks: Vec<String>,    // empty: any; "check", "cross", "none"
    pub assignee: Option<String>,  // a username, or "" for nobody
    pub done: Option<usize>,       // at most this many Done cards, newest first; None: all
}

pub const KINDS: [&str; 6] = ["bug", "feature", "improvement", "question", "task", "video"];
pub const LANES: [&str; 6] = ["new", "planned", "in-progress", "validating", "releasing", "done"];

pub struct Board {
    pub space: String,
    pub lanes: Vec<LaneView>,  // always the six lanes, in order
    pub read_at: Option<String>,
    pub stale: bool,           // true while a newer read is on its way
}

pub struct LaneView {
    pub lane: String,          // one of LANES
    pub label: String,         // the space's own name for it ("In progress")
    pub cards: Vec<CardSummary>,   // in lane order (Done: newest first)
    pub total: usize,              // the lane's cards before the Done cut
}

pub struct CardSummary {
    pub space: String,
    pub key: String,
    pub kind: String,
    pub title: String,
    pub lane: String,
    pub project: Option<String>,
    pub tint: Option<usize>,
    pub assignee: Option<String>,          // username
    pub assignee_avatar: Option<PathBuf>,  // the picture in the local copy, when kept
    pub due: Option<String>,               // YYYY-MM-DD
    pub overdue: bool,
    pub mark: Option<String>,              // "check" | "cross"
    pub last: Option<Activity>,
    pub people: Vec<Activity>,             // everyone who took part, newest first, each person once alone and once per agent; the first is `last`. Empty from an older Worker: show `last`
    pub comments: Option<u64>,             // how many comments the card holds, a waiting one of ours counted; None when an older Worker or an older copy doesn't say, which isn't zero
    pub queued: bool,                      // a write of ours on it waits in the queue
    pub turn: Option<NextUp>,              // whose turn it is among the person's agents (`docs/turns.md`); None on a Done card and from an older Worker
    pub done_at: Option<String>,           // when it reached Done (Done cards only)
}

pub struct NextUp {
    pub kind: String,                      // "comment" | "go" | "no"
    pub from: Option<String>,
    pub to: String,                        // the agent whose turn it is
    pub state: String,                     // "waiting" | "sent" | "taken"
    pub unseen_at: Option<String>,         // from this time on: that agent hasn't answered yet
}

pub struct Activity {
    pub at: String,
    pub username: Option<String>,
    pub name: String,
    pub agent: bool,          // done by an agent on the person's behalf (the agent's mark)
    pub via: Option<String>,  // the agent's label, which names the agent (`docs/guides/agents.md`)
}

pub struct CardDetail {
    pub summary: CardSummary,
    pub page: Option<String>,           // the page the card was filed from
    pub filed_by: Option<Person>,
    pub assignee: Option<Person>,
    pub body: String,                   // markdown, as written
    pub body_html: String,              // the same, rendered to safe HTML (no script, no raw HTML, an outside picture as a link)
    pub comments: Vec<CommentView>,
    pub attachments: Vec<AttachmentView>,
    pub events: Vec<EventView>,
    pub created_at: String,
    pub updated_at: String,
    pub fresh: bool,                    // false: from the local copy, a newer read is coming
    pub turns: Vec<Turn>,               // what was handed to the person's agents, oldest first (`docs/turns.md`)
    pub talk: Option<Talk>,             // how two agents settle the card, the person's own; `ask` is what waits for their go while it is agreed, or for their decision while they don't agree (`stopped`)
    pub answer_to: Option<AskedView>,   // the last question or comment of a person that nobody answered yet
    pub read: bool,                     // false: this device has never read the card's text and comments, so they are unknown, not empty
}

pub struct AskedView {
    pub comment: Option<i64>,           // None: the card itself, as that person filed it
    pub author: Person,
    pub at: String,
}

pub struct Person {
    pub username: Option<String>,
    pub name: String,
    pub avatar: Option<PathBuf>,
    pub agent: bool,
    pub via: Option<String>,
}

pub struct CommentView {
    pub id: i64,
    pub parent: Option<i64>,
    pub author: Person,
    pub body: String,
    pub body_html: String,
    pub created_at: String,
    pub reactions: Vec<ReactionView>,
    pub attachments: Vec<i64>,
    pub to: Option<String>,    // the agent it is said to, such as "codex"; None on an ordinary comment
    pub voice: Option<VoiceView>, // a voice note
}

pub struct VoiceView {
    pub file: i64,             // the sound's attachment id
    pub ms: u64,               // its length
    pub alone: bool,           // nothing was typed with it: the body is only its label
}

pub struct AttachmentView {
    pub id: i64,
    pub name: String,
    pub content_type: String,
    pub bytes: i64,
    pub role: String,
    pub comment: Option<i64>,
    pub created_at: String,
    pub path: Option<PathBuf>,         // in the local copy, once it was opened or attached here
    pub frame: Option<bool>,           // a video: whether the space holds a frame of it; None for any other file, and from an older Worker
    pub seconds: Option<u32>,          // a video's length, once it has a frame
    pub frame_path: Option<PathBuf>,   // the frame in the local copy; `attachment` with -id asks for it
}

pub struct ReactionView {
    pub emoji: String,         // one of REACTIONS
    pub count: u64,
    pub mine: bool,
    pub by: Vec<String>,       // names of who gave it
    pub givers: Vec<Person>,   // the same people, each with the agent that reacted for them
}

pub const REACTIONS: [&str; 5] = ["👍", "👎", "👀", "✅", "🎉"];

pub struct AttachmentView {
    pub id: i64,
    pub name: String,
    pub content_type: String,
    pub bytes: i64,
    pub role: String,          // "screenshot" | "page" | "region" | "file"
    pub comment: Option<i64>,
    pub created_at: String,
    pub path: Option<PathBuf>, // kept in the local copy already
}

pub struct EventView {
    pub kind: String,          // "status", "assignee", "due", "mark", "title", ...
    pub actor: Option<Person>,
    pub at: String,
    pub said: String,          // one line: "moved it to In progress"
    pub detail: serde_json::Value,
}

pub struct WaitingCard {
    pub card: CardSummary,
    pub reason: String,        // "ask" | "mention" | "reply" | "due" | a lane
    pub ask: Option<String>,   // the reader's question, when reason is "ask"
    pub waits_at: Option<String>, // when a mention, reply or ask began to wait, from the board's `waits`; None when the Worker doesn't say
    pub settled: Option<Talk>, // the agents' talk, when the ask is their agreement ("agreed") or their disagreement ("stopped")
}

pub struct PersonEntry {
    pub username: String,
    pub name: String,
    pub avatar: Option<PathBuf>,
    pub role: String,          // "member" | "manager" | "owner"
    pub projects: Option<Vec<String>>,   // None: every project
    pub roles: Vec<RoleIn>,              // each role on its own projects, only when they differ by project; empty otherwise
}

pub struct RoleIn {
    pub role: Role,                      // "owner" | "editor" | "viewer"
    pub projects: Option<Vec<String>>,   // None: every other project
}

pub struct MeEntry {
    pub space: String,
    pub username: Option<String>,
    pub name: String,
    pub email: String,
    pub avatar: Option<PathBuf>,
}

pub struct QueuedWrite {
    pub n: u64,
    pub space: String,
    pub key: String,
    pub what: String,          // "move BUG-12 to Done", as `p99 offline` says it
    pub at: String,
    pub held: Option<String>,  // why it is held, when it is
}
```

## Writes

Every write goes through the local copy and the offline queue, exactly as `p99` does: offline, it is kept and sent when the space answers again. Each returns as soon as the write is queued. Reactions, dismissals (and taking one back), pins and kind changes queue too, each as the state to set (a reaction on or off, dismissed or not, pinned or not, the new kind), so sending one twice changes nothing; they show at once (the reaction in the thread, the card off `waiting`, the new kind on the board) and `p99 queue` lists them. A pin, an unpin and a taken-back dismissal wait in their own table, `outbox_newer`, which an older `p99` never reads, so it keeps reading and sending its own queue meanwhile.

```rust
impl Core {
    pub fn new_card(&self, card: &NewCard) -> Result<String, CoreError>;  // the client_uid; Event::CardFiled follows
    pub fn move_card(&self, card: &CardRef, to: &MoveTo) -> Result<(), CoreError>;
    pub fn comment(&self, card: &CardRef, comment: &NewComment) -> Result<(), CoreError>;
    pub fn react(&self, card: &CardRef, comment: i64, emoji: &str, on: bool) -> Result<(), CoreError>;
    pub fn assign(&self, card: &CardRef, username: Option<&str>) -> Result<(), CoreError>;
    pub fn set_due(&self, card: &CardRef, due: Option<&str>) -> Result<(), CoreError>;
    pub fn set_mark(&self, card: &CardRef, mark: Option<&str>, note: Option<&str>) -> Result<(), CoreError>;
    pub fn edit(&self, card: &CardRef, edit: &CardEdit) -> Result<(), CoreError>;
    pub fn attach(&self, card: &CardRef, files: &[PathBuf]) -> Result<(), CoreError>;
    pub fn dismiss(&self, card: &CardRef) -> Result<(), CoreError>;   // off my waiting list
    pub fn undismiss(&self, card: &CardRef) -> Result<(), CoreError>; // take that back
    pub fn pin(&self, card: &CardRef, on: bool) -> Result<(), CoreError>; // top of my waiting list, privately
    pub fn answer_ask(&self, card: &CardRef, go: bool, note: Option<&str>, talk_at: Option<&str>, with: Option<&str>) -> Result<(), CoreError>;
    pub fn drop_queued(&self, n: u64) -> Result<(), CoreError>;       // `p99 offline drop`
    pub fn add_project(&self, space: &str, project: &str) -> Result<String, CoreError>; // the name as made; an Owner or an Editor of the whole space, never queued
}

pub struct CardRef { pub space: String, pub key: String }

pub struct NewCard {
    pub space: String,
    pub project: String,
    pub kind: String,          // one of KINDS
    pub title: String,
    pub body: String,          // markdown
}

pub struct MoveTo {
    pub lane: String,          // one of LANES
    pub before: Option<String>,    // key of the card it lands above, in that lane; <space>/<KEY> for a card of another space
    pub after: Option<String>,     // and of the card it lands below
    pub note: Option<String>,
}

pub struct NewComment {
    pub body: String,          // markdown; @username mentions
    pub parent: Option<i64>,   // a reply
    pub files: Vec<PathBuf>,   // shown under the comment; left out of the JSON: none
    pub voice: Option<PathBuf>, // an .m4a or .ogg sound, five minutes at most: a voice note
}

pub struct CardEdit {          // None: unchanged
    pub title: Option<String>,
    pub body: Option<String>,
    pub kind: Option<String>,
    pub project: Option<String>,
}
```

`comment` with `files` reads and checks every file first (a file, not empty, at most 20 MB, at most 30 of them): one that fails is an `Invalid` naming it and nothing is written. Then it writes the comment and attaches the files to it. `CardChanged` comes once they are all up. When one fails, `WriteFailed` names it and the comment stays; calling `comment` again with the same words and files in the same run writes no second comment and sends only what is missing. With the space out of reach the comment and its files wait in the outbox together.

With `voice` the comment is a voice note and `body` may be empty: it then reads `Voice note, 0:42`. The sound is read during the call, so the caller may delete its file once `comment` answers. It goes up with the comment, never on its own, and waits with it in the outbox.

`answer_ask` is the go and no buttons on an agreed plan or where the two don't agree, on the card and in Waiting on you (the bridge's `answerAsk`), with `talk_at` the `at` of the talk on screen, so a go on a plan that changed meanwhile is refused, and `with`, on a go, one of the talk's `builders`: the agent that gets it (without it, the one that opened the talk): it is sent at once, not queued (offline it answers `Offline`), and the reader hears it as a ping of reason `owner-answer`. `mark` is `"check"`, `"cross"` or `None` (clear). `due` is `YYYY-MM-DD` or `None` (clear). `assign(None)` unassigns.

## Events

```rust
pub enum Event {
    BoardChanged { space: String },              // read board() again
    CardChanged { space: String, key: String },  // read card() again, if it is open
    CardMissed { space: String, key: String, reason: String },  // the space has no such card, or refused it
    CardFiled { space: String, client_uid: String, key: Option<String>, error: Option<String> },
    Said { space: String, text: String },          // a line for the status bar: a refusal, a held write, a hub note
    Sync { space: String, state: SyncState },
    Queue { count: usize },                      // writes waiting to be sent
    WriteFailed { space: String, key: String, reason: String },
    AttachmentReady { space: String, id: i64, path: PathBuf },
    FrameMissed { space: String, id: i64 },      // a video's frame didn't load; id as it was asked for, with its minus sign
    PeopleChanged { space: String },
    WaitingChanged { space: String },            // read waiting() again
    LinksChanged,                                // a key card_links left out turned out to be a card: read card_links() again
    SpacesChanged,                               // a space's own name or slug changed, or a join accepted a space at the shared sign-in: read spaces() and door_list() again
    Notice(Notice),                              // only while notifications are on
    UpdateAvailable { version: String },         // auto-update off: a newer P99 is out
    UpdateStaged { version: String },            // auto-update on: it is downloaded; restart to use it
    UpdateFailed { why: String },
}

pub enum SyncState {
    Connecting,
    Live,                      // the hub's live link is up: changes arrive at once
    Polling,                   // no live link; reading on a timer
    Offline { reason: String, back_at: Option<String>, refused: bool },   // a daily limit sets back_at to the next 00:00 UTC, and the reason is reach::PAUSE; refused: the space no longer accepts this device's key or code
}

pub struct Notice {
    pub space: String,         // "" for an update notice
    pub key: String,           // "" for a backlog or update notice
    pub project: Option<String>,
    pub kind: String,          // a ping's kind ("mention", "reply", "assigned", "go", ...), "backlog", "update-available", "update-staged"
    pub title: String,         // the card's title, "No reader listens" or "Version 1.8.0 is out"
    pub body: String,          // "Ada Lovelace mentioned you on BUG-12 ..."
}
```

`Event` serializes with `#[serde(tag = "event", rename_all = "kebab-case")]`, so its JSON is `{"event":"board-changed","space":"acme"}`. Notices are decided in core; showing them is the app's, through pito_notify (`ui/bridge/src/notices.rs`): D-Bus on Linux, UserNotifications on macOS, a toast on Windows, never a sound, one notice per card (`<space>/<KEY>`) with bursts of more than 3 a minute collapsed into "N updates", and a click that focuses the window on the card. Phones show none. The sync process sends one when a card starts to wait for the person, by the same rule as a phone's banner ([push.md](push.md)): a question, a mention, a reply, a card to check, a due day (`core/src/news.rs` compares the board with the one it read before). The pings it writes for the reader are another thing and show nobody a notice. The app takes a card's notice away when the card leaves the waiting list. It also sends one per project when pings have waited more than 30 minutes with no reader claiming them ("3 events wait for a reader in Payroll"), and one when an update is out or staged; a face that joins later hears the latest update again.

## Sign-in and joining

```rust
impl Core {
    pub fn ask_code(&self, email: &str) -> Result<Asked, CoreError>;   // mails a sign-in code; `capped` when the day's mail limit may have stopped it (door::MAILS_CAPPED), `longer` when it was asked for more than once today, so the mail may hold a longer code
    pub fn sign_ins(&self) -> Result<Vec<SignIn>, CoreError>;           // every sign-in of this e-mail at the shared board, this device's marked `current`
    pub fn end_sign_in(&self, id: Option<&str>) -> Result<u64, CoreError>; // ends one, or with None every one but this device's; how many ended
    pub fn sign_in(&self, email: &str, code: &str) -> Result<Vec<DoorSpace>, CoreError>;
    pub fn join(&self, code: &str, totp: Option<&str>) -> Result<Space, CoreError>;     // an invite link on a space's own address joins there; a bare code asks the shared sign-in
    pub fn join_at(&self, address: &str, code: &str, totp: Option<&str>) -> Result<Space, CoreError>; // joins the space at that address; the code and the address go nowhere else
    pub fn door_spaces(&self) -> Result<Vec<DoorSpace>, CoreError>;     // door_list().spaces
    pub fn door_list(&self) -> Result<DoorList, CoreError>;             // the listed spaces, and the invitations apart
    pub fn door_list_calm(&self) -> Result<DoorList, CoreError>;        // the same for a read nobody asked for: sends the last answer's ETag, and a 304 gives the kept list
    pub fn local_link(&self, link: &str) -> String;                     // a p99:// or web link with its space named by this config's slug (card_link::local_link)
    pub fn accept_invite(&self, handle: &str) -> Result<DoorSpace, CoreError>;  // the space, now listed; joining it still takes its code
    pub fn decline_invite(&self, handle: &str) -> Result<(), CoreError>;        // also takes an accepted space off the list
    pub fn forget_space(&self, slug: &str) -> Result<bool, CoreError>;          // a space this device only joined: takes its push token back there and ends the session there (online, failure tolerated), then removes its config table, kept secrets and local copy (`door::forget_joined`, which `p99 spaces decline` runs too); false, and nothing changed, for a space this machine set up or holds a key for
    pub fn sign_out(&self) -> Result<(), CoreError>;
    pub fn signed_in(&self) -> Option<String>;                          // the e-mail, when signed in
    pub fn set_push_token(&self, token: &str, environment: &str, name: &str) -> Result<Vec<PushRegistered>, CoreError>; // iOS and Android
    pub fn prove_push(&self, challenge: &str) -> Result<bool, CoreError>; // iOS and Android: whether the shared sign-in took the proof
    pub fn push_token(&self) -> Option<String>;
    pub fn store_secret(&self, name: &str, value: &str) -> Result<String, CoreError>; // keychain:<name>
    pub fn forget_secret(&self, name: &str) -> Result<bool, CoreError>;
}

pub struct DoorSpace {
    pub slug: String,          // the config's name for a joined space, else the handle the sign-in lists, which join_door takes
    pub name: String,
    pub address: String,
    pub joined: bool,          // already in the config
    pub handle: String,        // what decline_invite takes
    pub linked: bool,          // a space that linked itself and that the person accepted: decline_invite takes it off the list
}

pub struct DoorList {
    pub spaces: Vec<DoorSpace>,
    pub invites: Vec<DoorInvite>,  // empty from a shared sign-in older than invitations
}

pub struct DoorInvite {
    pub handle: String,        // what accept_invite and decline_invite take
    pub name: String,
    pub address: String,       // the space's own address: show it first, the name second
}
```

A join by a space's address or link, signed in and online, accepts that space at the shared sign-in when it waits as an invitation or the person declined or left it, then sends `SpacesChanged`; a space's own sync never brings a declined one back. An invitation is a space that linked itself to the shared sign-in and holds the person's e-mail, before the person said yes: it is no space of theirs, has no code field and joins nothing. `door_list` reads both lists in one call, in full, and keeps the answer's ETag for that sign-in; `door_list_calm`, which the app calls when its window comes back and at its calm interval, sends that tag as `If-None-Match`, and a 304 gives the kept list again (`door::listed_since_at`). A read the person asked for is never answered from the kept list; `door::Signed`, the answer of a sign-in, carries `invites` too, and a list without the field reads as none. `accept_invite` and `decline_invite` send the handle under the person's sign-in and refuse (`Refused`) a space that never invited them; a sign-in the shared sign-in ended is forgotten, as `door_spaces` does. `sign_in` answers the spaces alone: call `door_list` after it for the invitations. After each successful `door_list` or `door_list_calm`, at most once in six hours for a sign-in, the library asks the shared sign-in to renew that sign-in (`door::renew_at`, `POST /id/api/renew`): one in its last 7 days gets 30 more, any other is left as it is, and a refusal or a shared sign-in too old to know the call is ignored. The app reads the list at start and when it comes back to the front, so a person who uses the app stays signed in there and the phone it registered goes on getting relayed banners.

After `join` and `join_at` kept the new space, core accepts its invitation by itself: with a sign-in at the shared sign-in and not offline, a thread reads the person's list and, when an invitation names the joined space's address (same host and path), posts `{"url": <that invitation's url>}` to `/id/api/accept`. No invitation there, nothing is sent: the address of a space the shared sign-in didn't already list for the person never reaches it, and the code never does. A failure is silent and the join stands. `p99 join` does the same before it ends (`door::accept_joined`).

`card_links` turns the keys written in a text into cards. It takes what the text says (`BUG-12`, `lab/BUG-12`, a card's web link or a `p99://card/…` link) and the slug of the space the text is in, and answers only the ones that are cards this person can open, each as `Named { written, space, handle, key, title }`; whatever it leaves out is plain text, with no word on why. A bare key is looked for in the text's own space first, then in the other spaces this device joined, where it counts only when one of them has it. A web link counts only at an address of that space or of the shared sign-in. It reads the local copy, never waits for the network and works offline. When the copy holds the number under another kind, the kept thread says whether the card had that key before; when it can't, the space is asked once in the background (`GET /_p99/api/known`) and `LinksChanged` follows if it did.

`local_link` is the one rule for which space a link opens, and the app follows it: the bridge's `localLink` hands every link that comes from outside (a deep link, a banner, a link in a card's text) to it before the window reads the space, and the window keeps no lookup of its own. A web link opens the entry at the link's own address; a handle two entries share opens the one at that address, else the one joined, named so and numbered highest; a link the app kept itself (its last view, its back list) already names its space by slug and isn't asked about.

A listed space is the config's own when both are at the same address (the host and path of the entry's `url` or `board`, or a host of its own under `[hosts]`), whatever each is called. A handle or a name decides only for an entry on the same host, or for one with no address that holds no key, Cloudflare token or account, so a space that shares a name with one in the config but lives elsewhere is never taken for it. One more case folds across addresses: a listed space that didn't link itself, whose handle is the entry's own `handle` line, when the entry holds the space's `key`. That is a space of your own that moved, so it shows as joined, and `sign_in`, `door_spaces` and a join write the listed address into the entry's `url` (and `board` when it had one), unless this machine set the space up, where `p99 deploy` writes it. `card_link::local_link` turns a `p99://` link or a card's web address into the link of the config's entry: among entries that share a handle it takes the one at the link's host, else a joined one named by that handle, the highest numbered first. One entry stands for one listed space. `sign_in` and `door_spaces` write the listed handle on a joined entry that was kept under another one (never on a space this machine set up). A join keeps a space whose name the config already holds for another address under `<handle>-2`, `-3` and so on, with its handle, and leaves the older entry as it was; the `Space` it answers carries that slug. `join_door` finds the listed space by its handle, then by the config's name of a joined one, then by its slug.

These call the network on the calling thread (a few hundred milliseconds): the bridge runs them off the UI thread. They are the same code as `p99 signin` and `p99 join` and write the same config; joining starts the new space's sync and sends `BoardChanged`. A personal code that also needs an authenticator answers `CoreError { kind: NeedsTotp, .. }`. On a phone or tablet, a newcomer's first sign-in or join answers `CoreError { kind: DesktopFirst, .. }` with "Set up P99 on your computer first, then sign in here." ([companions.md](companions.md)); every call says which client it is in `X-P99-Client`, from `platform::CLIENT`.

`set_push_token` takes the device token the system hands the app (hex), with `sandbox` or `production` and a name such as "iPhone"; on Android it takes the registration token Firebase hands the app, with the environment `fcm`, and registers it as platform `android`, environment `production`; it keeps it in the data folder and registers it with every space in the config, answering one `PushRegistered { space, error }` each (a failure there is retried at the next call; the app calls it at every launch). A later join registers it with the new space, and `sign_out` removes it from every space and forgets it (`docs/push.md`).

With a sign-in at the shared sign-in, `set_push_token` also registers the token there, once, with `PUT <shared sign-in>/id/api/device` (`{"platform","token","environment","bundle"}`, and `replaces` when the token changed; no device name is sent), so a space that linked itself and holds no Apple or Firebase key reaches the phone through it (`docs/push.md`, A space with no keys). `sign_in` and `accept_invite` register a held token the same way. The shared sign-in is no space: it adds no `PushRegistered`, and whatever it answers is ignored and never retried in a loop, so an older shared sign-in (404 or 409), a registration that waits for its proof (202), a store with no push key (503) and a limit (429) change nothing the caller sees; the next launch asks again. The shared sign-in then pushes the phone a one-time challenge; the app hands it to `prove_push`, which posts `{"token","challenge"}` to `<shared sign-in>/id/api/device/prove` on the same sign-in and answers whether the token is now registered. A challenge that isn't 43 URL-safe characters is `Invalid` and is never sent; with no held token, no sign-in there, offline or a refusal it answers `false` (`push::prove_door`; `docs/push.md`, Proof that the phone holds its token). `sign_out` sends `DELETE <shared sign-in>/id/api/device` with `{"token"}` before it ends the sign-in there. Offline, and with `[door] address = "none"`, nothing is sent (`push::register_door`, `push::forget_door`).

A sign-in keeps its token as `keychain:door.token`, and a join its session as `keychain:<slug>.session`, in the system keychain (`docs/secrets.md`). With no keychain the secret stays in the config (mode 0600) and an `Event::Said` names why. `store_secret` keeps any value in the keychain under the service `p99` and answers the reference to write; `forget_secret` removes it and answers whether there was one; reads go through the config as every secret does. On Android the app initialises `ndk_context` with its JavaVM and Context and ships `com.pitomd.p99.P99Keystore` with `@JvmStatic seal(ByteArray): ByteArray` and `open(ByteArray): ByteArray`, an AES-GCM key in the AndroidKeyStore.

## Settings

```rust
impl Core {
    pub fn settings(&self) -> Settings;
    pub fn set_settings(&self, settings: &Settings) -> Result<(), CoreError>;
}

pub struct Settings {
    pub theme: Theme,          // [window] look in the config, the key `p99 settings look` sets
    pub font: Font,            // [window] font, the key `p99 settings font` sets; missing reads as default
    pub code_font: CodeFont,   // [window] code_font, the key `p99 settings code-font` sets; missing reads as jetbrains-mono
    pub notifications: bool,   // [window] notifications
    pub auto_update: bool,     // auto_update, the key `p99 update auto` sets
    pub rail: Rail,            // [window] rail, the key `p99 settings rail` sets; missing reads as open
    pub waiting: Order,        // [window] waiting, the key `p99 settings waiting` sets; missing reads as oldest
    pub go_with: Builder,      // [window] go_with, the agent a go was given to last; missing reads as claude
}

pub enum Theme { Light, Dark, System }   // serialized "light" | "dark" | "system"
pub enum Font { Default, System }        // serialized "default" | "system"
pub enum CodeFont { JetbrainsMono, System } // serialized "jetbrains-mono" | "system"
pub enum Rail { Open, Folded }           // serialized "open" | "folded"
pub enum Order { Oldest, Newest }        // serialized "oldest" | "newest"
pub enum Builder { Claude, Codex }       // serialized "claude" | "codex"
```

`rail` is whether a wide window's side panel is folded to its icon strip. The app sets it from its fold control and its `[` key; it stays in this machine's config and is never sent to a space. `waiting` is which card comes first in Waiting on you, set from its Oldest first / Newest first control and kept the same way; pinned cards stay first either way, then the cards with a due day, soonest first, and the rest go by `waits_at`, else by their last change. `go_with` is no setting: the app keeps there which agent the person gave the go to last on this device, and puts it first the next time.

## Updates (desktop)

```rust
impl Core {
    pub fn update_state(&self) -> UpdateState;
    pub fn check_for_updates(&self) -> Result<UpdateState, CoreError>;
    pub fn set_auto_update(&self, on: bool) -> Result<(), CoreError>;
    pub fn apply_staged_update(&self) -> Result<Option<String>, CoreError>;
}

pub struct UpdateState {
    pub running: String,
    pub available: Option<String>,   // a newer version is out, not downloaded
    pub staged: Option<String>,      // downloaded and checked; a restart uses it
    pub auto: bool,
}
```

The sync process checks at its start and every 6 hours. With auto-update on it downloads, checks and stages the new version silently and sends `UpdateStaged`; off, it only sends `UpdateAvailable`. `check_for_updates` does the same pass now, on the calling thread. `apply_staged_update` puts a staged version in place (Linux: the files under `~/.local`; macOS: the `.app` swapped whole; Windows: the installer started silently) and returns its version; the app calls it at its start, and for "restart to update" calls it and then starts itself again. None of these exist on iOS and Android, where the stores update the app. The feed, signatures and folders are in [updates.md](updates.md).

## The p99 command and its skill (desktop)

`p99_core::command` decides what the app and `p99 command status` say of `~/.local/bin/p99` and the skill: `look` reads what is there (a link to this `p99`, another `p99` and its `--version`, nothing), the first `p99` elsewhere on PATH, and the offer and refresh marks; `judge` turns that into a `State` (`version`, `older`, `newer`, `skill`, `agents`, `other`, `fix_command`, `fix_skill`, `action`, `offer`, `refresh`, `said`, `toast`). `install` links `~/.local/bin/p99` to the given `p99`, replacing an older `p99` there and never a newer one or a file that isn't a `p99`. `refresh` is true once per app version when the `p99` there is older or the skill no longer matches; a missing `p99` is only offered, and a `p99` elsewhere on PATH is never touched. The bridge runs the app's own `p99` (`command status`, `command install`, `skill install`) and shows `said` in Settings › Agents › Install p99 and its skill. `agents` are the coding agents found on this computer (`p99_core::tools`), each with whether the skill is installed for it.
## Errors

```rust
pub struct CoreError { pub kind: ErrorKind, pub message: String }

pub enum ErrorKind {
    NoSpace,        // the space isn't in the config
    NoCard,         // no such card in that space
    Invalid,        // a bad value: an unknown lane, kind, emoji, an empty title, a date that isn't one
    Refused,        // the Worker said no (not allowed)
    Offline,        // a call that needs the network couldn't reach it
    Paused,         // Cloudflare refused the space for its daily limit; the message is reach::PAUSE
    NeedsTotp,
    DesktopFirst,   // a phone or tablet tried a first sign-in or join; the message is door::DESKTOP_FIRST
    Config,         // the config couldn't be read or written
    Store,          // the local copy couldn't be read or written
}
```

## Platform seams

Core builds for Linux, macOS, Windows, iOS and Android. What differs by OS sits behind `p99_core::platform`: on iOS and Android `platform::may_spawn` refuses, so opening a browser, a `command`, 1Password or `secret:` value and the separate sync process answer "this device runs no other program" instead of trying; the sync then runs inside the app (`Start::Within`). Desktop notifications aren't in core at all: core sends `Event::Notice` and the app shows it. TLS is rustls with the webpki roots; SQLite is bundled.

The reader's pings come from the machine's one sync process (`core/src/pinger.rs`, run by `core/src/hub.rs`; see [background.md](background.md)): for every change it reads, it decides from the changed card's kept thread (no extra read: the thread is the one the catch-up already fills) whether someone else's action concerns the signed-in person (their card at that moment, a mention, an assignment at creation or later, a reply or reaction to their comment, their card turning due, the person's go or no on a reader's question), and writes it to the reader mailbox with a `reason`, with no window open, and tells every face an `Event::Notice` for it. The rule is in `skills/p99/reader.md`.

## The person's profile

The profile (name, username, picture, sort order and space order) belongs to the person, not to one space. `profile`, `set_profile`, `set_picture`, `clear_picture` and `set_sorts` ask the shared sign-in first when the config is signed in there, then the person's spaces (the default space, their own space order, then the rest), and use the first that answers. A space that doesn't answer, reached its Cloudflare daily limit, refuses the sign-in or runs an older P99 is skipped and named in `ProfileView.note`; a refusal of the change itself, such as a username taken, ends the ask at once. The answer is kept in `profile.json`, and when no place answers `profile` returns that copy with `fresh: false`, `read_at` and the reason in `note`; it errs only when the profile was never read. `p99 profile` asks through the same code (`p99_core::profile::ask`), or only the space `--space` names. `me` gives every space the stored username and name, and the picture from the faces cache, which `profile` and the people lists fill.

## Where everything lives

The app and `p99` read and write the same files, in the places below, so either one opens already signed in to the spaces the other joined, with the same local copy and unsent queue. A newer P99 keeps reading what an older 5.x one wrote: the local copy only grows, and `core/tests/upgrade.rs` opens a home written by an older build (made-up data) and finds its spaces, sign-in, board, card thread, people and queued writes.

| What | Linux and macOS | Windows |
|---|---|---|
| Config: spaces, sign-in (`[door]`), per-space sessions and keys, `[window]` settings | `$XDG_CONFIG_HOME/p99/config.toml`, else `~/.config/p99/config.toml` (macOS too: not `~/Library`) | `%APPDATA%\p99\config.toml` |
| Local copy: `p99.db` (SQLite: boards, cards, threads, people, projects, search, the outbox queue, renamed keys, kept files' index), `<space>.lock`, `db.lock`, `queue.lock`, `files/<space>/<id>`, `outbox/<uid>` (files waiting to attach), `answers/`, `profile.json` (the person's profile as last read, shown offline), the sync process's door | `$XDG_DATA_HOME/p99/`, else `~/.local/share/p99/` | `%LOCALAPPDATA%\p99\` |
| Profile pictures (a WebP kept as a PNG, since the app's image reader has no WebP), and PNG copies of WebP attachments under `shown/` | `$XDG_CACHE_HOME/p99/faces/`, else `~/.cache/p99/faces/` | `%LOCALAPPDATA%\p99\faces\` |
| Reader mailbox (claims, pings, ledgers) | `$XDG_STATE_HOME/p99/mailbox/`, else `~/.local/state/p99/mailbox/` | `%LOCALAPPDATA%\p99\mailbox\` |

`P99_CONFIG` names another config file. Keys and tokens stay where the config says: inline (the file is kept `0600`), `{ file = "..." }`, `{ env = "NAME" }`, `{ command = [...] }`, a 1Password reference or a `secret:` name read through the config's secret command; `P99_KEY` (with `P99_KEY_SPACE`) and `P99_TOKEN` still come first. There is no keyring of P99's own.

On iOS and Android everything lives in the app's sandbox, under the same relative layout. iOS sets `HOME` to the app's container, so the defaults land in `<container>/.config/p99/`, `<container>/.local/share/p99/` and `<container>/.cache/p99/`. Android sets no `HOME`: the bridge sets `HOME` to `Context.getFilesDir()` before `Core::open` (or passes `OpenOptions.config` and `.data` there), and nothing leaves the app's files. On a phone only inline, `file` and `env` secrets work; a joined space keeps its session inline, so signing in and joining need nothing else.

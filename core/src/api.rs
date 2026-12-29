use std::collections::{BTreeMap, HashMap};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex, RwLock};

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::card::{Lane, NewComment as WireComment, StatusChange};
use crate::config::{Config, Look};
use crate::faces::Faces;
use crate::local::{Local, Queued, Shelf, same_card};
use crate::markdown::{Align, Block, Inline};
use crate::merged::{Merged, News, Order, Pace};
use crate::one_board::{BoardCard, OneBoard};
use crate::store::Laid;
use crate::stream::Link;
use crate::wire::{Change, RoleIn, Thread};

pub const KINDS: [&str; 6] = crate::wire::KINDS;
pub const LANES: [&str; 6] = [
    "new",
    "planned",
    "in-progress",
    "validating",
    "releasing",
    "done",
];
pub const REACTIONS: [&str; 5] = ["👍", "👎", "👀", "✅", "🎉"];
const SEARCH_MOST: usize = 200;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct OpenOptions {
    pub config: Option<PathBuf>,
    pub data: Option<PathBuf>,
    pub offline: bool,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum ErrorKind {
    NoSpace,
    NoCard,
    Invalid,
    Refused,
    Offline,
    Paused,
    NeedsTotp,
    DesktopFirst,
    Config,
    Store,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CoreError {
    pub kind: ErrorKind,
    pub message: String,
}

impl CoreError {
    fn new(kind: ErrorKind, message: impl Into<String>) -> CoreError {
        CoreError {
            kind,
            message: crate::said::said(&message.into()),
        }
    }
}

impl std::fmt::Display for CoreError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(&self.message)
    }
}

impl std::error::Error for CoreError {}

fn config_error(why: String) -> CoreError {
    CoreError::new(ErrorKind::Config, why)
}

fn store_error(why: String) -> CoreError {
    CoreError::new(ErrorKind::Store, why)
}

fn invalid(why: impl Into<String>) -> CoreError {
    CoreError::new(ErrorKind::Invalid, why)
}

fn paused(why: &str) -> Option<CoreError> {
    crate::reach::paused(why).map(|said| CoreError::new(ErrorKind::Paused, said))
}

fn from_space(why: String) -> CoreError {
    if let Some(paused) = paused(&why) {
        paused
    } else if crate::local::out_of_reach(&why) {
        CoreError::new(ErrorKind::Offline, why)
    } else {
        CoreError::new(ErrorKind::Refused, crate::card::refusal(why))
    }
}

fn from_door(why: String) -> CoreError {
    if why == crate::door::NEEDS_TOTP {
        CoreError::new(ErrorKind::NeedsTotp, why)
    } else if why == crate::door::DESKTOP_FIRST {
        CoreError::new(ErrorKind::DesktopFirst, why)
    } else if let Some(paused) = paused(&why) {
        paused
    } else if crate::local::out_of_reach(&why) {
        CoreError::new(ErrorKind::Offline, why)
    } else {
        CoreError::new(ErrorKind::Refused, crate::card::refusal(why))
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "state", rename_all = "kebab-case")]
pub enum SyncState {
    Connecting,
    Live,
    Polling,
    Reading {
        read: u64,
    },
    Offline {
        reason: String,
        back_at: Option<String>,
        #[serde(default)]
        refused: bool,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Space {
    pub slug: String,
    pub name: String,
    pub tint: Option<usize>,
    pub me: Option<String>,
    pub sync: SyncState,
    pub read_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board: Option<String>,
    #[serde(default)]
    pub icon: Option<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Project {
    pub name: String,
    pub tint: usize,
    pub archived: bool,
    pub cards: u64,
    #[serde(default)]
    pub icon: Option<PathBuf>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct BoardQuery {
    pub space: String,
    #[serde(default)]
    pub projects: Vec<String>,
    #[serde(default)]
    pub kinds: Vec<String>,
    #[serde(default)]
    pub marks: Vec<String>,
    #[serde(default)]
    pub assignee: Option<String>,
    #[serde(default)]
    pub done: Option<usize>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Board {
    pub space: String,
    pub lanes: Vec<LaneView>,
    pub read_at: Option<String>,
    pub stale: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LaneView {
    pub lane: String,
    pub label: String,
    pub cards: Vec<CardSummary>,
    #[serde(default)]
    pub total: usize,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Activity {
    pub at: String,
    pub username: Option<String>,
    pub name: String,
    pub agent: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardSummary {
    pub space: String,
    pub key: String,
    pub kind: String,
    pub title: String,
    pub lane: String,
    pub project: Option<String>,
    pub tint: Option<usize>,
    pub assignee: Option<String>,
    pub assignee_avatar: Option<PathBuf>,
    pub due: Option<String>,
    pub overdue: bool,
    pub mark: Option<String>,
    pub last: Option<Activity>,
    #[serde(default)]
    pub people: Vec<Activity>,
    #[serde(default)]
    pub comments: Option<u64>,
    pub queued: bool,
    pub handling: Option<crate::card::Handling>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turn: Option<crate::turns::NextUp>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub done_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub order: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Person {
    pub username: Option<String>,
    pub name: String,
    pub avatar: Option<PathBuf>,
    pub agent: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
}

impl Person {
    pub(crate) fn through(mut self, via: Option<&str>) -> Person {
        self.via = via.filter(|_| self.agent).map(str::to_owned);
        self
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReactionView {
    pub emoji: String,
    pub count: u64,
    pub mine: bool,
    pub by: Vec<String>,
    #[serde(default)]
    pub givers: Vec<Person>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommentView {
    pub id: i64,
    pub parent: Option<i64>,
    pub author: Person,
    pub body: String,
    pub body_html: String,
    pub created_at: String,
    pub reactions: Vec<ReactionView>,
    pub attachments: Vec<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice: Option<VoiceView>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct VoiceView {
    pub file: i64,
    pub ms: u64,
    pub alone: bool,
}

impl VoiceView {
    pub fn of(file: i64, ms: u64, body: &str) -> VoiceView {
        let alone = body.trim() == crate::voice::label(ms);
        VoiceView { file, ms, alone }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachmentView {
    pub id: i64,
    pub name: String,
    pub content_type: String,
    pub bytes: i64,
    pub role: String,
    pub comment: Option<i64>,
    pub created_at: String,
    pub path: Option<PathBuf>,
    #[serde(default)]
    pub frame: Option<bool>,
    #[serde(default)]
    pub seconds: Option<u32>,
    #[serde(default)]
    pub frame_path: Option<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct EventView {
    pub kind: String,
    pub actor: Option<Person>,
    pub at: String,
    pub said: String,
    pub detail: Value,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardDetail {
    pub summary: CardSummary,
    pub page: Option<String>,
    pub filed_by: Option<Person>,
    pub assignee: Option<Person>,
    pub body: String,
    pub body_html: String,
    pub comments: Vec<CommentView>,
    pub attachments: Vec<AttachmentView>,
    pub events: Vec<EventView>,
    pub created_at: String,
    pub updated_at: String,
    pub fresh: bool,
    #[serde(default)]
    pub turns: Vec<crate::turns::Turn>,
    #[serde(default)]
    pub talk: Option<crate::turns::Talk>,
    #[serde(default)]
    pub answer_to: Option<AskedView>,
    #[serde(default = "yes")]
    pub read: bool,
}

fn yes() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct AskedView {
    pub comment: Option<i64>,
    pub author: Person,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct WaitingCard {
    pub card: CardSummary,
    pub reason: String,
    pub ask: Option<String>,
    #[serde(default)]
    pub pinned: bool,
    #[serde(default)]
    pub pinned_at: Option<String>,
    #[serde(default)]
    pub waits_at: Option<String>,
    #[serde(default)]
    pub settled: Option<crate::turns::Talk>,
}

impl WaitingCard {
    pub(crate) fn place(&self) -> crate::waits::Place<'_> {
        crate::waits::Place {
            space: &self.card.space,
            key: &self.card.key,
            pinned: self.pinned,
            pinned_at: self.pinned_at.as_deref(),
            due: self.card.due.as_deref(),
            since: self
                .waits_at
                .as_deref()
                .or(self.card.last.as_ref().map(|l| l.at.as_str())),
        }
    }
}

pub const PINNED: &str = crate::waits::PINNED;

pub type AgentEntry = crate::mailbox::LogEntry;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct PersonEntry {
    pub username: String,
    pub name: String,
    pub avatar: Option<PathBuf>,
    pub role: String,
    pub projects: Option<Vec<String>>,
    #[serde(default)]
    pub roles: Vec<RoleIn>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MeEntry {
    pub space: String,
    pub username: Option<String>,
    pub name: String,
    pub email: String,
    pub avatar: Option<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct QueuedWrite {
    pub n: u64,
    pub space: String,
    pub key: String,
    pub what: String,
    pub at: String,
    pub held: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct CardRef {
    pub space: String,
    pub key: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct NewCard {
    pub space: String,
    pub project: String,
    pub kind: String,
    pub title: String,
    #[serde(default)]
    pub body: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct MoveTo {
    pub lane: String,
    #[serde(default)]
    pub before: Option<String>,
    #[serde(default)]
    pub after: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub mark: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NewComment {
    pub body: String,
    #[serde(default)]
    pub parent: Option<i64>,
    #[serde(default)]
    pub files: Vec<PathBuf>,
    #[serde(default)]
    pub voice: Option<PathBuf>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardEdit {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub body: Option<String>,
    #[serde(default)]
    pub kind: Option<String>,
    #[serde(default)]
    pub project: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoorSpace {
    pub slug: String,
    pub name: String,
    pub address: String,
    pub joined: bool,
    #[serde(default)]
    pub handle: String,
    #[serde(default)]
    pub linked: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoorInvite {
    pub handle: String,
    pub name: String,
    pub address: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct DoorList {
    pub spaces: Vec<DoorSpace>,
    pub invites: Vec<DoorInvite>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Theme {
    Light,
    Dark,
    System,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub struct Settings {
    pub theme: Theme,
    #[serde(default)]
    pub font: crate::config::Font,
    #[serde(default)]
    pub code_font: crate::config::CodeFont,
    pub notifications: bool,
    #[serde(default)]
    pub auto_update: bool,
    #[serde(default)]
    pub rail: crate::config::Rail,
    #[serde(default)]
    pub waiting: crate::config::Order,
    #[serde(default)]
    pub go_with: crate::config::Builder,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Notice {
    pub space: String,
    pub key: String,
    #[serde(default)]
    pub project: Option<String>,
    pub kind: String,
    pub title: String,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "event", rename_all = "kebab-case")]
pub enum Event {
    BoardChanged {
        space: String,
    },
    CardChanged {
        space: String,
        key: String,
    },
    CardMissed {
        space: String,
        key: String,
        reason: String,
    },
    CardFiled {
        space: String,
        client_uid: String,
        key: Option<String>,
        error: Option<String>,
    },
    Sync {
        space: String,
        state: SyncState,
    },
    Queue {
        count: usize,
    },
    WriteFailed {
        space: String,
        key: String,
        reason: String,
    },
    Said {
        space: String,
        text: String,
    },
    AttachmentReady {
        space: String,
        id: i64,
        path: PathBuf,
    },
    FrameMissed {
        space: String,
        id: i64,
    },
    PeopleChanged {
        space: String,
    },
    WaitingChanged {
        space: String,
    },
    SpacesChanged,
    LinksChanged,
    Notice(Notice),
    UpdateAvailable {
        version: String,
    },
    UpdateStaged {
        version: String,
    },
    UpdateFailed {
        why: String,
    },
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "outcome", rename_all = "kebab-case")]
pub enum Update {
    Available { version: String },
    Staged { version: String },
    Failed { why: String },
}

impl Update {
    pub fn event(&self) -> Event {
        match self.clone() {
            Update::Available { version } => Event::UpdateAvailable { version },
            Update::Staged { version } => Event::UpdateStaged { version },
            Update::Failed { why } => Event::UpdateFailed { why },
        }
    }

    pub fn notice(&self) -> Option<Notice> {
        let (kind, title, body) = match self {
            Update::Available { version } => (
                "update-available",
                format!("Version {version} is out"),
                "Turn on auto-update or check for updates to get it",
            ),
            Update::Staged { version } => (
                "update-staged",
                format!("Version {version} is ready"),
                "Restart the app to use it",
            ),
            Update::Failed { .. } => return None,
        };
        Some(Notice {
            space: String::new(),
            key: String::new(),
            project: None,
            kind: kind.to_owned(),
            title,
            body: body.to_owned(),
        })
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct UpdateState {
    pub running: String,
    pub available: Option<String>,
    pub staged: Option<String>,
    pub auto: bool,
}

type Listener = Arc<dyn Fn(Event) + Send + Sync>;

#[derive(Default)]
struct Heard {
    update: Option<Update>,
    sync: HashMap<String, SyncState>,
    live: std::collections::HashSet<String>,
    usernames: HashMap<String, String>,
    avatars: HashMap<String, String>,
    faces_asked: std::collections::HashSet<(String, String, String)>,
    keys_had: HashMap<(String, String, String), Option<bool>>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct PushRegistered {
    pub space: String,
    pub error: Option<String>,
}

pub struct Core {
    config_file: PathBuf,
    config: RwLock<Config>,
    local: Local,
    shelf: Mutex<Shelf>,
    offline: bool,
    listener: Listener,
    heard: Arc<Mutex<Heard>>,
    merged: Mutex<Option<Merged>>,
    started: AtomicBool,
    notifications: Arc<AtomicBool>,
    mailbox: crate::mailbox::Mailbox,
    demo: Option<crate::demo::Demo>,
    door_kept: Mutex<Option<DoorKept>>,
    door_renewed: Mutex<Option<(String, std::time::Instant)>>,
}

struct DoorKept {
    door: String,
    token: String,
    tag: String,
    listed: crate::door::Listed,
}

pub(crate) fn lane_of(word: &str) -> Result<Lane, CoreError> {
    Lane::parse(word).ok_or_else(|| invalid(format!("{word} isn't a lane: {}", LANES.join(", "))))
}

pub(crate) fn moved_mark(lane: Lane, to: &MoveTo) -> Result<Option<String>, CoreError> {
    let Some(mark) = to.mark.as_deref().and_then(blank) else {
        return Ok(None);
    };
    if mark != "check" && mark != "cross" {
        return Err(invalid(format!("{mark} isn't a mark")));
    }
    if !matches!(lane, Lane::Validating | Lane::Done) {
        return Err(invalid("✓ and ✗ go only on a card in Validating or Done"));
    }
    if mark == "cross" && to.note.as_deref().and_then(blank).is_none() {
        return Err(invalid("✗ comes with a comment saying why; ✓ needs none"));
    }
    Ok(Some(mark))
}

fn blank(text: &str) -> Option<String> {
    let text = text.trim();
    (!text.is_empty()).then(|| text.to_owned())
}

fn escape(text: &str, out: &mut String) {
    for c in text.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            c => out.push(c),
        }
    }
}

fn opens(url: &str) -> bool {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let site = rest.split(['/', '?', '#']).next().unwrap_or(rest);
    crate::markdown::safe(url) && !site.contains('\\')
}

fn site_of(url: &str) -> &str {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    let site = rest.split(['/', '?', '#', '\\']).next().unwrap_or(rest);
    site.rsplit_once('@').map_or(site, |(_, host)| host)
}

fn inline_html(nodes: &[Inline], out: &mut String) {
    for node in nodes {
        match node {
            Inline::Text(text) | Inline::Html(text) => escape(text, out),
            Inline::Code(code) => {
                out.push_str("<code>");
                escape(code, out);
                out.push_str("</code>");
            }
            Inline::Link(url, kids) if opens(url) => {
                out.push_str("<a href=\"");
                escape(url, out);
                out.push_str("\">");
                inline_html(kids, out);
                out.push_str("</a>");
            }
            Inline::Link(_, kids) => inline_html(kids, out),
            Inline::Image(url, alt) if opens(url) => {
                out.push_str("<a href=\"");
                escape(url, out);
                out.push_str("\">");
                let said = Some(alt.trim())
                    .filter(|a| !a.is_empty())
                    .unwrap_or("Picture");
                escape(&format!("{said} ({})", site_of(url)), out);
                out.push_str("</a>");
            }
            Inline::Image(_, alt) => escape(alt, out),
            Inline::Bold(kids) => {
                out.push_str("<strong>");
                inline_html(kids, out);
                out.push_str("</strong>");
            }
            Inline::Italic(kids) => {
                out.push_str("<em>");
                inline_html(kids, out);
                out.push_str("</em>");
            }
        }
    }
}

fn cell(tag: &str, align: Option<&Align>, nodes: &[Inline], out: &mut String) {
    let style = match align {
        Some(Align::Center) => " style=\"text-align:center\"",
        Some(Align::Right) => " style=\"text-align:right\"",
        _ => "",
    };
    out.push_str(&format!("<{tag}{style}>"));
    inline_html(nodes, out);
    out.push_str(&format!("</{tag}>"));
}

fn blocks_html(blocks: &[Block], out: &mut String) {
    for block in blocks {
        match block {
            Block::Text(lines) => {
                out.push_str("<p>");
                for (n, line) in lines.iter().enumerate() {
                    if n > 0 {
                        out.push_str("<br>");
                    }
                    inline_html(line, out);
                }
                out.push_str("</p>");
            }
            Block::Heading(level, nodes) => {
                let level = (*level).clamp(1, 6);
                out.push_str(&format!("<h{level}>"));
                inline_html(nodes, out);
                out.push_str(&format!("</h{level}>"));
            }
            Block::Code(code) => {
                out.push_str("<pre><code>");
                escape(code, out);
                out.push_str("</code></pre>");
            }
            Block::Table { align, head, rows } => {
                out.push_str("<table><thead><tr>");
                for (n, nodes) in head.iter().enumerate() {
                    cell("th", align.get(n), nodes, out);
                }
                out.push_str("</tr></thead><tbody>");
                for row in rows {
                    out.push_str("<tr>");
                    for (n, nodes) in row.iter().enumerate() {
                        cell("td", align.get(n), nodes, out);
                    }
                    out.push_str("</tr>");
                }
                out.push_str("</tbody></table>");
            }
            Block::List { numbers, items } => {
                let typed = numbers.as_deref().unwrap_or_default();
                match typed.first() {
                    Some(1) => out.push_str("<ol>"),
                    Some(n) => out.push_str(&format!("<ol start=\"{n}\">")),
                    None => out.push_str("<ul>"),
                }
                for (at, item) in items.iter().enumerate() {
                    match typed.get(at) {
                        Some(n) if at > 0 && *n != typed[at - 1] + 1 => {
                            out.push_str(&format!("<li value=\"{n}\">"));
                        }
                        _ => out.push_str("<li>"),
                    }
                    blocks_html(item, out);
                    out.push_str("</li>");
                }
                out.push_str(if typed.is_empty() { "</ul>" } else { "</ol>" });
            }
        }
    }
}

pub fn html(markdown: &str) -> String {
    let mut out = String::new();
    blocks_html(&crate::markdown::parse(markdown), &mut out);
    out
}

fn said_of(kind: &str, detail: &Value) -> String {
    let text = |name: &str| detail.get(name).and_then(Value::as_str).unwrap_or("-");
    match kind {
        "project" => match detail.get("to").and_then(Value::as_str) {
            Some(project) => format!("moved it to the project {project}"),
            None => "moved it to another project".to_owned(),
        },
        "label" | "status" => format!(
            "moved it to {}",
            Lane::said(text("to"), detail.get("resolution").and_then(Value::as_str))
        ),
        "mark" => match detail.get("to").and_then(Value::as_str) {
            Some(mark) => format!("marked it {mark}"),
            None => "cleared the mark".to_owned(),
        },
        "assignee" => match detail.get("to").and_then(Value::as_str) {
            Some(who) => format!("assigned it to @{who}"),
            None => "unassigned it".to_owned(),
        },
        "due" => match detail.get("to").and_then(Value::as_str) {
            Some(day) => format!("set it due {day}"),
            None => "cleared the due day".to_owned(),
        },
        "link" => {
            let to = text("ref");
            format!(
                "linked {}",
                crate::markdown::app_label(to).unwrap_or_else(|| to.to_owned())
            )
        }
        "title" => "renamed it".to_owned(),
        "body" => "edited the details".to_owned(),
        "created" => "filed it".to_owned(),
        "answer" => match detail.get("go").and_then(Value::as_bool) {
            Some(true) => match detail.get("with").and_then(Value::as_str) {
                Some(agent) => format!("said {}", crate::turns::go_with(agent)),
                None => "said go".to_owned(),
            },
            _ => "said no".to_owned(),
        },
        "already_allowed" => format!("accepted the plan, already allowed: {}", text("done")),
        "already_answered" => {
            format!("took the question back, already answered: {}", text("done"))
        }
        "handling" => "is working on it".to_owned(),
        other => other.replace('_', " "),
    }
}

struct Folks {
    space: String,
    avatars: HashMap<String, String>,
    board: HashMap<String, String>,
    faces: Faces,
}

impl Folks {
    fn avatar(&self, username: Option<&str>) -> Option<PathBuf> {
        let username = username?;
        [self.avatars.get(username), self.board.get(username)]
            .into_iter()
            .flatten()
            .filter_map(|avatar| crate::profile::face_version(avatar))
            .find_map(|version| self.faces.shown(&self.space, username, &version))
            .map(|face| face.path)
    }

    fn person(&self, username: Option<String>, name: String, agent: bool) -> Person {
        let username = username.filter(|u| !u.is_empty());
        let name = blank(&name)
            .or_else(|| username.clone())
            .unwrap_or_default();
        Person {
            avatar: self.avatar(username.as_deref()),
            username,
            name,
            agent,
            via: None,
        }
    }
}

pub(crate) fn once_each(all: Vec<Activity>) -> Vec<Activity> {
    let mut seen = std::collections::HashSet::new();
    all.into_iter()
        .filter(|by| {
            seen.insert((
                by.username.clone().unwrap_or_else(|| by.name.clone()),
                by.agent.then(|| crate::agents::known(by.via.as_deref()).id),
            ))
        })
        .collect()
}

fn board_card_of(card: &crate::card::Card) -> Option<BoardCard> {
    let mut value = serde_json::to_value(card).ok()?;
    let fields = value.as_object_mut()?;
    for gone in [
        "reporter",
        "changed_by",
        "links",
        "mark_by",
        "overdue",
        "reason",
        "comments",
        "ask",
        "pinned",
        "pinned_at",
    ] {
        fields.remove(gone);
    }
    serde_json::from_value(value).ok()
}

fn tints_of(board: &OneBoard) -> HashMap<String, usize> {
    board
        .projects
        .iter()
        .zip(board.tints.iter())
        .map(|(name, tint)| (name.clone(), *tint))
        .collect()
}

impl Core {
    pub fn open(
        options: OpenOptions,
        listener: impl Fn(Event) + Send + Sync + 'static,
    ) -> Result<Core, CoreError> {
        let core = Core::open_still(options, listener)?;
        core.begin();
        Ok(core)
    }

    pub fn open_still(
        options: OpenOptions,
        listener: impl Fn(Event) + Send + Sync + 'static,
    ) -> Result<Core, CoreError> {
        crate::client::ring();
        let config_file = options.config.unwrap_or_else(crate::config::path);
        let config = Config::load_from(&config_file).map_err(config_error)?;
        let mailbox = match &options.data {
            Some(dir) => crate::mailbox::Mailbox::at(dir.join("mailbox")),
            None => crate::mailbox::Mailbox::here(),
        };
        let local = match options.data {
            Some(dir) => Local::at(dir),
            None => Local::open(),
        };
        let notifications = Arc::new(AtomicBool::new(config.window.notifications));
        let core = Core {
            mailbox,
            door_kept: Mutex::new(None),
            door_renewed: Mutex::new(None),
            notifications,
            config_file,
            config: RwLock::new(config),
            local,
            shelf: Mutex::default(),
            offline: options.offline,
            listener: Arc::new(listener),
            heard: Arc::new(Mutex::new(Heard::default())),
            merged: Mutex::new(None),
            started: AtomicBool::new(false),
            demo: None,
        };
        Ok(core)
    }

    pub fn begin(&self) {
        let begun = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .is_some();
        if self.demo.is_some() || begun {
            return;
        }
        self.keep_sessions();
        self.start();
    }

    fn config(&self) -> Config {
        self.config
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .clone()
    }

    pub fn local_link(&self, link: &str) -> String {
        crate::card_link::local_link(&self.config(), link)
    }

    pub fn card_links(
        &self,
        space: &str,
        written: &[String],
    ) -> Result<Vec<crate::card_link::Named>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.card_links(space, written);
        }
        self.known(space)?;
        let config = self.config();
        let spaces = crate::card_link::joined_spaces(&config);
        let mut boards: HashMap<String, Option<Arc<Laid>>> = HashMap::new();
        let mut ask: BTreeMap<String, Vec<(String, String)>> = BTreeMap::new();
        let mut out = Vec::new();
        for word in written {
            let Some(place) = crate::card_link::place(&config, space, word) else {
                continue;
            };
            let found = crate::card_link::choose(&place, &spaces, |slug, key| {
                let laid = boards
                    .entry(slug.to_owned())
                    .or_insert_with(|| self.shown(slug).ok().flatten())
                    .clone()?;
                let card = laid.board.cards.iter().find(|c| same_card(&c.key, key))?;
                let had = card.key == crate::wire::today_key(key.to_owned())
                    || self.had_key(slug, key, &card.key, &mut ask);
                had.then(|| crate::card_link::Named {
                    written: word.clone(),
                    space: slug.to_owned(),
                    handle: crate::card_link::handle(&config, slug).to_owned(),
                    key: card.key.clone(),
                    title: card.title.clone(),
                })
            });
            out.extend(found);
        }
        for (slug, keys) in ask {
            let sent = self.with_space(&slug, |merged, at| merged.known(at, keys.clone()));
            if sent.is_err() {
                let mut heard = self.heard();
                for (written, now) in keys {
                    heard.keys_had.remove(&(slug.clone(), written, now));
                }
            }
        }
        Ok(out)
    }

    fn had_key(
        &self,
        space: &str,
        key: &str,
        now: &str,
        ask: &mut BTreeMap<String, Vec<(String, String)>>,
    ) -> bool {
        let about = (space.to_owned(), key.to_owned(), now.to_owned());
        if let Some(said) = self.heard().keys_had.get(&about) {
            return *said == Some(true);
        }
        let kind = key
            .split_once('-')
            .and_then(|(head, _)| crate::wire::kind_of_prefix(head));
        let kept = self.local.kept_thread(space, now).is_some_and(|thread| {
            thread
                .events
                .iter()
                .any(|e| e.kind == "kind" && e.detail["from"].as_str() == kind)
        });
        self.heard().keys_had.insert(about, kept.then_some(true));
        if !kept {
            ask.entry(space.to_owned())
                .or_default()
                .push((key.to_owned(), now.to_owned()));
        }
        kept
    }

    fn heard(&self) -> std::sync::MutexGuard<'_, Heard> {
        self.heard
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn start(&self) {
        let mut merged = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        *merged = None;
        if self.offline {
            return;
        }
        let config = self.config();
        let slugs: Vec<String> = crate::merged::named(&config)
            .into_iter()
            .map(|named| named.slug)
            .collect();
        if slugs.is_empty() {
            return;
        }
        let kicked = Arc::clone(&self.listener);
        let dir = self.local.dir().to_path_buf();
        std::thread::spawn(move || {
            if let crate::service::Kick::Failed(why) = crate::service::kick(&dir) {
                kicked(Event::Said {
                    space: String::new(),
                    text: why,
                });
            }
        });
        let listener = Arc::clone(&self.listener);
        let heard = Arc::clone(&self.heard);
        let local = self.local.clone();
        let notifications = Arc::clone(&self.notifications);
        let pace = Pace {
            whole: !self.started.swap(true, Ordering::SeqCst),
            ..Pace::default()
        };
        let started = Merged::start(config, self.local.clone(), pace, move |news| {
            for event in translate(&slugs, &local, &heard, news) {
                if matches!(event, Event::Notice(_)) && !notifications.load(Ordering::SeqCst) {
                    continue;
                }
                listener(event);
            }
        });
        match started {
            Ok(started) => {
                for at in 0..started.spaces.len() {
                    started.ask_me(at);
                }
                *merged = Some(started);
            }
            Err(why) => {
                for slug in crate::merged::named(&self.config())
                    .into_iter()
                    .map(|n| n.slug)
                {
                    (self.listener)(Event::Sync {
                        space: slug,
                        state: SyncState::Offline {
                            reason: why.clone(),
                            back_at: None,
                            refused: false,
                        },
                    });
                }
            }
        }
    }

    pub fn sync_now(&self) {
        if self.demo.is_some() {
            return;
        }
        if let Some(merged) = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
        {
            merged.sync();
        }
    }

    pub fn close(self) {}

    pub fn open_demo(listener: impl Fn(Event) + Send + Sync + 'static) -> Core {
        Core::sample(crate::demo::Demo::new(listener))
    }

    pub fn sample(demo: crate::demo::Demo) -> Core {
        Core {
            mailbox: crate::mailbox::Mailbox::at(PathBuf::new()),
            door_kept: Mutex::new(None),
            door_renewed: Mutex::new(None),
            notifications: Arc::new(AtomicBool::new(false)),
            config_file: PathBuf::new(),
            config: RwLock::new(Config::default()),
            local: Local::at(PathBuf::new()),
            shelf: Mutex::default(),
            offline: true,
            listener: Arc::new(|_| {}),
            heard: Arc::new(Mutex::new(Heard::default())),
            merged: Mutex::new(None),
            started: AtomicBool::new(true),
            demo: Some(demo),
        }
    }

    pub fn demo(&self) -> Option<&crate::demo::Demo> {
        self.demo.as_ref()
    }

    pub fn is_demo(&self) -> bool {
        self.demo.is_some()
    }

    pub fn reset_demo(&self) -> Result<(), CoreError> {
        match &self.demo {
            Some(demo) => {
                demo.reset();
                Ok(())
            }
            None => Err(CoreError::new(
                ErrorKind::Invalid,
                "only the sample data can be reset",
            )),
        }
    }

    fn known(&self, space: &str) -> Result<(), CoreError> {
        if self.config().accounts.contains_key(space) {
            Ok(())
        } else {
            Err(CoreError::new(
                ErrorKind::NoSpace,
                format!("{space} is not a space of yours"),
            ))
        }
    }

    fn folks(&self, space: &str, people: &[Value]) -> Folks {
        let shown: HashMap<String, String> = people
            .iter()
            .filter_map(|p| {
                Some((
                    p["username"].as_str()?.to_owned(),
                    p["avatar"].as_str()?.to_owned(),
                ))
            })
            .collect();
        let mut avatars = shown.clone();
        if let Some(person) = self.person() {
            if let Some(avatar) = person.avatar.filter(|_| !person.username.is_empty()) {
                avatars.insert(person.username, avatar);
            }
        } else if let Some(mine) = self.heard().avatars.get(space)
            && let Some(username) = self.heard().usernames.get(space)
        {
            avatars
                .entry(username.clone())
                .or_insert_with(|| mine.clone());
        }
        let folks = Folks {
            space: space.to_owned(),
            avatars,
            board: shown,
            faces: Faces::here(),
        };
        for (username, avatar) in &folks.avatars {
            if folks.avatar(Some(username)).is_none()
                && let Some(version) = crate::profile::face_version(avatar)
            {
                self.ask_face(space, username, &version);
            }
        }
        folks
    }

    pub(crate) fn space_slots(
        &self,
        config: &Config,
        person: Option<crate::profile::Profile>,
    ) -> BTreeMap<String, usize> {
        crate::colours::of_config(
            config,
            &person.unwrap_or_default(),
            &self.local.space_names(),
        )
    }

    fn person(&self) -> Option<crate::profile::Profile> {
        self.local
            .kept_profile()
            .map(|kept| crate::profile::Profile::read(&kept["profile"]))
    }

    fn icon(&self, space: &str, address: Option<&str>) -> Option<PathBuf> {
        let (name, version) = crate::faces::icon(address?)?;
        let kept = Faces::here().shown(space, &name, &version);
        if kept.is_none() {
            self.ask_face(space, &name, &version);
        }
        kept.map(|face| face.path)
    }

    fn ask_face(&self, space: &str, username: &str, version: &str) {
        let asked = (space.to_owned(), username.to_owned(), version.to_owned());
        if !self.heard().faces_asked.insert(asked.clone()) {
            return;
        }
        let given = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
            .is_some_and(|merged| {
                merged
                    .spaces
                    .iter()
                    .position(|s| s.slug == space)
                    .is_some_and(|at| merged.face(at, username, version))
            });
        if !given {
            self.heard().faces_asked.remove(&asked);
        }
    }

    fn held_waits(&self, space: &str) -> Vec<(String, crate::waits::Held)> {
        crate::waits::held(&self.local.queue().unwrap_or_default(), space)
    }

    fn queued_keys(&self, space: &str) -> Vec<String> {
        self.local
            .queue()
            .unwrap_or_default()
            .into_iter()
            .filter(|w| w.space == space && w.refused.is_none())
            .map(|w| w.key)
            .collect()
    }

    fn sender(&self, space: &str) -> Option<(Option<String>, String)> {
        if let Some(me) = self.person().filter(|p| !p.username.is_empty()) {
            let name = if me.name.is_empty() {
                me.username.clone()
            } else {
                me.name
            };
            return Some((Some(me.username), name));
        }
        let username = self.heard().usernames.get(space).cloned();
        let name = self.config().me_for(space).name;
        match (username, name.is_empty()) {
            (Some(username), true) => Some((Some(username.clone()), username)),
            (None, true) => None,
            (username, false) => Some((username, name)),
        }
    }

    fn took_part(&self, space: &str, card: &BoardCard) -> Vec<Activity> {
        let mut all: Vec<Activity> = Vec::new();
        if !card.sent.is_empty()
            && let Some((username, name)) = self.sender(space)
        {
            all.extend(card.sent.iter().map(|sent| Activity {
                at: sent.at.clone(),
                username: username.clone(),
                name: name.clone(),
                agent: sent.agent,
                via: sent.via.clone().filter(|_| sent.agent),
            }));
        }
        if card.people.is_empty() {
            all.extend(card.changed_by.iter().map(|by| Activity {
                at: card.changed_at.clone(),
                username: by.username.clone(),
                name: by.name.clone().or(by.username.clone()).unwrap_or_default(),
                agent: by.agent,
                via: by.via.clone().filter(|_| by.agent),
            }));
        } else {
            all.extend(card.people.iter().map(|by| Activity {
                at: by.at.clone(),
                username: by.username.clone(),
                name: by.name.clone().or(by.username.clone()).unwrap_or_default(),
                agent: by.agent,
                via: by.via.clone().filter(|_| by.agent),
            }));
        }
        once_each(all)
    }

    fn summary(
        &self,
        space: &str,
        card: &BoardCard,
        tints: &HashMap<String, usize>,
        folks: &Folks,
        queued: &[String],
        today: Option<&str>,
    ) -> CardSummary {
        let due = card.due.clone().filter(|d| !d.is_empty());
        let overdue = card.status != Lane::Done
            && match (&due, today) {
                (Some(due), Some(today)) => due.as_str() < today,
                _ => false,
            };
        let people = self.took_part(space, card);
        CardSummary {
            space: space.to_owned(),
            key: card.key.clone(),
            kind: card.kind.clone(),
            title: card.title.clone(),
            lane: card.status.word().to_owned(),
            project: card.project.clone(),
            tint: card.project.as_ref().and_then(|p| tints.get(p).copied()),
            assignee: card.assignee.clone(),
            assignee_avatar: folks.avatar(card.assignee.as_deref()),
            due,
            overdue,
            mark: card.mark.clone(),
            last: Some(match (people.first(), &card.changed_by) {
                (Some(first), _) if !card.sent.is_empty() => first.clone(),
                (_, Some(by)) => Activity {
                    at: card.changed_at.clone(),
                    username: by.username.clone(),
                    name: by.name.clone().or(by.username.clone()).unwrap_or_default(),
                    agent: by.agent,
                    via: by.via.clone().filter(|_| by.agent),
                },
                _ => Activity {
                    at: card.changed_at.clone(),
                    username: None,
                    name: String::new(),
                    agent: false,
                    via: None,
                },
            }),
            people,
            comments: card.comments,
            queued: queued.iter().any(|key| same_card(key, &card.key)),
            handling: card
                .handling
                .as_ref()
                .and_then(|h| h.shown(crate::client::now()))
                .cloned(),
            turn: card.turn.clone().filter(|_| card.status != Lane::Done),
            done_at: (card.status == Lane::Done)
                .then(|| crate::one_board::Place::of(card).done.to_owned()),
            order: card.order.clone(),
        }
    }

    fn today(board: &OneBoard) -> String {
        board
            .today
            .clone()
            .unwrap_or_else(|| crate::card::iso(crate::client::now())[..10].to_owned())
    }

    fn shown(&self, space: &str) -> Result<Option<Arc<Laid>>, CoreError> {
        self.known(space)?;
        self.shelf
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .take(&self.local, space)
            .map_err(store_error)
    }

    pub fn shelf_reads(&self) -> u64 {
        self.shelf
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .reads
    }

    pub fn at_hand(&self, space: &str) -> bool {
        self.demo.is_some()
            || self
                .shelf
                .try_lock()
                .is_ok_and(|mut shelf| shelf.warm(&self.local, space))
    }

    pub fn space_slugs(&self) -> Vec<String> {
        self.config().accounts.keys().cloned().collect()
    }

    pub fn waiting_unread(&self) -> Vec<String> {
        if self.demo.is_some() {
            return Vec::new();
        }
        self.local.unread(self.config().accounts.keys())
    }

    pub fn spaces(&self) -> Vec<Space> {
        if let Some(demo) = &self.demo {
            return demo.spaces();
        }
        let config = self.config();
        let mut icons: BTreeMap<&str, PathBuf> = config
            .accounts
            .keys()
            .filter_map(|slug| {
                let address = self.local.icon(slug).ok().flatten();
                Some((slug.as_str(), self.icon(slug, address.as_deref())?))
            })
            .collect();
        let heard = self.heard();
        let person = self.person();
        let names = self.local.space_names();
        let slots = self.space_slots(&config, person.clone());
        let order = person
            .filter(|p| p.sort_spaces == crate::profile::Sort::Manual)
            .map(|p| p.space_order)
            .unwrap_or_default();
        let place = |slug: &str| {
            crate::colours::known_as(&config, &names, slug)
                .into_iter()
                .find_map(|word| order.iter().position(|o| *o == word))
                .unwrap_or(usize::MAX)
        };
        let mut listed: Vec<(&String, &crate::config::Account)> = config.accounts.iter().collect();
        listed.sort_by_key(|(slug, _)| place(slug));
        listed
            .into_iter()
            .map(|(slug, account)| Space {
                slug: slug.clone(),
                name: names
                    .get(slug)
                    .map(|(_, name)| name.clone())
                    .unwrap_or_else(|| account.title(slug).to_owned()),
                tint: slots
                    .get(crate::colours::server_slug(&config, &names, slug))
                    .copied(),
                me: heard.usernames.get(slug).cloned(),
                sync: heard.sync.get(slug).cloned().unwrap_or(if self.offline {
                    SyncState::Offline {
                        reason: "opened offline".to_owned(),
                        back_at: None,
                        refused: false,
                    }
                } else {
                    SyncState::Connecting
                }),
                read_at: self.local.read_at(slug).ok().flatten(),
                board: account.board.clone(),
                icon: icons.remove(slug.as_str()),
            })
            .collect()
    }

    pub fn projects(&self, space: &str) -> Result<Vec<Project>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.projects(space);
        }
        let Some(copy) = self.shown(space)? else {
            return Ok(Vec::new());
        };
        let board = &copy.board;
        let tints = tints_of(board);
        let mut open: BTreeMap<&str, u64> = BTreeMap::new();
        for card in board.cards.iter().filter(|c| c.status != Lane::Done) {
            if let Some(project) = &card.project {
                *open.entry(project).or_default() += 1;
            }
        }
        Ok(board
            .projects
            .iter()
            .enumerate()
            .map(|(n, name)| Project {
                name: name.clone(),
                tint: tints.get(name).copied().unwrap_or(n % 12),
                archived: board.archived.contains(name),
                cards: open.get(name.as_str()).copied().unwrap_or(0),
                icon: self.icon(space, board.icons.get(n).and_then(|i| i.as_deref())),
            })
            .collect())
    }

    pub fn board(&self, query: &BoardQuery) -> Result<Board, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.board(query);
        }
        for kind in &query.kinds {
            if !KINDS.contains(&kind.as_str()) {
                return Err(invalid(format!(
                    "{kind} isn't a kind: {}",
                    KINDS.join(", ")
                )));
            }
        }
        let Some(copy) = self.shown(&query.space)? else {
            return Ok(Board {
                space: query.space.clone(),
                lanes: Lane::EVERY
                    .iter()
                    .map(|lane| LaneView {
                        lane: lane.word().to_owned(),
                        label: lane.name().to_owned(),
                        cards: Vec::new(),
                        total: 0,
                    })
                    .collect(),
                read_at: None,
                stale: true,
            });
        };
        let board = &copy.board;
        let tints = tints_of(board);
        let folks = self.folks(&query.space, &copy.people);
        let queued = self.queued_keys(&query.space);
        let today = Core::today(board);
        let keeps = |card: &BoardCard| {
            let project_ok = match &card.project {
                _ if query.projects.is_empty() => card
                    .project
                    .as_ref()
                    .is_none_or(|p| !board.archived.contains(p)),
                Some(project) => query.projects.contains(project),
                None => false,
            };
            let kind_ok = query.kinds.is_empty() || query.kinds.contains(&card.kind);
            let mark_ok = query.marks.is_empty()
                || query
                    .marks
                    .iter()
                    .any(|m| card.mark.as_deref().unwrap_or("none") == m);
            let assignee_ok = match query.assignee.as_deref() {
                None => true,
                Some("") => card.assignee.is_none(),
                Some(who) => card.assignee.as_deref() == Some(who),
            };
            project_ok && kind_ok && mark_ok && assignee_ok
        };
        let lanes = Lane::EVERY
            .iter()
            .map(|lane| {
                let kept: Vec<&BoardCard> = board
                    .cards
                    .iter()
                    .filter(|card| card.status == *lane && keeps(card))
                    .collect();
                let shown = match query.done {
                    Some(most) if *lane == Lane::Done => most.min(kept.len()),
                    _ => kept.len(),
                };
                LaneView {
                    lane: lane.word().to_owned(),
                    label: board
                        .board
                        .lanes
                        .iter()
                        .find(|info| info.word == *lane)
                        .map_or_else(|| lane.name().to_owned(), |info| info.label.clone()),
                    cards: kept[..shown]
                        .iter()
                        .map(|card| {
                            self.summary(&query.space, card, &tints, &folks, &queued, Some(&today))
                        })
                        .collect(),
                    total: kept.len(),
                }
            })
            .collect();
        let stale = self.offline
            || self
                .heard()
                .sync
                .get(&query.space)
                .is_none_or(|state| !matches!(state, SyncState::Live));
        Ok(Board {
            space: query.space.clone(),
            lanes,
            read_at: Some(copy.read_at.clone()),
            stale,
        })
    }

    fn board_card(&self, card: &CardRef) -> Result<(Arc<Laid>, Option<BoardCard>), CoreError> {
        let copy = self.shown(&card.space)?.unwrap_or_default();
        let found = copy
            .board
            .cards
            .iter()
            .find(|c| same_card(&c.key, &card.key))
            .cloned();
        Ok((copy, found))
    }

    pub fn card(&self, card: &CardRef) -> Result<CardDetail, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.card(card);
        }
        let (copy, found) = self.board_card(card)?;
        let thread = self.local.kept_thread(&card.space, &card.key);
        if let Some(merged) = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
            && let Some(at) = merged.spaces.iter().position(|s| s.slug == card.space)
        {
            merged.open_card(at, &card.key);
        }
        if found.is_none() && thread.is_none() {
            return Err(CoreError::new(
                ErrorKind::NoCard,
                format!("{} has no card {}", card.space, card.key),
            ));
        }
        let tints = tints_of(&copy.board);
        let folks = self.folks(&card.space, &copy.people);
        let queued = self.queued_keys(&card.space);
        let today = Core::today(&copy.board);
        let summary = match &found {
            Some(found) => self.summary(&card.space, found, &tints, &folks, &queued, Some(&today)),
            None => {
                let issue = &thread.as_ref().map(|t| &t.issue);
                let issue = issue.expect("a thread when no board card");
                CardSummary {
                    space: card.space.clone(),
                    key: issue.key.clone(),
                    kind: issue.kind.clone(),
                    title: issue.title.clone(),
                    lane: issue.stage.clone(),
                    project: issue.project.clone(),
                    tint: issue.project.as_ref().and_then(|p| tints.get(p).copied()),
                    assignee: issue.assignee.as_ref().map(|a| a.username.clone()),
                    assignee_avatar: folks
                        .avatar(issue.assignee.as_ref().map(|a| a.username.as_str())),
                    due: issue.due.clone(),
                    overdue: issue.overdue,
                    mark: issue.mark.clone(),
                    last: None,
                    people: Vec::new(),
                    comments: thread.as_ref().map(|t| t.comments.len() as u64),
                    queued: queued.iter().any(|k| same_card(k, &issue.key)),
                    handling: None,
                    turn: None,
                    done_at: None,
                    order: None,
                }
            }
        };
        Ok(match thread {
            Some(thread) => {
                let reporter = found.as_ref().and_then(|c| c.reporter.clone());
                self.detail(card, summary, thread, &folks, reporter)
            }
            None => CardDetail {
                turns: Vec::new(),
                talk: None,
                answer_to: None,
                assignee: summary
                    .assignee
                    .clone()
                    .map(|who| folks.person(Some(who), String::new(), false)),
                filed_by: None,
                page: None,
                body: String::new(),
                body_html: String::new(),
                comments: Vec::new(),
                attachments: Vec::new(),
                events: Vec::new(),
                created_at: found
                    .as_ref()
                    .and_then(|c| c.created_at.clone())
                    .unwrap_or_default(),
                updated_at: found
                    .as_ref()
                    .map(|c| c.changed_at.clone())
                    .unwrap_or_default(),
                fresh: false,
                read: false,
                summary,
            },
        })
    }

    fn detail(
        &self,
        card: &CardRef,
        summary: CardSummary,
        thread: Thread,
        folks: &Folks,
        reporter: Option<String>,
    ) -> CardDetail {
        let issue = thread.issue;
        let reporter = reporter.filter(|r| !r.is_empty());
        let filed_by = match &issue.reporter {
            Value::Object(map) => Some(
                folks
                    .person(
                        map.get("username")
                            .and_then(Value::as_str)
                            .filter(|u| !u.is_empty())
                            .map(str::to_owned)
                            .or(reporter),
                        map.get("name")
                            .and_then(Value::as_str)
                            .unwrap_or_default()
                            .to_owned(),
                        map.get("agent").and_then(Value::as_bool).unwrap_or(false),
                    )
                    .through(map.get("via").and_then(Value::as_str)),
            ),
            Value::String(name) => Some(folks.person(reporter, name.clone(), false)),
            _ => None,
        };
        let sounds: HashMap<i64, u64> = thread
            .attachments
            .iter()
            .filter_map(|a| Some((a.id, a.voice_ms?)))
            .collect();
        let comments = thread
            .comments
            .into_iter()
            .map(|c| CommentView {
                voice: c.voice_file.map(|file| {
                    let said = c.voice_seconds.unwrap_or_default() * 1000;
                    let ms = sounds.get(&file).copied().unwrap_or(said);
                    VoiceView::of(file, ms, &c.body)
                }),
                id: c.id,
                parent: c.parent_id,
                author: folks
                    .person(
                        c.author.username.clone(),
                        c.author.name.clone(),
                        c.author.agent,
                    )
                    .through(c.author.via.as_deref()),
                body_html: html(&c.body),
                body: c.body,
                created_at: c.created_at,
                reactions: c
                    .reactions
                    .into_iter()
                    .map(|r| {
                        let givers: Vec<Person> =
                            r.by.into_iter()
                                .map(|g| {
                                    folks
                                        .person(g.username, g.name.unwrap_or_default(), g.agent)
                                        .through(g.via.as_deref())
                                })
                                .filter(|p| !p.name.is_empty())
                                .collect();
                        ReactionView {
                            emoji: r.emoji,
                            count: r.count,
                            mine: r.mine,
                            by: givers.iter().map(|p| p.name.clone()).collect(),
                            givers,
                        }
                    })
                    .collect(),
                attachments: c.attachments,
                to: c.to,
            })
            .collect();
        let answer_to = thread.answer_to.map(|asked| AskedView {
            comment: asked.comment,
            author: folks
                .person(
                    asked.author.username.clone(),
                    asked.author.name.clone().unwrap_or_default(),
                    asked.author.agent,
                )
                .through(asked.author.via.as_deref()),
            at: asked.at,
        });
        let attachments = thread
            .attachments
            .into_iter()
            .map(|a| AttachmentView {
                path: self.local.kept_file_path(&card.space, a.id).map(|path| {
                    match a.content_type.starts_with("image/") {
                        true => crate::picture::viewable(&path),
                        false => path,
                    }
                }),
                frame_path: match a.frame {
                    Some(true) => self.local.kept_file_path(&card.space, -a.id),
                    _ => None,
                },
                frame: a.frame,
                seconds: a.seconds,
                id: a.id,
                name: a.name,
                content_type: a.content_type,
                bytes: a.bytes,
                role: a.role,
                comment: a.comment_id,
                created_at: a.created_at,
            })
            .collect();
        let events = thread
            .events
            .into_iter()
            .filter(|e| !crate::card::repeats_a_comment(&e.kind, &e.detail))
            .map(|e| EventView {
                said: said_of(&e.kind, &e.detail),
                actor: (e.by.is_some() || e.actor_name.is_some()).then(|| {
                    let by = e.by.as_ref();
                    folks
                        .person(
                            by.and_then(|p| p.username.clone()),
                            e.actor_name
                                .clone()
                                .or_else(|| by.and_then(|p| p.name.clone()))
                                .unwrap_or_default(),
                            e.agent,
                        )
                        .through(e.via.as_deref())
                }),
                kind: e.kind,
                at: e.at,
                detail: e.detail,
            })
            .collect();
        CardDetail {
            assignee: issue
                .assignee
                .as_ref()
                .map(|a| folks.person(Some(a.username.clone()), String::new(), false)),
            filed_by,
            page: blank(&issue.page.url),
            body_html: html(&issue.body),
            body: issue.body,
            comments,
            attachments,
            events,
            turns: thread.turns.unwrap_or_default(),
            talk: thread.talk,
            answer_to,
            created_at: issue.created_at,
            updated_at: issue.updated_at,
            fresh: false,
            read: true,
            summary,
        }
    }

    pub fn waiting(&self) -> Result<Vec<WaitingCard>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.waiting();
        }
        let mut waiting = Vec::new();
        for slug in self.config().accounts.keys() {
            let Some(answer) = self.local.kept_waiting(slug) else {
                continue;
            };
            let copy = self.shown(slug)?.unwrap_or_default();
            let board = &copy.board;
            let tints = tints_of(board);
            let folks = self.folks(slug, &copy.people);
            let queued = self.queued_keys(slug);
            let held = self.held_waits(slug);
            let today = Core::today(board);
            for wait in crate::waits::waits(&answer.cards, &held) {
                let kept = answer.cards.iter().find(|c| same_card(&c.key, &wait.key));
                let found = board.cards.iter().find(|c| same_card(&c.key, &wait.key));
                let Some(shown) = found.cloned().or_else(|| kept.and_then(board_card_of)) else {
                    continue;
                };
                waiting.push(WaitingCard {
                    card: self.summary(slug, &shown, &tints, &folks, &queued, Some(&today)),
                    reason: wait.reason,
                    ask: kept.and_then(|c| c.ask.clone()),
                    settled: kept.and_then(|c| c.settled.clone()),
                    waits_at: crate::waits::began(&copy.waits, &wait.key).map(str::to_owned),
                    pinned: wait.pinned,
                    pinned_at: wait.pinned_at,
                });
            }
        }
        let way = self.config().window.waiting;
        waiting.sort_by(|a, b| crate::waits::order(a.place(), b.place(), way));
        Ok(waiting)
    }

    pub fn answer_ask(
        &self,
        card: &CardRef,
        go: bool,
        note: Option<&str>,
        talk_at: Option<&str>,
        with: Option<&str>,
    ) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.answer_ask(card, go, note, with);
        }
        self.known(&card.space)?;
        let client = crate::client::Client::for_account(&self.config(), &card.space, &None)
            .map_err(from_space)?;
        crate::inbox::answer(&client, &self.mailbox, &card.key, go, note, talk_at, with)
            .map_err(from_space)?;
        Ok(())
    }

    pub fn agent_activity(&self, since: &str) -> Result<Vec<AgentEntry>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.agent_activity(since);
        }
        let now = crate::client::now();
        let from = crate::card::since(since, now).map_err(invalid)?;
        let from = crate::card::rfc3339(&from).unwrap_or(now);
        Ok(self.mailbox.log(from))
    }

    pub fn search(&self, query: &str) -> Result<Vec<CardSummary>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.search(query);
        }
        if query.trim().is_empty() {
            return Ok(Vec::new());
        }
        let mut found = Vec::new();
        for slug in self.config().accounts.keys() {
            let Some(copy) = self.shown(slug)? else {
                continue;
            };
            let numbers = self.local.search(slug, query).map_err(store_error)?;
            let board = &copy.board;
            let tints = tints_of(board);
            let folks = self.folks(slug, &copy.people);
            let queued = self.queued_keys(slug);
            let today = Core::today(board);
            for card in &board.cards {
                if crate::wire::item_number(&card.key).is_some_and(|n| numbers.contains(&n)) {
                    found.push(self.summary(slug, card, &tints, &folks, &queued, Some(&today)));
                }
            }
        }
        found.sort_by(|a, b| {
            let at = |c: &CardSummary| c.last.as_ref().map(|l| l.at.clone()).unwrap_or_default();
            at(b).cmp(&at(a))
        });
        found.truncate(SEARCH_MOST);
        Ok(found)
    }

    pub fn people(&self, space: &str) -> Result<Vec<PersonEntry>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.people(space);
        }
        let Some(copy) = self.shown(space)? else {
            return Ok(Vec::new());
        };
        let folks = self.folks(space, &copy.people);
        Ok(copy
            .people
            .iter()
            .filter_map(|p| {
                let username = p["username"].as_str()?.to_owned();
                let role = p["role"].as_str().map(str::to_owned).unwrap_or_else(|| {
                    if p["manager"].as_bool() == Some(true) {
                        "manager".to_owned()
                    } else {
                        "member".to_owned()
                    }
                });
                Some(PersonEntry {
                    avatar: folks.avatar(Some(&username)),
                    name: p["name"].as_str().unwrap_or_default().to_owned(),
                    projects: serde_json::from_value(p["projects"].clone()).ok(),
                    roles: serde_json::from_value(p["roles"].clone()).unwrap_or_default(),
                    role,
                    username,
                })
            })
            .collect())
    }

    pub fn me(&self) -> Vec<MeEntry> {
        if let Some(demo) = &self.demo {
            return demo.me();
        }
        let config = self.config();
        let person = self.person();
        let heard = self.heard();
        let faces = Faces::here();
        config
            .accounts
            .keys()
            .map(|slug| {
                let me = config.me_for(slug);
                let stored = person.as_ref().filter(|p| !p.username.is_empty());
                let (username, avatar) = match stored {
                    Some(p) => (Some(p.username.clone()), p.avatar.clone()),
                    None => (
                        heard.usernames.get(slug).cloned(),
                        heard.avatars.get(slug).cloned(),
                    ),
                };
                let face = match (&username, avatar) {
                    (Some(username), Some(avatar)) => crate::profile::face_version(&avatar)
                        .and_then(|v| {
                            faces
                                .kept(slug, username, &v)
                                .or_else(|| faces.kept_any(username, &v))
                        })
                        .map(|face| face.path),
                    _ => None,
                };
                let name = stored
                    .map(|p| p.name.clone())
                    .filter(|n| !n.is_empty())
                    .unwrap_or(me.name);
                MeEntry {
                    space: slug.clone(),
                    username,
                    name,
                    email: me.email,
                    avatar: face,
                }
            })
            .collect()
    }

    pub fn queued(&self) -> Result<Vec<QueuedWrite>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.queued();
        }
        Ok(self
            .local
            .queue()
            .map_err(store_error)?
            .into_iter()
            .map(|w: Queued| QueuedWrite {
                n: w.n,
                what: w.write.words(),
                space: w.space,
                key: w.key,
                at: w.at,
                held: w.refused,
            })
            .collect())
    }

    pub fn attachment(&self, card: &CardRef, id: i64) -> Result<Option<PathBuf>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.attachment(card, id);
        }
        self.known(&card.space)?;
        if let Some(path) = self.local.kept_file_path(&card.space, id) {
            return Ok(Some(crate::picture::viewable(&path)));
        }
        self.with_space(&card.space, |merged, at| merged.open_file(at, id))?;
        Ok(None)
    }

    fn with_space(
        &self,
        space: &str,
        work: impl FnOnce(&Merged, usize) -> bool,
    ) -> Result<(), CoreError> {
        self.known(space)?;
        let merged = self
            .merged
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let Some(merged) = merged.as_ref() else {
            return Err(CoreError::new(
                ErrorKind::Offline,
                "P99 was opened offline, so nothing can be sent",
            ));
        };
        let Some(at) = merged.spaces.iter().position(|s| s.slug == space) else {
            return Err(CoreError::new(
                ErrorKind::NoSpace,
                format!("{space} is not a space of yours"),
            ));
        };
        if work(merged, at) {
            Ok(())
        } else {
            Err(CoreError::new(
                ErrorKind::Store,
                format!("{space}'s sync has stopped"),
            ))
        }
    }

    fn located(&self, card: &CardRef) -> Result<BoardCard, CoreError> {
        let (_, found) = self.board_card(card)?;
        let found = found.ok_or_else(|| {
            CoreError::new(
                ErrorKind::NoCard,
                format!("{} has no card {}", card.space, card.key),
            )
        })?;
        Ok(found)
    }

    fn change(&self, card: &CardRef, change: Change) -> Result<(), CoreError> {
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| {
            merged.change(at, &found.key, change)
        })
    }

    pub fn new_card(&self, card: &NewCard) -> Result<String, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.new_card(card);
        }
        if !KINDS.contains(&card.kind.as_str()) {
            return Err(invalid(format!(
                "{} isn't a kind: {}",
                card.kind,
                KINDS.join(", ")
            )));
        }
        let title = blank(&card.title).ok_or_else(|| invalid("a card needs a title"))?;
        let project = crate::card::project(&card.project).map_err(invalid)?;
        let client_uid = crate::client::uid();
        let wire = crate::card::NewCard {
            client_uid: client_uid.clone(),
            project,
            title,
            body: card.body.clone(),
            kind: card.kind.clone(),
            page: None,
        };
        self.with_space(&card.space, |merged, at| merged.new_card(at, wire))?;
        Ok(client_uid)
    }

    pub fn move_card(&self, card: &CardRef, to: &MoveTo) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.move_card(card, to);
        }
        let lane = lane_of(&to.lane)?;
        let mark = moved_mark(lane, to)?;
        let found = self.located(card)?;
        let (copy, _) = self.board_card(card)?;
        let label = copy
            .board
            .board
            .lanes
            .iter()
            .find(|info| info.word == lane)
            .map_or_else(|| lane.name().to_owned(), |info| info.label.clone());
        let note = to.note.as_deref().and_then(blank);
        if note.is_some() || mark.is_some() {
            let change = StatusChange {
                status: lane,
                note,
                client_uid: crate::client::uid(),
                mark,
            };
            return self.with_space(&card.space, |merged, at| {
                merged.status(at, &found.key, change)
            });
        }
        let [before, after] = [&to.before, &to.after]
            .map(|key| key.as_deref().map(|key| self.neighbour(&card.space, key)));
        let place = beside(&card.space, before, after);
        let order = Order {
            key: found.key.clone(),
            from: found.label.clone(),
            to: label,
            before: place.before,
            after: place.after,
            over: place.over,
            under: place.under,
        };
        self.with_space(&card.space, |merged, at| merged.move_card(at, order))
    }

    fn neighbour(&self, space: &str, key: &str) -> (CardRef, Option<String>) {
        let (space, key) = key.split_once('/').unwrap_or((space, key));
        let at = CardRef {
            space: space.to_owned(),
            key: key.to_owned(),
        };
        let order = self
            .board_card(&at)
            .ok()
            .and_then(|(_, found)| found?.order);
        (at, order)
    }

    pub fn comment(&self, card: &CardRef, comment: &NewComment) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.comment(card, comment);
        }
        let sound = comment.voice.as_deref().map(crate::voice::Sound::read);
        let sound = sound.transpose().map_err(invalid)?;
        let body = blank(&comment.body)
            .or_else(|| sound.as_ref().map(|s| crate::voice::label(s.ms)))
            .ok_or_else(|| invalid("a comment needs words"))?;
        crate::wire::check_files(&comment.files).map_err(invalid)?;
        let found = self.located(card)?;
        let client_uid = crate::client::uid();
        let wire = WireComment {
            answers: None,
            body,
            parent: comment.parent,
            voice: sound.map(|s| s.for_comment(&client_uid)),
            client_uid,
        };
        self.with_space(&card.space, |merged, at| {
            merged.comment(at, &found.key, wire, comment.files.clone())
        })
    }

    pub fn react(
        &self,
        card: &CardRef,
        comment: i64,
        emoji: &str,
        on: bool,
    ) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.react(card, comment, emoji, on);
        }
        let emoji = crate::wire::reaction_of(emoji)
            .ok_or_else(|| invalid(format!("{emoji} isn't one of {}", REACTIONS.join(" "))))?;
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| {
            merged.react(at, &found.key, comment, emoji, on)
        })
    }

    pub fn assign(&self, card: &CardRef, username: Option<&str>) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.assign(card, username);
        }
        let who = username
            .map(|u| u.trim().trim_start_matches('@').to_owned())
            .filter(|u| !u.is_empty());
        self.change(
            card,
            Change {
                assignee: Some(who),
                ..Change::default()
            },
        )
    }

    pub fn set_due(&self, card: &CardRef, due: Option<&str>) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_due(card, due);
        }
        let due = match due.and_then(blank) {
            Some(day) => {
                if crate::card::rfc3339(&format!("{day}T00:00:00Z")).is_none() || day.len() != 10 {
                    return Err(invalid(format!("{day} is not a day like 2026-12-24")));
                }
                Some(day)
            }
            None => None,
        };
        self.change(
            card,
            Change {
                due: Some(due),
                ..Change::default()
            },
        )
    }

    pub fn set_mark(
        &self,
        card: &CardRef,
        mark: Option<&str>,
        note: Option<&str>,
    ) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_mark(card, mark, note);
        }
        let mark = match mark.and_then(blank).as_deref() {
            None | Some("none") => None,
            Some(m @ ("check" | "cross")) => Some(m.to_owned()),
            Some(other) => {
                return Err(invalid(format!(
                    "{other} isn't a mark: check, cross or none"
                )));
            }
        };
        self.change(
            card,
            Change {
                mark: Some(mark),
                note: note.and_then(blank),
                ..Change::default()
            },
        )
    }

    pub fn edit(&self, card: &CardRef, edit: &CardEdit) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.edit(card, edit);
        }
        if let Some(kind) = &edit.kind
            && !KINDS.contains(&kind.as_str())
        {
            return Err(invalid(format!(
                "{kind} isn't a kind: {}",
                KINDS.join(", ")
            )));
        }
        if let Some(title) = &edit.title
            && blank(title).is_none()
        {
            return Err(invalid("a card needs a title"));
        }
        let project = edit
            .project
            .as_deref()
            .map(crate::card::project)
            .transpose()
            .map_err(invalid)?;
        let text = Change {
            title: edit.title.as_deref().and_then(blank),
            body: edit.body.clone(),
            ..Change::default()
        };
        if text.title.is_some() || text.body.is_some() {
            self.change(card, text)?;
        }
        if edit.kind.is_some() {
            self.change(
                card,
                Change {
                    kind: edit.kind.clone(),
                    ..Change::default()
                },
            )?;
        }
        if let Some(project) = project {
            let found = self.located(card)?;
            self.with_space(&card.space, |merged, at| {
                merged.project(at, &found.key, &project)
            })?;
        }
        Ok(())
    }

    pub fn give_frame(&self, card: &CardRef, id: i64) -> Result<(), CoreError> {
        if self.demo.is_some() {
            return Ok(());
        }
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| {
            merged.give_frame(at, &found.key, id)
        })
    }

    pub fn attach(&self, card: &CardRef, files: &[PathBuf]) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.attach(card, files);
        }
        if files.is_empty() {
            return Ok(());
        }
        crate::wire::check_files(files).map_err(invalid)?;
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| {
            merged.attach(at, &found.key, files.to_vec())
        })
    }

    pub fn dismiss(&self, card: &CardRef) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.dismiss(card);
        }
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| merged.dismiss(at, &found.key))
    }

    pub fn undismiss(&self, card: &CardRef) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.undismiss(card);
        }
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| merged.undismiss(at, &found.key))
    }

    pub fn pin(&self, card: &CardRef, on: bool) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.pin(card, on);
        }
        let found = self.located(card)?;
        self.with_space(&card.space, |merged, at| merged.pin(at, &found.key, on))
    }

    pub fn drop_queued(&self, n: u64) -> Result<(), CoreError> {
        if self.demo.is_some() {
            return Ok(());
        }
        self.local.drop_write(n).map_err(invalid)?;
        (self.listener)(Event::Queue {
            count: self.local.queue().map(|q| q.len()).unwrap_or(0),
        });
        Ok(())
    }

    pub fn ask_code(&self, email: &str) -> Result<crate::door::Asked, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let email = email.trim().to_lowercase();
        if !email.contains('@') {
            return Err(invalid(format!("{email} is not an e-mail")));
        }
        crate::door::ask_code_at(
            &crate::door::id_of(&self.config()).map_err(from_door)?,
            &email,
            crate::door::device_key(self.local.dir()).as_deref(),
        )
        .map_err(from_door)
    }

    fn keep_config(&self, change: impl FnOnce(&mut Config)) -> Result<Config, CoreError> {
        let mut config = Config::load_from(&self.config_file).map_err(config_error)?;
        change(&mut config);
        config.save_to(&self.config_file).map_err(config_error)?;
        *self
            .config
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = config.clone();
        Ok(config)
    }

    pub(crate) fn tell_unkept(&self, what: &str, why: Option<String>) {
        if let Some(why) = why {
            (self.listener)(Event::Said {
                space: String::new(),
                text: format!(
                    "{what} is kept in the config file (mode 0600), not the system keychain: {why}"
                ),
            });
        }
    }

    pub fn store_secret(&self, name: &str, value: &str) -> Result<String, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        crate::keychain::store(name, value).map_err(invalid)
    }

    pub fn forget_secret(&self, name: &str) -> Result<bool, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        crate::keychain::forget(name).map_err(invalid)
    }

    pub fn sign_in(&self, email: &str, code: &str) -> Result<Vec<DoorSpace>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let email = email.trim().to_lowercase();
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        let signed = crate::door::check_at(
            &door,
            &email,
            code.trim(),
            crate::door::device_key(self.local.dir()).as_deref(),
        )
        .map_err(from_door)?;
        let mut unkept = None;
        let config = self.keep_config(|config| {
            crate::door::keep_signed(config, &signed);
            crate::door::adopt(config, &signed.spaces);
            unkept = config
                .keep_secret("door.token", &crate::keychain::Store::Keychain)
                .err();
        })?;
        self.tell_unkept("your sign-in", unkept);
        self.push_at_door(&config);
        Ok(spaces::door_spaces_listed(&config, &signed.spaces))
    }

    pub fn join(&self, code: &str, totp: Option<&str>) -> Result<Space, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let config = self.config();
        let door = crate::door::address_of(Some(&config));
        let found = match crate::door::direct(code, door.as_deref()) {
            Some(space) => space,
            None => crate::door::found(&crate::door::id_of(&config).map_err(from_door)?, code)
                .map_err(from_door)?,
        };
        self.join_found(found, code, totp)
    }

    pub fn join_at(
        &self,
        address: &str,
        code: &str,
        totp: Option<&str>,
    ) -> Result<Space, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let found = crate::door::space_at(address).map_err(invalid)?;
        self.join_found(found, code, totp)
    }

    fn join_found(
        &self,
        found: crate::door::Space,
        code: &str,
        totp: Option<&str>,
    ) -> Result<Space, CoreError> {
        let joined = crate::door::join(&found.url, code, totp).map_err(from_door)?;
        let space = crate::door::named(found, &joined);
        let mut slug = String::new();
        let mut unkept = None;
        self.keep_config(|config| {
            slug = crate::door::keep_joined(config, &space, &joined);
            unkept = config
                .keep_secret(
                    &format!("{slug}.session"),
                    &crate::keychain::Store::Keychain,
                )
                .err();
        })?;
        self.tell_unkept(&format!("your session in {slug}"), unkept);
        if let Some(held) = crate::push::held(self.local.dir())
            && !self.offline
        {
            let _ = crate::push::register_one(&self.config(), &slug, &held, None);
        }
        self.accept_joined(&space.url);
        self.start();
        (self.listener)(Event::BoardChanged {
            space: slug.clone(),
        });
        self.spaces()
            .into_iter()
            .find(|s| s.slug == slug)
            .ok_or_else(|| CoreError::new(ErrorKind::Config, "the joined space was not kept"))
    }

    pub fn set_push_token(
        &self,
        token: &str,
        environment: &str,
        name: &str,
    ) -> Result<Vec<PushRegistered>, CoreError> {
        if self.demo.is_some() {
            return Ok(Vec::new());
        }
        let held = crate::push::asked(token, environment, name).map_err(invalid)?;
        let dir = self.local.dir().to_path_buf();
        let before = crate::push::held(&dir).map(|h| h.token);
        crate::push::keep(&dir, &held).map_err(invalid)?;
        if self.offline {
            return Ok(Vec::new());
        }
        Ok(
            crate::push::register_all(&self.config(), &held, before.as_deref())
                .into_iter()
                .map(|r| PushRegistered {
                    space: r.space,
                    error: r.error,
                })
                .collect(),
        )
    }

    pub(crate) fn push_at_door(&self, config: &Config) {
        if self.offline {
            return;
        }
        if let Some(held) = crate::push::held(self.local.dir()) {
            crate::push::register_door(config, &held, None);
        }
    }

    pub fn prove_push(&self, challenge: &str) -> Result<bool, CoreError> {
        if self.demo.is_some() {
            return Ok(false);
        }
        let challenge = crate::push::challenge(challenge).map_err(invalid)?;
        if self.offline {
            return Ok(false);
        }
        Ok(crate::push::held(self.local.dir())
            .is_some_and(|held| crate::push::prove_door(&self.config(), &held, &challenge)))
    }

    pub fn push_token(&self) -> Option<String> {
        if self.demo.is_some() {
            return None;
        }
        crate::push::held(self.local.dir()).map(|h| h.token)
    }

    pub fn sign_out(&self) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        crate::door::leave(&self.config(), self.local.dir(), !self.offline);
        self.keep_config(crate::door::forget)?;
        Ok(())
    }

    pub fn signed_in(&self) -> Option<String> {
        if let Some(demo) = &self.demo {
            return demo.signed_in();
        }
        let config = self.config();
        (!config.door.token.is_empty() && !config.door.email.is_empty())
            .then(|| config.door.email.clone())
    }

    pub fn settings(&self) -> Settings {
        if let Some(demo) = &self.demo {
            return demo.settings();
        }
        let window = self.config().window;
        Settings {
            theme: match window.look {
                Look::Light => Theme::Light,
                Look::Dark => Theme::Dark,
                Look::Auto => Theme::System,
            },
            font: window.font,
            code_font: window.code_font,
            notifications: window.notifications,
            auto_update: self.config().auto_update,
            rail: window.rail,
            waiting: window.waiting,
            go_with: window.go_with,
        }
    }

    pub fn set_auto_update(&self, on: bool) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_auto_update(on);
        }
        self.keep_config(|config| config.auto_update = on)?;
        Ok(())
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn update_state(&self) -> UpdateState {
        if let Some(demo) = &self.demo {
            return demo.update_state();
        }
        let source = crate::update::shipped();
        let newer = |v: &String| crate::update::is_newer(v, crate::VERSION);
        let staged = crate::update::staged(&source);
        let available = match &self.heard().update {
            Some(Update::Available { version }) => Some(version.clone()),
            _ => None,
        }
        .filter(newer)
        .filter(|v| staged.as_deref() != Some(v.as_str()));
        UpdateState {
            running: crate::VERSION.to_owned(),
            available,
            staged,
            auto: self.config().auto_update,
        }
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn check_for_updates(&self) -> Result<UpdateState, CoreError> {
        if let Some(demo) = &self.demo {
            return Ok(demo.update_state());
        }
        let source = crate::update::shipped();
        let checked = crate::update::check(&source).map_err(from_space)?;
        let update = match (checked.available, self.config().auto_update) {
            (false, _) => None,
            (true, false) => Some(Update::Available {
                version: checked.latest,
            }),
            (true, true) => match crate::update::download_and_stage(&source) {
                Ok(Some(version)) => Some(Update::Staged { version }),
                Ok(None) => None,
                Err(why) => Some(Update::Failed { why }),
            },
        };
        if let Some(update) = update {
            self.heard().update = Some(update.clone());
            (self.listener)(update.event());
            if let Update::Failed { why } = update {
                return Err(from_space(why));
            }
        }
        Ok(self.update_state())
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn update_now(&self) -> Result<UpdateState, CoreError> {
        let source = crate::update::shipped();
        let update = match crate::update::download_and_stage(&source) {
            Ok(Some(version)) => Update::Staged { version },
            Ok(None) => return Ok(self.update_state()),
            Err(why) => Update::Failed { why },
        };
        self.heard().update = Some(update.clone());
        (self.listener)(update.event());
        if let Update::Failed { why } = update {
            return Err(from_space(why));
        }
        Ok(self.update_state())
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn install_state(&self) -> crate::update::installed::Status {
        crate::update::installed::status(&crate::update::shipped())
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn note_app_open(&self) {
        if let Err(why) = crate::update::installed::note_open(&crate::update::shipped()) {
            eprintln!("p99-app: {why}");
        }
    }

    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    pub fn apply_staged_update(&self) -> Result<Option<String>, CoreError> {
        if self.demo.is_some() {
            return Ok(None);
        }
        crate::update::apply_staged_at_start(&crate::update::shipped()).map_err(invalid)
    }

    pub fn set_settings(&self, settings: &Settings) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_settings(settings);
        }
        self.keep_config(|config| {
            config.window.look = match settings.theme {
                Theme::Light => Look::Light,
                Theme::Dark => Look::Dark,
                Theme::System => Look::Auto,
            };
            config.window.font = settings.font;
            config.window.code_font = settings.code_font;
            config.window.notifications = settings.notifications;
            config.window.rail = settings.rail;
            config.window.waiting = settings.waiting;
            config.window.go_with = settings.go_with;
            config.auto_update = settings.auto_update;
        })?;
        self.notifications
            .store(settings.notifications, Ordering::SeqCst);
        Ok(())
    }
}

type Neighbour = (CardRef, Option<String>);

#[derive(Debug, Default, PartialEq, Eq)]
struct Beside {
    before: Option<String>,
    after: Option<String>,
    over: Option<String>,
    under: Option<String>,
}

fn beside(space: &str, before: Option<Neighbour>, after: Option<Neighbour>) -> Beside {
    let own = |side: &Option<Neighbour>| {
        side.as_ref()
            .filter(|(at, _)| at.space == space)
            .map(|(at, _)| at.key.clone())
    };
    let (own_before, own_after) = (own(&before), own(&after));
    let both: Vec<&Neighbour> = [&before, &after].into_iter().flatten().collect();
    let mixed = both.iter().any(|(at, _)| at.space != space)
        && both.iter().all(|(_, order)| order.is_some());
    let order = |side: Option<Neighbour>| side.and_then(|(_, order)| order).filter(|_| mixed);
    Beside {
        after: own_after.filter(|_| own_before.is_none()),
        before: own_before,
        over: order(after),
        under: order(before),
    }
}

fn state_of(link: Link) -> SyncState {
    match link {
        Link::Connecting => SyncState::Connecting,
        Link::Live => SyncState::Live,
        Link::Off => SyncState::Polling,
    }
}

fn translate(slugs: &[String], local: &Local, heard: &Mutex<Heard>, news: News) -> Vec<Event> {
    let slug = |at: usize| slugs.get(at).cloned().unwrap_or_default();
    let mut heard = heard
        .lock()
        .unwrap_or_else(|poisoned| poisoned.into_inner());
    match news {
        News::Link(at, link) => {
            let state = state_of(link);
            if link == Link::Live {
                heard.live.insert(slug(at));
            } else {
                heard.live.remove(&slug(at));
            }
            if matches!(heard.sync.get(&slug(at)), Some(SyncState::Reading { .. })) {
                return Vec::new();
            }
            heard.sync.insert(slug(at), state.clone());
            vec![Event::Sync {
                space: slug(at),
                state,
            }]
        }
        News::Kept(at) => vec![Event::BoardChanged { space: slug(at) }],
        News::Read(at, _) => {
            let mut events = vec![Event::BoardChanged { space: slug(at) }];
            let state = if heard.live.contains(&slug(at)) {
                SyncState::Live
            } else {
                SyncState::Polling
            };
            if heard.sync.get(&slug(at)) != Some(&state) {
                heard.sync.insert(slug(at), state.clone());
                events.push(Event::Sync {
                    space: slug(at),
                    state,
                });
            }
            events.push(Event::PeopleChanged { space: slug(at) });
            events
        }
        News::Reading(at, read) => {
            let state = SyncState::Reading { read };
            heard.sync.insert(slug(at), state.clone());
            vec![Event::Sync {
                space: slug(at),
                state,
            }]
        }
        News::Missed(at, why) => {
            let now = crate::client::now();
            let state = SyncState::Offline {
                back_at: crate::reach::pause_of(&why)
                    .then(|| crate::card::iso(crate::reach::next_midnight(now))),
                refused: crate::reach::refused(&why),
                reason: crate::reach::paused(&why).unwrap_or_else(|| crate::reach::reason(&why)),
            };
            heard.sync.insert(slug(at), state.clone());
            vec![Event::Sync {
                space: slug(at),
                state,
            }]
        }
        News::Queue(queue) => vec![Event::Queue { count: queue.len() }],
        News::Card(at, key, Ok(_)) => vec![Event::CardChanged {
            space: slug(at),
            key,
        }],
        News::Card(_, _, Err(why)) if crate::local::out_of_reach(&why) => Vec::new(),
        News::Card(at, key, Err(why)) => vec![Event::CardMissed {
            space: slug(at),
            key,
            reason: crate::said::said(&why),
        }],
        News::File(at, id, Ok(download)) => {
            local.keep_file(
                &slug(at),
                id,
                &download.name,
                &download.content_type,
                &download.bytes,
            );
            match local.kept_file_path(&slug(at), id) {
                Some(path) => vec![Event::AttachmentReady {
                    space: slug(at),
                    id,
                    path: crate::picture::viewable(&path),
                }],
                None => Vec::new(),
            }
        }
        News::File(at, id, Err(_)) if id < 0 => vec![Event::FrameMissed {
            space: slug(at),
            id,
        }],
        News::File(at, _, Err(why)) | News::Said(at, why) | News::Caught(at, why) => {
            vec![Event::Said {
                space: slug(at),
                text: crate::said::said(&why),
            }]
        }
        News::Held(text) => vec![Event::Said {
            space: String::new(),
            text: crate::said::said(&text),
        }],
        News::Filed(at, client_uid, result) => {
            let (key, error) = match result {
                Ok(key) => (Some(key), None),
                Err(why) => (None, Some(crate::said::said(&why))),
            };
            vec![
                Event::CardFiled {
                    space: slug(at),
                    client_uid,
                    key,
                    error,
                },
                Event::BoardChanged { space: slug(at) },
            ]
        }
        News::Attached(at, key, Ok(_)) | News::Commented(at, key, Ok(())) => {
            vec![Event::CardChanged {
                space: slug(at),
                key,
            }]
        }
        News::Attached(at, key, Err(reason)) | News::Commented(at, key, Err(reason)) => {
            vec![Event::WriteFailed {
                space: slug(at),
                key,
                reason: crate::said::said(&reason),
            }]
        }
        News::Waiting(at) => vec![Event::WaitingChanged { space: slug(at) }],
        News::Me(at, Ok(profile)) => {
            heard.usernames.insert(slug(at), profile.username);
            if let Some(avatar) = profile.avatar {
                heard.avatars.insert(slug(at), avatar);
            }
            vec![Event::PeopleChanged { space: slug(at) }]
        }
        News::Notice(notice) => vec![Event::Notice(notice)],
        News::Update(update) => match &update {
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            Update::Available { version } | Update::Staged { version }
                if !crate::update::is_newer(version, crate::VERSION) =>
            {
                Vec::new()
            }
            _ => {
                heard.update = Some(update.clone());
                vec![update.event()]
            }
        },
        News::Face(at, username, version, Ok(_)) => {
            let icon = username.starts_with(crate::faces::ICON);
            heard.faces_asked.remove(&(slug(at), username, version));
            if icon {
                vec![
                    Event::BoardChanged { space: slug(at) },
                    Event::SpacesChanged,
                ]
            } else {
                vec![Event::PeopleChanged { space: slug(at) }]
            }
        }
        News::Face(at, username, version, Err(_)) => {
            heard.faces_asked.remove(&(slug(at), username, version));
            Vec::new()
        }
        News::Known(at, said) => {
            let mut more = false;
            for (written, now, had) in said {
                let about = (slug(at), written, now);
                match had {
                    Some(had) => {
                        more |= had;
                        heard.keys_had.insert(about, Some(had));
                    }
                    None => {
                        heard.keys_had.remove(&about);
                    }
                }
            }
            if more {
                vec![Event::LinksChanged]
            } else {
                Vec::new()
            }
        }
        News::Named(_) => vec![Event::SpacesChanged],
        News::Me(_, Err(_)) | News::Busy => Vec::new(),
    }
}

#[cfg(test)]
mod shown_tests {
    use super::*;
    use std::path::Path;

    #[test]
    fn an_icon_wanted_before_the_spaces_are_connected_is_asked_for_again() {
        crate::paths::sandbox(Path::new(env!("CARGO_MANIFEST_DIR")));
        let home = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("../tmp/test-asks")
            .join(std::process::id().to_string());
        std::fs::create_dir_all(&home).unwrap();
        let core = Core::open_still(
            OpenOptions {
                config: Some(home.join("config.toml")),
                data: Some(home.join("data")),
                offline: false,
            },
            |_| {},
        )
        .unwrap();
        assert_eq!(
            core.icon("acme", Some("/_p99/api/icons/space?v=ab12")),
            None
        );
        assert!(core.heard().faces_asked.is_empty());
        std::fs::remove_dir_all(&home).unwrap();
    }

    #[test]
    fn an_outside_picture_is_a_link_that_names_its_site_and_is_never_loaded() {
        assert_eq!(
            html("![Shot](https://ada@img.example.com/p.png?said=4200)"),
            "<p><a href=\"https://ada@img.example.com/p.png?said=4200\">Shot (img.example.com)</a></p>"
        );
        assert_eq!(
            html("![](https://img.example.com/p.png)"),
            "<p><a href=\"https://img.example.com/p.png\">Picture (img.example.com)</a></p>"
        );
        assert_eq!(html("![Shot](p99:12)"), "<p>Shot</p>");
        for body in [
            "![Shot](https://good.example\\@evil.invalid/x)",
            "[Shot](https://good.example\\@evil.invalid/x)",
        ] {
            assert_eq!(html(body), "<p>Shot</p>", "{body}");
        }
    }

    #[test]
    fn a_numbered_list_keeps_the_numbers_typed() {
        assert_eq!(
            html("1. a\n950. b\n951. c"),
            "<ol><li><p>a</p></li><li value=\"950\"><p>b</p></li><li><p>c</p></li></ol>"
        );
        assert_eq!(
            html("3. a\n3. b"),
            "<ol start=\"3\"><li><p>a</p></li><li><p>b</p></li></ol>"
        );
    }

    #[test]
    fn a_card_dropped_among_several_spaces_says_the_places_it_lands_between() {
        let at = |space: &str, key: &str, order: Option<&str>| {
            Some((
                CardRef {
                    space: space.into(),
                    key: key.into(),
                },
                order.map(str::to_owned),
            ))
        };
        let some = |text: &str| Some(text.to_owned());
        assert_eq!(
            beside("acme", at("acme", "TSK-2", Some("a1")), None),
            Beside {
                before: some("TSK-2"),
                ..Beside::default()
            }
        );
        assert_eq!(
            beside(
                "acme",
                at("acme", "TSK-2", Some("a1")),
                at("acme", "TSK-1", Some("a0"))
            ),
            Beside {
                before: some("TSK-2"),
                ..Beside::default()
            }
        );
        assert_eq!(
            beside(
                "acme",
                at("lab", "BUG-4", Some("a5")),
                at("acme", "TSK-1", Some("a0"))
            ),
            Beside {
                after: some("TSK-1"),
                over: some("a0"),
                under: some("a5"),
                ..Beside::default()
            }
        );
        assert_eq!(
            beside("acme", at("lab", "BUG-4", Some("a5")), None),
            Beside {
                under: some("a5"),
                ..Beside::default()
            }
        );
        assert_eq!(
            beside("acme", at("lab", "BUG-4", None), None),
            Beside::default()
        );
    }

    #[test]
    fn a_move_names_the_lane_for_every_stored_spelling() {
        for (stored, name) in [
            ("new", "New"),
            ("inbox", "New"),
            ("received", "New"),
            ("Planned", "Planned"),
            ("in_progress", "In progress"),
            ("in-progress", "In progress"),
            ("In progress", "In progress"),
            ("doing", "In progress"),
            ("confirmed", "In progress"),
            ("Needs you", "Validating"),
            ("Validating", "Validating"),
            ("Stuck", "Releasing"),
            ("releasing", "Releasing"),
            ("landed", "Done"),
            ("review", "Done"),
            ("waiting", "Done"),
            ("resolved", "Done"),
            ("fixed", "Done"),
            ("abandoned", "Done, dropped"),
            ("duplicate", "Done, duplicate"),
            ("Backlog", "Backlog"),
        ] {
            for kind in ["label", "status"] {
                assert_eq!(
                    said_of(kind, &serde_json::json!({ "to": stored })),
                    format!("moved it to {name}")
                );
            }
        }
        assert_eq!(
            said_of(
                "status",
                &serde_json::json!({"to": "done", "resolution": "abandoned"})
            ),
            "moved it to Done, dropped"
        );
    }

    #[test]
    fn a_go_with_one_agent_names_it_in_the_cards_history() {
        let said = |detail| said_of("answer", &detail);
        for (agent, words) in [
            ("claude", "said Go with Claude"),
            ("codex", "said Go with Codex"),
        ] {
            assert_eq!(said(serde_json::json!({"go": true, "with": agent})), words);
        }
        assert_eq!(said(serde_json::json!({"go": true})), "said go");
        assert_eq!(said(serde_json::json!({"go": false})), "said no");
    }

    #[test]
    fn a_move_to_a_project_the_person_cannot_see_names_no_project() {
        let said = |detail| said_of("project", &detail);
        assert_eq!(
            said(serde_json::json!({"from": null, "to": "Checkout"})),
            "moved it to the project Checkout"
        );
        assert_eq!(
            said(serde_json::json!({"from": "Checkout", "to": null})),
            "moved it to another project"
        );
    }
}

#[path = "api_connections.rs"]
pub mod connections;
#[path = "api_more.rs"]
pub mod more;
#[path = "api_people.rs"]
pub mod people;
#[path = "api_signins.rs"]
pub mod signins;
#[path = "api_spaces.rs"]
pub mod spaces;

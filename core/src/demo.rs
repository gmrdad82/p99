use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, MutexGuard};

use serde::Deserialize;
use serde_json::{Value, json};

use crate::api::moderation::{
    BlockView, DeletedComment, DeletedProfile, NewReport, ReportPerson, ReportView, Reported,
};
use crate::api::more::{
    CardMore, DeletedView, DoneQuery, DoneView, LandingView, LinkView, MarkNote, MergeView,
    MergedView, ProfileEdit, ProfileView, ProjectActivity, SortPrefs,
};
use crate::api::people::{CodeEntry, Invite, Invited};
use crate::api::{
    Activity, AgentEntry, AttachmentView, Board, BoardQuery, CardDetail, CardEdit, CardRef,
    CardSummary, CommentView, CoreError, DoorSpace, ErrorKind, Event, EventView, KINDS, LANES,
    LaneView, MeEntry, MoveTo, NewCard, NewComment, Person, PersonEntry, Project, QueuedWrite,
    REACTIONS, ReactionView, Settings, Space, SyncState, Theme, UpdateState, WaitingCard,
};
use crate::blocks::Blocked;
use crate::card::{Handling, iso};
use crate::one_board::Role;

pub const SAMPLE: &str = include_str!("../demo/sample.json");

const FACES: [(&str, &[u8]); 6] = [
    ("jun.png", include_bytes!("../demo/faces/jun.png")),
    ("lena.png", include_bytes!("../demo/faces/lena.png")),
    ("mira.png", include_bytes!("../demo/faces/mira.png")),
    ("noor.png", include_bytes!("../demo/faces/noor.png")),
    ("sami.png", include_bytes!("../demo/faces/sami.png")),
    ("tomas.png", include_bytes!("../demo/faces/tomas.png")),
];

const FILES: [(&str, &[u8]); 1] = [(
    "cart-total.png",
    include_bytes!("../demo/files/cart-total.png"),
)];

pub const MARK: &str = "Sample data";
pub const SAID: &str = "This is sample data. Nothing is saved. Sign in to use your own space.";
pub const NO_INVITE: &str =
    "Sample data sends no invites. Sign in to invite people to your own space.";
pub const NO_SIGN_IN: &str = "Leave the sample data first, then sign in or join your own space.";
pub const NO_SPACE: &str =
    "Sample data has no Cloudflare account. Leave it to create your own space.";
pub const NO_CONNECTION: &str =
    "Sample data reaches no other service. Sign in to connect your own space.";

const MINUTE: i64 = 60;
const DAY: i64 = 86_400;
const MORNING: i64 = 10 * 3600;

#[derive(Debug, Clone, Deserialize)]
struct Sample {
    me: String,
    email: String,
    lanes: Vec<LaneName>,
    people: Vec<Who>,
    spaces: Vec<SpaceRow>,
    projects: Vec<ProjectRow>,
    cards: Vec<CardRow>,
    waiting: Vec<WaitRow>,
    codes: Vec<CodeRow>,
    agent_log: Vec<LogRow>,
    #[serde(default)]
    reports: Vec<ReportRow>,
}

#[derive(Debug, Clone, Deserialize)]
struct ReportRow {
    space: String,
    key: String,
    #[serde(default)]
    comment: Option<i64>,
    reason: String,
    #[serde(default)]
    note: String,
    by: String,
    ago: i64,
}

#[derive(Debug, Clone, Deserialize)]
struct LaneName {
    lane: String,
    label: String,
}

#[derive(Debug, Clone, Deserialize)]
struct Who {
    username: String,
    name: String,
    role: String,
    face: String,
}

#[derive(Debug, Clone, Deserialize)]
struct SpaceRow {
    slug: String,
    name: String,
    tint: usize,
}

#[derive(Debug, Clone, Deserialize)]
struct ProjectRow {
    space: String,
    name: String,
    tint: usize,
    #[serde(default)]
    archived: bool,
    #[serde(default)]
    quiet: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct LastRow {
    who: String,
    ago: i64,
    agent: bool,
}

#[derive(Debug, Clone, Deserialize)]
struct CommentRow {
    id: i64,
    parent: Option<i64>,
    who: String,
    agent: bool,
    ago: i64,
    body: String,
    internal: bool,
    #[serde(default)]
    reactions: Vec<ReactionView>,
}

#[derive(Debug, Clone, Deserialize)]
struct EventRow {
    kind: String,
    who: String,
    agent: bool,
    ago: i64,
    said: String,
}

#[derive(Debug, Clone, Deserialize)]
struct FileRow {
    id: i64,
    name: String,
    content_type: String,
    bytes: i64,
    role: String,
    ago: i64,
    #[serde(default)]
    file: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct HandlingRow {
    state: String,
    ago: i64,
    #[serde(default)]
    on: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct LandedRow {
    host: String,
    ago: i64,
    sha: String,
    #[serde(default)]
    version: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct CardRow {
    space: String,
    key: String,
    kind: String,
    lane: String,
    project: String,
    title: String,
    #[serde(default)]
    assignee: Option<String>,
    #[serde(default)]
    due: Option<i64>,
    #[serde(default)]
    mark: Option<String>,
    #[serde(default)]
    mark_note: Option<String>,
    #[serde(default)]
    last: Option<LastRow>,
    reporter: String,
    #[serde(default)]
    agent: bool,
    #[serde(default)]
    via: Option<String>,
    created: i64,
    #[serde(default)]
    page: Option<String>,
    body: String,
    #[serde(default)]
    comments: Vec<CommentRow>,
    #[serde(default)]
    events: Vec<EventRow>,
    #[serde(default)]
    attachments: Vec<FileRow>,
    #[serde(default)]
    handling: Option<HandlingRow>,
    #[serde(default)]
    landed: Vec<LandedRow>,
}

#[derive(Debug, Clone, Deserialize)]
struct WaitRow {
    space: String,
    key: String,
    reason: String,
    #[serde(default)]
    ask: Option<String>,
    #[serde(default)]
    pinned: Option<i64>,
}

#[derive(Debug, Clone, Deserialize)]
struct CodeRow {
    id: i64,
    name: String,
    email: String,
    role: Role,
    state: String,
    projects: Option<Vec<String>>,
    created: i64,
    #[serde(default)]
    used: Option<i64>,
    #[serde(default)]
    username: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct LogRow {
    ago: i64,
    what: String,
    space: String,
    key: String,
    text: String,
    #[serde(default)]
    reason: Option<String>,
    #[serde(default)]
    by: Option<String>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Clock {
    pub now: i64,
    pub shift: i64,
}

impl Clock {
    pub fn here() -> Clock {
        let now = crate::client::now().div_euclid(MINUTE) * MINUTE;
        Clock {
            now,
            shift: crate::reach::local_offset(now),
        }
    }

    pub fn on(day: i64) -> Clock {
        Clock {
            now: day * DAY + MORNING,
            shift: 0,
        }
    }

    pub fn day(&self) -> i64 {
        (self.now + self.shift).div_euclid(DAY)
    }

    pub fn today(&self) -> String {
        iso(self.now + self.shift)[..10].to_owned()
    }

    fn ago(&self, minutes: i64) -> String {
        iso(self.now - minutes * MINUTE)
    }

    fn in_days(&self, days: i64) -> String {
        iso(self.now + self.shift + days * DAY)[..10].to_owned()
    }

    fn stamp(&self) -> String {
        iso(self.now)
    }
}

#[derive(Debug, Clone)]
pub struct Said {
    pub id: i64,
    pub parent: Option<i64>,
    pub who: String,
    pub agent: bool,
    pub at: String,
    pub body: String,
    pub internal: bool,
    pub reactions: Vec<ReactionView>,
    pub files: Vec<i64>,
}

#[derive(Debug, Clone)]
pub struct Happened {
    pub kind: String,
    pub who: String,
    pub agent: bool,
    pub at: String,
    pub said: String,
    pub detail: Value,
}

#[derive(Debug, Clone)]
pub struct Kept {
    pub id: i64,
    pub name: String,
    pub content_type: String,
    pub bytes: i64,
    pub role: String,
    pub at: String,
    pub file: Option<String>,
    pub comment: Option<i64>,
}

#[derive(Debug, Clone)]
pub struct Landed {
    pub host: String,
    pub at: String,
    pub sha: String,
    pub version: Option<String>,
}

#[derive(Debug, Clone)]
pub struct Card {
    pub space: String,
    pub key: String,
    pub kind: String,
    pub lane: String,
    pub project: String,
    pub title: String,
    pub assignee: Option<String>,
    pub due: Option<String>,
    pub mark: Option<String>,
    pub mark_note: Option<String>,
    pub last: Option<(String, String, bool)>,
    pub reporter: String,
    pub agent: bool,
    pub via: Option<String>,
    pub created_at: String,
    pub done_at: Option<String>,
    pub page: Option<String>,
    pub body: String,
    pub comments: Vec<Said>,
    pub events: Vec<Happened>,
    pub files: Vec<Kept>,
    pub handling: Option<Handling>,
    pub landed: Vec<Landed>,
    pub links: Vec<String>,
    pub duplicate_of: Option<String>,
    pub merged: Vec<(String, String)>,
}

#[derive(Debug, Clone)]
struct Wait {
    space: String,
    key: String,
    reason: String,
    ask: Option<String>,
    pinned_at: Option<String>,
    dismissed: bool,
}

#[derive(Debug, Clone)]
struct Me {
    name: String,
    username: String,
    avatar: Option<String>,
    sort_spaces: String,
    sort_projects: String,
    space_order: Vec<String>,
    space_colours: BTreeMap<String, usize>,
}

#[derive(Debug, Clone)]
pub struct State {
    me: Me,
    email: String,
    labels: Vec<(String, String)>,
    people: Vec<Who>,
    spaces: Vec<SpaceRow>,
    projects: Vec<ProjectRow>,
    pub cards: Vec<Card>,
    waiting: Vec<Wait>,
    codes: Vec<CodeEntry>,
    log: Vec<AgentEntry>,
    next_id: i64,
    settings: Settings,
    reports: Vec<ReportView>,
    blocks: Vec<(String, Blocked)>,
}

fn sample() -> Sample {
    serde_json::from_str(SAMPLE).expect("core/demo/sample.json is P99's own sample data")
}

impl State {
    pub fn fresh(clock: &Clock) -> State {
        let sample = sample();
        let me = sample
            .people
            .iter()
            .find(|p| p.username == sample.me)
            .cloned()
            .expect("the sample's own person");
        let mut next_id = 1000;
        let cards: Vec<Card> = sample
            .cards
            .iter()
            .map(|row| {
                let comments: Vec<Said> = row
                    .comments
                    .iter()
                    .map(|c| Said {
                        id: c.id,
                        parent: c.parent,
                        who: c.who.clone(),
                        agent: c.agent,
                        at: clock.ago(c.ago),
                        body: c.body.clone(),
                        internal: c.internal,
                        reactions: c.reactions.clone(),
                        files: Vec::new(),
                    })
                    .collect();
                next_id = comments.iter().map(|c| c.id + 1).fold(next_id, i64::max);
                let created_at = clock.ago(row.created);
                Card {
                    space: row.space.clone(),
                    key: row.key.clone(),
                    kind: row.kind.clone(),
                    lane: row.lane.clone(),
                    project: row.project.clone(),
                    title: row.title.clone(),
                    assignee: row.assignee.clone(),
                    due: row.due.map(|d| clock.in_days(d)),
                    mark: row.mark.clone(),
                    mark_note: row.mark_note.clone(),
                    last: row
                        .last
                        .as_ref()
                        .map(|l| (l.who.clone(), clock.ago(l.ago), l.agent)),
                    reporter: row.reporter.clone(),
                    agent: row.agent,
                    via: row.via.clone(),
                    done_at: (row.lane == "done").then(|| created_at.clone()),
                    created_at,
                    page: row.page.clone(),
                    body: row.body.clone(),
                    comments,
                    events: row
                        .events
                        .iter()
                        .map(|e| Happened {
                            kind: e.kind.clone(),
                            who: e.who.clone(),
                            agent: e.agent,
                            at: clock.ago(e.ago),
                            said: e.said.clone(),
                            detail: Value::Null,
                        })
                        .collect(),
                    files: row
                        .attachments
                        .iter()
                        .map(|f| Kept {
                            id: f.id,
                            name: f.name.clone(),
                            content_type: f.content_type.clone(),
                            bytes: f.bytes,
                            role: f.role.clone(),
                            at: clock.ago(f.ago),
                            file: f.file.clone(),
                            comment: None,
                        })
                        .collect(),
                    handling: row.handling.as_ref().map(|h| Handling {
                        state: h.state.clone(),
                        on: h.on.clone(),
                        at: clock.ago(h.ago),
                    }),
                    landed: row
                        .landed
                        .iter()
                        .map(|l| Landed {
                            host: l.host.clone(),
                            at: clock.ago(l.ago),
                            sha: l.sha.clone(),
                            version: l.version.clone(),
                        })
                        .collect(),
                    links: Vec::new(),
                    duplicate_of: None,
                    merged: Vec::new(),
                }
            })
            .collect();
        let pins = sample.waiting.iter().filter_map(|w| w.pinned).count() as i64;
        let reports = sample
            .reports
            .iter()
            .enumerate()
            .filter_map(|(n, row)| report_of(row, n as i64 + 1, &cards, &sample.people, clock))
            .collect();
        State {
            me: Me {
                name: me.name,
                username: me.username,
                avatar: None,
                sort_spaces: "manual".into(),
                sort_projects: "manual".into(),
                space_order: Vec::new(),
                space_colours: BTreeMap::new(),
            },
            email: sample.email,
            labels: sample
                .lanes
                .into_iter()
                .map(|l| (l.lane, l.label))
                .collect(),
            people: sample.people,
            spaces: sample.spaces,
            projects: sample.projects,
            cards,
            waiting: sample
                .waiting
                .into_iter()
                .map(|w| Wait {
                    space: w.space,
                    key: w.key,
                    reason: w.reason,
                    ask: w.ask,
                    pinned_at: w.pinned.map(|p| clock.ago(p)),
                    dismissed: false,
                })
                .collect(),
            codes: sample
                .codes
                .into_iter()
                .map(|c| CodeEntry {
                    id: c.id,
                    name: c.name,
                    email: c.email,
                    role: c.role,
                    state: c.state,
                    projects: c.projects,
                    created_at: clock.ago(c.created),
                    last_used_at: c.used.map(|u| clock.ago(u)),
                    username: c.username,
                    avatar: None,
                })
                .collect(),
            log: sample
                .agent_log
                .into_iter()
                .map(|l| AgentEntry {
                    at: clock.ago(l.ago),
                    what: l.what,
                    space: l.space,
                    key: l.key,
                    text: l.text,
                    reason: l.reason,
                    by: l.by,
                })
                .collect(),
            next_id: next_id + pins,
            settings: Settings {
                theme: Theme::System,
                notifications: false,
                auto_update: false,
                rail: crate::config::Rail::Open,
            },
            reports,
            blocks: Vec::new(),
        }
    }

    fn blocked_in(&self, space: &str) -> Vec<String> {
        self.blocks
            .iter()
            .filter(|(s, _)| s == space)
            .map(|(_, b)| b.username.clone())
            .collect()
    }
}

fn person_of(people: &[Who], username: &str) -> ReportPerson {
    ReportPerson {
        username: Some(username.to_owned()),
        name: people
            .iter()
            .find(|p| p.username == username)
            .map_or_else(|| username.to_owned(), |p| p.name.clone()),
    }
}

fn report_of(
    row: &ReportRow,
    id: i64,
    cards: &[Card],
    people: &[Who],
    clock: &Clock,
) -> Option<ReportView> {
    let card = cards
        .iter()
        .find(|c| c.space == row.space && same(&c.key, &row.key))?;
    let said = row
        .comment
        .and_then(|id| card.comments.iter().find(|c| c.id == id));
    Some(ReportView {
        id,
        space: row.space.clone(),
        key: card.key.clone(),
        title: card.title.clone(),
        comment: row.comment,
        excerpt: said.map(|c| crate::api::moderation::excerpt(&c.body)),
        author: Some(person_of(
            people,
            said.map_or(card.reporter.as_str(), |c| c.who.as_str()),
        )),
        reason: row.reason.clone(),
        note: row.note.clone(),
        at: clock.ago(row.ago),
        state: "open".to_owned(),
        by: Some(person_of(people, &row.by)),
    })
}

type Listener = Arc<dyn Fn(Event) + Send + Sync>;

pub struct Demo {
    state: Mutex<State>,
    clock: Clock,
    listener: Listener,
    folder: Option<PathBuf>,
}

fn refused(message: &str) -> CoreError {
    CoreError {
        kind: ErrorKind::Refused,
        message: message.to_owned(),
    }
}

fn invalid(message: impl Into<String>) -> CoreError {
    CoreError {
        kind: ErrorKind::Invalid,
        message: message.into(),
    }
}

fn no_card(card: &CardRef) -> CoreError {
    CoreError {
        kind: ErrorKind::NoCard,
        message: format!("{} has no card {}", card.space, card.key),
    }
}

fn no_space(space: &str) -> CoreError {
    CoreError {
        kind: ErrorKind::NoSpace,
        message: format!("{space} is not a space of the sample data"),
    }
}

fn same(a: &str, b: &str) -> bool {
    a.eq_ignore_ascii_case(b)
}

pub fn folder() -> PathBuf {
    crate::paths::base(crate::paths::Kind::Cache)
        .join("p99")
        .join("sample")
}

impl Demo {
    pub fn new(listener: impl Fn(Event) + Send + Sync + 'static) -> Demo {
        Demo::with(Clock::here(), Some(folder()), listener)
    }

    pub fn bare() -> Demo {
        Demo::with(Clock::here(), None, |_| {})
    }

    pub fn with(
        clock: Clock,
        folder: Option<PathBuf>,
        listener: impl Fn(Event) + Send + Sync + 'static,
    ) -> Demo {
        Demo {
            state: Mutex::new(State::fresh(&clock)),
            clock,
            listener: Arc::new(listener),
            folder,
        }
    }

    pub fn clock(&self) -> Clock {
        self.clock
    }

    pub fn state(&self) -> MutexGuard<'_, State> {
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    fn tell(&self, events: Vec<Event>) {
        for event in events {
            (self.listener)(event);
        }
    }

    pub fn reset(&self) {
        let slugs: Vec<String> = {
            let mut state = self.state();
            *state = State::fresh(&self.clock);
            state.spaces.iter().map(|s| s.slug.clone()).collect()
        };
        let mut told = vec![Event::SpacesChanged];
        for slug in slugs {
            told.push(Event::BoardChanged {
                space: slug.clone(),
            });
            told.push(Event::WaitingChanged {
                space: slug.clone(),
            });
            told.push(Event::PeopleChanged { space: slug });
        }
        self.tell(told);
    }

    fn written(&self, name: &str, bytes: &[u8], under: &str) -> Option<PathBuf> {
        let path = self.folder.as_ref()?.join(under).join(name);
        if std::fs::metadata(&path).is_ok_and(|m| m.len() == bytes.len() as u64) {
            return Some(path);
        }
        std::fs::create_dir_all(path.parent()?).ok()?;
        std::fs::write(&path, bytes).ok()?;
        Some(path)
    }

    fn face_of(&self, state: &State, username: &str) -> Option<PathBuf> {
        if username == state.me.username
            && let Some(own) = &state.me.avatar
        {
            return Some(PathBuf::from(own));
        }
        let face = &state.people.iter().find(|p| p.username == username)?.face;
        let (name, bytes) = FACES.iter().find(|(name, _)| name == face)?;
        self.written(name, bytes, "faces")
    }

    fn name_of(state: &State, username: &str) -> String {
        if username == state.me.username {
            return state.me.name.clone();
        }
        state
            .people
            .iter()
            .find(|p| p.username == username)
            .map_or_else(|| username.to_owned(), |p| p.name.clone())
    }

    fn person(&self, state: &State, username: &str, agent: bool) -> Person {
        Person {
            username: Some(username.to_owned()),
            name: Demo::name_of(state, username),
            avatar: self.face_of(state, username),
            agent,
        }
    }

    fn slot(state: &State, space: &SpaceRow) -> usize {
        state
            .me
            .space_colours
            .get(&space.slug)
            .copied()
            .unwrap_or(space.tint)
    }

    fn space_known(state: &State, space: &str) -> Result<(), CoreError> {
        if state.spaces.iter().any(|s| s.slug == space) {
            Ok(())
        } else {
            Err(no_space(space))
        }
    }

    fn at(state: &State, card: &CardRef) -> Result<usize, CoreError> {
        Demo::space_known(state, &card.space)?;
        state
            .cards
            .iter()
            .position(|c| c.space == card.space && same(&c.key, &card.key))
            .ok_or_else(|| no_card(card))
    }

    fn summary(&self, state: &State, card: &Card) -> CardSummary {
        let project = state
            .projects
            .iter()
            .find(|p| p.space == card.space && p.name == card.project);
        let today = self.clock.today();
        CardSummary {
            space: card.space.clone(),
            key: card.key.clone(),
            kind: card.kind.clone(),
            title: card.title.clone(),
            lane: card.lane.clone(),
            project: Some(card.project.clone()),
            tint: project.map(|p| p.tint),
            assignee: card.assignee.clone(),
            assignee_avatar: card
                .assignee
                .as_deref()
                .and_then(|a| self.face_of(state, a)),
            due: card.due.clone(),
            overdue: card
                .due
                .as_deref()
                .is_some_and(|d| d < today.as_str() && card.lane != "done"),
            mark: card.mark.clone(),
            last: card.last.as_ref().map(|(who, at, agent)| Activity {
                at: at.clone(),
                username: Some(who.clone()),
                name: Demo::name_of(state, who),
                agent: *agent,
            }),
            queued: false,
            handling: card.handling.clone(),
            done_at: card.done_at.clone().filter(|_| card.lane == "done"),
        }
    }

    fn archived(state: &State, space: &str, project: &str) -> bool {
        state
            .projects
            .iter()
            .any(|p| p.space == space && p.name == project && p.archived)
    }

    fn touched(&self, state: &mut State, at: usize) -> Vec<Event> {
        let stamp = self.clock.stamp();
        let me = state.me.username.clone();
        let card = &mut state.cards[at];
        card.last = Some((me, stamp, false));
        vec![
            Event::BoardChanged {
                space: card.space.clone(),
            },
            Event::CardChanged {
                space: card.space.clone(),
                key: card.key.clone(),
            },
            Event::WaitingChanged {
                space: card.space.clone(),
            },
        ]
    }

    fn happened(&self, state: &mut State, at: usize, kind: &str, said: String, detail: Value) {
        let who = state.me.username.clone();
        state.cards[at].events.push(Happened {
            kind: kind.to_owned(),
            who,
            agent: false,
            at: self.clock.stamp(),
            said,
            detail,
        });
    }

    fn label(state: &State, lane: &str) -> String {
        state
            .labels
            .iter()
            .find(|(word, _)| word == lane)
            .map_or_else(|| lane.to_owned(), |(_, label)| label.clone())
    }

    fn write<T>(
        &self,
        card: &CardRef,
        change: impl FnOnce(&Demo, &mut State, usize) -> Result<T, CoreError>,
    ) -> Result<T, CoreError> {
        let (out, told) = {
            let mut state = self.state();
            let at = Demo::at(&state, card)?;
            let out = change(self, &mut state, at)?;
            let at = Demo::at(&state, card).unwrap_or(at.min(state.cards.len().saturating_sub(1)));
            let told = if state.cards.is_empty() {
                Vec::new()
            } else {
                self.touched(&mut state, at)
            };
            (out, told)
        };
        self.tell(told);
        Ok(out)
    }
}

impl Demo {
    pub fn spaces(&self) -> Vec<Space> {
        let state = self.state();
        let mut spaces: Vec<&SpaceRow> = state.spaces.iter().collect();
        if state.me.sort_spaces == "manual" {
            spaces.sort_by_key(|s| {
                state
                    .me
                    .space_order
                    .iter()
                    .position(|o| *o == s.slug)
                    .unwrap_or(usize::MAX)
            });
        }
        spaces
            .into_iter()
            .map(|s| Space {
                slug: s.slug.clone(),
                name: s.name.clone(),
                tint: Some(Demo::slot(&state, s)),
                me: Some(state.me.username.clone()),
                sync: SyncState::Live,
                read_at: Some(self.clock.stamp()),
                board: None,
            })
            .collect()
    }

    pub fn projects(&self, space: &str) -> Result<Vec<Project>, CoreError> {
        let state = self.state();
        Demo::space_known(&state, space)?;
        Ok(state
            .projects
            .iter()
            .filter(|p| p.space == space)
            .map(|p| Project {
                name: p.name.clone(),
                tint: p.tint,
                archived: p.archived,
                cards: state
                    .cards
                    .iter()
                    .filter(|c| c.space == space && c.project == p.name && c.lane != "done")
                    .count() as u64,
            })
            .collect())
    }

    pub fn board(&self, query: &BoardQuery) -> Result<Board, CoreError> {
        for kind in &query.kinds {
            if !KINDS.contains(&kind.as_str()) {
                return Err(invalid(format!(
                    "{kind} is not a kind: {}",
                    KINDS.join(", ")
                )));
            }
        }
        let state = self.state();
        Demo::space_known(&state, &query.space)?;
        let blocked = state.blocked_in(&query.space);
        let shown = |c: &&Card| {
            c.space == query.space
                && !crate::blocks::hides(&blocked, Some(&c.reporter))
                && if query.projects.is_empty() {
                    !Demo::archived(&state, &c.space, &c.project)
                } else {
                    query.projects.contains(&c.project)
                }
                && (query.kinds.is_empty() || query.kinds.contains(&c.kind))
                && (query.marks.is_empty()
                    || query
                        .marks
                        .iter()
                        .any(|m| Some(m.as_str()) == c.mark.as_deref().or(Some("none"))))
                && query.assignee.as_deref().is_none_or(|who| {
                    if who.is_empty() {
                        c.assignee.is_none()
                    } else {
                        c.assignee.as_deref() == Some(who)
                    }
                })
        };
        let lanes = LANES
            .iter()
            .map(|lane| {
                let mut cards: Vec<CardSummary> = state
                    .cards
                    .iter()
                    .filter(shown)
                    .filter(|c| c.lane == *lane)
                    .map(|c| self.summary(&state, c))
                    .collect();
                let total = cards.len();
                if *lane == "done"
                    && let Some(most) = query.done
                {
                    cards.truncate(most);
                }
                LaneView {
                    lane: (*lane).to_owned(),
                    label: Demo::label(&state, lane),
                    cards,
                    total,
                }
            })
            .collect();
        Ok(Board {
            space: query.space.clone(),
            lanes,
            read_at: Some(self.clock.stamp()),
            stale: false,
        })
    }

    pub fn card(&self, card: &CardRef) -> Result<CardDetail, CoreError> {
        let state = self.state();
        let c = &state.cards[Demo::at(&state, card)?];
        let blocked = state.blocked_in(&card.space);
        Ok(CardDetail {
            summary: self.summary(&state, c),
            page: c.page.clone(),
            filed_by: Some(self.person(&state, &c.reporter, c.agent)),
            assignee: c.assignee.as_deref().map(|a| self.person(&state, a, false)),
            body: c.body.clone(),
            body_html: crate::api::html(&c.body),
            comments: c
                .comments
                .iter()
                .map(|m| CommentView {
                    id: m.id,
                    parent: m.parent,
                    author: self.person(&state, &m.who, m.agent),
                    body: m.body.clone(),
                    body_html: crate::api::html(&m.body),
                    internal: m.internal,
                    created_at: m.at.clone(),
                    reactions: m.reactions.clone(),
                    attachments: m.files.clone(),
                    blocked: crate::blocks::hides(&blocked, Some(&m.who)),
                })
                .collect(),
            attachments: c
                .files
                .iter()
                .map(|f| AttachmentView {
                    id: f.id,
                    name: f.name.clone(),
                    content_type: f.content_type.clone(),
                    bytes: f.bytes,
                    role: f.role.clone(),
                    comment: f.comment,
                    created_at: f.at.clone(),
                    path: f.file.as_deref().and_then(|name| self.file(name)),
                })
                .collect(),
            events: c
                .events
                .iter()
                .map(|e| EventView {
                    kind: e.kind.clone(),
                    actor: Some(self.person(&state, &e.who, e.agent)),
                    at: e.at.clone(),
                    said: e.said.clone(),
                    detail: e.detail.clone(),
                })
                .collect(),
            created_at: c.created_at.clone(),
            updated_at: c
                .last
                .as_ref()
                .map_or_else(|| c.created_at.clone(), |(_, at, _)| at.clone()),
            fresh: true,
        })
    }

    fn file(&self, name: &str) -> Option<PathBuf> {
        let (name, bytes) = FILES.iter().find(|(n, _)| *n == name)?;
        self.written(name, bytes, "files")
    }

    pub fn waiting(&self) -> Result<Vec<WaitingCard>, CoreError> {
        let state = self.state();
        let mut found: Vec<WaitingCard> = state
            .waiting
            .iter()
            .filter(|w| !w.dismissed || w.pinned_at.is_some())
            .filter_map(|w| {
                let card = state
                    .cards
                    .iter()
                    .find(|c| c.space == w.space && same(&c.key, &w.key))?;
                if crate::blocks::hides(&state.blocked_in(&card.space), Some(&card.reporter)) {
                    return None;
                }
                Some(WaitingCard {
                    card: self.summary(&state, card),
                    reason: if w.dismissed {
                        crate::api::PINNED.to_owned()
                    } else {
                        w.reason.clone()
                    },
                    ask: w.ask.clone(),
                    pinned: w.pinned_at.is_some(),
                    pinned_at: w.pinned_at.clone(),
                })
            })
            .collect();
        found.sort_by_cached_key(|w| {
            crate::waits::first(w.pinned, w.pinned_at.as_deref(), &w.reason)
        });
        Ok(found)
    }

    pub fn search(&self, query: &str) -> Result<Vec<CardSummary>, CoreError> {
        let words = query.trim().to_lowercase();
        if words.is_empty() {
            return Ok(Vec::new());
        }
        let state = self.state();
        Ok(state
            .cards
            .iter()
            .filter(|c| !Demo::archived(&state, &c.space, &c.project))
            .filter(|c| !crate::blocks::hides(&state.blocked_in(&c.space), Some(&c.reporter)))
            .filter(|c| {
                c.title.to_lowercase().contains(&words)
                    || c.body.to_lowercase().contains(&words)
                    || c.key.eq_ignore_ascii_case(&words)
                    || c.comments
                        .iter()
                        .any(|m| m.body.to_lowercase().contains(&words))
            })
            .take(200)
            .map(|c| self.summary(&state, c))
            .collect())
    }

    pub fn people(&self, space: &str) -> Result<Vec<PersonEntry>, CoreError> {
        let state = self.state();
        Demo::space_known(&state, space)?;
        Ok(state
            .people
            .iter()
            .map(|p| PersonEntry {
                username: p.username.clone(),
                name: Demo::name_of(&state, &p.username),
                avatar: self.face_of(&state, &p.username),
                role: p.role.clone(),
                projects: None,
            })
            .collect())
    }

    pub fn me(&self) -> Vec<MeEntry> {
        let state = self.state();
        state
            .spaces
            .iter()
            .map(|s| MeEntry {
                space: s.slug.clone(),
                username: Some(state.me.username.clone()),
                name: state.me.name.clone(),
                email: state.email.clone(),
                avatar: self.face_of(&state, &state.me.username),
            })
            .collect()
    }

    pub fn queued(&self) -> Result<Vec<QueuedWrite>, CoreError> {
        Ok(Vec::new())
    }

    pub fn attachment(&self, card: &CardRef, id: i64) -> Result<Option<PathBuf>, CoreError> {
        let state = self.state();
        let c = &state.cards[Demo::at(&state, card)?];
        Ok(c.files
            .iter()
            .find(|f| f.id == id)
            .and_then(|f| f.file.as_deref())
            .and_then(|name| self.file(name)))
    }

    pub fn agent_activity(&self, since: &str) -> Result<Vec<AgentEntry>, CoreError> {
        let from = crate::card::since(since, self.clock.now).map_err(invalid)?;
        let mut log: Vec<AgentEntry> = self
            .state()
            .log
            .iter()
            .filter(|e| e.at >= from)
            .cloned()
            .collect();
        log.sort_by(|a, b| a.at.cmp(&b.at));
        Ok(log)
    }

    pub fn settings(&self) -> Settings {
        self.state().settings
    }

    pub fn set_settings(&self, settings: &Settings) -> Result<(), CoreError> {
        self.state().settings = *settings;
        Ok(())
    }

    pub fn set_auto_update(&self, on: bool) -> Result<(), CoreError> {
        self.state().settings.auto_update = on;
        Ok(())
    }

    pub fn update_state(&self) -> UpdateState {
        UpdateState {
            running: crate::VERSION.to_owned(),
            available: None,
            staged: None,
            auto: self.state().settings.auto_update,
        }
    }

    pub fn signed_in(&self) -> Option<String> {
        Some(self.state().email.clone())
    }

    pub fn setup_person(&self) -> (String, String) {
        let state = self.state();
        (state.me.name.clone(), state.email.clone())
    }

    pub fn door_spaces(&self) -> Result<Vec<DoorSpace>, CoreError> {
        let state = self.state();
        Ok(state
            .spaces
            .iter()
            .map(|s| DoorSpace {
                slug: s.slug.clone(),
                name: s.name.clone(),
                address: format!("https://p99.{}.example.com/", s.slug),
                joined: true,
            })
            .collect())
    }

    fn profile_view(&self, state: &State) -> ProfileView {
        ProfileView {
            space: state
                .spaces
                .first()
                .map(|s| s.slug.clone())
                .unwrap_or_default(),
            email: state.email.clone(),
            name: state.me.name.clone(),
            username: state.me.username.clone(),
            avatar: self
                .face_of(state, &state.me.username)
                .map(|p| p.display().to_string()),
            sort_spaces: state.me.sort_spaces.clone(),
            sort_projects: state.me.sort_projects.clone(),
            space_order: state.me.space_order.clone(),
            space_colours: state
                .spaces
                .iter()
                .map(|s| (s.slug.clone(), Demo::slot(state, s)))
                .collect(),
            fresh: true,
            read_at: Some(self.clock.stamp()),
            note: None,
        }
    }

    pub fn profile(&self) -> Result<ProfileView, CoreError> {
        Ok(self.profile_view(&self.state()))
    }

    pub fn set_profile(&self, edit: &ProfileEdit) -> Result<ProfileView, CoreError> {
        let name = edit.name.as_deref().map(str::trim);
        let username = edit
            .username
            .as_deref()
            .map(|u| u.trim().trim_start_matches('@'));
        if name.is_some_and(str::is_empty) {
            return Err(invalid("a name needs words"));
        }
        if username.is_some_and(str::is_empty) {
            return Err(invalid("a username needs letters"));
        }
        let mut state = self.state();
        if let Some(name) = name {
            state.me.name = name.to_owned();
        }
        if let Some(username) = username
            && username != state.me.username
        {
            let old = std::mem::replace(&mut state.me.username, username.to_owned());
            for person in state.people.iter_mut().filter(|p| p.username == old) {
                person.username = username.to_owned();
            }
            for card in &mut state.cards {
                for who in [&mut card.reporter]
                    .into_iter()
                    .chain(card.assignee.as_mut())
                    .chain(card.last.as_mut().map(|l| &mut l.0))
                    .chain(card.comments.iter_mut().map(|c| &mut c.who))
                    .chain(card.events.iter_mut().map(|e| &mut e.who))
                {
                    if *who == old {
                        *who = username.to_owned();
                    }
                }
            }
        }
        Ok(self.profile_view(&state))
    }

    pub fn set_picture(&self, file: &Path) -> Result<ProfileView, CoreError> {
        let bytes = std::fs::read(file)
            .map_err(|e| invalid(format!("cannot read {}: {e}", file.display())))?;
        if crate::profile::picture_type(&bytes).is_none() {
            return Err(invalid(format!(
                "{} is not a PNG, JPEG or WebP image",
                file.display()
            )));
        }
        let mut state = self.state();
        state.me.avatar = Some(file.display().to_string());
        Ok(self.profile_view(&state))
    }

    pub fn clear_picture(&self) -> Result<ProfileView, CoreError> {
        let mut state = self.state();
        let me = state.me.username.clone();
        state.me.avatar = None;
        for person in state.people.iter_mut().filter(|p| p.username == me) {
            person.face = String::new();
        }
        Ok(self.profile_view(&state))
    }

    pub fn set_sorts(&self, prefs: &SortPrefs) -> Result<ProfileView, CoreError> {
        let word = |w: Option<&str>| match w.map(str::trim) {
            None => Ok(None),
            Some("smart" | "activity") => Ok(Some("smart".to_owned())),
            Some("manual") => Ok(Some("manual".to_owned())),
            Some(other) => Err(invalid(format!("{other} is not a sort: smart or manual"))),
        };
        let spaces = word(prefs.sort_spaces.as_deref())?;
        let projects = word(prefs.sort_projects.as_deref())?;
        if spaces.is_none() && projects.is_none() && prefs.space_order.is_none() {
            return Err(invalid(
                "give sort_spaces, sort_projects or space_order to change",
            ));
        }
        let view = {
            let mut state = self.state();
            if let Some(spaces) = spaces {
                state.me.sort_spaces = spaces;
            }
            if let Some(projects) = projects {
                state.me.sort_projects = projects;
            }
            if let Some(order) = &prefs.space_order {
                state.me.space_order = order.clone();
            }
            self.profile_view(&state)
        };
        self.tell(vec![Event::SpacesChanged]);
        Ok(view)
    }

    pub fn kept_profile(&self) -> Option<ProfileView> {
        Some(self.profile_view(&self.state()))
    }

    pub fn set_project_order(&self, space: &str, names: &[String]) -> Result<(), CoreError> {
        {
            let mut state = self.state();
            Demo::space_known(&state, space)?;
            let place = |name: &str| names.iter().position(|n| n == name).unwrap_or(usize::MAX);
            let (mut mine, rest): (Vec<ProjectRow>, Vec<ProjectRow>) =
                state.projects.drain(..).partition(|p| p.space == space);
            mine.sort_by_key(|p| place(&p.name));
            state.projects = rest;
            state.projects.extend(mine);
        }
        self.tell(vec![Event::BoardChanged {
            space: space.to_owned(),
        }]);
        Ok(())
    }

    pub fn project_activity(&self, space: &str) -> Result<Vec<ProjectActivity>, CoreError> {
        let state = self.state();
        Demo::space_known(&state, space)?;
        let quiet = self.clock.ago(80 * 24 * 60);
        Ok(state
            .projects
            .iter()
            .filter(|p| p.space == space)
            .map(|p| ProjectActivity {
                name: p.name.clone(),
                active_at: if p.quiet {
                    Some(quiet.clone())
                } else {
                    state
                        .cards
                        .iter()
                        .filter(|c| c.space == space && c.project == p.name)
                        .flat_map(|c| {
                            [
                                Some(c.created_at.clone()),
                                c.last.as_ref().map(|l| l.1.clone()),
                            ]
                        })
                        .flatten()
                        .max()
                },
                archived: p.archived,
            })
            .collect())
    }

    pub fn add_project(&self, space: &str, project: &str) -> Result<(), CoreError> {
        {
            let mut state = self.state();
            Demo::space_known(&state, space)?;
            let wanted = project.to_lowercase();
            if state
                .projects
                .iter()
                .any(|p| p.space == space && p.name.to_lowercase() == wanted)
            {
                return Err(invalid(format!("a project called {project} exists")));
            }
            let tint = state.projects.iter().filter(|p| p.space == space).count();
            state.projects.push(ProjectRow {
                space: space.to_owned(),
                name: project.to_owned(),
                tint,
                archived: false,
                quiet: false,
            });
        }
        self.tell(vec![Event::BoardChanged {
            space: space.to_owned(),
        }]);
        Ok(())
    }

    pub fn archive_project(
        &self,
        space: &str,
        project: &str,
        archived: bool,
    ) -> Result<(), CoreError> {
        {
            let mut state = self.state();
            Demo::space_known(&state, space)?;
            let row = state
                .projects
                .iter_mut()
                .find(|p| p.space == space && p.name == project)
                .ok_or_else(|| invalid(format!("{space} has no project {project}")))?;
            row.archived = archived;
        }
        self.tell(vec![Event::BoardChanged {
            space: space.to_owned(),
        }]);
        Ok(())
    }

    pub fn done(&self, query: &DoneQuery) -> Result<DoneView, CoreError> {
        let pick = crate::api::more::pick_of(query)?;
        let board = self.board(&BoardQuery {
            done: None,
            ..query.board.clone()
        })?;
        let lane = board
            .lanes
            .into_iter()
            .find(|l| l.lane == "done")
            .unwrap_or(LaneView {
                lane: "done".into(),
                label: "Done".into(),
                cards: Vec::new(),
                total: 0,
            });
        let today = self.clock.day();
        let day_of = |c: &CardSummary| {
            c.done_at
                .as_deref()
                .and_then(|at| crate::card::civil_day(&at[..10.min(at.len())]))
                .unwrap_or(today)
        };
        let counted = |days: crate::done::Days| {
            lane.cards.iter().filter(|c| days.holds(day_of(c))).count() as u64
        };
        let period =
            |id: &str, label: String, days: crate::done::Days| crate::api::more::DonePeriod {
                id: id.to_owned(),
                label,
                from: crate::card::day_name(days.from),
                to: crate::card::day_name(days.last(today)),
                count: counted(days),
            };
        let periods = [
            crate::done::Stretch::Week,
            crate::done::Stretch::Month,
            crate::done::Stretch::Year,
        ]
        .into_iter()
        .filter_map(|s| Some(period(s.id(), s.label().to_owned(), s.days(today)?)))
        .collect();
        let (picked, cards) = match pick {
            Some(pick) => {
                let days = pick.days(today);
                let cards = lane
                    .cards
                    .iter()
                    .filter(|c| days.holds(day_of(c)))
                    .cloned()
                    .collect();
                (period(pick.stretch.id(), pick.label(today), days), cards)
            }
            None => (
                period(
                    "last-35-days",
                    "Last 35 days".to_owned(),
                    crate::done::Days::between(today - 34, today),
                ),
                lane.cards.clone(),
            ),
        };
        Ok(DoneView {
            space: query.board.space.clone(),
            label: lane.label,
            total: lane.total as u64,
            period: picked,
            periods,
            cards,
        })
    }

    pub fn due_cards(&self) -> Result<Vec<CardSummary>, CoreError> {
        let state = self.state();
        let mut found: Vec<CardSummary> = state
            .cards
            .iter()
            .filter(|c| c.lane != "done" && c.due.is_some())
            .map(|c| self.summary(&state, c))
            .collect();
        found.sort_by(|a, b| {
            a.due
                .cmp(&b.due)
                .then_with(|| a.space.cmp(&b.space))
                .then_with(|| a.key.cmp(&b.key))
        });
        Ok(found)
    }

    pub fn card_more(&self, card: &CardRef) -> Result<CardMore, CoreError> {
        let state = self.state();
        let c = &state.cards[Demo::at(&state, card)?];
        let me = self.person(&state, &state.me.username, false);
        Ok(CardMore {
            space: c.space.clone(),
            key: c.key.clone(),
            mark: c.mark.as_ref().map(|mark| MarkNote {
                mark: mark.clone(),
                by: None,
                at: c
                    .last
                    .as_ref()
                    .map_or_else(|| c.created_at.clone(), |l| l.1.clone()),
                note: c.mark_note.clone(),
                comment: None,
            }),
            links: c
                .links
                .iter()
                .map(|reference| LinkView {
                    reference: reference.clone(),
                    note: None,
                    by: Some(me.clone()),
                    at: self.clock.stamp(),
                })
                .collect(),
            commits: Vec::new(),
            landings: c
                .landed
                .iter()
                .map(|l| LandingView {
                    host: l.host.clone(),
                    at: l.at.clone(),
                    sha: l.sha.clone(),
                    version: l.version.clone(),
                })
                .collect(),
            landing_branch: false,
            github: Vec::new(),
            duplicate_of: c.duplicate_of.clone(),
            merged: c
                .merged
                .iter()
                .map(|(key, title)| MergedView {
                    key: key.clone(),
                    title: title.clone(),
                })
                .collect(),
            fresh: true,
        })
    }
}

impl Demo {
    pub fn new_card(&self, card: &NewCard) -> Result<String, CoreError> {
        if !KINDS.contains(&card.kind.as_str()) {
            return Err(invalid(format!(
                "{} is not a kind: {}",
                card.kind,
                KINDS.join(", ")
            )));
        }
        let title = card.title.trim();
        if title.is_empty() {
            return Err(invalid("a card needs a title"));
        }
        let (uid, key) = {
            let mut state = self.state();
            Demo::space_known(&state, &card.space)?;
            if !state
                .projects
                .iter()
                .any(|p| p.space == card.space && p.name == card.project)
            {
                return Err(invalid(format!(
                    "{} has no project {}",
                    card.space, card.project
                )));
            }
            let n = state
                .cards
                .iter()
                .filter(|c| c.space == card.space)
                .filter_map(|c| crate::wire::item_number(&c.key))
                .max()
                .unwrap_or(0)
                + 1;
            let key = format!("{}-{n}", crate::wire::prefix(&card.kind));
            state.next_id += 1;
            let uid = format!("sample-{}", state.next_id);
            let me = state.me.username.clone();
            let stamp = self.clock.stamp();
            let top = state
                .cards
                .iter()
                .position(|c| c.space == card.space && c.lane == "new")
                .unwrap_or(state.cards.len());
            state.cards.insert(
                top,
                Card {
                    space: card.space.clone(),
                    key: key.clone(),
                    kind: card.kind.clone(),
                    lane: "new".into(),
                    project: card.project.clone(),
                    title: title.to_owned(),
                    assignee: None,
                    due: None,
                    mark: None,
                    mark_note: None,
                    last: Some((me.clone(), stamp.clone(), false)),
                    reporter: me,
                    agent: false,
                    via: None,
                    created_at: stamp,
                    done_at: None,
                    page: None,
                    body: card.body.clone(),
                    comments: Vec::new(),
                    events: Vec::new(),
                    files: Vec::new(),
                    handling: None,
                    landed: Vec::new(),
                    links: Vec::new(),
                    duplicate_of: None,
                    merged: Vec::new(),
                },
            );
            (uid, key)
        };
        self.tell(vec![
            Event::CardFiled {
                space: card.space.clone(),
                client_uid: uid.clone(),
                key: Some(key),
                error: None,
            },
            Event::BoardChanged {
                space: card.space.clone(),
            },
        ]);
        Ok(uid)
    }

    pub fn move_card(&self, card: &CardRef, to: &MoveTo) -> Result<(), CoreError> {
        if !LANES.contains(&to.lane.as_str()) {
            return Err(invalid(format!(
                "{} is not a lane: {}",
                to.lane,
                LANES.join(", ")
            )));
        }
        let stamp = self.clock.stamp();
        self.write(card, |demo, state, at| {
            let mut moved = state.cards.remove(at);
            let from = std::mem::replace(&mut moved.lane, to.lane.clone());
            moved.done_at = (to.lane == "done").then(|| stamp.clone());
            let beside = |key: &Option<String>| {
                key.as_deref().and_then(|k| {
                    state.cards.iter().position(|c| {
                        c.space == moved.space && same(&c.key, k) && c.lane == to.lane
                    })
                })
            };
            let place = beside(&to.before)
                .or_else(|| beside(&to.after).map(|i| i + 1))
                .or_else(|| {
                    state
                        .cards
                        .iter()
                        .position(|c| c.space == moved.space && c.lane == to.lane)
                })
                .unwrap_or(state.cards.len());
            state.cards.insert(place, moved);
            let label = Demo::label(state, &to.lane);
            demo.happened(
                state,
                place,
                "status",
                format!("moved it to {label}"),
                json!({"from": from, "to": to.lane}),
            );
            if let Some(note) = to.note.as_deref().map(str::trim).filter(|n| !n.is_empty()) {
                state.next_id += 1;
                let said = Said {
                    id: state.next_id,
                    parent: None,
                    who: state.me.username.clone(),
                    agent: false,
                    at: stamp.clone(),
                    body: note.to_owned(),
                    internal: false,
                    reactions: Vec::new(),
                    files: Vec::new(),
                };
                state.cards[place].comments.push(said);
            }
            Ok(())
        })
    }

    pub fn comment(&self, card: &CardRef, comment: &NewComment) -> Result<(), CoreError> {
        let body = comment.body.trim();
        if body.is_empty() {
            return Err(invalid("a comment needs words"));
        }
        let stamp = self.clock.stamp();
        self.write(card, |_, state, at| {
            if let Some(parent) = comment.parent
                && !state.cards[at].comments.iter().any(|c| c.id == parent)
            {
                return Err(invalid(format!("{} has no comment {parent}", card.key)));
            }
            state.next_id += 1;
            let said = Said {
                id: state.next_id,
                parent: comment.parent,
                who: state.me.username.clone(),
                agent: false,
                at: stamp,
                body: body.to_owned(),
                internal: comment.internal,
                reactions: Vec::new(),
                files: Vec::new(),
            };
            state.cards[at].comments.push(said);
            Ok(())
        })
    }

    pub fn react(
        &self,
        card: &CardRef,
        comment: i64,
        emoji: &str,
        on: bool,
    ) -> Result<(), CoreError> {
        if !REACTIONS.contains(&emoji) {
            return Err(invalid(format!(
                "{emoji} is not a reaction: {}",
                REACTIONS.join(" ")
            )));
        }
        self.write(card, |_, state, at| {
            let name = state.me.name.clone();
            let said = state.cards[at]
                .comments
                .iter_mut()
                .find(|c| c.id == comment)
                .ok_or_else(|| invalid(format!("{} has no comment {comment}", card.key)))?;
            if on && !said.reactions.iter().any(|r| r.emoji == emoji) {
                said.reactions.push(ReactionView {
                    emoji: emoji.to_owned(),
                    count: 0,
                    mine: false,
                    by: Vec::new(),
                });
            }
            for reaction in said.reactions.iter_mut().filter(|r| r.emoji == emoji) {
                if reaction.mine != on {
                    reaction.mine = on;
                    if on {
                        reaction.count += 1;
                        reaction.by.push(name.clone());
                    } else {
                        reaction.count = reaction.count.saturating_sub(1);
                        reaction.by.retain(|n| *n != name);
                    }
                }
            }
            said.reactions.retain(|r| r.count > 0);
            Ok(())
        })
    }

    pub fn assign(&self, card: &CardRef, username: Option<&str>) -> Result<(), CoreError> {
        let who = username
            .map(|u| u.trim().trim_start_matches('@').to_owned())
            .filter(|u| !u.is_empty());
        self.write(card, |demo, state, at| {
            if let Some(who) = &who
                && !state.people.iter().any(|p| p.username == *who)
            {
                return Err(invalid(format!("{who} is not a person of {}", card.space)));
            }
            state.cards[at].assignee = who.clone();
            let said = match &who {
                Some(who) => format!("assigned it to @{who}"),
                None => "unassigned it".to_owned(),
            };
            demo.happened(state, at, "assignee", said, json!({"to": who}));
            Ok(())
        })
    }

    pub fn set_due(&self, card: &CardRef, due: Option<&str>) -> Result<(), CoreError> {
        let due = due.map(str::trim).filter(|d| !d.is_empty());
        if let Some(day) = due
            && crate::card::civil_day(day).is_none()
        {
            return Err(invalid(format!("{day} is not a day: use YYYY-MM-DD")));
        }
        self.write(card, |demo, state, at| {
            state.cards[at].due = due.map(str::to_owned);
            let said = match due {
                Some(day) => format!("set it due {day}"),
                None => "cleared the due day".to_owned(),
            };
            demo.happened(state, at, "due", said, json!({"to": due}));
            Ok(())
        })
    }

    pub fn set_mark(
        &self,
        card: &CardRef,
        mark: Option<&str>,
        note: Option<&str>,
    ) -> Result<(), CoreError> {
        let mark = mark
            .map(str::trim)
            .filter(|m| !m.is_empty() && *m != "none");
        if let Some(word) = mark
            && word != "check"
            && word != "cross"
        {
            return Err(invalid(format!(
                "{word} is not a mark: check, cross or none"
            )));
        }
        self.write(card, |demo, state, at| {
            state.cards[at].mark = mark.map(str::to_owned);
            state.cards[at].mark_note = note
                .map(str::trim)
                .filter(|n| !n.is_empty())
                .map(str::to_owned);
            let said = match mark {
                Some(mark) => format!("marked it {mark}"),
                None => "cleared the mark".to_owned(),
            };
            demo.happened(state, at, "mark", said, json!({"to": mark}));
            Ok(())
        })
    }

    pub fn edit(&self, card: &CardRef, edit: &CardEdit) -> Result<(), CoreError> {
        if let Some(kind) = &edit.kind
            && !KINDS.contains(&kind.as_str())
        {
            return Err(invalid(format!(
                "{kind} is not a kind: {}",
                KINDS.join(", ")
            )));
        }
        if edit.title.as_deref().is_some_and(|t| t.trim().is_empty()) {
            return Err(invalid("a card needs a title"));
        }
        self.write(card, |demo, state, at| {
            if let Some(project) = &edit.project
                && !state
                    .projects
                    .iter()
                    .any(|p| p.space == card.space && p.name == *project)
            {
                return Err(invalid(format!("{} has no project {project}", card.space)));
            }
            let c = &mut state.cards[at];
            if let Some(title) = &edit.title {
                c.title = title.trim().to_owned();
            }
            if let Some(body) = &edit.body {
                c.body = body.clone();
            }
            if let Some(kind) = &edit.kind {
                c.kind = kind.clone();
            }
            if let Some(project) = &edit.project {
                c.project = project.clone();
            }
            demo.happened(state, at, "title", "edited it".to_owned(), Value::Null);
            Ok(())
        })
    }

    pub fn attach(&self, card: &CardRef, files: &[PathBuf]) -> Result<(), CoreError> {
        if files.is_empty() {
            return Err(invalid("name a file to attach"));
        }
        let stamp = self.clock.stamp();
        self.write(card, |_, state, at| {
            for file in files {
                let name = file
                    .file_name()
                    .map(|n| n.to_string_lossy().into_owned())
                    .unwrap_or_else(|| "file".to_owned());
                let image = [".png", ".jpg", ".jpeg", ".gif", ".webp"]
                    .iter()
                    .any(|end| name.to_lowercase().ends_with(end));
                state.next_id += 1;
                let id = state.next_id;
                state.cards[at].files.push(Kept {
                    id,
                    name,
                    content_type: if image {
                        "image/png"
                    } else {
                        "application/octet-stream"
                    }
                    .to_owned(),
                    bytes: std::fs::metadata(file).map_or(0, |m| m.len() as i64),
                    role: "file".into(),
                    at: stamp.clone(),
                    file: None,
                    comment: None,
                });
            }
            Ok(())
        })
    }

    fn waits(
        &self,
        card: &CardRef,
        change: impl FnOnce(&mut State, &Clock),
    ) -> Result<(), CoreError> {
        {
            let mut state = self.state();
            Demo::at(&state, card)?;
            change(&mut state, &self.clock);
        }
        self.tell(vec![
            Event::WaitingChanged {
                space: card.space.clone(),
            },
            Event::BoardChanged {
                space: card.space.clone(),
            },
        ]);
        Ok(())
    }

    pub fn dismiss(&self, card: &CardRef) -> Result<(), CoreError> {
        self.waits(card, |state, _| {
            for w in state
                .waiting
                .iter_mut()
                .filter(|w| w.space == card.space && same(&w.key, &card.key))
            {
                w.dismissed = true;
            }
        })
    }

    pub fn undismiss(&self, card: &CardRef) -> Result<(), CoreError> {
        self.waits(card, |state, _| {
            for w in state
                .waiting
                .iter_mut()
                .filter(|w| w.space == card.space && same(&w.key, &card.key))
            {
                w.dismissed = false;
            }
        })
    }

    pub fn pin(&self, card: &CardRef, on: bool) -> Result<(), CoreError> {
        self.waits(card, |state, clock| {
            let at = clock.stamp();
            match state
                .waiting
                .iter_mut()
                .find(|w| w.space == card.space && same(&w.key, &card.key))
            {
                Some(w) if on => {
                    if w.pinned_at.is_none() {
                        w.pinned_at = Some(at);
                    }
                }
                Some(w) => w.pinned_at = None,
                None if on => state.waiting.push(Wait {
                    space: card.space.clone(),
                    key: card.key.clone(),
                    reason: crate::api::PINNED.to_owned(),
                    ask: None,
                    pinned_at: Some(at),
                    dismissed: false,
                }),
                None => {}
            }
            state
                .waiting
                .retain(|w| w.pinned_at.is_some() || w.reason != crate::api::PINNED);
        })
    }

    pub fn answer_ask(
        &self,
        card: &CardRef,
        go: bool,
        note: Option<&str>,
    ) -> Result<(), CoreError> {
        let stamp = self.clock.stamp();
        self.write(card, |_, state, at| {
            let body = match note.map(str::trim).filter(|n| !n.is_empty()) {
                Some(note) if go => format!("Go. {note}"),
                Some(note) => format!("No. {note}"),
                None if go => "Go.".to_owned(),
                None => "No.".to_owned(),
            };
            state.next_id += 1;
            let said = Said {
                id: state.next_id,
                parent: None,
                who: state.me.username.clone(),
                agent: false,
                at: stamp,
                body,
                internal: false,
                reactions: Vec::new(),
                files: Vec::new(),
            };
            state.cards[at].comments.push(said);
            state.waiting.retain(|w| {
                !(w.space == card.space && same(&w.key, &card.key) && w.reason == "ask")
            });
            Ok(())
        })
    }

    pub fn add_link(&self, card: &CardRef, reference: &str) -> Result<(), CoreError> {
        let reference = reference.trim();
        if reference.is_empty() || reference.chars().count() > 200 {
            return Err(invalid("a link is 1 to 200 characters"));
        }
        self.write(card, |_, state, at| {
            state.cards[at].links.push(reference.to_owned());
            Ok(())
        })
    }

    pub fn merge_cards(
        &self,
        space: &str,
        keys: &[String],
        into: &str,
    ) -> Result<MergeView, CoreError> {
        let target = CardRef {
            space: space.to_owned(),
            key: into.to_owned(),
        };
        let mut merged = Vec::new();
        let mut unchanged = Vec::new();
        let stamp = self.clock.stamp();
        {
            let mut state = self.state();
            let to = Demo::at(&state, &target)?;
            let into_key = state.cards[to].key.clone();
            for key in keys {
                let one = CardRef {
                    space: space.to_owned(),
                    key: key.clone(),
                };
                let at = Demo::at(&state, &one)?;
                if at == to || state.cards[at].duplicate_of.is_some() {
                    unchanged.push(state.cards[at].key.clone());
                    continue;
                }
                let c = &mut state.cards[at];
                c.duplicate_of = Some(into_key.clone());
                c.lane = "done".into();
                c.done_at = Some(stamp.clone());
                let folded = (c.key.clone(), c.title.clone());
                merged.push(folded.0.clone());
                let to = Demo::at(&state, &target)?;
                state.cards[to].merged.push(folded);
            }
        }
        self.tell(vec![Event::BoardChanged {
            space: space.to_owned(),
        }]);
        Ok(MergeView {
            into: into.to_owned(),
            merged,
            unchanged,
        })
    }

    pub fn delete_card(&self, card: &CardRef) -> Result<DeletedView, CoreError> {
        let gone = {
            let mut state = self.state();
            let at = Demo::at(&state, card)?;
            let gone = state.cards.remove(at);
            state
                .waiting
                .retain(|w| !(w.space == gone.space && same(&w.key, &gone.key)));
            gone
        };
        self.tell(vec![
            Event::BoardChanged {
                space: card.space.clone(),
            },
            Event::WaitingChanged {
                space: card.space.clone(),
            },
        ]);
        Ok(DeletedView {
            key: gone.key,
            comments: gone.comments.len() as u64,
            files: gone.files.len() as u64,
            retrying: 0,
            unlinked: Vec::new(),
        })
    }

    pub fn codes(&self, space: &str) -> Result<Vec<CodeEntry>, CoreError> {
        let state = self.state();
        Demo::space_known(&state, space)?;
        Ok(state
            .codes
            .iter()
            .cloned()
            .map(|mut code| {
                code.avatar = code
                    .username
                    .as_deref()
                    .and_then(|u| self.face_of(&state, u));
                code
            })
            .collect())
    }

    pub fn invite(&self, _space: &str, _invite: &Invite) -> Result<Invited, CoreError> {
        Err(refused(NO_INVITE))
    }

    pub fn relink_code(&self, _space: &str, _id: i64) -> Result<Invited, CoreError> {
        Err(refused(NO_INVITE))
    }

    fn code(
        &self,
        space: &str,
        id: i64,
        change: impl FnOnce(&mut CodeEntry),
    ) -> Result<CodeEntry, CoreError> {
        let code = {
            let mut state = self.state();
            Demo::space_known(&state, space)?;
            let code = state
                .codes
                .iter_mut()
                .find(|c| c.id == id)
                .ok_or_else(|| invalid(format!("no invite {id} in {space}")))?;
            change(code);
            let code = code.clone();
            if let Some(username) = &code.username {
                let role = serde_json::to_value(code.role)
                    .ok()
                    .and_then(|v| v.as_str().map(str::to_owned))
                    .unwrap_or_default();
                for person in state.people.iter_mut().filter(|p| p.username == *username) {
                    person.role = role.clone();
                }
            }
            code
        };
        self.tell(vec![Event::PeopleChanged {
            space: space.to_owned(),
        }]);
        Ok(code)
    }

    pub fn set_code_role(&self, space: &str, id: i64, role: Role) -> Result<CodeEntry, CoreError> {
        self.code(space, id, |code| code.role = role)
    }

    pub fn revoke_code(&self, space: &str, id: i64) -> Result<CodeEntry, CoreError> {
        self.code(space, id, |code| code.state = "revoked".into())
    }

    pub fn delete_code(&self, space: &str, id: i64) -> Result<(), CoreError> {
        let mut state = self.state();
        Demo::space_known(&state, space)?;
        let before = state.codes.len();
        state.codes.retain(|c| c.id != id || c.state != "revoked");
        if state.codes.len() == before {
            return Err(invalid(format!(
                "invite {id} is not a revoked one in {space}; revoke it first"
            )));
        }
        Ok(())
    }

    pub fn refuse_sign_in<T>(&self) -> Result<T, CoreError> {
        Err(refused(NO_SIGN_IN))
    }
}

pub const OWNERS_ONLY: &str = "only an Owner may do this";

impl Demo {
    fn owner(state: &State, space: &str) -> Result<(), CoreError> {
        Demo::space_known(state, space)?;
        let me = &state.me.username;
        if state
            .people
            .iter()
            .any(|p| &p.username == me && p.role == "owner")
        {
            Ok(())
        } else {
            Err(refused(OWNERS_ONLY))
        }
    }

    fn reporter(state: &State, username: &str) -> ReportPerson {
        ReportPerson {
            username: Some(username.to_owned()),
            name: Demo::name_of(state, username),
        }
    }

    pub fn report(&self, card: &CardRef, report: &NewReport) -> Result<Reported, CoreError> {
        let report = crate::api::moderation::checked(report).map_err(invalid)?;
        let mut state = self.state();
        let c = &state.cards[Demo::at(&state, card)?];
        let said = match report.comment {
            Some(id) => Some(
                c.comments
                    .iter()
                    .find(|m| m.id == id)
                    .ok_or_else(|| invalid(format!("{} has no comment {id}", c.key)))?,
            ),
            None => None,
        };
        let me = state.me.username.clone();
        let space_name = state
            .spaces
            .iter()
            .find(|s| s.slug == c.space)
            .map_or_else(|| c.space.clone(), |s| s.name.clone());
        let text = format!(
            "Thanks. The Owners of {space_name} will look at it. Only they see that it came from you."
        );
        if let Some(open) = state.reports.iter().find(|r| {
            r.state == "open"
                && r.space == c.space
                && same(&r.key, &c.key)
                && r.comment == report.comment
                && r.by.as_ref().and_then(|b| b.username.as_deref()) == Some(me.as_str())
        }) {
            return Ok(Reported {
                report: open.clone(),
                said: text,
            });
        }
        let view = ReportView {
            id: state.reports.iter().map(|r| r.id).max().unwrap_or(0) + 1,
            space: c.space.clone(),
            key: c.key.clone(),
            title: c.title.clone(),
            comment: report.comment,
            excerpt: said.map(|m| crate::api::moderation::excerpt(&m.body)),
            author: Some(Demo::reporter(
                &state,
                said.map_or(c.reporter.as_str(), |m| m.who.as_str()),
            )),
            reason: report.reason,
            note: report.note.unwrap_or_default(),
            at: self.clock.stamp(),
            state: "open".to_owned(),
            by: Some(Demo::reporter(&state, &me)),
        };
        state.reports.push(view.clone());
        Ok(Reported {
            report: view,
            said: text,
        })
    }

    pub fn reports(&self, space: &str, all: bool) -> Result<Vec<ReportView>, CoreError> {
        let state = self.state();
        Demo::owner(&state, space)?;
        let mut open: Vec<ReportView> = state
            .reports
            .iter()
            .filter(|r| r.space == space && r.state == "open")
            .cloned()
            .collect();
        open.sort_by(|a, b| (&b.at, b.id).cmp(&(&a.at, a.id)));
        if all {
            let mut closed: Vec<ReportView> = state
                .reports
                .iter()
                .filter(|r| r.space == space && r.state != "open")
                .cloned()
                .collect();
            closed.sort_by(|a, b| (&b.at, b.id).cmp(&(&a.at, a.id)));
            open.extend(closed.into_iter().take(50));
        }
        Ok(open)
    }

    pub fn dismiss_report(&self, space: &str, id: i64) -> Result<ReportView, CoreError> {
        let mut state = self.state();
        Demo::owner(&state, space)?;
        let report = state
            .reports
            .iter_mut()
            .find(|r| r.space == space && r.id == id)
            .ok_or_else(|| invalid(format!("{space} has no report {id}")))?;
        report.state = "dismissed".to_owned();
        Ok(report.clone())
    }

    pub fn delete_comment(
        &self,
        card: &CardRef,
        comment: i64,
    ) -> Result<DeletedComment, CoreError> {
        Demo::owner(&self.state(), &card.space)?;
        self.write(card, |_, state, at| {
            let c = &mut state.cards[at];
            let place = c
                .comments
                .iter()
                .position(|m| m.id == comment)
                .ok_or_else(|| invalid(format!("{} has no comment {comment}", c.key)))?;
            let gone = c.comments.remove(place);
            for reply in c.comments.iter_mut().filter(|m| m.parent == Some(comment)) {
                reply.parent = None;
            }
            let before = c.files.len();
            c.files
                .retain(|f| f.comment != Some(comment) && !gone.files.contains(&f.id));
            let files = (before - c.files.len()) as u64;
            let (space, key) = (c.space.clone(), c.key.clone());
            let mut reports = 0;
            for report in state.reports.iter_mut().filter(|r| {
                r.space == space
                    && same(&r.key, &key)
                    && r.comment == Some(comment)
                    && r.state == "open"
            }) {
                report.state = "removed".to_owned();
                reports += 1;
            }
            Ok(DeletedComment {
                key,
                comment,
                files,
                reports,
            })
        })
    }

    pub fn set_block(&self, username: &str, on: bool) -> Result<BlockView, CoreError> {
        let (view, spaces) = {
            let mut state = self.state();
            let mine = [state.me.username.clone()];
            let username =
                crate::blocks::username_of(username, &mine).map_err(|missed| match missed {
                    crate::blocks::Missed::Invalid(why) | crate::blocks::Missed::Space(why) => {
                        invalid(why)
                    }
                })?;
            if !state.people.iter().any(|p| p.username == username) {
                return Err(invalid(crate::blocks::no_one(&username)));
            }
            let spaces: Vec<String> = state.spaces.iter().map(|s| s.slug.clone()).collect();
            let name = Demo::name_of(&state, &username);
            let stamp = self.clock.stamp();
            state.blocks.retain(|(_, b)| b.username != username);
            if on {
                for space in &spaces {
                    state.blocks.push((
                        space.clone(),
                        Blocked {
                            username: username.clone(),
                            name: name.clone(),
                            at: stamp.clone(),
                        },
                    ));
                }
            }
            let view = BlockView {
                avatar: self.face_of(&state, &username),
                username,
                name,
                spaces: spaces.clone(),
                at: stamp,
            };
            (view, spaces)
        };
        let mut told = Vec::new();
        for space in spaces {
            told.push(Event::BoardChanged {
                space: space.clone(),
            });
            told.push(Event::WaitingChanged { space });
        }
        self.tell(told);
        Ok(view)
    }

    pub fn blocked(&self) -> Result<Vec<BlockView>, CoreError> {
        let state = self.state();
        let mut kept = crate::blocks::Kept::new();
        for (space, blocked) in &state.blocks {
            kept.entry(space.clone()).or_default().push(blocked.clone());
        }
        Ok(crate::blocks::gather(&kept)
            .into_iter()
            .map(|a| BlockView {
                avatar: self.face_of(&state, &a.username),
                username: a.username,
                name: a.name,
                spaces: a.spaces,
                at: a.at,
            })
            .collect())
    }

    pub fn delete_profile(&self) -> DeletedProfile {
        DeletedProfile {
            email: String::new(),
            left: Vec::new(),
            kept: Vec::new(),
            sample: true,
        }
    }
}

#[cfg(test)]
mod tests;

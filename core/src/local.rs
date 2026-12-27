use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::Arc;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::card::{Lane, NewCard, NewComment, ProjectChange, StatusChange, iso, refusal};
use crate::client::{Client, now, segment};
use crate::one_board::{BoardQuery, LaneInfo, OneBoard, lane_name, meanwhile, raced};
use crate::store::{Kept, Laid, Store};
use crate::wire::{Attachment, Change, Download, ListQuery, MoveTo, SpaceRef, Thread, item_number};

const PAGE: i64 = 100;
const PRIVATE_NOTES_GONE: &str = "Private notes are gone. Send it as an ordinary comment.";
const REFUSALS: [u16; 7] = [400, 403, 404, 409, 410, 413, 422];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpaceCopy {
    pub space: SpaceRef,
    pub read_at: String,
    pub board: Value,
    pub issues: Vec<Value>,
}

#[derive(Default)]
pub struct Shelf {
    reader: Option<Store>,
    version: i64,
    held: BTreeMap<String, Arc<Laid>>,
    pub reads: u64,
}

impl Shelf {
    fn turn(&mut self, local: &Local) -> Result<&Store, String> {
        if !local.db_file().exists() {
            self.reader = None;
        }
        let reader = match self.reader.take() {
            Some(reader) => reader,
            None => {
                self.held.clear();
                local.db()?
            }
        };
        let version = reader.version()?;
        if version != self.version {
            self.held.clear();
            self.version = version;
        }
        Ok(self.reader.insert(reader))
    }

    pub fn warm(&mut self, local: &Local, slug: &str) -> bool {
        self.turn(local).is_ok() && self.held.contains_key(slug)
    }

    pub fn take(&mut self, local: &Local, slug: &str) -> Result<Option<Arc<Laid>>, String> {
        segment(slug)?;
        self.turn(local)?;
        if let Some(shown) = self.held.get(slug) {
            return Ok(Some(Arc::clone(shown)));
        }
        let Some(shown) = self.turn(local)?.shown(slug)? else {
            return Ok(None);
        };
        self.reads += 1;
        let shown = Arc::new(shown);
        self.held.insert(slug.to_owned(), Arc::clone(&shown));
        Ok(Some(shown))
    }
}

#[derive(Debug, Clone)]
pub struct Current {
    pub copy: SpaceCopy,
    pub as_of: Option<String>,
}

pub type KeptPeople = (Vec<crate::wire::Member>, Option<String>);

const FRESH_SECONDS: i64 = 60;
const THREADS_AT_ONCE: usize = 50;

fn kept_of(copy: &SpaceCopy) -> Kept {
    Kept {
        slug: copy.space.slug.clone(),
        name: copy.space.name.clone(),
        read_at: copy.read_at.clone(),
        board: copy.board.clone(),
        issues: copy.issues.clone(),
    }
}

fn copy_of(kept: Kept) -> Result<SpaceCopy, String> {
    Ok(SpaceCopy {
        space: serde_json::from_value(json!({"slug": kept.slug, "name": kept.name}))
            .map_err(|e| e.to_string())?,
        read_at: kept.read_at,
        board: kept.board,
        issues: kept.issues,
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum Pending {
    Move {
        from: String,
        to: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        before: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        after: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        over: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        under: Option<String>,
    },
    Status {
        from: String,
        to: Lane,
        note: String,
        client_uid: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        mark: Option<String>,
    },
    Comment {
        client_uid: String,
        body: String,
        internal: bool,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        parent: Option<i64>,
    },
    Voice {
        client_uid: String,
        body: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        parent: Option<i64>,
        file: String,
        ms: u64,
        name: String,
        #[serde(rename = "type")]
        content_type: String,
        size: u64,
    },
    Edit {
        #[serde(default, skip_serializing_if = "Option::is_none")]
        title: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        body: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seen_title: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        seen_body: Option<String>,
    },
    Mark {
        mark: Option<String>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        note: Option<String>,
    },
    Project {
        project: String,
    },
    Assign {
        assignee: Option<String>,
    },
    Due {
        #[serde(default)]
        due: Option<String>,
    },
    New {
        client_uid: String,
        project: String,
        title: String,
        body: String,
        #[serde(rename = "card_kind")]
        kind: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        page: Option<crate::wire::PageRef>,
    },
    React {
        comment: i64,
        emoji: String,
        on: bool,
    },
    Dismiss,
    Undismiss,
    Pin {
        on: bool,
    },
    Kind {
        #[serde(rename = "card_kind")]
        kind: String,
    },
    Attach {
        client_uid: String,
        name: String,
        #[serde(rename = "type")]
        content_type: String,
        size: u64,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        comment: Option<i64>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        comment_uid: Option<String>,
    },
}

fn moving(from: &str, to: &str) -> String {
    if from.is_empty() {
        format!("move to {to}")
    } else {
        format!("move {from} -> {to}")
    }
}

fn short(text: &str) -> String {
    let line = text.lines().next().unwrap_or_default();
    let mut cut: String = line.chars().take(48).collect();
    if cut != text {
        cut.push('…');
    }
    cut
}

impl Pending {
    pub fn status(word: &str, request: &StatusChange) -> Pending {
        match &request.note {
            Some(note) => Pending::Status {
                from: String::new(),
                to: request.status,
                note: note.clone(),
                client_uid: request.client_uid.clone(),
                mark: request.mark.clone(),
            },
            None => Pending::Move {
                from: String::new(),
                to: word.to_owned(),
                before: None,
                after: None,
                over: None,
                under: None,
            },
        }
    }

    pub fn comment(comment: &NewComment) -> Pending {
        let (client_uid, body) = (comment.client_uid.clone(), comment.body.clone());
        match &comment.voice {
            Some(voice) => Pending::Voice {
                client_uid,
                body,
                parent: comment.parent,
                file: voice.file.clone(),
                ms: voice.ms,
                name: voice.sound.0.clone(),
                content_type: voice.sound.1.to_owned(),
                size: voice.sound.2.len() as u64,
            },
            None => Pending::Comment {
                client_uid,
                body,
                internal: false,
                parent: comment.parent,
            },
        }
    }

    fn holds(&self) -> Option<&str> {
        match self {
            Pending::Attach { client_uid, .. } => Some(client_uid),
            Pending::Voice { file, .. } => Some(file),
            _ => None,
        }
    }

    pub fn only_newer(&self) -> bool {
        matches!(
            self,
            Pending::Undismiss | Pending::Pin { .. } | Pending::Voice { .. }
        )
    }

    pub fn words(&self) -> String {
        match self {
            Pending::Move { from, to, .. } => moving(from, to),
            Pending::Status { from, to, .. } => format!("{}, with a note", moving(from, to.word())),
            Pending::Comment { body, .. } => format!("comment: {}", short(body)),
            Pending::Voice { body, ms, .. } => {
                format!("comment: {}", short(&crate::voice::said(body, Some(*ms))))
            }
            Pending::Edit { title, body, .. } => {
                let what: Vec<&str> = [
                    title.as_ref().map(|_| "title"),
                    body.as_ref().map(|_| "details"),
                ]
                .into_iter()
                .flatten()
                .collect();
                format!("edit {}", what.join(" and "))
            }
            Pending::Project { project } => format!("move to the project {project}"),
            Pending::Assign {
                assignee: Some(who),
            } => format!("assign to @{who}"),
            Pending::Assign { assignee: None } => "assign to no one".to_owned(),
            Pending::Due { due: Some(day) } => format!("due {day}"),
            Pending::Due { due: None } => "clear the due day".to_owned(),
            Pending::Mark {
                mark: Some(mark), ..
            } => {
                format!("mark {}", crate::card::mark_sign(Some(mark)))
            }
            Pending::Mark { mark: None, .. } => "clear the mark".to_owned(),
            Pending::New { title, project, .. } => {
                format!("file a card in {project}: {}", short(title))
            }
            Pending::Attach { name, .. } => format!("attach {}", short(name)),
            Pending::React {
                comment,
                emoji,
                on: true,
            } => format!("react {emoji} to comment {comment}"),
            Pending::React {
                comment,
                emoji,
                on: false,
            } => format!("take back {emoji} on comment {comment}"),
            Pending::Dismiss => "dismiss from your waiting list".to_owned(),
            Pending::Undismiss => "take back a seen on your waiting list".to_owned(),
            Pending::Pin { on: true } => "pin to your waiting list".to_owned(),
            Pending::Pin { on: false } => "unpin from your waiting list".to_owned(),
            Pending::Kind { kind } => format!("make it a {kind}"),
        }
    }

    fn start(&self) -> Option<&str> {
        match self {
            Pending::Move { from, .. } | Pending::Status { from, .. } => Some(from),
            _ => None,
        }
    }

    fn start_mut(&mut self) -> Option<&mut String> {
        match self {
            Pending::Move { from, .. } | Pending::Status { from, .. } => Some(from),
            _ => None,
        }
    }

    fn goes_to(&self) -> Option<&str> {
        match self {
            Pending::Move { to, .. } => Some(to),
            Pending::Status { to, .. } => Some(to.word()),
            _ => None,
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardNow {
    pub label: Option<String>,
    pub title: String,
    pub assignee: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Queued {
    pub n: u64,
    pub space: String,
    pub key: String,
    pub agent: bool,
    pub via: Option<String>,
    pub at: String,
    #[serde(flatten)]
    pub write: Pending,
    #[serde(default)]
    pub refused: Option<String>,
    #[serde(default)]
    pub now: Option<CardNow>,
}

impl Queued {
    fn files(&self, space: &str, uid: &str) -> bool {
        self.space == space
            && self.refused.is_none()
            && matches!(&self.write, Pending::New { client_uid, .. } if client_uid == uid)
    }
}

#[derive(Debug, Clone)]
pub struct Draft {
    pub space: String,
    pub key: String,
    pub write: Pending,
}

#[derive(Debug, Default, Serialize, Deserialize)]
struct Queue {
    last: u64,
    writes: Vec<Queued>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Renamed {
    pub n: u64,
    pub temp: String,
    pub key: String,
}

#[derive(Debug, Default)]
pub struct Flushed {
    pub sent: Vec<Queued>,
    pub refused: Vec<Queued>,
    pub renamed: Vec<Renamed>,
    pub notices: Vec<String>,
    pub stopped: Option<String>,
}

impl Flushed {
    fn take(&mut self, more: Flushed) {
        self.sent.extend(more.sent);
        self.refused.extend(more.refused);
        self.renamed.extend(more.renamed);
        self.notices.extend(more.notices);
        if more.stopped.is_some() {
            self.stopped = more.stopped;
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Under<'a> {
    Card,
    Comment(i64),
    Waiting(&'a str),
}

#[derive(Debug, Default)]
pub struct Attaching {
    pub flushed: Flushed,
    pub sent: Vec<Attachment>,
    pub queued: Vec<Queued>,
    pub why: Option<String>,
}

pub type Upload = (String, &'static str, Vec<u8>);

const FILES_CAP: u64 = 512 << 20;

#[derive(Debug)]
pub enum Outcome<T> {
    Sent(T),
    Queued { write: Box<Queued>, why: String },
}

#[derive(Debug)]
pub struct Through<T> {
    pub flushed: Flushed,
    pub outcome: Result<Outcome<T>, String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Answer {
    pub pq: String,
    pub etag: String,
    pub content_type: String,
    pub body: String,
}

const ANSWERS_KEPT: usize = 32;
const ANSWER_BYTES: usize = 2 << 20;
static PARTS: std::sync::atomic::AtomicU64 = std::sync::atomic::AtomicU64::new(0);

fn answer_name(pq: &str) -> String {
    use sha2::{Digest, Sha256};
    format!(
        "{}.json",
        crate::sign::hex(&Sha256::digest(pq.as_bytes())[..16])
    )
}

fn trim_answers(folder: &Path) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    let mut kept: Vec<(std::time::SystemTime, PathBuf)> = entries
        .flatten()
        .map(|entry| entry.path())
        .filter(|file| file.extension().and_then(|e| e.to_str()) == Some("json"))
        .filter_map(|file| Some((fs::metadata(&file).ok()?.modified().ok()?, file)))
        .collect();
    if kept.len() <= ANSWERS_KEPT {
        return;
    }
    kept.sort();
    for (_, file) in &kept[..kept.len() - ANSWERS_KEPT] {
        let _ = fs::remove_file(file);
    }
}

#[derive(Debug, Clone, Copy)]
pub(crate) enum Standing<'a> {
    In(&'a str),
    Closed,
}

pub fn out_of_reach(why: &str) -> bool {
    why.starts_with("cannot reach ")
        || crate::client::server_trouble(why)
        || crate::client::status_of(why) == Some(429)
}

fn is_refusal(why: &str) -> bool {
    crate::client::status_of(why).is_some_and(|status| REFUSALS.contains(&status))
}

pub fn data_dir() -> PathBuf {
    crate::paths::base(crate::paths::Kind::Data).join("p99")
}

pub fn private_dir(dir: &Path) -> Result<(), String> {
    let mut builder = fs::DirBuilder::new();
    builder.recursive(true);
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(dir)
        .map_err(|e| format!("{}: {e}", dir.display()))
}

pub(crate) use crate::paths::private_file;

pub(crate) fn read<T: DeserializeOwned>(file: &Path) -> Result<Option<T>, String> {
    let bytes = match fs::read(file) {
        Ok(bytes) => bytes,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(e) => return Err(format!("{}: {e}", file.display())),
    };
    serde_json::from_slice(&bytes)
        .map(Some)
        .map_err(|e| format!("{}: {e}; p99 leaves it as it is", file.display()))
}

use crate::paths::write_private as put_file;

pub(crate) fn write_atomically<T: Serialize>(file: &Path, value: &T) -> Result<(), String> {
    let mut text = serde_json::to_vec_pretty(value).map_err(|e| e.to_string())?;
    text.push(b'\n');
    put_file(file, &text)
}

pub fn same_card(a: &str, b: &str) -> bool {
    match (item_number(a), item_number(b)) {
        (Some(a), Some(b)) => a == b,
        _ => a.starts_with('~') && a.trim() == b.trim(),
    }
}

fn row_of(key: &str) -> Option<i64> {
    match key.trim().strip_prefix('~') {
        Some(temp) => temp.parse::<i64>().ok().map(|n| -n),
        None => item_number(key),
    }
}

fn board_of(client: &Client) -> Result<Value, String> {
    board_since(client, None)
}

fn board_since(client: &Client, since: Option<String>) -> Result<Value, String> {
    let board: Value = client.one_board(&BoardQuery {
        since,
        ..BoardQuery::default()
    })?;
    serde_json::from_value::<OneBoard>(board.clone())
        .map_err(|e| format!("the Worker answered an odd board: {e}"))?;
    Ok(board)
}

fn walk(client: &Client) -> Result<Vec<Value>, String> {
    let mut issues = Vec::new();
    let mut cursor: Option<String> = None;
    let mut walked = BTreeSet::new();
    loop {
        let query = ListQuery {
            scope: "all".into(),
            status: Some("any".into()),
            cursor: cursor.clone(),
            limit: PAGE,
            ..ListQuery::default()
        };
        let mut page: Value = client.json("GET", &Client::list_path(&query), None)?;
        match page.get_mut("issues").map(Value::take) {
            Some(Value::Array(found)) => issues.extend(found),
            _ => return Err("unexpected answer: no issues in the reply".to_owned()),
        }
        match page["next_cursor"].as_str() {
            Some(next) if walked.insert(next.to_owned()) => cursor = Some(next.to_owned()),
            _ => break,
        }
    }
    Ok(issues)
}

fn fresh(copy: &SpaceCopy) -> bool {
    now() - crate::card::rfc3339(&copy.read_at).unwrap_or(0) < FRESH_SECONDS
}

pub fn stamp(card: &Value) -> Option<&str> {
    card["updated_at"]
        .as_str()
        .or_else(|| card["changed_at"].as_str())
}

fn cards_of(board: &Value) -> &[Value] {
    board["cards"].as_array().map_or(&[], Vec::as_slice)
}

fn dated(board: &Value) -> bool {
    cards_of(board)
        .iter()
        .all(|card| card["created_at"].is_string())
}

fn summary_of(card: &Value) -> Option<Value> {
    let key = card["key"].as_str()?;
    Some(json!({
        "id": item_number(key)?,
        "key": key,
        "kind": card["kind"],
        "title": card["title"],
        "label": card["label"],
        "project": card["project"],
        "mark": card["mark"],
        "created_at": card["created_at"],
    }))
}

fn summaries(board: &Value, old: &[Value]) -> Vec<Value> {
    cards_of(board)
        .iter()
        .filter_map(|card| {
            if card["created_at"].is_string() {
                return summary_of(card);
            }
            let key = card["key"].as_str()?;
            old.iter()
                .find(|issue| issue["key"].as_str().is_some_and(|k| same_card(k, key)))
                .cloned()
        })
        .collect()
}

fn closing_word(board: &Value) -> Option<&str> {
    board["board"]["lanes"]
        .as_array()?
        .iter()
        .find(|lane| lane["closes"].as_bool() == Some(true))?["word"]
        .as_str()
}

fn ended(fresh: &mut Value) -> BTreeSet<i64> {
    let mut gone = BTreeSet::new();
    for field in ["deleted", "gone"] {
        let Some(Value::Array(list)) = fresh.as_object_mut().and_then(|o| o.remove(field)) else {
            continue;
        };
        gone.extend(list.iter().filter_map(|id| match id {
            Value::Number(n) => n.as_i64(),
            Value::String(key) => item_number(key),
            _ => None,
        }));
    }
    gone
}

fn caught_up(old: &Value, mut fresh: Value) -> Value {
    let gone = ended(&mut fresh);
    let Some(done) = closing_word(&fresh).map(str::to_owned) else {
        return fresh;
    };
    let is_done = |card: &Value| card["status"].as_str() == Some(done.as_str());
    let came: Vec<Value> = cards_of(&fresh).to_vec();
    let known = |key: &str| {
        came.iter()
            .any(|card| card["key"].as_str().is_some_and(|k| same_card(k, key)))
            || item_number(key).is_some_and(|n| gone.contains(&n))
    };
    let mut shelf: Vec<Value> = came.iter().filter(|c| is_done(c)).cloned().collect();
    shelf.extend(
        cards_of(old)
            .iter()
            .filter(|card| is_done(card) && card["key"].as_str().is_some_and(|k| !known(k)))
            .map(|card| {
                let mut card = card.clone();
                if let Some(now) = card["key"].as_str().and_then(crate::wire::current_key) {
                    card["key"] = Value::String(now);
                }
                card
            }),
    );
    crate::one_board::in_lane_order_json(&mut shelf);
    let mut cards: Vec<Value> = came.into_iter().filter(|c| !is_done(c)).collect();
    cards.extend(shelf);
    fresh["cards"] = Value::Array(cards);
    fresh
}

fn number(key: &str) -> Result<String, String> {
    item_number(key)
        .map(|n| n.to_string())
        .ok_or_else(|| format!("{key} isn't a card key; try BUG-12 or 12"))
}

fn deliver(client: &Client, entry: &Queued) -> Result<Option<String>, String> {
    if let Pending::New { .. } = &entry.write {
        return deliver_new(client, entry);
    }
    deliver_change(client, entry).map(|()| None)
}

fn deliver_new(client: &Client, entry: &Queued) -> Result<Option<String>, String> {
    if let Pending::New {
        client_uid,
        project,
        title,
        body,
        kind,
        page,
    } = &entry.write
    {
        return client
            .new_card(&NewCard {
                client_uid: client_uid.clone(),
                project: project.clone(),
                title: title.clone(),
                body: body.clone(),
                kind: kind.clone(),
                page: page.clone(),
            })
            .map(|reply| Some(reply.card.key));
    }
    Ok(None)
}

pub fn send_now(client: &Client, key: &str, write: &Pending) -> Result<(), String> {
    deliver_change(
        client,
        &Queued {
            n: 0,
            space: String::new(),
            key: key.to_owned(),
            agent: false,
            via: None,
            at: String::new(),
            write: write.clone(),
            refused: None,
            now: None,
        },
    )
}

fn deliver_change(client: &Client, entry: &Queued) -> Result<(), String> {
    let number = number(&entry.key)?;
    match &entry.write {
        Pending::Move {
            from,
            to,
            before,
            after,
            over,
            under,
        } => client
            .move_to(&MoveTo {
                key: number,
                from: from.clone(),
                to: to.clone(),
                board: None,
                before: before.clone(),
                after: after.clone(),
                over: over.clone(),
                under: under.clone(),
            })
            .map(|_| ()),
        Pending::Status {
            to,
            note,
            client_uid,
            mark,
            ..
        } => client
            .card_status(
                entry.key.trim(),
                &StatusChange {
                    status: *to,
                    note: Some(note.clone()),
                    client_uid: client_uid.clone(),
                    mark: mark.clone(),
                },
            )
            .map(|_| ()),
        Pending::Comment {
            client_uid,
            body,
            parent,
            ..
        } => {
            let request = NewComment {
                answers: None,
                client_uid: client_uid.clone(),
                body: body.clone(),
                parent: *parent,
                voice: None,
            };
            client.card_comment(entry.key.trim(), &request).map(|_| ())
        }
        Pending::Voice {
            client_uid,
            body,
            parent,
            file,
            ms,
            name,
            ..
        } => {
            let local = client
                .copies()
                .ok_or_else(|| "p99 keeps no copy to send the voice note from".to_owned())?;
            let kind = crate::wire::content_type(name).unwrap_or("audio/mp4");
            let request = NewComment {
                answers: None,
                client_uid: client_uid.clone(),
                body: body.clone(),
                parent: *parent,
                voice: Some(crate::voice::Voice {
                    file: file.clone(),
                    ms: *ms,
                    sound: (name.clone(), kind, local.held_upload(file)?),
                }),
            };
            client.card_comment(entry.key.trim(), &request).map(|_| ())
        }
        Pending::Edit { title, body, .. } => client
            .change(
                &number,
                &Change {
                    title: title.clone(),
                    body: body.clone(),
                    ..Change::default()
                },
            )
            .map(|_| ()),
        Pending::Project { project } => {
            let body = serde_json::to_value(ProjectChange {
                project: project.clone(),
            })
            .map_err(|e| e.to_string())?;
            let answer: Value = client.json("PATCH", &client.item(&number, "")?, Some(body))?;
            match answer.get("card") {
                Some(_) => Ok(()),
                None => Err(crate::card::NOT_YET.to_owned()),
            }
        }
        Pending::Assign { assignee } => client
            .change(
                &number,
                &Change {
                    assignee: Some(assignee.clone()),
                    ..Change::default()
                },
            )
            .map(|_| ()),
        Pending::Mark { mark, note } => client
            .change(
                &number,
                &Change {
                    mark: Some(mark.clone()),
                    note: note.clone(),
                    ..Change::default()
                },
            )
            .map(|_| ()),
        Pending::Due { due } => client
            .change(
                &number,
                &Change {
                    due: Some(due.clone()),
                    ..Change::default()
                },
            )
            .map(|_| ()),
        Pending::React { comment, emoji, on } => client
            .react(entry.key.trim(), *comment, emoji, *on)
            .map(|_| ()),
        Pending::Dismiss => client.dismiss(entry.key.trim()).map(|_| ()),
        Pending::Undismiss => client.undismiss(entry.key.trim()).map(|_| ()),
        Pending::Pin { on } => client.pin(entry.key.trim(), *on).map(|_| ()),
        Pending::Kind { kind } => client
            .change(
                &number,
                &Change {
                    kind: Some(kind.clone()),
                    ..Change::default()
                },
            )
            .map(|_| ()),
        Pending::New { .. } => Ok(()),
        Pending::Attach {
            client_uid,
            name,
            content_type,
            comment,
            comment_uid,
            ..
        } => {
            let local = client
                .copies()
                .ok_or_else(|| "p99 keeps no copy to send the file from".to_owned())?;
            let bytes = local.held_upload(client_uid)?;
            let comment = match (comment, comment_uid) {
                (Some(id), _) => Some(*id),
                (None, Some(uid)) => card_read(client, &entry.key)?.and_then(|thread| {
                    thread
                        .comments
                        .iter()
                        .find(|c| c.client_uid == *uid)
                        .map(|c| c.id)
                }),
                (None, None) => None,
            };
            client
                .attach_as(&number, client_uid, name, content_type, &bytes, comment)
                .map(|_| ())
        }
    }
}

enum Verdict {
    Sent {
        key: Option<String>,
        notice: Option<String>,
    },
    Refused(String, Option<CardNow>),
    Stop(String),
}

fn sent(key: Option<String>) -> Verdict {
    Verdict::Sent { key, notice: None }
}

fn card_read(client: &Client, key: &str) -> Result<Option<Thread>, String> {
    match client.thread(&number(key)?) {
        Ok(thread) => Ok(Some(thread)),
        Err(why) if is_refusal(&why) => Ok(None),
        Err(why) => Err(why),
    }
}

fn card_now(thread: Thread) -> CardNow {
    CardNow {
        label: thread.issue.label,
        title: thread.issue.title,
        assignee: thread.issue.assignee.map(|a| a.username),
    }
}

fn changed_at(thread: &Thread, kind: &str) -> Option<i64> {
    thread
        .events
        .iter()
        .filter(|event| event.kind == kind)
        .filter_map(|event| crate::card::rfc3339(&event.at))
        .max()
}

fn ours_newer(thread: &Thread, kind: &str, at: &str) -> bool {
    match (changed_at(thread, kind), crate::card::rfc3339(at)) {
        (Some(theirs), Some(ours)) => ours > theirs,
        _ => false,
    }
}

fn clash(client: &Client, entry: &Queued) -> Verdict {
    let Pending::Edit {
        title,
        body,
        seen_title,
        seen_body,
    } = &entry.write
    else {
        return Verdict::Stop("not an edit".to_owned());
    };
    let thread = match card_read(client, &entry.key) {
        Ok(Some(thread)) => thread,
        Ok(None) => return verdict(client, entry),
        Err(why) => return Verdict::Stop(why),
    };
    let given = [
        ("title", title, seen_title, &thread.issue.title),
        ("body", body, seen_body, &thread.issue.body),
    ];
    if given.iter().any(|(_, mine, ..)| mine.is_some())
        && given.iter().all(|(field, mine, ..)| {
            mine.as_ref().is_none_or(|mine| {
                landed_since(&thread, field, &entry.at, |to| to == mine.as_str())
            })
        })
    {
        let replaced: Vec<&str> = given
            .iter()
            .filter(|(_, mine, _, now)| mine.as_ref().is_some_and(|mine| mine != *now))
            .map(|(field, ..)| shown_as(field))
            .collect();
        let notice =
            (!replaced.is_empty()).then(|| after_yours(&entry.key, &replaced.join(" and ")));
        return Verdict::Sent { key: None, notice };
    }
    let mut theirs = Change::default();
    let mut fields = Vec::new();
    let mut newer = false;
    for (field, mine, seen, now) in given {
        let (Some(mine), Some(seen)) = (mine, seen) else {
            continue;
        };
        if now == seen || now == mine {
            continue;
        }
        let at =
            changed_at(&thread, field).or_else(|| crate::card::rfc3339(&thread.issue.updated_at));
        let theirs_newer = match (at, crate::card::rfc3339(&entry.at)) {
            (Some(theirs), Some(ours)) => theirs > ours,
            _ => false,
        };
        fields.push(shown_as(field));
        if theirs_newer {
            newer = true;
            match field {
                "title" => theirs.title = Some(now.clone()),
                _ => theirs.body = Some(now.clone()),
            }
        }
    }
    if fields.is_empty() {
        return verdict(client, entry);
    }
    match verdict(client, entry) {
        Verdict::Sent { key, .. } => {
            let what = fields.join(" and ");
            let notice = if newer {
                if let Err(why) = client.change(&thread.issue.id.to_string(), &theirs) {
                    return Verdict::Stop(why);
                }
                after_yours(&entry.key, &what)
            } else {
                format!(
                    "{}'s {what} changed meanwhile; yours is newer and replaced it, and both are in its history",
                    entry.key
                )
            };
            Verdict::Sent {
                key,
                notice: Some(notice),
            }
        }
        other => other,
    }
}

fn shown_as(field: &str) -> &'static str {
    if field == "body" { "details" } else { "title" }
}

fn after_yours(key: &str, what: &str) -> String {
    format!("{key}'s {what} changed after yours; the newer one stays and yours is in its history")
}

fn landed_since(thread: &Thread, kind: &str, at: &str, to: impl Fn(&str) -> bool) -> bool {
    let Some(ours) = crate::card::rfc3339(at) else {
        return false;
    };
    thread.events.iter().any(|event| {
        event.kind == kind
            && event.detail["to"].as_str().is_some_and(&to)
            && crate::card::rfc3339(&event.at).is_some_and(|when| when >= ours)
    })
}

fn under_a_private_note(client: &Client, uid: &str) -> bool {
    client
        .copies()
        .and_then(|local| local.queue().ok())
        .is_some_and(|queue| {
            queue.iter().any(|held| {
                matches!(&held.write, Pending::Comment { internal: true, client_uid, .. } if client_uid == uid)
            })
        })
}

fn judge(client: &Client, entry: &Queued, lanes: &[LaneInfo]) -> Verdict {
    match &entry.write {
        Pending::Move { from, to, .. }
            if !lane_name(from, lanes).eq_ignore_ascii_case(&lane_name(to, lanes)) =>
        {
            match card_read(client, &entry.key) {
                Err(why) => return Verdict::Stop(why),
                Ok(Some(thread))
                    if landed_since(&thread, "label", &entry.at, |landed| {
                        landed.eq_ignore_ascii_case(&lane_name(to, lanes))
                    }) =>
                {
                    return sent(None);
                }
                Ok(_) => {}
            }
        }
        Pending::Edit { .. } => return clash(client, entry),
        Pending::Comment {
            internal: true,
            client_uid,
            ..
        } => {
            return match card_read(client, &entry.key) {
                Err(why) => Verdict::Stop(why),
                Ok(Some(thread)) if thread.comments.iter().any(|c| c.client_uid == *client_uid) => {
                    sent(None)
                }
                Ok(_) => Verdict::Refused(PRIVATE_NOTES_GONE.to_owned(), None),
            };
        }
        Pending::Attach {
            comment_uid: Some(uid),
            ..
        } if under_a_private_note(client, uid) => {
            return Verdict::Refused(PRIVATE_NOTES_GONE.to_owned(), None);
        }
        Pending::Mark { .. } => match card_read(client, &entry.key) {
            Err(why) => return Verdict::Stop(why),
            Ok(Some(thread))
                if changed_at(&thread, "mark").is_some()
                    && !ours_newer(&thread, "mark", &entry.at)
                    && matches!(&entry.write, Pending::Mark { mark, .. } if *mark != thread.issue.mark) =>
            {
                let said = format!(
                    "{} was marked again after yours; run it again to mark it over that",
                    entry.key
                );
                return Verdict::Refused(said, Some(card_now(thread)));
            }
            Ok(_) => {}
        },
        Pending::Status {
            from,
            to,
            client_uid,
            ..
        } => match card_read(client, &entry.key) {
            Err(why) => return Verdict::Stop(why),
            Ok(Some(thread))
                if !thread
                    .comments
                    .iter()
                    .any(|comment| comment.client_uid == *client_uid)
                    && !ours_newer(&thread, "label", &entry.at) =>
            {
                let card = card_now(thread);
                if let Some(label) = &card.label {
                    let lanes = client
                        .one_board::<OneBoard>(&BoardQuery {
                            statuses: vec![*to],
                            ..BoardQuery::default()
                        })
                        .map(|b| b.board.lanes);
                    let lanes = match lanes {
                        Ok(lanes) => lanes,
                        Err(why) => return Verdict::Stop(why),
                    };
                    let target = lane_name(to.word(), &lanes);
                    let expected = [lane_name(from, &lanes), target.clone()];
                    if !expected
                        .iter()
                        .any(|e| e.to_lowercase() == label.to_lowercase())
                    {
                        let said = meanwhile(&entry.key, label, &target);
                        return Verdict::Refused(said, Some(card));
                    }
                }
            }
            Ok(_) => {}
        },
        _ => {}
    }
    verdict(client, entry)
}

fn verdict(client: &Client, entry: &Queued) -> Verdict {
    let why = match deliver(client, entry) {
        Ok(key) => return sent(key),
        Err(why) => why,
    };
    if !is_refusal(&why) {
        return Verdict::Stop(why);
    }
    if matches!(entry.write, Pending::New { .. }) {
        return Verdict::Refused(refusal(why), None);
    }
    let thread = match card_read(client, &entry.key) {
        Ok(thread) => thread,
        Err(why) => return Verdict::Stop(why),
    };
    if let (Pending::Move { to, .. }, Some(thread)) = (&entry.write, &thread)
        && ours_newer(thread, "label", &entry.at)
        && let Some(now) = thread.issue.label.clone()
    {
        let mut again = entry.clone();
        if let Some(from) = again.write.start_mut() {
            *from = now.clone();
        }
        if deliver(client, &again).is_ok() {
            return Verdict::Sent {
                key: None,
                notice: Some(format!(
                    "{} moved to {now} meanwhile, before yours; yours is newer and moved it to {to}",
                    entry.key
                )),
            };
        }
    }
    let card = thread.map(card_now);
    let said = match entry.write.goes_to() {
        Some(to) => raced(client, &entry.key, to, why),
        None => refusal(why),
    };
    Verdict::Refused(said, card)
}

#[derive(Debug, Clone)]
pub struct Local {
    dir: PathBuf,
    cap: u64,
}

impl Local {
    pub fn open() -> Local {
        Local::at(data_dir())
    }

    pub fn at(dir: PathBuf) -> Local {
        Local {
            dir,
            cap: FILES_CAP,
        }
    }

    pub fn capped(mut self, cap: u64) -> Local {
        self.cap = cap;
        self
    }

    fn file_path(&self, space: &str, id: i64) -> Result<PathBuf, String> {
        Ok(self
            .dir
            .join("files")
            .join(segment(space)?)
            .join(id.to_string()))
    }

    fn upload_path(&self, uid: &str) -> Result<PathBuf, String> {
        Ok(self.dir.join("outbox").join(segment(uid)?))
    }

    pub fn kept_file_path(&self, space: &str, id: i64) -> Option<PathBuf> {
        let path = self.file_path(space, id).ok()?;
        self.db().ok()?.file(space, id).ok()??;
        path.exists().then_some(path)
    }

    pub fn kept_file(&self, space: &str, id: i64) -> Option<Download> {
        let path = self.file_path(space, id).ok()?;
        let db = self.db().ok()?;
        let (name, content_type) = db.file(space, id).ok()??;
        match fs::read(&path) {
            Ok(bytes) => Some(Download {
                name,
                content_type,
                bytes,
            }),
            Err(_) => {
                let _ = db.drop_file(space, id);
                None
            }
        }
    }

    pub fn keep_file(&self, space: &str, id: i64, name: &str, content_type: &str, bytes: &[u8]) {
        if bytes.len() as u64 > self.cap {
            return;
        }
        let Ok(path) = self.file_path(space, id) else {
            return;
        };
        let Some(folder) = path.parent() else { return };
        if private_dir(folder).is_err() || put_file(&path, bytes).is_err() {
            return;
        }
        let gone = self.db().and_then(|mut db| {
            db.keep_file(space, id, name, content_type, bytes.len() as u64, self.cap)
        });
        for (space, id) in gone.unwrap_or_default() {
            if let Ok(old) = self.file_path(&space, id) {
                let _ = fs::remove_file(old);
            }
        }
    }

    fn hold_upload(&self, uid: &str, bytes: &[u8]) -> Result<(), String> {
        let path = self.upload_path(uid)?;
        if let Some(folder) = path.parent() {
            private_dir(folder)?;
        }
        put_file(&path, bytes)
    }

    pub fn hold_voice(&self, comment: &NewComment) -> Result<(), String> {
        match &comment.voice {
            Some(voice) => self.hold_upload(&voice.file, &voice.sound.2),
            None => Ok(()),
        }
    }

    pub(crate) fn held_upload(&self, uid: &str) -> Result<Vec<u8>, String> {
        let path = self.upload_path(uid)?;
        fs::read(&path).map_err(|e| {
            format!(
                "{}: {e}; the file waiting to be attached is gone, so p99 queue drop it",
                path.display()
            )
        })
    }

    fn let_go(&self, entry: &Queued) {
        if let Some(uid) = entry.write.holds()
            && let Ok(path) = self.upload_path(uid)
        {
            let _ = fs::remove_file(path);
        }
    }

    pub fn keep_waiting(
        &self,
        slug: &str,
        waiting: &crate::one_board::Waiting,
    ) -> Result<(), String> {
        let answer = serde_json::to_value(waiting).map_err(|e| e.to_string())?;
        self.db()?.set_waiting(slug, &answer)
    }

    pub fn kept_waiting(&self, slug: &str) -> Option<crate::one_board::Waiting> {
        let answer = self.db().ok()?.waiting(slug).ok()??;
        serde_json::from_value(answer).ok()
    }

    pub fn kept_thread(&self, slug: &str, key: &str) -> Option<Thread> {
        let n = item_number(key)?;
        let (_, mut thread) = self.thread(slug, n).ok()??;
        let waiting: Vec<Queued> = self
            .queue()
            .unwrap_or_default()
            .into_iter()
            .filter(|w| w.space == slug && w.refused.is_none() && same_card(&w.key, key))
            .collect();
        if !waiting.is_empty() {
            let lanes = match self.db().and_then(|db| db.head(slug)) {
                Ok(Some(head)) => lanes_of(&head),
                _ => Vec::new(),
            };
            for entry in &waiting {
                applied(&mut thread["issue"], &entry.write, &lanes, true);
                if let Pending::React { comment, emoji, on } = &entry.write {
                    reacted(&mut thread, *comment, emoji, *on);
                }
            }
        }
        serde_json::from_value(thread).ok()
    }

    pub fn fill_threads(
        &self,
        client: &Client,
        slug: &str,
        board: &Value,
        before: Option<&Value>,
    ) -> usize {
        let Ok(db) = self.db() else { return 0 };
        let Ok(kept) = db.thread_stamps(slug) else {
            return 0;
        };
        let was: Option<BTreeMap<i64, &str>> = before.map(|board| {
            cards_of(board)
                .iter()
                .filter_map(|card| Some((item_number(card["key"].as_str()?)?, stamp(card)?)))
                .collect()
        });
        let mut due: Vec<(String, i64, String)> = cards_of(board)
            .iter()
            .filter(|card| card["sending"] != true)
            .filter_map(|card| {
                let key = card["key"].as_str()?;
                let n = item_number(key)?;
                let at = stamp(card)?;
                let wanted = match kept.get(&n) {
                    Some(held) => held != at,
                    None => was.as_ref().is_some_and(|was| was.get(&n) != Some(&at)),
                };
                wanted.then(|| (key.to_owned(), n, at.to_owned()))
            })
            .collect();
        due.sort_by(|a, b| b.2.cmp(&a.2));
        due.truncate(THREADS_AT_ONCE);
        let mut filled = 0;
        for (key, n, at) in due {
            match client.thread(&key) {
                Ok(thread) => {
                    if let Ok(value) = serde_json::to_value(&thread)
                        && db.keep_thread(slug, n, &at, &value).is_ok()
                    {
                        filled += 1;
                    }
                }
                Err(why) if out_of_reach(&why) => break,
                Err(_) => {}
            }
        }
        filled
    }

    pub fn keep_read(&self, slug: &str, thread: &Thread) {
        let Some(n) = item_number(&thread.issue.key) else {
            return;
        };
        let changed = self
            .db()
            .ok()
            .and_then(|db| db.card(slug, n).ok().flatten())
            .and_then(|(card, _)| stamp(&card?).map(str::to_owned))
            .unwrap_or_else(|| thread.issue.updated_at.clone());
        if let Ok(value) = serde_json::to_value(thread) {
            let _ = self.keep_thread(slug, n, &changed, &value);
        }
    }

    pub fn attach(
        &self,
        client: &Client,
        space: &str,
        key: &str,
        files: &[Upload],
        under: Under<'_>,
    ) -> Result<Attaching, String> {
        self.attach_named(client, space, key, files, under, |_| crate::client::uid())
    }

    pub fn attach_named(
        &self,
        client: &Client,
        space: &str,
        key: &str,
        files: &[Upload],
        under: Under<'_>,
        uid_of: impl Fn(&Upload) -> String,
    ) -> Result<Attaching, String> {
        let mut done = Attaching::default();
        let client = client.clone().keeping(self.clone());
        let number = item_number(key).map(|n| n.to_string());
        for file in files {
            let (name, content_type, bytes) = file;
            let uid = uid_of(file);
            self.hold_upload(&uid, bytes)?;
            let draft = || Draft {
                space: space.to_owned(),
                key: key.to_owned(),
                write: Pending::Attach {
                    client_uid: uid.clone(),
                    name: name.clone(),
                    content_type: (*content_type).to_owned(),
                    size: bytes.len() as u64,
                    comment: match under {
                        Under::Comment(id) => Some(id),
                        _ => None,
                    },
                    comment_uid: match under {
                        Under::Waiting(uid) => Some(uid.to_owned()),
                        _ => None,
                    },
                },
            };
            let number = match &number {
                Some(number) if done.why.is_none() && !matches!(under, Under::Waiting(_)) => number,
                _ => {
                    done.queued.push(self.push(&client, draft())?);
                    continue;
                }
            };
            let comment = match under {
                Under::Comment(id) => Some(id),
                _ => None,
            };
            let through = self.through(
                &client,
                space,
                |_| client.attach_as(number, &uid, name, content_type, bytes, comment),
                draft,
            )?;
            done.flushed.take(through.flushed);
            let outcome = through
                .outcome
                .map_err(|why| format!("{name} isn't attached: {}", refusal(why)))?;
            match outcome {
                Outcome::Sent(attached) => done.sent.push(attached),
                Outcome::Queued { write, why } => {
                    done.queued.push(*write);
                    done.why = Some(why);
                }
            }
        }
        Ok(done)
    }

    pub fn dir(&self) -> &Path {
        &self.dir
    }

    pub fn keep_profile(&self, profile: &Value, from: &str, at: &str) -> Result<(), String> {
        private_dir(&self.dir)?;
        let kept = serde_json::json!({ "profile": profile, "from": from, "read_at": at });
        put_file(&self.dir.join("profile.json"), kept.to_string().as_bytes())
    }

    pub fn space_names(&self) -> BTreeMap<String, (String, String)> {
        read::<Value>(&self.dir.join("space-names.json"))
            .ok()
            .flatten()
            .and_then(|value| value.as_object().cloned())
            .map(|all| {
                all.into_iter()
                    .filter_map(|(slug, named)| {
                        let server = named["slug"].as_str()?.to_owned();
                        let name = named["name"].as_str()?.to_owned();
                        Some((slug, (server, name)))
                    })
                    .collect()
            })
            .unwrap_or_default()
    }

    pub fn keep_space_name(&self, slug: &str, server: &str, name: &str) -> Result<bool, String> {
        if server.trim().is_empty() || name.trim().is_empty() {
            return Ok(false);
        }
        let _held = self.lock("space-names.lock")?;
        let mut all = self.space_names();
        let named = (server.trim().to_owned(), name.trim().to_owned());
        if all.get(slug) == Some(&named) {
            return Ok(false);
        }
        all.insert(slug.to_owned(), named);
        let value: serde_json::Map<String, Value> = all
            .iter()
            .map(|(slug, (server, name))| (slug.clone(), json!({"slug": server, "name": name})))
            .collect();
        private_dir(&self.dir)?;
        put_file(
            &self.dir.join("space-names.json"),
            Value::Object(value).to_string().as_bytes(),
        )?;
        Ok(true)
    }

    pub fn kept_profile(&self) -> Option<Value> {
        read::<Value>(&self.dir.join("profile.json"))
            .ok()
            .flatten()
            .filter(|kept| kept["profile"].is_object())
    }

    pub fn db_file(&self) -> PathBuf {
        crate::store::file_in(&self.dir)
    }

    fn db(&self) -> Result<Store, String> {
        let _held = self.lock("db.lock")?;
        let mut store = Store::open(&self.dir)?;
        self.move_json_copies(&mut store)?;
        Ok(store)
    }

    fn move_json_copies(&self, store: &mut Store) -> Result<(), String> {
        let folder = self.dir.join("spaces");
        let Ok(entries) = fs::read_dir(&folder) else {
            return Ok(());
        };
        for entry in entries.flatten() {
            let file = entry.path();
            if file.extension().and_then(|e| e.to_str()) == Some("part") {
                let _ = fs::remove_file(&file);
                continue;
            }
            if file.extension().and_then(|e| e.to_str()) != Some("json") {
                continue;
            }
            let Ok(Some(copy)) = read::<SpaceCopy>(&file) else {
                continue;
            };
            if !store.has(&copy.space.slug)? {
                store.put(&kept_of(&copy))?;
            }
            fs::remove_file(&file).map_err(|e| format!("{}: {e}", file.display()))?;
        }
        let _ = fs::remove_dir(&folder);
        Ok(())
    }

    fn answers_dir(&self, account: &str) -> Result<PathBuf, String> {
        Ok(self.dir.join("answers").join(segment(account)?))
    }

    pub fn answer(&self, account: &str, pq: &str) -> Option<Answer> {
        let file = self.answers_dir(account).ok()?.join(answer_name(pq));
        read::<Answer>(&file).ok()?.filter(|answer| answer.pq == pq)
    }

    pub fn remember(&self, account: &str, pq: &str, etag: &str, content_type: &str, body: &[u8]) {
        let (Ok(folder), Ok(text)) = (self.answers_dir(account), std::str::from_utf8(body)) else {
            return;
        };
        if body.len() > ANSWER_BYTES || !content_type.starts_with("application/json") {
            return;
        }
        let answer = Answer {
            pq: pq.to_owned(),
            etag: etag.to_owned(),
            content_type: content_type.to_owned(),
            body: text.to_owned(),
        };
        let Ok(bytes) = serde_json::to_vec(&answer) else {
            return;
        };
        if private_dir(&folder).is_err() {
            return;
        }
        if let Ok(old) = segment(account) {
            let _ = fs::remove_file(self.dir.join("answers").join(format!("{old}.json")));
        }
        let name = answer_name(pq);
        let part = folder.join(format!(
            "{name}.{}-{}.part",
            std::process::id(),
            PARTS.fetch_add(1, std::sync::atomic::Ordering::Relaxed)
        ));
        let written = private_file(OpenOptions::new().write(true).create(true).truncate(true))
            .open(&part)
            .and_then(|mut out| out.write_all(&bytes))
            .and_then(|()| fs::rename(&part, folder.join(&name)));
        if written.is_err() {
            let _ = fs::remove_file(&part);
            return;
        }
        trim_answers(&folder);
    }

    pub fn space_day(&self, slug: &str) -> i64 {
        let today = now().div_euclid(86_400);
        let Ok(Some((read_at, head))) = self.db().and_then(|db| db.read_head(slug)) else {
            return today;
        };
        let read = crate::card::rfc3339(&read_at).map(|at| at.div_euclid(86_400));
        match (
            head["today"].as_str().and_then(crate::card::civil_day),
            read,
        ) {
            (Some(then), Some(read)) => then + (today - read).max(0),
            _ => today,
        }
    }

    pub fn queue_file(&self) -> PathBuf {
        self.dir.join("queue.json")
    }

    fn lock(&self, name: &str) -> Result<crate::filelock::Held, String> {
        private_dir(&self.dir)?;
        let path = self.dir.join(name);
        let file = private_file(OpenOptions::new().write(true).create(true).truncate(false))
            .open(&path)
            .map_err(|e| format!("{}: {e}", path.display()))?;
        crate::filelock::hold(file, &path)
    }

    pub fn has_copy(&self, slug: &str) -> bool {
        segment(slug).is_ok()
            && self.db_file().exists()
            && self.db().and_then(|db| db.has(slug)).unwrap_or(false)
    }

    pub fn copy(&self, slug: &str) -> Result<Option<SpaceCopy>, String> {
        segment(slug)?;
        self.db()?.kept(slug)?.map(copy_of).transpose()
    }

    pub fn read_at(&self, slug: &str) -> Result<Option<String>, String> {
        segment(slug)?;
        self.db()?.read_at(slug)
    }

    pub fn icon(&self, slug: &str) -> Result<Option<String>, String> {
        segment(slug)?;
        self.db()?.icon(slug)
    }

    pub fn unread<'a>(&self, slugs: impl Iterator<Item = &'a String>) -> Vec<String> {
        let db = self.db();
        slugs
            .filter(|slug| {
                !db.as_ref()
                    .is_ok_and(|db| db.waiting(slug).is_ok_and(|kept| kept.is_some()))
            })
            .cloned()
            .collect()
    }

    pub fn current(
        &self,
        client: &Client,
        slug: &str,
        name: &str,
    ) -> Result<Option<Current>, String> {
        segment(slug)?;
        let db = self.db()?;
        let Some(copy) = db.kept(slug)?.map(copy_of).transpose()? else {
            return Ok(None);
        };
        let stale = db.stale(slug)?;
        drop(db);
        if fresh(&copy) && !stale {
            return Ok(Some(Current { copy, as_of: None }));
        }
        match self.catch_up(client, slug, name) {
            Ok(copy) => Ok(Some(Current { copy, as_of: None })),
            Err(why) if out_of_reach(&why) => Ok(Some(Current {
                as_of: Some(copy.read_at.clone()),
                copy,
            })),
            Err(why) => Err(why),
        }
    }

    fn filed(&self, client: &Client, space: &str, sent: &[Queued]) {
        let placed = sent.iter().any(|entry| match &entry.write {
            Pending::New { .. } => true,
            Pending::Move {
                before,
                after,
                over,
                under,
                ..
            } => [before, after, over, under]
                .into_iter()
                .any(Option::is_some),
            _ => false,
        });
        if !placed {
            return;
        }
        if let Ok(Some(copy)) = self.copy(space) {
            let _ = self.catch_up(client, space, &copy.space.name);
        }
    }

    pub fn mark_stale(&self, space: &str) {
        if self.db_file().exists()
            && let Ok(db) = self.db()
        {
            let _ = db.mark_stale(space);
        }
    }

    pub fn forget_card(&self, space: &str, key: &str) {
        let Some(n) = item_number(key) else { return };
        let Ok(_held) = self.lock(&format!("{space}.lock")) else {
            return;
        };
        if let Ok(mut db) = self.db() {
            let _ = db.drop_card(space, n);
        }
    }

    pub fn waiting_from(&self, space: &str, key: &str) -> Option<String> {
        self.queue()
            .ok()?
            .into_iter()
            .rev()
            .find(|w| w.space == space && w.refused.is_none() && same_card(&w.key, key))?
            .write
            .start()
            .filter(|from| !from.is_empty())
            .map(str::to_owned)
    }

    pub fn search(&self, slug: &str, words: &str) -> Result<Vec<i64>, String> {
        self.db()?.search(slug, words)
    }

    pub fn thread(&self, slug: &str, n: i64) -> Result<Option<(String, Value)>, String> {
        self.db()?.thread(slug, n)
    }

    pub fn keep_thread(
        &self,
        slug: &str,
        n: i64,
        changed_at: &str,
        thread: &Value,
    ) -> Result<(), String> {
        self.db()?.keep_thread(slug, n, changed_at, thread)
    }

    pub fn whole(&self, client: &Client, slug: &str, name: &str) -> Result<SpaceCopy, String> {
        let _held = self.lock(&format!("{slug}.lock"))?;
        self.read_whole(client, slug, name, &[])
    }

    fn read_whole(
        &self,
        client: &Client,
        slug: &str,
        name: &str,
        old: &[Value],
    ) -> Result<SpaceCopy, String> {
        let board = board_of(client)?;
        let issues = if dated(&board) {
            summaries(&board, old)
        } else {
            walk(client)?
        };
        self.store(slug, name, board, issues)
    }

    pub fn catch_up(&self, client: &Client, slug: &str, name: &str) -> Result<SpaceCopy, String> {
        let _held = self.lock(&format!("{slug}.lock"))?;
        let old = self.copy(slug)?;
        let cursor = old
            .as_ref()
            .and_then(|copy| copy.board["cursor"].as_str())
            .map(str::to_owned);
        let (Some(old), Some(cursor)) = (old, cursor) else {
            return self.read_whole(client, slug, name, &[]);
        };
        let fresh = board_since(client, Some(cursor))?;
        if !fresh["cursor"].is_string() || !dated(&fresh) {
            return self.read_whole(client, slug, name, &old.issues);
        }
        let learnt = |field: &str| fresh[field] == json!(true) && old.board[field] != json!(true);
        if learnt("took_part") || learnt("comment_counts") {
            return self.read_whole(client, slug, name, &old.issues);
        }
        let board = caught_up(&old.board, fresh);
        let issues = summaries(&board, &old.issues);
        self.store(slug, name, board, issues)
    }

    pub fn people_moved(&self, client: &Client, slug: &str) -> Result<Option<bool>, String> {
        let members = client.people()?;
        let _held = self.lock(&format!("{slug}.lock"))?;
        let mut db = self.db()?;
        let Some(kept) = db.kept(slug)? else {
            return Ok(None);
        };
        let people = kept_people(&members);
        let was: Vec<(String, String)> = kept.board["people"]
            .as_array()
            .map(|list| {
                list.iter()
                    .map(|p| {
                        (
                            p["username"].as_str().unwrap_or_default().to_owned(),
                            p["name"].as_str().unwrap_or_default().to_owned(),
                        )
                    })
                    .collect()
            })
            .unwrap_or_default();
        let now: Vec<(String, String)> = members
            .iter()
            .map(|m| (m.username.clone(), m.name.clone()))
            .collect();
        db.set_people(slug, &people)?;
        Ok(Some(!was.is_empty() && was != now))
    }

    pub fn people_now(&self, client: &Client, slug: &str) -> Result<Option<KeptPeople>, String> {
        let Some(copy) = self.copy(slug)? else {
            return Ok(None);
        };
        let kept = |copy: &SpaceCopy| -> Option<Vec<crate::wire::Member>> {
            let people = copy.board["people"].as_array()?;
            if people.iter().any(|p| p["role"].is_null()) {
                return None;
            }
            serde_json::from_value(Value::Array(people.clone())).ok()
        };
        if fresh(&copy)
            && let Some(people) = kept(&copy)
        {
            return Ok(Some((people, None)));
        }
        match self.people(client, slug) {
            Ok(Some(fresh)) => Ok(kept(&fresh).map(|people| (people, None))),
            Ok(None) => Ok(None),
            Err(why) if out_of_reach(&why) => {
                Ok(kept(&copy).map(|people| (people, Some(copy.read_at.clone()))))
            }
            Err(why) => Err(why),
        }
    }

    pub fn people(&self, client: &Client, slug: &str) -> Result<Option<SpaceCopy>, String> {
        let members = client.people()?;
        let _held = self.lock(&format!("{slug}.lock"))?;
        let mut db = self.db()?;
        if !db.has(slug)? {
            return Ok(None);
        }
        let people = kept_people(&members);
        db.set_people(slug, &people)?;
        db.kept(slug)?.map(copy_of).transpose()
    }

    fn store(
        &self,
        slug: &str,
        name: &str,
        board: Value,
        issues: Vec<Value>,
    ) -> Result<SpaceCopy, String> {
        let (mut board, mut issues) = (board, issues);
        let waiting: Vec<Queued> = self
            .queue()?
            .into_iter()
            .filter(|w| w.space == slug && w.refused.is_none())
            .collect();
        overlay(&mut board, &mut issues, &waiting);
        let copy = SpaceCopy {
            space: serde_json::from_value(json!({"slug": slug, "name": name}))
                .map_err(|e| e.to_string())?,
            read_at: iso(now()),
            board,
            issues,
        };
        let mut db = self.db()?;
        db.put(&kept_of(&copy))?;
        db.kept(slug)?
            .map(copy_of)
            .transpose()?
            .ok_or_else(|| format!("the local copy of {slug} wasn't kept"))
    }

    pub(crate) fn stand(
        &self,
        slug: &str,
        key: &str,
        standing: Standing<'_>,
    ) -> Result<(), String> {
        let Some(n) = item_number(key) else {
            return Ok(());
        };
        let _held = self.lock(&format!("{slug}.lock"))?;
        let mut db = self.db()?;
        let Some(head) = db.head(slug)? else {
            return Ok(());
        };
        let Some((card, issue)) = db.card(slug, n)? else {
            return Ok(());
        };
        let lanes = serde_json::from_value::<OneBoard>(json!({"board": head["board"]}))
            .map_err(|e| format!("{}: {e}", self.db_file().display()))?
            .board
            .lanes;
        let lane = lanes.iter().find(|lane| match standing {
            Standing::In(label) => lane.label.to_lowercase() == label.to_lowercase(),
            Standing::Closed => lane.closes,
        });
        let label = match (lane, standing) {
            (Some(lane), _) => lane.label.clone(),
            (None, Standing::In(label)) => label.to_owned(),
            (None, Standing::Closed) => return Ok(()),
        };
        let card = card.map(|mut card| {
            card["label"] = json!(label);
            if let Some(lane) = lane {
                card["status"] = json!(lane.word.word());
            }
            card
        });
        let issue = issue.map(|mut issue| {
            issue["label"] = json!(label);
            issue
        });
        db.set_card(slug, n, card.as_ref(), issue.as_ref())
    }

    fn load(&self) -> Result<Queue, String> {
        let mut db = self.db()?;
        let (last, raw) = db.outbox()?;
        let mut queue = Queue {
            last,
            writes: raw
                .iter()
                .map(|text| {
                    serde_json::from_str::<Queued>(text)
                        .map_err(|e| format!("{}: {e}", self.db_file().display()))
                })
                .collect::<Result<_, _>>()?,
        };
        let file = self.queue_file();
        if let Some(old) = read::<Queue>(&file)? {
            for write in old.writes {
                if !queue.writes.iter().any(|w| w.n == write.n) {
                    queue.writes.push(write);
                }
            }
            queue.writes.sort_by_key(|w| w.n);
            queue.last = queue.last.max(old.last);
            save(&mut db, &queue)?;
            match fs::remove_file(&file) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                    return Err(format!("{}: {e}", file.display()));
                }
                _ => {}
            }
        }
        Ok(queue)
    }

    pub fn keep_only(&self, slugs: &[&str]) -> Result<Vec<String>, String> {
        let mut left: Vec<String> = self
            .db()?
            .slugs()?
            .into_iter()
            .chain(
                ["answers", "files"]
                    .iter()
                    .filter_map(|folder| fs::read_dir(self.dir.join(folder)).ok())
                    .flatten()
                    .flatten()
                    .filter(|entry| entry.path().is_dir())
                    .filter_map(|entry| entry.file_name().into_string().ok()),
            )
            .filter(|slug| !slugs.contains(&slug.as_str()))
            .collect();
        left.sort();
        left.dedup();
        for slug in &left {
            self.leave(slug)?;
        }
        Ok(left)
    }

    fn leave(&self, slug: &str) -> Result<(), String> {
        let slug = segment(slug)?;
        let _sending = self.lock(&format!("send-{slug}.lock"))?;
        let gone = self.update(|queue| {
            let (gone, kept) = std::mem::take(&mut queue.writes)
                .into_iter()
                .partition(|w| w.space == slug);
            queue.writes = kept;
            Ok::<Vec<Queued>, String>(gone)
        })?;
        for entry in &gone {
            self.let_go(entry);
        }
        self.db()?.forget(slug)?;
        for path in [self.answers_dir(slug)?, self.dir.join("files").join(slug)] {
            match fs::remove_dir_all(&path) {
                Err(e) if e.kind() != std::io::ErrorKind::NotFound => {
                    return Err(format!("{}: {e}", path.display()));
                }
                _ => {}
            }
        }
        Ok(())
    }

    pub fn queue(&self) -> Result<Vec<Queued>, String> {
        Ok(self.load()?.writes)
    }

    pub fn waiting(&self, space: &str) -> Result<bool, String> {
        Ok(self
            .queue()?
            .iter()
            .any(|w| w.space == space && w.refused.is_none()))
    }

    fn update<T>(&self, work: impl FnOnce(&mut Queue) -> Result<T, String>) -> Result<T, String> {
        let _held = self.lock("queue.lock")?;
        let mut queue = self.load()?;
        let done = work(&mut queue)?;
        save(&mut self.db()?, &queue)?;
        Ok(done)
    }

    fn waited_on(&self, entry: &Queued) -> Result<bool, String> {
        if !matches!(entry.write, Pending::New { .. }) {
            return Ok(false);
        }
        Ok(self
            .queue()?
            .iter()
            .any(|w| w.n != entry.n && w.space == entry.space && w.key == entry.key))
    }

    pub fn waits_new(&self, space: &str, uid: &str) -> Result<bool, String> {
        Ok(self.queue()?.iter().any(|w| w.files(space, uid)))
    }

    pub fn renamed(&self, space: &str, temp: &str) -> Result<Option<String>, String> {
        self.db()?.renamed(space, temp.trim())
    }

    pub fn push(&self, client: &Client, draft: Draft) -> Result<Queued, String> {
        let Recorded { entry, .. } = self.record(client, draft)?;
        crate::hub::wrote(&self.dir, &entry.space);
        Ok(entry)
    }

    fn record(&self, client: &Client, draft: Draft) -> Result<Recorded, String> {
        let asked = match draft.key.trim() {
            temp if temp.starts_with('~') => self
                .renamed(&draft.space, temp)?
                .unwrap_or_else(|| temp.to_owned()),
            key => key.to_owned(),
        };
        let copy = self.copy(&draft.space)?;
        let board: Option<OneBoard> = copy.and_then(|c| serde_json::from_value(c.board).ok());
        let held = board
            .as_ref()
            .and_then(|b| b.cards.iter().find(|card| same_card(&card.key, &asked)));
        let lanes: &[LaneInfo] = board.as_ref().map_or(&[], |b| &b.board.lanes);
        let key = held.map_or_else(|| asked.to_ascii_uppercase(), |card| card.key.clone());
        let kept_body = matches!(
            &draft.write,
            Pending::Edit {
                body: Some(_),
                seen_body: None,
                ..
            }
        )
        .then(|| item_number(&key))
        .flatten()
        .and_then(|n| self.thread(&draft.space, n).ok().flatten())
        .and_then(|(_, thread)| thread["issue"]["body"].as_str().map(str::to_owned));
        let (entry, fresh) = self.update(|queue| {
            let mut write = draft.write.clone();
            if let Pending::New { client_uid, .. } = &write
                && let Some(first) = queue
                    .writes
                    .iter()
                    .find(|w| w.files(&draft.space, client_uid))
            {
                return Ok((first.clone(), false));
            }
            let ahead = queue
                .writes
                .iter()
                .rev()
                .filter(|w| {
                    w.space == draft.space && w.refused.is_none() && same_card(&w.key, &key)
                })
                .find_map(|w| w.write.goes_to())
                .map(|to| lane_name(to, lanes));
            if let Some(from) = write.start_mut() {
                if let Some(ahead) = ahead {
                    *from = ahead;
                } else if from.is_empty() {
                    *from = held.map(|card| card.label.clone()).ok_or_else(|| {
                        format!(
                            "p99 has no copy of {key} to queue the move from; run p99 sync while the space answers"
                        )
                    })?;
                }
            }
            if let Pending::Edit {
                title,
                body,
                seen_title,
                seen_body,
            } = &mut write
            {
                if title.is_some() && seen_title.is_none() {
                    *seen_title = held.map(|card| card.title.clone());
                }
                if body.is_some() && seen_body.is_none() {
                    *seen_body = kept_body;
                }
            }
            queue.last += 1;
            let entry = Queued {
                n: queue.last,
                space: draft.space.clone(),
                key: match write {
                    Pending::New { .. } => format!("~{}", queue.last),
                    _ => key.clone(),
                },
                agent: client.actor.agent,
                via: client.actor.via.clone(),
                at: iso(now()),
                write,
                refused: None,
                now: None,
            };
            queue.writes.push(entry.clone());
            Ok((entry, true))
        })?;
        let shown = if fresh {
            self.show(&entry).unwrap_or(None)
        } else {
            None
        };
        Ok(Recorded {
            entry,
            shown,
            fresh,
        })
    }

    fn show(&self, entry: &Queued) -> Result<Option<Shown>, String> {
        let space = segment(&entry.space)?;
        let _held = self.lock(&format!("{space}.lock"))?;
        let mut db = self.db()?;
        let Some(head) = db.head(space)? else {
            return Ok(None);
        };
        let lanes = lanes_of(&head);
        if let Pending::New { .. } = &entry.write {
            let n = -(entry.n as i64);
            let (card, issue) = temp_card(entry, &lanes);
            db.put_card(space, n, &card, &issue)?;
            return Ok(Some(Shown {
                n,
                before: None,
                after: (Some(card), Some(issue)),
            }));
        }
        let Some(n) = row_of(&entry.key) else {
            return Ok(None);
        };
        let Some((card, issue)) = db.card(space, n)? else {
            return Ok(None);
        };
        let before = (card.clone(), issue.clone());
        let (mut card, mut issue) = (card, issue);
        if let Some(card) = card.as_mut() {
            applied(card, &entry.write, &lanes, false);
            took_part(card, entry);
            counted(card, entry);
        }
        if let Some(issue) = issue.as_mut() {
            applied(issue, &entry.write, &lanes, true);
        }
        db.set_card(space, n, card.as_ref(), issue.as_ref())?;
        Ok(Some(Shown {
            n,
            before: Some(before),
            after: (card, issue),
        }))
    }

    fn unshow(&self, space: &str, shown: Option<Shown>) {
        let Some(shown) = shown else { return };
        let Ok(_held) = self.lock(&format!("{space}.lock")) else {
            return;
        };
        let Ok(mut db) = self.db() else { return };
        let Ok(Some(now)) = db.card(space, shown.n) else {
            return;
        };
        if now != shown.after {
            return;
        }
        let _ = match shown.before {
            None => db.drop_card(space, shown.n),
            Some((card, issue)) => db.set_card(space, shown.n, card.as_ref(), issue.as_ref()),
        };
    }

    fn settle(&self, entry: &Queued) {
        let Ok(_held) = self.lock(&format!("{}.lock", entry.space)) else {
            return;
        };
        let Ok(mut db) = self.db() else { return };
        if let Pending::New { .. } = &entry.write {
            let _ = db.drop_card(&entry.space, -(entry.n as i64));
            return;
        }
        let Some(n) = row_of(&entry.key) else {
            return;
        };
        let more = self.queue().map_or(true, |queue| {
            queue.iter().any(|w| {
                w.n != entry.n
                    && w.space == entry.space
                    && w.refused.is_none()
                    && same_card(&w.key, &entry.key)
            })
        });
        if more {
            return;
        }
        if let Ok(Some((mut card, mut issue))) = db.card(&entry.space, n) {
            for value in [card.as_mut(), issue.as_mut()].into_iter().flatten() {
                if let Some(map) = value.as_object_mut() {
                    map.remove("sending");
                }
            }
            let _ = db.set_card(&entry.space, n, card.as_ref(), issue.as_ref());
        }
    }

    fn forget(&self, entry: &Queued) -> Result<(), String> {
        self.update(|queue| {
            queue.writes.retain(|w| w.n != entry.n);
            Ok(())
        })?;
        self.let_go(entry);
        Ok(())
    }

    pub fn drop_write(&self, n: u64) -> Result<Queued, String> {
        let space = self
            .queue()?
            .into_iter()
            .find(|w| w.n == n)
            .map(|w| w.space);
        let _sending = match &space {
            Some(space) => Some(self.lock(&format!("send-{}.lock", segment(space)?))?),
            None => None,
        };
        let gone = self.update(|queue| {
            let at = queue
                .writes
                .iter()
                .position(|w| w.n == n)
                .ok_or_else(|| format!("nothing waits as {n}; p99 queue lists what waits"))?;
            let gone = queue.writes.remove(at);
            if let (None, Some(start)) = (&gone.refused, gone.write.start()) {
                let next = queue.writes[at..].iter_mut().find(|w| {
                    w.space == gone.space
                        && w.refused.is_none()
                        && same_card(&w.key, &gone.key)
                        && w.write.goes_to().is_some()
                });
                if let Some(from) = next.and_then(|w| w.write.start_mut()) {
                    *from = start.to_owned();
                }
            }
            Ok(gone)
        })?;
        self.settle(&gone);
        self.let_go(&gone);
        crate::hub::wrote(&self.dir, &gone.space);
        Ok(gone)
    }

    pub fn send(&self, client: &Client, space: &str) -> Result<Flushed, String> {
        let _sending = self.lock(&format!("send-{}.lock", segment(space)?))?;
        self.send_held(client, space, None)
    }

    fn send_held(
        &self,
        client: &Client,
        space: &str,
        before: Option<u64>,
    ) -> Result<Flushed, String> {
        let mut flushed = Flushed::default();
        loop {
            let next = self.queue()?.into_iter().find(|w| {
                w.space == space && w.refused.is_none() && before.is_none_or(|ours| w.n < ours)
            });
            let Some(mut entry) = next else { break };
            let mut sender = client.clone().keeping(self.clone());
            sender.actor.agent = entry.agent;
            sender.actor.via = entry.via.clone();
            let verdict =
                if entry.key.starts_with('~') && !matches!(entry.write, Pending::New { .. }) {
                    Verdict::Refused(
                        format!(
                            "{} was never filed, so this has no card to go to",
                            entry.key
                        ),
                        None,
                    )
                } else {
                    let lanes = self
                        .copy(space)
                        .ok()
                        .flatten()
                        .map(|copy| lanes_of(&copy.board))
                        .unwrap_or_default();
                    judge(&sender, &entry, &lanes)
                };
            match verdict {
                Verdict::Sent { key, notice } => {
                    let temp = entry.key.clone();
                    self.update(|queue| {
                        queue.writes.retain(|w| w.n != entry.n);
                        if let Some(real) = &key {
                            for later in queue
                                .writes
                                .iter_mut()
                                .filter(|w| w.space == space && w.key == temp)
                            {
                                later.key = real.clone();
                            }
                        }
                        Ok(())
                    })?;
                    if let (Pending::New { .. }, Some(real)) = (&entry.write, &key) {
                        self.db()?.rename(space, &temp, real)?;
                        flushed.renamed.push(Renamed {
                            n: entry.n,
                            temp,
                            key: real.clone(),
                        });
                    }
                    self.settle(&entry);
                    self.let_go(&entry);
                    flushed.notices.extend(notice);
                    flushed.sent.push(entry);
                }
                Verdict::Refused(said, card) => {
                    if let Some(label) = card.as_ref().and_then(|card| card.label.as_deref()) {
                        sender.stands(&entry.key, Standing::In(label));
                    }
                    entry.refused = Some(said);
                    entry.now = card;
                    self.update(|queue| {
                        if let Some(held) = queue.writes.iter_mut().find(|w| w.n == entry.n) {
                            *held = entry.clone();
                        }
                        Ok(())
                    })?;
                    self.settle(&entry);
                    flushed.refused.push(entry);
                }
                Verdict::Stop(why) => {
                    flushed.stopped = Some(why);
                    break;
                }
            }
        }
        self.filed(client, space, &flushed.sent);
        Ok(flushed)
    }

    pub fn waits_to_file(&self, space: &str, temp: &str) -> bool {
        self.queue().is_ok_and(|queue| {
            queue.iter().any(|w| {
                w.space == space
                    && w.refused.is_none()
                    && matches!(w.write, Pending::New { .. })
                    && w.key == temp.trim()
            })
        })
    }

    pub fn through<T>(
        &self,
        client: &Client,
        space: &str,
        direct: impl FnOnce(&str) -> Result<T, String>,
        later: impl Fn() -> Draft,
    ) -> Result<Through<T>, String> {
        let through = self.pass(client, space, direct, later)?;
        if matches!(through.outcome, Ok(Outcome::Queued { .. })) {
            crate::hub::wrote(&self.dir, space);
        }
        Ok(through)
    }

    fn pass<T>(
        &self,
        client: &Client,
        space: &str,
        direct: impl FnOnce(&str) -> Result<T, String>,
        later: impl Fn() -> Draft,
    ) -> Result<Through<T>, String> {
        let _sending = self.lock(&format!("send-{}.lock", segment(space)?))?;
        let recorded = self.record(client, later());
        let ours = recorded
            .as_ref()
            .ok()
            .filter(|r| r.fresh)
            .map(|r| r.entry.n);
        let mut flushed = self.send_held(client, space, ours)?;
        let Recorded {
            mut entry,
            shown,
            fresh,
        } = match recorded {
            Ok(recorded) => recorded,
            Err(lost) => {
                let late = |why: String| match self.record(client, later()) {
                    Ok(Recorded { entry, .. }) => Ok(Outcome::Queued {
                        write: Box::new(entry),
                        why,
                    }),
                    Err(_) => Err(format!("{why}; {lost}")),
                };
                let asked = later().key;
                let outcome = match &flushed.stopped {
                    Some(why) => Err(format!("{why}; {lost}")),
                    None => match direct(&asked) {
                        Ok(done) => Ok(Outcome::Sent(done)),
                        Err(why) if out_of_reach(&why) => late(why),
                        Err(why) => Err(why),
                    },
                };
                return Ok(Through { flushed, outcome });
            }
        };
        if entry.key.starts_with('~')
            && let Some(now) = self.queue()?.into_iter().find(|w| w.n == entry.n)
        {
            entry.key = now.key;
        }
        let queued = |why: String| Outcome::Queued {
            write: Box::new(entry.clone()),
            why,
        };
        if !fresh {
            let outcome = match flushed.stopped.clone() {
                Some(why) => Ok(queued(why)),
                None => direct(&entry.key).map(Outcome::Sent),
            };
            return Ok(Through { flushed, outcome });
        }
        let outcome = match flushed.stopped.clone() {
            Some(why) => Ok(queued(why)),
            None => match direct(&entry.key) {
                Ok(done) => {
                    if self.waited_on(&entry)? {
                        flushed.take(self.send_held(client, space, Some(entry.n + 1))?);
                    } else {
                        self.forget(&entry)?;
                        self.settle(&entry);
                        self.filed(client, space, std::slice::from_ref(&entry));
                    }
                    Ok(Outcome::Sent(done))
                }
                Err(why) if out_of_reach(&why) => Ok(queued(why)),
                Err(why) => {
                    self.forget(&entry)?;
                    self.unshow(space, shown);
                    Err(why)
                }
            },
        };
        Ok(Through { flushed, outcome })
    }
}

type Before = (Option<Value>, Option<Value>);

struct Recorded {
    entry: Queued,
    shown: Option<Shown>,
    fresh: bool,
}

struct Shown {
    n: i64,
    before: Option<Before>,
    after: Before,
}

fn save(db: &mut Store, queue: &Queue) -> Result<(), String> {
    let entries = queue
        .writes
        .iter()
        .map(|w| {
            serde_json::to_string(w)
                .map(|text| (w.n, w.space.clone(), text, w.write.only_newer()))
                .map_err(|e| e.to_string())
        })
        .collect::<Result<Vec<_>, _>>()?;
    db.set_outbox(queue.last, &entries)
}

fn lanes_of(board: &Value) -> Vec<LaneInfo> {
    serde_json::from_value::<OneBoard>(json!({"board": board["board"]}))
        .map(|b| b.board.lanes)
        .unwrap_or_default()
}

fn lane_to(value: &mut Value, to: &str, lanes: &[LaneInfo]) {
    match lanes
        .iter()
        .find(|lane| lane.word.word() == to || lane.label.eq_ignore_ascii_case(to))
    {
        Some(lane) => {
            value["label"] = json!(lane.label);
            value["status"] = json!(lane.word.word());
        }
        None => value["label"] = json!(to),
    }
}

fn applied(value: &mut Value, write: &Pending, lanes: &[LaneInfo], summary: bool) {
    if !value.is_object() {
        return;
    }
    match write {
        Pending::Move { to, .. } => lane_to(value, to, lanes),
        Pending::Status { to, .. } => lane_to(value, to.word(), lanes),
        Pending::Edit { title, body, .. } => {
            if let Some(title) = title {
                value["title"] = json!(title);
            }
            if let (Some(body), true) = (body, summary) {
                value["body"] = json!(body);
            }
        }
        Pending::Project { project } => value["project"] = json!(project),
        Pending::Assign { assignee } => {
            value["assignee"] = match (assignee, summary) {
                (Some(who), true) => json!({"username": who}),
                (who, _) => json!(who),
            }
        }
        Pending::Mark { mark, .. } => value["mark"] = json!(mark),
        Pending::Due { due } => value["due"] = json!(due),
        Pending::Kind { kind } => value["kind"] = json!(kind),
        Pending::Comment { .. }
        | Pending::Voice { .. }
        | Pending::New { .. }
        | Pending::Attach { .. }
        | Pending::React { .. }
        | Pending::Dismiss
        | Pending::Undismiss
        | Pending::Pin { .. } => {}
    }
    value["sending"] = json!(true);
}

fn took_part(card: &mut Value, entry: &Queued) {
    let quiet = match &entry.write {
        Pending::Move { from, to, .. } => from == to,
        Pending::React { .. } | Pending::Dismiss | Pending::Undismiss | Pending::Pin { .. } => true,
        _ => false,
    };
    if quiet || !card.is_object() {
        return;
    }
    if !card["sent"].is_array() {
        card["sent"] = json!([]);
    }
    if let Some(sent) = card["sent"].as_array_mut() {
        sent.insert(
            0,
            json!({"at": entry.at, "agent": entry.agent, "via": entry.via}),
        );
    }
}

fn counted(card: &mut Value, entry: &Queued) {
    let (Pending::Comment { .. } | Pending::Voice { .. }, Some(known)) =
        (&entry.write, card["comments"].as_u64())
    else {
        return;
    };
    let mut mine = card["counted"].as_array().cloned().unwrap_or_default();
    if mine.contains(&json!(entry.n)) {
        return;
    }
    mine.push(json!(entry.n));
    card["counted"] = Value::Array(mine);
    card["comments"] = json!(known + 1);
}

fn reacted(thread: &mut Value, comment: i64, emoji: &str, on: bool) {
    let Some(comments) = thread["comments"].as_array_mut() else {
        return;
    };
    let Some(said) = comments.iter_mut().find(|c| c["id"] == json!(comment)) else {
        return;
    };
    if !said["reactions"].is_array() {
        said["reactions"] = json!([]);
    }
    let Some(reactions) = said["reactions"].as_array_mut() else {
        return;
    };
    let at = reactions.iter().position(|r| r["emoji"] == json!(emoji));
    let mine = at.is_some_and(|at| reactions[at]["mine"] == json!(true));
    if mine == on {
        return;
    }
    match at {
        Some(at) => {
            let count = reactions[at]["count"].as_u64().unwrap_or(0);
            let count = if on {
                count + 1
            } else {
                count.saturating_sub(1)
            };
            if count == 0 {
                reactions.remove(at);
            } else {
                reactions[at]["count"] = json!(count);
                reactions[at]["mine"] = json!(on);
            }
        }
        None => reactions.push(json!({"emoji": emoji, "count": 1, "mine": true})),
    }
}

fn temp_card(entry: &Queued, lanes: &[LaneInfo]) -> (Value, Value) {
    let (project, title, kind) = match &entry.write {
        Pending::New {
            project,
            title,
            kind,
            ..
        } => (project.as_str(), title.as_str(), kind.as_str()),
        _ => ("", "", ""),
    };
    let lane = lanes.iter().find(|lane| !lane.closes);
    let mut card = json!({
        "key": entry.key,
        "id": -(entry.n as i64),
        "kind": kind,
        "project": project,
        "title": title,
        "status": lane.map_or("new", |lane| lane.word.word()),
        "label": lane.map_or("New", |lane| lane.label.as_str()),
        "created_at": entry.at,
        "changed_at": entry.at,
        "comments": 0,
        "sending": true,
    });
    took_part(&mut card, entry);
    let issue = crate::store::summary_from(&card, None);
    (card, issue)
}

fn overlay(board: &mut Value, issues: &mut Vec<Value>, waiting: &[Queued]) {
    if waiting.is_empty() {
        return;
    }
    let lanes = lanes_of(board);
    for entry in waiting {
        if let Pending::New { .. } = entry.write {
            let (card, issue) = temp_card(entry, &lanes);
            if let Some(cards) = board["cards"].as_array_mut() {
                cards.insert(0, card);
            }
            issues.push(issue);
            continue;
        }
        let ours = |value: &&mut Value| {
            value["key"]
                .as_str()
                .is_some_and(|key| same_card(key, &entry.key))
        };
        if let Some(cards) = board["cards"].as_array_mut() {
            for card in cards.iter_mut().filter(ours) {
                applied(card, &entry.write, &lanes, false);
                took_part(card, entry);
                counted(card, entry);
            }
        }
        for issue in issues.iter_mut().filter(ours) {
            applied(issue, &entry.write, &lanes, true);
        }
    }
}

fn kept_people(members: &[crate::wire::Member]) -> Vec<Value> {
    members
        .iter()
        .map(|m| json!({"username": m.username, "name": m.name, "role": m.role(), "projects": m.projects, "roles": m.roles, "avatar": m.avatar}))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_write_slowed_down_by_the_rate_limit_waits_in_the_queue() {
        assert!(out_of_reach(
            "too many requests with this code; try again in a minute (429)"
        ));
        assert!(out_of_reach("the Worker answered 429 Too Many Requests"));
        assert!(!out_of_reach("no card BUG-9 (404)"));
    }

    #[test]
    fn reactions_dismissals_and_kind_changes_queue_as_set_to_state_writes() {
        for (write, words) in [
            (
                Pending::React {
                    comment: 7,
                    emoji: "👍".into(),
                    on: true,
                },
                "react 👍 to comment 7",
            ),
            (
                Pending::React {
                    comment: 7,
                    emoji: "👍".into(),
                    on: false,
                },
                "take back 👍 on comment 7",
            ),
            (Pending::Dismiss, "dismiss from your waiting list"),
            (Pending::Kind { kind: "bug".into() }, "make it a bug"),
        ] {
            assert_eq!(write.words(), words);
            let text = serde_json::to_string(&write).unwrap();
            assert_eq!(serde_json::from_str::<Pending>(&text).unwrap(), write);
        }
        let mut thread = json!({"comments": [{"id": 7, "reactions": [{"emoji": "👀", "count": 1, "mine": false}]}]});
        reacted(&mut thread, 7, "👍", true);
        reacted(&mut thread, 7, "👍", true);
        reacted(&mut thread, 7, "👀", true);
        assert_eq!(
            thread["comments"][0]["reactions"],
            json!([{"emoji": "👀", "count": 2, "mine": true}, {"emoji": "👍", "count": 1, "mine": true}])
        );
        reacted(&mut thread, 7, "👍", false);
        reacted(&mut thread, 7, "👍", false);
        assert_eq!(
            thread["comments"][0]["reactions"],
            json!([{"emoji": "👀", "count": 2, "mine": true}])
        );
        let mut card = json!({"key": "BUG-1", "kind": "task"});
        applied(&mut card, &Pending::Kind { kind: "bug".into() }, &[], false);
        assert_eq!(
            (card["kind"].as_str(), card["sending"].as_bool()),
            (Some("bug"), Some(true))
        );
    }

    #[test]
    fn an_older_p99_reads_the_outbox_while_a_pin_a_voice_note_or_a_taken_back_seen_waits() {
        const OLDER_KINDS: [&str; 13] = [
            "move", "status", "comment", "edit", "mark", "project", "assign", "due", "new",
            "react", "dismiss", "kind", "attach",
        ];
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("local-tests")
            .join(format!("older-outbox-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let local = Local::at(dir.clone());
        let entry = |n: u64, write: Pending| Queued {
            n,
            space: "acme".into(),
            key: "BUG-1".into(),
            agent: false,
            via: None,
            at: "2026-12-20T09:00:00Z".into(),
            write,
            refused: None,
            now: None,
        };
        let voice = Pending::Voice {
            client_uid: "uid-one".into(),
            body: "Voice note, 0:42".into(),
            parent: None,
            file: "uid-sound".into(),
            ms: 42_000,
            name: "voice.m4a".into(),
            content_type: "audio/mp4".into(),
            size: 9,
        };
        assert_eq!(voice.words(), "comment: Voice note, 0:42");
        let queue = Queue {
            last: 5,
            writes: vec![
                entry(1, Pending::Dismiss),
                entry(2, Pending::Pin { on: true }),
                entry(3, Pending::Undismiss),
                entry(4, Pending::Due { due: None }),
                entry(5, voice),
            ],
        };
        save(&mut local.db().unwrap(), &queue).unwrap();
        let kept: Vec<u64> = local.queue().unwrap().iter().map(|w| w.n).collect();
        assert_eq!(kept, [1, 2, 3, 4, 5], "this p99 sends every write in order");
        let db = rusqlite::Connection::open(dir.join("p99.db")).unwrap();
        let mut older = db.prepare("SELECT entry FROM outbox ORDER BY n").unwrap();
        let read: Vec<Value> = older
            .query_map([], |row| row.get::<_, String>(0))
            .unwrap()
            .map(|raw| serde_json::from_str(&raw.unwrap()).unwrap())
            .collect();
        assert_eq!(read.len(), 2, "{read:?}");
        for entry in &read {
            let kind = entry["kind"].as_str().unwrap();
            assert!(
                OLDER_KINDS.contains(&kind),
                "an older p99 can't read {kind}"
            );
        }
        let newer: i64 = db
            .query_row("SELECT count(*) FROM outbox_newer", [], |row| row.get(0))
            .unwrap();
        assert_eq!(newer, 3);
        db.execute("DELETE FROM outbox", []).unwrap();
        let left: Vec<u64> = local.queue().unwrap().iter().map(|w| w.n).collect();
        assert_eq!(
            left,
            [2, 3, 5],
            "an older p99 rewriting its outbox leaves the newer writes"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn each_answer_keeps_its_own_file_and_the_folder_holds_the_last_32() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("local-tests")
            .join(format!("answers-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let local = Local::at(dir.clone());
        fs::create_dir_all(dir.join("answers")).unwrap();
        fs::write(dir.join("answers").join("main.json"), "{\"kept\":[]}").unwrap();
        let json = "application/json; charset=utf-8";
        local.remember("main", "/v1/board", "\"a\"", json, b"{\"cards\":[]}");
        assert!(!dir.join("answers").join("main.json").exists());
        let kept = local.answer("main", "/v1/board").unwrap();
        assert_eq!(
            (kept.etag.as_str(), kept.body.as_str()),
            ("\"a\"", "{\"cards\":[]}")
        );
        assert!(local.answer("main", "/v1/cards").is_none());
        assert!(local.answer("other", "/v1/board").is_none());
        local.remember("main", "/v1/page", "\"p\"", "text/html", b"<p>");
        assert!(local.answer("main", "/v1/page").is_none());
        for n in 0..40 {
            local.remember("main", &format!("/v1/cards/{n}"), "\"e\"", json, b"{}");
        }
        let files = fs::read_dir(dir.join("answers").join("main"))
            .unwrap()
            .count();
        assert_eq!(files, ANSWERS_KEPT);
        let _ = fs::remove_dir_all(&dir);
    }

    fn card(key: &str, status: &str, order: Option<&str>, title: &str) -> Value {
        json!({"key": key, "kind": "task", "status": status, "label": status, "title": title, "order": order,
            "changed_at": "2026-12-01T00:00:00.000Z", "created_at": "2026-11-01T00:00:00.000Z"})
    }

    fn board(cards: Vec<Value>, cursor: &str) -> Value {
        json!({
            "board": {"lanes": [{"word": "new", "label": "New"}, {"word": "done", "label": "Done", "closes": true}]},
            "cards": cards,
            "projects": ["Shop"],
            "cursor": cursor,
        })
    }

    fn keys(board: &Value) -> Vec<&str> {
        cards_of(board)
            .iter()
            .filter_map(|c| c["key"].as_str())
            .collect()
    }

    #[test]
    fn a_catch_up_takes_the_open_cards_as_answered_and_keeps_the_done_cards_it_did_not_bring() {
        let old = board(
            vec![
                card("TSK-9", "new", Some("a0"), "Open"),
                card("TSK-8", "new", Some("a1"), "Deleted meanwhile"),
                card("TSK-7", "done", None, "Done long ago"),
                card("TSK-5", "done", None, "Renamed later"),
                card("TSK-3", "done", None, "Reopened later"),
            ],
            "2026-12-01T00:00:00.000Z|9",
        );
        let fresh = board(
            vec![
                card("TSK-3", "new", None, "Reopened later"),
                card("TSK-9", "new", Some("a0"), "Open"),
                card("TSK-12", "done", None, "Imported"),
                card("TSK-5", "done", None, "Renamed"),
            ],
            "2026-12-05T10:00:00.000Z|12",
        );
        let merged = caught_up(&old, fresh);
        assert_eq!(
            keys(&merged),
            ["TSK-3", "TSK-9", "TSK-7", "TSK-5", "TSK-12"]
        );
        assert_eq!(merged["cards"][3]["title"], "Renamed");
        assert_eq!(merged["cursor"], "2026-12-05T10:00:00.000Z|12");
        assert_eq!(merged["projects"], json!(["Shop"]));
        let issues = summaries(&merged, &[]);
        assert_eq!(issues.len(), 5);
        assert_eq!(
            issues[4],
            json!({"id": 12, "key": "TSK-12", "kind": "task", "title": "Imported", "label": "done",
            "project": null, "mark": null, "created_at": "2026-11-01T00:00:00.000Z"})
        );
        assert!(serde_json::from_value::<crate::wire::Summary>(issues[4].clone()).is_ok());
    }

    #[test]
    fn a_catch_up_drops_the_cards_deleted_or_gone_since_its_cursor_done_shelf_included() {
        let old = board(
            vec![
                card("TSK-9", "new", None, "Open"),
                card("TSK-8", "new", None, "Deleted while open"),
                card("TSK-7", "done", None, "Deleted while done"),
                card("TSK-5", "done", None, "Left the cut"),
                card("TSK-3", "done", None, "Still done"),
            ],
            "2026-12-01T00:00:00.000Z|9|4",
        );
        let mut fresh = board(
            vec![card("TSK-9", "new", None, "Open")],
            "2026-12-05T10:00:00.000Z|9|6",
        );
        fresh["deleted"] = json!([8, 7]);
        fresh["gone"] = json!(["TSK-5"]);
        let merged = caught_up(&old, fresh);
        assert_eq!(keys(&merged), ["TSK-9", "TSK-3"]);
        assert!(merged.get("deleted").is_none());
        assert!(merged.get("gone").is_none());
        assert_eq!(merged["cursor"], "2026-12-05T10:00:00.000Z|9|6");
        assert_eq!(
            summaries(&merged, &summaries(&old, &[]))
                .iter()
                .map(|s| s["key"].as_str().unwrap())
                .collect::<Vec<_>>(),
            ["TSK-9", "TSK-3"]
        );
    }

    #[test]
    fn card_keys_a_catch_up_keeps_done_cards_under_their_new_keys() {
        let old = board(
            vec![
                card("FEAT-7", "done", None, "Done long ago"),
                card("TASK-5", "done", None, "Done too"),
                card("Q-3", "done", None, "Asked once"),
            ],
            "2026-12-01T00:00:00.000Z|9",
        );
        let fresh = board(
            vec![card("TSK-9", "new", None, "Open")],
            "2026-12-05T10:00:00.000Z|9",
        );
        let merged = caught_up(&old, fresh);
        assert_eq!(keys(&merged), ["TSK-9", "TSK-5", "FTR-7", "ASK-3"]);
    }

    #[test]
    fn done_cards_sit_unplaced_first_then_by_place_then_newest() {
        let old = board(
            vec![
                card("TSK-1", "done", Some("b"), "x"),
                card("TSK-2", "done", Some("a"), "x"),
            ],
            "|2",
        );
        let fresh = board(
            vec![
                card("TSK-4", "done", None, "x"),
                card("TSK-6", "done", None, "x"),
            ],
            "|6",
        );
        assert_eq!(
            keys(&caught_up(&old, fresh)),
            ["TSK-6", "TSK-4", "TSK-2", "TSK-1"]
        );
    }

    #[test]
    fn a_kept_file_opens_again_and_the_least_recently_opened_leave_first_past_the_cap() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("local-files-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let local = Local::at(dir.clone()).capped(10);
        local.keep_file("main", 1, "one.txt", "text/plain", b"1111");
        local.keep_file("main", 2, "two.png", "image/png", b"2222");
        let kept = local.kept_file("main", 1).unwrap();
        assert_eq!(
            (
                kept.name.as_str(),
                kept.content_type.as_str(),
                kept.bytes.as_slice()
            ),
            ("one.txt", "text/plain", &b"1111"[..])
        );
        local.keep_file("main", 3, "three.txt", "text/plain", b"3333");
        assert!(
            local.kept_file("main", 2).is_none(),
            "the least recently opened left"
        );
        assert!(!dir.join("files").join("main").join("2").exists());
        assert!(local.kept_file("main", 1).is_some());
        assert!(local.kept_file("main", 3).is_some());
        local.keep_file("main", 4, "big.bin", "application/octet-stream", &[0; 11]);
        assert!(
            local.kept_file("main", 4).is_none(),
            "a file over the cap is never kept"
        );
        assert!(
            local.kept_file("other", 1).is_none(),
            "each space keeps its own files"
        );
        fs::remove_file(dir.join("files").join("main").join("3")).unwrap();
        assert!(local.kept_file("main", 3).is_none());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_card_without_its_created_time_keeps_the_summary_it_had() {
        let mut bare = card("TSK-4", "new", None, "x");
        bare.as_object_mut().unwrap().remove("created_at");
        let held = json!({"id": 4, "key": "TSK-4", "kind": "task", "title": "x", "created_at": "2026-01-01T00:00:00Z"});
        let fresh = board(vec![bare], "|4");
        assert!(!dated(&fresh));
        assert_eq!(summaries(&fresh, std::slice::from_ref(&held)), [held]);
    }
}

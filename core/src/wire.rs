use std::borrow::Cow;

use serde::ser::SerializeStruct;
use serde::{Deserialize, Deserializer, Serialize, Serializer};
use serde_json::Value;

use crate::one_board::Role;

#[macro_export]
#[doc(hidden)]
macro_rules! out {
    ($($arg:tt)*) => {
        println!("{}", $crate::wire::clean(&format!($($arg)*)))
    };
}
pub use crate::out;

pub fn pretty<T: Serialize>(value: &T) -> Result<String, String> {
    serde_json::to_string_pretty(value).map_err(|e| e.to_string())
}

pub fn print_json<T: Serialize>(value: &T) -> Result<(), String> {
    println!("{}", pretty(value)?);
    Ok(())
}

fn unsafe_char(c: char) -> bool {
    matches!(
        c,
        '\u{0}'..='\u{8}'
            | '\u{b}'..='\u{1f}'
            | '\u{7f}'..='\u{9f}'
            | '\u{200e}'
            | '\u{200f}'
            | '\u{202a}'..='\u{202e}'
            | '\u{2066}'..='\u{2069}'
    )
}

pub fn clean(text: &str) -> Cow<'_, str> {
    if text.chars().any(unsafe_char) {
        Cow::Owned(text.chars().filter(|c| !unsafe_char(*c)).collect())
    } else {
        Cow::Borrowed(text)
    }
}

pub fn cut(text: &str, room: usize) -> String {
    let flat = clean(text).split_whitespace().collect::<Vec<_>>().join(" ");
    if crate::cluster::take(&flat, room).len() == flat.len() {
        return flat;
    }
    let kept = crate::cluster::take(&flat, room.saturating_sub(1));
    format!("{}…", kept.trim_end())
}

fn lenient<'de, D, T>(deserializer: D) -> Result<T, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de> + Default,
{
    Ok(Option::<T>::deserialize(deserializer)?.unwrap_or_default())
}

fn assigned<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Option<Assignee>, D::Error> {
    Ok(Option::<Assignee>::deserialize(deserializer)?.filter(|a| !a.username.is_empty()))
}

impl Serialize for Author {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("Author", 7)?;
        out.serialize_field("email", &self.email)?;
        out.serialize_field("name", &self.name)?;
        out.serialize_field("manager", &self.manager)?;
        out.serialize_field("role", &self.manager.then_some(Role::Owner))?;
        out.serialize_field("agent", &self.agent)?;
        out.serialize_field("via", &self.via)?;
        out.serialize_field("username", &self.username)?;
        out.end()
    }
}

impl Serialize for Member {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("Member", 7)?;
        out.serialize_field("username", &self.username)?;
        out.serialize_field("name", &self.name)?;
        out.serialize_field("manager", &(self.role() == Role::Owner))?;
        out.serialize_field("role", &self.role())?;
        out.serialize_field("projects", &self.projects)?;
        out.serialize_field("roles", &self.roles)?;
        out.serialize_field("avatar", &self.avatar)?;
        out.end()
    }
}

impl Serialize for Code {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("Code", 14)?;
        out.serialize_field("id", &self.id)?;
        out.serialize_field("name", &self.name)?;
        out.serialize_field("email", &self.email)?;
        out.serialize_field("grant", &self.grant)?;
        out.serialize_field("manager", &(self.role() == Role::Owner))?;
        out.serialize_field("role", &self.role())?;
        out.serialize_field("hint", &self.hint)?;
        out.serialize_field("created_at", &self.created_at)?;
        out.serialize_field("created_by", &self.created_by)?;
        out.serialize_field("revoked_at", &self.revoked_at)?;
        out.serialize_field("last_used_at", &self.last_used_at)?;
        out.serialize_field("totp", &self.totp)?;
        out.serialize_field("resend", &self.resend.unwrap_or(false))?;
        out.end()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct PageRef {
    #[serde(default, deserialize_with = "lenient")]
    pub url: String,
    #[serde(default, deserialize_with = "lenient")]
    pub path: String,
    #[serde(default, deserialize_with = "lenient")]
    pub title: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Person {
    #[serde(default, deserialize_with = "lenient")]
    pub email: String,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub agent: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub via: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Reached {
    pub host: String,
    #[serde(default, deserialize_with = "lenient")]
    pub at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub sha: String,
    #[serde(default, deserialize_with = "lenient")]
    pub version: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Landing {
    #[serde(default, deserialize_with = "lenient")]
    pub branch: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub hosts: Vec<Reached>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Summary {
    pub id: i64,
    #[serde(deserialize_with = "key_today")]
    pub key: String,
    pub kind: String,
    #[serde(default, deserialize_with = "lenient")]
    pub status: String,
    #[serde(default, deserialize_with = "lenient")]
    pub stage: String,
    #[serde(default, deserialize_with = "lenient")]
    pub label: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub resolution: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub project: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub board: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub position: Option<f64>,
    pub title: String,
    #[serde(default, deserialize_with = "lenient")]
    pub page: PageRef,
    #[serde(default, deserialize_with = "lenient")]
    pub reporter: Person,
    #[serde(default, deserialize_with = "assigned")]
    pub assignee: Option<Assignee>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub mark: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub due: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub overdue: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub created_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub updated_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub comments: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub attachments: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub unread: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub landing: Landing,
    #[serde(default, deserialize_with = "lenient")]
    pub labels: Vec<Tag>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub sending: bool,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub space: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Tag {
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub color: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LabelEdit {
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub add: Vec<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub remove: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct CommitRef {
    #[serde(default, deserialize_with = "lenient")]
    pub sha: String,
    #[serde(default, deserialize_with = "lenient")]
    pub subject: String,
    #[serde(default, deserialize_with = "lenient")]
    pub rel: String,
    #[serde(default, deserialize_with = "lenient")]
    pub hosts: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Issue {
    pub id: i64,
    #[serde(deserialize_with = "key_today")]
    pub key: String,
    pub kind: String,
    #[serde(default, deserialize_with = "lenient", skip_serializing)]
    pub editable: Option<bool>,
    #[serde(default, deserialize_with = "lenient")]
    pub status: String,
    #[serde(default, deserialize_with = "lenient")]
    pub stage: String,
    #[serde(default, deserialize_with = "lenient")]
    pub label: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub resolution: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub project: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub board: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub position: Option<f64>,
    pub title: String,
    #[serde(default, deserialize_with = "lenient")]
    pub page: PageRef,
    #[serde(default, deserialize_with = "lenient")]
    pub reporter: Value,
    #[serde(default, deserialize_with = "assigned")]
    pub assignee: Option<Assignee>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub mark: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub due: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub overdue: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub created_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub updated_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub comments: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub attachments: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub unread: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub landing: Landing,
    #[serde(default, deserialize_with = "lenient")]
    pub body: String,
    #[serde(default, deserialize_with = "lenient")]
    pub duplicate_of: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub closed_at: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub context: Value,
    #[serde(default, deserialize_with = "lenient")]
    pub marks: Vec<Value>,
    #[serde(default, deserialize_with = "lenient")]
    pub commits: Vec<CommitRef>,
    #[serde(default, deserialize_with = "lenient")]
    pub labels: Vec<Tag>,
    #[serde(default, deserialize_with = "lenient")]
    pub github: Vec<GithubLink>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub merged: Vec<Merged>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct GithubLink {
    pub kind: String,
    pub rel: String,
    pub repo: String,
    pub number: i64,
    pub url: String,
    #[serde(default, deserialize_with = "lenient")]
    pub at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Merged {
    pub key: String,
    #[serde(default, deserialize_with = "lenient")]
    pub title: String,
    #[serde(default, deserialize_with = "lenient")]
    pub reporter: Value,
}

pub fn unmerge_refusal(key: &str, why: String) -> String {
    if why.contains("a duplicate needs duplicate_of") {
        return format!(
            "{key} is closed as a duplicate: move it back to a lane first, p99 card status {key} new"
        );
    }
    why
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Merge {
    pub into: String,
    #[serde(default, deserialize_with = "lenient")]
    pub merged: Vec<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub unchanged: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Deleted {
    pub key: String,
    #[serde(default, deserialize_with = "lenient")]
    pub comments: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub files: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub retrying: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub unlinked: Vec<String>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Author {
    #[serde(default, deserialize_with = "lenient")]
    pub email: String,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub manager: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub agent: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub via: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub username: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Comment {
    pub id: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub client_uid: String,
    #[serde(default, deserialize_with = "lenient")]
    pub author: Author,
    #[serde(default, deserialize_with = "lenient")]
    pub body: String,
    #[serde(default, deserialize_with = "lenient")]
    pub created_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub attachments: Vec<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub parent_id: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub mentions: Vec<Mention>,
    #[serde(default, deserialize_with = "lenient")]
    pub reactions: Vec<Reaction>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub revision: Option<i64>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub to: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub voice: bool,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub voice_seconds: Option<u64>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub voice_file: Option<i64>,
}

impl Comment {
    pub fn said(&self) -> String {
        crate::voice::said(&self.body, self.voice_seconds.map(|s| s * 1000))
    }
}

pub const REACTIONS: [(&str, &str); 5] = [
    ("👍", "agree"),
    ("👎", "disagree"),
    ("👀", "looking"),
    ("✅", "done"),
    ("🎉", "nice"),
];

pub fn reaction_of(raw: &str) -> Option<&'static str> {
    let raw = raw.trim();
    REACTIONS
        .iter()
        .find(|(emoji, word)| raw == *emoji || raw.eq_ignore_ascii_case(word))
        .map(|(emoji, _)| *emoji)
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reaction {
    pub emoji: String,
    #[serde(default)]
    pub count: u64,
    #[serde(default)]
    pub mine: bool,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub by: Vec<Giver>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Giver {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub email: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub agent: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub via: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Reacted {
    pub key: String,
    pub comment: i64,
    pub emoji: String,
    pub on: bool,
    #[serde(default)]
    pub reactions: Vec<Reaction>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Dismissed {
    pub key: String,
    pub dismissed: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub restored: Option<bool>,
    #[serde(default)]
    pub reason: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Pinned {
    pub key: String,
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub unpinned: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Mention {
    #[serde(default, deserialize_with = "lenient")]
    pub username: String,
    #[serde(default, deserialize_with = "lenient")]
    pub email: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Attachment {
    pub id: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub client_uid: String,
    #[serde(default, deserialize_with = "lenient")]
    pub role: String,
    #[serde(default, deserialize_with = "lenient")]
    pub mark: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "lenient", rename = "type")]
    pub content_type: String,
    #[serde(default, deserialize_with = "lenient")]
    pub bytes: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub sha256: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub voice_ms: Option<u64>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub frame: Option<bool>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub seconds: Option<u32>,
    #[serde(default, deserialize_with = "lenient")]
    pub comment_id: Option<i64>,
    #[serde(default, deserialize_with = "lenient")]
    pub created_at: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Event {
    #[serde(default, deserialize_with = "lenient")]
    pub actor: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub actor_name: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub agent: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub via: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub kind: String,
    #[serde(default, deserialize_with = "lenient")]
    pub detail: Value,
    #[serde(default, deserialize_with = "lenient")]
    pub at: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub by: Option<crate::card::Person>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct IssueList {
    #[serde(default, deserialize_with = "lenient")]
    pub issues: Vec<Summary>,
    #[serde(default, deserialize_with = "lenient")]
    pub next_cursor: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub total: Option<u64>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Thread {
    pub issue: Issue,
    #[serde(default, deserialize_with = "lenient")]
    pub comments: Vec<Comment>,
    #[serde(default, deserialize_with = "lenient")]
    pub attachments: Vec<Attachment>,
    #[serde(default, deserialize_with = "events_today")]
    pub events: Vec<Event>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Vec::is_empty"
    )]
    pub people: Vec<Member>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub url: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub answer_to: Option<crate::turns::AnswerTo>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub turns: Option<Vec<crate::turns::Turn>>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub talk: Option<crate::turns::Talk>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub asked: Option<crate::turns::Asked>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ViewLink {
    pub id: i64,
    pub name: String,
    #[serde(rename = "type")]
    pub content_type: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Download {
    pub name: String,
    pub content_type: String,
    #[serde(with = "base64_bytes")]
    pub bytes: Vec<u8>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Announced {
    pub sha: String,
    pub branch: String,
    pub version: String,
    pub dirty: bool,
    pub items: usize,
    pub sent: bool,
}

pub mod base64_bytes {
    use base64::Engine;
    use base64::engine::general_purpose::STANDARD;
    use serde::{Deserialize, Deserializer, Serializer};

    pub fn serialize<S: Serializer>(bytes: &[u8], serializer: S) -> Result<S::Ok, S::Error> {
        serializer.serialize_str(&STANDARD.encode(bytes))
    }

    pub fn deserialize<'de, D: Deserializer<'de>>(deserializer: D) -> Result<Vec<u8>, D::Error> {
        let text = String::deserialize(deserializer)?;
        STANDARD.decode(text).map_err(serde::de::Error::custom)
    }
}

pub const KINDS: [&str; 6] = ["bug", "feature", "improvement", "question", "task", "video"];
const OLD_PREFIXES: [(&str, &str); 3] = [("FEAT", "feature"), ("Q", "question"), ("TASK", "task")];
pub const STATUSES: [&str; 4] = ["inbox", "doing", "review", "done"];
pub const RESOLUTIONS: [&str; 3] = ["fixed", "abandoned", "duplicate"];
pub fn legacy(status: &str) -> Option<(&'static str, Option<&'static str>)> {
    match status {
        "new" => Some(("inbox", None)),
        "confirmed" | "in_progress" => Some(("doing", None)),
        "waiting" => Some(("done", Some("fixed"))),
        "resolved" => Some(("done", Some("fixed"))),
        "abandoned" => Some(("done", Some("abandoned"))),
        "duplicate" => Some(("done", Some("duplicate"))),
        _ => None,
    }
}

pub fn kind_word(kind: &str) -> &str {
    match kind {
        "bug" => "Bug",
        "feature" => "Idea",
        "improvement" => "Improvement",
        "question" => "Question",
        "task" => "Task",
        "video" => "Video",
        other => other,
    }
}

pub fn status_word(status: &str) -> &str {
    match status {
        "inbox" => "Inbox",
        "doing" => "Doing",
        "review" => "Review",
        "done" => "Done",
        other => match legacy(other) {
            Some((_, Some(resolution))) => resolution_word(resolution),
            Some((key, None)) => status_word(key),
            None => other,
        },
    }
}

pub fn resolution_word(resolution: &str) -> &str {
    match resolution {
        "fixed" => "Fixed",
        "abandoned" => "Dropped",
        "duplicate" => "Duplicate",
        other => other,
    }
}

pub fn status_text<'a>(status: &'a str, resolution: Option<&'a str>) -> &'a str {
    match (status, resolution) {
        ("done", Some(resolution)) => resolution_word(resolution),
        _ => status_word(status),
    }
}

pub const ROLES: [&str; 4] = ["screenshot", "page", "region", "file"];
pub const ATTACHMENT_LIMIT: usize = 20 << 20;
pub const FILE_TYPES: [(&str, &str); 33] = [
    ("png", "image/png"),
    ("jpg", "image/jpeg"),
    ("jpeg", "image/jpeg"),
    ("webp", "image/webp"),
    ("gif", "image/gif"),
    ("avif", "image/avif"),
    ("mp4", "video/mp4"),
    ("webm", "video/webm"),
    ("mov", "video/quicktime"),
    ("mp3", "audio/mpeg"),
    ("wav", "audio/wav"),
    ("ogg", "audio/ogg"),
    ("opus", "audio/ogg"),
    ("flac", "audio/flac"),
    ("m4a", "audio/mp4"),
    ("pdf", "application/pdf"),
    ("txt", "text/plain"),
    ("md", "text/markdown"),
    ("html", "text/html"),
    ("htm", "text/html"),
    ("csv", "text/csv"),
    ("log", "text/x-log"),
    ("json", "application/json"),
    ("zip", "application/zip"),
    (
        "docx",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ),
    (
        "xlsx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ),
    (
        "pptx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ),
    ("odt", "application/vnd.oasis.opendocument.text"),
    ("ods", "application/vnd.oasis.opendocument.spreadsheet"),
    ("odp", "application/vnd.oasis.opendocument.presentation"),
    ("doc", "application/msword"),
    ("xls", "application/vnd.ms-excel"),
    ("ppt", "application/vnd.ms-powerpoint"),
];

pub const MOST_FILES: usize = 30;

pub fn check_files(paths: &[std::path::PathBuf]) -> Result<(), String> {
    if paths.len() > MOST_FILES {
        return Err(format!(
            "a card holds at most {MOST_FILES} files, not {}",
            paths.len()
        ));
    }
    for path in paths {
        let said = |e: std::io::Error| format!("{}: {e}", path.display());
        let size = std::fs::metadata(path).map_err(said)?;
        if !size.is_file() {
            return Err(format!("{} isn't a file", path.display()));
        }
        if size.len() == 0 {
            return Err(format!("{} is empty", path.display()));
        }
        if size.len() > ATTACHMENT_LIMIT as u64 {
            return Err(format!("{} is over 20 MB", path.display()));
        }
        std::fs::File::open(path).map_err(said)?;
    }
    Ok(())
}

pub fn read_files(paths: &[std::path::PathBuf]) -> Result<Vec<crate::local::Upload>, String> {
    check_files(paths)?;
    paths.iter().map(|path| read_file(path)).collect()
}

pub fn file_uid(owner: &str, name: &str, bytes: &[u8]) -> String {
    use sha2::{Digest, Sha256};
    let mut hash = Sha256::new();
    for part in [owner.as_bytes(), name.as_bytes(), bytes] {
        hash.update((part.len() as u64).to_be_bytes());
        hash.update(part);
    }
    crate::sign::hex(&hash.finalize()[..20])
}

pub fn read_file(path: &std::path::Path) -> Result<(String, &'static str, Vec<u8>), String> {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .unwrap_or("file")
        .to_owned();
    let kind = content_type(&name).unwrap_or("application/octet-stream");
    let bytes = std::fs::read(path).map_err(|e| format!("{}: {e}", path.display()))?;
    if bytes.len() > ATTACHMENT_LIMIT {
        return Err(format!("{} is over 20 MB", path.display()));
    }
    Ok((name, kind, bytes))
}

pub fn previews(kind: &str) -> bool {
    matches!(
        kind,
        "image/png"
            | "image/jpeg"
            | "image/webp"
            | "image/gif"
            | "image/avif"
            | "video/mp4"
            | "video/quicktime"
            | "video/webm"
            | "audio/mp4"
            | "audio/mpeg"
            | "audio/wav"
            | "audio/ogg"
            | "audio/opus"
            | "audio/flac"
            | "application/pdf"
            | "text/html"
    )
}

pub fn content_type(name: &str) -> Option<&'static str> {
    let (_, extension) = name.rsplit_once('.')?;
    FILE_TYPES
        .iter()
        .find(|(e, _)| e.eq_ignore_ascii_case(extension))
        .map(|&(_, kind)| kind)
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct NewIssue {
    pub client_uid: String,
    pub kind: String,
    pub title: String,
    #[serde(default, deserialize_with = "lenient")]
    pub body: String,
    #[serde(default, deserialize_with = "lenient")]
    pub page: PageRef,
    #[serde(default, deserialize_with = "lenient")]
    pub context: Value,
    #[serde(default, deserialize_with = "lenient")]
    pub marks: Vec<Value>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Assignee {
    #[serde(default, deserialize_with = "lenient")]
    pub username: String,
}

impl Assignee {
    pub fn new(username: &str) -> Assignee {
        Assignee {
            username: username.to_owned(),
        }
    }
}

impl std::fmt::Display for Assignee {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "@{}", self.username)
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Member {
    pub username: String,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub manager: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub role: Option<Role>,
    #[serde(default, deserialize_with = "lenient")]
    pub projects: Option<Vec<String>>,
    #[serde(default, deserialize_with = "lenient")]
    pub roles: Vec<RoleIn>,
    #[serde(default, deserialize_with = "lenient")]
    pub avatar: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct RoleIn {
    pub role: Role,
    pub projects: Option<Vec<String>>,
}

pub fn roles_said(roles: &[RoleIn]) -> String {
    roles
        .iter()
        .map(|r| match &r.projects {
            Some(names) => format!("{} in {}", r.role.word(), names.join(", ")),
            None => format!("{} in every other project", r.role.word()),
        })
        .collect::<Vec<_>>()
        .join(", ")
}

impl Member {
    pub fn role(&self) -> Role {
        self.role.unwrap_or(Role::of(self.manager))
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Change {
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub status: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub resolution: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub kind: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assignee: Option<Option<String>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mark: Option<Option<String>>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub note: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub duplicate_of: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub title: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub body: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub labels: Option<LabelEdit>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<Option<String>>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ListQuery {
    #[serde(default, deserialize_with = "lenient")]
    pub project: Vec<String>,
    #[serde(default = "mine")]
    pub scope: String,
    #[serde(default, deserialize_with = "lenient")]
    pub path: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub status: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub kind: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub q: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub cursor: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub label: Vec<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub source: Option<String>,
    #[serde(default = "thirty")]
    pub limit: i64,
    #[serde(default)]
    pub due: bool,
}

fn mine() -> String {
    "mine".to_owned()
}

fn thirty() -> i64 {
    30
}

pub fn prefix_of(kind: &str) -> Option<&'static str> {
    Some(match kind {
        "bug" => "BUG",
        "feature" => "FTR",
        "improvement" => "IMP",
        "question" => "ASK",
        "task" => "TSK",
        "video" => "VID",
        _ => return None,
    })
}

pub fn prefix(kind: &str) -> &'static str {
    prefix_of(kind).unwrap_or("ITEM")
}

pub fn kind_of_prefix(head: &str) -> Option<&'static str> {
    KINDS
        .into_iter()
        .find(|kind| prefix(kind).eq_ignore_ascii_case(head))
        .or_else(|| old_kind(head))
}

fn old_kind(head: &str) -> Option<&'static str> {
    OLD_PREFIXES
        .into_iter()
        .find(|(old, _)| old.eq_ignore_ascii_case(head))
        .map(|(_, kind)| kind)
}

fn split_key(key: &str) -> Option<(Option<&'static str>, i64)> {
    let kind = match key.trim().rsplit_once('-') {
        Some((head, _)) => Some(kind_of_prefix(head)?),
        None => None,
    };
    Some((kind, any_number(key)?))
}

pub fn any_number(key: &str) -> Option<i64> {
    let key = key.trim();
    let digits = key.rsplit_once('-').map_or(key, |(_, tail)| tail);
    if digits.is_empty() || !digits.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    digits.parse().ok().filter(|n| *n > 0)
}

pub fn kind_of_key(key: &str) -> Option<&'static str> {
    split_key(key)?.0
}

pub fn item_number(key: &str) -> Option<i64> {
    split_key(key).map(|(_, number)| number)
}

pub fn same_key(a: &str, b: &str) -> bool {
    a.trim().eq_ignore_ascii_case(b.trim())
        || split_key(a).is_some_and(|key| split_key(b) == Some(key))
}

pub fn today_key(key: String) -> String {
    current_key(&key).unwrap_or(key)
}

pub fn key_today<'de, D: Deserializer<'de>>(d: D) -> Result<String, D::Error> {
    String::deserialize(d).map(today_key)
}

fn events_today<'de, D: Deserializer<'de>>(d: D) -> Result<Vec<Event>, D::Error> {
    let mut events: Vec<Event> = lenient(d)?;
    for event in &mut events {
        detail_today(&event.kind, &mut event.detail);
    }
    Ok(events)
}

pub fn detail_today(kind: &str, detail: &mut Value) {
    if kind != "merge" {
        return;
    }
    for field in ["into", "item"] {
        if let Some(now) = detail
            .get(field)
            .and_then(Value::as_str)
            .and_then(current_key)
        {
            detail[field] = Value::String(now);
        }
    }
}

pub fn current_key(word: &str) -> Option<String> {
    let (head, tail) = word.split_once('-')?;
    if !tail.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    Some(format!("{}-{tail}", prefix(old_kind(head)?)))
}

pub fn page_path(raw: &str) -> String {
    let path = raw.trim().split(['?', '#']).next().unwrap_or("");
    let ok = path.starts_with('/')
        && !path.starts_with("//")
        && !path.contains('\\')
        && !path.chars().any(|c| c.is_control() || c.is_whitespace())
        && path.chars().count() <= 512;
    if ok { path.to_owned() } else { String::new() }
}

pub const PAGE_NEEDS_URL: &str =
    "a page needs its full address, such as https://example.com/checkout";

pub fn page_of_url(raw: &str) -> Result<PageRef, String> {
    let url = raw.trim();
    let rest = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"))
        .filter(|rest| !rest.is_empty() && !rest.starts_with('/'))
        .ok_or_else(|| PAGE_NEEDS_URL.to_owned())?;
    let host_end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let path = match page_path(&rest[host_end..]) {
        path if path.is_empty() && rest[host_end..].starts_with('/') => {
            return Err(PAGE_NEEDS_URL.to_owned());
        }
        path if path.is_empty() => "/".to_owned(),
        path => path,
    };
    Ok(PageRef {
        url: url.to_owned(),
        path,
        title: String::new(),
    })
}

pub fn open(status: &str) -> bool {
    !matches!(status, "done" | "resolved" | "abandoned" | "duplicate")
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpaceRef {
    #[serde(default, deserialize_with = "lenient")]
    pub slug: String,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub icon: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectRow {
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub open: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub closed: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub tint: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub active: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub icon: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub archived: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub forgotten: bool,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct SpaceView {
    #[serde(default, deserialize_with = "lenient")]
    pub space: SpaceRef,
    #[serde(default, deserialize_with = "lenient")]
    pub projects: Vec<ProjectRow>,
}

#[derive(Debug, Clone, Default, Deserialize)]
pub struct Code {
    pub id: i64,
    #[serde(default, deserialize_with = "lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub email: String,
    #[serde(default, deserialize_with = "lenient")]
    pub grant: Option<Grant>,
    #[serde(default, deserialize_with = "lenient")]
    pub manager: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub role: Option<Role>,
    #[serde(default, deserialize_with = "lenient")]
    pub hint: String,
    #[serde(default, deserialize_with = "lenient")]
    pub created_at: String,
    #[serde(default, deserialize_with = "lenient")]
    pub created_by: String,
    #[serde(default, deserialize_with = "lenient")]
    pub revoked_at: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub last_used_at: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub totp: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub resend: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Grant {
    pub space: bool,
    pub projects: Vec<String>,
}

#[derive(Deserialize)]
struct GrantShape {
    #[serde(default, deserialize_with = "lenient")]
    space: bool,
    #[serde(default, deserialize_with = "lenient")]
    projects: Vec<String>,
}

impl Serialize for Grant {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("Grant", 1)?;
        if self.space {
            out.serialize_field("space", &true)?;
        } else {
            out.serialize_field("projects", &self.projects)?;
        }
        out.end()
    }
}

impl<'de> Deserialize<'de> for Grant {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Grant, D::Error> {
        let shape = GrantShape::deserialize(deserializer)?;
        Ok(Grant {
            space: shape.space,
            projects: if shape.space {
                Vec::new()
            } else {
                shape.projects
            },
        })
    }
}

impl Grant {
    pub fn whole() -> Grant {
        Grant {
            space: true,
            projects: Vec::new(),
        }
    }

    pub fn of(projects: Vec<String>) -> Grant {
        Grant {
            space: false,
            projects,
        }
    }

    pub fn parked(&self) -> bool {
        !self.space && self.projects.is_empty()
    }

    pub fn words(&self) -> String {
        if self.space {
            "the whole space".to_owned()
        } else if self.parked() {
            "parked".to_owned()
        } else {
            format!("projects: {}", self.projects.join(", "))
        }
    }
}

impl Code {
    pub fn role(&self) -> Role {
        self.role.unwrap_or(Role::of(self.manager))
    }

    pub fn reach(&self) -> String {
        self.grant
            .as_ref()
            .map_or_else(|| "parked".to_owned(), Grant::words)
    }

    pub fn reaches(&self, project: Option<&str>) -> bool {
        self.grant.as_ref().is_some_and(|grant| {
            grant.space
                || project.is_some_and(|p| grant.projects.iter().any(|g| g.eq_ignore_ascii_case(p)))
        })
    }

    pub fn pending(&self) -> bool {
        self.revoked_at.is_none() && self.last_used_at.is_none()
    }

    pub fn deletable(&self) -> Result<(), String> {
        if self.revoked_at.is_some() || self.pending() {
            return Ok(());
        }
        Err(format!(
            "code {} has signed in: revoke it first, p99 revoke {}",
            self.id, self.id
        ))
    }
}

#[derive(Debug, Clone, Default)]
pub struct NewCode {
    pub client_uid: String,
    pub name: String,
    pub email: String,
    pub grant: Grant,
    pub role: Role,
    pub totp: bool,
    pub mail: bool,
}

impl Serialize for NewCode {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("NewCode", 7)?;
        out.serialize_field("client_uid", &self.client_uid)?;
        out.serialize_field("name", &self.name)?;
        out.serialize_field("email", &self.email)?;
        out.serialize_field("grant", &self.grant)?;
        out.serialize_field("role", &self.role)?;
        if self.totp {
            out.serialize_field("totp", &self.totp)?;
        }
        out.serialize_field("mail", &self.mail)?;
        out.end()
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Minted {
    pub code: Code,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub secret: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub board: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub totp_key: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub totp: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub mail: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub totp_mail: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub revoked: Option<Code>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub sign_in_mails: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Relink {
    pub client_uid: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub new_totp: bool,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "std::ops::Not::not"
    )]
    pub mail: bool,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct TotpKey {
    pub code: Code,
    pub totp_key: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub mail: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Build {
    pub sha: String,
    pub branch: String,
    pub version: String,
    pub dirty: bool,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub host: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub items: Vec<BuildItem>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct BuildItem {
    pub id: i64,
    pub rel: String,
    pub sha: String,
    pub subject: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Owner {
    #[serde(default, deserialize_with = "lenient")]
    pub username: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LaneCard {
    pub key: String,
    #[serde(default, deserialize_with = "lenient")]
    pub kind: String,
    pub title: String,
    pub label: String,
    #[serde(default, deserialize_with = "lenient")]
    pub assignee: Option<Owner>,
    #[serde(default, deserialize_with = "lenient")]
    pub order: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LabelUse {
    pub id: i64,
    pub name: String,
    #[serde(default, deserialize_with = "lenient")]
    pub owner_username: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct LabelEntry {
    pub id: i64,
    pub name: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub word: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub closes: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub boards: Vec<LabelUse>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MoveTo {
    pub key: String,
    pub from: String,
    pub to: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub board: Option<i64>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub before: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub after: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub over: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub under: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MovedCard {
    pub card: LaneCard,
}

pub const MAX_MOVE_KEYS: usize = 25;

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MovedOne {
    pub key: String,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub label: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub title: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub order: Option<String>,
    #[serde(
        default,
        deserialize_with = "lenient",
        skip_serializing_if = "Option::is_none"
    )]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct MovedMany {
    #[serde(default, deserialize_with = "lenient")]
    pub cards: Vec<MovedOne>,
}

pub fn stage_word(stage: &str) -> &str {
    match stage {
        "received" => "Received",
        "in_progress" => "In progress",
        "fixed" => "Fixed",
        "dropped" => "Dropped",
        "duplicate" => "Duplicate",
        other => other,
    }
}

pub const IMPORT_TYPES: [&str; 7] = [
    "item",
    "comment",
    "attachment",
    "event",
    "landing",
    "read",
    "manager",
];

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ImportConflict {
    #[serde(rename = "ref", default)]
    pub reference: String,
    #[serde(default, deserialize_with = "lenient")]
    pub reason: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ImportTally {
    #[serde(default, deserialize_with = "lenient")]
    pub new: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub existing: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub conflicts: Vec<ImportConflict>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ImportReport {
    #[serde(default, deserialize_with = "lenient")]
    pub dry_run: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub counts: std::collections::BTreeMap<String, ImportTally>,
    #[serde(default, deserialize_with = "lenient")]
    pub upload: Vec<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub managers: Vec<String>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct DuplicateLinks {
    #[serde(default, deserialize_with = "lenient")]
    pub linked: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub conflicts: Vec<ImportConflict>,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct ImportFinish {
    #[serde(default, deserialize_with = "lenient")]
    pub recounted: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub duplicates: DuplicateLinks,
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Names;

    impl<'de> Deserializer<'de> for Names {
        type Error = serde::de::value::Error;

        fn deserialize_any<V: serde::de::Visitor<'de>>(
            self,
            _: V,
        ) -> Result<V::Value, Self::Error> {
            Err(serde::de::Error::custom(""))
        }

        fn deserialize_struct<V: serde::de::Visitor<'de>>(
            self,
            _: &'static str,
            fields: &'static [&'static str],
            _: V,
        ) -> Result<V::Value, Self::Error> {
            Err(serde::de::Error::custom(fields.join(",")))
        }

        serde::forward_to_deserialize_any! {
            bool i8 i16 i32 i64 i128 u8 u16 u32 u64 u128 f32 f64 char str string
            bytes byte_buf option unit unit_struct newtype_struct seq tuple
            tuple_struct map enum identifier ignored_any
        }
    }

    fn written_and_read<T: Serialize + for<'de> Deserialize<'de> + Default>()
    -> (Vec<String>, Vec<String>) {
        let written = match serde_json::to_value(T::default()).expect("it writes") {
            Value::Object(map) => map.keys().cloned().collect(),
            other => panic!("not an object: {other}"),
        };
        let why = T::deserialize(Names)
            .err()
            .expect("only the field names")
            .to_string();
        let mut read: Vec<String> = why.split(',').map(str::to_owned).collect();
        if !read.iter().any(|f| f == "role") {
            read.push("role".to_owned());
        }
        let mut written: Vec<String> = written;
        written.sort();
        read.sort();
        (written, read)
    }

    #[test]
    fn taking_a_closed_duplicate_out_says_to_reopen_it_first() {
        assert_eq!(
            unmerge_refusal("BUG-14", "a duplicate needs duplicate_of".into()),
            "BUG-14 is closed as a duplicate: move it back to a lane first, p99 card status BUG-14 new"
        );
        assert_eq!(
            unmerge_refusal("BUG-14", "no such card".into()),
            "no such card"
        );
    }

    #[test]
    fn every_field_an_author_member_or_code_reads_is_written_with_its_role() {
        let (written, read) = written_and_read::<Author>();
        assert_eq!(written, read);
        let (written, read) = written_and_read::<Member>();
        assert_eq!(written, read);
        let (written, read) = written_and_read::<Code>();
        assert_eq!(written, read);
    }

    #[test]
    fn the_field_names_come_from_the_struct_and_not_from_a_list_kept_here() {
        let (_, read) = written_and_read::<Member>();
        assert_eq!(
            read,
            [
                "avatar", "manager", "name", "projects", "role", "roles", "username"
            ]
        );
        let (_, read) = written_and_read::<Code>();
        assert_eq!(read.iter().filter(|f| *f == "role").count(), 1);
    }

    #[test]
    fn someone_whose_role_differs_by_project_is_read_with_each_role_and_said_so() {
        let alan: Member = serde_json::from_value(serde_json::json!({
            "username": "alan", "role": "owner", "projects": null,
            "roles": [{"role": "owner", "projects": ["Checkout", "Shop"]}, {"role": "viewer", "projects": null}]
        }))
        .unwrap();
        assert_eq!(
            roles_said(&alan.roles),
            "Owner in Checkout, Shop, Viewer in every other project"
        );
        let grace: Member =
            serde_json::from_str(r#"{"username":"grace","role":"editor"}"#).unwrap();
        assert!(grace.roles.is_empty());
    }

    #[test]
    fn via_reads_on_people_authors_and_events_and_defaults_to_none() {
        let summary: Summary = serde_json::from_value(serde_json::json!({
            "id": 7, "key": "BUG-7", "kind": "bug", "title": "t",
            "reporter": {"email": "ada@example.com", "name": "Ada Lovelace", "agent": true, "via": "pci"}
        }))
        .unwrap();
        assert!(summary.reporter.agent);
        assert_eq!(summary.reporter.via.as_deref(), Some("pci"));
        let author: Author =
            serde_json::from_str(r#"{"name":"Ada Lovelace","agent":true,"via":"pci·catalog"}"#)
                .unwrap();
        assert_eq!(author.via.as_deref(), Some("pci·catalog"));
        let event: Event =
            serde_json::from_str(r#"{"kind":"label","agent":true,"via":"pci","at":"x"}"#).unwrap();
        assert!(event.agent);
        assert_eq!(event.via.as_deref(), Some("pci"));
        let old: Event = serde_json::from_str(r#"{"kind":"label","at":"x"}"#).unwrap();
        assert!(!old.agent);
        assert_eq!(old.via, None);
        let person: Person =
            serde_json::from_str(r#"{"name":"Grace Hopper","agent":false,"via":null}"#).unwrap();
        assert_eq!(person.via, None);
    }

    #[test]
    fn printed_text_loses_escapes_and_bidi_controls() {
        let raw = "a\x1b]52;c;eA==\x07b\u{9b}2J\r\u{202e}c\u{2066}\n\td\u{7f}";
        assert_eq!(clean(raw), "a]52;c;eA==b2Jc\n\td");
        assert!(matches!(clean("plain é ✓\n"), Cow::Borrowed(_)));
    }

    #[test]
    fn the_worker_checks_the_bytes_of_exactly_the_types_that_preview() {
        let worker = include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../worker/src/worker.js"
        ));
        let start = worker.find("const FILE_SIGNATURES = {").unwrap();
        let table = &worker[start..start + worker[start..].find("};").unwrap()];
        for (_, kind) in FILE_TYPES {
            assert_eq!(
                table.contains(&format!("\"{kind}\":")),
                previews(kind),
                "{kind}"
            );
        }
        assert_eq!(content_type("Report.PDF"), Some("application/pdf"));
        assert_eq!(content_type("notes.HTML"), Some("text/html"));
        assert_eq!(content_type("page.htm"), Some("text/html"));
        assert_eq!(content_type("notes.md"), Some("text/markdown"));
        assert_eq!(content_type("notes.svg"), None);
        assert_eq!(content_type("README"), None);
    }

    #[test]
    fn null_optional_fields_read_as_absent_in_a_list_and_a_thread() {
        let list: IssueList = serde_json::from_value(serde_json::json!({
            "issues": [{
                "id": 12, "key": "BUG-12", "kind": "bug", "title": "Null fields",
                "status": null, "stage": null, "label": null,
                "page": null, "reporter": {"email": null, "name": null, "agent": null},
                "assignee": {"username": null}, "created_at": null, "updated_at": null,
                "comments": null, "attachments": null, "unread": null,
                "landing": {"branch": null, "hosts": null}, "labels": null
            }],
            "next_cursor": null
        }))
        .unwrap();
        let item = &list.issues[0];
        assert_eq!(item.key, "BUG-12");
        assert_eq!(item.assignee, None);
        assert_eq!(item.status, "");
        assert_eq!(item.comments, 0);
        assert!(!item.unread && item.labels.is_empty() && item.landing.hosts.is_empty());
        assert_eq!(item.reporter.email, "");
        assert_eq!(list.next_cursor, None);

        let thread: Thread = serde_json::from_value(serde_json::json!({
            "issue": {"id": 3, "key": "BUG-3", "kind": "bug", "title": "T", "assignee": null,
                      "body": null, "marks": null, "commits": null, "github": null, "merged": null},
            "comments": [{"id": 1, "author": null, "body": null, "attachments": null}],
            "attachments": null,
            "events": [{"actor": null, "kind": null, "detail": null, "at": null}],
            "people": null
        }))
        .unwrap();
        assert_eq!(thread.issue.assignee, None);
        assert_eq!(thread.issue.body, "");
        assert_eq!(thread.comments[0].author.email, "");
        assert_eq!(thread.events[0].kind, "");
        assert!(thread.attachments.is_empty() && thread.people.is_empty());
    }

    #[test]
    fn an_assignee_reads_whole_and_an_empty_or_missing_username_is_unassigned() {
        let read = |assignee: serde_json::Value| {
            serde_json::from_value::<Summary>(serde_json::json!({
                "id": 1, "key": "BUG-1", "kind": "bug", "title": "T", "assignee": assignee
            }))
            .unwrap()
            .assignee
        };
        assert_eq!(
            read(serde_json::json!({"username": "ada.lovelace"})),
            Some(Assignee::new("ada.lovelace"))
        );
        assert_eq!(read(serde_json::json!({"username": ""})), None);
        assert_eq!(read(serde_json::json!({})), None);
        assert_eq!(read(serde_json::Value::Null), None);
        let missing: Summary = serde_json::from_value(
            serde_json::json!({"id": 1, "key": "BUG-1", "kind": "bug", "title": "T"}),
        )
        .unwrap();
        assert_eq!(missing.assignee, None);
    }

    #[test]
    fn a_null_required_field_or_a_wrong_type_is_still_refused() {
        let null_title = serde_json::json!({"id": 1, "key": "BUG-1", "kind": "bug", "title": null});
        assert!(serde_json::from_value::<Summary>(null_title).is_err());
        let wrong = serde_json::json!({"id": 1, "key": "BUG-1", "kind": "bug", "title": "T", "comments": "two"});
        assert!(serde_json::from_value::<Summary>(wrong).is_err());
        let username = serde_json::json!({"id": 1, "key": "BUG-1", "kind": "bug", "title": "T", "assignee": {"username": 7}});
        assert!(serde_json::from_value::<Summary>(username).is_err());
    }

    #[test]
    fn the_resolutions_are_the_workers() {
        let boards = include_str!(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../worker/src/boards.js"
        ));
        let resolutions: Vec<String> = RESOLUTIONS.iter().map(|s| format!("\"{s}\"")).collect();
        let line = format!("export const RESOLUTIONS = [{}];", resolutions.join(", "));
        assert!(boards.contains(&line), "{line}");
    }

    #[test]
    fn a_grant_reads_and_writes_the_contracts_two_shapes_and_parked() {
        let whole: Grant = serde_json::from_str(r#"{"space":true}"#).unwrap();
        assert_eq!(whole, Grant::whole());
        assert_eq!(serde_json::to_string(&whole).unwrap(), r#"{"space":true}"#);
        let some: Grant = serde_json::from_str(r#"{"projects":["Shop","Blog"]}"#).unwrap();
        assert_eq!(some, Grant::of(vec!["Shop".into(), "Blog".into()]));
        assert_eq!(
            serde_json::to_string(&some).unwrap(),
            r#"{"projects":["Shop","Blog"]}"#
        );
        let parked: Grant = serde_json::from_str(r#"{"projects":[]}"#).unwrap();
        assert!(parked.parked());
        assert_eq!(
            serde_json::to_string(&parked).unwrap(),
            r#"{"projects":[]}"#
        );
        assert_eq!(whole.words(), "the whole space");
        assert_eq!(some.words(), "projects: Shop, Blog");
        assert_eq!(parked.words(), "parked");
        let both: Grant = serde_json::from_str(r#"{"space":true,"projects":["x"]}"#).unwrap();
        assert_eq!(both, Grant::whole());
    }

    #[test]
    fn a_code_carries_its_grant_in_json_and_reaches_a_project_by_it() {
        let code: Code = serde_json::from_value(serde_json::json!({
            "id": 4, "name": "Grace Hopper", "email": "grace@example.com",
            "grant": {"projects": ["Shop"]},
        }))
        .unwrap();
        assert_eq!(code.reach(), "projects: Shop");
        assert!(code.reaches(Some("shop")));
        assert!(!code.reaches(Some("Blog")));
        assert!(!code.reaches(None));
        let printed = serde_json::to_value(&code).unwrap();
        assert_eq!(printed["grant"], serde_json::json!({"projects": ["Shop"]}));
        let whole = Code {
            grant: Some(Grant::whole()),
            ..Code::default()
        };
        assert!(whole.reaches(None));
        assert!(whole.pending() && whole.deletable().is_ok());
        let used = Code {
            id: 7,
            last_used_at: Some("2026-10-01T00:00:00Z".into()),
            ..Code::default()
        };
        assert_eq!(
            used.deletable(),
            Err("code 7 has signed in: revoke it first, p99 revoke 7".into())
        );
        let gone = Code {
            revoked_at: Some("2026-10-02T00:00:00Z".into()),
            ..used.clone()
        };
        assert!(!gone.pending() && gone.deletable().is_ok());
        assert_eq!(printed["resend"], false);
        let old: Code = serde_json::from_value(serde_json::json!({
            "id": 5, "hosts": ["a.example.com", "b.example.com"],
        }))
        .unwrap();
        assert_eq!(old.grant, None);
        assert_eq!(old.reach(), "parked");
        assert!(!old.reaches(Some("Shop")));
        assert!(serde_json::to_value(&old).unwrap().get("hosts").is_none());
        assert_eq!(serde_json::to_value(&old).unwrap()["grant"], Value::Null);
    }

    #[test]
    fn a_new_code_sends_a_grant_a_role_and_its_mail_choice_and_no_hosts_or_manager() {
        let sent = serde_json::to_value(NewCode {
            client_uid: "u".into(),
            name: "G".into(),
            email: "g@example.com".into(),
            grant: Grant::of(vec!["Shop".into()]),
            ..NewCode::default()
        })
        .unwrap();
        assert_eq!(sent["grant"], serde_json::json!({"projects": ["Shop"]}));
        assert!(sent.get("hosts").is_none());
        assert_eq!(sent["role"], "editor");
        assert!(sent.get("manager").is_none());
        assert_eq!(sent["mail"], false);
        let viewer = serde_json::to_value(NewCode {
            role: Role::Viewer,
            ..NewCode::default()
        })
        .unwrap();
        assert_eq!(viewer["role"], "viewer");
        let owner = serde_json::to_value(NewCode {
            role: Role::Owner,
            mail: true,
            ..NewCode::default()
        })
        .unwrap();
        assert_eq!(owner["role"], "owner");
        assert_eq!(owner["mail"], true);
    }

    #[test]
    fn a_page_is_its_full_address_and_its_path_comes_from_it() {
        let page = page_of_url("https://shop.example.com/checkout?step=2#pay").unwrap();
        assert_eq!(page.url, "https://shop.example.com/checkout?step=2#pay");
        assert_eq!(page.path, "/checkout");
        assert_eq!(page_of_url("http://example.com").unwrap().path, "/");
        for bad in [
            "/checkout",
            "example.com/checkout",
            "https://",
            "ftp://example.com/",
        ] {
            assert_eq!(page_of_url(bad).unwrap_err(), PAGE_NEEDS_URL, "{bad}");
        }
    }

    #[test]
    fn the_space_view_reads_the_contracts_shape() {
        let view: SpaceView = serde_json::from_value(serde_json::json!({
            "space": {"slug": "acme", "name": "Acme Co"},
            "projects": [{"name": "Kiosk", "hosts": ["license.example.com"], "open": 2, "closed": 5}],
        }))
        .unwrap();
        assert_eq!(view.space.slug, "acme");
        assert_eq!(view.projects[0].closed, 5);
        assert!(
            serde_json::to_value(&view).unwrap()["projects"][0]
                .get("hosts")
                .is_none()
        );
    }
}

pub const BACKUPS_LINE: &str = "Backups: one a day, keeping the last 7";

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Backup {
    pub date: String,
    #[serde(default, deserialize_with = "lenient")]
    pub done: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub started_at: String,
    #[serde(default)]
    pub finished_at: Option<String>,
    #[serde(default, deserialize_with = "lenient")]
    pub pages: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub rows: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub bytes: u64,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct Restoring {
    pub date: String,
    #[serde(default)]
    pub started_at: Option<String>,
    #[serde(default)]
    pub at: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Backups {
    #[serde(default, deserialize_with = "lenient")]
    pub backups: Vec<Backup>,
    #[serde(default)]
    pub restoring: Option<Restoring>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Happened {
    pub at: String,
    pub kind: String,
    #[serde(default)]
    pub who: Option<String>,
    #[serde(default)]
    pub what: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct Shared {
    pub shut: bool,
    #[serde(default)]
    pub since: Option<String>,
    #[serde(default)]
    pub sign_ins: u64,
    #[serde(default)]
    pub record: Vec<Happened>,
}

impl Backups {
    pub fn done(&self, date: &str) -> Option<&Backup> {
        self.backups.iter().find(|b| b.done && b.date == date)
    }
}

#[derive(Debug, Clone, Default, Serialize, Deserialize, PartialEq, Eq)]
pub struct RestoreStep {
    pub date: String,
    #[serde(default, deserialize_with = "lenient")]
    pub done: bool,
    #[serde(default, deserialize_with = "lenient")]
    pub table: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub tables: u64,
    #[serde(default, deserialize_with = "lenient")]
    pub rows: std::collections::BTreeMap<String, u64>,
}

#[cfg(test)]
mod card_keys {
    use super::{KINDS, current_key, item_number, kind_of_prefix, prefix, same_key};

    #[test]
    fn each_kind_has_a_three_letter_prefix_and_video_is_vid() {
        let prefixes: Vec<&str> = KINDS.iter().map(|kind| prefix(kind)).collect();
        assert_eq!(prefixes, ["BUG", "FTR", "IMP", "ASK", "TSK", "VID"]);
        for kind in KINDS {
            assert_eq!(kind_of_prefix(prefix(kind)), Some(kind));
            assert_eq!(kind_of_prefix(&prefix(kind).to_lowercase()), Some(kind));
        }
    }

    #[test]
    fn old_prefixes_name_the_same_card_and_unknown_ones_are_refused() {
        for (old, now) in [("FEAT", "FTR"), ("TASK", "TSK"), ("Q", "ASK")] {
            assert_eq!(kind_of_prefix(old), kind_of_prefix(now));
            assert_eq!(item_number(&format!("{old}-1654")), Some(1654));
            assert!(same_key(&format!("{old}-1654"), &format!("{now}-1654")));
        }
        assert_eq!(item_number("VID-12"), Some(12));
        assert_eq!(item_number("12"), Some(12));
        for raw in ["XYZ-12", "FEATURE-12", "ITEM-12", "-12", "BUG-", "BUG-0"] {
            assert_eq!(item_number(raw), None, "{raw}");
        }
        assert!(!same_key("FTR-12", "FTR-13"));
        assert!(!same_key("XYZ-12", "FTR-12"));
        assert!(same_key("TASK-9101", "TSK-9101"));
        assert!(!same_key("TASK-9101", "BUG-9101"));
        assert!(!same_key("TSK-9101", "BUG-9101"));
        assert_eq!(current_key("task-12").as_deref(), Some("TSK-12"));
        assert_eq!(current_key("feat-1").as_deref(), Some("FTR-1"));
        assert_eq!(current_key("tsk-12"), None);
        assert_eq!(current_key("q&a"), None);
        assert_eq!(current_key("task-list"), None);
        assert_eq!(current_key("FEAT-12 later"), None);
    }
}

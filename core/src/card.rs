use serde::{Deserialize, Serialize};
use serde_json::Value;

pub const MAX_PROJECT_CHARS: usize = 40;
pub const MAX_VIA_CHARS: usize = 80;
pub const DEFAULT_LIMIT: u32 = 200;
pub const MAX_LIMIT: u32 = 500;
pub const NOT_YET: &str = "this Worker has no cards yet; run p99 deploy";
pub const PROJECT_RULE: &str = "a project name has 1 to 40 characters";
pub const SINCE_RULE: &str = "--since takes a time like 2026-10-22T08:00:00Z or an age like 6h";

pub(crate) fn blank_in<'de, D: serde::Deserializer<'de>>(
    deserializer: D,
) -> Result<String, D::Error> {
    Ok(Option::<String>::deserialize(deserializer)?.unwrap_or_default())
}

pub(crate) fn blank_out<S: serde::Serializer>(
    text: &str,
    serializer: S,
) -> Result<S::Ok, S::Error> {
    if text.is_empty() {
        serializer.serialize_none()
    } else {
        serializer.serialize_str(text)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
#[serde(rename_all = "kebab-case")]
pub enum Lane {
    New,
    Planned,
    InProgress,
    #[serde(alias = "needs-you")]
    Validating,
    #[serde(alias = "stuck")]
    Releasing,
    #[cfg_attr(feature = "clap", value(alias = "landed"))]
    #[serde(alias = "landed")]
    Done,
}

impl Lane {
    pub const EVERY: [Lane; 6] = [
        Lane::New,
        Lane::Planned,
        Lane::InProgress,
        Lane::Validating,
        Lane::Releasing,
        Lane::Done,
    ];

    pub fn parse(word: &str) -> Option<Lane> {
        let word = word.trim().to_lowercase();
        if word == "landed" {
            return Some(Lane::Done);
        }
        Lane::EVERY.into_iter().find(|lane| lane.word() == word)
    }

    pub fn stored(word: &str) -> Option<Lane> {
        let word = word.trim().to_lowercase().replace(['_', ' '], "-");
        match word.as_str() {
            "inbox" | "received" => Some(Lane::New),
            "doing" | "confirmed" => Some(Lane::InProgress),
            "needs-you" => Some(Lane::Validating),
            "stuck" => Some(Lane::Releasing),
            "review" | "in-review" | "waiting" | "resolved" | "fixed" | "abandoned" | "dropped"
            | "duplicate" => Some(Lane::Done),
            other => Lane::parse(other),
        }
    }

    pub fn said(word: &str, resolution: Option<&str>) -> String {
        let Some(lane) = Lane::stored(word) else {
            return word.trim().to_owned();
        };
        let how = match resolution.unwrap_or(word) {
            "abandoned" | "dropped" => ", dropped",
            "duplicate" => ", duplicate",
            _ => "",
        };
        format!(
            "{}{}",
            lane.name(),
            if lane == Lane::Done { how } else { "" }
        )
    }

    pub fn word(self) -> &'static str {
        match self {
            Lane::New => "new",
            Lane::Planned => "planned",
            Lane::InProgress => "in-progress",
            Lane::Validating => "validating",
            Lane::Releasing => "releasing",
            Lane::Done => "done",
        }
    }

    pub fn verb(self) -> &'static str {
        match self {
            Lane::New => "TRIAGE",
            Lane::Planned => "PLAN",
            Lane::InProgress => "BUILD",
            Lane::Validating => "TEST",
            Lane::Releasing => "SHIP",
            Lane::Done => "DONE",
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Lane::New => "New",
            Lane::Planned => "Planned",
            Lane::InProgress => "In progress",
            Lane::Validating => "Validating",
            Lane::Releasing => "Releasing",
            Lane::Done => "Done",
        }
    }
}

pub fn mark_sign(mark: Option<&str>) -> &'static str {
    match mark {
        Some("check") => "✓",
        Some("cross") => "✗",
        _ => "",
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
pub enum Mark {
    Check,
    Cross,
    #[cfg_attr(feature = "clap", value(name = "none"))]
    Unmarked,
}

impl Mark {
    pub fn of(mark: Option<&str>) -> Mark {
        match mark {
            Some("check") => Mark::Check,
            Some("cross") => Mark::Cross,
            _ => Mark::Unmarked,
        }
    }

    pub fn word(self) -> Option<&'static str> {
        match self {
            Mark::Check => Some("check"),
            Mark::Cross => Some("cross"),
            Mark::Unmarked => None,
        }
    }

    pub fn keeps(wanted: &[Mark], mark: Option<&str>) -> bool {
        wanted.is_empty() || wanted.contains(&Mark::of(mark))
    }

    pub fn param(self) -> &'static str {
        self.word().unwrap_or("none")
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Hash)]
pub enum MarkFilter {
    #[default]
    All,
    Check,
    Cross,
    Unmarked,
}

impl MarkFilter {
    pub const EVERY: [MarkFilter; 4] = [
        MarkFilter::All,
        MarkFilter::Check,
        MarkFilter::Cross,
        MarkFilter::Unmarked,
    ];

    pub fn keeps(self, mark: impl Into<Mark>) -> bool {
        let mark = mark.into();
        match self {
            MarkFilter::All => true,
            MarkFilter::Check => mark == Mark::Check,
            MarkFilter::Cross => mark == Mark::Cross,
            MarkFilter::Unmarked => mark == Mark::Unmarked,
        }
    }

    pub fn next(self) -> MarkFilter {
        Self::EVERY[(self as usize + 1) % Self::EVERY.len()]
    }

    pub fn markable(lane: usize) -> bool {
        lane == Lane::Validating as usize || lane == Lane::Done as usize
    }

    pub fn sign(self) -> &'static str {
        match self {
            MarkFilter::All => "all",
            MarkFilter::Check => "✓",
            MarkFilter::Cross => "✗",
            MarkFilter::Unmarked => "–",
        }
    }
}

impl From<Option<&str>> for Mark {
    fn from(mark: Option<&str>) -> Mark {
        Mark::of(mark)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub struct MarkFilters<const N: usize> {
    pub lanes: [MarkFilter; N],
}

impl<const N: usize> Default for MarkFilters<N> {
    fn default() -> Self {
        MarkFilters {
            lanes: [MarkFilter::All; N],
        }
    }
}

impl<const N: usize> MarkFilters<N> {
    pub fn keeps(&self, lane: usize, mark: impl Into<Mark>) -> bool {
        self.lane(lane).keeps(mark)
    }

    pub fn lane(&self, lane: usize) -> MarkFilter {
        self.lanes.get(lane).copied().unwrap_or_default()
    }

    pub fn set(&mut self, lane: usize, filter: MarkFilter) {
        if let Some(at) = self.lanes.get_mut(lane) {
            *at = filter;
        }
    }

    pub fn cycle(&mut self, lane: usize) -> MarkFilter {
        let next = self.lane(lane).next();
        self.set(lane, next);
        next
    }

    pub fn narrowed(&self) -> bool {
        self.lanes.iter().any(|f| *f != MarkFilter::All)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
#[serde(rename_all = "lowercase")]
pub enum Source {
    Human,
    Agent,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Person {
    pub name: Option<String>,
    pub username: Option<String>,
    #[serde(default)]
    pub agent: bool,
    #[serde(default)]
    pub via: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct TookPart {
    pub name: Option<String>,
    pub username: Option<String>,
    #[serde(default)]
    pub agent: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub via: Option<String>,
    #[serde(default)]
    pub at: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Link {
    #[serde(rename = "ref")]
    pub reference: String,
    #[serde(default)]
    pub note: Option<String>,
    pub by: Person,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct MarkBy {
    #[serde(flatten)]
    pub person: Person,
    #[serde(default)]
    pub auto: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Card {
    pub key: String,
    pub kind: String,
    #[serde(default, deserialize_with = "blank_in", serialize_with = "blank_out")]
    pub project: String,
    pub status: Lane,
    pub label: String,
    pub lane: Option<u32>,
    pub title: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub assignee: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mark: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mark_by: Option<MarkBy>,
    pub reporter: Person,
    pub created_at: String,
    pub changed_at: String,
    pub changed_by: Option<Person>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub people: Vec<TookPart>,
    pub comments: u64,
    #[serde(default)]
    pub links: Vec<Link>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub due: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub overdue: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reason: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ask: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handling: Option<Handling>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub settled: Option<crate::turns::Talk>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub pinned: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub pinned_at: Option<String>,
}

pub const WORKING_FOR: i64 = 30 * 60;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Handling {
    pub state: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub on: Option<String>,
    #[serde(default)]
    pub at: String,
}

impl Handling {
    pub fn shown(&self, now: i64) -> Option<&Handling> {
        match self.state.as_str() {
            "waiting" => Some(self),
            "working" if rfc3339(&self.at).is_some_and(|at| now - at < WORKING_FOR) => Some(self),
            _ => None,
        }
    }

    pub fn said(&self) -> String {
        match (self.state.as_str(), &self.on) {
            ("waiting", Some(on)) => format!("waiting on @{on}"),
            ("waiting", None) => "waiting on the person".to_owned(),
            _ => "working on it".to_owned(),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardWithBody {
    #[serde(flatten)]
    pub card: Card,
    pub body: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardComment {
    pub id: i64,
    #[serde(default)]
    pub parent_id: Option<i64>,
    pub author: Person,
    pub body: String,
    pub created_at: String,
    #[serde(default)]
    pub mentions: Vec<CardMention>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub reactions: Vec<crate::wire::Reaction>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub revision: Option<i64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub to: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub voice: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_seconds: Option<u64>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub voice_file: Option<i64>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardMention {
    pub username: String,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardEvent {
    pub kind: String,
    pub detail: Value,
    pub by: Option<Person>,
    pub at: String,
}

pub fn repeats_a_comment(kind: &str, detail: &Value) -> bool {
    matches!(kind, "comment" | "ask") || kind == "attachment" && detail["comment_id"].is_i64()
}

fn events_today<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Vec<CardEvent>, D::Error> {
    let mut events = Vec::<CardEvent>::deserialize(d)?;
    for event in &mut events {
        crate::wire::detail_today(&event.kind, &mut event.detail);
    }
    Ok(events)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardList {
    pub cards: Vec<Card>,
    pub next_cursor: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CardThread {
    pub card: CardWithBody,
    pub comments: Vec<CardComment>,
    #[serde(deserialize_with = "events_today")]
    pub events: Vec<CardEvent>,
    #[serde(default)]
    pub answer_to: Option<crate::turns::AnswerTo>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub turns: Option<Vec<crate::turns::Turn>>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub talk: Option<crate::turns::Talk>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub asked: Option<crate::turns::Asked>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CardReply {
    pub card: Card,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub already: Option<bool>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub comment: Option<CardComment>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CommentReply {
    pub key: String,
    pub comment: CardComment,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LinkReply {
    pub key: String,
    pub link: Link,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Project {
    pub name: String,
    pub open: u64,
    pub done: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ProjectList {
    pub projects: Vec<Project>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NewCard {
    pub client_uid: String,
    pub project: String,
    pub title: String,
    pub body: String,
    pub kind: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub page: Option<crate::wire::PageRef>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct StatusChange {
    pub status: Lane,
    pub note: Option<String>,
    pub client_uid: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub mark: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NewLink {
    #[serde(rename = "ref")]
    pub reference: String,
    pub note: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NewComment {
    pub client_uid: String,
    pub body: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub parent: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub answers: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub voice: Option<crate::voice::Voice>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ProjectChange {
    pub project: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct CardQuery {
    pub projects: Vec<String>,
    pub statuses: Vec<Lane>,
    pub since: Option<String>,
    pub source: Option<Source>,
    pub marks: Vec<Mark>,
    pub limit: u32,
    pub cursor: Option<String>,
    pub due: bool,
}

impl Source {
    pub fn word(self) -> &'static str {
        match self {
            Source::Human => "human",
            Source::Agent => "agent",
        }
    }
}

pub fn tidy(raw: &str) -> String {
    let kept: String = raw.chars().filter(|c| !c.is_control()).collect();
    crate::wire::clean(&kept).trim().to_owned()
}

pub fn via(raw: &str) -> Option<String> {
    let text = tidy(raw);
    if text.is_empty() {
        None
    } else {
        Some(text.chars().take(MAX_VIA_CHARS).collect())
    }
}

pub fn project(raw: &str) -> Result<String, String> {
    let text = tidy(raw);
    let count = text.chars().count();
    if count == 0 || count > MAX_PROJECT_CHARS {
        return Err(PROJECT_RULE.to_owned());
    }
    Ok(text)
}

pub fn since(text: &str, now: i64) -> Result<String, String> {
    let text = text.trim();
    if let Some(at) = age(text) {
        return match now - at {
            t if t < 0 => Err(SINCE_RULE.to_owned()),
            t => Ok(iso(t)),
        };
    }
    rfc3339(text).map(iso).ok_or_else(|| SINCE_RULE.to_owned())
}

fn age(text: &str) -> Option<i64> {
    let unit = match text.chars().last()? {
        'm' => 60,
        'h' => 3600,
        'd' => 86_400,
        _ => return None,
    };
    let digits = &text[..text.len() - 1];
    if digits.is_empty() || digits.len() > 6 || !digits.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    digits.parse::<i64>().ok().map(|n| n * unit)
}

pub fn rfc3339_millis(text: &str) -> Option<i64> {
    let fraction = text
        .get(19..)
        .and_then(|rest| rest.strip_prefix('.'))
        .unwrap_or("");
    let ms = fraction
        .bytes()
        .take_while(u8::is_ascii_digit)
        .chain(std::iter::repeat(b'0'))
        .take(3)
        .fold(0, |n, digit| n * 10 + i64::from(digit - b'0'));
    Some(rfc3339(text)? * 1000 + ms)
}

pub fn rfc3339(text: &str) -> Option<i64> {
    let bytes = text.as_bytes();
    if bytes.len() < 20
        || !matches!(bytes[10], b'T' | b't')
        || bytes[13] != b':'
        || bytes[16] != b':'
    {
        return None;
    }
    let digits = |range: std::ops::Range<usize>| digits_of(text.get(range)?);
    let day = civil_day(text.get(..10)?)?;
    let (hour, minute, second) = (digits(11..13)?, digits(14..16)?, digits(17..19)?);
    if hour > 23 || minute > 59 || second > 60 {
        return None;
    }
    let mut rest = &text[19..];
    if let Some(fraction) = rest.strip_prefix('.') {
        let end = fraction
            .find(|c: char| !c.is_ascii_digit())
            .unwrap_or(fraction.len());
        if end == 0 {
            return None;
        }
        rest = &fraction[end..];
    }
    let offset = match rest {
        "Z" | "z" => 0,
        _ => {
            let sign = match rest.as_bytes().first()? {
                b'+' => 1,
                b'-' => -1,
                _ => return None,
            };
            if rest.len() != 6 || rest.as_bytes()[3] != b':' {
                return None;
            }
            let (hours, minutes) = (digits_of(rest.get(1..3)?)?, digits_of(rest.get(4..6)?)?);
            if hours > 23 || minutes > 59 {
                return None;
            }
            sign * (hours * 3600 + minutes * 60)
        }
    };
    Some(day * 86_400 + hour * 3600 + minute * 60 + second.min(59) - offset)
}

pub fn civil_day(date: &str) -> Option<i64> {
    let bytes = date.as_bytes();
    if bytes.len() != 10 || bytes[4] != b'-' || bytes[7] != b'-' {
        return None;
    }
    let (year, month, day) = (
        digits_of(&date[0..4])?,
        digits_of(&date[5..7])?,
        digits_of(&date[8..10])?,
    );
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    let month_days = match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if leap => 29,
        2 => 28,
        _ => return None,
    };
    if day < 1 || day > month_days {
        return None;
    }
    Some(days_of(year, month, day))
}

pub fn days_of(year: i64, month: i64, day: i64) -> i64 {
    let y = if month <= 2 { year - 1 } else { year };
    let era = y.div_euclid(400);
    let yoe = y - era * 400;
    let mp = (month + 9) % 12;
    let doy = (153 * mp + 2) / 5 + day - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe - 719_468
}

pub fn day_name(days: i64) -> String {
    let (year, month, day) = civil(days);
    format!("{year:04}-{month:02}-{day:02}")
}

pub fn civil(day: i64) -> (i64, i64, i64) {
    let days = day + 719_468;
    let era = days.div_euclid(146_097);
    let of_era = days - era * 146_097;
    let of_cycle = (of_era - of_era / 1460 + of_era / 36_524 - of_era / 146_096) / 365;
    let of_year = of_era - (365 * of_cycle + of_cycle / 4 - of_cycle / 100);
    let month_index = (5 * of_year + 2) / 153;
    let date = of_year - (153 * month_index + 2) / 5 + 1;
    let month = if month_index < 10 {
        month_index + 3
    } else {
        month_index - 9
    };
    (of_cycle + era * 400 + i64::from(month <= 2), month, date)
}

fn digits_of(part: &str) -> Option<i64> {
    if part.is_empty() || !part.bytes().all(|b| b.is_ascii_digit()) {
        return None;
    }
    part.parse().ok()
}

pub fn iso(seconds: i64) -> String {
    let (day, rest) = (seconds.div_euclid(86_400), seconds.rem_euclid(86_400));
    let (year, month, date) = civil(day);
    format!(
        "{year:04}-{month:02}-{date:02}T{:02}:{:02}:{:02}Z",
        rest / 3600,
        rest % 3600 / 60,
        rest % 60
    )
}

pub fn ago(stamp: &str, now: i64) -> String {
    let Some(at) = rfc3339(stamp) else {
        return "-".to_owned();
    };
    let gone = (now - at).max(0);
    match gone {
        0..60 => "now".to_owned(),
        60..3600 => format!("{}m", gone / 60),
        3600..86_400 => format!("{}h", gone / 3600),
        _ => format!("{}d", gone / 86_400),
    }
}

pub fn query(q: &CardQuery) -> String {
    let mut pairs: Vec<(&str, String)> = Vec::new();
    for name in &q.projects {
        pairs.push(("project", name.clone()));
    }
    for lane in &q.statuses {
        pairs.push(("status", lane.word().to_owned()));
    }
    if let Some(since) = &q.since {
        pairs.push(("since", since.clone()));
    }
    if let Some(source) = q.source {
        pairs.push(("source", source.word().to_owned()));
    }
    for mark in &q.marks {
        pairs.push(("mark", mark.param().to_owned()));
    }
    pairs.push(("limit", q.limit.to_string()));
    if q.due {
        pairs.push(("due", "1".to_owned()));
    }
    if let Some(cursor) = &q.cursor {
        pairs.push(("cursor", cursor.clone()));
    }
    crate::client::pairs(pairs)
}

pub fn refusal(why: String) -> String {
    let bare = match (crate::client::status_of(&why), why.rsplit_once(" (")) {
        (Some(_), Some((head, _))) => head.to_owned(),
        _ => why,
    };
    if bare == "no such route" {
        NOT_YET.to_owned()
    } else {
        bare
    }
}

pub fn who(person: &Person) -> String {
    let base = person
        .name
        .as_deref()
        .filter(|n| !n.is_empty())
        .or(person.username.as_deref())
        .unwrap_or("someone");
    if person.agent {
        format!(
            "{base} {}",
            crate::agents::known(person.via.as_deref()).said
        )
    } else {
        base.to_owned()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: i64 = 1_792_656_000;

    const CARD: &str = r#"{"key":"FTR-41","kind":"feature","project":"Catalog","status":"releasing","label":"Releasing","lane":3,
 "title":"Export keeps every audio track","assignee":"grace",
 "reporter":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},
 "created_at":"2026-10-22T08:00:00.000Z","changed_at":"2026-10-22T09:12:00.000Z",
 "changed_by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci·catalog·writer"},
 "comments":4,
 "links":[{"ref":"pci#2700","note":"Catalog export","by":{"name":"Ada Lovelace","username":"ada","agent":true,"via":"pci"},"at":"2026-10-22T08:05:00.000Z"}],
 "due":"2026-12-24"}"#;

    #[test]
    fn lane_filter_narrows_its_lane_alone_and_every_lane_cycles_all_four() {
        let mut marks = MarkFilters::<6>::default();
        let words = [Some("check"), Some("cross"), None];
        assert!(
            words
                .iter()
                .all(|&w| (0..6).all(|lane| marks.keeps(lane, w)))
        );
        marks.set(5, MarkFilter::Cross);
        marks.set(2, MarkFilter::Unmarked);
        assert_eq!(words.map(|w| marks.keeps(5, w)), [false, true, false]);
        assert_eq!(words.map(|w| marks.keeps(2, w)), [false, false, true]);
        assert_eq!(words.map(|w| marks.keeps(0, w)), [true, true, true]);
        assert!(marks.narrowed());
        for lane in 0..6 {
            marks.set(lane, MarkFilter::All);
            assert_eq!(marks.cycle(lane), MarkFilter::Check, "lane {lane}");
            assert_eq!(marks.cycle(lane), MarkFilter::Cross, "lane {lane}");
            assert_eq!(marks.cycle(lane), MarkFilter::Unmarked, "lane {lane}");
            assert_eq!(marks.cycle(lane), MarkFilter::All, "lane {lane}");
        }
        assert!(!marks.narrowed());
        assert!(marks.keeps(99, Some("check")));
    }

    #[test]
    fn the_clock_used_here_is_the_contracts_morning() {
        assert_eq!(iso(NOW), "2026-10-22T08:00:00Z");
    }

    #[test]
    fn an_age_becomes_an_absolute_time() {
        assert_eq!(since("90m", NOW).unwrap(), "2026-10-22T06:30:00Z");
        assert_eq!(since("6h", NOW).unwrap(), "2026-10-22T02:00:00Z");
        assert_eq!(since("2d", NOW).unwrap(), "2026-10-20T08:00:00Z");
        assert_eq!(since(" 1m ", NOW).unwrap(), "2026-10-22T07:59:00Z");
        assert_eq!(since("0h", NOW).unwrap(), "2026-10-22T08:00:00Z");
        assert_eq!(since("30d", NOW).unwrap(), "2026-09-22T08:00:00Z");
    }

    #[test]
    fn an_rfc_3339_time_is_normalised_to_utc() {
        assert_eq!(
            since("2026-10-22T08:00:00Z", NOW).unwrap(),
            "2026-10-22T08:00:00Z"
        );
        assert_eq!(
            since("2026-10-22T08:00:00.123Z", NOW).unwrap(),
            "2026-10-22T08:00:00Z"
        );
        assert_eq!(
            since("2026-10-22T10:30:00+02:00", NOW).unwrap(),
            "2026-10-22T08:30:00Z"
        );
        assert_eq!(
            since("2026-10-21T23:00:00-01:00", NOW).unwrap(),
            "2026-10-22T00:00:00Z"
        );
        assert_eq!(
            since("2024-02-29t00:00:00z", NOW).unwrap(),
            "2024-02-29T00:00:00Z"
        );
    }

    #[test]
    fn anything_else_is_the_contracts_since_line() {
        for bad in [
            "",
            "yesterday",
            "6",
            "h",
            "6w",
            "-6h",
            "6.5h",
            "1234567h",
            "2026-10-22",
            "2026-10-22 08:00:00Z",
            "2026-10-22T08:00:00",
            "2026-10-22T24:00:00Z",
            "2026-10-22T08:60:00Z",
            "2026-02-30T08:00:00Z",
            "2026-13-01T08:00:00Z",
            "2026-10-22T08:00:00.Z",
            "2026-10-22T08:00:00+2:00",
            "2026-10-22T08:00:00+24:00",
            "2026-10-22T08:00:00+02:0é",
            "2026-10-22T08:00:00Zjunk",
            "2026-10-22T08:0é:00Z",
        ] {
            assert_eq!(since(bad, NOW), Err(SINCE_RULE.to_owned()), "{bad}");
        }
    }

    #[test]
    fn an_age_reaching_before_1970_is_refused_with_the_since_line() {
        for bad in ["999999d", "999999h"] {
            assert_eq!(since(bad, NOW), Err(SINCE_RULE.to_owned()), "{bad}");
        }
        assert_eq!(since("6h", 21_600), Ok("1970-01-01T00:00:00Z".to_owned()));
        assert_eq!(since("6h", 21_599), Err(SINCE_RULE.to_owned()));
    }

    #[test]
    fn a_card_whose_last_change_has_no_person_reads_and_round_trips() {
        let mut raw: Value = serde_json::from_str(CARD).unwrap();
        raw["changed_by"] = Value::Null;
        let card: Card = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(card.changed_by, None);
        assert_eq!(serde_json::to_value(&card).unwrap(), raw);
        let list: CardList = serde_json::from_value(serde_json::json!({
            "cards": [raw.clone(), serde_json::from_str::<Value>(CARD).unwrap()],
            "next_cursor": null
        }))
        .unwrap();
        assert_eq!(list.cards.len(), 2);
        assert!(list.cards[1].changed_by.is_some());
    }

    #[test]
    fn ages_print_short() {
        assert_eq!(ago("2026-10-22T08:00:00.000Z", NOW), "now");
        assert_eq!(ago("2026-10-22T07:58:59Z", NOW), "1m");
        assert_eq!(ago("2026-10-22T05:00:00Z", NOW), "3h");
        assert_eq!(ago("2026-10-19T08:00:00Z", NOW), "3d");
        assert_eq!(ago("2026-10-22T09:00:00Z", NOW), "now");
        assert_eq!(ago("not a time", NOW), "-");
    }

    #[test]
    fn the_query_repeats_projects_and_statuses_and_encodes_values() {
        let q = CardQuery {
            projects: vec!["Catalog".into(), "Two words".into()],
            statuses: vec![Lane::InProgress, Lane::Releasing],
            since: Some("2026-10-22T08:00:00Z".into()),
            source: Some(Source::Agent),
            marks: vec![Mark::Check, Mark::Unmarked],
            limit: 50,
            cursor: Some("a/b".into()),
            due: false,
        };
        assert_eq!(
            query(&q),
            "?project=Catalog&project=Two%20words&status=in-progress&status=releasing&since=2026-10-22T08%3A00%3A00Z&source=agent&mark=check&mark=none&limit=50&cursor=a%2Fb"
        );
        let plain = CardQuery {
            limit: DEFAULT_LIMIT,
            ..CardQuery::default()
        };
        assert_eq!(query(&plain), "?limit=200");
    }

    #[cfg(feature = "clap")]
    #[test]
    fn lane_and_source_words_match_their_serde_and_clap_names() {
        use clap::ValueEnum;
        for lane in Lane::value_variants() {
            let json = serde_json::to_string(lane).unwrap();
            assert_eq!(json, format!("\"{}\"", lane.word()));
            assert_eq!(lane.to_possible_value().unwrap().get_name(), lane.word());
        }
        let words: Vec<&str> = Lane::value_variants().iter().map(|l| l.word()).collect();
        assert_eq!(
            words,
            [
                "new",
                "planned",
                "in-progress",
                "validating",
                "releasing",
                "done"
            ]
        );
        let names: Vec<&str> = Lane::value_variants().iter().map(|l| l.name()).collect();
        assert_eq!(
            names,
            [
                "New",
                "Planned",
                "In progress",
                "Validating",
                "Releasing",
                "Done"
            ]
        );
        assert_eq!(Lane::from_str("landed", true).unwrap(), Lane::Done);
        assert_eq!(
            serde_json::from_str::<Lane>("\"landed\"").unwrap(),
            Lane::Done
        );
        assert_eq!(
            Lane::from_str("VALIDATING", true).unwrap(),
            Lane::Validating
        );
        assert!(Lane::from_str("needs-you", true).is_err());
        assert!(Lane::from_str("stuck", true).is_err());
        assert_eq!(
            serde_json::from_str::<Lane>("\"validating\"").unwrap(),
            Lane::Validating
        );
        assert_eq!(
            serde_json::from_str::<Lane>("\"needs-you\"").unwrap(),
            Lane::Validating
        );
        assert_eq!(
            serde_json::from_str::<Lane>("\"stuck\"").unwrap(),
            Lane::Releasing
        );

        for source in Source::value_variants() {
            let json = serde_json::to_string(source).unwrap();
            assert_eq!(json, format!("\"{}\"", source.word()));
        }
    }

    #[test]
    fn a_project_name_is_cleaned_and_has_one_to_forty_characters() {
        assert_eq!(project("  Catalog ").unwrap(), "Catalog");
        assert_eq!(project("Cat\u{1}alog\u{202e}").unwrap(), "Catalog");
        assert_eq!(project(&"é".repeat(40)).unwrap().chars().count(), 40);
        for bad in ["", "   ", "\u{1}\u{2}", &"a".repeat(41)] {
            assert_eq!(project(bad), Err(PROJECT_RULE.to_owned()), "{bad:?}");
        }
    }

    #[test]
    fn a_label_is_cut_at_eighty_and_empty_is_none() {
        assert_eq!(via(" pci "), Some("pci".into()));
        assert_eq!(via(""), None);
        assert_eq!(via("\u{7}\n"), None);
        assert_eq!(via(&"x".repeat(81)).unwrap().len(), 80);
    }

    #[test]
    fn refusals_lose_the_status_and_an_old_worker_says_deploy() {
        assert_eq!(refusal("no item FTR-99 (404)".into()), "no item FTR-99");
        assert_eq!(
            refusal("only a person changes a grant (403)".into()),
            "only a person changes a grant"
        );
        assert_eq!(refusal("no such route (404)".into()), NOT_YET);
        assert_eq!(
            refusal("cannot reach http://127.0.0.1:1: refused".into()),
            "cannot reach http://127.0.0.1:1: refused"
        );
        assert_eq!(refusal("why (40x)".into()), "why (40x)");
        assert_eq!(refusal("why (4040)".into()), "why (4040)");
        assert_eq!(
            refusal("the Worker answered 500".into()),
            "the Worker answered 500"
        );
    }

    #[test]
    fn an_agent_shows_as_the_persons_name_with_a_robot() {
        let mut ada = Person {
            name: Some("Ada Lovelace".into()),
            username: Some("ada".into()),
            agent: false,
            via: None,
        };
        assert_eq!(who(&ada), "Ada Lovelace");
        ada.agent = true;
        assert_eq!(who(&ada), "Ada Lovelace ✻");
        ada.name = Some(String::new());
        assert_eq!(who(&ada), "ada ✻");
        ada.via = Some("reviewer".into());
        assert_eq!(who(&ada), "ada ✻");
        ada.via = Some("astra·cards".into());
        assert_eq!(who(&ada), "ada ⬡ Codex");
        assert_eq!(who(&Person::default()), "someone");
    }

    #[test]
    fn the_contracts_card_round_trips_unchanged() {
        let raw: Value = serde_json::from_str(CARD).unwrap();
        let card: Card = serde_json::from_value(raw.clone()).unwrap();
        assert_eq!(card.status, Lane::Releasing);
        assert_eq!(card.lane, Some(3));
        assert_eq!(
            card.changed_by.as_ref().and_then(|p| p.via.as_deref()),
            Some("pci·catalog·writer")
        );
        assert_eq!(card.links[0].reference, "pci#2700");
        assert_eq!(serde_json::to_value(&card).unwrap(), raw);
    }

    #[test]
    fn every_reply_round_trips_unchanged() {
        let person = r#"{"name":"Grace Hopper","username":"grace","agent":false,"via":null}"#;
        let comment = format!(
            r#"{{"id":7,"parent_id":null,"author":{person},"body":"why","created_at":"2026-10-22T08:10:00.000Z","mentions":[]}}"#
        );
        let mut with_body: Value = serde_json::from_str(CARD).unwrap();
        with_body["body"] = Value::from("Every track.");
        with_body["lane"] = Value::Null;
        with_body["status"] = Value::from("done");
        let shapes = [
            format!(r#"{{"cards":[{CARD}],"next_cursor":"c2"}}"#),
            r#"{"cards":[],"next_cursor":null}"#.to_owned(),
            format!(
                r#"{{"card":{with_body},"comments":[{comment}],"events":[{{"kind":"link","detail":{{"ref":"v1.2.0","note":null}},"by":{person},"at":"2026-10-22T08:11:00.000Z"}},{{"kind":"created","detail":{{}},"by":null,"at":"2026-10-22T08:00:00.000Z"}}],
                    "answer_to":{{"comment":7,"author":{person},"at":"2026-10-22T08:10:00.000Z"}},
                    "turns":[{{"id":3,"kind":"comment","comment":8,"revision":2,"from":"claude","to":"codex","state":"sent","opened_at":"2026-10-22T08:12:00.000Z","sent_at":"2026-10-22T08:12:01.000Z","taken_at":null,"ended_at":null,"answered_by":null,"unseen_at":"2026-10-22T08:42:00.000Z","mine":true}}],
                    "talk":{{"state":"talking","agent":"claude","other":"codex","turns":1,"most":8,"comment":null,"revision":null,"at":"2026-10-22T08:12:00.000Z"}}}}"#
            ),
            format!(r#"{{"card":{CARD}}}"#),
            format!(r#"{{"card":{CARD},"comment":{comment}}}"#),
            format!(r#"{{"key":"FTR-41","comment":{comment}}}"#),
            format!(
                r#"{{"key":"FTR-41","link":{{"ref":"abc123","note":null,"by":{person},"at":"2026-10-22T08:12:00.000Z"}}}}"#
            ),
            r#"{"projects":[{"name":"Paper","open":0,"done":2},{"name":"Catalog","open":3,"done":1}]}"#.to_owned(),
        ];
        fn same<T: serde::de::DeserializeOwned + Serialize>(text: &str) {
            let raw: Value = serde_json::from_str(text).unwrap();
            let typed: T = serde_json::from_value(raw.clone()).unwrap();
            assert_eq!(serde_json::to_value(&typed).unwrap(), raw, "{text}");
        }
        same::<CardList>(&shapes[0]);
        same::<CardList>(&shapes[1]);
        same::<CardThread>(&shapes[2]);
        same::<CardReply>(&shapes[3]);
        same::<CardReply>(&shapes[4]);
        same::<CommentReply>(&shapes[5]);
        same::<LinkReply>(&shapes[6]);
        same::<ProjectList>(&shapes[7]);
    }

    #[test]
    fn request_bodies_carry_the_routes_fields() {
        let status = StatusChange {
            status: Lane::InProgress,
            note: None,
            client_uid: "u".into(),
            mark: None,
        };
        assert_eq!(
            serde_json::to_value(&status).unwrap(),
            serde_json::json!({"status":"in-progress","note":null,"client_uid":"u"})
        );
        let link = NewLink {
            reference: "pci#1".into(),
            note: Some("n".into()),
        };
        assert_eq!(
            serde_json::to_value(&link).unwrap(),
            serde_json::json!({"ref":"pci#1","note":"n"})
        );
        assert_eq!(
            serde_json::to_value(ProjectChange {
                project: "Shop".into()
            })
            .unwrap(),
            serde_json::json!({"project":"Shop"})
        );
    }

    #[test]
    fn a_card_neither_reads_nor_writes_a_host() {
        let mut raw: Value = serde_json::from_str(CARD).unwrap();
        raw["host"] = "shop.example.com".into();
        let card: Card = serde_json::from_value(raw).unwrap();
        assert!(serde_json::to_value(&card).unwrap().get("host").is_none());
        let request = NewCard {
            client_uid: "u".into(),
            project: "Catalog".into(),
            title: "t".into(),
            body: String::new(),
            kind: "feature".into(),
            page: None,
        };
        assert!(
            serde_json::to_value(&request)
                .unwrap()
                .get("host")
                .is_none()
        );
    }
}

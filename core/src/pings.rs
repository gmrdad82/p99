use serde_json::Value;

use crate::card::{rfc3339, rfc3339_millis};
use crate::mailbox::{By, KEEP, Ledger, MARK, Ping, card_id, horizon};
use crate::wire::{Comment, Event, Giver, Thread, cut};

#[derive(Clone, Debug, Default)]
pub struct Me {
    pub emails: Vec<String>,
    pub usernames: Vec<String>,
}

fn same_name(a: &str, b: &str) -> bool {
    let a = a.trim().trim_start_matches('@');
    !a.is_empty() && a.eq_ignore_ascii_case(b.trim().trim_start_matches('@'))
}

impl Me {
    pub fn mail(&self, email: &str) -> bool {
        let email = email.trim();
        !email.is_empty()
            && self
                .emails
                .iter()
                .any(|m| m.trim().eq_ignore_ascii_case(email))
    }

    pub fn named(&self, username: &str) -> bool {
        self.usernames.iter().any(|u| same_name(username, u))
    }

    pub fn did(&self, person: Option<&crate::card::Person>) -> bool {
        person
            .and_then(|p| p.username.as_deref())
            .is_some_and(|u| self.named(u))
    }

    pub fn mentioned(&self, comment: &Comment) -> bool {
        comment
            .mentions
            .iter()
            .any(|m| self.mail(&m.email) || self.named(&m.username))
    }

    pub fn replied_to(&self, comment: &Comment, thread: &Thread) -> bool {
        comment.parent_id.is_some_and(|parent| {
            thread
                .comments
                .iter()
                .any(|c| c.id == parent && self.mail(&c.author.email))
        })
    }

    pub fn acted(&self, event: &Event) -> bool {
        self.is(&Who::of_event(event))
    }

    fn is(&self, who: &Who) -> bool {
        self.mail(&who.email) || who.username.as_deref().is_some_and(|u| self.named(u))
    }
}

pub fn someone(name: Option<&str>, username: Option<&str>) -> String {
    [name, username]
        .into_iter()
        .flatten()
        .map(str::trim)
        .find(|n| !n.is_empty())
        .unwrap_or("Someone")
        .to_owned()
}

pub fn actor(event: &Event) -> String {
    Who::of_event(event).shown()
}

pub fn author(comment: &Comment) -> String {
    let mail = comment.author.email.split('@').next();
    someone(Some(comment.author.name.as_str()), mail)
}

#[derive(Clone, Debug, Default)]
struct Who {
    email: String,
    name: Option<String>,
    username: Option<String>,
    agent: Option<String>,
}

impl Who {
    fn of_event(event: &Event) -> Who {
        let by = event.by.as_ref();
        Who {
            email: event.actor.clone().unwrap_or_default(),
            name: event
                .actor_name
                .clone()
                .or_else(|| by.and_then(|p| p.name.clone())),
            username: by.and_then(|p| p.username.clone()),
            agent: None,
        }
    }

    fn of_comment(comment: &Comment) -> Who {
        let name = comment.author.name.trim();
        Who {
            email: comment.author.email.clone(),
            name: (!name.is_empty()).then(|| name.to_owned()),
            username: comment.author.username.clone(),
            agent: None,
        }
    }

    fn of_giver(giver: &Giver) -> Who {
        Who {
            email: giver.email.clone(),
            name: giver.name.clone(),
            username: giver.username.clone(),
            agent: giver
                .agent
                .then(|| crate::agents::known(giver.via.as_deref()).said),
        }
    }

    fn of_value(value: &Value) -> Who {
        let text = |field: &str| {
            value
                .get(field)
                .and_then(Value::as_str)
                .map(str::trim)
                .filter(|t| !t.is_empty())
                .map(str::to_owned)
        };
        Who {
            email: text("email").unwrap_or_default(),
            name: text("name"),
            username: text("username"),
            agent: None,
        }
    }

    fn named(&self, username: &str) -> bool {
        self.username
            .as_deref()
            .is_some_and(|u| same_name(u, username))
    }

    fn same(&self, other: &Who) -> bool {
        other.username.as_deref().is_some_and(|u| self.named(u))
            || (!other.email.is_empty() && self.email.eq_ignore_ascii_case(&other.email))
    }

    fn shown(&self) -> String {
        let name = someone(self.name.as_deref(), self.username.as_deref());
        match &self.agent {
            Some(sign) => format!("{name} {sign}"),
            None => name,
        }
    }

    fn by(&self) -> By {
        By {
            name: self.name.clone(),
            username: self.username.clone(),
        }
    }
}

fn word(value: &Value, field: &str) -> Option<String> {
    value
        .get(field)
        .and_then(|v| v.get("username").or(Some(v)))
        .and_then(Value::as_str)
        .map(str::to_owned)
}

struct Hand {
    at: i64,
    to: Option<String>,
    by: Who,
}

struct Roles {
    hands: Vec<Hand>,
}

impl Roles {
    fn of(thread: &Thread) -> Roles {
        let hands = thread
            .events
            .iter()
            .filter(|e| e.kind == "assignee")
            .filter_map(|e| {
                Some(Hand {
                    at: rfc3339_millis(&e.at)?,
                    to: word(&e.detail, "to"),
                    by: Who::of_event(e),
                })
            })
            .collect();
        Roles { hands }
    }

    fn handed_back(&self, at: i64, by: &Who, me: &Me) -> bool {
        self.hands
            .iter()
            .any(|h| h.at == at && h.by.same(by) && h.to.as_deref().is_some_and(|to| me.named(to)))
    }
}

const ALWAYS: i64 = i64::MIN;

fn names_me(text: &str, me: &Me) -> bool {
    text.split(|c: char| !(c.is_alphanumeric() || matches!(c, '@' | '.' | '_' | '-')))
        .filter_map(|word| word.strip_prefix('@'))
        .any(|name| me.named(name.trim_end_matches('.')))
}

fn his_since(thread: &Thread, me: &Me) -> Option<i64> {
    let mut from: Vec<i64> = Vec::new();
    let reporter = Who::of_value(&thread.issue.reporter);
    let filed = thread
        .events
        .iter()
        .find(|e| e.kind == "created")
        .map(Who::of_event)
        .unwrap_or(reporter);
    if me.is(&filed) || names_me(&thread.issue.body, me) {
        from.push(ALWAYS);
    }
    let handed: Vec<&Event> = thread
        .events
        .iter()
        .filter(|e| e.kind == "assignee" && word(&e.detail, "to").is_some_and(|to| me.named(&to)))
        .collect();
    if thread
        .issue
        .assignee
        .as_ref()
        .is_some_and(|a| me.named(&a.username))
    {
        from.push(
            handed
                .last()
                .and_then(|e| rfc3339_millis(&e.at))
                .unwrap_or(ALWAYS),
        );
    }
    from.extend(
        thread
            .events
            .iter()
            .filter(|e| e.kind == "label" && !by_itself(e) && me.acted(e))
            .filter_map(|e| rfc3339_millis(&e.at)),
    );
    from.extend(
        thread
            .comments
            .iter()
            .filter(|c| c.to.is_none())
            .filter(|c| me.is(&Who::of_comment(c)) || me.mentioned(c))
            .filter_map(|c| rfc3339_millis(&c.created_at)),
    );
    from.into_iter().min()
}

struct Card<'a> {
    space: &'a str,
    project: Option<&'a str>,
    key: &'a str,
}

impl Card<'_> {
    fn ping(&self, kind: &str, by: By, line: String) -> Ping {
        Ping::new(self.space, self.project, self.key, kind, by, line)
    }
}

pub fn thread(space: &str, ledger: &mut Ledger, thread: &Thread, me: &Me, now: i64) -> Vec<Ping> {
    let card = Card {
        space,
        project: thread.issue.project.as_deref(),
        key: &thread.issue.key,
    };
    let mut comments: Vec<&Comment> = thread
        .comments
        .iter()
        .filter(|comment| comment.to.is_none())
        .collect();
    comments.sort_by_key(|c| c.id);
    let mut out = said_to_me(&card, ledger, thread, &comments, me, now);
    out.extend(verdict(&card, ledger, thread, &comments, me, now));
    out
}

fn said_to_me(
    card: &Card,
    ledger: &mut Ledger,
    thread: &Thread,
    comments: &[&Comment],
    me: &Me,
    now: i64,
) -> Vec<Ping> {
    let floor = ledger.born.max(now - KEEP);
    let mut out = Vec::new();
    for comment in comments {
        if me.mail(&comment.author.email)
            || ledger.told.contains(&comment.id)
            || !rfc3339(&comment.created_at).is_some_and(|at| at >= floor)
        {
            continue;
        }
        let (did, kind) = if me.mentioned(comment) {
            ("mentioned you", "mention")
        } else if me.replied_to(comment, thread) {
            ("replied to you", "reply")
        } else {
            continue;
        };
        ledger.told.insert(comment.id);
        out.push(Ping {
            reason: kind.to_owned(),
            ..card.ping(
                kind,
                Who::of_comment(comment).by(),
                format!("{} {did} on {}", author(comment), card.key),
            )
        });
    }
    out
}

struct Act {
    at: i64,
    ping: Ping,
}

const NOTE_GAP: i64 = 2_000;
const NOTE_ROOM: usize = 200;

fn by_itself(event: &Event) -> bool {
    event.detail.get("auto").and_then(Value::as_bool) == Some(true)
}

pub fn mark_of(event: &Event) -> Option<&'static str> {
    let detail = &event.detail;
    if event.kind != MARK || by_itself(event) {
        return None;
    }
    match word(detail, "to").as_deref() {
        Some("check") => Some("check"),
        Some("cross") => Some("cross"),
        None if word(detail, "from").is_some() => Some("cleared"),
        _ => None,
    }
}

pub fn assigned_me(event: &Event, me: &Me) -> bool {
    event.kind == "assignee"
        && word(&event.detail, "to").is_some_and(|to| me.named(&to))
        && !me.acted(event)
}

pub fn mark_did(mark: &str) -> String {
    if mark == "cleared" {
        "cleared the mark".to_owned()
    } else {
        let sign = match mark {
            "check" => "✓",
            "cross" => "✗",
            other => other,
        };
        format!("set {sign}")
    }
}

pub fn note_of<'a, C>(comments: C, event: &Event) -> Option<&'a Comment>
where
    C: IntoIterator<Item = &'a Comment>,
{
    let at = rfc3339_millis(&event.at)?;
    let who = Who::of_event(event);
    comments
        .into_iter()
        .filter(|c| Who::of_comment(c).same(&who))
        .filter_map(|c| Some((c, (rfc3339_millis(&c.created_at)? - at).abs())))
        .filter(|(_, gap)| *gap <= NOTE_GAP)
        .min_by_key(|(_, gap)| *gap)
        .map(|(c, _)| c)
}

fn mark_ping(
    card: &Card,
    thread: &Thread,
    event: &Event,
    mark: &str,
    note: Option<&Comment>,
) -> Ping {
    let who = Who::of_event(event);
    let title = cut(&thread.issue.title, NOTE_ROOM);
    let note = note
        .map(|c| cut(&c.said(), NOTE_ROOM))
        .filter(|n| !n.is_empty());
    let mut line = format!(
        "{} {} on {} ({title})",
        who.shown(),
        mark_did(mark),
        card.key
    );
    if let Some(note) = &note {
        line.push_str(&format!(", saying: {note}"));
    }
    Ping {
        title: Some(title),
        mark: Some(mark.to_owned()),
        note,
        ..card.ping(MARK, who.by(), line)
    }
}

pub const OWNER_ANSWER: &str = "owner-answer";
pub const ASKED: &str = "ask";

fn own_act(card: &Card, thread: &Thread, event: &Event, who: &Who) -> Option<Ping> {
    let key = card.key;
    let title = cut(&thread.issue.title, NOTE_ROOM);
    match event.kind.as_str() {
        "answer" if !event.agent && !told_by_turn(thread, event) => {
            let go = event.detail.get("go").and_then(Value::as_bool)?;
            let word = if go { "go" } else { "no" };
            let note = word_of(&event.detail, "note").map(|n| cut(&n, NOTE_ROOM));
            let mut line = format!("{} answered {word} on {key} ({title})", who.shown());
            if let Some(note) = &note {
                line.push_str(&format!(", saying: {note}"));
            }
            Some(Ping {
                reason: OWNER_ANSWER.to_owned(),
                title: Some(title),
                note,
                ..card.ping(word, who.by(), line)
            })
        }
        "ask" if event.agent => Some(Ping {
            reason: ASKED.to_owned(),
            title: Some(title.clone()),
            ..card.ping(
                ASKED,
                who.by(),
                format!("Your reader waits on your answer on {key} ({title})"),
            )
        }),
        _ => None,
    }
}

fn told_by_turn(thread: &Thread, event: &Event) -> bool {
    thread.turns.iter().flatten().any(|turn| {
        turn.mine && matches!(turn.kind.as_str(), "go" | "no") && turn.opened_at == event.at
    })
}

fn word_of(value: &Value, field: &str) -> Option<String> {
    value
        .get(field)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .map(str::to_owned)
}

fn verdict(
    card: &Card,
    ledger: &mut Ledger,
    thread: &Thread,
    comments: &[&Comment],
    me: &Me,
    now: i64,
) -> Vec<Ping> {
    let key = card.key;
    let start = horizon(ledger.heard_from, now);
    let id = card_id(key);
    let mark = ledger.heard.get(&id).copied().unwrap_or(start).max(start);
    let roles = Roles::of(thread);
    let since = his_since(thread, me);
    let his = |at: i64| since.is_some_and(|since| at > since);
    let mut acts = Vec::new();
    let mut notes = Vec::new();
    let mut high = mark;
    let mut fresh = |at: &str| {
        let at = rfc3339_millis(at)?;
        high = high.max(at);
        (at > mark).then_some(at)
    };
    let act = |at: i64, kind: &str, reason: &str, who: &Who, line: String| Act {
        at,
        ping: Ping {
            reason: reason.to_owned(),
            ..card.ping(kind, who.by(), format!("{} {line}", who.shown()))
        },
    };
    let mut assigned_at = None;
    for event in &thread.events {
        let Some(at) = fresh(&event.at) else { continue };
        let who = Who::of_event(event);
        if me.is(&who) {
            if let Some(own) = own_act(card, thread, event, &who) {
                acts.push(Act { at, ping: own });
            }
            continue;
        }
        match event.kind.as_str() {
            "created" if since.is_none_or(|since| since > at) || since == Some(ALWAYS) => {
                let to_me = thread
                    .issue
                    .assignee
                    .as_ref()
                    .is_some_and(|a| me.named(&a.username));
                let title = cut(&thread.issue.title, NOTE_ROOM);
                if names_me(&thread.issue.body, me) {
                    acts.push(act(
                        at,
                        "filed",
                        "mention",
                        &who,
                        format!("filed {key} ({title}) and mentioned you"),
                    ));
                } else if to_me && !thread.events.iter().any(|e| assigned_me(e, me)) {
                    assigned_at = Some(at);
                    acts.push(act(
                        at,
                        "assigned",
                        "assigned",
                        &who,
                        format!("filed {key} ({title}) for you"),
                    ));
                }
            }
            MARK if his(at) => {
                if let Some(set) = mark_of(event) {
                    let note = note_of(comments.iter().copied(), event);
                    notes.extend(note.map(|c| c.id));
                    acts.push(Act {
                        at,
                        ping: Ping {
                            reason: "your-card".to_owned(),
                            ..mark_ping(card, thread, event, set, note)
                        },
                    });
                }
            }
            "assignee" => {
                if assigned_me(event, me) && assigned_at != Some(at) {
                    acts.push(act(
                        at,
                        "assigned",
                        "assigned",
                        &who,
                        format!("assigned you {key}"),
                    ));
                } else if his(at) {
                    let side = |end: &str| {
                        word(&event.detail, end)
                            .map_or_else(|| "no one".to_owned(), |name| format!("@{name}"))
                    };
                    let line = format!("moved {key} from {} to {}", side("from"), side("to"));
                    acts.push(act(
                        at,
                        "reassigned",
                        "your-card",
                        &who,
                        line.replacen("moved", "reassigned", 1),
                    ));
                }
            }
            "label" if his(at) && !by_itself(event) && !roles.handed_back(at, &who, me) => {
                let side =
                    |end: &str| word(&event.detail, end).unwrap_or_else(|| "no lane".to_owned());
                let line = format!("moved {key} from {} to {}", side("from"), side("to"));
                acts.push(act(at, "moved", "your-card", &who, line));
            }
            "attachment" if his(at) => {
                let name =
                    word(&event.detail, "name").map_or_else(String::new, |name| format!(" {name}"));
                acts.push(act(
                    at,
                    "attached",
                    "your-card",
                    &who,
                    format!("attached{name} to {key}"),
                ));
            }
            "title" | "body" | "due" if his(at) => {
                let what = match event.kind.as_str() {
                    "title" => "the title",
                    "body" => "the details",
                    _ => "the due day",
                };
                acts.push(act(
                    at,
                    "edited",
                    "your-card",
                    &who,
                    format!("changed {what} of {key}"),
                ));
            }
            _ => {}
        }
    }
    for comment in comments {
        let said = Who::of_comment(comment);
        if let Some(at) = fresh(&comment.created_at)
            && his(at)
            && !me.is(&said)
            && !ledger.told.contains(&comment.id)
            && !notes.contains(&comment.id)
        {
            let excerpt = cut(&comment.said(), NOTE_ROOM);
            let mut done = act(
                at,
                "commented",
                "your-card",
                &said,
                format!("commented on {key}: {excerpt}"),
            );
            done.ping.note = Some(excerpt).filter(|n| !n.is_empty());
            acts.push(done);
        }
        if !me.is(&said) {
            continue;
        }
        for reaction in &comment.reactions {
            for giver in &reaction.by {
                let Some(at) = fresh(&giver.at) else { continue };
                let who = Who::of_giver(giver);
                if !me.is(&who) {
                    let line = format!("reacted {} to your comment on {key}", reaction.emoji);
                    acts.push(act(at, "reacted", "reaction", &who, line));
                }
            }
        }
    }
    if high > start {
        ledger.heard.insert(id, high);
    }
    acts.sort_by_key(|act| act.at);
    acts.into_iter().map(|act| act.ping).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::mailbox::{Claim, Mailbox};
    use crate::wire::{Author, Giver, Reaction};
    use serde_json::json;

    const START: i64 = 1_796_000_000;

    fn at(seconds: i64) -> String {
        crate::card::iso(START + seconds)
    }

    fn ada() -> Me {
        Me {
            emails: vec!["ada@example.com".to_owned()],
            usernames: vec!["ada.lovelace".to_owned()],
        }
    }

    fn person(who: &str) -> (&'static str, &'static str, &'static str) {
        match who {
            "ada" | "ada-agent" => ("ada@example.com", "Ada Lovelace", "ada.lovelace"),
            "mary" => ("mary@example.com", "Mary Jackson", "mary.jackson"),
            _ => ("grace@example.com", "Grace Hopper", "grace.hopper"),
        }
    }

    fn event(kind: &str, who: &str, seconds: i64, detail: Value) -> Event {
        let (email, name, username) = person(who);
        let agent = who == "ada-agent";
        serde_json::from_value(json!({
            "actor": email, "actor_name": name, "agent": agent, "kind": kind,
            "detail": detail, "at": at(seconds),
            "by": {"name": name, "username": username, "agent": agent},
        }))
        .unwrap()
    }

    fn comment(id: i64, who: &str, seconds: i64) -> Comment {
        let (email, name, username) = person(who);
        Comment {
            id,
            author: Author {
                email: email.to_owned(),
                name: name.to_owned(),
                username: Some(username.to_owned()),
                ..Author::default()
            },
            body: "Words nobody copies into a ping".to_owned(),
            created_at: at(seconds),
            ..Comment::default()
        }
    }

    fn thumb(mut said: Comment, who: &str, seconds: i64) -> Comment {
        let (email, name, username) = person(who);
        said.reactions.push(Reaction {
            emoji: "👍".to_owned(),
            count: 1,
            mine: false,
            by: vec![Giver {
                email: email.to_owned(),
                name: Some(name.to_owned()),
                username: Some(username.to_owned()),
                at: at(seconds),
                ..Giver::default()
            }],
        });
        said
    }

    fn card(
        key: &str,
        reporter: &str,
        assignee: &str,
        events: Vec<Event>,
        comments: Vec<Comment>,
    ) -> Thread {
        let (email, name, _) = person(reporter);
        serde_json::from_value(json!({
            "issue": {
                "id": 1, "key": key, "kind": "task", "title": format!("Title of {key}"),
                "project": "Payroll", "created_at": at(-100), "updated_at": at(-100),
                "reporter": {"email": email, "name": name},
                "assignee": {"username": person(assignee).2},
            },
            "comments": comments.iter().map(|c| serde_json::to_value(c).unwrap()).collect::<Vec<_>>(),
            "events": events.iter().map(|e| serde_json::to_value(e).unwrap()).collect::<Vec<_>>(),
        }))
        .unwrap()
    }

    fn handed(key: &str, events: Vec<Event>, comments: Vec<Comment>) -> Thread {
        let mut all = vec![
            event("created", "ada", -100, json!({"kind": "task"})),
            event(
                "assignee",
                "ada",
                -90,
                json!({"from": {"username": "ada.lovelace"}, "to": {"username": "grace.hopper"}}),
            ),
            event(
                "label",
                "ada",
                -90,
                json!({"from": "In progress", "to": "Validating"}),
            ),
        ];
        all.extend(events);
        card(key, "ada", "grace", all, comments)
    }

    struct Rig {
        root: std::path::PathBuf,
        ledger: Ledger,
    }

    impl Rig {
        fn new(name: &str) -> Rig {
            let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("tmp")
                .join(format!("p99-pings-{name}-{}", std::process::id()));
            let _ = std::fs::remove_dir_all(&root);
            let mailbox = Mailbox::at(root.clone());
            for (session, space, project) in [
                ("everything", None, None),
                ("payroll", Some("initech"), Some("Payroll")),
            ] {
                mailbox
                    .set_claim(&Claim {
                        session: Some(session.to_owned()),
                        space: space.map(str::to_owned),
                        project: project.map(str::to_owned),
                        ..Claim::default()
                    })
                    .unwrap();
            }
            Rig {
                root,
                ledger: {
                    let mut ledger = Ledger::new(START);
                    ledger.settle(START);
                    ledger
                },
            }
        }

        fn hear(&mut self, said: &Thread, seconds: i64) -> Vec<(String, String, String, String)> {
            let mailbox = Mailbox::at(self.root.clone());
            let pings = thread("initech", &mut self.ledger, said, &ada(), START + seconds);
            let posted: Vec<&Ping> = pings.iter().collect();
            mailbox.post(&posted, START + seconds).unwrap();
            assert!(
                mailbox.take("everything", None).unwrap().is_empty(),
                "the narrowest claim takes every ping"
            );
            let taken = mailbox.take("payroll", None).unwrap();
            mailbox.ack_all("payroll").unwrap();
            let mut taken: Vec<_> = taken
                .into_iter()
                .map(|p| (p.key, p.kind, p.by.username.unwrap_or_default(), p.line))
                .collect();
            taken.sort();
            taken
        }
    }

    impl Drop for Rig {
        fn drop(&mut self) {
            let _ = std::fs::remove_dir_all(&self.root);
        }
    }

    fn got(key: &str, kind: &str, by: &str, line: &str) -> (String, String, String, String) {
        (key.into(), kind.into(), by.into(), line.into())
    }

    fn plain(
        key: &str,
        reporter: &str,
        assignee: Option<&str>,
        body: &str,
        events: Vec<Event>,
        comments: Vec<Comment>,
    ) -> Thread {
        let mut said = card(key, reporter, "grace", events, comments);
        said.issue.assignee =
            assignee.map(|who| serde_json::from_value(json!({"username": person(who).2})).unwrap());
        said.issue.body = body.to_owned();
        said
    }

    fn reasons(rig: &mut Rig, said: &Thread, seconds: i64) -> Vec<(String, String)> {
        let mailbox = Mailbox::at(rig.root.clone());
        let pings = thread("initech", &mut rig.ledger, said, &ada(), START + seconds);
        let posted: Vec<&Ping> = pings.iter().collect();
        mailbox.post(&posted, START + seconds).unwrap();
        let taken = mailbox.take("payroll", None).unwrap();
        mailbox.ack_all("payroll").unwrap();
        let mut got: Vec<(String, String)> =
            taken.into_iter().map(|p| (p.kind, p.reason)).collect();
        got.sort();
        got
    }

    fn of(pairs: &[(&str, &str)]) -> Vec<(String, String)> {
        let mut want: Vec<(String, String)> = pairs
            .iter()
            .map(|(k, r)| ((*k).to_owned(), (*r).to_owned()))
            .collect();
        want.sort();
        want
    }

    #[test]
    fn the_reader_hears_what_others_do_on_his_cards_or_that_brings_him_in_and_nothing_else() {
        let mut rig = Rig::new("rule");
        let created = |who: &str| event("created", who, 1, json!({"kind": "task"}));

        let hers = plain(
            "TSK-1",
            "grace",
            Some("grace"),
            "",
            vec![created("grace")],
            vec![comment(1, "grace", 2)],
        );
        assert!(
            reasons(&mut rig, &hers, 5).is_empty(),
            "a colleague on her own card"
        );
        let theirs = plain(
            "TSK-2",
            "grace",
            Some("mary"),
            "",
            vec![created("grace")],
            vec![comment(2, "grace", 2), comment(3, "mary", 3)],
        );
        assert!(
            reasons(&mut rig, &theirs, 5).is_empty(),
            "two colleagues on theirs"
        );

        let mine = plain(
            "TSK-3",
            "ada",
            Some("grace"),
            "",
            vec![
                created("ada"),
                event("mark", "grace", 10, json!({"from": null, "to": "check"})),
                event("title", "grace", 11, json!({"from": "a", "to": "b"})),
            ],
            vec![comment(4, "grace", 14)],
        );
        assert_eq!(
            reasons(&mut rig, &mine, 15),
            of(&[
                ("mark", "your-card"),
                ("edited", "your-card"),
                ("commented", "your-card")
            ]),
            "everything on a card he filed"
        );
        let assigned = plain(
            "TSK-4",
            "grace",
            Some("ada"),
            "",
            vec![
                created("grace"),
                assign("grace", 20, None, "ada"),
                event("mark", "mary", 21, json!({"from": null, "to": "cross"})),
            ],
            Vec::new(),
        );
        assert_eq!(
            reasons(&mut rig, &assigned, 25),
            of(&[("assigned", "assigned"), ("mark", "your-card")]),
            "a card assigned to him, then a cross on it"
        );

        let mut asked = comment(5, "mary", 30);
        asked.mentions = serde_json::from_value(
            json!([{"email": "ada@example.com", "username": "ada.lovelace"}]),
        )
        .unwrap();
        let mentioned = plain(
            "TSK-5",
            "mary",
            Some("mary"),
            "",
            vec![created("mary")],
            vec![asked],
        );
        assert_eq!(
            reasons(&mut rig, &mentioned, 35),
            of(&[("mention", "mention")])
        );

        let mut answer = comment(7, "grace", 41);
        answer.parent_id = Some(6);
        let replied = plain(
            "TSK-6",
            "grace",
            Some("grace"),
            "",
            vec![created("grace")],
            vec![thumb(comment(6, "ada", 40), "grace", 42), answer],
        );
        assert_eq!(
            reasons(&mut rig, &replied, 45),
            of(&[("reply", "reply"), ("reacted", "reaction")]),
            "a reply to and a reaction on his comment, and no second ping for the reply"
        );

        let open = plain(
            "ASK-7",
            "grace",
            None,
            "Who knows the deploy key?",
            vec![event("created", "grace", 50, json!({"kind": "ask"}))],
            Vec::new(),
        );
        assert!(
            reasons(&mut rig, &open, 55).is_empty(),
            "a new card nobody owns is silent"
        );
        let handed = plain(
            "ASK-7",
            "grace",
            Some("ada"),
            "Who knows the deploy key?",
            vec![
                event("created", "grace", 50, json!({"kind": "ask"})),
                assign("grace", 56, None, "ada"),
            ],
            Vec::new(),
        );
        assert_eq!(
            reasons(&mut rig, &handed, 57),
            of(&[("assigned", "assigned")]),
            "assigned to him later, it pings then"
        );
        let given = plain(
            "TSK-8",
            "grace",
            Some("mary"),
            "",
            vec![event("created", "grace", 50, json!({"kind": "task"}))],
            Vec::new(),
        );
        assert!(
            reasons(&mut rig, &given, 55).is_empty(),
            "a new card for someone else"
        );
        let for_him = plain(
            "TSK-9",
            "grace",
            Some("ada"),
            "",
            vec![event("created", "grace", 50, json!({"kind": "task"}))],
            Vec::new(),
        );
        assert_eq!(
            reasons(&mut rig, &for_him, 55),
            of(&[("assigned", "assigned")])
        );

        let own = plain(
            "TSK-3",
            "ada",
            Some("grace"),
            "",
            vec![
                created("ada"),
                event(
                    "label",
                    "ada-agent",
                    60,
                    json!({"from": "New", "to": "Planned"}),
                ),
            ],
            vec![comment(8, "ada-agent", 61)],
        );
        assert!(
            reasons(&mut rig, &own, 65).is_empty(),
            "his own and his agent's"
        );
    }

    #[test]
    fn a_card_that_left_new_by_itself_pings_nobody_and_becomes_nobodys() {
        let mut rig = Rig::new("left-new");
        let created = |who: &str| event("created", who, 1, json!({"kind": "task"}));
        let left = |who: &str, detail: Value| event("label", who, 60, detail);
        let itself = || json!({"from": "New", "to": "Planned", "auto": true});
        let his = plain(
            "TSK-3",
            "ada",
            None,
            "",
            vec![created("ada"), left("grace", itself())],
            Vec::new(),
        );
        assert!(reasons(&mut rig, &his, 65).is_empty());
        let hers = |key: &str, detail: Value| {
            plain(
                key,
                "grace",
                None,
                "",
                vec![created("grace"), left("ada-agent", detail)],
                vec![comment(9, "grace", 70)],
            )
        };
        assert!(reasons(&mut rig, &hers("TSK-4", itself()), 75).is_empty());
        let by_hand = json!({"from": "New", "to": "Planned"});
        assert_eq!(reasons(&mut rig, &hers("TSK-5", by_hand), 75).len(), 1);
    }

    #[test]
    fn what_one_agent_says_to_another_pings_no_person_and_a_go_told_as_a_turn_pings_no_reader() {
        let said = |to: Option<&str>| Comment {
            to: to.map(str::to_owned),
            parent_id: Some(1),
            mentions: vec![crate::wire::Mention {
                username: "ada.lovelace".to_owned(),
                ..crate::wire::Mention::default()
            }],
            ..comment(2, "grace", 20)
        };
        let pings = |thread: &Thread| {
            let mut ledger = Ledger::new(START);
            ledger.settle(START);
            super::thread("acme", &mut ledger, thread, &ada(), START + 60)
        };
        let of = |second: Comment| handed("TSK-7", vec![], vec![comment(1, "ada", 10), second]);
        assert_eq!(pings(&of(said(None))).len(), 1);
        assert!(pings(&of(said(Some("codex")))).is_empty());

        let go = event("answer", "ada", 30, json!({"go": true, "note": null}));
        let mut answered = handed("TSK-7", vec![go], vec![]);
        assert_eq!(pings(&answered)[0].reason, OWNER_ANSWER);
        answered.turns = Some(vec![crate::turns::Turn {
            kind: "go".to_owned(),
            opened_at: at(30),
            mine: true,
            ..crate::turns::Turn::default()
        }]);
        assert!(pings(&answered).is_empty());
    }

    #[test]
    fn a_reaction_an_agent_gave_names_the_person_with_the_agents_sign() {
        let mut giver = Giver {
            name: Some("Grace Hopper".to_owned()),
            ..Giver::default()
        };
        assert_eq!(Who::of_giver(&giver).shown(), "Grace Hopper");
        giver.agent = true;
        assert_eq!(Who::of_giver(&giver).shown(), "Grace Hopper ✻");
        giver.via = Some("codex".to_owned());
        assert_eq!(Who::of_giver(&giver).shown(), "Grace Hopper ⬡ Codex");
    }

    fn agent_says(id: i64, seconds: i64) -> Comment {
        let mut said = comment(id, "ada", seconds);
        said.author.agent = true;
        said
    }

    fn heard_now(rig: &mut Rig, said: &Thread, seconds: i64) -> Vec<(String, String)> {
        let mut got: Vec<(String, String)> =
            thread("initech", &mut rig.ledger, said, &ada(), START + seconds)
                .into_iter()
                .map(|p| (p.kind, p.reason))
                .collect();
        got.sort();
        got
    }

    #[test]
    fn the_reader_answers_a_question_itself_and_asks_the_person_before_a_fix() {
        let mut rig = Rig::new("asks");
        let created = event("created", "ada", 1, json!({"kind": "task"}));
        let question = comment(1, "grace", 10);
        let mine = |events: Vec<Event>, comments: Vec<Comment>| {
            let mut all = vec![created.clone()];
            all.extend(events);
            plain("TSK-9", "ada", Some("ada"), "", all, comments)
        };
        assert_eq!(
            heard_now(&mut rig, &mine(vec![], vec![question.clone()]), 11),
            of(&[("commented", "your-card")]),
            "a colleague's question on his card pings the reader"
        );
        assert!(
            heard_now(
                &mut rig,
                &mine(vec![], vec![question.clone(), agent_says(2, 12)]),
                13
            )
            .is_empty(),
            "the reader's own agent-marked reply pings nobody, and no ask is filed"
        );

        let data = comment(5, "grace", 14);
        let needs_data = mine(
            vec![event("ask", "ada-agent", 16, json!({}))],
            vec![question.clone(), agent_says(2, 12), data, agent_says(6, 15)],
        );
        assert_eq!(
            heard_now(&mut rig, &needs_data, 17),
            of(&[("commented", "your-card"), (ASKED, ASKED)]),
            "a question that needs another project or data gets the will-get-back line and an ask"
        );

        let fix = comment(3, "grace", 20);
        let thread_of = |events: Vec<Event>| {
            mine(
                events,
                vec![
                    question.clone(),
                    agent_says(2, 12),
                    fix.clone(),
                    agent_says(4, 21),
                ],
            )
        };
        assert_eq!(
            heard_now(&mut rig, &thread_of(vec![]), 21),
            of(&[("commented", "your-card")]),
            "a request for a fix pings the reader; its seen reply doesn't"
        );
        let asked = event("ask", "ada-agent", 22, json!({}));
        assert_eq!(
            heard_now(&mut rig, &thread_of(vec![asked.clone()]), 23),
            of(&[(ASKED, ASKED)]),
            "the reader's ask is a notice for the person, never a ping the reader takes"
        );
        let go = event("answer", "ada", 30, json!({"go": true, "note": "CSV only"}));
        let heard = thread(
            "initech",
            &mut rig.ledger,
            &thread_of(vec![asked.clone(), go]),
            &ada(),
            START + 31,
        );
        assert_eq!(heard.len(), 1, "{heard:?}");
        assert_eq!(
            (heard[0].kind.as_str(), heard[0].reason.as_str()),
            ("go", OWNER_ANSWER)
        );
        assert_eq!(heard[0].note.as_deref(), Some("CSV only"));
        let no = event("answer", "ada", 40, json!({"go": false}));
        assert_eq!(
            heard_now(&mut rig, &thread_of(vec![asked, no]), 41),
            of(&[("no", OWNER_ANSWER)]),
            "the no path reaches the reader the same way"
        );
        let by_agent = event("answer", "ada-agent", 50, json!({"go": true}));
        assert!(
            heard_now(&mut rig, &thread_of(vec![by_agent]), 51).is_empty(),
            "an agent's answer is no go"
        );
    }

    #[test]
    fn a_ping_no_claim_covers_waits_for_one_that_does() {
        let rig = Rig::new("scope");
        let mailbox = Mailbox::at(rig.root.clone());
        mailbox
            .release(|claim| claim.session.as_deref() != Some("everything"))
            .unwrap();
        let elsewhere = Ping::new(
            "initech",
            Some("Storefront"),
            "ASK-1",
            "filed",
            By::default(),
            "x".into(),
        );
        let inside = Ping::new(
            "initech",
            Some("Payroll"),
            "ASK-2",
            "filed",
            By::default(),
            "y".into(),
        );
        mailbox.post(&[&elsewhere, &inside], START).unwrap();
        let kept: Vec<String> = mailbox.waiting().into_iter().map(|p| p.key).collect();
        assert_eq!(kept, ["ASK-1", "ASK-2"]);
        let backlog: Vec<String> = mailbox.backlog().into_iter().map(|p| p.key).collect();
        assert_eq!(backlog, ["ASK-1"]);
    }

    #[test]
    fn the_owners_loop_pings_each_thing_the_tester_does_and_nothing_the_agent_does() {
        let mut rig = Rig::new("loop");
        let mut events = vec![
            event("created", "ada", -100, json!({"kind": "bug"})),
            event(
                "label",
                "ada-agent",
                1,
                json!({"from": "In progress", "to": "Validating"}),
            ),
            event(
                "assignee",
                "ada-agent",
                1,
                json!({"from": {"username": "ada.lovelace"}, "to": {"username": "grace.hopper"}}),
            ),
        ];
        let mut comments = Vec::new();
        let at = |events: &[Event], comments: &[Comment]| {
            card("BUG-5", "ada", "grace", events.to_vec(), comments.to_vec())
        };
        assert!(
            rig.hear(&at(&events, &comments), 5).is_empty(),
            "the agent's own handover"
        );

        let mut asked = comment(20, "grace", 10);
        asked.body = "Which browser was this on?".to_owned();
        comments.push(asked);
        assert_eq!(
            rig.hear(&at(&events, &comments), 15),
            [got(
                "BUG-5",
                "commented",
                "grace.hopper",
                "Grace Hopper commented on BUG-5: Which browser was this on?"
            )]
        );

        events.push(event(
            "mark",
            "grace",
            20,
            json!({"from": null, "to": "cross"}),
        ));
        let mut why = comment(21, "grace", 20);
        why.body = "Still fails on Safari".to_owned();
        comments.push(why);
        assert_eq!(
            rig.hear(&at(&events, &comments), 25),
            [got(
                "BUG-5",
                "mark",
                "grace.hopper",
                "Grace Hopper set ✗ on BUG-5 (Title of BUG-5), saying: Still fails on Safari"
            )],
            "the cross and its note are one ping"
        );

        events.push(event(
            "label",
            "grace",
            30,
            json!({"from": "Validating", "to": "In progress"}),
        ));
        assert_eq!(
            rig.hear(&at(&events, &comments), 35),
            [got(
                "BUG-5",
                "moved",
                "grace.hopper",
                "Grace Hopper moved BUG-5 from Validating to In progress"
            )]
        );

        comments.push(comment(22, "ada-agent", 40));
        assert!(
            rig.hear(&at(&events, &comments), 45).is_empty(),
            "the agent's own reply is no echo"
        );
    }

    fn marked(key: &str, project: &str, events: Vec<Event>, comments: Vec<Comment>) -> Thread {
        let mut said = handed(key, events, comments);
        said.issue.project = Some(project.to_owned());
        said.events.retain(|e| e.kind != "assignee");
        said.issue.assignee = None;
        said
    }

    fn note(id: i64, who: &str, seconds: i64, body: &str) -> Comment {
        Comment {
            body: body.to_owned(),
            ..comment(id, who, seconds)
        }
    }

    #[test]
    fn mark_ping_reaches_the_claimed_reader_once_per_mark_by_someone_else() {
        let mut rig = Rig::new("mark");
        let check = event("mark", "mary", 10, json!({"from": null, "to": "check"}));
        let first = marked(
            "TSK-7",
            "Payroll",
            vec![check.clone()],
            vec![note(20, "mary", 10, "lgtm, ready for Production")],
        );
        let mailbox = Mailbox::at(rig.root.clone());
        let pings = thread("initech", &mut rig.ledger, &first, &ada(), START + 15);
        assert_eq!(
            pings.len(),
            1,
            "one ping per mark, and its note no comment ping"
        );
        let ping = &pings[0];
        assert_eq!(
            (
                ping.kind.as_str(),
                ping.key.as_str(),
                ping.project.as_deref(),
                ping.title.as_deref(),
                ping.mark.as_deref(),
                ping.note.as_deref(),
                ping.by.username.as_deref(),
            ),
            (
                "mark",
                "TSK-7",
                Some("Payroll"),
                Some("Title of TSK-7"),
                Some("check"),
                Some("lgtm, ready for Production"),
                Some("mary.jackson"),
            )
        );
        assert_eq!(
            ping.line,
            "Mary Jackson set ✓ on TSK-7 (Title of TSK-7), saying: lgtm, ready for Production"
        );
        mailbox.post(&[ping], START + 15).unwrap();
        let taken = mailbox.take("payroll", None).unwrap();
        assert_eq!(taken.len(), 1);
        assert_eq!(taken[0].note.as_deref(), Some("lgtm, ready for Production"));
        mailbox.ack_all("payroll").unwrap();
        assert!(rig.hear(&first, 20).is_empty(), "the same mark never twice");

        let changed = marked(
            "TSK-7",
            "Payroll",
            vec![
                check.clone(),
                event("mark", "grace", 30, json!({"from": "check", "to": "cross"})),
                event("mark", "ada", 40, json!({"from": "cross", "to": null})),
                event(
                    "mark",
                    "ada-agent",
                    41,
                    json!({"from": null, "to": "check"}),
                ),
                event(
                    "mark",
                    "grace",
                    42,
                    json!({"auto": true, "from": "check", "to": null}),
                ),
            ],
            Vec::new(),
        );
        assert_eq!(
            rig.hear(&changed, 50),
            [got(
                "TSK-7",
                "mark",
                "grace.hopper",
                "Grace Hopper set ✗ on TSK-7 (Title of TSK-7)"
            )],
            "a second change pings once more; the person's own mark, their agent's and an automatic one ping nothing"
        );

        let cleared = marked(
            "TSK-7",
            "Payroll",
            vec![event(
                "mark",
                "mary",
                60,
                json!({"from": "check", "to": null}),
            )],
            Vec::new(),
        );
        let got_cleared = thread("initech", &mut rig.ledger, &cleared, &ada(), START + 70);
        assert_eq!(
            got_cleared
                .iter()
                .map(|p| (p.mark.as_deref(), p.line.as_str()))
                .collect::<Vec<_>>(),
            [(
                Some("cleared"),
                "Mary Jackson cleared the mark on TSK-7 (Title of TSK-7)"
            )]
        );
    }

    #[test]
    fn a_mark_on_a_card_the_person_never_touched_pings_nobody() {
        let mut rig = Rig::new("mark-scope");
        let mut elsewhere = marked(
            "ASK-61",
            "Storefront",
            vec![event(
                "mark",
                "mary",
                10,
                json!({"from": null, "to": "check"}),
            )],
            Vec::new(),
        );
        elsewhere.events.retain(|e| e.kind == "mark");
        elsewhere.issue.reporter = json!({"email": "mary@example.com", "name": "Mary Jackson"});
        let pings = thread("initech", &mut rig.ledger, &elsewhere, &ada(), START + 20);
        assert!(pings.is_empty(), "{pings:?}");
    }

    fn assign(who: &str, seconds: i64, from: Option<&str>, to: &str) -> Event {
        let from = from.map(|from| json!({"username": person(from).2}));
        let to = json!({"username": person(to).2});
        event("assignee", who, seconds, json!({"from": from, "to": to}))
    }

    #[test]
    fn reader_repeats_no_ping_past_the_cap() {
        let rig = Rig::new("cap");
        let mailbox = Mailbox::at(rig.root.clone());
        let mut ledger = rig.ledger.clone();
        let edge = 10_000;
        let now = START + KEEP + edge;
        let verdict = |n: usize, seconds: i64| {
            handed(
                &format!("TSK-{n}"),
                vec![
                    event(
                        "label",
                        "grace",
                        seconds,
                        json!({"from": "Validating", "to": "Releasing"}),
                    ),
                    event(
                        "mark",
                        "grace",
                        seconds,
                        json!({"from": null, "to": "check"}),
                    ),
                    assign("grace", seconds + 1, Some("grace"), "ada"),
                ],
                Vec::new(),
            )
        };
        let kinds = |pings: Vec<Ping>| -> Vec<String> {
            let mut kinds: Vec<String> = pings.into_iter().map(|p| p.kind).collect();
            kinds.sort();
            kinds
        };
        for n in 1..=2_500 {
            let pings = thread(
                "initech",
                &mut ledger,
                &verdict(n, edge + n as i64),
                &ada(),
                now,
            );
            assert_eq!(kinds(pings), ["assigned", "mark", "moved"], "TSK-{n}");
        }
        mailbox.keep_ledger("initech", &ledger, now).unwrap();
        let mut ledger = mailbox.ledger("initech").unwrap();
        assert_eq!(ledger.heard.len(), 2_500);
        let oldest = verdict(1, edge + 1);
        assert!(
            thread("initech", &mut ledger, &oldest, &ada(), now).is_empty(),
            "the oldest card read again pings nothing"
        );
        let stale = verdict(9_000, edge - 2);
        assert!(
            thread("initech", &mut ledger, &stale, &ada(), now).is_empty(),
            "an event just older than the horizon pings nothing"
        );
    }

    #[test]
    fn reader_pings_one_mark_under_both_keys() {
        let mut rig = Rig::new("both-keys");
        let mut said = comment(20, "grace", 11);
        said.mentions = vec![crate::wire::Mention {
            username: "ada.lovelace".to_owned(),
            email: String::new(),
        }];
        let under = |key: &str| {
            card(
                key,
                "mary",
                "ada",
                vec![event(
                    "mark",
                    "grace",
                    10,
                    json!({"from": null, "to": "check"}),
                )],
                vec![said.clone()],
            )
        };
        rig.ledger = serde_json::from_value(json!({
            "born": START, "heard_from": START,
            "heard": {"TASK-9102": (START + 10) * 1000, "TSK-9102": START * 1000},
        }))
        .unwrap();
        assert_eq!(rig.ledger.heard["9102"], (START + 10) * 1000);
        let kinds: Vec<String> = rig
            .hear(&under("TSK-9102"), 15)
            .into_iter()
            .map(|(_, kind, _, _)| kind)
            .collect();
        assert_eq!(
            kinds,
            ["mention"],
            "an old ledger's two keys keep the newest read"
        );
        rig.ledger = Ledger::new(START);
        rig.ledger.settle(START);
        let old = under("TASK-9102");
        assert_eq!(old.issue.key, "TSK-9102", "an old key reads as today's");
        let mut heard = rig.hear(&old, 20);
        heard.extend(rig.hear(&under("TSK-9102"), 21));
        heard.extend(rig.hear(&old, 22));
        let kinds: Vec<(&str, &str)> = heard
            .iter()
            .map(|(key, kind, _, _)| (key.as_str(), kind.as_str()))
            .collect();
        assert_eq!(kinds, [("TSK-9102", "mark"), ("TSK-9102", "mention")]);
    }
}

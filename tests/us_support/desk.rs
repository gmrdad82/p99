#![allow(dead_code)]

use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use serde_json::{Value, json};

use crate::home::Home;
use crate::stub::{Reply, Req, Stub};

pub const LANES: [(&str, &str, bool); 6] = [
    ("new", "New", false),
    ("planned", "Planned", false),
    ("in-progress", "In progress", false),
    ("validating", "Validating", false),
    ("releasing", "Releasing", false),
    ("done", "Done", true),
];

const AT: &str = "2026-10-02T10:00:00.000Z";
pub const MOVED_AT: &str = "2026-10-02T10:05:00.000Z";

#[derive(Debug, Clone)]
pub struct Item {
    pub id: i64,
    pub title: String,
    pub label: String,
    pub project: Option<String>,
    pub assignee: Option<String>,
    pub resolution: Option<String>,
    pub duplicate_of: Option<String>,
    pub done_at: Option<String>,
    pub mark: Option<String>,
    pub mark_by: Option<Value>,
    pub events: Vec<Value>,
}

impl Item {
    pub fn new(id: i64, title: &str) -> Item {
        Item {
            id,
            title: title.to_owned(),
            label: "New".to_owned(),
            project: Some("Shop".to_owned()),
            assignee: None,
            resolution: None,
            duplicate_of: None,
            done_at: None,
            mark: None,
            mark_by: None,
            events: Vec::new(),
        }
    }

    pub fn done_at(mut self, at: &str) -> Item {
        self.label = "Done".to_owned();
        self.done_at = Some(at.to_owned());
        self
    }

    pub fn in_lane(mut self, label: &str) -> Item {
        self.label = label.to_owned();
        self
    }

    pub fn key(&self) -> String {
        format!("BUG-{}", self.id)
    }

    fn lane(&self) -> usize {
        lane_of(&self.label).map_or(0, |l| l.0)
    }

    fn stage(&self) -> &'static str {
        match self.resolution.as_deref() {
            Some("abandoned") => "dropped",
            Some("duplicate") => "duplicate",
            Some(_) => "fixed",
            None if self.label == "New" => "received",
            None => "in_progress",
        }
    }

    pub fn summary(&self) -> Value {
        json!({
            "id": self.id,
            "key": self.key(),
            "kind": "bug",
            "stage": self.stage(),
            "label": self.label,
            "resolution": self.resolution,
            "project": self.project,
            "title": self.title,
            "env": "production",
            "page": {"url": "https://shop.example.com/cart", "path": "/cart", "title": "Cart"},
            "reporter": {"email": "grace@example.com", "name": "Grace Hopper", "agent": false},
            "assignee": self.assignee.as_ref().map_or(Value::Null, |u| json!({"username": u})),
            "mark": self.mark,
            "created_at": AT,
            "updated_at": AT,
            "comments": 0,
            "attachments": 0,
            "unread": false,
        })
    }

    pub fn issue(&self) -> Value {
        let mut issue = self.summary();
        issue["body"] = json!("The total stays at zero.");
        issue["duplicate_of"] = json!(self.duplicate_of);
        issue
    }

    fn marked_as(&self, marks: &[&str]) -> bool {
        marks.is_empty() || marks.contains(&self.mark.as_deref().unwrap_or("none"))
    }

    pub fn marked(mut self, mark: &str) -> Item {
        self.mark = Some(mark.to_owned());
        self
    }

    pub fn marked_by(mut self, name: &str, auto: bool) -> Item {
        self.mark_by = Some(
            json!({"name": name, "username": null, "agent": false, "via": null, "auto": auto}),
        );
        self
    }

    pub fn in_project(mut self, project: &str) -> Item {
        self.project = Some(project.to_owned());
        self
    }

    fn listed(&self) -> Value {
        let mut card = self.card();
        card["reporter"] = json!({"name": "Grace Hopper", "username": "grace.hopper", "agent": false, "via": null});
        card["created_at"] = json!(AT);
        card["comments"] = json!(0);
        card["links"] = json!([]);
        card
    }

    pub fn shown(&self, comments: Vec<Value>) -> Value {
        let mut card = self.listed();
        card["body"] = json!("The total stays at zero.");
        json!({"card": card, "comments": comments, "events": []})
    }

    fn card(&self) -> Value {
        let at = self.lane();
        json!({
            "key": self.key(),
            "kind": "bug",
            "project": self.project,
            "status": LANES[at].0,
            "label": self.label,
            "lane": if LANES[at].2 { Value::Null } else { json!(1) },
            "title": self.title,
            "assignee": self.assignee,
            "mark": self.mark,
            "mark_by": self.mark_by,
            "order": null,
            "changed_at": AT,
            "done_at": self.done_at,
            "changed_by": null,
        })
    }
}

pub fn lane_of(raw: &str) -> Option<(usize, &'static str, &'static str, bool)> {
    LANES
        .iter()
        .enumerate()
        .find(|(_, (word, label, _))| *word == raw || label.eq_ignore_ascii_case(raw.trim()))
        .map(|(at, (word, label, closes))| (at, *word, *label, *closes))
}

pub struct World {
    pub items: Vec<Item>,
    pub space: Option<(String, String)>,
    pub comments: Vec<Value>,
    pub people: Option<Vec<Value>>,
}

impl World {
    pub fn new(items: Vec<Item>) -> World {
        World {
            items,
            space: None,
            comments: Vec::new(),
            people: None,
        }
    }

    pub fn named(mut self, slug: &str, name: &str) -> World {
        self.space = Some((slug.to_owned(), name.to_owned()));
        self
    }

    pub fn item(&mut self, key: &str) -> Option<&mut Item> {
        let id: i64 = key.rsplit('-').next()?.trim().parse().ok()?;
        self.items.iter_mut().find(|i| i.id == id)
    }

    pub fn get(&self, id: i64) -> Item {
        self.items.iter().find(|i| i.id == id).cloned().unwrap()
    }

    pub fn answer(&mut self, req: &Req) -> Reply {
        let rest = req.path.strip_prefix("/_p99/v1/").unwrap_or("");
        let parts: Vec<&str> = rest.split('/').filter(|s| !s.is_empty()).collect();
        match (req.method.as_str(), parts.as_slice()) {
            ("GET", ["issues"]) => self.list(req),
            ("GET", ["issues", key]) => match self.item(key) {
                Some(item) => {
                    let issue = item.issue();
                    let events = item.events.clone();
                    let url = format!(
                        "https://p99.example.com/{}",
                        issue["key"].as_str().unwrap_or_default()
                    );
                    Reply::ok(json!({
                        "issue": issue,
                        "comments": [],
                        "attachments": [],
                        "events": events,
                        "url": url,
                    }))
                }
                None => Reply::problem(404, "no such item"),
            },
            ("PATCH", ["issues", key]) => self.patch(req, key),
            ("POST", ["issues", _, "comments"]) => {
                let body = req.json();
                self.comments.push(body.clone());
                Reply::json(
                    201,
                    json!({
                        "id": 31,
                        "client_uid": body["client_uid"],
                        "author": {"email": "ada@example.com", "name": "Ada Lovelace", "manager": true},
                        "body": body["body"],
                        "internal": body["internal"],
                        "created_at": AT,
                    }),
                )
            }
            ("POST", ["cards", key, "comments"]) => {
                let body = req.json();
                self.comments.push(body.clone());
                Reply::json(
                    201,
                    json!({
                        "key": key,
                        "comment": {
                            "id": 31,
                            "author": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                            "body": body["body"],
                            "internal": body["internal"],
                            "created_at": AT,
                        },
                    }),
                )
            }
            ("POST", ["move"]) => self.shift(req),
            ("GET", ["board"]) => self.board(req),
            ("GET", ["labels"]) => Reply::ok(json!({"labels": LANES
                .iter()
                .enumerate()
                .map(|(at, (word, label, closes))| json!({"id": 10 + at, "name": label, "word": word, "closes": closes, "boards": []}))
                .collect::<Vec<_>>()})),
            ("GET", ["cards", "waiting"]) => Reply::ok(json!({"count": 0, "cards": []})),
            ("GET", ["cards"]) => self.cards(req),
            ("GET", ["cards", key]) => match self.item(key) {
                Some(item) => Reply::ok(item.shown(Vec::new())),
                None => Reply::problem(404, "no such card"),
            },
            ("POST", ["cards", key, "status"]) => self.status(req, key),
            ("GET", ["projects"]) => Reply::ok(json!({"projects": []})),
            ("GET", ["people"]) => match &self.people {
                Some(people) => Reply::ok(json!({ "people": people })),
                None => Reply::ok(json!({"people": [
                    {"username": "ada.lovelace", "manager": true},
                    {"username": "grace.hopper", "manager": true},
                ]})),
            },
            ("GET", ["space"]) => match &self.space {
                Some((slug, name)) => Reply::ok(json!({
                    "space": {"slug": slug, "name": name},
                    "projects": [],
                })),
                None => Reply::problem(404, "no such route"),
            },
            _ => Reply::problem(404, "no such route"),
        }
    }

    fn list(&self, req: &Req) -> Reply {
        let status = req.param("status").unwrap_or("any");
        let projects = req.params("project");
        let mut found: Vec<&Item> = self
            .items
            .iter()
            .filter(|i| match status {
                "open" => i.resolution.is_none(),
                "closed" => i.resolution.is_some(),
                _ => true,
            })
            .filter(|i| {
                projects.is_empty() || i.project.as_deref().is_some_and(|p| projects.contains(&p))
            })
            .collect();
        found.sort_by_key(|i| std::cmp::Reverse(i.id));
        let total = found.len();
        Reply::ok(json!({
            "issues": found.iter().map(|i| i.summary()).collect::<Vec<_>>(),
            "next_cursor": null,
            "total": total,
        }))
    }

    fn patch(&mut self, req: &Req, key: &str) -> Reply {
        let body = req.json();
        let Some(item) = self.item(key) else {
            return Reply::problem(404, "no such item");
        };
        if let Some(who) = body.get("assignee") {
            item.assignee = who.as_str().map(|u| u.trim_start_matches('@').to_owned());
        }
        if let Some(resolution) = body.get("resolution") {
            match resolution.as_str() {
                None => {
                    item.resolution = None;
                    item.label = "New".to_owned();
                }
                Some(r) => {
                    item.resolution = Some(r.to_owned());
                    item.label = "Done".to_owned();
                    item.duplicate_of = body
                        .get("duplicate_of")
                        .and_then(Value::as_str)
                        .map(str::to_owned);
                }
            }
        }
        if let Some(title) = body.get("title").and_then(Value::as_str) {
            item.title = title.to_owned();
        }
        if let Some(mark) = body.get("mark") {
            item.mark = mark.as_str().map(str::to_owned);
        }
        Reply::ok(item.issue())
    }

    fn status(&mut self, req: &Req, key: &str) -> Reply {
        let body = req.json();
        let to = body["status"].as_str().unwrap_or_default().to_owned();
        let Some((_, _, label, closes)) = lane_of(&to) else {
            return Reply::problem(400, "status is not known");
        };
        let Some(item) = self.item(key) else {
            return Reply::problem(404, &format!("no card {key}"));
        };
        item.label = label.to_owned();
        item.resolution = closes.then(|| "fixed".to_owned());
        if let Some(mark) = body["mark"].as_str() {
            item.mark = Some(mark.to_owned());
        }
        let mut reply = json!({"card": item.listed()});
        if let Some(note) = body["note"].as_str() {
            reply["comment"] = json!({
                "id": 32,
                "author": {"name": "Ada Lovelace", "username": "ada.lovelace", "agent": false, "via": null},
                "body": note,
                "internal": false,
                "created_at": AT,
            });
        }
        Reply::ok(reply)
    }

    fn shift_many(&mut self, keys: &[Value], lane: &str) -> Reply {
        let Some((_, _, label, closes)) = lane_of(lane) else {
            return Reply::problem(400, &format!("{lane} is not a lane"));
        };
        let cards: Vec<Value> = keys
            .iter()
            .map(|raw| {
                let raw = raw.as_str().unwrap_or_default();
                let key = if raw.contains('-') { raw.to_owned() } else { format!("BUG-{raw}") };
                match self.item(&key) {
                    None => json!({"key": key, "error": format!("no card {key}")}),
                    Some(item) => {
                        item.events.push(json!({"kind": "label", "detail": {"from": item.label, "to": label}, "at": MOVED_AT}));
                        item.label = label.to_owned();
                        item.resolution = closes.then(|| "fixed".to_owned());
                        json!({"key": item.key(), "kind": "bug", "title": item.title, "label": item.label, "assignee": null, "order": "a0"})
                    }
                }
            })
            .collect();
        Reply::ok(json!({"lane": label, "cards": cards}))
    }

    fn shift(&mut self, req: &Req) -> Reply {
        let body = req.json();
        if let Some(keys) = body.get("keys").and_then(Value::as_array) {
            return self.shift_many(keys, body["lane"].as_str().unwrap_or_default());
        }
        let text = |field: &str| {
            body.get(field)
                .and_then(Value::as_str)
                .unwrap_or_default()
                .to_owned()
        };
        let (key, from, to) = (text("key"), text("from"), text("to"));
        let Some((_, _, label, closes)) = lane_of(&to) else {
            return Reply::problem(400, &format!("{to} is not a lane"));
        };
        let Some(item) = self.item(&key) else {
            return Reply::problem(404, &format!("no item {key}"));
        };
        if lane_of(&from).map(|l| l.2) != lane_of(&item.label).map(|l| l.2) {
            return Reply::problem(409, "this card moved; refreshed");
        }
        item.events.push(
            json!({"kind": "label", "detail": {"from": item.label, "to": label}, "at": MOVED_AT}),
        );
        item.label = label.to_owned();
        item.resolution = closes.then(|| "fixed".to_owned());
        Reply::ok(json!({"card": {
            "key": item.key(),
            "kind": "bug",
            "title": item.title,
            "label": item.label,
            "assignee": item.assignee.as_ref().map(|u| json!({"username": u})),
            "order": null,
        }}))
    }

    fn cards(&self, req: &Req) -> Reply {
        let statuses = req.params("status");
        let projects = req.params("project");
        let marks = req.params("mark");
        let mut found: Vec<&Item> = self
            .items
            .iter()
            .filter(|i| {
                let (word, _, closes) = LANES[i.lane()];
                if statuses.is_empty() {
                    !closes
                } else {
                    statuses.contains(&word)
                }
            })
            .filter(|i| {
                projects.is_empty() || i.project.as_deref().is_some_and(|p| projects.contains(&p))
            })
            .filter(|i| i.marked_as(&marks))
            .collect();
        found.sort_by_key(|i| (i.lane(), std::cmp::Reverse(i.id)));
        let number = |name: &str| req.param(name).and_then(|v| v.parse::<usize>().ok());
        let limit = number("limit").unwrap_or(200);
        if !(1..=500).contains(&limit) {
            return Reply::problem(400, "limit must be 1 to 500");
        }
        let from = number("cursor").unwrap_or(0);
        let end = found.len().min(from + limit);
        Reply::ok(json!({
            "cards": found[from.min(end)..end].iter().map(|i| i.listed()).collect::<Vec<_>>(),
            "next_cursor": (end < found.len()).then(|| end.to_string()),
        }))
    }

    fn board(&self, req: &Req) -> Reply {
        let statuses = req.params("status");
        let projects = req.params("project");
        let marks = req.params("mark");
        let mut cards: Vec<&Item> = self
            .items
            .iter()
            .filter(|i| statuses.is_empty() || statuses.contains(&LANES[i.lane()].0))
            .filter(|i| {
                projects.is_empty() || i.project.as_deref().is_some_and(|p| projects.contains(&p))
            })
            .filter(|i| i.marked_as(&marks))
            .collect();
        cards.sort_by_key(|i| (i.lane(), std::cmp::Reverse(i.id)));
        Reply::ok(json!({
            "board": {"lanes": LANES
                .iter()
                .map(|(word, label, closes)| json!({"word": word, "label": label, "closes": closes}))
                .collect::<Vec<_>>()},
            "cards": cards.iter().map(|i| i.card()).collect::<Vec<_>>(),
        }))
    }
}

pub type Shared = Arc<Mutex<World>>;
#[derive(Default)]
pub struct Pusher {
    messages: Mutex<Option<Vec<String>>>,
    arrived: AtomicUsize,
}

pub type Pushed = Arc<Pusher>;
pub type Tweak = Box<dyn Fn(&Req, &mut World) -> Option<Reply> + Send + Sync>;

pub fn serve(world: &Shared, tweak: &Tweak, pushed: &Pushed, req: &Req) -> Reply {
    if !req.path.starts_with("/_p99/") {
        return crate::fake::any(req);
    }
    if req.path == "/_p99/v1/stream" {
        pushed.arrived.fetch_add(1, Ordering::SeqCst);
        let began = Instant::now();
        while began.elapsed() < Duration::from_secs(50) {
            if let Some(messages) = pushed.messages.lock().unwrap().take() {
                let said: Vec<&str> = messages.iter().map(String::as_str).collect();
                return Reply::socket(&said, false);
            }
            std::thread::sleep(Duration::from_millis(5));
        }
        return Reply::socket(&[], false);
    }
    let mut guard = world.lock().unwrap();
    if let Some(reply) = tweak(req, &mut guard) {
        return reply;
    }
    guard.answer(req)
}

pub struct Back {
    pub stub: Stub,
    pub world: Shared,
    pub pushed: Pushed,
}

impl Back {
    pub fn start(world: World) -> Back {
        let world: Shared = Arc::new(Mutex::new(world));
        let pushed: Pushed = Arc::default();
        let tweak: Tweak = Box::new(|_, _| None);
        let (inner, push) = (Arc::clone(&world), Arc::clone(&pushed));
        let stub = Stub::new(move |req| serve(&inner, &tweak, &push, req));
        Back {
            stub,
            world,
            pushed,
        }
    }

    pub fn worker(&self) -> String {
        self.stub.worker()
    }
}

pub struct Desk {
    pub home: Home,
    pub world: Shared,
    pub pushed: Pushed,
}

impl Desk {
    pub fn new(name: &str, items: Vec<Item>) -> Desk {
        Desk::with(name, World::new(items), |_, _| None)
    }

    pub fn with(
        name: &str,
        world: World,
        tweak: impl Fn(&Req, &mut World) -> Option<Reply> + Send + Sync + 'static,
    ) -> Desk {
        let world: Shared = Arc::new(Mutex::new(world));
        let pushed: Pushed = Arc::default();
        let tweak: Tweak = Box::new(tweak);
        let (inner, push) = (Arc::clone(&world), Arc::clone(&pushed));
        let home = Home::new(name, move |req| serve(&inner, &tweak, &push, req));
        Desk {
            home,
            world,
            pushed,
        }
    }

    pub fn push(&self, messages: &[&str]) {
        *self.pushed.messages.lock().unwrap() =
            Some(messages.iter().map(|m| (*m).to_owned()).collect());
    }

    pub fn world<T>(&self, work: impl FnOnce(&mut World) -> T) -> T {
        work(&mut self.world.lock().unwrap())
    }

    pub fn calls(&self, method: &str, path: &str) -> Vec<Req> {
        self.home.stub.calls(method, path)
    }

    pub fn moves(&self) -> Vec<Value> {
        self.calls("POST", "/_p99/v1/move")
            .iter()
            .map(Req::json)
            .collect()
    }

    pub fn all_signed(&self) {
        let calls: Vec<Req> = self
            .home
            .stub
            .seen()
            .into_iter()
            .filter(|r| r.path.starts_with("/_p99/"))
            .collect();
        assert!(!calls.is_empty(), "the Worker was never called");
        for call in calls {
            assert!(call.signed, "{} {} is not signed", call.method, call.target);
        }
    }
}

pub fn has_key(screen: &str, key: &str) -> bool {
    screen.lines().any(|line| {
        line.match_indices(key).any(|(at, _)| {
            let next = line[at + key.len()..].chars().next();
            next.is_none_or(|c| !c.is_ascii_digit())
        })
    })
}

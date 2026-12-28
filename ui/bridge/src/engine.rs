use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use p99_core::api::more::{DoneQuery, ProfileEdit, SortPrefs};
use p99_core::api::people::Invite;
use p99_core::api::{
    BoardQuery, CardEdit, CardRef, Core, CoreError, ErrorKind, MoveTo, NewCard, NewComment,
    OpenOptions, Settings,
};
use p99_core::one_board::Role;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Failure {
    pub kind: String,
    pub message: String,
}

impl Failure {
    pub fn new(kind: impl Into<String>, message: impl Into<String>) -> Failure {
        Failure {
            kind: kind.into(),
            message: p99_core::said::said(&message.into()),
        }
    }

    pub fn json(&self) -> String {
        json!({ "kind": self.kind, "message": self.message }).to_string()
    }

    pub fn without(mut self, secrets: &[String]) -> Failure {
        for secret in secrets {
            let needle = secret.to_ascii_lowercase();
            let mut kept = String::with_capacity(self.message.len());
            let mut rest = self.message.as_str();
            while let Some(at) = rest.to_ascii_lowercase().find(&needle) {
                kept.push_str(&rest[..at]);
                kept.push('…');
                rest = &rest[at + needle.len()..];
            }
            kept.push_str(rest);
            self.message = kept;
        }
        self
    }
}

pub type Sink = Arc<dyn Fn(String) + Send + Sync>;

const SLOW: [&str; 46] = [
    "answerAsk",
    "askCode",
    "pushToken",
    "pushProof",
    "doorSpaces",
    "acceptInvite",
    "declineInvite",
    "forgetSpace",
    "signIn",
    "join",
    "joinDoor",
    "relink",
    "signOut",
    "syncNow",
    "profile",
    "setProfile",
    "setPicture",
    "clearPicture",
    "setIcon",
    "clearIcon",
    "setSorts",
    "archiveProject",
    "addProject",
    "merge",
    "deleteCard",
    "codes",
    "invite",
    "relinkCode",
    "setCodeRole",
    "revokeCode",
    "deleteCode",
    "connections",
    "endConnection",
    "sharedConnections",
    "endSharedConnection",
    "addToConnection",
    "removeFromConnection",
    "signIns",
    "endSignIn",
    "checkUpdate",
    "restartToUpdate",
    "updateNow",
    "createSpace",
    "installCommand",
    "commandState",
    "refreshCommand",
];

const AT_ONCE: [&str; 12] = [
    "settings",
    "signedIn",
    "me",
    "spaces",
    "projects",
    "people",
    "board",
    "boardAll",
    "done",
    "card",
    "queued",
    "cardLinks",
];

pub struct CoreEngine {
    core: Core,
    sample: std::sync::RwLock<Option<Core>>,
    quiet: Arc<std::sync::atomic::AtomicBool>,
    view: PathBuf,
    presses: Presses,
    notices: crate::notices::Notices,
    events: Sink,
}

fn kind_word(kind: ErrorKind) -> String {
    serde_json::to_value(kind)
        .ok()
        .and_then(|v| v.as_str().map(str::to_owned))
        .map(|word| {
            word.split('-')
                .map(|part| {
                    let mut chars = part.chars();
                    chars
                        .next()
                        .map(|c| c.to_uppercase().chain(chars).collect::<String>())
                        .unwrap_or_default()
                })
                .collect()
        })
        .unwrap_or_else(|| "Invalid".into())
}

fn failure(error: CoreError) -> Failure {
    Failure::new(kind_word(error.kind), error.message)
}

fn bad(message: impl Into<String>) -> Failure {
    Failure::new("Invalid", message)
}

fn take<T: DeserializeOwned>(args: &Value, name: &str) -> Result<T, Failure> {
    serde_json::from_value(args.get(name).cloned().unwrap_or(Value::Null))
        .map_err(|why| bad(format!("{name}: {why}")))
}

fn whole<T: DeserializeOwned>(args: &Value) -> Result<T, Failure> {
    serde_json::from_value(args.clone()).map_err(|why| bad(why.to_string()))
}

const SECRET_ARGS: [&str; 4] = ["code", "totp", "token", "secret"];

fn secrets(args: &Value) -> Vec<String> {
    let mut found: Vec<String> = SECRET_ARGS
        .iter()
        .filter_map(|name| args.get(*name).and_then(Value::as_str))
        .flat_map(|value| {
            let value = value.trim();
            [
                value.to_owned(),
                value
                    .chars()
                    .filter(|c| c.is_ascii_alphanumeric())
                    .collect(),
            ]
        })
        .filter(|value| value.chars().count() >= 4)
        .collect();
    found.sort_by_key(|value| std::cmp::Reverse(value.len()));
    found.dedup();
    found
}

fn text(args: &Value, name: &str) -> String {
    args.get(name)
        .and_then(Value::as_str)
        .unwrap_or_default()
        .to_owned()
}

fn some_text(args: &Value, name: &str) -> Option<String> {
    args.get(name)
        .and_then(Value::as_str)
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
}

fn out<T: Serialize>(value: T) -> Result<Value, Failure> {
    serde_json::to_value(value).map_err(|why| Failure::new("Store", why.to_string()))
}

fn done(result: Result<(), CoreError>) -> Result<Value, Failure> {
    result.map(|()| Value::Null).map_err(failure)
}

fn path_of(text: &str) -> PathBuf {
    let plain = text.strip_prefix("file://").unwrap_or(text);
    PathBuf::from(plain)
}

pub fn view_file() -> PathBuf {
    p99_core::paths::base(p99_core::paths::Kind::State)
        .join("p99")
        .join("last-view")
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct Press {
    card: CardRef,
    go: bool,
    #[serde(default, rename = "talkAt")]
    talk_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    with: Option<String>,
}

struct Presses {
    file: PathBuf,
    turn: Mutex<()>,
}

impl Presses {
    fn kept(data: Option<&Path>) -> Presses {
        let view = view_file();
        Presses {
            file: data
                .or(view.parent())
                .unwrap_or(Path::new(""))
                .join("unheard-answers.json"),
            turn: Mutex::new(()),
        }
    }

    fn read(&self) -> Vec<Press> {
        std::fs::read(&self.file)
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok())
            .unwrap_or_default()
    }

    fn change(&self, card: &CardRef, press: Option<Press>) {
        let _turn = self.turn.lock();
        let had = self.read();
        let mut left: Vec<Press> = had
            .iter()
            .filter(|p| p.card.space != card.space || p.card.key != card.key)
            .cloned()
            .collect();
        if press.is_none() && left.len() == had.len() {
            return;
        }
        left.extend(press);
        if let Some(dir) = self.file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        if let Ok(bytes) = serde_json::to_vec(&left) {
            let _ = p99_core::paths::write_private(&self.file, &bytes);
        }
    }
}

impl CoreEngine {
    pub fn open(options: OpenOptions, sink: Sink) -> Result<CoreEngine, Failure> {
        let presses = Presses::kept(options.data.as_deref());
        let clicks = Arc::clone(&sink);
        let events = Arc::clone(&sink);
        let quiet = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let hushed = Arc::clone(&quiet);
        let core = Core::open_still(options, move |event| {
            if hushed.load(std::sync::atomic::Ordering::SeqCst) {
                return;
            }
            if let Ok(text) = serde_json::to_string(&event) {
                sink(text);
            }
        })
        .map_err(failure)?;
        Ok(CoreEngine {
            core,
            sample: std::sync::RwLock::new(None),
            quiet,
            presses,
            view: view_file(),
            notices: crate::notices::Notices::new(Some(clicks)),
            events,
        })
    }

    fn card_ref(args: &Value) -> Result<CardRef, Failure> {
        take(args, "card")
    }
}

impl CoreEngine {
    pub fn call(&self, what: &str, args: Value) -> Result<Value, Failure> {
        let secrets = secrets(&args);
        self.guarded(what, args)
            .map_err(|failure| failure.without(&secrets))
    }

    pub fn in_sample(&self) -> bool {
        self.sample
            .read()
            .map(|held| held.is_some())
            .unwrap_or(false)
    }

    fn sample_call(&self, what: &str) -> Option<Result<Value, Failure>> {
        if !what.starts_with("demo") {
            return None;
        }
        let mut held = self.sample.write().ok()?;
        let said = p99_core::demo::SAID;
        match what {
            "demo" => Some(Ok(json!({ "on": held.is_some(), "said": said }))),
            "demoStart" => {
                if held.is_none() {
                    let events = Arc::clone(&self.events);
                    *held = Some(Core::open_demo(move |event| {
                        if let Ok(text) = serde_json::to_string(&event) {
                            events(text);
                        }
                    }));
                }
                self.quiet.store(true, std::sync::atomic::Ordering::SeqCst);
                Some(Ok(json!({ "on": true, "said": said })))
            }
            "demoReset" => Some(match held.as_ref() {
                Some(core) => done(core.reset_demo()),
                None => Err(Failure::new("Refused", "The sample data isn't open.")),
            }),
            "demoLeave" => {
                held.take();
                self.quiet.store(false, std::sync::atomic::Ordering::SeqCst);
                self.core.sync_now();
                Some(Ok(json!({ "on": false })))
            }
            _ => None,
        }
    }

    fn answer(&self, what: &str, args: Value) -> Result<Value, Failure> {
        if let Some(outcome) = self.sample_call(what) {
            return outcome;
        }
        let held = self
            .sample
            .read()
            .map_err(|_| Failure::new("Store", "P99 couldn't read that."))?;
        if held.is_some() {
            match what {
                "createSpace" | "installCommand" | "dismissCommand" | "restartToUpdate" => {
                    return Err(Failure::new("Refused", p99_core::demo::NO_SPACE));
                }
                "commandState" | "refreshCommand" => return Ok(json!({ "offer": false })),
                _ => {}
            }
        }
        let core = held.as_ref().unwrap_or(&self.core);
        match what {
            "settings" => out(core.settings()),
            "setSettings" => {
                let settings: Settings = take(&args, "settings")?;
                done(core.set_settings(&settings))
            }
            "signedIn" => out(core.signed_in()),
            "me" => out(core.me()),
            "spaces" => out(core.spaces()),
            "projects" => out(core.projects(&text(&args, "space")).map_err(failure)?),
            "boardAll" => Self::every_board(core, &args),
            "board" => {
                let query: BoardQuery = whole(&args)?;
                out(core.board(&query).map_err(failure)?)
            }
            "card" => {
                let card: CardRef = whole(&args)?;
                out(core.card(&card).map_err(failure)?)
            }
            "cardLinks" => {
                let written: Vec<String> = whole(&args["written"])?;
                out(core
                    .card_links(&text(&args, "space"), &written)
                    .map_err(failure)?)
            }
            "waiting" => out(core.waiting().map_err(failure)?),
            "waitingUnread" => out(core.waiting_unread()),
            "search" => out(core.search(&text(&args, "query")).map_err(failure)?),
            "people" => out(core.people(&text(&args, "space")).map_err(failure)?),
            "queued" => out(core.queued().map_err(failure)?),
            "attachment" => {
                let card = Self::card_ref(&args)?;
                let id: i64 = take(&args, "id")?;
                out(core.attachment(&card, id).map_err(failure)?)
            }
            "giveFrame" => {
                let card = Self::card_ref(&args)?;
                let id: i64 = take(&args, "id")?;
                done(core.give_frame(&card, id))
            }
            "newCard" => {
                let card: NewCard = whole(&args)?;
                let uid = core.new_card(&card).map_err(failure)?;
                Ok(json!({ "space": card.space, "uid": uid }))
            }
            "move" => {
                let card = Self::card_ref(&args)?;
                let to: MoveTo = take(&args, "to")?;
                done(core.move_card(&card, &to))
            }
            "comment" => {
                let card = Self::card_ref(&args)?;
                let comment: NewComment = take(&args, "comment")?;
                done(core.comment(&card, &comment))
            }
            "react" => {
                let card = Self::card_ref(&args)?;
                let comment: i64 = take(&args, "comment")?;
                let on: bool = take(&args, "on")?;
                done(core.react(&card, comment, &text(&args, "emoji"), on))
            }
            "assign" => {
                let card = Self::card_ref(&args)?;
                done(core.assign(&card, some_text(&args, "username").as_deref()))
            }
            "due" => {
                let card = Self::card_ref(&args)?;
                done(core.set_due(&card, some_text(&args, "due").as_deref()))
            }
            "mark" => {
                let card = Self::card_ref(&args)?;
                done(core.set_mark(
                    &card,
                    some_text(&args, "mark").as_deref(),
                    some_text(&args, "note").as_deref(),
                ))
            }
            "edit" => {
                let card = Self::card_ref(&args)?;
                let edit: CardEdit = take(&args, "edit")?;
                done(core.edit(&card, &edit))
            }
            "attach" => {
                let card = Self::card_ref(&args)?;
                let files: Vec<String> = take(&args, "files")?;
                let files: Vec<PathBuf> = files.iter().map(|f| path_of(f)).collect();
                done(core.attach(&card, &files))
            }
            "dismiss" => {
                let card = Self::card_ref(&args)?;
                done(core.dismiss(&card))
            }
            "undismiss" => {
                let card = Self::card_ref(&args)?;
                done(core.undismiss(&card))
            }
            "answerAsk" => {
                let card = Self::card_ref(&args)?;
                let go: bool = take(&args, "go")?;
                let talk_at = some_text(&args, "talkAt");
                let with = some_text(&args, "with");
                if held.is_none() {
                    let press = Press {
                        card: card.clone(),
                        go,
                        talk_at: talk_at.clone(),
                        with: with.clone(),
                    };
                    self.presses.change(&card, Some(press));
                }
                let said = done(core.answer_ask(
                    &card,
                    go,
                    some_text(&args, "note").as_deref(),
                    talk_at.as_deref(),
                    with.as_deref(),
                ));
                if held.is_none() && said.is_ok() {
                    self.presses.change(&card, None);
                }
                said
            }
            "unheardAnswers" => out(if held.is_some() {
                Vec::new()
            } else {
                self.presses.read()
            }),
            "answerHeard" => {
                let card = Self::card_ref(&args)?;
                if held.is_none() {
                    self.presses.change(&card, None);
                }
                Ok(Value::Null)
            }
            "pin" => {
                let card = Self::card_ref(&args)?;
                let on: bool = take(&args, "on")?;
                done(core.pin(&card, on))
            }
            "dropQueued" => {
                let n: u64 = take(&args, "n")?;
                done(core.drop_queued(n))
            }
            "syncNow" => {
                core.sync_now();
                Ok(Value::Null)
            }
            "askCode" => out(core.ask_code(&text(&args, "email")).map_err(failure)?),
            "doorSpaces" => out(if args.get("calm").and_then(Value::as_bool) == Some(true) {
                core.door_list_calm()
            } else {
                core.door_list()
            }
            .map_err(failure)?),
            "acceptInvite" => out(core
                .accept_invite(&text(&args, "handle"))
                .map_err(failure)?),
            "declineInvite" => done(core.decline_invite(&text(&args, "handle"))),
            "forgetSpace" => out(core.forget_space(&text(&args, "slug")).map_err(failure)?),
            "signIn" => out(core
                .sign_in(&text(&args, "email"), &text(&args, "code"))
                .map_err(failure)?),
            "join" => out(
                match some_text(&args, "address").filter(|a| !a.trim().is_empty()) {
                    Some(address) => core.join_at(
                        &address,
                        &text(&args, "code"),
                        some_text(&args, "totp").as_deref(),
                    ),
                    None => core.join(&text(&args, "code"), some_text(&args, "totp").as_deref()),
                }
                .map_err(failure)?,
            ),
            "joinDoor" => out(core
                .join_door(
                    &text(&args, "slug"),
                    &text(&args, "code"),
                    some_text(&args, "totp").as_deref(),
                )
                .map_err(failure)?),
            "relink" => out(core
                .relink(
                    &text(&args, "space"),
                    &text(&args, "code"),
                    some_text(&args, "totp").as_deref(),
                )
                .map_err(failure)?),
            "profile" => out(core.profile().map_err(failure)?),
            "setProfile" => {
                let edit: ProfileEdit = whole(&args)?;
                out(core.set_profile(&edit).map_err(failure)?)
            }
            "setPicture" => out(core
                .set_picture(&path_of(&text(&args, "file")))
                .map_err(failure)?),
            "clearPicture" => out(core.clear_picture().map_err(failure)?),
            "setIcon" => done(core.set_icon(
                &text(&args, "space"),
                some_text(&args, "project").as_deref(),
                &path_of(&text(&args, "file")),
            )),
            "clearIcon" => done(core.clear_icon(
                &text(&args, "space"),
                some_text(&args, "project").as_deref(),
            )),
            "setSorts" => {
                let prefs: SortPrefs = whole(&args)?;
                out(core.set_sorts(&prefs).map_err(failure)?)
            }
            "setProjectOrder" => {
                let names: Vec<String> = take(&args, "names")?;
                done(core.set_project_order(&text(&args, "space"), &names))
            }
            "projectActivity" => out(core
                .project_activity(&text(&args, "space"))
                .map_err(failure)?),
            "addProject" => out(core
                .add_project(&text(&args, "space"), &text(&args, "project"))
                .map_err(failure)?),
            "archiveProject" => {
                let archived: bool = take(&args, "archived")?;
                done(core.archive_project(&text(&args, "space"), &text(&args, "project"), archived))
            }
            "codes" => out(core.codes(&text(&args, "space")).map_err(failure)?),
            "invite" => {
                let invite: Invite = take(&args, "invite")?;
                out(core
                    .invite(&text(&args, "space"), &invite)
                    .map_err(failure)?)
            }
            "relinkCode" => {
                let id: i64 = take(&args, "id")?;
                out(core
                    .relink_code(&text(&args, "space"), id)
                    .map_err(failure)?)
            }
            "setCodeRole" => {
                let id: i64 = take(&args, "id")?;
                let role: Role = take(&args, "role")?;
                out(core
                    .set_code_role(&text(&args, "space"), id, role)
                    .map_err(failure)?)
            }
            "revokeCode" => {
                let id: i64 = take(&args, "id")?;
                out(core
                    .revoke_code(&text(&args, "space"), id)
                    .map_err(failure)?)
            }
            "deleteCode" => {
                let id: i64 = take(&args, "id")?;
                done(core.delete_code(&text(&args, "space"), id))
            }
            "connections" => out(core.connections(&text(&args, "space")).map_err(failure)?),
            "endConnection" => {
                let id: i64 = take(&args, "id")?;
                done(core.end_connection(&text(&args, "space"), id))
            }
            "sharedConnections" => out(core.shared_connections().map_err(failure)?),
            "endSharedConnection" => {
                let id: i64 = take(&args, "id")?;
                done(core.end_shared_connection(id))
            }
            "addToConnection" => {
                let id: i64 = take(&args, "id")?;
                out(core
                    .add_to_connection(id, &text(&args, "space"))
                    .map_err(failure)?)
            }
            "removeFromConnection" => {
                let id: i64 = take(&args, "id")?;
                out(core
                    .remove_from_connection(id, &text(&args, "handle"))
                    .map_err(failure)?)
            }
            "done" => {
                let query: DoneQuery = whole(&args)?;
                out(core.done(&query).map_err(failure)?)
            }
            "cardMore" => {
                let card: CardRef = whole(&args)?;
                out(core.card_more(&card).map_err(failure)?)
            }
            "addLink" => {
                let card = Self::card_ref(&args)?;
                done(core.add_link(&card, &text(&args, "reference")))
            }
            "merge" => {
                let card = Self::card_ref(&args)?;
                out(core
                    .merge_cards(
                        &card.space,
                        std::slice::from_ref(&card.key),
                        &text(&args, "into"),
                    )
                    .map_err(failure)?)
            }
            "deleteCard" => {
                let card = Self::card_ref(&args)?;
                out(core.delete_card(&card).map_err(failure)?)
            }
            "pushToken" => out(core
                .set_push_token(
                    &text(&args, "token"),
                    &text(&args, "environment"),
                    &text(&args, "name"),
                )
                .map_err(failure)?),
            "pushProof" => out(core
                .prove_push(&text(&args, "challenge"))
                .map_err(failure)?),
            "signOut" => done(core.sign_out()),
            "signIns" => out(core.sign_ins().map_err(failure)?),
            "endSignIn" => out(core
                .end_sign_in(some_text(&args, "id").as_deref())
                .map_err(failure)?),
            "setAutoUpdate" => {
                let on: bool = take(&args, "on")?;
                done(core.set_auto_update(on))
            }
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "setupPerson" => {
                let (name, email) = core.setup_person();
                out(serde_json::json!({ "name": name, "email": email }))
            }
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "createSpace" => {
                let request: crate::setup::NewSpace = whole(&args)?;
                let program = crate::setup::installed()
                    .ok_or_else(|| Failure::new("Missing", crate::setup::MISSING))?;
                let events = Arc::clone(&self.events);
                let space = crate::setup::run(&program, &request, &move |step| {
                    events(step.to_string());
                })?;
                core.reread_config().map_err(failure)?;
                out(space)
            }
            "agentActivity" => out(core
                .agent_activity(&text(&args, "since"))
                .map_err(failure)?),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "updateState" => out(core.update_state()),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "checkUpdate" => out(core.check_for_updates().map_err(failure)?),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "installState" => out(core.install_state()),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "updateNow" => out(core.update_now().map_err(failure)?),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "restartToUpdate" => {
                let version = core.apply_staged_update().map_err(failure)?;
                if !cfg!(windows) || version.is_none() {
                    relaunch(&text(&args, "view"))?;
                }
                out(json!({ "version": version }))
            }
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "restartApp" => {
                relaunch(&text(&args, "view"))?;
                out(json!({ "restarting": true }))
            }
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "commandState" => Ok(crate::command::state()),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "installCommand" => crate::command::install(),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "refreshCommand" => crate::command::refresh(),
            #[cfg(not(any(target_os = "ios", target_os = "android")))]
            "dismissCommand" => crate::command::dismiss(),
            #[cfg(any(target_os = "ios", target_os = "android"))]
            "commandState" | "refreshCommand" => Ok(serde_json::json!({ "offer": false })),
            #[cfg(any(target_os = "ios", target_os = "android"))]
            "updateState" | "checkUpdate" | "restartToUpdate" | "installState" | "restartApp"
            | "updateNow" => Err(Failure::new(
                "Refused",
                "The store updates P99 on this device.",
            )),
            other => Err(bad(format!("P99's core doesn't know {other}."))),
        }
    }

    pub fn begin(&self) {
        self.core.begin();
    }

    pub fn at_once(&self, what: &str, args: Value, warm: bool) -> Option<Value> {
        if !AT_ONCE.contains(&what) {
            return None;
        }
        let about = if what == "cardLinks" {
            &Value::Null
        } else {
            &args
        };
        if warm && !self.at_hand(about) {
            return None;
        }
        self.call(what, args).ok()
    }

    fn at_hand(&self, args: &Value) -> bool {
        let Ok(held) = self.sample.try_read() else {
            return false;
        };
        let core = held.as_ref().unwrap_or(&self.core);
        match args.get("space").and_then(Value::as_str) {
            Some(space) => core.at_hand(space),
            None => core.space_slugs().iter().all(|slug| core.at_hand(slug)),
        }
    }

    pub fn note_open(&self) {
        #[cfg(not(any(target_os = "ios", target_os = "android")))]
        self.core.note_app_open();
    }

    pub fn apply_staged(&self) {
        #[cfg(not(any(target_os = "ios", target_os = "android")))]
        match self.core.apply_staged_update() {
            Ok(Some(_)) if cfg!(windows) => std::process::exit(0),
            Ok(_) => {}
            Err(why) => eprintln!("p99-app: {}", why.message),
        }
    }

    pub fn slow(&self, what: &str) -> bool {
        SLOW.contains(&what)
    }

    pub fn last_view(&self) -> Option<String> {
        std::fs::read_to_string(&self.view)
            .ok()
            .map(|link| link.trim().to_owned())
            .filter(|link| link.starts_with("p99://"))
    }

    pub fn notify(&self, space: &str, key: &str, title: &str, text: &str) {
        self.notices.send(space, key, title, text);
    }

    pub fn unnotify(&self, space: &str, key: &str) {
        self.notices.close(space, key);
    }

    pub fn local_link(&self, link: &str) -> String {
        let held = self
            .sample
            .read()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        held.as_ref().unwrap_or(&self.core).local_link(link)
    }

    pub fn keep_view(&self, link: &str) {
        if !link.starts_with("p99://") || self.in_sample() {
            return;
        }
        if let Some(dir) = self.view.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = p99_core::paths::write_private(&self.view, link.as_bytes());
    }
}

pub fn options() -> OpenOptions {
    OpenOptions {
        config: None,
        data: None,
        offline: std::env::var_os("P99_OFFLINE").is_some_and(|v| v == "1"),
    }
}

impl CoreEngine {
    fn guarded(&self, what: &str, args: Value) -> Result<Value, Failure> {
        std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| self.answer(what, args)))
            .unwrap_or_else(|_| Err(Failure::new("Store", "P99 couldn't read that.")))
    }

    fn every_board(core: &Core, args: &Value) -> Result<Value, Failure> {
        let mut base: BoardQuery = whole(&json!({
            "space": "",
            "projects": args.get("projects").cloned().unwrap_or(json!([])),
            "kinds": args.get("kinds").cloned().unwrap_or(json!([])),
            "marks": args.get("marks").cloned().unwrap_or(json!([])),
            "assignee": args.get("assignee").cloned().unwrap_or(Value::Null),
            "done": args.get("done").cloned().unwrap_or(Value::Null),
        }))?;
        let period = text(args, "period");
        let mut lanes: Vec<Value> = Vec::new();
        let mut read = Vec::new();
        let mut missed = Vec::new();
        let mut unread = Vec::new();
        let mut done_view = Value::Null;
        for space in core.spaces() {
            base.space = space.slug.clone();
            let board = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
                let board = out(core.board(&base).map_err(failure)?)?;
                if period.is_empty() {
                    return Ok((board, Value::Null));
                }
                let query = DoneQuery {
                    board: base.clone(),
                    period: period.clone(),
                    from: args.get("from").and_then(Value::as_str).map(str::to_owned),
                    to: args.get("to").and_then(Value::as_str).map(str::to_owned),
                };
                let view = core.done(&query).ok().map(out).transpose()?;
                Ok::<_, Failure>((board, view.unwrap_or(Value::Null)))
            }));
            let Ok(Ok((board, view))) = board else {
                missed.push(space.slug.clone());
                continue;
            };
            if board["read_at"].is_null() {
                unread.push(space.slug.clone());
            }
            read.push(space.slug.clone());
            if done_view.is_null() && !view.is_null() {
                done_view = json!({ "periods": view["periods"], "period": view["period"] });
            }
            for lane in board["lanes"].as_array().into_iter().flatten() {
                let word = lane["lane"].clone();
                let total = if word == "done" && !view.is_null() {
                    view["cards"].as_array().map_or(0, Vec::len)
                } else {
                    lane["total"].as_u64().unwrap_or(0) as usize
                };
                let mut cards = if word == "done" && !view.is_null() {
                    view["cards"].as_array().cloned().unwrap_or_default()
                } else {
                    lane["cards"].as_array().cloned().unwrap_or_default()
                };
                for card in &mut cards {
                    card["space"] = json!(space.slug);
                }
                match lanes.iter_mut().find(|l| l["lane"] == word) {
                    Some(have) => {
                        have["total"] = json!(have["total"].as_u64().unwrap_or(0) as usize + total);
                        have["cards"].as_array_mut().unwrap().extend(cards)
                    }
                    None => lanes.push(
                        json!({ "lane": word, "label": lane["label"], "cards": cards, "total": total }),
                    ),
                }
            }
        }
        for lane in &mut lanes {
            if let Some(cards) = lane["cards"].as_array_mut() {
                in_shared_order(cards);
            }
        }
        if let Some(most) = base.done {
            for lane in lanes
                .iter_mut()
                .filter(|l| l["lane"] == "done" && done_view.is_null())
            {
                let cards = lane["cards"].as_array_mut().unwrap();
                cards.sort_by(|a, b| b["done_at"].as_str().cmp(&a["done_at"].as_str()));
                cards.truncate(most);
            }
        }
        Ok(
            json!({ "lanes": lanes, "spaces": read, "missed": missed, "unread": unread, "done": done_view }),
        )
    }
}

fn in_shared_order(cards: &mut [Value]) {
    use p99_core::card::Lane;
    use p99_core::one_board::{Place, lane_order};
    fn placed(card: &Value) -> Place<'_> {
        let text = |field: &str| card[field].as_str().filter(|s| !s.is_empty());
        Place {
            lane: whole::<Lane>(&card["lane"]).unwrap_or(Lane::New),
            order: text("order"),
            key: text("key").unwrap_or_default(),
            done: text("done_at").unwrap_or_default(),
        }
    }
    cards.sort_by(|a, b| lane_order(&placed(a), &placed(b)));
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub fn relaunch_args(
    given: Vec<std::ffi::OsString>,
    pid: u32,
    view: &str,
) -> Vec<std::ffi::OsString> {
    let link = |arg: &std::ffi::OsString| {
        let shown = arg.to_string_lossy();
        shown.starts_with("p99://")
            || shown.starts_with("https://")
            || shown.starts_with("http://")
            || shown.starts_with("--after=")
    };
    let mut out: Vec<std::ffi::OsString> = given.into_iter().filter(|arg| !link(arg)).collect();
    out.push(format!("--after={pid}").into());
    if view.starts_with("p99://") {
        out.push(view.into());
    }
    out
}

#[cfg(not(any(target_os = "ios", target_os = "android")))]
fn relaunch(view: &str) -> Result<(), Failure> {
    let source = p99_core::update::shipped();
    let me = match p99_core::update::launcher(&source, "p99-app") {
        Some(launcher) => launcher,
        None => std::env::current_exe()
            .map(|exe| p99_core::update::installed::exe_path(&exe))
            .map_err(|why| Failure::new("Store", why.to_string()))?,
    };
    std::process::Command::new(me)
        .args(relaunch_args(
            std::env::args_os().skip(1).collect(),
            std::process::id(),
            view,
        ))
        .spawn()
        .map_err(|why| Failure::new("Store", why.to_string()))?;
    Ok(())
}

#[cfg(test)]
mod tests {
    #[cfg(not(any(target_os = "ios", target_os = "android")))]
    #[test]
    fn a_restart_waits_for_this_window_and_reopens_the_view_it_shows_not_the_link_it_started_with()
    {
        let given = vec!["--x".into(), "p99://card/OLD-1".into(), "--after=12".into()];
        let out: Vec<String> = super::relaunch_args(given, 77, "p99://card/BUG-12?space=juniper")
            .into_iter()
            .map(|arg| arg.to_string_lossy().into_owned())
            .collect();
        assert_eq!(
            out,
            ["--x", "--after=77", "p99://card/BUG-12?space=juniper"]
        );
    }

    use super::*;

    #[test]
    fn a_failure_never_echoes_the_code_totp_or_token_it_was_given() {
        let args = json!({ "code": " p99c-SECRET-11 ", "totp": "123456", "token": "cf-token-abcdef", "email": "ada@example.com" });
        let failure = Failure::new(
            "Refused",
            "Code p99c-SECRET-11 with 123456 and cf-token-abcdef was refused for ada@example.com",
        )
        .without(&secrets(&args));
        assert_eq!(
            failure.message,
            "Code … with … and … was refused for ada@example.com."
        );
        assert!(secrets(&json!({ "code": "12" })).is_empty());
    }
}

#[cfg(test)]
mod order_tests {
    use super::*;

    #[test]
    fn the_shared_column_reads_by_the_place_every_space_gives_its_cards() {
        let mut cards: Vec<Value> = [
            ("acme", "TSK-1", Some("a1")),
            ("acme", "TSK-2", Some("a3")),
            ("lab", "TSK-9", None),
            ("lab", "TSK-3", Some("a0")),
            ("lab", "TSK-4", Some("a2")),
        ]
        .into_iter()
        .map(|(space, key, order)| json!({ "space": space, "key": key, "lane": "planned", "order": order }))
        .collect();
        in_shared_order(&mut cards);
        let keys: Vec<&str> = cards.iter().filter_map(|c| c["key"].as_str()).collect();
        assert_eq!(keys, ["TSK-9", "TSK-3", "TSK-1", "TSK-4", "TSK-2"]);
    }
}

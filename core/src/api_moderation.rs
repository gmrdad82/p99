use std::path::PathBuf;

use serde::{Deserialize, Serialize};

use super::{CardRef, Core, CoreError, ErrorKind, Event, config_error, invalid};
use crate::blocks::{Across, Missed};
use crate::client::Client;
use crate::secret::Secret;

pub const REPORT_REASONS: [&str; 3] = ["spam", "abuse", "other"];
pub const NOTE_MOST: usize = 500;
pub const EXCERPT_MOST: usize = 140;
pub const REPORT_OFFLINE: &str = "Reporting needs a connection. Try again when you're online.";
pub const BLOCK_OFFLINE: &str = "Blocking needs a connection. Try again when you're online.";
pub const DELETE_OFFLINE: &str =
    "Deleting a comment needs a connection. Try again when you're online.";
pub const PROFILE_OFFLINE: &str =
    "Deleting your profile needs a connection. Try again when you're online.";
pub const NOT_SIGNED_IN: &str = "You're not signed in by e-mail, so there is no shared profile to delete on this device. Sign in with your e-mail first.";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct NewReport {
    #[serde(default)]
    pub comment: Option<i64>,
    pub reason: String,
    #[serde(default)]
    pub note: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportPerson {
    #[serde(default)]
    pub username: Option<String>,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub name: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReportView {
    pub id: i64,
    #[serde(default)]
    pub space: String,
    pub key: String,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub title: String,
    #[serde(default)]
    pub comment: Option<i64>,
    #[serde(default)]
    pub excerpt: Option<String>,
    #[serde(default)]
    pub author: Option<ReportPerson>,
    pub reason: String,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub note: String,
    pub at: String,
    pub state: String,
    #[serde(default)]
    pub by: Option<ReportPerson>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reported {
    pub report: ReportView,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub said: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeletedComment {
    pub key: String,
    pub comment: i64,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub files: u64,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub reports: u64,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct BlockView {
    pub username: String,
    pub name: String,
    pub avatar: Option<PathBuf>,
    pub spaces: Vec<String>,
    pub at: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct DeletedProfile {
    pub email: String,
    pub left: Vec<String>,
    pub kept: Vec<String>,
    pub sample: bool,
}

pub fn checked(report: &NewReport) -> Result<NewReport, String> {
    let reason = report.reason.trim().to_lowercase();
    if !REPORT_REASONS.contains(&reason.as_str()) {
        return Err(format!(
            "{} is not a reason: spam, abuse or other",
            report.reason.trim()
        ));
    }
    if let Some(id) = report.comment
        && id <= 0
    {
        return Err(format!("{id} is not a comment id"));
    }
    let note = report
        .note
        .as_deref()
        .map(str::trim)
        .filter(|n| !n.is_empty())
        .map(str::to_owned);
    if note
        .as_deref()
        .is_some_and(|n| n.chars().count() > NOTE_MOST)
    {
        return Err(format!("a note is at most {NOTE_MOST} characters"));
    }
    Ok(NewReport {
        comment: report.comment,
        reason,
        note,
    })
}

pub fn excerpt(body: &str) -> String {
    let flat = body.split_whitespace().collect::<Vec<_>>().join(" ");
    flat.chars().take(EXCERPT_MOST).collect()
}

pub fn reached(why: String, offline: &str) -> CoreError {
    if let Some(paused) = super::paused(&why) {
        paused
    } else if why.starts_with("cannot reach ") || crate::client::server_trouble(&why) {
        CoreError::new(ErrorKind::Offline, offline)
    } else {
        CoreError::new(ErrorKind::Refused, crate::card::refusal(why))
    }
}

fn missed(missed: Missed) -> CoreError {
    match missed {
        Missed::Invalid(why) => invalid(why),
        Missed::Space(why) => reached(why, BLOCK_OFFLINE),
    }
}

fn session_only(account: &crate::config::Account) -> bool {
    account.session.as_ref().is_some_and(|s| !s.is_empty()) && account.key.is_empty()
}

fn forget_session(account: &crate::config::Account) {
    if let Some(Secret::Text(text)) = &account.session
        && let Some(name) = crate::keychain::named(text)
    {
        let _ = crate::keychain::forget(name);
    }
}

impl Core {
    fn moderated(&self, space: &str, offline: &str) -> Result<Client, CoreError> {
        self.known(space)?;
        if self.offline {
            return Err(CoreError::new(ErrorKind::Offline, offline));
        }
        Client::for_account(&self.config(), space, &None).map_err(config_error)
    }

    fn my_usernames(&self) -> Vec<String> {
        let mut mine: Vec<String> = self.heard().usernames.values().cloned().collect();
        mine.extend(self.person().map(|p| p.username));
        mine.retain(|u| !u.is_empty());
        mine
    }

    pub(crate) fn blocked_in(&self, space: &str) -> Vec<String> {
        crate::blocks::of(&self.local, space)
    }

    fn block_view(&self, across: Across) -> BlockView {
        let avatar = across.spaces.iter().find_map(|space| {
            self.people(space)
                .ok()?
                .into_iter()
                .find(|p| p.username.eq_ignore_ascii_case(&across.username))?
                .avatar
        });
        BlockView {
            username: across.username,
            name: across.name,
            avatar,
            spaces: across.spaces,
            at: across.at,
        }
    }

    pub fn report(&self, card: &CardRef, report: &NewReport) -> Result<Reported, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.report(card, report);
        }
        let report = checked(report).map_err(invalid)?;
        let number = self.number_of(&card.space, &card.key)?;
        let client = self.moderated(&card.space, REPORT_OFFLINE)?;
        let mut done = client
            .report(&number, &report)
            .map_err(|why| reached(why, REPORT_OFFLINE))?;
        done.report.space = card.space.clone();
        Ok(done)
    }

    pub fn reports(&self, space: &str, all: bool) -> Result<Vec<ReportView>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.reports(space, all);
        }
        let client = self.moderated(space, REPORT_OFFLINE)?;
        let mut found = client
            .reports(all)
            .map_err(|why| reached(why, REPORT_OFFLINE))?;
        for report in &mut found {
            report.space = space.to_owned();
        }
        Ok(found)
    }

    pub fn dismiss_report(&self, space: &str, id: i64) -> Result<ReportView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.dismiss_report(space, id);
        }
        if id <= 0 {
            return Err(invalid(format!("{id} is not a report id")));
        }
        let client = self.moderated(space, REPORT_OFFLINE)?;
        let mut done = client
            .dismiss_report(id)
            .map_err(|why| reached(why, REPORT_OFFLINE))?;
        done.space = space.to_owned();
        Ok(done)
    }

    pub fn delete_comment(
        &self,
        card: &CardRef,
        comment: i64,
    ) -> Result<DeletedComment, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.delete_comment(card, comment);
        }
        if comment <= 0 {
            return Err(invalid(format!("{comment} is not a comment id")));
        }
        let number = self.number_of(&card.space, &card.key)?;
        let client = self.moderated(&card.space, DELETE_OFFLINE)?;
        let done = client
            .delete_comment(&number, comment)
            .map_err(|why| reached(why, DELETE_OFFLINE))?;
        (self.listener)(Event::CardChanged {
            space: card.space.clone(),
            key: done.key.clone(),
        });
        self.changed(&card.space);
        Ok(done)
    }

    pub fn block(&self, username: &str) -> Result<BlockView, CoreError> {
        self.set_block(username, true)
    }

    pub fn unblock(&self, username: &str) -> Result<BlockView, CoreError> {
        self.set_block(username, false)
    }

    fn set_block(&self, username: &str, on: bool) -> Result<BlockView, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_block(username, on);
        }
        let username =
            crate::blocks::username_of(username, &self.my_usernames()).map_err(missed)?;
        if self.offline {
            return Err(CoreError::new(ErrorKind::Offline, BLOCK_OFFLINE));
        }
        let config = self.config();
        let took = crate::blocks::set(&config, &self.local, &username, on, None, |slug| {
            Client::for_account(&config, slug, &None)
        })
        .map_err(missed)?;
        for space in &took.spaces {
            (self.listener)(Event::BoardChanged {
                space: space.clone(),
            });
            (self.listener)(Event::WaitingChanged {
                space: space.clone(),
            });
        }
        Ok(self.block_view(took))
    }

    pub fn blocked(&self) -> Result<Vec<BlockView>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.blocked();
        }
        let config = self.config();
        let found = if self.offline {
            crate::blocks::listed(&self.local, None)
        } else {
            crate::blocks::refresh(&config, &self.local, None, |slug| {
                Client::for_account(&config, slug, &None)
            })
        };
        Ok(found
            .into_iter()
            .map(|across| self.block_view(across))
            .collect())
    }

    pub fn delete_profile(&self) -> Result<DeletedProfile, CoreError> {
        if let Some(demo) = &self.demo {
            return Ok(demo.delete_profile());
        }
        let config = self.config();
        let token = crate::door::token_of(&config)
            .ok_or_else(|| CoreError::new(ErrorKind::Refused, NOT_SIGNED_IN))?;
        if self.offline {
            return Err(CoreError::new(ErrorKind::Offline, PROFILE_OFFLINE));
        }
        let door = crate::door::id_of(&config).map_err(|why| reached(why, PROFILE_OFFLINE))?;
        let email = crate::door::delete_profile_at(&door, &token)
            .map_err(|why| reached(why, PROFILE_OFFLINE))?;
        if let Some(held) = crate::push::held(self.local.dir()) {
            crate::push::forget_all(&config, &held.token);
            crate::push::drop_held(self.local.dir());
        }
        let (left, kept): (Vec<String>, Vec<String>) = config
            .accounts
            .keys()
            .cloned()
            .partition(|slug| session_only(&config.accounts[slug]));
        self.keep_config(|config| {
            crate::door::forget(config);
            for slug in &left {
                if let Some(account) = config.accounts.remove(slug) {
                    forget_session(&account);
                }
            }
            if config
                .default_account
                .as_ref()
                .is_some_and(|d| left.contains(d))
            {
                config.default_account = kept.first().cloned();
            }
        })?;
        self.start();
        let held: Vec<&str> = kept.iter().map(String::as_str).collect();
        let _ = self.local.keep_only(&held);
        let _ = crate::blocks::keep_only(&self.local, &held);
        let _ = self.local.forget_profile();
        (self.listener)(Event::SpacesChanged);
        for space in &left {
            (self.listener)(Event::BoardChanged {
                space: space.clone(),
            });
        }
        Ok(DeletedProfile {
            email,
            left,
            kept,
            sample: false,
        })
    }
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::{Path, PathBuf};
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use serde_json::json;

    use super::stub::{Reply, Req, Stub};
    use super::*;
    use crate::api::OpenOptions;

    static NEXT: AtomicUsize = AtomicUsize::new(0);

    struct Home {
        dir: PathBuf,
        core: Core,
        heard: Arc<Mutex<Vec<Event>>>,
    }

    impl Home {
        fn config(&self) -> crate::config::Config {
            crate::config::Config::load_from(&self.dir.join(".config/p99/config.toml")).unwrap()
        }

        fn heard(&self) -> Vec<Event> {
            self.heard.lock().unwrap().clone()
        }
    }

    fn copy_tree(from: &Path, to: &Path) {
        fs::create_dir_all(to).unwrap();
        for entry in fs::read_dir(from).unwrap() {
            let entry = entry.unwrap();
            let target = to.join(entry.file_name());
            if entry.file_type().unwrap().is_dir() {
                copy_tree(&entry.path(), &target);
            } else {
                fs::copy(entry.path(), &target).unwrap();
                #[cfg(unix)]
                {
                    use std::os::unix::fs::PermissionsExt;
                    fs::set_permissions(&target, fs::Permissions::from_mode(0o600)).unwrap();
                }
            }
        }
    }

    fn home(acme: &str, lab: &str, door: &str, online: bool) -> Home {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest.join("tmp").join("api-moderation").join(format!(
            "{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        copy_tree(&manifest.join("tests/fixtures/home-4.2.16"), &dir);
        let config = dir.join(".config/p99/config.toml");
        let text = fs::read_to_string(&config)
            .unwrap()
            .replace(
                "token = \"made-up-door-token\"",
                &format!("token = \"made-up-door-token\"\naddress = \"{door}\""),
            )
            .replace(
                "url = \"https://p99.example.com\"",
                &format!("url = \"{acme}\""),
            )
            .replace(
                "url = \"https://p99.lab.example.com\"\n\n[spaces.lab.key]\nenv = \"P99_LAB_KEY\"",
                &format!("url = \"{lab}/_p99\"\nkey = \"{}\"", super::stub::KEY),
            );
        fs::write(&config, text).unwrap();
        let heard = Arc::new(Mutex::new(Vec::new()));
        let keep = Arc::clone(&heard);
        let mut core = Core::open(
            OpenOptions {
                config: Some(config),
                data: Some(dir.join(".local/share/p99")),
                offline: true,
            },
            move |event| keep.lock().unwrap().push(event),
        )
        .unwrap();
        core.offline = !online;
        Home { dir, core, heard }
    }

    fn card(key: &str) -> CardRef {
        CardRef {
            space: "acme".into(),
            key: key.into(),
        }
    }

    fn view(id: i64, state: &str) -> serde_json::Value {
        json!({"id": id, "key": "BUG-1", "title": "Checkout button does nothing", "comment": 7,
            "excerpt": "Seen on Safari too.", "author": {"username": "grace", "name": "Grace Hopper"},
            "reason": "spam", "note": "", "at": "2026-12-19T09:15:00Z", "state": state,
            "by": {"username": "ada", "name": "Ada Lovelace"}})
    }

    fn worker(req: &Req) -> Reply {
        let path = req.path.replace("/_p99/v1/", "/api/");
        let path = path.as_str();
        match (req.method.as_str(), path) {
            ("POST", "/api/cards/1/report") => Reply::json(
                201,
                json!({"report": view(3, "open"), "said": "Thanks. The Owners of Acme will look at it. Only they see that it came from you."}),
            ),
            ("POST", "/api/cards/2/report") => {
                Reply::problem(429, "today's limit of reports is reached")
            }
            ("GET", "/api/reports") if req.param("all") == Some("1") => {
                Reply::ok(json!({"reports": [view(3, "open"), view(2, "dismissed")]}))
            }
            ("GET", "/api/reports") => Reply::ok(json!({"reports": [view(3, "open")]})),
            ("POST", "/api/reports/3/dismiss") => {
                Reply::ok(json!({"report": view(3, "dismissed")}))
            }
            ("POST", "/api/reports/4/dismiss") => Reply::problem(403, "only an Owner may do this"),
            ("DELETE", "/api/cards/1/comments/7") => {
                Reply::ok(json!({"key": "BUG-1", "comment": 7, "files": 0, "reports": 1}))
            }
            ("PUT", "/api/blocks/grace") => Reply::ok(
                json!({"blocked": {"username": "grace", "name": "Grace Hopper", "at": "2026-12-19T10:00:00Z"}}),
            ),
            ("PUT", "/api/blocks/ada") => Reply::problem(400, "you can't block yourself"),
            ("DELETE", "/api/blocks/grace") => Reply::ok(json!({"unblocked": "grace"})),
            ("GET", "/api/blocks") => Reply::ok(json!({"blocked": [
                {"username": "grace", "name": "Grace Hopper", "at": "2026-12-19T10:00:00Z"}]})),
            _ => Reply::problem(404, "no such person"),
        }
    }

    #[test]
    fn a_report_is_checked_before_any_network_and_sent_to_the_card_s_route() {
        let stub = Stub::new(worker);
        let lab = Stub::new(|_| Reply::problem(500, "the lab must not be asked"));
        let h = home(&stub.base, &lab.base, &Stub::closed(), true);
        for (reason, note) in [("rude", None), ("spam", Some("x".repeat(NOTE_MOST + 1)))] {
            let err = h
                .core
                .report(
                    &card("BUG-1"),
                    &NewReport {
                        comment: None,
                        reason: reason.into(),
                        note,
                    },
                )
                .unwrap_err();
            assert_eq!(err.kind, ErrorKind::Invalid, "{}", err.message);
        }
        assert!(stub.seen().is_empty());
        let done = h
            .core
            .report(
                &card("BUG-1"),
                &NewReport {
                    comment: Some(7),
                    reason: " Spam ".into(),
                    note: Some("  twice  ".into()),
                },
            )
            .unwrap();
        assert_eq!(done.report.space, "acme");
        assert_eq!(done.report.id, 3);
        assert_eq!(done.report.author.as_ref().unwrap().name, "Grace Hopper");
        assert!(done.said.starts_with("Thanks. The Owners of Acme"));
        let sent = stub.call("POST", "/api/cards/1/report");
        assert_eq!(
            sent.json(),
            json!({"comment": 7, "reason": "spam", "note": "twice"})
        );
        let limit = h
            .core
            .report(
                &card("FTR-2"),
                &NewReport {
                    reason: "abuse".into(),
                    ..NewReport::default()
                },
            )
            .unwrap_err();
        assert_eq!(limit.kind, ErrorKind::Refused);
        assert_eq!(
            limit.message,
            crate::said::said("today's limit of reports is reached")
        );
        let away = home(&Stub::closed(), &lab.base, &Stub::closed(), true);
        let offline = home(&stub.base, &lab.base, &Stub::closed(), false);
        for core in [&away.core, &offline.core] {
            let err = core
                .report(
                    &card("BUG-1"),
                    &NewReport {
                        reason: "spam".into(),
                        ..NewReport::default()
                    },
                )
                .unwrap_err();
            assert_eq!(err.kind, ErrorKind::Offline);
            assert_eq!(err.message, REPORT_OFFLINE);
        }
        assert!(lab.seen().is_empty());
    }

    #[test]
    fn an_owner_lists_and_dismisses_reports_and_deletes_a_flagged_comment() {
        let stub = Stub::new(worker);
        let h = home(&stub.base, &Stub::closed(), &Stub::closed(), true);
        let open = h.core.reports("acme", false).unwrap();
        assert_eq!(open.len(), 1);
        assert_eq!(open[0].space, "acme");
        assert_eq!(open[0].by.as_ref().unwrap().name, "Ada Lovelace");
        let all = h.core.reports("acme", true).unwrap();
        assert_eq!(
            all.iter().map(|r| r.state.as_str()).collect::<Vec<_>>(),
            ["open", "dismissed"]
        );
        assert_eq!(h.core.dismiss_report("acme", 3).unwrap().state, "dismissed");
        let refused = h.core.dismiss_report("acme", 4).unwrap_err();
        assert_eq!(refused.kind, ErrorKind::Refused);
        assert_eq!(
            refused.message,
            crate::said::said("only an Owner may do this")
        );
        assert_eq!(
            h.core.reports("nowhere", false).unwrap_err().kind,
            ErrorKind::NoSpace
        );
        let done = h.core.delete_comment(&card("BUG-1"), 7).unwrap();
        assert_eq!(
            (done.key.as_str(), done.comment, done.reports),
            ("BUG-1", 7, 1)
        );
        assert_eq!(stub.calls("DELETE", "/api/cards/1/comments/7").len(), 1);
        let heard = h.heard();
        assert!(heard.contains(&Event::CardChanged {
            space: "acme".into(),
            key: "BUG-1".into()
        }));
        assert!(heard.contains(&Event::BoardChanged {
            space: "acme".into()
        }));
        assert_eq!(
            h.core.delete_comment(&card("BUG-1"), 0).unwrap_err().kind,
            ErrorKind::Invalid
        );
        let offline = home(&stub.base, &Stub::closed(), &Stub::closed(), false);
        let err = offline.core.delete_comment(&card("BUG-1"), 7).unwrap_err();
        assert_eq!(
            (err.kind, err.message.as_str()),
            (ErrorKind::Offline, DELETE_OFFLINE)
        );
    }

    #[test]
    fn blocking_takes_where_the_person_is_marks_their_comments_and_is_kept_for_every_read() {
        let stub = Stub::new(worker);
        let lab = Stub::new(worker);
        let h = home(&stub.base, &lab.base, &Stub::closed(), true);
        let comment = |h: &Home| h.core.card(&card("BUG-1")).unwrap().comments[0].clone();
        assert!(!comment(&h).blocked);
        let took = h.core.block("@Grace").unwrap();
        assert_eq!(took.username, "grace");
        assert_eq!(took.name, "Grace Hopper");
        assert_eq!(took.spaces, ["acme", "lab"]);
        assert_eq!(took.at, "2026-12-19T10:00:00Z");
        assert!(lab.calls("PUT", "/_p99/v1/blocks/grace")[0].signed);
        assert_eq!(stub.calls("PUT", "/api/blocks/grace").len(), 1);
        assert!(comment(&h).blocked);
        let kept =
            fs::read_to_string(h.dir.join(".local/share/p99").join(crate::blocks::FILE)).unwrap();
        assert!(kept.contains("\"grace\""), "{kept}");
        for event in [
            Event::BoardChanged {
                space: "acme".into(),
            },
            Event::WaitingChanged {
                space: "acme".into(),
            },
        ] {
            assert!(h.heard().contains(&event), "{event:?}");
        }
        let myself = h.core.block("ada").unwrap_err();
        assert_eq!(
            (myself.kind, myself.message.as_str()),
            (ErrorKind::Invalid, crate::blocks::MYSELF)
        );
        let nobody = h.core.block("nobody").unwrap_err();
        assert_eq!(nobody.kind, ErrorKind::Invalid);
        assert_eq!(nobody.message, crate::blocks::no_one("nobody"));
        assert_eq!(h.core.block(" ").unwrap_err().kind, ErrorKind::Invalid);
        let listed = h.core.blocked().unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].spaces, ["acme", "lab"]);
        let back = h.core.unblock("grace").unwrap();
        assert_eq!(back.spaces, ["acme", "lab"]);
        assert_eq!(back.name, "Grace Hopper");
        assert!(!comment(&h).blocked);
        let offline = home(&stub.base, &lab.base, &Stub::closed(), false);
        let err = offline.core.block("grace").unwrap_err();
        assert_eq!(
            (err.kind, err.message.as_str()),
            (ErrorKind::Offline, BLOCK_OFFLINE)
        );
        assert!(offline.core.blocked().unwrap().is_empty());
    }

    #[test]
    fn deleting_the_profile_signs_out_and_leaves_only_the_spaces_joined_by_a_session() {
        let space = Stub::new(worker);
        let lab = Stub::new(worker);
        let door = Stub::new(|req| {
            if req.is("DELETE", "/id/api/profile")
                && req.header("authorization") == Some("Bearer made-up-door-token")
            {
                Reply::ok(json!({"email": "ada@example.com"}))
            } else {
                Reply::problem(401, "sign in again")
            }
        });
        let offline = home(&space.base, &lab.base, &door.base, false);
        let err = offline.core.delete_profile().unwrap_err();
        assert_eq!(
            (err.kind, err.message.as_str()),
            (ErrorKind::Offline, PROFILE_OFFLINE)
        );
        let h = home(&space.base, &lab.base, &door.base, true);
        let data = h.dir.join(".local/share/p99");
        fs::write(data.join("profile.json"), b"{\"profile\": {}}").unwrap();
        assert!(h.core.local.copy("acme").unwrap().is_some());
        let done = h.core.delete_profile().unwrap();
        assert_eq!(
            done,
            DeletedProfile {
                email: "ada@example.com".into(),
                left: vec!["acme".into()],
                kept: vec!["lab".into()],
                sample: false,
            }
        );
        assert_eq!(door.calls("DELETE", "/id/api/profile").len(), 1);
        let config = h.config();
        assert!(config.door.token.is_empty());
        assert_eq!(config.accounts.keys().cloned().collect::<Vec<_>>(), ["lab"]);
        assert_eq!(config.default_account.as_deref(), Some("lab"));
        assert!(h.core.local.copy("acme").unwrap().is_none());
        assert!(!data.join("profile.json").exists());
        assert!(h.core.signed_in().is_none());
        assert!(h.heard().contains(&Event::SpacesChanged));
        let again = h.core.delete_profile().unwrap_err();
        assert_eq!(
            (again.kind, again.message.as_str()),
            (ErrorKind::Refused, NOT_SIGNED_IN)
        );
    }
}

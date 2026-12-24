use std::path::PathBuf;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{Core, CoreError, ErrorKind, Event, config_error, from_door, invalid};
use crate::client::Client;
use crate::one_board::Role;
use crate::wire::{Code, Grant, Minted, NewCode, Relink};

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct CodeEntry {
    pub id: i64,
    pub name: String,
    pub email: String,
    pub role: Role,
    pub state: String,
    pub projects: Option<Vec<String>>,
    pub created_at: String,
    pub last_used_at: Option<String>,
    pub username: Option<String>,
    pub avatar: Option<PathBuf>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Invite {
    pub name: String,
    pub email: String,
    pub role: Role,
    #[serde(default)]
    pub projects: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Handover {
    pub why: String,
    pub links: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Invited {
    pub code: CodeEntry,
    pub mailed: bool,
    pub handover: Option<Handover>,
}

fn state_of(code: &Code) -> &'static str {
    if code.revoked_at.is_some() {
        "revoked"
    } else if code.last_used_at.is_none() {
        "pending"
    } else {
        "active"
    }
}

fn why_unmailed(mail: Option<&str>) -> String {
    match mail {
        Some("off") | Some("skipped") | None => {
            "this space sends no mail, so hand the link over yourself".to_owned()
        }
        Some(other) => format!("the mail was not sent ({other}), so hand the link over yourself"),
    }
}

impl Core {
    fn people_changed(&self, space: &str) {
        (self.listener)(Event::BoardChanged {
            space: space.to_owned(),
        });
    }

    pub(super) fn owner_reach(&self, space: &str) -> Result<Client, CoreError> {
        self.known(space)?;
        if self.offline {
            return Err(CoreError::new(
                ErrorKind::Offline,
                "P99 was opened offline, so nothing can be sent",
            ));
        }
        Client::for_account(&self.config(), space, &None)
            .map(|client| client.keeping(self.local.clone()))
            .map_err(config_error)
    }

    fn entry(&self, space: &str, code: &Code) -> CodeEntry {
        let known = self.people(space).unwrap_or_default();
        let person = known
            .iter()
            .find(|p| !code.name.is_empty() && p.name.eq_ignore_ascii_case(code.name.trim()));
        CodeEntry {
            id: code.id,
            name: code.name.clone(),
            email: code.email.clone(),
            role: code.role(),
            state: state_of(code).to_owned(),
            projects: code
                .grant
                .as_ref()
                .filter(|g| !g.space)
                .map(|g| g.projects.clone()),
            created_at: code.created_at.clone(),
            last_used_at: code.last_used_at.clone(),
            username: person.map(|p| p.username.clone()),
            avatar: person.and_then(|p| p.avatar.clone()),
        }
    }

    fn invited(&self, space: &str, minted: Minted) -> Invited {
        let mailed = minted.mail.as_deref() == Some("sent");
        let handover = (!mailed).then(|| Handover {
            why: why_unmailed(minted.mail.as_deref()),
            links: minted.board.iter().cloned().collect(),
        });
        self.people_changed(space);
        Invited {
            code: self.entry(space, &minted.code),
            mailed,
            handover,
        }
    }

    pub fn codes(&self, space: &str) -> Result<Vec<CodeEntry>, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.codes(space);
        }
        let client = self.owner_reach(space)?;
        let codes = client.codes().map_err(from_door)?;
        Ok(codes.iter().map(|c| self.entry(space, c)).collect())
    }

    pub fn invite(&self, space: &str, invite: &Invite) -> Result<Invited, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.invite(space, invite);
        }
        let name = invite.name.trim();
        let email = invite.email.trim();
        if name.is_empty() {
            return Err(invalid("say the person's name"));
        }
        if !email.contains('@') || email.starts_with('@') || email.ends_with('@') {
            return Err(invalid("that is not an e-mail address"));
        }
        let projects: Vec<String> = invite
            .projects
            .iter()
            .map(|p| p.trim().to_owned())
            .filter(|p| !p.is_empty())
            .collect();
        let grant = if projects.is_empty() {
            Grant::whole()
        } else {
            Grant::of(projects)
        };
        let client = self.owner_reach(space)?;
        let minted = client
            .mint(&NewCode {
                client_uid: crate::client::uid(),
                name: name.to_owned(),
                email: email.to_owned(),
                grant,
                role: invite.role,
                totp: false,
                mail: true,
            })
            .map_err(from_door)?;
        if minted.secret.is_none() {
            return Err(invalid(
                "this invite was already sent; delete it and invite again",
            ));
        }
        Ok(self.invited(space, minted))
    }

    pub fn relink_code(&self, space: &str, id: i64) -> Result<Invited, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.relink_code(space, id);
        }
        let client = self.owner_reach(space)?;
        let minted = client
            .relink(
                id,
                &Relink {
                    client_uid: crate::client::uid(),
                    new_totp: false,
                    mail: true,
                },
            )
            .map_err(from_door)?;
        Ok(self.invited(space, minted))
    }

    pub fn set_code_role(&self, space: &str, id: i64, role: Role) -> Result<CodeEntry, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.set_code_role(space, id, role);
        }
        let client = self.owner_reach(space)?;
        let code = client.set_code(id, None, Some(role)).map_err(from_door)?;
        self.people_changed(space);
        Ok(self.entry(space, &code))
    }

    pub fn revoke_code(&self, space: &str, id: i64) -> Result<CodeEntry, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.revoke_code(space, id);
        }
        let client = self.owner_reach(space)?;
        let code = client.revoke(id).map_err(from_door)?;
        self.people_changed(space);
        Ok(self.entry(space, &code))
    }

    pub fn delete_code(&self, space: &str, id: i64) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.delete_code(space, id);
        }
        let client = self.owner_reach(space)?;
        let code = client
            .codes()
            .map_err(from_door)?
            .into_iter()
            .find(|c| c.id == id)
            .ok_or_else(|| CoreError::new(ErrorKind::Refused, format!("no such invite {id}")))?;
        code.deletable()
            .map_err(|why| CoreError::new(ErrorKind::Refused, why))?;
        if code.revoked_at.is_none() {
            client.revoke(id).map_err(from_door)?;
        }
        let _: Value = client
            .json("DELETE", &format!("/v1/codes/{id}"), None)
            .map_err(from_door)?;
        self.people_changed(space);
        Ok(())
    }
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;
    use std::sync::atomic::{AtomicUsize, Ordering};
    use std::sync::{Arc, Mutex};

    use serde_json::json;

    use super::stub::{Reply, Stub};
    use super::*;
    use crate::api::OpenOptions;

    static NEXT: AtomicUsize = AtomicUsize::new(0);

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

    fn home(url: &str, online: bool) -> (Core, Arc<Mutex<Vec<Event>>>) {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest.join("tmp").join("api-people").join(format!(
            "{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        let _ = fs::remove_dir_all(&dir);
        copy_tree(&manifest.join("tests/fixtures/home-4.2.16"), &dir);
        let config = dir.join(".config/p99/config.toml");
        let text = fs::read_to_string(&config).unwrap().replace(
            "url = \"https://p99.example.com\"",
            &format!("url = \"{url}\""),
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
        (core, heard)
    }

    fn code(id: i64, name: &str, used: bool, revoked: bool) -> Value {
        json!({
            "id": id, "name": name, "email": format!("{}@example.com", name.split(' ').next().unwrap().to_lowercase()),
            "role": "editor", "grant": {"space": false, "projects": ["Shop"]}, "hint": "abcd",
            "created_at": "2026-12-01T09:00:00Z", "created_by": "ada@example.com",
            "last_used_at": used.then_some("2026-12-02T09:00:00Z"),
            "revoked_at": revoked.then_some("2026-12-03T09:00:00Z"),
        })
    }

    #[test]
    fn a_space_over_its_daily_limit_answers_the_pause_not_a_refusal() {
        for message in [
            crate::reach::PAUSE,
            "This space is taking a break until 00:00 UTC. It has used today's free allowance. Your cards are safe, and it comes back by itself.",
            "This space's Cloudflare account reached its free daily D1 read limit, not a P99 problem; it works again at 00:00 UTC. The limit is the Cloudflare account's, shared with anything else on it: raise it on its Cloudflare plan",
        ] {
            let stub = Stub::new(move |_| {
                Reply::json(
                    503,
                    json!({"error": "limit", "message": message, "limit": true, "space": {"slug": "acme", "name": "Acme"}}),
                )
            });
            let (core, _) = home(&stub.base, true);
            let error = core.codes("acme").unwrap_err();
            assert_eq!(error.kind, ErrorKind::Paused, "{message}");
            assert_eq!(error.message, crate::reach::PAUSE);
        }
    }

    #[test]
    fn codes_say_pending_active_or_revoked_and_carry_the_person_they_reach() {
        let stub = Stub::new(|_| {
            Reply::ok(json!({"codes": [
                code(3, "Grace Hopper", true, false),
                code(2, "Mary Somerville", false, false),
                code(1, "Grace Hopper", true, true),
            ]}))
        });
        let (core, _) = home(&stub.base, true);
        let codes = core.codes("acme").unwrap();
        let states: Vec<&str> = codes.iter().map(|c| c.state.as_str()).collect();
        assert_eq!(states, ["active", "pending", "revoked"]);
        assert_eq!(codes[0].username.as_deref(), Some("grace"));
        assert_eq!(codes[1].username, None);
        assert_eq!(codes[0].projects.as_deref(), Some(&["Shop".to_owned()][..]));
        stub.call("GET", "/api/codes");
    }

    #[test]
    fn an_invite_is_mailed_and_its_link_stays_hidden_unless_no_mail_went() {
        let mail = Arc::new(Mutex::new("sent"));
        let said = Arc::clone(&mail);
        let stub = Stub::new(move |req| {
            let body = req.json();
            let mut out = json!({
                "code": code(7, body["name"].as_str().unwrap(), false, false),
                "secret": "abcdefghjkmn",
                "board": "https://p99.example.com/acme?p99=abcdefghjkmn",
                "mail": *said.lock().unwrap(),
            });
            out["code"]["role"] = body["role"].clone();
            Reply::ok(out)
        });
        let (core, heard) = home(&stub.base, true);
        let invite = Invite {
            name: "Mary Somerville".into(),
            email: "mary@example.com".into(),
            role: Role::Viewer,
            projects: vec!["Shop".into(), " ".into()],
        };
        let sent = core.invite("acme", &invite).unwrap();
        assert!(sent.mailed && sent.handover.is_none());
        assert_eq!(sent.code.role, Role::Viewer);
        let body = stub.calls("POST", "/api/codes")[0].json();
        assert_eq!(body["mail"], json!(true));
        assert_eq!(body["grant"], json!({"projects": ["Shop"]}));
        assert!(heard.lock().unwrap().contains(&Event::BoardChanged {
            space: "acme".into()
        }));
        *mail.lock().unwrap() = "off";
        let kept = core.invite("acme", &invite).unwrap();
        assert!(!kept.mailed);
        let handover = kept.handover.unwrap();
        assert_eq!(
            handover.links,
            ["https://p99.example.com/acme?p99=abcdefghjkmn"]
        );
        assert!(handover.why.contains("sends no mail"));
        let whole = Invite {
            projects: Vec::new(),
            ..invite.clone()
        };
        core.invite("acme", &whole).unwrap();
        let body = stub.calls("POST", "/api/codes")[2].json();
        assert_eq!(body["grant"]["space"], json!(true));
        let nameless = Invite {
            name: " ".into(),
            ..invite.clone()
        };
        assert_eq!(
            core.invite("acme", &nameless).unwrap_err().kind,
            ErrorKind::Invalid
        );
        let bad = Invite {
            email: "mary".into(),
            ..invite
        };
        assert_eq!(
            core.invite("acme", &bad).unwrap_err().kind,
            ErrorKind::Invalid
        );
    }

    #[test]
    fn role_relink_revoke_and_delete_reach_the_code() {
        let stub = Stub::new(|req| {
            if req.is("GET", "/api/codes") {
                Reply::ok(json!({"codes": [code(2, "Mary Somerville", false, false)]}))
            } else if req.is("POST", "/api/codes/2/relink") {
                Reply::ok(
                    json!({"code": code(9, "Mary Somerville", false, false), "secret": "abcdefghjkmn", "links": [], "mail": "sent"}),
                )
            } else if req.is("DELETE", "/api/codes/2") {
                Reply::ok(json!({"deleted": 2}))
            } else {
                let mut out = code(
                    2,
                    "Mary Somerville",
                    false,
                    req.is("POST", "/api/codes/2/revoke"),
                );
                if req.method == "PATCH" {
                    out["role"] = req.json()["role"].clone();
                }
                if req.method == "PATCH" {
                    Reply::ok(json!({"code": out}))
                } else {
                    Reply::ok(out)
                }
            }
        });
        let (core, _) = home(&stub.base, true);
        assert_eq!(
            core.set_code_role("acme", 2, Role::Owner).unwrap().role,
            Role::Owner
        );
        assert_eq!(
            stub.call("PATCH", "/api/codes/2").json(),
            json!({"role": "owner"})
        );
        let again = core.relink_code("acme", 2).unwrap();
        assert!(again.mailed && again.handover.is_none() && again.code.id == 9);
        assert_eq!(
            stub.call("POST", "/api/codes/2/relink").json()["mail"],
            json!(true)
        );
        assert_eq!(core.revoke_code("acme", 2).unwrap().state, "revoked");
        core.delete_code("acme", 2).unwrap();
        stub.call("DELETE", "/api/codes/2");
        assert_eq!(
            core.delete_code("acme", 5).unwrap_err().kind,
            ErrorKind::Refused
        );
    }

    #[test]
    fn offline_or_an_unknown_space_is_refused_before_any_request() {
        let stub = Stub::new(|_| Reply::ok(json!({"codes": []})));
        let (core, _) = home(&stub.base, false);
        assert_eq!(core.codes("acme").unwrap_err().kind, ErrorKind::Offline);
        assert_eq!(core.codes("nowhere").unwrap_err().kind, ErrorKind::NoSpace);
    }
}

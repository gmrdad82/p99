use super::{
    Core, CoreError, DoorInvite, DoorList, DoorSpace, ErrorKind, Event, config_error, from_door,
};
use crate::config::Config;

pub(super) const DOOR_RENEW_EVERY: std::time::Duration =
    std::time::Duration::from_secs(6 * 60 * 60);

impl Core {
    pub fn reread_config(&self) -> Result<(), CoreError> {
        if self.demo.is_some() {
            return Ok(());
        }
        let config = Config::load_from(&self.config_file).map_err(config_error)?;
        *self
            .config
            .write()
            .unwrap_or_else(|poisoned| poisoned.into_inner()) = config;
        self.start();
        Ok(())
    }

    pub fn setup_person(&self) -> (String, String) {
        if let Some(demo) = &self.demo {
            return demo.setup_person();
        }
        let config = self.config();
        let email = if config.me.email.trim().is_empty() {
            config.door.email.clone()
        } else {
            config.me.email.clone()
        };
        (config.me.name.clone(), email)
    }

    pub fn door_spaces(&self) -> Result<Vec<DoorSpace>, CoreError> {
        self.door_list().map(|list| list.spaces)
    }

    pub fn door_list(&self) -> Result<DoorList, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.door_spaces().map(|spaces| DoorList {
                spaces,
                invites: Vec::new(),
            });
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.door_list_renewing(&door, false)
    }

    pub fn door_list_calm(&self) -> Result<DoorList, CoreError> {
        if self.demo.is_some() {
            return self.door_list();
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.door_list_renewing(&door, true)
    }

    pub(super) fn door_list_renewing(&self, door: &str, calm: bool) -> Result<DoorList, CoreError> {
        let listed = self.door_list_read(door, calm)?;
        self.door_renew_at(door);
        Ok(listed)
    }

    pub(super) fn door_renew_at(&self, door: &str) -> Option<crate::door::Renewed> {
        let token = self.door_token().ok()?;
        {
            let mut asked = self
                .door_renewed
                .lock()
                .unwrap_or_else(|poisoned| poisoned.into_inner());
            if asked
                .as_ref()
                .is_some_and(|(held, at)| *held == token && at.elapsed() < DOOR_RENEW_EVERY)
            {
                return None;
            }
            *asked = Some((token.clone(), std::time::Instant::now()));
        }
        crate::door::renew_at(door, &token).ok()
    }

    pub fn accept_invite(&self, handle: &str) -> Result<DoorSpace, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.accept_invite_at(&door, handle)
    }

    pub fn decline_invite(&self, handle: &str) -> Result<(), CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.decline_invite_at(&door, handle)
    }

    pub(super) fn door_token(&self) -> Result<String, CoreError> {
        crate::door::token_of(&self.config())
            .ok_or_else(|| CoreError::new(ErrorKind::Refused, "sign in first"))
    }

    pub(super) fn door_said<T>(&self, said: Result<T, String>) -> Result<T, CoreError> {
        if said
            .as_ref()
            .is_err_and(|why| why == crate::door::SIGNED_OUT)
        {
            self.keep_config(crate::door::forget)?;
        }
        said.map_err(from_door)
    }

    #[cfg(test)]
    pub(super) fn door_spaces_at(&self, door: &str) -> Result<Vec<DoorSpace>, CoreError> {
        self.door_list_at(door).map(|list| list.spaces)
    }

    #[cfg(test)]
    pub(super) fn door_list_at(&self, door: &str) -> Result<DoorList, CoreError> {
        self.door_list_read(door, false)
    }

    pub(super) fn door_list_read(&self, door: &str, calm: bool) -> Result<DoorList, CoreError> {
        let token = self.door_token()?;
        let config = self.config();
        let listed = self.door_listed(door, &token, calm)?;
        let mut adopted = config.clone();
        let config = if crate::door::adopt(&mut adopted, &listed.spaces) {
            self.keep_config(|config| {
                crate::door::adopt(config, &listed.spaces);
            })?
        } else {
            config
        };
        Ok(DoorList {
            spaces: door_spaces_listed(&config, &listed.spaces),
            invites: door_invites_listed(&listed.invites),
        })
    }

    fn door_listed(
        &self,
        door: &str,
        token: &str,
        calm: bool,
    ) -> Result<crate::door::Listed, CoreError> {
        let known = self
            .door_kept
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
            .as_ref()
            .filter(|kept| calm && kept.door == door && kept.token == token)
            .map(|kept| (kept.tag.clone(), kept.listed.clone()));
        let tag = known.as_ref().map(|(tag, _)| tag.as_str());
        let fresh = self.door_said(crate::door::listed_since_at(door, token, tag));
        let mut kept = self
            .door_kept
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        match fresh {
            Ok(crate::door::Fresh::Same) => match known {
                Some((_, listed)) => Ok(listed),
                None => Err(CoreError::new(
                    ErrorKind::Offline,
                    "the shared sign-in sent no list",
                )),
            },
            Ok(crate::door::Fresh::Changed(listed, tag)) => {
                *kept = tag.map(|tag| super::DoorKept {
                    door: door.to_owned(),
                    token: token.to_owned(),
                    tag,
                    listed: listed.clone(),
                });
                Ok(listed)
            }
            Err(why) => {
                *kept = None;
                Err(why)
            }
        }
    }

    pub(super) fn accept_invite_at(
        &self,
        door: &str,
        handle: &str,
    ) -> Result<DoorSpace, CoreError> {
        let token = self.door_token()?;
        let space = self.door_said(crate::door::accept_at(door, &token, handle))?;
        let config = self.config();
        self.push_at_door(&config);
        door_spaces_listed(&config, std::slice::from_ref(&space))
            .pop()
            .ok_or_else(|| CoreError::new(ErrorKind::Refused, "the invitation was not accepted"))
    }

    pub(super) fn decline_invite_at(&self, door: &str, handle: &str) -> Result<(), CoreError> {
        let token = self.door_token()?;
        self.door_said(crate::door::decline_at(door, &token, handle))
            .map(drop)
    }

    pub fn forget_space(&self, slug: &str) -> Result<bool, CoreError> {
        if let Some(demo) = &self.demo {
            return demo.refuse_sign_in();
        }
        let mut config = Config::load_from(&self.config_file).map_err(config_error)?;
        let gone = crate::door::forget_joined(
            &mut config,
            |config| config.save_to(&self.config_file),
            &self.local,
            slug,
            !self.offline,
        )
        .map_err(|why| CoreError::new(ErrorKind::Store, why))?;
        if gone {
            *self
                .config
                .write()
                .unwrap_or_else(|poisoned| poisoned.into_inner()) = config;
            self.start();
        }
        Ok(gone)
    }

    pub(super) fn accept_joined(&self, address: &str) {
        if self.offline {
            return;
        }
        let config = self.config();
        let (Some(token), Ok(door)) = (crate::door::token_of(&config), crate::door::id_of(&config))
        else {
            return;
        };
        let address = address.to_owned();
        let listener = self.listener.clone();
        std::thread::spawn(move || {
            if let Ok(Some(_)) = crate::door::accept_joined_at(&door, &token, &address) {
                listener(Event::SpacesChanged);
            }
        });
    }
}

pub(super) fn door_invites_listed(invites: &[crate::door::Invite]) -> Vec<DoorInvite> {
    invites
        .iter()
        .map(|invite| DoorInvite {
            handle: invite.handle.clone(),
            name: invite.name.clone(),
            address: invite.url.clone(),
        })
        .collect()
}

pub(super) fn door_spaces_listed(config: &Config, listed: &[crate::door::Space]) -> Vec<DoorSpace> {
    listed
        .iter()
        .zip(crate::door::joined_slugs(config, listed))
        .map(|(s, slug)| DoorSpace {
            joined: slug.is_some(),
            slug: slug.unwrap_or_else(|| s.handle.clone()),
            name: s.name.clone(),
            address: s.url.clone(),
            handle: s.handle.clone(),
            linked: s.linked,
        })
        .collect()
}

#[cfg(test)]
#[allow(clippy::duplicate_mod)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::Path;

    use crate::api::{Core, OpenOptions};

    #[test]
    fn a_space_another_program_added_shows_after_reading_the_config_again() {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(std::process::id().to_string());
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data")).unwrap();
        let config = dir.join("config.toml");
        fs::write(&config, "[door]\nemail = \"ada@example.com\"\n").unwrap();
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        assert!(core.spaces().is_empty());
        assert_eq!(
            core.setup_person(),
            (String::new(), "ada@example.com".to_owned())
        );
        fs::write(
            &config,
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.org\"\n\n[spaces.shop]\nname = \"Example Shop\"\nurl = \"https://p99.example.com\"\nkey = \"made-up-key\"\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
        }
        assert!(core.spaces().is_empty());
        core.reread_config().unwrap();
        let spaces = core.spaces();
        assert_eq!(spaces.len(), 1);
        assert_eq!(
            (spaces[0].slug.as_str(), spaces[0].name.as_str()),
            ("shop", "Example Shop")
        );
        assert_eq!(
            core.setup_person(),
            ("Ada Lovelace".to_owned(), "ada@example.org".to_owned())
        );
    }

    #[test]
    fn a_space_this_device_only_joined_is_forgotten_with_its_local_copy_and_one_it_holds_a_key_for_stays()
     {
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(format!("{}-forget", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data").join("files").join("lab")).unwrap();
        fs::create_dir_all(dir.join("data").join("files").join("shop")).unwrap();
        let config = dir.join("config.toml");
        fs::write(
            &config,
            "default_space = \"lab\"\n\n[spaces.lab]\nname = \"Lab\"\nhandle = \"lab\"\nurl = \"https://board.example.org/_p99\"\nsession = \"made-up-session\"\n\n[spaces.shop]\nname = \"Example Shop\"\nurl = \"https://p99.example.com\"\nkey = \"made-up-key\"\n\n[hosts.\"lab.example.org\"]\nspace = \"lab\"\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
        }
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        assert_eq!(core.spaces().len(), 2);
        assert!(
            !core.forget_space("shop").unwrap(),
            "a space with a key stays"
        );
        assert!(!core.forget_space("nowhere").unwrap());
        assert_eq!(core.spaces().len(), 2);
        assert!(core.forget_space("lab").unwrap());
        let slugs: Vec<String> = core.spaces().into_iter().map(|s| s.slug).collect();
        assert_eq!(slugs, ["shop"]);
        let kept = fs::read_to_string(&config).unwrap();
        assert!(!kept.contains("lab"), "{kept}");
        assert!(!kept.contains("made-up-session"), "{kept}");
        assert!(kept.contains("[spaces.shop]"), "{kept}");
        assert!(!dir.join("data").join("files").join("lab").exists());
        assert!(dir.join("data").join("files").join("shop").exists());
    }

    #[test]
    fn the_door_lists_its_spaces_again_with_the_kept_sign_in() {
        use super::stub::{Reply, Stub};
        let listing = Stub::new(|req| {
            if req.header("authorization") != Some("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            Reply::ok(serde_json::json!({"email": "ada@example.com", "spaces": [{
                "handle": "news", "slug": "news", "name": "News", "url": "https://p99.example.com/news/",
            }]}))
        });
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(format!("{}-door", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data")).unwrap();
        let config = dir.join("config.toml");
        fs::write(&config, "").unwrap();
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        assert_eq!(
            core.door_spaces_at(&listing.base).unwrap_err().kind,
            crate::api::ErrorKind::Refused
        );
        fs::write(
            &config,
            "[door]\nemail = \"ada@example.com\"\ntoken = \"made-up-door-token\"\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
        }
        core.reread_config().unwrap();
        let listed = core.door_spaces_at(&listing.base).unwrap();
        assert_eq!(listed.len(), 1);
        assert_eq!((listed[0].slug.as_str(), listed[0].joined), ("news", false));
        assert!(core.door_list_at(&listing.base).unwrap().invites.is_empty());
    }

    #[test]
    fn the_door_list_is_asked_again_with_its_tag_and_an_unchanged_one_keeps_the_last_list() {
        use super::stub::{Reply, Stub};
        use std::sync::atomic::{AtomicUsize, Ordering};
        use std::sync::{Arc, Mutex};
        let invited: Arc<Mutex<Vec<&'static str>>> = Arc::new(Mutex::new(Vec::new()));
        let full = Arc::new(AtomicUsize::new(0));
        let (held, counted) = (Arc::clone(&invited), Arc::clone(&full));
        let door = Stub::new(move |req| {
            let token = req.header("authorization").unwrap_or_default().to_owned();
            if !token.starts_with("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            let handles = held.lock().unwrap().clone();
            let tag = format!("\"{}-{}\"", handles.len(), token.len());
            if req.header("if-none-match") == Some(tag.as_str()) {
                return Reply::raw(304, "application/json", b"").with("etag", &tag);
            }
            counted.fetch_add(1, Ordering::SeqCst);
            let invites: Vec<serde_json::Value> = handles
                .iter()
                .map(|h| serde_json::json!({"handle": h, "name": h, "url": format!("https://p99.{h}.example.net/_p99/")}))
                .collect();
            Reply::ok(
                serde_json::json!({"email": "ada@example.com", "spaces": [], "invites": invites}),
            )
            .with("etag", &tag)
        });
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(format!("{}-tagged", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data")).unwrap();
        let config = dir.join("config.toml");
        let write = |token: &str| {
            fs::write(
                &config,
                format!("[door]\nemail = \"ada@example.com\"\ntoken = \"{token}\"\n"),
            )
            .unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
            }
        };
        write("made-up-door-token");
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        let calm = |core: &Core| core.door_list_read(&door.base, true).unwrap();
        assert!(calm(&core).invites.is_empty());
        assert!(calm(&core).invites.is_empty());
        assert_eq!(full.load(Ordering::SeqCst), 1, "the second read was a 304");
        let asked = door.seen();
        assert_eq!(asked[0].header("if-none-match"), None);
        assert_eq!(asked[1].header("if-none-match"), Some("\"0-25\""));
        invited.lock().unwrap().push("harbor");
        let listed = calm(&core);
        assert_eq!(
            listed.invites.len(),
            1,
            "an invitation that arrived is read"
        );
        assert_eq!(full.load(Ordering::SeqCst), 2);
        assert_eq!(calm(&core).invites.len(), 1);
        assert_eq!(full.load(Ordering::SeqCst), 2, "and kept over a 304");
        assert_eq!(core.door_list_at(&door.base).unwrap().invites.len(), 1);
        assert_eq!(
            door.seen().last().unwrap().header("if-none-match"),
            None,
            "a read she asked for sends no tag"
        );
        assert_eq!(full.load(Ordering::SeqCst), 3, "and is answered in full");
        assert_eq!(calm(&core).invites.len(), 1);
        assert_eq!(
            full.load(Ordering::SeqCst),
            3,
            "the calm read after it is a 304 again"
        );
        write("made-up-door-token-2");
        core.reread_config().unwrap();
        assert_eq!(calm(&core).invites.len(), 1);
        assert_eq!(
            door.seen().last().unwrap().header("if-none-match"),
            None,
            "another sign-in sends no tag of the last one"
        );
    }

    #[test]
    fn the_door_lists_invitations_apart_and_one_is_accepted_or_declined_by_its_handle() {
        use super::stub::{Reply, Stub};
        use crate::api::{DoorInvite, ErrorKind};
        use std::sync::{Arc, Mutex};
        let seats: Arc<Mutex<Vec<(&'static str, &'static str)>>> =
            Arc::new(Mutex::new(vec![("harbor", "pending"), ("lab", "pending")]));
        let held = Arc::clone(&seats);
        let door = Stub::new(move |req| {
            if req.header("authorization") != Some("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            let mut seats = held.lock().unwrap();
            let shown = |handle: &str| {
                serde_json::json!({"handle": handle, "slug": handle, "name": format!("The {handle} space"),
                    "url": format!("https://p99.{handle}.example.net/_p99/")})
            };
            let asked = req.json()["handle"].as_str().unwrap_or_default().to_owned();
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/id/api/spaces") => {
                    let of = |state: &str| -> Vec<serde_json::Value> {
                        seats
                            .iter()
                            .filter(|s| s.1 == state)
                            .map(|s| shown(s.0))
                            .collect()
                    };
                    Reply::ok(
                        serde_json::json!({"email": "ada@example.com", "spaces": of("accepted"), "invites": of("pending")}),
                    )
                }
                ("POST", "/id/api/accept") => match seats.iter_mut().find(|s| s.0 == asked) {
                    Some(seat) => {
                        seat.1 = "accepted";
                        Reply::ok(serde_json::json!({"accepted": true, "space": shown(&asked)}))
                    }
                    None => Reply::problem(404, "no invitation from that space waits for you"),
                },
                ("POST", "/id/api/decline") => match seats.iter_mut().find(|s| s.0 == asked) {
                    Some(seat) => {
                        seat.1 = "declined";
                        Reply::ok(serde_json::json!({"declined": true, "handle": asked}))
                    }
                    None => Reply::problem(404, "no invitation from that space waits for you"),
                },
                _ => Reply::problem(404, "no such route"),
            }
        });
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(format!("{}-invites", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data")).unwrap();
        let config = dir.join("config.toml");
        fs::write(
            &config,
            "[door]\nemail = \"ada@example.com\"\ntoken = \"made-up-door-token\"\n",
        )
        .unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
        }
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        let first = core.door_list_at(&door.base).unwrap();
        assert!(first.spaces.is_empty());
        assert_eq!(
            first.invites,
            [
                DoorInvite {
                    handle: "harbor".to_owned(),
                    name: "The harbor space".to_owned(),
                    address: "https://p99.harbor.example.net/_p99/".to_owned(),
                },
                DoorInvite {
                    handle: "lab".to_owned(),
                    name: "The lab space".to_owned(),
                    address: "https://p99.lab.example.net/_p99/".to_owned(),
                },
            ]
        );
        let accepted = core.accept_invite_at(&door.base, "harbor").unwrap();
        assert_eq!(
            (accepted.slug.as_str(), accepted.joined),
            ("harbor", false),
            "accepting lists a space; joining it still takes its code"
        );
        core.decline_invite_at(&door.base, "lab").unwrap();
        let after = core.door_list_at(&door.base).unwrap();
        assert_eq!(after.spaces.len(), 1);
        assert_eq!(after.spaces[0].slug, "harbor");
        assert!(after.invites.is_empty());
        assert_eq!(
            core.accept_invite_at(&door.base, "nobody")
                .unwrap_err()
                .kind,
            ErrorKind::Refused
        );
        assert!(core.spaces().is_empty(), "nothing joins by itself");
    }

    #[test]
    fn the_sign_in_at_the_door_is_renewed_when_the_list_is_read_at_most_once_in_six_hours_a_sign_in()
     {
        use super::stub::{Reply, Stub};
        use std::sync::Arc;
        use std::sync::atomic::{AtomicBool, Ordering};
        let old = Arc::new(AtomicBool::new(false));
        let older = Arc::clone(&old);
        let door = Stub::new(move |req| {
            let token = req.header("authorization").unwrap_or_default().to_owned();
            if !token.starts_with("Bearer made-up-door-token") {
                return Reply::problem(401, "sign in again");
            }
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/id/api/spaces") => Reply::ok(
                    serde_json::json!({"email": "ada@example.com", "spaces": [], "invites": []}),
                ),
                ("POST", "/id/api/renew") if !older.load(Ordering::SeqCst) => Reply::ok(
                    serde_json::json!({"renewed": true, "expires_at": "2027-01-22T09:00:00.000Z"}),
                ),
                _ => Reply::problem(404, "no such route"),
            }
        });
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        let dir = manifest
            .join("tmp")
            .join("api-spaces")
            .join(format!("{}-renew", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(dir.join("data")).unwrap();
        let config = dir.join("config.toml");
        let write = |token: &str| {
            fs::write(
                &config,
                format!("[door]\nemail = \"ada@example.com\"\ntoken = \"{token}\"\n"),
            )
            .unwrap();
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                fs::set_permissions(&config, fs::Permissions::from_mode(0o600)).unwrap();
            }
        };
        write("made-up-door-token");
        let core = Core::open(
            OpenOptions {
                config: Some(config.clone()),
                data: Some(dir.join("data")),
                offline: true,
            },
            |_| {},
        )
        .unwrap();
        let renews = || {
            door.seen()
                .iter()
                .filter(|r| r.method == "POST" && r.path == "/id/api/renew")
                .count()
        };
        assert!(core.door_list_renewing(&door.base, false).is_ok());
        assert_eq!(renews(), 1, "the read at start renews the sign-in");
        let asked = door.seen();
        let renew = asked.last().unwrap();
        assert_eq!(
            renew.header("authorization"),
            Some("Bearer made-up-door-token"),
            "on the sign-in it already holds"
        );
        assert!(core.door_list_renewing(&door.base, true).is_ok());
        assert!(core.door_list_renewing(&door.base, true).is_ok());
        assert_eq!(renews(), 1, "a read soon after asks for no renewal");
        let earlier = std::time::Instant::now()
            .checked_sub(super::DOOR_RENEW_EVERY)
            .unwrap();
        *core.door_renewed.lock().unwrap() = Some(("made-up-door-token".to_owned(), earlier));
        assert!(core.door_list_renewing(&door.base, true).is_ok());
        assert_eq!(renews(), 2, "six hours later the next read renews again");
        write("made-up-door-token-2");
        core.reread_config().unwrap();
        assert!(core.door_list_renewing(&door.base, true).is_ok());
        assert_eq!(renews(), 3, "another sign-in is renewed on its own");
        assert_eq!(
            door.seen().last().unwrap().header("authorization"),
            Some("Bearer made-up-door-token-2")
        );
        old.store(true, Ordering::SeqCst);
        *core.door_renewed.lock().unwrap() = None;
        let listed = core.door_list_renewing(&door.base, true);
        assert!(
            listed.is_ok(),
            "a shared sign-in too old to renew still lists, and nothing is said"
        );
        assert_eq!(renews(), 4);
        assert_eq!(
            core.config().door.email,
            "ada@example.com",
            "and the sign-in is kept"
        );
        assert_eq!(
            crate::door::renew_at(&door.base, "made-up-door-token").unwrap_err(),
            "no such route"
        );
        old.store(false, Ordering::SeqCst);
        assert_eq!(
            crate::door::renew_at(&door.base, "made-up-door-token").unwrap(),
            crate::door::Renewed {
                renewed: true,
                expires_at: "2027-01-22T09:00:00.000Z".to_owned()
            }
        );
    }
}

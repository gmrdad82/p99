use super::{Core, CoreError, DoorSpace, ErrorKind, config_error, from_door};
use crate::config::Config;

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
        if let Some(demo) = &self.demo {
            return demo.door_spaces();
        }
        let door = crate::door::id_of(&self.config()).map_err(from_door)?;
        self.door_spaces_at(&door)
    }

    pub(super) fn door_spaces_at(&self, door: &str) -> Result<Vec<DoorSpace>, CoreError> {
        let config = self.config();
        let token = crate::door::token_of(&config)
            .ok_or_else(|| CoreError::new(ErrorKind::Refused, "sign in first"))?;
        let listed = crate::door::spaces_at(door, &token);
        if listed
            .as_ref()
            .is_err_and(|why| why == crate::door::SIGNED_OUT)
        {
            self.keep_config(crate::door::forget)?;
        }
        let listed = listed.map_err(from_door)?;
        let mut adopted = config.clone();
        let config = if crate::door::adopt(&mut adopted, &listed) {
            self.keep_config(|config| {
                crate::door::adopt(config, &listed);
            })?
        } else {
            config
        };
        Ok(door_spaces_listed(&config, &listed))
    }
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
    }
}

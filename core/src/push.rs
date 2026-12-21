use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::client::Client;
use crate::config::Config;

pub const BUNDLE: &str = "com.pitomd.p99";
pub const ENVIRONMENTS: [&str; 2] = ["sandbox", "production"];
const FILE: &str = "push.json";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Held {
    pub platform: String,
    pub token: String,
    pub environment: String,
    #[serde(default)]
    pub name: String,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Device {
    pub platform: String,
    pub token: String,
    pub environment: String,
    pub bundle: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub replaces: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Registered {
    pub space: String,
    pub error: Option<String>,
}

pub fn file_in(dir: &Path) -> PathBuf {
    dir.join(FILE)
}

pub fn held(dir: &Path) -> Option<Held> {
    let text = std::fs::read_to_string(file_in(dir)).ok()?;
    serde_json::from_str(&text).ok()
}

pub fn keep(dir: &Path, held: &Held) -> Result<(), String> {
    let text = serde_json::to_vec(held).map_err(|e| e.to_string())?;
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    crate::paths::write_private(&file_in(dir), &text)
}

pub fn drop_held(dir: &Path) {
    let _ = std::fs::remove_file(file_in(dir));
}

pub fn asked(platform: &str, token: &str, environment: &str, name: &str) -> Result<Held, String> {
    let token = token.trim().to_ascii_lowercase();
    if platform != "ios" {
        return Err("push reaches iPhone and iPad only; platform must be ios".to_owned());
    }
    if token.len() < 64 || token.len() > 200 || !token.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err("the device token must be the hex the system handed over".to_owned());
    }
    if !ENVIRONMENTS.contains(&environment) {
        return Err("environment must be sandbox or production".to_owned());
    }
    Ok(Held {
        platform: platform.to_owned(),
        token,
        environment: environment.to_owned(),
        name: name.trim().chars().take(64).collect(),
    })
}

fn device_of(held: &Held, replaces: Option<&str>) -> Device {
    Device {
        platform: held.platform.clone(),
        token: held.token.clone(),
        environment: held.environment.clone(),
        bundle: BUNDLE.to_owned(),
        name: held.name.clone(),
        replaces: replaces.filter(|old| *old != held.token).map(str::to_owned),
    }
}

pub fn register_one(
    config: &Config,
    space: &str,
    held: &Held,
    replaces: Option<&str>,
) -> Registered {
    let error = Client::for_account(config, space, &None)
        .and_then(|client| client.register_device(&device_of(held, replaces)))
        .err();
    Registered {
        space: space.to_owned(),
        error,
    }
}

pub fn register_all(config: &Config, held: &Held, replaces: Option<&str>) -> Vec<Registered> {
    config
        .accounts
        .keys()
        .map(|space| register_one(config, space, held, replaces))
        .collect()
}

pub fn forget_all(config: &Config, token: &str) {
    for space in config.accounts.keys() {
        if let Ok(client) = Client::for_account(config, space, &None) {
            let _ = client.forget_device(token);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_token_is_hex_from_ios_in_a_known_environment() {
        let token = "AB".repeat(32);
        let held = asked("ios", &token, "sandbox", " iPhone ").unwrap();
        assert_eq!(held.token, "ab".repeat(32));
        assert_eq!(held.name, "iPhone");
        assert!(asked("android", &token, "sandbox", "").is_err());
        assert!(asked("ios", "not-hex", "sandbox", "").is_err());
        assert!(asked("ios", &token, "staging", "").is_err());
        let device = device_of(&held, Some(&"cd".repeat(32)));
        assert_eq!(device.bundle, BUNDLE);
        assert_eq!(device.replaces.as_deref(), Some("cd".repeat(32).as_str()));
        assert_eq!(device_of(&held, Some(&held.token)).replaces, None);
    }
}

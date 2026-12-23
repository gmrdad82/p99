use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use crate::client::Client;
use crate::config::Config;

pub const BUNDLE: &str = "com.pitomd.p99";
pub const ENVIRONMENTS: [&str; 2] = ["sandbox", "production"];
pub const ANDROID: &str = "fcm";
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
pub struct ServiceAccount {
    pub project_id: String,
    pub client_email: String,
    pub private_key: String,
}

pub const FCM_SECRETS: [&str; 3] = ["FCM_KEY", "FCM_PROJECT_ID", "FCM_CLIENT_EMAIL"];

const NOT_A_SERVICE_ACCOUNT: &str = "fcm_key must give the service account's JSON key from the Firebase console (Project settings > Service accounts > Generate new private key)";

pub fn service_account(text: &str) -> Result<ServiceAccount, String> {
    let value: serde_json::Value =
        serde_json::from_str(text.trim()).map_err(|_| NOT_A_SERVICE_ACCOUNT.to_owned())?;
    let field = |name: &str| {
        value[name]
            .as_str()
            .map(str::trim)
            .filter(|v| !v.is_empty())
            .map(str::to_owned)
    };
    if field("type").as_deref() != Some("service_account") {
        return Err(NOT_A_SERVICE_ACCOUNT.to_owned());
    }
    let project_id = field("project_id")
        .filter(|p| {
            p.chars()
                .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
        })
        .ok_or_else(|| format!("{NOT_A_SERVICE_ACCOUNT}: it names no project_id"))?;
    let client_email = field("client_email")
        .filter(|e| e.contains('@') && !e.chars().any(char::is_whitespace))
        .ok_or_else(|| format!("{NOT_A_SERVICE_ACCOUNT}: it names no client_email"))?;
    let private_key = field("private_key")
        .filter(|k| k.contains("-----BEGIN PRIVATE KEY-----"))
        .ok_or_else(|| format!("{NOT_A_SERVICE_ACCOUNT}: it holds no private_key"))?;
    Ok(ServiceAccount {
        project_id,
        client_email,
        private_key,
    })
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

pub fn asked(token: &str, environment: &str, name: &str) -> Result<Held, String> {
    let (platform, token, environment) = if environment == ANDROID {
        let token = token.trim();
        if token.len() < 32
            || token.len() > 1024
            || !token
                .chars()
                .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | ':' | '-'))
        {
            return Err(
                "the registration token must be the one Firebase handed the app".to_owned(),
            );
        }
        ("android", token.to_owned(), "production")
    } else {
        let token = token.trim().to_ascii_lowercase();
        if token.len() < 64 || token.len() > 200 || !token.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err("the device token must be the hex the system handed over".to_owned());
        }
        if !ENVIRONMENTS.contains(&environment) {
            return Err("environment must be sandbox or production, or fcm on Android".to_owned());
        }
        ("ios", token, environment)
    };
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
    let told = config
        .accounts
        .keys()
        .map(|space| register_one(config, space, held, replaces))
        .collect();
    register_door(config, held, replaces);
    told
}

pub fn register_door(config: &Config, held: &Held, replaces: Option<&str>) -> bool {
    let (Some(session), Ok(door)) = (crate::door::token_of(config), crate::door::id_of(config))
    else {
        return false;
    };
    crate::door::device_at(&door, &session, held, replaces).is_ok()
}

pub fn challenge(text: &str) -> Result<String, String> {
    let text = text.trim();
    if text.len() == 43
        && text
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-'))
    {
        Ok(text.to_owned())
    } else {
        Err("the challenge must be the one the shared sign-in pushed to this phone".to_owned())
    }
}

pub fn prove_door(config: &Config, held: &Held, challenge: &str) -> bool {
    let (Some(session), Ok(door)) = (crate::door::token_of(config), crate::door::id_of(config))
    else {
        return false;
    };
    crate::door::prove_device_at(&door, &session, &held.token, challenge).is_ok()
}

pub fn forget_door(config: &Config, token: &str) -> bool {
    let (Some(session), Ok(door)) = (crate::door::token_of(config), crate::door::id_of(config))
    else {
        return false;
    };
    crate::door::forget_device_at(&door, &session, token).is_ok()
}

pub fn forget_all(config: &Config, token: &str) {
    for space in config.accounts.keys() {
        if let Ok(client) = Client::for_account(config, space, &None) {
            let _ = client.forget_device(token);
        }
    }
    forget_door(config, token);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_token_is_hex_from_ios_in_a_known_environment() {
        let token = "AB".repeat(32);
        let held = asked(&token, "sandbox", " iPhone ").unwrap();
        assert_eq!(held.platform, "ios");
        assert_eq!(held.token, "ab".repeat(32));
        assert_eq!(held.name, "iPhone");
        assert!(asked("not-hex", "sandbox", "").is_err());
        assert!(asked(&token, "staging", "").is_err());
        let device = device_of(&held, Some(&"cd".repeat(32)));
        assert_eq!(device.bundle, BUNDLE);
        assert_eq!(device.replaces.as_deref(), Some("cd".repeat(32).as_str()));
        assert_eq!(device_of(&held, Some(&held.token)).replaces, None);
    }

    #[test]
    fn a_challenge_is_43_url_safe_characters_and_nothing_else() {
        let given = format!(" {}_- ", "aB3".repeat(13) + "aB");
        assert_eq!(challenge(&given).unwrap(), given.trim());
        assert!(challenge("short").is_err());
        assert!(challenge(&"a".repeat(44)).is_err());
        assert!(challenge(&format!("{}/", "a".repeat(42))).is_err());
    }

    #[test]
    fn a_service_account_gives_its_project_email_and_key() {
        let key = "-----BEGIN PRIVATE KEY-----\nMIIE\n-----END PRIVATE KEY-----\n";
        let text = serde_json::json!({
            "type": "service_account",
            "project_id": "p99-example",
            "private_key_id": "0123",
            "private_key": key,
            "client_email": "push@p99-example.iam.gserviceaccount.com",
            "token_uri": "https://oauth2.googleapis.com/token"
        })
        .to_string();
        let found = service_account(&text).unwrap();
        assert_eq!(found.project_id, "p99-example");
        assert_eq!(
            found.client_email,
            "push@p99-example.iam.gserviceaccount.com"
        );
        assert_eq!(found.private_key, key.trim());
        assert!(
            service_account("not json")
                .unwrap_err()
                .starts_with("fcm_key must give")
        );
        let other = text.replace("service_account", "authorized_user");
        assert!(service_account(&other).is_err());
        let no_key = text.replace("BEGIN PRIVATE KEY", "BEGIN CERTIFICATE");
        assert!(
            service_account(&no_key)
                .unwrap_err()
                .ends_with("it holds no private_key")
        );
        let bad_project = text.replace("p99-example\"", "P99 Example\"");
        assert!(
            service_account(&bad_project)
                .unwrap_err()
                .ends_with("it names no project_id")
        );
    }

    #[test]
    fn an_fcm_token_is_android_kept_as_it_came_and_sent_as_production() {
        let token = format!("dQw4-w9_WgXc:APA91b{}", "Zx".repeat(70));
        let held = asked(&format!(" {token} "), ANDROID, "Pixel 9").unwrap();
        assert_eq!(
            (
                held.platform.as_str(),
                held.token.as_str(),
                held.environment.as_str()
            ),
            ("android", token.as_str(), "production")
        );
        assert!(asked("short", ANDROID, "").is_err());
        assert!(asked(&format!("{token} x"), ANDROID, "").is_err());
        assert!(asked(&"a".repeat(1025), ANDROID, "").is_err());
        let device = device_of(&held, None);
        assert_eq!(
            (device.platform.as_str(), device.bundle.as_str()),
            ("android", BUNDLE)
        );
    }
}

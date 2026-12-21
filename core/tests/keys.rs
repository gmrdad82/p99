use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use p99_core::api::{Core, Event, OpenOptions};
use serde_json::json;

#[path = "../../tests/cli/stub.rs"]
mod stub;

use stub::{Reply, Req, Stub};

const TOKEN: &str = "door-token-0123456789abcdefghijklmnopqrstuvw";

fn home(name: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tmp")
        .join("keys")
        .join(format!("{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(&home).unwrap();
    for (var, path) in p99_core::paths::homes(&home, home.join("run")) {
        unsafe { std::env::set_var(var, path) };
    }
    home
}

fn door() -> Stub {
    Stub::new(|req: &Req| {
        if req.is("POST", "/id/api/check") {
            Reply::ok(json!({
                "token": TOKEN, "email": "ada@example.com",
                "expires_at": "2027-01-03T09:00:00Z", "spaces": [],
            }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    })
}

#[test]
fn a_sign_in_made_in_the_app_keeps_its_session_in_the_system_keychain() {
    let home = home("app-signin");
    let stub = door();
    unsafe { std::env::set_var("P99_DOOR", &stub.base) };
    let config = home.join("config.toml");
    let said = Arc::new(Mutex::new(Vec::new()));
    let heard = Arc::clone(&said);
    let core = Core::open(
        OpenOptions {
            config: Some(config.clone()),
            data: Some(home.join("data")),
            offline: true,
        },
        move |event: Event| heard.lock().unwrap().push(format!("{event:?}")),
    )
    .unwrap();
    core.sign_in("ada@example.com", "246810").unwrap();
    let text = std::fs::read_to_string(&config).unwrap();
    assert!(text.contains("token = \"keychain:door.token\""), "{text}");
    assert!(!text.contains(TOKEN));
    assert_eq!(
        std::fs::read_to_string(home.join("keychain").join("p99.door.token")).unwrap(),
        TOKEN
    );
    assert!(said.lock().unwrap().is_empty());
    assert_eq!(core.signed_in().as_deref(), Some("ada@example.com"));
    assert_eq!(
        core.store_secret("extra.value", "v").unwrap(),
        "keychain:extra.value"
    );
    assert!(core.forget_secret("extra.value").unwrap());
    assert!(!core.forget_secret("extra.value").unwrap());
    core.sign_out().unwrap();
    assert!(!home.join("keychain").join("p99.door.token").exists());
}

const SESSION: &str = "space-session-0123456789abcdefghijklmnopqrst";

fn door_with_space() -> Stub {
    let base = Arc::new(Mutex::new(String::new()));
    let known = Arc::clone(&base);
    let stub = Stub::new(move |req: &Req| {
        if req.is("POST", "/id/api/check") {
            Reply::ok(json!({
                "token": TOKEN, "email": "ada@example.com",
                "expires_at": "2027-01-03T09:00:00Z", "spaces": [],
            }))
        } else if req.is("GET", "/id/api/spaces") {
            let base = known.lock().unwrap().clone();
            Reply::ok(json!({"email": "ada@example.com", "spaces": [{
                "handle": "news", "slug": "news", "name": "News", "url": format!("{base}/news/"),
            }]}))
        } else if req.is("POST", "/news/app/session") {
            Reply::ok(json!({
                "token": SESSION, "expires_at": "2027-01-01T00:00:00Z",
                "email": "ada@example.com", "name": "Ada Lovelace", "role": "member",
                "space": {"slug": "news", "name": "News", "handle": "news"},
            }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    *base.lock().unwrap() = stub.base.clone();
    stub
}

fn open(home: &Path) -> Core {
    Core::open(
        OpenOptions {
            config: Some(home.join("config.toml")),
            data: Some(home.join("data")),
            offline: true,
        },
        |_| {},
    )
    .unwrap()
}

#[test]
fn a_space_joined_after_the_e_mail_sign_in_keeps_its_session_in_the_system_keychain() {
    let home = home("door-join");
    let stub = door_with_space();
    unsafe { std::env::set_var("P99_DOOR", &stub.base) };
    let core = open(&home);
    core.sign_in("ada@example.com", "246810").unwrap();
    core.join_door("news", "abcdefghjkmn", None).unwrap();
    let text = std::fs::read_to_string(home.join("config.toml")).unwrap();
    assert!(
        text.contains("session = \"keychain:news.session\""),
        "{text}"
    );
    assert!(!text.contains(SESSION));
    assert_eq!(
        std::fs::read_to_string(home.join("keychain").join("p99.news.session")).unwrap(),
        SESSION
    );
}

#[test]
fn a_session_left_in_the_config_moves_to_the_system_keychain_on_the_next_start() {
    let home = home("session-moves");
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[spaces.news]\nurl = \"https://news.example.com/_p99\"\nhandle = \"news\"\nsession = \"{SESSION}\"\n\n[spaces.lab]\nurl = \"https://lab.example.com/_p99\"\nsession = \"keychain:lab.session\"\n"
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    drop(open(&home));
    let text = std::fs::read_to_string(&config).unwrap();
    assert!(
        text.contains("session = \"keychain:news.session\""),
        "{text}"
    );
    assert!(
        text.contains("session = \"keychain:lab.session\""),
        "{text}"
    );
    assert!(
        text.contains("url = \"https://news.example.com/_p99\""),
        "{text}"
    );
    assert!(!text.contains(SESSION));
    assert_eq!(
        std::fs::read_to_string(home.join("keychain").join("p99.news.session")).unwrap(),
        SESSION
    );
    drop(open(&home));
    assert_eq!(std::fs::read_to_string(&config).unwrap(), text);
}

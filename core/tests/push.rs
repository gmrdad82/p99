use std::path::{Path, PathBuf};

use p99_core::api::{Core, Event, OpenOptions};
use serde_json::json;

#[path = "../../tests/cli/stub.rs"]
mod stub;

use stub::{KEY, Reply, Req, Stub};

fn home(name: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tmp")
        .join("push")
        .join(format!("{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(&home).unwrap();
    for (var, path) in p99_core::paths::homes(&home, home.join("run")) {
        unsafe { std::env::set_var(var, path) };
    }
    home
}

#[test]
fn the_app_hands_its_token_to_every_space_and_takes_it_back_at_sign_out() {
    let home = home("token");
    let stub = Stub::new(|req: &Req| {
        if req.is("PUT", "/_p99/v1/devices") {
            Reply::ok(json!({ "device": { "id": 1 } }))
        } else if req.is("POST", "/_p99/v1/devices/forget") {
            Reply::ok(json!({ "removed": true }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[spaces.main]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n",
            stub.base
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    let core = Core::open(
        OpenOptions {
            config: Some(config),
            data: Some(home.join("data")),
            offline: false,
        },
        |_: Event| {},
    )
    .unwrap();
    let first = "ab".repeat(32);
    let second = "cd".repeat(32);
    let told = core.set_push_token(&first, "sandbox", "iPhone").unwrap();
    assert_eq!(told.len(), 1);
    assert_eq!(
        (told[0].space.as_str(), told[0].error.as_deref()),
        ("main", None)
    );
    core.set_push_token(&second, "sandbox", "iPhone").unwrap();
    let puts = stub.calls("PUT", "/_p99/v1/devices");
    assert_eq!(puts.len(), 2);
    assert_eq!(
        puts[0].json(),
        json!({ "platform": "ios", "token": first, "environment": "sandbox", "bundle": "com.pitomd.p99", "name": "iPhone" })
    );
    assert_eq!(puts[1].json()["replaces"], json!(first));
    assert_eq!(core.push_token().as_deref(), Some(second.as_str()));
    assert!(core.set_push_token("nope", "sandbox", "").is_err());
    core.sign_out().unwrap();
    let forgot = stub.calls("POST", "/_p99/v1/devices/forget");
    assert_eq!(forgot.len(), 1);
    assert_eq!(forgot[0].json(), json!({ "token": second }));
    assert_eq!(core.push_token(), None);
}

#[test]
fn an_android_phone_hands_its_firebase_token_to_every_space() {
    let home = home("android");
    let stub = Stub::new(|req: &Req| {
        if req.is("PUT", "/_p99/v1/devices") {
            Reply::ok(json!({ "device": { "id": 2 } }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[spaces.main]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n",
            stub.base
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    let core = Core::open(
        OpenOptions {
            config: Some(config),
            data: Some(home.join("data")),
            offline: false,
        },
        |_: Event| {},
    )
    .unwrap();
    let token = format!("eXaMpLe-_:APA91b{}", "Qz".repeat(70));
    let told = core.set_push_token(&token, "fcm", "Pixel").unwrap();
    assert_eq!(told.len(), 1);
    assert_eq!(told[0].error, None);
    let puts = stub.calls("PUT", "/_p99/v1/devices");
    assert_eq!(
        puts[0].json(),
        json!({ "platform": "android", "token": token, "environment": "production", "bundle": "com.pitomd.p99", "name": "Pixel" })
    );
    assert_eq!(core.push_token().as_deref(), Some(token.as_str()));
    assert!(core.set_push_token("not a token", "fcm", "Pixel").is_err());
}

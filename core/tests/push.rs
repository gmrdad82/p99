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

const SESSION: &str = "made-up-door-session";

fn signed_in(home: &Path, stub: &Stub) -> Core {
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[door]\naddress = \"{0}\"\nemail = \"ada@example.com\"\ntoken = \"{SESSION}\"\n\n[spaces.main]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{0}/_p99\"\n\n[spaces.shop]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{0}/shop/_p99\"\n",
            stub.base
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    Core::open(
        OpenOptions {
            config: Some(config),
            data: Some(home.join("data")),
            offline: false,
        },
        |_: Event| {},
    )
    .unwrap()
}

fn space_route(req: &Req) -> Option<Reply> {
    if req.method == "PUT" && req.path.ends_with("/_p99/v1/devices") {
        Some(Reply::ok(json!({ "device": { "id": 1 } })))
    } else if req.method == "POST" && req.path.ends_with("/_p99/v1/devices/forget") {
        Some(Reply::ok(json!({ "removed": true })))
    } else {
        None
    }
}

#[test]
fn a_phone_signed_in_at_the_shared_sign_in_registers_there_once_and_leaves_before_it_signs_out() {
    let home = home("door");
    let stub = Stub::new(|req: &Req| {
        if let Some(reply) = space_route(req) {
            return reply;
        }
        if req.path.starts_with("/id/")
            && req.header("authorization") != Some("Bearer made-up-door-session")
        {
            return Reply::problem(401, "sign in again");
        }
        match (req.method.as_str(), req.path.as_str()) {
            ("PUT", "/id/api/device") => Reply::ok(
                json!({ "registered": true, "platform": "ios", "environment": "sandbox" }),
            ),
            ("DELETE", "/id/api/device") => Reply::ok(json!({ "removed": true })),
            ("POST", "/id/api/accept") => Reply::ok(json!({
                "accepted": true,
                "space": { "handle": "harbor", "slug": "harbor", "name": "Harbor", "url": "https://p99.harbor.example.net/_p99/" }
            })),
            ("POST", "/id/api/signout") => Reply::ok(json!({ "ok": true })),
            _ => Reply::json(404, json!({ "error": "no such route" })),
        }
    });
    let core = signed_in(&home, &stub);
    let first = "ab".repeat(32);
    let second = "cd".repeat(32);
    let told = core.set_push_token(&first, "sandbox", "iPhone").unwrap();
    let mut spaces: Vec<&str> = told.iter().map(|t| t.space.as_str()).collect();
    spaces.sort_unstable();
    assert_eq!(spaces, ["main", "shop"], "the door is not a space");
    assert!(told.iter().all(|t| t.error.is_none()));
    assert_eq!(stub.calls("PUT", "/_p99/v1/devices").len(), 1);
    assert_eq!(stub.calls("PUT", "/shop/_p99/v1/devices").len(), 1);
    let at_door = stub.calls("PUT", "/id/api/device");
    assert_eq!(at_door.len(), 1);
    assert_eq!(
        at_door[0].json(),
        json!({ "platform": "ios", "token": first, "environment": "sandbox", "bundle": "com.pitomd.p99" }),
        "the door is told no device name"
    );
    core.set_push_token(&second, "production", "iPhone")
        .unwrap();
    let at_door = stub.calls("PUT", "/id/api/device");
    assert_eq!(at_door.len(), 2);
    assert_eq!(at_door[1].json()["replaces"], json!(first));
    assert_eq!(at_door[1].json()["token"], json!(second));
    let mut moved = vec![at_door[1].json()];
    for path in ["/_p99/v1/devices", "/shop/_p99/v1/devices"] {
        moved.push(stub.calls("PUT", path)[1].json());
    }
    for told in moved {
        assert_eq!(told["environment"], json!("production"));
        assert_eq!(
            told["replaces"],
            json!(first),
            "a build that moves to production takes its sandbox registration back"
        );
    }
    core.accept_invite("harbor").unwrap();
    let at_door = stub.calls("PUT", "/id/api/device");
    assert_eq!(
        at_door.len(),
        3,
        "an accepted space finds the phone registered"
    );
    assert_eq!(at_door[2].json()["token"], json!(second));
    assert_eq!(at_door[2].json().get("replaces"), None);
    core.sign_out().unwrap();
    let seen = stub.seen();
    let place = |method: &str, path: &str| {
        seen.iter()
            .position(|r| r.is(method, path))
            .unwrap_or_else(|| panic!("no {method} {path}"))
    };
    let removed = stub.calls("DELETE", "/id/api/device");
    assert_eq!(removed.len(), 1);
    assert_eq!(removed[0].json(), json!({ "token": second }));
    assert!(
        place("DELETE", "/id/api/device") < place("POST", "/id/api/signout"),
        "the phone leaves while its sign-in still stands"
    );
    assert_eq!(stub.calls("POST", "/_p99/v1/devices/forget").len(), 1);
    assert_eq!(stub.calls("POST", "/shop/_p99/v1/devices/forget").len(), 1);
    assert_eq!(core.push_token(), None);
    assert_eq!(core.signed_in(), None);
}

#[test]
fn a_challenge_pushed_to_the_phone_goes_back_with_its_token_on_its_own_sign_in() {
    let home = home("door-proof");
    let good = format!("{}Zz", "Ab3_-".repeat(8) + "x");
    let wanted = good.clone();
    let stub = Stub::new(move |req: &Req| {
        if let Some(reply) = space_route(req) {
            return reply;
        }
        if req.header("authorization") != Some("Bearer made-up-door-session") {
            return Reply::problem(401, "sign in again");
        }
        match (req.method.as_str(), req.path.as_str()) {
            ("PUT", "/id/api/device") => Reply::json(
                202,
                json!({ "registered": false, "proving": true, "platform": "ios", "environment": "sandbox" }),
            ),
            ("POST", "/id/api/device/prove") if req.json()["challenge"] == json!(wanted) => {
                Reply::ok(
                    json!({ "registered": true, "platform": "ios", "environment": "sandbox" }),
                )
            }
            ("POST", "/id/api/device/prove") => {
                Reply::json(403, json!({ "error": "that proof is wrong or expired" }))
            }
            ("DELETE", "/id/api/device") => Reply::ok(json!({ "removed": true })),
            ("POST", "/id/api/signout") => Reply::ok(json!({ "ok": true })),
            _ => Reply::json(404, json!({ "error": "no such route" })),
        }
    });
    let core = signed_in(&home, &stub);
    assert_eq!(good.len(), 43);
    assert!(
        !core.prove_push(&good).unwrap(),
        "a phone that holds no token has nothing to prove"
    );
    assert!(stub.calls("POST", "/id/api/device/prove").is_empty());
    let token = "ab".repeat(32);
    let told = core.set_push_token(&token, "sandbox", "iPhone").unwrap();
    assert!(
        told.iter().all(|t| t.error.is_none()),
        "a registration that waits for its proof is no error: {told:?}"
    );
    assert!(core.prove_push(&format!(" {good} ")).unwrap());
    let proofs = stub.calls("POST", "/id/api/device/prove");
    assert_eq!(proofs.len(), 1);
    assert_eq!(
        proofs[0].json(),
        json!({ "token": token, "challenge": good }),
        "the proof carries the token and the challenge and nothing else"
    );
    let other = "c".repeat(43);
    assert!(
        !core.prove_push(&other).unwrap(),
        "a challenge the shared sign-in refuses is no error"
    );
    assert_eq!(stub.calls("POST", "/id/api/device/prove").len(), 2);
    assert_eq!(
        core.prove_push("not a challenge").unwrap_err().kind,
        p99_core::api::ErrorKind::Invalid
    );
    assert_eq!(
        stub.calls("POST", "/id/api/device/prove").len(),
        2,
        "a malformed challenge is never sent"
    );
    core.sign_out().unwrap();
    assert!(!core.prove_push(&good).unwrap());
    assert_eq!(
        stub.calls("POST", "/id/api/device/prove").len(),
        2,
        "signed out, nothing is sent"
    );
}

#[test]
fn an_older_shared_sign_in_or_one_that_refuses_the_phone_is_no_error_and_is_asked_once() {
    for (name, status) in [("door-404", 404), ("door-409", 409), ("door-429", 429)] {
        let home = home(name);
        let stub = Stub::new(move |req: &Req| {
            if let Some(reply) = space_route(req) {
                return reply;
            }
            match (req.method.as_str(), req.path.as_str()) {
                ("POST", "/id/api/signout") => Reply::ok(json!({ "ok": true })),
                _ => Reply::json(status, json!({ "error": "refused", "message": "not here" })),
            }
        });
        let core = signed_in(&home, &stub);
        let token = "ef".repeat(32);
        let told = core.set_push_token(&token, "production", "iPad").unwrap();
        assert_eq!(told.len(), 2, "{status}");
        assert!(told.iter().all(|t| t.error.is_none()), "{status}: {told:?}");
        assert_eq!(
            stub.calls("PUT", "/id/api/device").len(),
            1,
            "{status}: asked once, never again in a loop"
        );
        assert_eq!(core.push_token().as_deref(), Some(token.as_str()));
        assert_eq!(core.signed_in().as_deref(), Some("ada@example.com"));
        core.sign_out().unwrap();
        assert_eq!(stub.calls("DELETE", "/id/api/device").len(), 1, "{status}");
        assert_eq!(stub.calls("POST", "/id/api/signout").len(), 1, "{status}");
        assert_eq!(core.push_token(), None);
    }
}

#[test]
fn a_phone_with_no_sign_in_at_the_shared_sign_in_tells_it_nothing() {
    let home = home("no-door");
    let stub = Stub::new(|req: &Req| {
        space_route(req).unwrap_or_else(|| Reply::json(404, json!({ "error": "no such route" })))
    });
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[door]\naddress = \"{0}\"\n\n[spaces.main]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{0}/_p99\"\n",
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
    core.set_push_token(&"ab".repeat(32), "sandbox", "iPhone")
        .unwrap();
    core.sign_out().unwrap();
    assert_eq!(stub.calls("PUT", "/_p99/v1/devices").len(), 1);
    assert!(
        stub.seen().iter().all(|r| !r.path.starts_with("/id/")),
        "no sign-in there, no call there"
    );
}

#[test]
fn a_phone_that_holds_a_token_registers_it_at_the_shared_sign_in_when_it_signs_in() {
    let home = home("sign-in");
    unsafe { std::env::set_var(p99_core::keychain::FIXTURE_VAR, home.join("keychain")) };
    let stub = Stub::new(|req: &Req| {
        if let Some(reply) = space_route(req) {
            return reply;
        }
        match (req.method.as_str(), req.path.as_str()) {
            ("POST", "/id/api/check") => Reply::ok(json!({
                "token": SESSION,
                "email": "ada@example.com",
                "expires_at": "2999-01-01T00:00:00Z",
                "spaces": []
            })),
            ("PUT", "/id/api/device") => Reply::ok(json!({ "registered": true })),
            _ => Reply::json(404, json!({ "error": "no such route" })),
        }
    });
    let config = home.join("config.toml");
    std::fs::write(&config, format!("[door]\naddress = \"{}\"\n", stub.base)).unwrap();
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
    let token = "ab".repeat(32);
    assert!(
        core.set_push_token(&token, "production", "iPhone")
            .unwrap()
            .is_empty()
    );
    assert!(stub.calls("PUT", "/id/api/device").is_empty());
    core.sign_in("ada@example.com", "123456").unwrap();
    let at_door = stub.calls("PUT", "/id/api/device");
    assert_eq!(at_door.len(), 1);
    assert_eq!(
        at_door[0].header("authorization"),
        Some(format!("Bearer {SESSION}").as_str())
    );
    assert_eq!(
        at_door[0].json(),
        json!({ "platform": "ios", "token": token, "environment": "production", "bundle": "com.pitomd.p99" })
    );
}

#[test]
fn leaving_a_space_this_phone_only_joined_takes_its_token_back_there_ends_its_session_there_and_forgets_its_kept_secret()
 {
    let home = home("leave");
    let stub = Stub::new(|req: &Req| {
        if req.is("PUT", "/_p99/api/devices") || req.is("PUT", "/_p99/v1/devices") {
            Reply::ok(json!({ "device": { "id": 1 } }))
        } else if req.is("POST", "/_p99/api/devices/forget") {
            Reply::ok(json!({ "removed": true }))
        } else if req.is("POST", "/_p99/app/signout") {
            Reply::ok(json!({ "ok": true }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let kept = p99_core::keychain::store("lab.session", "made-up-session").unwrap();
    let away = p99_core::keychain::store("den.session", "made-up-den-session").unwrap();
    assert_eq!(kept, "keychain:lab.session");
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[spaces.den]\nname = \"Den\"\nhandle = \"den\"\nurl = \"http://127.0.0.1:1/_p99\"\nsession = \"{away}\"\n\n[spaces.lab]\nname = \"Lab\"\nhandle = \"lab\"\nurl = \"{0}/_p99\"\nsession = \"{kept}\"\n\n[spaces.main]\naccount_id = \"acc1\"\nkey = \"{KEY}\"\nurl = \"{0}/_p99\"\n",
            stub.base
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    std::fs::create_dir_all(home.join("data").join("files").join("lab")).unwrap();
    let core = Core::open(
        OpenOptions {
            config: Some(config.clone()),
            data: Some(home.join("data")),
            offline: false,
        },
        |_: Event| {},
    )
    .unwrap();
    let token = "ab".repeat(32);
    core.set_push_token(&token, "sandbox", "iPhone").unwrap();
    assert!(
        !core.forget_space("main").unwrap(),
        "a space with a key stays"
    );
    assert!(stub.calls("POST", "/_p99/app/signout").is_empty());
    assert!(core.forget_space("lab").unwrap());
    let seen = stub.seen();
    let forgot = seen
        .iter()
        .position(|r| r.is("POST", "/_p99/api/devices/forget"))
        .expect("the space is asked to forget this phone");
    let ended = seen
        .iter()
        .position(|r| r.is("POST", "/_p99/app/signout"))
        .expect("the space is asked to end the session");
    assert!(
        forgot < ended,
        "the phone is forgotten while the session still stands"
    );
    assert_eq!(seen[forgot].json(), json!({ "token": token }));
    for at in [forgot, ended] {
        assert_eq!(
            seen[at].header("authorization"),
            Some("Bearer made-up-session")
        );
        assert_eq!(seen[at].header("x-p99-app"), Some("1"));
    }
    assert_eq!(stub.calls("POST", "/_p99/api/devices/forget").len(), 1);
    assert_eq!(stub.calls("POST", "/_p99/app/signout").len(), 1);
    assert!(
        p99_core::keychain::read("lab.session").is_err(),
        "the session kept in the keychain is forgotten"
    );
    assert_eq!(
        p99_core::keychain::read("den.session").unwrap(),
        "made-up-den-session"
    );
    assert!(!home.join("data").join("files").join("lab").exists());
    assert!(
        core.forget_space("den").unwrap(),
        "a space that cannot be reached is still removed"
    );
    assert!(p99_core::keychain::read("den.session").is_err());
    let slugs: Vec<String> = core.spaces().into_iter().map(|s| s.slug).collect();
    assert_eq!(slugs, ["main"]);
    let text = std::fs::read_to_string(&config).unwrap();
    assert!(
        !text.contains("spaces.lab") && !text.contains("spaces.den"),
        "{text}"
    );
    assert!(text.contains("[spaces.main]"), "{text}");
    assert_eq!(core.push_token().as_deref(), Some(token.as_str()));
}

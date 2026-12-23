use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};

use p99_core::api::{Core, Event, OpenOptions};
use serde_json::json;

#[path = "../../tests/cli/stub.rs"]
mod stub;

use stub::{Reply, Req, Stub};

const DOOR_TOKEN: &str = "door-token-0123456789abcdefghijklmnopqrstuvw";
const SESSION: &str = "space-token-0123456789abcdefghijklmnopqrstu";

fn home(name: &str) -> PathBuf {
    let home = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("tmp")
        .join("back")
        .join(format!("{name}-{}", std::process::id()));
    let _ = std::fs::remove_dir_all(&home);
    std::fs::create_dir_all(&home).unwrap();
    for (var, path) in p99_core::paths::homes(&home, home.join("run")) {
        unsafe { std::env::set_var(var, path) };
    }
    home
}

fn until(what: &str, check: impl Fn() -> bool) {
    let end = Instant::now() + Duration::from_secs(10);
    while !check() {
        assert!(Instant::now() < end, "waited 10 s for {what}");
        std::thread::sleep(Duration::from_millis(20));
    }
}

#[test]
fn a_person_who_left_a_space_comes_back_by_joining_it_with_its_link_and_it_is_accepted_and_listed_again()
 {
    let home = home("link");
    let space = Stub::new(|req: &Req| {
        if req.is("POST", "/_p99/app/session") {
            Reply::ok(json!({
                "token": SESSION, "expires_at": "2999-01-01T00:00:00Z", "email": "ada@example.com",
                "name": "Ada Lovelace", "role": "editor",
                "space": { "slug": "lab", "name": "The Lab", "handle": "lab" },
            }))
        } else if req.is("POST", "/_p99/app/signout") {
            Reply::ok(json!({ "ok": true }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let address = format!("{}/_p99/", space.base);
    let seat = Arc::new(Mutex::new("accepted"));
    let held = seat.clone();
    let listed_at = address.clone();
    let door = Stub::new(move |req: &Req| {
        if req.header("authorization") != Some(&format!("Bearer {DOOR_TOKEN}")) {
            return Reply::json(401, json!({ "error": "sign in again" }));
        }
        let mut seat = held.lock().unwrap();
        let shown = json!({ "handle": "lab", "name": "The Lab", "url": listed_at });
        let full = json!({ "handle": "lab", "slug": "lab", "name": "The Lab", "url": listed_at, "linked": true, "version": null });
        match (req.method.as_str(), req.path.as_str()) {
            ("GET", "/id/api/spaces") => Reply::ok(match *seat {
                "accepted" => {
                    json!({ "email": "ada@example.com", "spaces": [full], "invites": [] })
                }
                _ => {
                    json!({ "email": "ada@example.com", "spaces": [], "invites": [], "declined": [shown] })
                }
            }),
            ("POST", "/id/api/decline") if req.json()["handle"] == "lab" => {
                *seat = "declined";
                Reply::ok(json!({ "declined": true, "handle": "lab" }))
            }
            ("POST", "/id/api/accept") if req.json()["url"] == listed_at.as_str() => {
                *seat = "accepted";
                Reply::ok(json!({ "accepted": true, "space": full }))
            }
            _ => Reply::json(404, json!({ "error": "no such route" })),
        }
    });
    let config = home.join("config.toml");
    std::fs::write(
        &config,
        format!(
            "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n\n[door]\naddress = \"{}\"\nemail = \"ada@example.com\"\ntoken = \"{DOOR_TOKEN}\"\n",
            door.base
        ),
    )
    .unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&config, std::fs::Permissions::from_mode(0o600)).unwrap();
    }
    let changes = Arc::new(Mutex::new(0));
    let told = changes.clone();
    let core = Core::open(
        OpenOptions {
            config: Some(config),
            data: Some(home.join("data")),
            offline: false,
        },
        move |event: Event| {
            if matches!(event, Event::SpacesChanged) {
                *told.lock().unwrap() += 1;
            }
        },
    )
    .unwrap();
    let link = format!("{}/#p99=k7m2-q9x4-ab3d", space.base);

    let first = core.join(&link, None).unwrap();
    until("the first join to ask the shared sign-in", || {
        !door.calls("GET", "/id/api/spaces").is_empty()
    });
    let listed = core.door_list().unwrap();
    assert_eq!(
        (
            listed.spaces.len(),
            listed.spaces[0].joined,
            listed.spaces[0].linked
        ),
        (1, true, true)
    );
    assert!(
        door.calls("POST", "/id/api/accept").is_empty(),
        "a space already in her list is not accepted again"
    );

    core.decline_invite("lab").unwrap();
    assert!(core.forget_space(&first.slug).unwrap());
    assert_eq!(space.calls("POST", "/_p99/app/signout").len(), 1);
    let left = core.door_list().unwrap();
    assert!(left.spaces.is_empty() && left.invites.is_empty());
    assert!(core.spaces().is_empty());
    assert_eq!(*seat.lock().unwrap(), "declined");

    let back = core.join(&link, None).unwrap();
    assert_eq!(back.slug, first.slug);
    until("the shared sign-in to be told she accepts it again", || {
        door.calls("POST", "/id/api/accept").len() == 1
    });
    assert_eq!(
        door.calls("POST", "/id/api/accept")[0].json(),
        json!({ "url": address })
    );
    until("the app to be told its spaces changed", || {
        *changes.lock().unwrap() == 1
    });
    assert_eq!(*seat.lock().unwrap(), "accepted");
    let again = core.door_list().unwrap();
    assert_eq!(again.spaces.len(), 1);
    assert_eq!(
        (
            again.spaces[0].handle.as_str(),
            again.spaces[0].slug.as_str(),
            again.spaces[0].joined,
            again.spaces[0].linked
        ),
        ("lab", back.slug.as_str(), true, true)
    );
    let slugs: Vec<String> = core.spaces().into_iter().map(|s| s.slug).collect();
    assert_eq!(slugs, std::slice::from_ref(&back.slug));
    assert_eq!(space.calls("POST", "/_p99/app/session").len(), 2);
    for call in door.seen() {
        assert!(
            !call.text().contains("k7m2"),
            "the code went to the shared sign-in"
        );
    }
}

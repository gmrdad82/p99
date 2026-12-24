use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, scratch};

const PNG: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR";
const TAKEN: &str = "@grace.hopper is taken, or too close to someone else's username";

#[test]
fn us_profile_001_p99_profile_sets_name_username_and_picture_and_reads_them_back() {
    let held = Arc::new(Mutex::new(json!({
        "email": "ada@example.com",
        "name": "Ada",
        "username": "ada",
        "avatar": null,
    })));
    let space = held.clone();
    let h = Home::new("us-profile-001-cli", move |req: &Req| {
        let mut me = space.lock().unwrap();
        if req.is("GET", "/_p99/v1/me/profile") {
            Reply::ok(me.clone())
        } else if req.is("PATCH", "/_p99/v1/me/profile") {
            let asked = req.json();
            if asked["username"] == "grace.hopper" {
                return Reply::problem(409, TAKEN);
            }
            for field in ["name", "username"] {
                if let Some(v) = asked.get(field) {
                    me[field] = v.clone();
                }
            }
            Reply::ok(me.clone())
        } else if req.is("PUT", "/_p99/v1/me/avatar") {
            assert_eq!(req.header("content-type"), Some("image/png"));
            assert_eq!(req.body, PNG);
            let url = format!("/_p99/v1/avatars/{}?v=1", me["username"].as_str().unwrap());
            me["avatar"] = json!(url);
            Reply::ok(json!({ "avatar": url }))
        } else if req.is("DELETE", "/_p99/v1/me/avatar") {
            me["avatar"] = Value::Null;
            Reply::ok(json!({ "avatar": null }))
        } else {
            fake::any(req)
        }
    });
    let picture = scratch("us-profile-001-picture").join("ada.png");
    std::fs::write(&picture, PNG).unwrap();
    let not_a_picture = picture.with_file_name("ada.txt");
    std::fs::write(&not_a_picture, b"hello").unwrap();

    h.p99(&[
        "profile",
        "--name",
        "Ada Lovelace",
        "--username",
        "ada.lovelace",
        "--picture",
        picture.to_str().unwrap(),
    ])
    .ok();
    let sent: Vec<Value> = h
        .stub
        .calls("PATCH", "/_p99/v1/me/profile")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(
        sent,
        [json!({"name": "Ada Lovelace", "username": "ada.lovelace"})]
    );
    assert!(h.stub.writes().iter().all(|r| r.signed));

    h.p99(&["profile", "--username", "grace.hopper"])
        .refused(&format!("{TAKEN} (409)"));
    let picture_puts = h.stub.calls("PUT", "/_p99/v1/me/avatar").len();
    h.p99(&["profile", "--picture", not_a_picture.to_str().unwrap()])
        .refused(&format!(
            "{} is not a PNG, JPEG or WebP image",
            not_a_picture.display()
        ));
    assert_eq!(
        h.stub.calls("PUT", "/_p99/v1/me/avatar").len(),
        picture_puts,
        "nothing was sent for a file that isn't a picture"
    );

    let read = h.p99(&["profile", "--json"]);
    read.ok();
    let read = read.json();
    assert_eq!(read["email"], "ada@example.com");
    assert_eq!(read["name"], "Ada Lovelace");
    assert_eq!(read["username"], "ada.lovelace");
    assert_eq!(read["avatar"], "/_p99/v1/avatars/ada.lovelace?v=1");
    assert_eq!(
        read["signed_in"],
        json!({"shared": null, "spaces": ["main"]})
    );
    assert_eq!(*held.lock().unwrap(), {
        let mut want = read.clone();
        let want_map = want.as_object_mut().unwrap();
        for key in [
            "signed_in",
            "space",
            "sort_spaces",
            "sort_projects",
            "space_order",
            "space_colours",
        ] {
            want_map.remove(key);
        }
        want
    });

    let cleared = h.p99(&["profile", "--no-picture", "--json"]);
    assert_eq!(cleared.ok().json()["avatar"], Value::Null);
    assert_eq!(h.stub.calls("DELETE", "/_p99/v1/me/avatar").len(), 1);
    h.p99(&[
        "profile",
        "--no-picture",
        "--picture",
        picture.to_str().unwrap(),
    ])
    .clap("the argument '--no-picture' cannot be used with '--picture <file>'");
}

#[test]
fn us_profile_002_p99_profile_skips_a_space_on_an_older_p99_and_never_says_deploy() {
    let stub = crate::stub::Stub::new(|req: &Req| {
        if req.is("GET", "/_p99/health") {
            Reply::ok(json!({"ok": true, "version": "4.2.16"}))
        } else if req.under("GET", "/_p99/") || req.under("PATCH", "/_p99/") {
            Reply::problem(404, "no such route")
        } else if req.is("GET", "/two/_p99/v1/me/profile") {
            Reply::ok(json!({
                "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada",
                "avatar": null, "sort_spaces": "manual", "sort_projects": "manual",
                "space_order": [],
            }))
        } else {
            fake::any(req)
        }
    });
    let mut text = crate::home::config(&stub.base);
    text.push_str(&format!(
        "\n[spaces.two]\nname = \"Two\"\naccount_id = \"acc1\"\ntoken = \"cf-token\"\ndatabase_id = \"db2\"\nkey = \"{}\"\nurl = \"{}/two/_p99\"\n",
        crate::stub::KEY,
        stub.base
    ));
    let h = Home::with_config("us-profile-002-cli", stub, &text);

    let read = h.p99(&["profile", "--json"]);
    read.ok();
    assert_eq!(read.json()["space"], "two");
    assert_eq!(read.json()["sort_spaces"], "manual");
    assert!(
        read.stderr.contains(
            "skipped the space main runs an older P99 (4.2.16) that does not keep your profile"
        ),
        "{}",
        read.stderr
    );

    let only = h.p99(&["profile", "--space", "main", "--sort-spaces", "manual"]);
    only.refused(
        "your profile could not be saved: the space main runs an older P99 (4.2.16) that does not keep your profile",
    );
    assert!(!only.stderr.contains("run p99 deploy"));
}

#[test]
fn us_profile_003_p99_profile_space_order_is_the_order_the_app_lists_and_reads_back() {
    let held = Arc::new(Mutex::new(json!({
        "email": "ada@example.com", "name": "Ada", "username": "ada", "avatar": null,
        "sort_spaces": "manual", "sort_projects": "manual", "space_order": [],
    })));
    let space = held.clone();
    let h = Home::new("us-profile-003-cli", move |req: &Req| {
        let mut me = space.lock().unwrap();
        if req.is("GET", "/_p99/v1/me/profile") {
            Reply::ok(me.clone())
        } else if req.is("PATCH", "/_p99/v1/me/profile") {
            for (field, value) in req.json().as_object().unwrap() {
                me[field] = value.clone();
            }
            Reply::ok(me.clone())
        } else {
            fake::any(req)
        }
    });
    h.p99(&["profile", "--space-order", "lab,acme"]).ok();
    assert_eq!(
        h.stub.calls("PATCH", "/_p99/v1/me/profile")[0].json(),
        json!({"space_order": ["lab", "acme"]})
    );
    let read = h.p99(&["profile", "--json"]);
    read.ok();
    assert_eq!(read.json()["space_order"], json!(["lab", "acme"]));
    assert_eq!(held.lock().unwrap()["space_order"], json!(["lab", "acme"]));
}

#[test]
fn us_profile_004_a_person_her_space_knows_is_signed_in_without_the_shared_sign_in() {
    let h = Home::new("us-profile-signed-in", |req: &Req| {
        if req.is("GET", "/_p99/v1/me/profile") {
            Reply::ok(json!({
                "email": "ada@example.com", "name": "Ada Lovelace", "username": "ada.lovelace",
                "avatar": null, "sort_spaces": "smart", "sort_projects": "smart", "space_order": [],
            }))
        } else {
            crate::fake::any(req)
        }
    });
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let said = h.p99_env(&["signin", "--list"], &door);
    assert_eq!(
        said.ok().lines(),
        [
            "Signed in as Ada Lovelace @ada.lovelace through your space on this device: Acme Co",
            "The shared sign-in is not set up here: p99 signin <your e-mail> finds your spaces on another device",
        ]
    );
    let json = h
        .p99_env(&["signin", "--list", "--json"], &door)
        .ok()
        .json();
    assert_eq!(
        (&json["shared"], &json["email"]),
        (&json!(false), &Value::Null)
    );
    assert_eq!(json["person"]["username"], "ada.lovelace");
    assert_eq!(json["spaces"][0]["space"], "main");
    let profile = h.p99_env(&["profile"], &door);
    assert!(
        profile
            .ok()
            .stdout
            .contains("signed in: through your space on this device: Acme Co"),
        "{}",
        profile.stdout
    );
    let before = h.config();
    let out = h.p99_env(&["signout"], &door);
    assert_eq!(
        out.ok().stdout,
        "You weren't signed in by e-mail on this device; your spaces stay as they are\n"
    );
    h.write(&format!(
        "{before}\n[door]\nemail = \"ada@example.com\"\ntoken = \"a-door-token\"\n"
    ));
    let out = h.p99_env(&["signout"], &door);
    assert!(
        out.ok().stdout.starts_with("Signed out of the shared sign-in (ada@example.com) on this device; your spaces stay here with their keys and codes"),
        "{}",
        out.stdout
    );
    for word in ["key", "token"] {
        let before = before.parse::<toml::Table>().unwrap();
        assert_eq!(
            h.toml()["spaces"]["main"][word],
            before["spaces"]["main"][word],
            "a sign-out never takes an owner's key"
        );
    }
    h.p99_env(&["profile"], &door).ok();
}

#[test]
fn us_profile_005_a_person_with_a_space_out_of_reach_is_still_signed_in() {
    let h = Home::new("us-profile-away", |_: &Req| {
        Reply::problem(503, "down for a minute")
    });
    let door = [("P99_DOOR", h.stub.base.as_str())];
    assert_eq!(
        h.p99_env(&["signin", "--list"], &door).ok().lines()[0],
        "Signed in through your space on this device: Acme Co, which does not say who you are right now"
    );
}

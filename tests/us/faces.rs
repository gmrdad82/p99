use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req};

const ADA_FIRST: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR ada first";
const ADA_NEW: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR ada new";
const MARY: &[u8] = b"\x89PNG\r\n\x1a\n\0\0\0\rIHDR mary";

fn avatar(username: &str, version: &str) -> Value {
    json!(format!("/_p99/api/avatars/{username}?v={version}"))
}

#[test]
fn us_faces_001_a_picture_is_fetched_once_per_version_and_served_from_the_cache() {
    let ada = Arc::new(Mutex::new(("aaaa1111", ADA_FIRST)));
    let held = ada.clone();
    let h = Home::new("us-faces-001", move |req: &Req| {
        let (version, bytes) = *held.lock().unwrap();
        if req.is("GET", "/_p99/v1/people") {
            Reply::ok(json!({"people": [
                {"username": "ada.lovelace", "name": "Ada Lovelace", "role": "owner", "avatar": avatar("ada.lovelace", version), "projects": null},
                {"username": "grace.hopper", "name": "Grace Hopper", "role": "editor", "avatar": null, "projects": null},
                {"username": "mary.jackson", "name": "Mary Jackson", "role": "editor", "avatar": avatar("mary.jackson", version), "projects": null},
            ]}))
        } else if req.is("GET", "/_p99/v1/avatars/ada.lovelace") {
            Reply::raw(200, "image/png", bytes)
        } else if req.is("GET", "/_p99/v1/avatars/mary.jackson") {
            Reply::raw(200, "image/png", MARY)
        } else {
            fake::any(req)
        }
    });
    let fetches = |who: &str| {
        h.stub
            .calls("GET", &format!("/_p99/v1/avatars/{who}"))
            .len()
    };
    let picture = |who: &str| h.p99(&["people", "picture", who, "--json"]).ok().json();
    let out = h.dir.join("ada.png");
    let first = h
        .p99(&[
            "people",
            "picture",
            "@Ada.Lovelace",
            "--out",
            out.to_str().unwrap(),
            "--json",
        ])
        .ok()
        .json();
    assert_eq!(first["username"], "ada.lovelace");
    assert_eq!(first["version"], "aaaa1111");
    assert_eq!(first["fetched"], true);
    assert_eq!(std::fs::read(&out).unwrap(), ADA_FIRST);
    assert_eq!(fetches("ada.lovelace"), 1);
    assert!(
        h.stub.calls("GET", "/_p99/v1/avatars/ada.lovelace")[0].signed,
        "the picture comes through the same signed request as the rest"
    );
    let kept = std::path::PathBuf::from(first["path"].as_str().unwrap());
    assert!(kept.starts_with(h.dir.join("cache").join("p99").join("faces")));

    let again = picture("ada.lovelace");
    assert_eq!(again["fetched"], false, "the second ask reads the cache");
    assert_eq!(again["path"], first["path"]);
    assert_eq!(fetches("ada.lovelace"), 1);

    let mary = picture("mary.jackson");
    assert_eq!(mary["version"], "aaaa1111");
    assert_ne!(
        mary["path"], first["path"],
        "one version, two people, two files"
    );
    assert_eq!(std::fs::read(mary["path"].as_str().unwrap()).unwrap(), MARY);
    assert_eq!(
        std::fs::read(&kept).unwrap(),
        ADA_FIRST,
        "never another's face"
    );

    *ada.lock().unwrap() = ("bbbb2222", ADA_NEW);
    let new = picture("ada.lovelace");
    assert_eq!(new["version"], "bbbb2222");
    assert_eq!(new["fetched"], true, "a new upload is fetched again");
    assert_eq!(fetches("ada.lovelace"), 2);
    assert_eq!(
        std::fs::read(new["path"].as_str().unwrap()).unwrap(),
        ADA_NEW
    );
    assert!(!kept.exists(), "the old version is dropped from the cache");

    let grace = picture("grace.hopper");
    assert_eq!(grace["version"], Value::Null);
    assert_eq!(grace["path"], Value::Null);
    assert_eq!(fetches("grace.hopper"), 0);
    let said = h.p99(&["people", "picture", "grace.hopper"]);
    assert_eq!(
        said.ok().stdout.trim(),
        "@grace.hopper has no picture; P99 shows their marble"
    );
    h.p99(&["people", "picture", "nobody"])
        .refused("@nobody is not among the people of main");
}

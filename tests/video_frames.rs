use std::sync::Mutex;

use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::Reply;

const FILM: &[u8] = include_bytes!("../core/tests/fixtures/films/scene.mp4");
const FRAME: &str = "/_p99/v1/files/41/frame";

fn attached(more: serde_json::Value) -> Reply {
    let mut file = json!({"id": 41, "name": "checkout.mp4", "type": "video/mp4", "bytes": FILM.len(), "role": "file"});
    for (name, value) in more.as_object().unwrap() {
        file[name] = value.clone();
    }
    Reply::json(201, file)
}

#[test]
fn a_video_is_attached_first_and_its_frame_stored_beside_it() {
    let h = Home::new("frame-kept", |req| match req.method.as_str() {
        "PUT" if req.path == FRAME => attached(json!({"frame": true, "seconds": 10})),
        "PUT" => attached(json!({"frame": false, "seconds": null})),
        _ => fake::any(req),
    });
    std::fs::write(h.dir.join("checkout.mp4"), FILM).unwrap();
    std::fs::write(h.dir.join("notes.txt"), "steps").unwrap();
    let out = h.p99(&["card", "attach", "BUG-12", "checkout.mp4", "--json"]);
    out.ok();
    assert_eq!(out.json()["attachments"][0]["frame"], true);
    assert_eq!(out.json()["attachments"][0]["seconds"], 10);
    let puts: Vec<_> = h
        .stub
        .seen()
        .into_iter()
        .filter(|r| r.method == "PUT")
        .collect();
    assert_eq!(puts.len(), 2);
    assert_eq!(puts[0].body, FILM);
    assert_eq!(puts[1].path, FRAME);
    assert!(puts[1].signed);
    assert_eq!(puts[1].param("seconds"), Some("10"));
    assert_eq!(puts[1].header("content-type"), Some("image/jpeg"));
    assert!(puts[1].body.starts_with(&[0xff, 0xd8]) && puts[1].body.len() < 40 << 10);
}

#[test]
fn an_upload_goes_on_when_the_frame_is_refused_or_the_film_is_broken() {
    let refused = Mutex::new(0);
    let h = Home::new("frame-refused", move |req| match req.method.as_str() {
        "PUT" if req.path == FRAME => {
            *refused.lock().unwrap() += 1;
            Reply::problem(500, "no room")
        }
        "PUT" => attached(json!({"frame": false, "seconds": null})),
        _ => fake::any(req),
    });
    std::fs::write(h.dir.join("checkout.mp4"), FILM).unwrap();
    std::fs::write(h.dir.join("broken.mp4"), &FILM[FILM.len() / 3..]).unwrap();
    std::fs::write(h.dir.join("words.mov"), "not a film").unwrap();
    let out = h.p99(&["card", "attach", "BUG-12", "checkout.mp4", "--json"]);
    out.ok();
    assert_eq!(out.json()["attachments"][0]["frame"], false);
    let sent = h.stub.calls("PUT", FRAME).len();
    assert!(sent >= 1);
    h.p99(&["card", "attach", "BUG-12", "broken.mp4", "words.mov"])
        .ok();
    assert_eq!(h.stub.calls("PUT", FRAME).len(), sent, "nothing to store");
}

#[test]
fn a_space_that_knows_no_frames_is_sent_none() {
    let h = Home::new("frame-older", |req| match req.method.as_str() {
        "PUT" => attached(json!({})),
        _ => fake::any(req),
    });
    std::fs::write(h.dir.join("checkout.mp4"), FILM).unwrap();
    let out = h.p99(&["card", "attach", "BUG-12", "checkout.mp4", "--json"]);
    out.ok();
    assert!(out.json()["attachments"][0].get("frame").is_none());
    assert!(h.stub.calls("PUT", FRAME).is_empty());
}

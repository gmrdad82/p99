use serde_json::json;

use crate::home::Home;
use crate::stub::{Reply, Req};

const TOKEN_END: &str = "a1b2c3";

fn home(name: &str) -> Home {
    Home::new(name, |req: &Req| {
        if req.is("GET", "/_p99/v1/devices") {
            Reply::ok(json!({ "devices": [{
                "id": 3, "platform": "ios", "environment": "production", "bundle": "com.pitomd.p99",
                "name": "Ada's iPhone", "token_end": TOKEN_END,
                "created_at": "2026-12-20T09:00:00.000Z", "last_seen": "2026-12-20T09:30:00.000Z",
            }] }))
        } else if req.is("DELETE", "/_p99/v1/devices/3") {
            Reply::ok(json!({ "id": 3, "removed": true }))
        } else if req.is("DELETE", "/_p99/v1/devices/9") {
            Reply::json(
                404,
                json!({ "error": "not_found", "message": "you have no device with that id" }),
            )
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    })
}

#[test]
fn us_push_001_the_person_lists_their_devices_and_removes_one() {
    let h = home("us-push-001-devices");
    let listed = h.p99(&["devices", "--json"]).ok().json();
    assert_eq!(listed["space"], "main");
    assert_eq!(listed["devices"][0]["name"], "Ada's iPhone");
    assert_eq!(listed["devices"][0]["token_end"], TOKEN_END);
    let shown = h.p99(&["devices"]);
    let text = shown.ok();
    assert!(
        text.stdout
            .contains("Ada's iPhone  ios production  …a1b2c3  last seen 2026-12-20"),
        "{}",
        text.stdout
    );
    let removed = h.p99(&["devices", "remove", "3", "--json"]).ok().json();
    assert_eq!(
        removed,
        json!({ "space": "main", "id": 3, "removed": true })
    );
    h.p99(&["devices", "remove", "9"])
        .refused("you have no device with that id");
    assert_eq!(h.stub.calls("DELETE", "/_p99/v1/devices/3").len(), 1);
}

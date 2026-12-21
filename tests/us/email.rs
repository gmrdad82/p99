use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req};

#[test]
fn us_email_001_p99_email_me_turns_it_off_and_on_in_one_space() {
    let h = Home::new("us-email-001-cli", |req: &Req| {
        if req.is("GET", "/_p99/v1/me/email") {
            Reply::ok(json!({"email": "ada@example.com", "email_me": true}))
        } else if req.is("PATCH", "/_p99/v1/me/email") {
            let on = req.json()["email_me"].clone();
            Reply::ok(json!({"username": "ada", "email_me": on}))
        } else {
            fake::any(req)
        }
    });
    let shown = h.p99(&["email", "me"]);
    shown.ok();
    assert!(
        shown.stdout.starts_with("Email me is on in the space "),
        "{}",
        shown.stdout
    );
    let off = h.p99(&["email", "me", "off"]);
    off.ok();
    assert!(
        off.stdout.contains("Email me is off in the space "),
        "{}",
        off.stdout
    );
    assert!(
        off.stdout.contains("P99 mails you nothing here"),
        "{}",
        off.stdout
    );
    let on = h.p99(&["email", "me", "on", "--json"]);
    assert_eq!(on.json()["email_me"], true);
    let sent: Vec<_> = h
        .stub
        .calls("PATCH", "/_p99/v1/me/email")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(
        sent,
        [json!({"email_me": false}), json!({"email_me": true})]
    );
    assert!(
        h.stub
            .calls("PATCH", "/_p99/v1/me/email")
            .iter()
            .all(|r| r.signed)
    );
    h.p99(&["email", "me", "maybe"])
        .clap("invalid value 'maybe'");
}

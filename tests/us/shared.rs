use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, Stub};

const CONFIG: &str = "[door]\nemail = \"ada@example.com\"\ntoken = \"a-door-token\"\n";

fn door(req: &Req) -> Reply {
    if req.is("GET", "/id/api/signins") {
        Reply::ok(json!({ "signins": [
            { "id": "aaaaaaaaaaaaaaaa", "device": "P99 on a computer", "at": "2026-12-20T09:00:00.000Z", "seen_at": "2026-12-24T08:00:00.000Z", "expires_at": "2027-01-19T09:00:00.000Z", "current": true },
            { "id": "bbbbbbbbbbbbbbbb", "device": null, "at": "2026-12-01T09:00:00.000Z", "seen_at": null, "expires_at": "2026-12-31T09:00:00.000Z", "current": false },
        ]}))
    } else if req.is("POST", "/id/api/signins/end") {
        if req.json() == json!({ "id": "cccccccccccccccc" }) {
            Reply::json(404, json!({ "error": "that sign-in has ended already" }))
        } else {
            Reply::ok(json!({ "ended": 1 }))
        }
    } else {
        Reply::json(404, json!({ "error": "no such route" }))
    }
}

#[test]
fn us_shared_001_a_person_lists_their_sign_ins_and_ends_one_or_all_others() {
    let h = Home::with_config("us-shared-001-signins", Stub::new(door), CONFIG);
    let at = [("P99_DOOR", h.stub.base.as_str())];
    let listed = h.p99_env(&["signins"], &at);
    let text = &listed.ok().stdout;
    assert!(
        text.starts_with("ada@example.com is signed in to the shared board on 2 devices:\n"),
        "{text}"
    );
    assert!(
        text.contains("aaaaaaaaaaaaaaaa  P99 on a computer"),
        "{text}"
    );
    assert!(
        text.contains("last used 2026-12-24 08:00 UTC  this device\n"),
        "{text}"
    );
    assert!(
        text.contains("bbbbbbbbbbbbbbbb  a device not used since this list began  signed in 2026-12-01 09:00 UTC\n"),
        "{text}"
    );
    let raw = h.p99_env(&["signins", "--json"], &at).ok().json();
    assert_eq!(raw["email"], "ada@example.com");
    assert_eq!(raw["signins"][0]["current"], true);
    let one = h.p99_env(&["signins", "end", "bbbbbbbbbbbbbbbb", "--json"], &at);
    assert_eq!(one.ok().json(), json!({ "ended": 1 }));
    h.p99_env(&["signins", "end", "--others"], &at).ok();
    let sent: Vec<_> = h
        .stub
        .calls("POST", "/id/api/signins/end")
        .iter()
        .map(|r| r.json())
        .collect();
    assert_eq!(
        sent,
        [
            json!({ "id": "bbbbbbbbbbbbbbbb" }),
            json!({ "others": true })
        ]
    );
    h.p99_env(&["signins", "end", "cccccccccccccccc"], &at)
        .refused("that sign-in has ended already");
    h.p99_env(&["signins", "end", "--others", "--agent"], &at)
        .refused("only a person ends a sign-in; run it without --agent, at your own terminal");
    assert_eq!(h.stub.calls("POST", "/id/api/signins/end").len(), 3);
}

#[test]
fn us_shared_002_the_owner_shuts_the_shared_board_reads_its_record_and_opens_it() {
    let h = Home::new("us-shared-002-switch", |req: &Req| {
        if req.is("POST", "/_p99/v1/shared") {
            let shut = req.json()["shut"] == true;
            Reply::ok(json!({
                "shut": shut,
                "since": if shut { json!("2026-12-24T09:00:00.000Z") } else { json!(null) },
                "sign_ins": 4,
                "record": [
                    { "at": "2026-12-24T08:00:00.000Z", "kind": "signed_in", "who": "0123456789ab", "what": "Chrome on Linux" },
                    { "at": "2026-12-23T08:00:00.000Z", "kind": "space_linked", "who": null, "what": "globex" },
                ],
            }))
        } else {
            fake::any(req)
        }
    });
    let seen = h.p99(&["shared"]);
    assert_eq!(
        seen.ok().stdout,
        "Open: banners are relayed and connectors answer\n\
         Sign-ins held now: 4\n\
         On record, newest first, in UTC:\n\
         2026-12-24 08:00  signed in  Chrome on Linux  person 0123456789ab\n\
         2026-12-23 08:00  space linked  globex\n"
    );
    let shut = h.p99(&["shared", "shut"]);
    assert_eq!(
        shut.ok().stdout,
        "Shut since 2026-12-24 09:00 UTC: no banner is relayed and no connector answers; p99 shared open starts them again\n\
         Sign-ins held now: 4\n"
    );
    h.p99(&["shared", "open", "--agent"]).refused(
        "only a person opens the shared board's connections again; run it without --agent",
    );
    let open = h.p99(&["shared", "open", "--json"]).ok().json();
    assert_eq!(open["shut"], false);
    h.p99(&["shared", "--email", "ada@example.com"]).ok();
    let calls = h.stub.calls("POST", "/_p99/v1/shared");
    assert!(calls.iter().all(|r| r.signed));
    let sent: Vec<_> = calls.iter().map(|r| r.json()).collect();
    assert_eq!(
        sent,
        [
            json!({}),
            json!({ "shut": true }),
            json!({ "shut": false }),
            json!({ "email": "ada@example.com" })
        ]
    );
}

#![cfg(unix)]

use serde_json::{Value, json};

use super::cloudflare::{
    self as cloud, Cloud, KEY, Shared, TOKEN, UPLOAD, all, cf_calls, is_hex, metadata, never_shows,
    sha256_hex, writes_in,
};
use crate::home::Home;
use crate::stub::Req;

const DOOR: &str = "https://p99.pitomd.com";
const RESERVE: &str = "/health/p99.pitomd.com/id/link/reserve";
const CONFIRM: &str = "/health/p99.pitomd.com/id/link/confirm";
const UNLINK: &str = "/health/p99.pitomd.com/id/link/unlink";
const SYNC: &str = "/health/example.com/_p99/v1/link/sync";
const DROP_KEY: &str = "/cf/accounts/acc1/workers/scripts/p99/secrets/LINK_KEY";

fn space() -> Cloud {
    let mut cloud = cloud::live();
    cloud.secrets = vec![
        ("KEY_P99".into(), KEY.into()),
        ("MANAGERS".into(), "ada@example.com".into()),
    ];
    cloud.routes = vec![("example.com/_p99/*".into(), "p99".into())];
    cloud
}

fn at(h: &Home, method: &str, path: &str) -> Vec<usize> {
    h.stub
        .seen()
        .iter()
        .enumerate()
        .filter(|(_, r)| r.is(method, path))
        .map(|(n, _)| n)
        .collect()
}

fn door_calls(h: &Home) -> Vec<Req> {
    h.stub
        .seen()
        .into_iter()
        .filter(|r| r.path.contains("/id/link/"))
        .collect()
}

fn text_bound(sent: &Value, name: &str) -> Option<String> {
    sent["bindings"]
        .as_array()?
        .iter()
        .find(|b| b["name"] == name)?["text"]
        .as_str()
        .map(str::to_owned)
}

fn key_puts(h: &Home) -> Vec<usize> {
    h.stub
        .seen()
        .iter()
        .enumerate()
        .filter(|(_, r)| {
            r.method == "PUT" && r.path.ends_with("/secrets") && r.json()["name"] == "LINK_KEY"
        })
        .map(|(n, _)| n)
        .collect()
}

fn refused_untouched(h: &Home, cf: &Shared, args: &[&str], envs: &[(&str, &str)], why: &str) {
    let before = cf.lock().unwrap().state();
    let config = h.config();
    let seen = h.stub.seen().len();
    let out = h.p99_env(args, envs);
    assert_eq!(out.code, Some(1), "{args:?}: {}", all(&out));
    assert!(out.stderr.contains(why), "{args:?}: {}", out.stderr);
    let later: Vec<Req> = h.stub.seen().into_iter().skip(seen).collect();
    assert!(
        !later.iter().any(|r| r.path.contains("/id/link/")),
        "{args:?} was refused yet called the shared sign-in"
    );
    let sent: Vec<Req> = later
        .into_iter()
        .filter(|r| r.path.starts_with("/cf/"))
        .collect();
    assert!(
        writes_in(&sent).is_empty(),
        "{args:?} was refused yet wrote: {:?}",
        writes_in(&sent)
    );
    assert_eq!(cf.lock().unwrap().state(), before, "{args:?}");
    assert_eq!(h.config(), config, "{args:?}");
    never_shows(&[&out], &[]);
}

#[test]
fn us_space_link_001_an_unlinked_space_ends_on_the_shared_sign_in_and_a_second_run_sends_no_reserve()
 {
    let (h, cf) = cloud::spaced("us-space-link-001", space());
    let first = h.p99(&["spaces", "link", "main"]);
    first.ok();

    let reserves = h.stub.calls("POST", RESERVE);
    assert_eq!(reserves.len(), 1);
    let asked = reserves[0].json();
    let key_hash = asked["key_hash"].as_str().unwrap().to_owned();
    assert!(is_hex(&key_hash), "{asked}");
    assert_eq!(
        asked,
        json!({ "host": "example.com", "want": "example", "name": "Example Co", "key_hash": key_hash, "v": 1 })
    );
    let (reserved, uploads) = (at(&h, "POST", RESERVE)[0], at(&h, "PUT", UPLOAD));
    assert_eq!(uploads.len(), 1, "spaces link uploaded more than once");
    assert!(reserved < uploads[0]);
    let seen = h.stub.seen();
    let sent = metadata(&seen[uploads[0]].text());
    assert_eq!(text_bound(&sent, "HANDLE").as_deref(), Some("example"));
    assert_eq!(text_bound(&sent, "PROFILES_LINK").as_deref(), Some("self"));
    assert_eq!(text_bound(&sent, "DOOR").as_deref(), Some(DOOR));
    assert_eq!(text_bound(&sent, "SPACE").as_deref(), Some("main"));
    let put = key_puts(&h);
    assert_eq!(put.len(), 1);
    let confirms = at(&h, "POST", CONFIRM);
    assert_eq!(confirms.len(), 1);
    assert_eq!(
        seen[confirms[0]].json(),
        json!({ "handle": "example", "host": "example.com", "v": 1 })
    );
    let syncs = at(&h, "POST", SYNC);
    assert_eq!(syncs.len(), 1);
    assert!(uploads[0] < put[0] && put[0] < confirms[0] && confirms[0] < syncs[0]);

    let link_key = {
        let state = cf.lock().unwrap();
        assert_eq!(state.synced, 1);
        assert!(state.self_linked());
        assert_eq!(state.text("HANDLE").as_deref(), Some("example"));
        assert!(state.secret("PROFILES_KEY").is_none());
        assert_eq!(state.secret("KEY_P99").as_deref(), Some(KEY));
        assert!(state.door.rows[0].live);
        state.secret("LINK_KEY").expect("no LINK_KEY")
    };
    assert_eq!(sha256_hex(&link_key), key_hash);
    for call in cf_calls(&h) {
        assert_eq!(
            call.header("authorization"),
            Some(format!("Bearer {TOKEN}").as_str()),
            "{}",
            call.path
        );
    }
    for call in door_calls(&h) {
        assert_eq!(call.header("authorization"), None, "{}", call.path);
        let body = call.text();
        assert!(!body.contains(TOKEN) && !body.contains(&link_key), "{body}");
    }
    let config = h.toml();
    assert_eq!(config["spaces"]["main"]["handle"].as_str(), Some("example"));
    assert_eq!(config["spaces"]["main"]["link"].as_str(), Some("self"));
    assert!(!h.config().contains(&link_key));
    assert!(
        first.stdout.contains(
            "The space main is on the shared sign-in https://p99.pitomd.com as example: the people it invites find it there once they accept it."
        ),
        "{}",
        first.stdout
    );

    let text = h.config();
    let writes = writes_in(&cf_calls(&h)).len();
    let again = h.p99(&["spaces", "link", "main"]);
    again.ok();
    assert_eq!(
        again.stdout.trim(),
        "main is already linked as example on the shared sign-in https://p99.pitomd.com.\nSee the space in your own list on the shared sign-in:\n  p99 signin ada@example.com\n  p99 spaces accept example"
    );
    let json = h.p99(&["spaces", "link", "main", "--json"]);
    assert_eq!(
        json.ok().json(),
        json!({ "space": "main", "state": "linked", "handle": "example", "door": DOOR, "already": true,
            "accepted": false, "next": ["p99 signin ada@example.com", "p99 spaces accept example"] })
    );
    assert_eq!(h.stub.calls("POST", RESERVE).len(), 1);
    assert_eq!(h.stub.calls("POST", CONFIRM).len(), 1);
    assert_eq!(key_puts(&h).len(), 1);
    assert_eq!(at(&h, "PUT", UPLOAD).len(), 1);
    assert_eq!(writes_in(&cf_calls(&h)).len(), writes);
    assert_eq!(h.config(), text);
    assert_eq!(
        cf.lock().unwrap().secret("LINK_KEY"),
        Some(link_key.clone())
    );
    never_shows(&[&first, &again, &json], &[link_key.as_str()]);
}

#[test]
fn us_space_link_002_unlink_deletes_the_link_key_before_it_tells_the_shared_sign_in() {
    let (h, cf) = cloud::spaced("us-space-link-002", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let uploads = at(&h, "PUT", UPLOAD).len();

    let out = h.p99(&["spaces", "unlink", "main", "--json"]);
    assert_eq!(
        out.ok().json(),
        json!({ "space": "main", "state": "none", "handle": "example", "door": DOOR, "unlinked": true })
    );
    let (dropped, told) = (at(&h, "DELETE", DROP_KEY), at(&h, "POST", UNLINK));
    assert_eq!((dropped.len(), told.len()), (1, 1));
    assert!(
        dropped[0] < told[0],
        "the door was told before the key went"
    );
    let call = &h.stub.seen()[told[0]];
    assert_eq!(call.json(), json!({ "handle": "example", "v": 1 }));
    assert_eq!(call.header("authorization"), None);
    assert_eq!(at(&h, "PUT", UPLOAD).len(), uploads, "unlink uploaded");
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.door.gone, ["example"]);
        assert!(state.door.rows.is_empty());
        assert!(state.secret("LINK_KEY").is_none());
        assert_eq!(state.secret("KEY_P99").as_deref(), Some(KEY));
        assert!(state.worker);
    }
    let config = h.toml();
    assert_eq!(config["spaces"]["main"]["link"].as_str(), Some("none"));
    assert_eq!(config["spaces"]["main"]["handle"].as_str(), Some("example"));

    let again = h.p99(&["spaces", "unlink", "main"]);
    again.ok();
    assert!(
        again.stdout.contains(
            "The space main is off the shared sign-in: https://p99.pitomd.com listed nothing as example."
        ),
        "{}",
        again.stdout
    );
    assert_eq!(at(&h, "DELETE", DROP_KEY).len(), 1);

    let back = h.p99(&["spaces", "link", "main", "--json"]);
    assert_eq!(
        back.ok().json(),
        json!({ "space": "main", "state": "linked", "handle": "example", "door": DOOR, "already": false,
            "accepted": false, "next": ["p99 signin ada@example.com", "p99 spaces accept example"] })
    );
    let state = cf.lock().unwrap();
    assert!(state.self_linked());
    assert!(state.door.rows[0].live);
    assert_eq!(h.toml()["spaces"]["main"]["link"].as_str(), Some("self"));
}

#[test]
fn us_space_link_002_a_shared_sign_in_that_cannot_be_told_leaves_a_listing_that_lapses() {
    let (h, cf) = cloud::spaced("us-space-link-002-deaf", space());
    h.p99(&["spaces", "link", "main"]).ok();
    cf.lock().unwrap().door.deaf = Some((503, "the store is being restored; try again soon"));
    let out = h.p99(&["spaces", "unlink", "main"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "The space main no longer proves its link, but its listing as example on the shared sign-in https://p99.pitomd.com stays for now (the store is being restored; try again soon): it lapses by itself within 30 days."
        ),
        "{}",
        out.stdout
    );
    let state = cf.lock().unwrap();
    assert!(state.secret("LINK_KEY").is_none());
    assert_eq!(state.door.rows.len(), 1);
    assert_eq!(h.toml()["spaces"]["main"]["link"].as_str(), Some("none"));
}

#[test]
fn us_space_link_003_a_space_linked_with_the_stores_token_is_refused_and_nothing_is_sent() {
    let mut store = space();
    store
        .secrets
        .push(("PROFILES_KEY".into(), "store-key-Us4Rd7".into()));
    let (h, cf) = cloud::spaced("us-space-link-003", store);
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "main"],
        &[],
        "main is linked with the profile store's token (its Worker holds PROFILES_KEY), so it is on the shared sign-in already",
    );
    refused_untouched(
        &h,
        &cf,
        &["spaces", "unlink", "main"],
        &[],
        "main is linked with the profile store's token, not by itself",
    );

    let (h, cf) = cloud::spaced("us-space-link-003-env", space());
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "main"],
        &[("P99_PROFILES", "profiles.example.com")],
        "P99_PROFILES is set, so p99 deploy links main with the profile store's token",
    );
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "main"],
        &[("P99_DOOR", "none")],
        "this machine has no shared sign-in address",
    );
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "nowhere"],
        &[],
        "no space is called nowhere; p99 spaces lists them",
    );

    let mut behind = space();
    behind.applied = cloud::first(3);
    let (h, cf) = cloud::spaced("us-space-link-003-behind", behind);
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "main"],
        &[],
        "the database of main waits for changes this p99 brings, so the space is not linked; run this first, then p99 spaces link main:\n  p99 deploy --space main",
    );
    let out = h.p99(&["spaces", "link", "main", "--json"]);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert_eq!(
        out.json(),
        json!({ "space": "main", "state": "refused", "reason": "deploy_first",
            "why": "the database of main waits for changes this p99 brings, so the space is not linked",
            "next": ["p99 deploy --space main", "p99 spaces link main"] })
    );
    assert!(
        out.stderr.contains("  p99 deploy --space main"),
        "{}",
        out.stderr
    );

    let (h, cf) = cloud::spaced("us-space-link-003-behind-moved", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let other = cloud::door_at(&cf);
    cf.lock().unwrap().applied = cloud::first(3);
    refused_untouched(
        &h,
        &cf,
        &["spaces", "link", "main"],
        &[("P99_DOOR", other.base.as_str())],
        "run this first, then p99 spaces link main:\n  p99 deploy --space main",
    );
    assert!(cf.lock().unwrap().secret("LINK_KEY").is_some());
    assert!(other.seen().is_empty());
}

#[test]
fn us_space_link_004_a_space_on_another_shared_sign_in_is_linked_to_the_new_one_then_taken_off_the_old()
 {
    let (h, cf) = cloud::spaced("us-space-link-004", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let other = cloud::door_at(&cf);
    let out = h.p99_env(
        &["spaces", "link", "main", "--json"],
        &[("P99_DOOR", other.base.as_str())],
    );
    let said = out.ok().json();
    assert_eq!(said["state"], "linked");
    assert_eq!(said["door"], other.base.as_str());
    assert_eq!(said["already"], false);
    assert_eq!(
        said["why"],
        "it is off the shared sign-in https://p99.pitomd.com, where it was listed as example"
    );
    assert_eq!(h.stub.calls("POST", UNLINK).len(), 1);
    assert_eq!(
        at(&h, "DELETE", DROP_KEY).len(),
        0,
        "the link key was deleted"
    );
    assert_eq!(other.calls("POST", "/id/link/reserve").len(), 1);
    assert_eq!(other.calls("POST", "/id/link/confirm").len(), 1);
    assert!(h.toml()["spaces"]["main"].get("leaving").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.door.gone, ["example"]);
    assert!(state.door.rows.is_empty());
    assert!(state.other.rows[0].live);
    assert_eq!(state.text("DOOR").as_deref(), Some(other.base.as_str()));
    assert!(state.self_linked());
}

#[test]
fn us_space_link_004_a_new_shared_sign_in_that_refuses_leaves_the_space_on_the_old_one() {
    let (h, cf) = cloud::spaced("us-space-link-004-refused", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let other = cloud::door_at(&cf);
    cf.lock().unwrap().other.closed = Some((
        429,
        "the shared sign-in holds as many spaces as it takes for now",
    ));
    let (before, config) = (cf.lock().unwrap().state(), h.config());
    let writes = writes_in(&cf_calls(&h)).len();
    let out = h.p99_env(
        &["spaces", "link", "main"],
        &[("P99_DOOR", other.base.as_str())],
    );
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(
        out.stderr.contains(&format!(
            "the shared sign-in {} did not take the space main: the shared sign-in holds as many spaces as it takes for now; it stays on the shared sign-in https://p99.pitomd.com as example, and nothing was changed",
            other.base
        )),
        "{}",
        out.stderr
    );
    assert_eq!(other.calls("POST", "/id/link/reserve").len(), 1);
    assert_eq!(other.calls("POST", "/id/link/confirm").len(), 0);
    assert_eq!(
        h.stub.calls("POST", UNLINK).len(),
        0,
        "the old one was told"
    );
    assert_eq!(
        at(&h, "DELETE", DROP_KEY).len(),
        0,
        "the link key was deleted"
    );
    assert_eq!(
        writes_in(&cf_calls(&h)).len(),
        writes,
        "the Worker was written"
    );
    assert_eq!(cf.lock().unwrap().state(), before);
    assert_eq!(h.config(), config);
    {
        let state = cf.lock().unwrap();
        assert!(state.door.rows[0].live && state.door.gone.is_empty());
        assert!(state.other.rows.is_empty());
        assert_eq!(state.text("DOOR").as_deref(), Some(DOOR));
    }
    let still = h.p99(&["spaces", "link", "main", "--json"]);
    let said = still.ok().json();
    assert_eq!(
        (&said["already"], &said["door"]),
        (&json!(true), &json!(DOOR))
    );
    assert_eq!(cf.lock().unwrap().synced, 2);
}

#[test]
fn us_space_link_004_a_move_the_new_shared_sign_in_cannot_confirm_keeps_the_old_listing_until_it_is_finished()
 {
    let (h, cf) = cloud::spaced("us-space-link-004-unconfirmed", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let other = cloud::door_at(&cf);
    cf.lock().unwrap().other.not_yet = true;
    let out = h.p99_env(
        &["spaces", "link", "main"],
        &[("P99_DOOR", other.base.as_str())],
    );
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(
        out.stderr.contains(
            "its listing as example on the shared sign-in https://p99.pitomd.com stays until p99 spaces link main finishes the move"
        ),
        "{}",
        out.stderr
    );
    assert_eq!(
        h.stub.calls("POST", UNLINK).len(),
        0,
        "the old one was told"
    );
    assert_eq!(
        h.toml()["spaces"]["main"]["leaving"][0]["door"].as_str(),
        Some(DOOR)
    );
    assert_eq!(
        h.toml()["spaces"]["main"]["leaving"][0]["handle"].as_str(),
        Some("example")
    );
    {
        let mut state = cf.lock().unwrap();
        assert!(state.door.rows[0].live && state.door.gone.is_empty());
        assert!(!state.other.rows[0].live);
        state.other.not_yet = false;
    }
    let done = h.p99_env(
        &["spaces", "link", "main", "--json"],
        &[("P99_DOOR", other.base.as_str())],
    );
    let said = done.ok().json();
    assert_eq!(said["state"], "linked");
    assert_eq!(said["door"], other.base.as_str());
    assert_eq!(
        said["why"],
        "it is off the shared sign-in https://p99.pitomd.com, where it was listed as example"
    );
    assert_eq!(h.stub.calls("POST", UNLINK).len(), 1);
    assert_eq!(other.calls("POST", "/id/link/reserve").len(), 1);
    assert!(h.toml()["spaces"]["main"].get("leaving").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.door.gone, ["example"]);
    assert!(state.other.rows[0].live);
    assert!(state.self_linked());
}

#[test]
fn us_space_link_008_a_shared_sign_in_that_answers_from_its_last_reading_is_asked_again_when_it_says()
 {
    let (h, cf) = cloud::spaced("us-space-link-008", space());
    cf.lock().unwrap().door.standing = Some((1, 3));
    let started = std::time::Instant::now();
    let said = h.p99(&["spaces", "link", "main", "--json"]).ok().json();
    assert!(
        started.elapsed() >= std::time::Duration::from_millis(300),
        "the next try came before the reading ran out"
    );
    assert_eq!(said["state"], "linked");
    assert_eq!(at(&h, "POST", CONFIRM).len(), 2);
    assert!(cf.lock().unwrap().door.rows[0].live);

    cf.lock().unwrap().door.standing = Some((1, 1));
    let out = h.p99(&["spaces", "unlink", "main", "--json"]);
    let said = out.ok().json();
    assert_eq!(said["unlinked"], true, "{said}");
    assert_eq!(at(&h, "POST", UNLINK).len(), 2);
    let state = cf.lock().unwrap();
    assert!(state.door.rows.is_empty());
    assert_eq!(state.door.gone, ["example"]);
}

fn left_behind(name: &str) -> (Home, Shared) {
    let mut cloud = space();
    cloud.door.rows.push(super::door::Link {
        handle: "example".into(),
        host: "example.com".into(),
        name: "Example Co".into(),
        key_hash: "0".repeat(64),
        live: true,
    });
    cloud::with(name, cloud, |base| {
        format!(
            "{}\n[[spaces.main.leaving]]\ndoor = \"{DOOR}\"\nhandle = \"example\"\n",
            cloud::space_config(base)
        )
    })
}

#[test]
fn us_space_link_004_a_listing_a_move_left_behind_is_taken_off_by_unlink_and_by_delete() {
    let (h, cf) = left_behind("us-space-link-004-left-unlink");
    let out = h.p99(&["spaces", "unlink", "main", "--json"]);
    assert_eq!(
        out.ok().json(),
        json!({ "space": "main", "state": "none", "unlinked": false,
            "why": "it was not on the shared sign-in; it is off the shared sign-in https://p99.pitomd.com, where it was listed as example" })
    );
    assert_eq!(h.stub.calls("POST", UNLINK).len(), 1);
    assert!(h.toml()["spaces"]["main"].get("leaving").is_none());
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.door.gone, ["example"]);
        assert!(state.door.rows.is_empty());
    }

    let (h, cf) = left_behind("us-space-link-004-left-deaf");
    cf.lock().unwrap().door.deaf = Some((503, "the store is being restored; try again soon"));
    let out = h.p99(&["spaces", "unlink", "main"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "its listing as example on the shared sign-in https://p99.pitomd.com stays for now (the store is being restored; try again soon): it lapses by itself within 30 days"
        ),
        "{}",
        out.stdout
    );
    assert_eq!(
        h.toml()["spaces"]["main"]["leaving"][0]["handle"].as_str(),
        Some("example")
    );

    let (h, cf) = left_behind("us-space-link-004-left-delete");
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "took it off the shared sign-in https://p99.pitomd.com, where it was listed as example"
        ),
        "{}",
        out.stdout
    );
    let state = cf.lock().unwrap();
    assert_eq!(state.door.gone, ["example"]);
    assert!(!state.worker);
}

#[test]
fn us_space_link_007_the_spaces_commands_that_change_something_refuse_space_before_any_call() {
    let (h, cf) = cloud::spaced("us-space-link-007", space());
    for (word, takes) in [
        ("delete", "slug"),
        ("link", "slug"),
        ("unlink", "slug"),
        ("accept", "handle"),
        ("decline", "handle"),
    ] {
        for args in [
            vec!["spaces", "--space", "main", word, "main"],
            vec!["spaces", word, "main", "--space", "main"],
            vec!["--space", "main", "spaces", word, "main", "--json"],
        ] {
            refused_untouched(
                &h,
                &cf,
                &args,
                &[],
                &format!(
                    "p99 spaces {word} names its space itself, as p99 spaces {word} <{takes}>: leave out --space"
                ),
            );
        }
    }
    assert!(h.stub.seen().is_empty(), "a refused command called out");
    let listed = h.p99(&["spaces", "--space", "main", "--json"]);
    assert_eq!(listed.ok().json()["spaces"][0]["slug"], "main");
    let text = std::fs::read_to_string(root().join("skills/p99/SKILL.md")).unwrap();
    let head = text.split("\n---\n").next().unwrap();
    assert!(head.contains("Bash(p99 spaces --space *)"), "{head}");
    for word in ["delete", "link", "unlink", "accept", "decline"] {
        assert!(
            !head.contains(&format!("Bash(p99 spaces {word}")),
            "{word} is pre-approved"
        );
    }
    let rule = text
        .lines()
        .find(|l| l.starts_with("- **A space's place on the shared sign-in"))
        .expect("SKILL.md has no rule for the spaces commands");
    for command in [
        "`p99 spaces accept`",
        "`p99 spaces decline`",
        "`p99 spaces link`",
        "`p99 spaces unlink`",
        "`p99 spaces delete`",
    ] {
        assert!(rule.contains(command), "the rule does not name {command}");
    }
    assert!(rule.contains("only on the person's word"), "{rule}");
}

fn root() -> std::path::PathBuf {
    std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

#[test]
fn us_space_link_005_p99_itself_the_skill_pages_and_the_parity_pages_name_both_commands() {
    let (h, _cf) = cloud::spaced("us-space-link-005", space());
    let bare = h.p99(&[]);
    for line in ["p99 spaces link <slug>", "p99 spaces unlink <slug>"] {
        assert!(all(&bare).contains(line), "{line}\n{}", all(&bare));
    }
    let tree = h.p99(&["docs-cli"]);
    for heading in ["### p99 spaces link", "### p99 spaces unlink"] {
        assert!(tree.stdout.contains(heading), "{heading}");
    }
    for page in [
        "skills/p99/SKILL.md",
        "skills/p99/spaces-and-projects.md",
        "skills/p99/troubleshooting.md",
        "ui/PARITY.md",
        "docs/cli-parity.md",
        "docs/guides/setup.md",
    ] {
        let text = std::fs::read_to_string(root().join(page)).unwrap();
        for command in ["p99 spaces link", "p99 spaces unlink"] {
            assert!(text.contains(command), "{page} does not name {command}");
        }
    }
    assert!(h.stub.seen().is_empty());
}

#[test]
fn us_space_link_006_a_deploy_from_a_machine_that_names_another_shared_sign_in_keeps_the_spaces_own()
 {
    let (h, cf) = cloud::spaced("us-space-link-006", space());
    h.p99(&["spaces", "link", "main"]).ok();
    let home = cf.lock().unwrap().text("DOOR").unwrap();
    let other = cloud::door_at(&cf);
    let out = h.p99_env(&["deploy"], &[("P99_DOOR", other.base.as_str())]);
    out.ok();
    assert!(
        other.seen().iter().all(|r| !r.path.contains("/id/link/")),
        "the other shared sign-in was called"
    );
    let state = cf.lock().unwrap();
    assert_eq!(state.text("DOOR"), Some(home));
    assert!(state.self_linked());
    assert!(state.door.gone.is_empty());
}

const SPENT: &str = "the shared sign-in has sent this space's sign-in mails for today: the people invited today can sign in from tomorrow, and more can be invited then";

#[test]
fn us_space_link_007_a_space_that_used_its_days_sign_in_mails_is_told_so_in_one_line() {
    let (h, cf) = cloud::spaced("us-space-link-007", space());
    let calm = h.p99(&["spaces", "link", "main"]);
    calm.ok();
    assert!(!calm.stdout.contains("sign-in mails"), "{}", calm.stdout);
    cf.lock().unwrap().mails_spent = true;
    let out = h.p99(&["spaces", "link", "main"]);
    out.ok();
    assert_eq!(
        out.stdout.lines().filter(|line| *line == SPENT).count(),
        1,
        "{}",
        out.stdout
    );
    let told = h.p99(&["spaces", "link", "main", "--json"]);
    assert_eq!(told.ok().json()["why"], SPENT);
    cf.lock().unwrap().mails_spent = false;
    let after = h.p99(&["spaces", "link", "main", "--json"]);
    assert!(after.ok().json().get("why").is_none());
}

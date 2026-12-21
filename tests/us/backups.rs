use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use super::cloudflare::{TOKEN, blank, fresh};
use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req};

const BACKUPS_ON: &str = "  ok  daily backups on, keeping the last 7\n";

fn held() -> Value {
    json!({
        "backups": [
            {"date": "2026-11-05", "done": false, "started_at": "2026-11-05T03:00:00.000Z", "finished_at": null, "pages": 4, "rows": 120, "bytes": 2048},
            {"date": "2026-11-04", "done": true, "started_at": "2026-11-04T03:00:00.000Z", "finished_at": "2026-11-04T03:15:00.000Z", "pages": 28, "rows": 1234, "bytes": 3_145_728},
            {"date": "2026-11-03", "done": true, "started_at": "2026-11-03T03:00:00.000Z", "finished_at": "2026-11-03T03:15:00.000Z", "pages": 28, "rows": 1200, "bytes": 1536},
        ],
        "restoring": null,
    })
}

fn backups_home(name: &str) -> Home {
    let steps = Arc::new(Mutex::new(0u64));
    Home::new(name, move |req: &Req| {
        if req.is("GET", "/_p99/v1/backups") {
            Reply::ok(held())
        } else if req.is("POST", "/_p99/v1/backups/restore") {
            let mut n = steps.lock().unwrap();
            *n += 1;
            let done = *n >= 3;
            let rows = if done {
                json!({"labels": 6, "items": 40, "comments": 12})
            } else {
                json!({"labels": 6, "items": *n * 10})
            };
            Reply::ok(json!({"restore": {
                "date": req.json()["date"],
                "done": done,
                "table": if done { 28 } else { *n * 5 },
                "tables": 28,
                "rows": rows,
            }}))
        } else {
            fake::any(req)
        }
    })
}

fn restores(h: &Home) -> Vec<Req> {
    h.stub.calls("POST", "/_p99/v1/backups/restore")
}

#[test]
fn us_backup_001_a_new_space_and_every_deploy_say_daily_backups_are_on() {
    let (h, _cf) = blank("us-backup-001-on", fresh());
    let setup = h.p99_env(
        &[
            "setup",
            "--yes",
            "--name",
            "Ada Lovelace",
            "--email",
            "ada@example.com",
            "--host",
            "shop.example.com",
            "--no-mail",
        ],
        &[("P99_TOKEN", TOKEN)],
    );
    setup.ok();
    assert!(setup.stdout.contains(BACKUPS_ON), "{}", setup.stdout);
    assert!(
        setup
            .stdout
            .contains("  backups             on: one a day, keeping the last 7\n"),
        "{}",
        setup.stdout
    );
    assert!(!setup.stdout.to_lowercase().contains("weekly"));
    let deploy = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    deploy.ok();
    assert!(deploy.stdout.contains(BACKUPS_ON), "{}", deploy.stdout);
}

#[test]
fn us_backup_002_the_backups_are_listed_with_the_last_7_kept() {
    let h = backups_home("us-backup-002-list");
    let out = h.p99(&["backups"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "Backups: one a day, keeping the last 7\n\
         2026-11-05  partial     2.0 KB  120 rows\n\
         2026-11-04  done        3.0 MB  1234 rows\n\
         2026-11-03  done        1.5 KB  1200 rows\n"
    );
    let get = h.stub.call("GET", "/_p99/v1/backups");
    assert!(get.signed);
    let json = h.p99(&["backups", "--json"]);
    json.ok();
    assert_eq!(json.json(), held());
}

#[test]
fn us_backup_002_someone_who_is_not_an_owner_of_the_whole_space_is_refused() {
    let h = Home::new("us-backup-002-editor", |req: &Req| {
        if req.under("GET", "/_p99/v1/backups") {
            Reply::problem(403, "only an Owner of the whole space sees the backups")
        } else {
            fake::any(req)
        }
    });
    h.p99(&["backups"])
        .refused("only an Owner of the whole space sees the backups (403)");
}

#[cfg(unix)]
#[test]
fn us_backup_003_typing_the_space_back_at_a_terminal_restores_it() {
    let h = backups_home("us-backup-003-typed");
    let out = crate::live::at_terminal(&h, &["restore", "--date", "2026-11-04"], b"main\n");
    out.ok();
    assert!(
        out.stderr
            .contains("Restore the space main to its backup of 2026-11-04 (finished 2026-11-04 03:15 UTC, 1234 rows):"),
        "{}",
        out.stderr
    );
    assert!(
        out.stderr.contains("files stay in R2 as they are"),
        "{}",
        out.stderr
    );
    assert!(
        out.stderr.contains("Type main to restore it: "),
        "{}",
        out.stderr
    );
    assert_eq!(
        out.stdout,
        "main is back to its backup of 2026-11-04: 58 rows in 3 tables\n\
         Files stay in R2 as they are; everything changed since 2026-11-04 is gone\n"
    );
    let calls = restores(&h);
    assert_eq!(calls.len(), 3);
    assert!(
        calls
            .iter()
            .all(|r| r.signed && r.json() == json!({"date": "2026-11-04"}))
    );
}

#[test]
fn us_backup_003_a_script_restores_with_yes_and_answers_json() {
    let h = backups_home("us-backup-003-yes");
    let out = h.p99(&["restore", "--date", "2026-11-03", "--yes", "--json"]);
    out.ok();
    assert_eq!(
        out.json(),
        json!({"space": "main", "date": "2026-11-03", "rows": {"labels": 6, "items": 40, "comments": 12}, "total": 58})
    );
    assert_eq!(restores(&h).len(), 3);
}

#[cfg(unix)]
#[test]
fn us_backup_003_a_wrong_slug_or_no_yes_off_a_terminal_changes_nothing() {
    for (name, typed) in [
        ("us-backup-003-wrong", &b"acme\n"[..]),
        ("us-backup-003-blank", b"\n"),
    ] {
        let h = backups_home(name);
        let out = crate::live::at_terminal(&h, &["restore", "--date", "2026-11-04"], typed);
        out.refused("main is kept as it is: the slug typed back didn't match");
        assert!(restores(&h).is_empty(), "{name}");
    }
    let h = backups_home("us-backup-003-script");
    h.p99(&["restore", "--date", "2026-11-04"])
        .refused("restoring main needs --yes when no one is at a terminal to type the space back");
    assert!(restores(&h).is_empty());
}

#[test]
fn us_backup_003_a_date_with_no_finished_backup_is_refused_with_the_dates_held() {
    let h = backups_home("us-backup-003-missing");
    h.p99(&["restore", "--date", "2026-11-05", "--yes"])
        .refused("there is no finished backup of 2026-11-05; main holds 2026-11-04, 2026-11-03");
    h.p99(&["restore", "--date", "2026-11-01", "--yes"])
        .refused("there is no finished backup of 2026-11-01; main holds 2026-11-04, 2026-11-03");
    h.p99(&["restore", "--date", "4 Nov", "--yes"])
        .refused("--date takes YYYY-MM-DD, not 4 Nov");
    assert!(restores(&h).is_empty());
}

#[test]
fn us_backup_004_the_store_backups_are_listed_and_restored_with_store() {
    let steps = Arc::new(Mutex::new(0u64));
    let h = Home::new("us-backup-004-store", move |req: &Req| {
        if req.is("GET", "/_p99/v1/backups/store") {
            Reply::ok(json!({
                "backups": [
                    {"date": "2026-11-04", "done": true, "started_at": "2026-11-04T03:00:00.000Z", "finished_at": "2026-11-04T03:00:01.000Z", "pages": 3, "rows": 42, "bytes": 8192},
                ],
                "restoring": null,
            }))
        } else if req.is("POST", "/_p99/v1/backups/store/restore") {
            let mut n = steps.lock().unwrap();
            *n += 1;
            let done = *n >= 2;
            Reply::ok(json!({"restore": {
                "date": req.json()["date"],
                "done": done,
                "table": if done { 3 } else { 1 },
                "tables": 3,
                "rows": if done { json!({"profiles": 14, "seats": 14, "prefs": 14}) } else { json!({"profiles": 14}) },
            }}))
        } else {
            fake::any(req)
        }
    });
    let out = h.p99(&["backups", "--store"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "The profile store's backups: one a day, keeping the last 14\n\
         2026-11-04  done        8.0 KB  42 rows\n"
    );
    assert!(h.stub.call("GET", "/_p99/v1/backups/store").signed);
    h.p99(&["restore", "--store", "--date", "2026-11-05", "--yes"])
        .refused("there is no finished backup of 2026-11-05; the profile store holds 2026-11-04");
    h.p99(&["restore", "--store", "--date", "2026-11-04"])
        .refused("restoring the profile store needs --yes when no one is at a terminal to type p99-profiles back");
    let restored = h.p99(&[
        "restore",
        "--store",
        "--date",
        "2026-11-04",
        "--yes",
        "--json",
    ]);
    restored.ok();
    assert_eq!(
        restored.json(),
        json!({"store": "p99-profiles", "date": "2026-11-04", "rows": {"profiles": 14, "seats": 14, "prefs": 14}, "total": 42})
    );
    let calls = h.stub.calls("POST", "/_p99/v1/backups/store/restore");
    assert_eq!(calls.len(), 2);
    assert!(
        calls
            .iter()
            .all(|r| r.signed && r.json() == json!({"date": "2026-11-04"}))
    );
    assert!(restores(&h).is_empty());
}

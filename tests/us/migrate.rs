use serde_json::{Value, json};

use super::cloudflare::{
    Cloud, KEY, Shared, TOKEN, after, at, cf_calls, first, inserted_in, never_shows, plan_hash,
    recorded, refuses_and_changes_nothing, shipped, since, space_config, spaced, sql_of,
    uploads_in, with, writes_in,
};
use crate::home::Home;
use crate::stub::Req;

const GATED: &str = "0025_digest.sql, 0028_done_marked.sql, 0029_marks_test_and_done.sql, 0033_lean_reads.sql, 0036_board_snapshot.sql, 0042_video_kind.sql, 0047_cards_by_project.sql, 0055_card_people.sql, 0062_places.sql, 0064_private_notes_gone.sql change this space's data";
const CHANGED: &str = "the plan changed since that hash was taken";
const FLOOR: &str = "this space is older than migration 0024, and this P99 no longer carries the plans for the steps before it: deploy it with P99 4.0.13 or earlier first, then run p99 deploy again";

fn v4_rows() -> Vec<(&'static str, Value)> {
    vec![
        ("AS held", json!([{ "held": 2 }])),
        (
            "reporter_agent = 1",
            json!([{ "email": "agent@example.com", "name": "Build Agent", "actions": 3 }]),
        ),
        (
            "GROUP BY kind",
            json!([{ "kind": "bug", "items": 6, "open": 3 }]),
        ),
        (
            "json_extract(config_json, '$.above')",
            json!([{ "host": "example.com", "above": "#cookie-bar", "off": "[\"/admin\"]" }]),
        ),
    ]
}

fn applied(cf: &Shared) -> Vec<String> {
    cf.lock().unwrap().applied.clone()
}

fn plan(h: &Home, extra: &[&str]) -> String {
    let mut args = vec!["migrate", "--plan"];
    args.extend(extra);
    let out = h.p99(&args);
    out.ok();
    out.stdout
}

fn plan_writes_nothing(h: &Home, extra: &[&str]) -> String {
    let n = cf_calls(h).len();
    let text = plan(h, extra);
    let later = since(h, n);
    assert!(
        writes_in(&later).is_empty(),
        "the plan wrote: {:?}",
        writes_in(&later)
    );
    text
}

fn migrations_before_upload(calls: &[Req]) {
    let last = calls
        .iter()
        .rposition(|c| sql_of(c).is_some_and(|s| !recorded(&s).is_empty()))
        .expect("no migration was applied");
    let upload = calls
        .iter()
        .position(|c| c.is("PUT", super::cloudflare::UPLOAD))
        .expect("no upload");
    assert!(upload > last, "the Worker went up before its migrations");
}

#[test]
fn us_migrate_001_the_plan_reads_only_and_its_hash_applies_exactly_the_pending_migrations() {
    let (h, cf) = spaced("us-migrate-plan", at(24, v4_rows()));
    let text = plan_writes_nothing(&h, &[]);
    let hash = plan_hash(&text);
    assert_eq!(plan_hash(&plan_writes_nothing(&h, &[])), hash);
    assert_eq!(applied(&cf), first(24));

    let n = cf_calls(&h).len();
    let shouted = format!("  {}  ", hash.to_ascii_uppercase());
    let out = h.p99(&["deploy", "--json", "--accept-plan", &shouted]);
    out.ok();
    let report = out.json();
    assert_eq!(report["ok"], true);
    assert_eq!(report["migrations"]["accepted"], hash);
    assert_eq!(report["migrations"]["applied"], json!(after(24)));
    let later = since(&h, n);
    assert_eq!(inserted_in(&later), after(24));
    assert_eq!(applied(&cf), shipped());
    migrations_before_upload(&later);

    let n = cf_calls(&h).len();
    h.p99(&["deploy"]).ok();
    assert!(inserted_in(&since(&h, n)).is_empty());
    never_shows(&[&out], &[]);
}

#[test]
fn us_migrate_001_a_deploy_without_the_hash_or_with_a_stale_one_refuses_and_changes_nothing() {
    let (h, cf) = with("us-migrate-refusals", at(24, v4_rows()), |base| {
        format!(
            "{}\n[spaces.other]\naccount_id = \"acc1\"\ntoken = \"{TOKEN}\"\ndatabase_id = \"db2\"\nkey = \"{KEY}\"\n",
            space_config(base)
        )
    });

    let out = refuses_and_changes_nothing(&h, &cf, &["deploy"], GATED);
    assert!(
        out.stderr
            .contains("read `p99 migrate --plan`, answer its decisions, then run again with --accept-plan <hash>"),
        "{}",
        out.stderr
    );

    let main = h
        .p99(&["migrate", "--plan", "--json", "--space", "main"])
        .json();
    let other = h
        .p99(&["migrate", "--plan", "--json", "--space", "other"])
        .json();
    assert_ne!(main["hash"], other["hash"]);
    let hash = main["hash"].as_str().unwrap().to_owned();
    refuses_and_changes_nothing(
        &h,
        &cf,
        &["deploy", "--space", "other", "--accept-plan", &hash],
        CHANGED,
    );

    {
        let mut state = cf.lock().unwrap();
        let kinds = state
            .rows
            .iter_mut()
            .find(|(p, _)| *p == "GROUP BY kind")
            .unwrap();
        kinds.1 = json!([{ "kind": "bug", "items": 7, "open": 4 }]);
    }
    let stale = refuses_and_changes_nothing(&h, &cf, &["deploy", "--accept-plan", &hash], CHANGED);
    assert!(
        stale
            .stderr
            .contains("read `p99 migrate --plan` again and run with its new hash"),
        "{}",
        stale.stderr
    );
    refuses_and_changes_nothing(
        &h,
        &cf,
        &["deploy", "--accept-plan", &"0".repeat(64)],
        CHANGED,
    );
    assert_eq!(applied(&cf), first(24));
    assert!(uploads_in(&cf_calls(&h)).is_empty());
    never_shows(&[&out, &stale], &[]);
}

#[test]
fn us_migrate_001_a_space_below_0024_holding_cards_is_refused_writing_nothing_and_an_empty_one_takes_every_migration()
 {
    let (h, cf) = spaced("us-migrate-floor", at(10, v4_rows()));
    let out = refuses_and_changes_nothing(&h, &cf, &["migrate", "--plan"], FLOOR);
    assert!(out.stdout.is_empty(), "{}", out.stdout);
    refuses_and_changes_nothing(&h, &cf, &["deploy"], FLOOR);
    refuses_and_changes_nothing(&h, &cf, &["deploy", "--json"], FLOOR);
    refuses_and_changes_nothing(
        &h,
        &cf,
        &["deploy", "--accept-plan", &"0".repeat(64)],
        FLOOR,
    );
    assert_eq!(applied(&cf), first(10));
    assert!(uploads_in(&cf_calls(&h)).is_empty());

    let (h, cf) = spaced(
        "us-migrate-floor-empty",
        at(10, vec![("AS held", json!([{ "held": 0 }]))]),
    );
    assert!(plan_writes_nothing(&h, &[]).contains("nothing to migrate"));
    let n = cf_calls(&h).len();
    let done = h.p99(&["deploy"]);
    done.ok();
    let later = since(&h, n);
    assert_eq!(inserted_in(&later), after(10));
    assert_eq!(applied(&cf), shipped());
    migrations_before_upload(&later);
    never_shows(&[&out, &done], &[]);
}

#[test]
fn us_migrate_001_a_migration_that_fails_midway_stops_before_the_upload_and_resumes_next_time() {
    let (h, cf) = spaced(
        "us-migrate-midway",
        Cloud {
            worker: true,
            fail: Some("0007_github.sql".into()),
            rows: vec![("AS held", json!([{ "held": 0 }]))],
            ..Default::default()
        },
    );
    let out = h.p99(&["deploy", "--json"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.contains("p99: Cloudflare /accounts/acc1/d1/database/db1/query: near \"github\": syntax error: SQLITE_ERROR (7500)"),
        "{}",
        out.stderr
    );
    assert_eq!(out.json()["ok"], false);
    assert_eq!(applied(&cf), first(6));
    let calls = cf_calls(&h);
    assert!(uploads_in(&calls).is_empty());
    assert!(!calls.iter().any(|c| c.method != "GET"
        && (c.path.ends_with("/secrets")
            || c.path.ends_with("/schedules")
            || c.path.ends_with("/workers/routes"))));

    cf.lock().unwrap().fail = None;
    let n = cf_calls(&h).len();
    let done = h.p99(&["deploy"]);
    done.ok();
    let later = since(&h, n);
    assert_eq!(inserted_in(&later), after(6));
    assert_eq!(applied(&cf), shipped());
    assert_eq!(uploads_in(&later).len(), 1);
    never_shows(&[&out, &done], &[]);
}

fn sites_rows() -> Vec<(&'static str, Value)> {
    vec![
        ("AS held", json!([{ "held": 2 }])),
        (
            "AS joining",
            json!([
                {"host": "old.example.com", "project": null, "cards": 2, "joining": 2},
                {"host": "shop.example.com", "project": "Shop", "cards": 12, "joining": 9},
            ]),
        ),
        (
            "FROM hooks k",
            json!([
                {"host": "shop.example.com", "service": "slack", "project_id": 1, "project": "Shop"},
                {"host": "dev.example.com", "service": "slack", "project_id": 1, "project": "Shop"},
                {"host": "old.example.com", "service": "discord", "project_id": null, "project": null},
            ]),
        ),
        (
            "FROM github g",
            json!([
                {"host": "shop.example.com", "repo": "acme/shop", "project_id": 1, "project": "Shop"},
                {"host": "blog.example.com", "repo": "Acme/Shop", "project_id": 2, "project": "Blog"},
            ]),
        ),
        ("FROM github_deliveries", json!([{ "n": 31 }])),
    ]
}

#[test]
fn us_migrate_001_the_0047_plan_says_which_cards_join_each_project_and_what_moves_and_stays() {
    let (h, _cf) = spaced("us-migrate-0047", at(45, sites_rows()));
    let text = plan_writes_nothing(&h, &[]);
    assert!(
        text.contains(
            "  pending: 0047_cards_by_project.sql, 0055_card_people.sql, 0062_places.sql, 0064_private_notes_gone.sql\n"
        ),
        "{text}"
    );
    for line in [
        "Cards join their site's project (0047)",
        "  old.example.com: no project; its 2 cards stay without one",
        "  shop.example.com -> Shop: 12 cards, 9 joining it",
        "  hook: the slack hook of shop.example.com moves to Shop",
        "  hook: the slack hook of dev.example.com stays behind: Shop already takes the slack hook of another site",
        "  hook: the discord hook of old.example.com stays behind: its site has no project",
        "  GitHub: acme/shop of shop.example.com moves to Shop",
        "  GitHub: Acme/Shop of blog.example.com stays behind: Acme/Shop is already linked to another project",
        "  31 GitHub deliveries carried over",
        "  - old.example.com has no project, so its 2 cards stay without one: accept it, or move them with p99 edit --project after the deploy",
        "  - the discord hook of old.example.com stays behind (its site has no project) and stops posting: accept it, or set it again with p99 hooks set <project> after the deploy",
    ] {
        assert!(text.contains(&format!("{line}\n")), "{line}:\n{text}");
    }
    let json = h.p99(&["migrate", "--plan", "--json"]).json();
    let sites = &json["plan"]["sites"];
    assert_eq!(sites["deliveries"], 31);
    assert_eq!(sites["hosts"][1]["joining"], 9);
    assert_eq!(sites["hooks"][1]["moves"], false);
    assert_eq!(sites["github"][0]["moves"], true);
    assert_eq!(json["hash"], plan_hash(&text));
}

#[test]
fn us_migrate_001_a_plan_reads_through_a_space_whose_hosts_table_is_already_gone() {
    let mut rows = vec![
        (
            "FROM hosts",
            json!({"d1_error": "no such table: hosts: SQLITE_ERROR"}),
        ),
        (
            "FROM hooks k",
            json!({"d1_error": "no such table: hooks: SQLITE_ERROR"}),
        ),
        (
            "FROM github g",
            json!({"d1_error": "no such table: github: SQLITE_ERROR"}),
        ),
        (
            "FROM github_deliveries",
            json!({"d1_error": "no such table: github_deliveries: SQLITE_ERROR"}),
        ),
    ];
    rows.insert(0, ("AS held", json!([{ "held": 2 }])));
    let (h, _cf) = spaced("us-migrate-no-hosts", at(24, rows));
    let text = plan_writes_nothing(&h, &[]);
    assert!(
        text.contains("\nCards join their site's project (0047)\n  no sites\n"),
        "{text}"
    );
    assert!(
        text.contains("  0 GitHub deliveries carried over\n"),
        "{text}"
    );
    plan_hash(&text);
}

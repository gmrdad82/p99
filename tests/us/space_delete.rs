#![cfg(unix)]

use serde_json::{Value, json};

use super::cloudflare::{
    self as cloud, Cloud, KEY, Shared, TOKEN, all, cf_calls, never_shows,
    refuses_and_changes_nothing, sqls, writes_in,
};
use crate::home::Home;

const SESSION: &str = "session-Us5Jt8Rw2Kq7";
const STORE_TOKEN: &str = "cf-store-Us6Mn3Xv9Pd4";

fn held() -> Cloud {
    Cloud {
        routes: vec![
            ("example.com/_p99/*".into(), "p99".into()),
            ("example.com/shop/*".into(), "shop-www".into()),
        ],
        domains: vec![
            ("board.example.com".into(), "p99".into()),
            ("www.example.com".into(), "shop-www".into()),
        ],
        objects: vec![
            ("files/1/a.png".into(), "e1".into(), b"a".to_vec()),
            ("files/2/b c.png".into(), "e2".into(), b"b".to_vec()),
            (
                "backups/2026-12-01/0.json".into(),
                "e3".into(),
                b"{}".to_vec(),
            ),
        ],
        databases: vec![("db1".into(), "p99".into()), ("db2".into(), "shop".into())],
        buckets: vec!["p99".into(), "shop".into()],
        ..cloud::live()
    }
}

fn home(name: &str, cloud: Cloud) -> (Home, Shared) {
    let (h, cf) = cloud::spaced(name, cloud);
    let files = h.dir.join("data").join("p99").join("files").join("main");
    std::fs::create_dir_all(&files).unwrap();
    std::fs::write(files.join("a.png"), b"a").unwrap();
    (h, cf)
}

fn local_copy(h: &Home) -> bool {
    h.dir
        .join("data")
        .join("p99")
        .join("files")
        .join("main")
        .exists()
}

fn deletes(h: &Home, from: usize) -> Vec<String> {
    cf_calls(h)
        .into_iter()
        .skip(from)
        .filter(|r| r.method == "DELETE")
        .map(|r| r.path.trim_start_matches("/cf").to_owned())
        .collect()
}

fn gone(h: &Home, cf: &Shared) {
    let cloud = cf.lock().unwrap();
    assert!(!cloud.worker, "the Worker is still there");
    assert_eq!(cloud.databases, [("db2".to_owned(), "shop".to_owned())]);
    assert_eq!(cloud.buckets, ["shop"]);
    assert!(cloud.objects.is_empty());
    assert_eq!(
        cloud.routes,
        [("example.com/shop/*".to_owned(), "shop-www".to_owned())]
    );
    assert_eq!(
        cloud.domains,
        [("www.example.com".to_owned(), "shop-www".to_owned())]
    );
    assert!(cloud.others.iter().any(|(name, _)| name == "shop-www"));
    drop(cloud);
    let config = h.toml();
    assert!(empty(&config, "spaces"), "{}", h.config());
    assert!(empty(&config, "hosts"), "{}", h.config());
    assert!(config.get("default_space").is_none(), "{}", h.config());
    assert_eq!(config["me"]["email"].as_str(), Some("ada@example.com"));
    assert!(!local_copy(h), "the local copy is still there");
}

fn empty(config: &toml::Value, table: &str) -> bool {
    config
        .get(table)
        .and_then(toml::Value::as_table)
        .is_none_or(|t| t.is_empty())
}

fn kept(h: &Home, cf: &Shared, before: &Value, config: &str) {
    assert_eq!(&cf.lock().unwrap().state(), before);
    assert_eq!(h.config(), config);
    assert!(local_copy(h));
}

#[test]
fn us_space_delete_001_typing_the_slug_back_deletes_the_space_and_only_what_it_names() {
    let (h, cf) = home("us-space-delete-001", held());
    let keychain = h.dir.join("keychain");
    std::fs::create_dir_all(&keychain).unwrap();
    std::fs::write(keychain.join("p99.main.key"), KEY).unwrap();
    h.write(
        &h.config()
            .replace(&format!("key = \"{KEY}\""), "key = \"keychain:main.key\""),
    );

    let out = crate::live::at_terminal(&h, &["spaces", "delete", "main"], b"main\n");
    out.ok();
    for line in [
        "Delete the space main (Example Co) for good, on the Cloudflare account acc1:",
        "  - the route example.com/_p99/*",
        "  - the Custom Domain board.example.com",
        "  - the Worker p99, with its Durable Object and secrets",
        "  - the D1 database p99 (db1), with every card, comment and code",
        "  - the R2 bucket p99 and its 3 files, backups included",
        "  - [spaces.main] in the config, its 1 secret in the keychain and its local copy",
        "There is no undo. p99 export --to <dir> --space main keeps a copy.",
        "Type main to delete it: ",
    ] {
        assert!(out.stderr.contains(line), "{line}\n{}", out.stderr);
    }
    assert!(!out.stderr.contains("shop"), "{}", out.stderr);
    for line in [
        "The space main is deleted.",
        "Deleted:",
        "  - removed the route example.com/_p99/*",
        "  - removed the Custom Domain board.example.com",
        "  - deleted the Worker p99 with its Durable Object and secrets",
        "  - deleted the D1 database p99 (db1)",
        "  - deleted the R2 bucket p99 with its 3 files",
        "  - removed [spaces.main] from the config and its 1 secret from the keychain",
        "  - removed its local copy",
        "Left:",
        "  - the Cloudflare API token itself: it stays valid until you delete it in the Cloudflare dashboard",
    ] {
        assert!(out.stdout.contains(line), "{line}\n{}", out.stdout);
    }
    gone(&h, &cf);
    assert!(!keychain.join("p99.main.key").exists());
    assert_eq!(
        deletes(&h, 0),
        [
            "/zones/z1/workers/routes/example_com__p99__",
            "/accounts/acc1/workers/domains/d-board.example.com",
            "/accounts/acc1/workers/scripts/p99",
            "/accounts/acc1/d1/database/db1",
            "/accounts/acc1/r2/buckets/p99/objects/files%2F1%2Fa.png",
            "/accounts/acc1/r2/buckets/p99/objects/files%2F2%2Fb%20c.png",
            "/accounts/acc1/r2/buckets/p99/objects/backups%2F2026-12-01%2F0.json",
            "/accounts/acc1/r2/buckets/p99",
        ]
    );
    let script = h
        .stub
        .call("DELETE", "/cf/accounts/acc1/workers/scripts/p99");
    assert_eq!(script.param("force"), Some("true"));
    assert!(
        cf_calls(&h)
            .iter()
            .all(|r| r.header("authorization") == Some(&format!("Bearer {TOKEN}")[..]))
    );
    never_shows(&[&out], &[]);

    h.p99(&["spaces", "delete", "main", "--yes"])
        .refused("no space is called main; p99 spaces lists them");
}

#[test]
fn us_space_delete_002_a_wrong_slug_typed_back_or_no_terminal_keeps_everything() {
    let (h, cf) = home("us-space-delete-002", held());
    let before = cf.lock().unwrap().state();
    let config = h.config();
    for typed in [&b"mian\n"[..], b"MAIN\n", b"\n", b"yes\n"] {
        let n = cf_calls(&h).len();
        let out = crate::live::at_terminal(&h, &["spaces", "delete", "main"], typed);
        out.refused("the space main is kept as it is: the slug typed back didn't match");
        assert!(out.stdout.is_empty(), "{}", out.stdout);
        assert!(writes_in(&cloud::since(&h, n)).is_empty());
        kept(&h, &cf, &before, &config);
        never_shows(&[&out], &[]);
    }
    let n = cf_calls(&h).len();
    h.p99(&["spaces", "delete", "main"]).refused(
        "deleting the space main needs --yes when no one is at a terminal to type the slug back",
    );
    assert_eq!(cf_calls(&h).len(), n, "nothing should reach Cloudflare");
    kept(&h, &cf, &before, &config);
    h.p99(&["spaces", "delete", "other", "--yes"])
        .refused("no space is called other; p99 spaces lists them");
    kept(&h, &cf, &before, &config);
}

#[test]
fn us_space_delete_003_dry_run_lists_what_would_go_and_changes_nothing() {
    let (h, cf) = home("us-space-delete-003", held());
    let before = cf.lock().unwrap().state();
    let config = h.config();

    let out = h.p99(&["spaces", "delete", "main", "--dry-run"]);
    out.ok();
    for line in [
        "Delete the space main (Example Co) for good, on the Cloudflare account acc1:",
        "  - the route example.com/_p99/*",
        "  - the R2 bucket p99 and its 3 files, backups included",
        "There is no undo. p99 export --to <dir> --space main keeps a copy.",
        "Dry run: nothing was changed.",
    ] {
        assert!(out.stdout.contains(line), "{line}\n{}", out.stdout);
    }
    let plan = h.p99(&["spaces", "delete", "main", "--dry-run", "--json", "--yes"]);
    plan.ok();
    assert_eq!(
        plan.json(),
        json!({
            "space": "main",
            "name": "Example Co",
            "account_id": "acc1",
            "worker": {"name": "p99", "exists": true},
            "database": {"name": "p99", "id": "db1", "exists": true},
            "bucket": {"name": "p99", "exists": true, "files": 3},
            "routes": ["example.com/_p99/*"],
            "domains": ["board.example.com"],
            "profile_store": {"linked": false, "reached": false},
            "shared_sign_in": null,
            "keychain": 0,
            "export": "p99 export --to <dir> --space main",
            "dry_run": true,
        })
    );
    assert!(writes_in(&cf_calls(&h)).is_empty(), "a dry run wrote");
    kept(&h, &cf, &before, &config);
    never_shows(&[&out, &plan], &[]);
}

#[test]
fn us_space_delete_004_a_joined_space_is_refused_in_one_line() {
    let (h, cf) = home("us-space-delete-004", held());
    let joined = format!(
        "{}\n[spaces.team]\nname = \"Team\"\nhandle = \"team\"\nurl = \"{}/_p99\"\nsession = \"{SESSION}\"\n",
        h.config(),
        h.stub.base
    );
    h.write(&joined);
    let before = cf.lock().unwrap().state();
    for args in [
        &["spaces", "delete", "team", "--yes"][..],
        &["spaces", "delete", "team", "--dry-run"],
        &["spaces", "delete", "team"],
    ] {
        let out = h.p99(args);
        out.refused(
            "team is a space you joined, not one this machine set up: leaving a joined space is not deleting it",
        );
        assert!(out.stdout.is_empty(), "{}", out.stdout);
        never_shows(&[&out], &[SESSION]);
    }
    assert!(h.stub.seen().is_empty(), "nothing should leave the machine");
    kept(&h, &cf, &before, &joined);
}

#[test]
fn us_space_delete_005_a_worker_of_that_name_on_another_database_is_never_deleted() {
    let mut other = held();
    other.bindings[0] = json!({"type": "d1", "name": "DB", "database_id": "db2"});
    let (h, cf) = home("us-space-delete-005", other);
    let config = h.config();
    let why = "a Worker called p99 already exists in the account and uses another database: it is not this space's Worker, so nothing is deleted";
    let before = cf.lock().unwrap().state();
    refuses_and_changes_nothing(&h, &cf, &["spaces", "delete", "main", "--yes"], why);
    refuses_and_changes_nothing(&h, &cf, &["spaces", "delete", "main", "--dry-run"], why);
    let out = refuses_and_changes_nothing(
        &h,
        &cf,
        &["spaces", "delete", "main", "--yes", "--json"],
        why,
    );
    let last: Value = serde_json::from_str(out.stdout.lines().last().unwrap()).unwrap();
    assert_eq!(last["error"]["code"], "name-taken");
    kept(&h, &cf, &before, &config);

    let mut unbound = held();
    unbound.bindings.remove(0);
    let (h, cf) = home("us-space-delete-005-unbound", unbound);
    refuses_and_changes_nothing(&h, &cf, &["spaces", "delete", "main", "--yes"], why);

    let mut bucket = held();
    bucket.bindings[1] = json!({"type": "r2_bucket", "name": "BUCKET", "bucket_name": "shop"});
    let (h, cf) = home("us-space-delete-005-bucket", bucket);
    refuses_and_changes_nothing(
        &h,
        &cf,
        &["spaces", "delete", "main", "--yes"],
        "the Worker p99 keeps its files in another R2 bucket than p99, the one the config names, so nothing is deleted",
    );

    let mut renamed = held();
    renamed.databases[0] = ("db1".into(), "ledger".into());
    let (h, cf) = home("us-space-delete-005-renamed", renamed);
    refuses_and_changes_nothing(
        &h,
        &cf,
        &["spaces", "delete", "main", "--yes"],
        "the D1 database db1 is called ledger, not p99 as the config names it, so nothing is deleted",
    );
}

#[test]
fn us_space_delete_006_a_run_that_stopped_half_way_is_finished_by_running_it_again() {
    let mut stops = held();
    stops.broken = Some(("DELETE", "/d1/database/db1"));
    let (h, cf) = home("us-space-delete-006", stops);
    let config = h.config();

    let first = h.p99(&["spaces", "delete", "main", "--yes"]);
    assert_eq!(first.code, Some(1), "{}", all(&first));
    assert!(
        first
            .stderr
            .contains("Cloudflare /accounts/acc1/d1/database/db1: HTTP 502"),
        "{}",
        first.stderr
    );
    assert!(
        first
            .stdout
            .contains("  ok  deleted the Worker p99 with its Durable Object and secrets"),
        "{}",
        first.stdout
    );
    {
        let cloud = cf.lock().unwrap();
        assert!(!cloud.worker);
        assert!(cloud.databases.iter().any(|(id, _)| id == "db1"));
        assert_eq!(cloud.buckets, ["p99", "shop"]);
        assert_eq!(cloud.objects.len(), 3);
    }
    assert_eq!(h.config(), config, "the config goes last");
    assert!(local_copy(&h));

    cf.lock().unwrap().broken = None;
    let n = cf_calls(&h).len();
    let again = h.p99(&["spaces", "delete", "main", "--yes"]);
    again.ok();
    for line in [
        "  - no Worker: p99 is already gone",
        "  --  no route or Custom Domain leads to it",
        "  --  the Worker p99 was already gone",
        "  ok  deleted the D1 database p99 (db1)",
        "  ok  deleted the R2 bucket p99 with its 3 files",
        "The space main is deleted.",
    ] {
        assert!(again.stdout.contains(line), "{line}\n{}", again.stdout);
    }
    assert!(
        !deletes(&h, n).iter().any(|path| path.contains("/workers/")),
        "{:?}",
        deletes(&h, n)
    );
    gone(&h, &cf);
    never_shows(&[&first, &again], &[]);
}

#[test]
fn us_space_delete_007_json_prints_one_line_per_step_and_no_secret_reaches_the_output() {
    let mut linked = held();
    linked
        .secrets
        .push(("PROFILES_KEY".into(), "link-key".into()));
    linked.databases.push(("dbp".into(), "p99-profiles".into()));
    linked.buckets.push("p99-profiles".into());
    linked.others.push(("p99-profiles".into(), Vec::new()));
    let (h, cf) = home("us-space-delete-007", linked);

    let out = h.p99(&["spaces", "delete", "main", "--yes", "--json"]);
    out.ok();
    let lines: Vec<Value> = out
        .stdout
        .lines()
        .map(|line| serde_json::from_str(line).unwrap_or_else(|e| panic!("{e}: {line}")))
        .collect();
    let steps: Vec<&str> = lines
        .iter()
        .filter(|l| l["state"] == "start")
        .filter_map(|l| l["step"].as_str())
        .collect();
    assert_eq!(
        steps,
        [
            "routes", "worker", "database", "bucket", "profiles", "config"
        ]
    );
    let done = lines.last().unwrap();
    assert_eq!(done["done"], true);
    assert_eq!(done["space"], "main");
    let deleted: Vec<&str> = done["deleted"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert_eq!(
        deleted,
        [
            "removed the route example.com/_p99/*",
            "removed the Custom Domain board.example.com",
            "deleted the Worker p99 with its Durable Object and secrets",
            "deleted the D1 database p99 (db1)",
            "deleted the R2 bucket p99 with its 3 files",
            "removed its link in the profile store p99-profiles",
            "removed [spaces.main] from the config",
            "removed its local copy",
        ]
    );
    let left: Vec<&str> = done["left"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .collect();
    assert_eq!(
        left,
        [
            "the profile store p99-profiles on this account, with its D1 and R2: other spaces may use it",
            "the Cloudflare API token itself: it stays valid until you delete it in the Cloudflare dashboard",
        ]
    );
    let unlinked: Vec<(String, Value)> = sqls(&h)
        .into_iter()
        .filter(|(sql, _)| sql.starts_with("DELETE "))
        .collect();
    assert_eq!(
        unlinked,
        [
            "DELETE FROM door_spaces WHERE slug = ?1",
            "DELETE FROM member_checks WHERE slug = ?1",
            "DELETE FROM seats WHERE space = ?1",
            "DELETE FROM spaces WHERE slug = ?1",
        ]
        .map(|sql| (sql.to_owned(), json!(["main"])))
    );
    assert!(
        cf_calls(&h)
            .iter()
            .filter(|r| r.path.ends_with("/query"))
            .all(|r| r.path == "/cf/accounts/acc1/d1/database/dbp/query")
    );
    {
        let cloud = cf.lock().unwrap();
        assert!(!cloud.worker);
        assert_eq!(
            cloud.databases,
            [
                ("db2".to_owned(), "shop".to_owned()),
                ("dbp".to_owned(), "p99-profiles".to_owned())
            ]
        );
        assert_eq!(cloud.buckets, ["shop", "p99-profiles"]);
        assert!(cloud.others.iter().any(|(name, _)| name == "p99-profiles"));
    }
    assert!(empty(&h.toml(), "spaces"));
    never_shows(&[&out], &["link-key"]);
}

#[test]
fn us_space_delete_008_a_link_in_a_store_no_token_reaches_stays_and_the_delete_still_ends() {
    let mut linked = held();
    linked
        .secrets
        .push(("PROFILES_KEY".into(), "link-key".into()));
    let (h, cf) = home("us-space-delete-008", linked);

    let plan = h.p99(&["spaces", "delete", "main", "--dry-run"]);
    plan.ok();
    assert!(
        plan.stdout.contains(
            "  - not its link in the profile store p99-profiles: set P99_PROFILES_TOKEN to a token that reaches the store to remove it too"
        ),
        "{}",
        plan.stdout
    );
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "  - its link in the profile store p99-profiles: no token for the store's account was given; remove the rows of main from the store's tables spaces, seats, member_checks and door_spaces in the Cloudflare dashboard"
        ),
        "{}",
        out.stdout
    );
    assert!(sqls(&h).is_empty());
    gone(&h, &cf);

    let mut elsewhere = held();
    elsewhere
        .secrets
        .push(("PROFILES_KEY".into(), "link-key".into()));
    let (h, cf) = home("us-space-delete-008-token", elsewhere);
    let out = h.p99_env(
        &["spaces", "delete", "main", "--yes"],
        &[("P99_PROFILES_TOKEN", STORE_TOKEN)],
    );
    out.ok();
    assert!(
        out.stdout.contains(
            "  - its link in the profile store p99-profiles (P99_PROFILES_TOKEN reaches no D1 called p99-profiles; deploy the space that holds the profile store first); remove the rows of main"
        ),
        "{}",
        out.stdout
    );
    gone(&h, &cf);
    never_shows(&[&plan, &out], &[STORE_TOKEN, "link-key"]);
}

#[test]
fn us_space_delete_009_a_space_never_linked_removes_no_row_of_a_store_its_token_reaches() {
    let mut unlinked = held();
    unlinked
        .databases
        .push(("dbp".into(), "p99-profiles".into()));
    let (h, cf) = home("us-space-delete-009", unlinked);
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    assert!(
        out.stdout
            .contains("  --  it was linked to no profile store"),
        "{}",
        out.stdout
    );
    assert!(sqls(&h).is_empty(), "{:?}", sqls(&h));
    assert!(
        cf.lock()
            .unwrap()
            .databases
            .iter()
            .any(|(id, _)| id == "dbp")
    );

    let mut elsewhere = held();
    elsewhere
        .databases
        .push(("dbp".into(), "p99-profiles".into()));
    let (h, _cf) = home("us-space-delete-009-token", elsewhere);
    let out = h.p99_env(
        &["spaces", "delete", "main", "--yes"],
        &[("P99_PROFILES_TOKEN", STORE_TOKEN)],
    );
    out.ok();
    assert!(sqls(&h).is_empty(), "{:?}", sqls(&h));
    never_shows(&[&out], &[STORE_TOKEN]);
}

#[test]
fn us_space_delete_010_a_keychain_secret_another_space_reads_stays() {
    let (h, cf) = home("us-space-delete-010", held());
    let keychain = h.dir.join("keychain");
    std::fs::create_dir_all(&keychain).unwrap();
    std::fs::write(keychain.join("p99.main.key"), KEY).unwrap();
    std::fs::write(keychain.join("p99.cf.token"), TOKEN).unwrap();
    let shared = format!(
        "{}\n[spaces.shop]\nname = \"Shop\"\naccount_id = \"acc2\"\ntoken = \"keychain:cf.token\"\nkey = \"shop-key-Us9Qd2Lm7Xa4\"\nurl = \"{}/shop\"\n",
        h.config()
            .replace(&format!("key = \"{KEY}\""), "key = \"keychain:main.key\"")
            .replace(
                &format!("token = \"{TOKEN}\""),
                "token = \"keychain:cf.token\""
            ),
        h.stub.base
    );
    assert!(shared.matches("keychain:cf.token").count() == 2, "{shared}");
    h.write(&shared);

    let plan = h.p99(&["spaces", "delete", "main", "--dry-run"]);
    plan.ok();
    assert!(
        plan.stdout.contains(
            "  - [spaces.main] in the config, its 1 secret in the keychain and its local copy"
        ),
        "{}",
        plan.stdout
    );
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    for line in [
        "  - removed [spaces.main] from the config and its 1 secret from the keychain",
        "  - the secret cf.token in the keychain: another space in the config reads it",
    ] {
        assert!(out.stdout.contains(line), "{line}\n{}", out.stdout);
    }
    assert!(!keychain.join("p99.main.key").exists());
    assert!(keychain.join("p99.cf.token").exists());
    assert!(!cf.lock().unwrap().worker);
    let config = h.toml();
    assert!(config["spaces"].get("main").is_none(), "{}", h.config());
    assert_eq!(
        config["spaces"]["shop"]["token"].as_str(),
        Some("keychain:cf.token")
    );
    never_shows(&[&plan, &out], &["shop-key-Us9Qd2Lm7Xa4"]);
}

fn self_linked(name: &str) -> (Home, Shared) {
    let mut cloud = held();
    cloud.secrets = vec![
        ("KEY_P99".into(), KEY.into()),
        ("MANAGERS".into(), "ada@example.com".into()),
    ];
    let (h, cf) = home(name, cloud);
    h.p99(&["spaces", "link", "main"]).ok();
    assert!(cf.lock().unwrap().self_linked());
    (h, cf)
}

const DROP_KEY: &str = "/cf/accounts/acc1/workers/scripts/p99/secrets/LINK_KEY";
const UNLINK: &str = "/health/p99.pitomd.com/id/link/unlink";

fn order(h: &Home, from: usize) -> Vec<String> {
    h.stub
        .seen()
        .into_iter()
        .skip(from)
        .filter(|r| r.method == "DELETE" || r.path.contains("/id/link/"))
        .map(|r| format!("{} {}", r.method, r.path))
        .collect()
}

#[test]
fn us_space_delete_011_a_self_linked_space_leaves_the_shared_sign_in_before_its_worker_goes() {
    let (h, cf) = self_linked("us-space-delete-011");
    let plan = h.p99(&["spaces", "delete", "main", "--dry-run", "--json"]);
    assert_eq!(
        plan.ok().json()["shared_sign_in"],
        json!({ "handle": "example", "door": "https://p99.pitomd.com" })
    );
    let from = h.stub.seen().len();
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    for line in [
        "  - its listing on the shared sign-in https://p99.pitomd.com as example",
        "  ok  took it off the shared sign-in https://p99.pitomd.com, where it was listed as example",
        "  - took it off the shared sign-in https://p99.pitomd.com, where it was listed as example",
    ] {
        assert!(out.stdout.contains(line), "{line}\n{}", out.stdout);
    }
    let calls = order(&h, from);
    assert_eq!(calls[0], format!("DELETE {DROP_KEY}"));
    assert_eq!(calls[1], format!("POST {UNLINK}"));
    let at = |end: &str| {
        calls
            .iter()
            .position(|c| c.starts_with("DELETE") && c.ends_with(end))
            .unwrap_or_else(|| panic!("no delete of {end}: {calls:?}"))
    };
    let worker = at("/workers/scripts/p99");
    let route = at("/workers/routes/example_com__p99__");
    assert!(1 < route && route < worker);
    assert!(worker < at("/d1/database/db1"));
    assert!(at("/d1/database/db1") < at("/r2/buckets/p99"));
    assert_eq!(calls.iter().filter(|c| c.contains("/id/link/")).count(), 1);
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.door.gone, ["example"]);
        assert!(state.door.rows.is_empty());
    }
    gone(&h, &cf);
    never_shows(&[&plan, &out], &[]);
}

#[test]
fn us_space_delete_011_with_the_shared_sign_in_down_the_delete_ends_and_names_the_30_days() {
    let (h, cf) = self_linked("us-space-delete-011-down");
    cf.lock().unwrap().door.deaf = Some((503, "the store is being restored; try again soon"));
    let out = h.p99(&["spaces", "delete", "main", "--yes", "--json"]);
    out.ok();
    let done: Value = serde_json::from_str(out.stdout.lines().last().unwrap()).unwrap();
    assert_eq!(done["done"], true);
    assert_eq!(
        done["left"][0],
        "its listing as example on the shared sign-in https://p99.pitomd.com (the store is being restored; try again soon): it lapses by itself within 30 days"
    );
    assert_eq!(cf.lock().unwrap().door.rows.len(), 1);
    gone(&h, &cf);
}

#[test]
fn us_space_delete_012_the_space_that_holds_the_profile_store_stays_while_another_is_linked() {
    let holder = |rows: Vec<(&'static str, Value)>| {
        let mut cloud = held();
        cloud
            .secrets
            .push(("PROFILES_KEY".into(), "link-key".into()));
        cloud.databases.push(("dbp".into(), "p99-profiles".into()));
        cloud.buckets.push("p99-profiles".into());
        cloud.others.push((
            "p99-profiles".into(),
            vec![json!({"type": "plain_text", "name": "HOLDER", "text": "main"})],
        ));
        cloud.rows = rows;
        cloud
    };
    for (name, rows, said) in [
        (
            "us-space-delete-012-own",
            vec![("FROM spaces WHERE slug !=", json!([{"n": 2}]))],
            "the space main holds the profile store p99-profiles, and 2 other spaces are linked to it: deleting main would cut their shared sign-in, so nothing is deleted; unlink or delete those spaces first",
        ),
        (
            "us-space-delete-012-self",
            vec![("FROM links", json!([{"n": 1}]))],
            "the space main holds the profile store p99-profiles, and 1 other space is linked to it",
        ),
    ] {
        let (h, cf) = home(name, holder(rows));
        let (before, config) = (cf.lock().unwrap().state(), h.config());
        for args in [
            &["spaces", "delete", "main", "--yes"][..],
            &["spaces", "delete", "main", "--dry-run"],
        ] {
            refuses_and_changes_nothing(&h, &cf, args, said);
        }
        kept(&h, &cf, &before, &config);
    }

    let (h, cf) = home("us-space-delete-012-alone", holder(Vec::new()));
    h.p99(&["spaces", "delete", "main", "--yes"]).ok();
    assert!(!cf.lock().unwrap().worker);
}

#[test]
fn us_space_delete_013_a_rerun_after_the_worker_went_keeps_the_rows_of_another_space_of_that_name()
{
    let stopped = |name: &str, rows: Vec<(&'static str, Value)>| {
        let mut stops = held();
        stops.broken = Some(("DELETE", "/d1/database/db1"));
        stops.databases.push(("dbp".into(), "p99-profiles".into()));
        stops.rows = rows;
        let (h, cf) = home(name, stops);
        let first = h.p99(&["spaces", "delete", "main", "--yes"]);
        assert_eq!(first.code, Some(1), "{}", all(&first));
        assert!(!cf.lock().unwrap().worker);
        cf.lock().unwrap().broken = None;
        let again = h.p99(&["spaces", "delete", "main", "--yes"]);
        again.ok();
        let removed: Vec<String> = sqls(&h)
            .into_iter()
            .map(|(sql, _)| sql)
            .filter(|sql| sql.starts_with("DELETE "))
            .collect();
        (again, removed)
    };

    let (again, removed) = stopped(
        "us-space-delete-013",
        vec![(
            "FROM door_spaces WHERE slug",
            json!([{ "url": "https://board.other.example/_p99/" }]),
        )],
    );
    assert!(
        again.stdout.contains(
            "  --  the profile store p99-profiles links the name main to another space, at board.other.example: its rows stay"
        ),
        "{}",
        again.stdout
    );
    assert!(removed.is_empty(), "{removed:?}");

    let (again, removed) = stopped(
        "us-space-delete-013-own",
        vec![(
            "FROM member_checks WHERE slug",
            json!([{ "url": "https://example.com/_p99/" }]),
        )],
    );
    assert!(
        again
            .stdout
            .contains("  --  the profile store p99-profiles holds nothing of it any more"),
        "{}",
        again.stdout
    );
    assert_eq!(removed.len(), 4, "{removed:?}");
}

#[test]
fn us_space_delete_014_a_space_unlinked_while_the_shared_sign_in_was_down_is_taken_off_it_by_the_delete()
 {
    let (h, cf) = self_linked("us-space-delete-014");
    cf.lock().unwrap().door.deaf = Some((503, "the store is being restored; try again soon"));
    h.p99(&["spaces", "unlink", "main"]).ok();
    assert_eq!(h.toml()["spaces"]["main"]["link"].as_str(), Some("none"));
    assert_eq!(cf.lock().unwrap().door.rows.len(), 1);
    cf.lock().unwrap().door.deaf = None;
    let from = h.stub.seen().len();
    let out = h.p99(&["spaces", "delete", "main", "--yes"]);
    out.ok();
    assert!(
        out.stdout.contains(
            "  ok  took it off the shared sign-in https://p99.pitomd.com, where it was listed as example"
        ),
        "{}",
        out.stdout
    );
    let calls = order(&h, from);
    assert_eq!(calls[0], format!("POST {UNLINK}"));
    assert!(!calls.contains(&format!("DELETE {DROP_KEY}")), "{calls:?}");
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.door.gone, ["example"]);
        assert!(state.door.rows.is_empty());
    }
    gone(&h, &cf);
}

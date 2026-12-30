use std::path::Path;

use serde_json::{Value, json};

use super::cloudflare::{
    Cloud, TOKEN, all, cf_calls, live, never_shows, since, space_config, with, writes_in,
};

const AVATAR: &[u8] = b"\x00\xffavatar-Us8Kd2";
const SHOT: &[u8] = b"\x89PNG shot-Us4Lm7";
const NOTES: &[u8] = b"notes from Grace Hopper";

pub fn object(key: &str, etag: &str, bytes: &[u8]) -> (String, String, Vec<u8>) {
    (key.into(), etag.into(), bytes.to_vec())
}

pub fn stocked() -> Cloud {
    Cloud {
        rows: vec![
            (
                "FROM sqlite_master",
                json!([
                    {"type": "table", "name": "comments", "sql": "CREATE TABLE comments (id INTEGER PRIMARY KEY, item_id INTEGER, body TEXT)"},
                    {"type": "table", "name": "items", "sql": "CREATE TABLE items (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT, shot BLOB)"},
                    {"type": "table", "name": "sqlite_sequence", "sql": "CREATE TABLE sqlite_sequence(name,seq)"},
                    {"type": "index", "name": "comments_item", "sql": "CREATE INDEX comments_item ON comments(item_id)"},
                    {"type": "trigger", "name": "items_touch", "sql": "CREATE TRIGGER items_touch AFTER INSERT ON items BEGIN UPDATE items SET body = 'touched' WHERE id = new.id; END"},
                ]),
            ),
            (
                "FROM \"items\"",
                json!([
                    {"p99_rowid": 1, "id": 1, "title": "Ada's first card", "body": null, "shot": [0, 255]},
                    {"p99_rowid": 2, "id": 2, "title": "Grace \"quoted\"", "body": "line\nbreak", "shot": null},
                ]),
            ),
            (
                "FROM \"comments\"",
                json!([{"p99_rowid": 1, "id": 1, "item_id": 1, "body": "Looks fixed"}]),
            ),
            (
                "FROM \"sqlite_sequence\"",
                json!([{"p99_rowid": 1, "name": "items", "seq": 2}]),
            ),
        ],
        objects: vec![
            object("avatars/1/ab12", "e1", AVATAR),
            object("backups/2026-10-26/items-0001.json", "e2", b"{}"),
            object("items/7/shot.png", "e3", SHOT),
            object("items/8/notes.txt", "e4", NOTES),
        ],
        ..live()
    }
}

fn manifest(dir: &Path) -> Value {
    serde_json::from_slice(&std::fs::read(dir.join("manifest.json")).unwrap()).unwrap()
}

fn object_gets(calls: &[crate::stub::Req]) -> Vec<String> {
    let mut keys: Vec<String> = calls
        .iter()
        .filter(|r| r.method == "GET" && r.path.contains("/objects/"))
        .map(|r| crate::stub::decode(r.path.rsplit('/').next().unwrap()))
        .collect();
    keys.sort();
    keys
}

#[test]
fn us_export_001_the_export_writes_every_table_and_file_and_changes_nothing() {
    let (h, cf) = with("us-export-whole", stocked(), space_config);
    let before = cf.lock().unwrap().state();
    let dir = h.dir.join("dump");
    let to = dir.to_str().unwrap();

    let out = h.p99_env(&["export", "--to", to], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert!(
        out.stdout
            .contains("d1.sql holds 3 tables and 4 rows; r2/ holds 3 files"),
        "{}",
        out.stdout
    );
    assert!(
        out.stdout.contains("(3 fetched, 0 unchanged, 0 removed)"),
        "{}",
        out.stdout
    );

    let sql = std::fs::read_to_string(dir.join("d1.sql")).unwrap();
    assert!(
        sql.starts_with("PRAGMA foreign_keys=OFF;\nBEGIN TRANSACTION;\n"),
        "{sql}"
    );
    assert!(sql.ends_with("COMMIT;\n"), "{sql}");
    assert!(sql.contains("CREATE TABLE items ("), "{sql}");
    assert!(!sql.contains("CREATE TABLE sqlite_sequence"), "{sql}");
    assert!(sql.contains("'Ada''s first card'"), "{sql}");
    assert!(sql.contains("X'00FF'"), "{sql}");
    assert!(sql.contains("'line\nbreak'"), "{sql}");
    assert!(!sql.contains("p99_rowid"), "{sql}");
    let at = |text: &str| sql.find(text).unwrap_or_else(|| panic!("{text}: {sql}"));
    assert!(at("CREATE TABLE items") < at("INSERT INTO \"items\""));
    assert!(at("INSERT INTO \"items\"") < at("INSERT INTO \"sqlite_sequence\""));
    assert!(at("INSERT INTO \"sqlite_sequence\"") < at("CREATE INDEX comments_item"));
    assert!(at("INSERT INTO \"sqlite_sequence\"") < at("CREATE TRIGGER items_touch"));

    let r2 = dir.join("r2");
    assert_eq!(std::fs::read(r2.join("avatars/1/ab12")).unwrap(), AVATAR);
    assert_eq!(std::fs::read(r2.join("items/7/shot.png")).unwrap(), SHOT);
    assert_eq!(std::fs::read(r2.join("items/8/notes.txt")).unwrap(), NOTES);
    assert!(!r2.join("backups").exists());

    let m = manifest(&dir);
    assert_eq!(
        m["tables"],
        json!({"comments": 1, "items": 2, "sqlite_sequence": 1})
    );
    assert_eq!(m["space"], "main");
    assert_eq!(
        m["objects"]["items/7/shot.png"],
        json!({"etag": "e3", "size": SHOT.len()})
    );
    assert!(
        m["objects"]
            .get("backups/2026-10-26/items-0001.json")
            .is_none()
    );

    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        for file in ["d1.sql", "manifest.json", "r2/items/7/shot.png"] {
            let mode = std::fs::metadata(dir.join(file))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600, "{file}");
        }
    }

    let calls = cf_calls(&h);
    assert!(writes_in(&calls).is_empty(), "{:?}", writes_in(&calls));
    let bearer = format!("Bearer {TOKEN}");
    assert!(
        calls
            .iter()
            .all(|r| r.header("authorization") == Some(bearer.as_str()))
    );
    let lists = calls
        .iter()
        .filter(|r| r.method == "GET" && r.path.ends_with("/objects"))
        .count();
    assert_eq!(lists, 2, "the bucket's second page went unread");
    assert_eq!(
        object_gets(&calls),
        vec!["avatars/1/ab12", "items/7/shot.png", "items/8/notes.txt"]
    );
    assert_eq!(cf.lock().unwrap().state(), before);
    never_shows(&[&out], &[]);
}

#[test]
fn us_export_001_a_second_export_fetches_only_what_changed_and_drops_what_was_deleted() {
    let (h, cf) = with("us-export-again", stocked(), space_config);
    let dir = h.dir.join("dump");
    let to = dir.to_str().unwrap();
    h.p99_env(&["export", "--to", to], &[("P99_TOKEN", TOKEN)])
        .ok();
    let mine = dir.join("r2/items/mine.txt");
    std::fs::write(&mine, "kept by hand").unwrap();
    {
        let mut cloud = cf.lock().unwrap();
        cloud.objects = vec![
            object("avatars/1/ab12", "e1b", b"a new face"),
            object("backups/2026-10-26/items-0001.json", "e2", b"{}"),
            object("items/8/notes.txt", "e4", NOTES),
            object("items/9/log.txt", "e5", b"a new file"),
        ];
    }
    let n = cf_calls(&h).len();

    let out = h.p99_env(&["export", "--to", to], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert!(
        out.stdout.contains("(2 fetched, 1 unchanged, 1 removed)"),
        "{}",
        out.stdout
    );
    let later = since(&h, n);
    assert!(writes_in(&later).is_empty(), "{:?}", writes_in(&later));
    assert_eq!(
        object_gets(&later),
        vec!["avatars/1/ab12", "items/9/log.txt"]
    );
    let r2 = dir.join("r2");
    assert_eq!(
        std::fs::read(r2.join("avatars/1/ab12")).unwrap(),
        b"a new face"
    );
    assert_eq!(
        std::fs::read(r2.join("items/9/log.txt")).unwrap(),
        b"a new file"
    );
    assert_eq!(std::fs::read(r2.join("items/8/notes.txt")).unwrap(), NOTES);
    assert!(!r2.join("items/7").exists());
    assert_eq!(std::fs::read_to_string(&mine).unwrap(), "kept by hand");
    let m = manifest(&dir);
    assert!(m["objects"].get("items/7/shot.png").is_none());
    assert_eq!(m["objects"]["avatars/1/ab12"]["etag"], "e1b");
}

#[test]
fn us_export_001_a_refused_token_writes_no_dump_and_shows_no_secret() {
    let (h, cf) = with("us-export-refused", stocked(), space_config);
    cf.lock().unwrap().refuse = true;
    let dir = h.dir.join("dump");

    let out = h.p99_env(
        &["export", "--to", dir.to_str().unwrap()],
        &[("P99_TOKEN", TOKEN)],
    );
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(out.stderr.contains("Invalid API Token"), "{}", out.stderr);
    assert!(!dir.join("d1.sql").exists());
    assert!(!dir.join("manifest.json").exists());
    assert!(!dir.join("r2").exists());
    never_shows(&[&out], &[]);
}

pub const OTHER_TOKEN: &str = "cf-token-Us5Hn2Bq8Wd4Mz1";

pub fn two_spaces(token: String) -> impl Fn(&str) -> String {
    move |base| {
        format!(
            "{}\n[spaces.shop]\naccount_id = \"acc2\"\ntoken = {token}\ndatabase_id = \"db2\"\n",
            space_config(base)
        )
    }
}

fn long_key() -> String {
    format!("items/9/{}.txt", "long-name-".repeat(14))
}

pub fn listed(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = std::fs::read_dir(dir)
        .unwrap()
        .map(|e| e.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[cfg(unix)]
#[test]
fn us_export_001_all_writes_three_files_a_space_each_with_its_own_token() {
    let mut cloud = stocked();
    cloud.objects.push(object(&long_key(), "e6", NOTES));
    cloud
        .objects
        .push(object("items/7/shot.png/frame", "e7", AVATAR));
    let (h, cf) = with(
        "us-export-all",
        cloud,
        two_spaces(format!("\"{OTHER_TOKEN}\"")),
    );
    let before = cf.lock().unwrap().state();
    let dir = h.dir.join("dump");
    let to = dir.to_str().unwrap();

    let refused = h.p99_env(&["export", "--to", to, "--all", "--space", "main"], &[]);
    assert_eq!(refused.code, Some(1), "{}", all(&refused));
    assert!(
        refused.stderr.contains("leave --space out"),
        "{}",
        refused.stderr
    );
    assert!(cf_calls(&h).is_empty());

    let out = h.p99_env(
        &["export", "--to", to, "--all", "--json"],
        &[("P99_TOKEN", "not-this-one")],
    );
    out.ok();
    let report: Value = serde_json::from_str(&out.stdout).unwrap();
    assert_eq!(report["to"], to);
    for (at, space) in ["main", "shop"].iter().enumerate() {
        assert_eq!(report["spaces"][at]["space"], *space);
        assert_eq!(report["spaces"][at]["rows"], 4);
        assert_eq!(report["spaces"][at]["files"], 5);
    }
    assert_eq!(
        listed(&dir),
        [
            "main-d1.sql",
            "main-files.tar",
            "main-manifest.json",
            "shop-d1.sql",
            "shop-files.tar",
            "shop-manifest.json",
        ]
    );
    for file in listed(&dir) {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(dir.join(&file))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o600, "{file}");
    }
    let sql = std::fs::read_to_string(dir.join("shop-d1.sql")).unwrap();
    assert!(sql.contains("'Ada''s first card'"), "{sql}");
    let m: Value =
        serde_json::from_slice(&std::fs::read(dir.join("shop-manifest.json")).unwrap()).unwrap();
    assert_eq!(m["space"], "shop");

    let opened = h.dir.join("opened");
    std::fs::create_dir_all(&opened).unwrap();
    let tar = std::process::Command::new("tar")
        .arg("-xf")
        .arg(dir.join("main-files.tar"))
        .arg("-C")
        .arg(&opened)
        .output()
        .unwrap();
    assert!(tar.status.success() && tar.stderr.is_empty(), "{tar:?}");
    assert_eq!(
        std::fs::read(opened.join("avatars/1/ab12")).unwrap(),
        AVATAR
    );
    assert_eq!(
        std::fs::read(opened.join("items/7/shot.png")).unwrap(),
        SHOT
    );
    assert_eq!(
        std::fs::read(opened.join("items/7/shot.png.frame")).unwrap(),
        AVATAR
    );
    assert_eq!(std::fs::read(opened.join(long_key())).unwrap(), NOTES);
    assert!(!opened.join("backups").exists());

    let calls = cf_calls(&h);
    assert!(writes_in(&calls).is_empty(), "{:?}", writes_in(&calls));
    for (account, token) in [("acc1", TOKEN), ("acc2", OTHER_TOKEN)] {
        let bearer = format!("Bearer {token}");
        let mine: Vec<_> = calls
            .iter()
            .filter(|r| r.path.contains(&format!("/accounts/{account}/")))
            .collect();
        assert!(!mine.is_empty(), "{account} was never read");
        assert!(
            mine.iter()
                .all(|r| r.header("authorization") == Some(bearer.as_str())),
            "{account}"
        );
    }
    assert_eq!(cf.lock().unwrap().state(), before);
    never_shows(&[&out, &refused], &[OTHER_TOKEN]);
}

#[test]
fn us_export_001_a_space_that_fails_under_all_leaves_none_of_its_files() {
    let (h, _cf) = with(
        "us-export-all-failed",
        stocked(),
        two_spaces("{ env = \"P99_US_UNSET_TOKEN\" }".into()),
    );
    let dir = h.dir.join("dump");
    std::fs::create_dir_all(&dir).unwrap();
    for file in ["shop-d1.sql", "shop-files.tar", "shop-manifest.json"] {
        std::fs::write(dir.join(file), "an earlier run").unwrap();
    }

    let out = h.p99_env(
        &["export", "--to", dir.to_str().unwrap(), "--all", "--json"],
        &[],
    );
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(out.stderr.contains("not exported: shop"), "{}", out.stderr);
    let report: Value = serde_json::from_str(&out.stdout).unwrap();
    assert_eq!(report["spaces"][0]["space"], "main");
    assert_eq!(report["spaces"][1]["space"], "shop");
    assert!(
        report["spaces"][1]["error"]
            .as_str()
            .unwrap()
            .contains("P99_US_UNSET_TOKEN"),
        "{report}"
    );
    assert_eq!(
        listed(&dir),
        ["main-d1.sql", "main-files.tar", "main-manifest.json"]
    );
    never_shows(&[&out], &[]);
}

use std::path::Path;
use std::sync::{Arc, Mutex};

use serde_json::{Value, json};

use crate::fake;
use crate::home::{Home, Out};
use crate::stub::{Reply, Req};

const PNG: &[u8] = b"\x89PNG\r\n\x1a\nreceipt";
const ADA_ID: &str = "5b10ac8d82e05b22cc7d4ef5";
const JIRA_ENV: [(&str, &str); 2] = [
    ("JIRA_EMAIL", "ada@example.com"),
    ("JIRA_TOKEN", "jira-test-token"),
];

#[derive(Default)]
struct Board {
    searches: usize,
    held: Vec<(i64, String)>,
}

fn doc(text: &str) -> Value {
    json!({"type": "doc", "version": 1, "content": [
        {"type": "paragraph", "content": [{"type": "text", "text": text}]}
    ]})
}

fn issue(base: &str, key: &str) -> Value {
    let (summary, status, category, kind, files) = if key == "SHOP-7" {
        (
            "The café menu shows the wrong price",
            "Staging",
            "indeterminate",
            "Bug",
            json!([{"id": "10", "filename": "receipt.png", "mimeType": "image/png", "size": PNG.len(),
                     "created": "2025-03-01T11:00:00.000+0100", "content": format!("{base}/jira/files/10")}]),
        )
    } else {
        (
            "Show the crème brûlée on the menu",
            "Done",
            "done",
            "Story",
            json!([]),
        )
    };
    json!({
        "key": key,
        "fields": {
            "summary": summary,
            "issuetype": {"name": kind},
            "status": {"name": status, "statusCategory": {"key": category}},
            "components": [{"name": "API"}],
            "description": doc("It costs 12,50 € on the menu and 13 € at checkout."),
            "reporter": {"accountId": ADA_ID, "displayName": "Ada Lovelace"},
            "assignee": {"accountId": "557058:someone", "displayName": "Charles Babbage"},
            "created": "2025-03-01T10:00:00.000+0100",
            "updated": "2025-03-02T10:00:00.000+0100",
            "resolutiondate": if category == "done" { json!("2025-03-02T10:00:00.000+0100") } else { Value::Null },
            "resolution": if category == "done" { json!({"name": "Done"}) } else { Value::Null },
            "attachment": files,
        },
        "changelog": {"total": 0, "histories": []},
    })
}

fn comments(key: &str) -> Value {
    if key != "SHOP-7" {
        return json!({"total": 0, "comments": []});
    }
    json!({"total": 1, "comments": [{
        "id": "100",
        "author": {"accountId": "557058:someone", "displayName": "Charles Babbage"},
        "created": "2025-03-01T12:00:00.000+0100",
        "body": {"type": "doc", "version": 1, "content": [
            {"type": "paragraph", "content": [{"type": "text", "text": "Here is the receipt."}]},
            {"type": "mediaSingle", "content": [{"type": "media", "attrs": {"alt": "receipt.png"}}]}
        ]}
    }]})
}

fn jira(board: &Arc<Mutex<Board>>, req: &Req) -> Reply {
    let base = format!("http://{}", req.header("host").unwrap_or("127.0.0.1"));
    if req.is("POST", "/jira/rest/api/3/search/jql") {
        let mut b = board.lock().unwrap();
        b.searches += 1;
        if b.searches == 1 {
            return Reply::problem(429, "slow down").with("retry-after", "0");
        }
        return Reply::ok(json!({"isLast": true, "issues": [
            {"key": "SHOP-7", "fields": {"project": {"key": "SHOP"}, "updated": "2025-03-02T10:00:00.000+0100"}},
            {"key": "SHOP-80", "fields": {"project": {"key": "SHOP"}, "updated": "2025-03-02T10:00:00.000+0100"}},
        ]}));
    }
    if req.is("GET", "/jira/files/10") {
        return Reply::raw(200, "image/png", PNG);
    }
    if let Some(rest) = req.path.strip_prefix("/jira/rest/api/3/issue/") {
        return match rest.split_once('/') {
            Some((key, "comment")) => Reply::ok(comments(key)),
            None => Reply::ok(issue(&base, rest)),
            _ => Reply::problem(404, "no such route"),
        };
    }
    Reply::problem(404, "no such route")
}

fn worker(board: &Arc<Mutex<Board>>, req: &Req) -> Reply {
    if req.is("POST", "/_p99/v1/import") {
        let dry = req.param("dry_run") == Some("1");
        let held = board.lock().unwrap().held.clone();
        let mut counts = serde_json::Map::new();
        let mut upload = Vec::new();
        for r in req.json().as_array().cloned().unwrap_or_default() {
            let kind = r["type"].as_str().unwrap_or("").to_owned();
            let tally = counts
                .entry(kind.clone())
                .or_insert_with(|| json!({"new": 0, "existing": 0, "conflicts": []}));
            let key = r["key"].as_str().unwrap_or("");
            let number = key
                .rsplit_once('-')
                .and_then(|(_, n)| n.parse::<i64>().ok());
            match held.iter().find(|(n, _)| Some(*n) == number) {
                Some((_, title)) if kind == "item" && r["title"] != json!(title) => {
                    tally["conflicts"].as_array_mut().unwrap().push(
                        json!({"ref": key, "reason": format!("{key} already exists with the title \"{title}\"")}),
                    );
                }
                _ => {
                    tally["new"] = json!(tally["new"].as_u64().unwrap() + 1);
                    if kind == "attachment" {
                        upload.push(r["uid"].clone());
                    }
                }
            }
        }
        return Reply::ok(
            json!({"dry_run": dry, "counts": counts, "upload": upload, "managers": []}),
        );
    }
    if req.under("PUT", "/_p99/v1/import/attachments/") {
        return Reply::json(
            201,
            json!({"id": 1, "name": req.param("name"), "type": "image/png", "bytes": req.body.len(), "role": "file", "created_at": "2025-03-01T10:00:00Z"}),
        );
    }
    if req.is("POST", "/_p99/v1/import/finish") {
        let items = req.json()["items"].as_array().map_or(0, Vec::len);
        return Reply::ok(
            json!({"recounted": items, "duplicates": {"linked": 0, "conflicts": []}}),
        );
    }
    fake::any(req)
}

fn home(name: &str, held: &[(i64, &str)]) -> Home {
    let board = Arc::new(Mutex::new(Board {
        held: held.iter().map(|(n, t)| (*n, (*t).to_owned())).collect(),
        ..Board::default()
    }));
    Home::new(name, move |req| {
        if req.path.starts_with("/jira/") {
            jira(&board, req)
        } else {
            worker(&board, req)
        }
    })
}

fn bring(h: &Home, extra: &[&str]) -> Out {
    let site = format!("{}/jira", h.stub.base);
    let person = format!("{ADA_ID}=ada@example.com");
    let mut args = vec![
        "import",
        "jira",
        "--site",
        site.as_str(),
        "--jql",
        "project = SHOP",
        "--cache",
        "cache",
        "--person",
        person.as_str(),
        "--title-prefix",
        "API=[shop-api] ",
        "--lane",
        "Staging=validating",
    ];
    args.extend_from_slice(extra);
    h.p99_env(&args, &JIRA_ENV)
}

fn sent(h: &Home) -> Vec<Value> {
    h.stub
        .calls("POST", "/_p99/v1/import")
        .iter()
        .filter(|r| r.param("dry_run") == Some("0"))
        .flat_map(|r| r.json().as_array().cloned().unwrap_or_default())
        .collect()
}

#[test]
fn us_import_002_a_jira_search_lands_in_a_project_with_its_lanes_people_files_and_moved_numbers() {
    let h = home("us-import-jira", &[(80, "An older card")]);
    let out = bring(&h, &["--project", "Ops", "--offset", "4000"]);
    out.ok();

    let search = &h.stub.calls("POST", "/jira/rest/api/3/search/jql")[1];
    assert_eq!(
        search.header("authorization"),
        Some("Basic YWRhQGV4YW1wbGUuY29tOmppcmEtdGVzdC10b2tlbg==")
    );
    assert_eq!(h.stub.calls("POST", "/jira/rest/api/3/search/jql").len(), 2);
    assert!(h.stub.seen().iter().all(|r| r.method == "GET"
        || !r.path.starts_with("/jira/")
        || r.path.ends_with("/search/jql")));
    let cached = h.dir.join("cache/SHOP/SHOP-7");
    assert!(cached.join("issue.json").exists());
    assert_eq!(
        std::fs::read(cached.join("attachments/10_receipt.png")).unwrap(),
        PNG
    );

    for r in h.stub.under("POST", "/_p99/v1/import") {
        assert_eq!(r.param("project"), Some("Ops"));
        assert_eq!(r.param("host"), None);
    }
    let records = sent(&h);
    let item = |key: &str| {
        records
            .iter()
            .find(|r| r["key"] == key)
            .unwrap_or_else(|| panic!("{key} in {records:#?}"))
            .clone()
    };
    let bug = item("BUG-7");
    assert_eq!(
        bug["title"],
        "[shop-api] The café menu shows the wrong price"
    );
    assert_eq!(bug["lane"], "validating");
    assert_eq!(bug["reporter"]["email"], "ada@example.com");
    assert_eq!(bug["assignee"], "unknown@users.invalid");
    assert_eq!(bug["created_at"], "2025-03-01T09:00:00.000Z");
    assert!(bug["body"].as_str().unwrap().starts_with(&format!(
        "Jira: SHOP-7 ({}/jira/browse/SHOP-7), component API\n\nIt costs 12,50 € on the menu and 13 € at checkout.",
        h.stub.base
    )));
    let moved = item("FTR-4080");
    assert_eq!(moved["lane"], "done");
    assert_eq!(moved["resolution"], "fixed");
    let comment = records.iter().find(|r| r["type"] == "comment").unwrap();
    assert_eq!(
        comment["author"],
        json!({"email": "unknown@users.invalid", "name": "John Doe", "agent": false})
    );
    assert_eq!(
        comment["body"],
        "Here is the receipt.\n\n[file: receipt.png]"
    );

    let put = h.stub.under("PUT", "/_p99/v1/import/attachments/");
    assert_eq!(put.len(), 1);
    assert_eq!(put[0].param("project"), Some("Ops"));
    assert_eq!(put[0].param("item"), Some("BUG-7"));
    assert_eq!(put[0].param("comment"), Some("jira-c100"));
    assert_eq!(put[0].body, PNG);
    assert!(
        out.stdout
            .contains("  Staging                  -> validating        1\n"),
        "{}",
        out.stdout
    );
    assert!(out.stdout.contains("numbers already held in the space, moved by --offset 4000: 1\n  SHOP-80 FTR-80 -> FTR-4080\n"), "{}", out.stdout);
    assert!(out.stdout.contains("project Ops: "), "{}", out.stdout);
    let keys: Value = serde_json::from_str(
        &std::fs::read_to_string(h.dir.join("cache/p99-keys-main.json")).unwrap(),
    )
    .unwrap();
    assert_eq!(keys, json!({"SHOP-7": "BUG-7", "SHOP-80": "FTR-4080"}));
}

#[test]
fn us_import_002_a_second_run_fetches_only_what_changed() {
    let h = home("us-import-jira-again", &[]);
    bring(&h, &["--download-only"]).ok();
    let first = h.stub.under("GET", "/jira/").len();
    assert_eq!(
        first,
        5,
        "{:?}",
        h.stub
            .seen()
            .iter()
            .map(|r| r.target.clone())
            .collect::<Vec<_>>()
    );
    let out = bring(&h, &["--download-only"]);
    out.ok();
    assert_eq!(h.stub.under("GET", "/jira/").len(), first);
    assert!(
        out.stderr.contains("jira: 0 fetched, 2 unchanged, 0 files"),
        "{}",
        out.stderr
    );
    assert!(h.stub.under("POST", "/_p99/").is_empty());
    assert!(!Path::new(&h.dir.join("cache/bundle.jsonl")).exists());
}

#[test]
fn us_import_002_a_held_number_without_an_offset_is_named_and_nothing_is_written() {
    let h = home("us-import-jira-held", &[(80, "An older card")]);
    let out = bring(&h, &["--project", "Ops", "--dry-run"]);
    out.refused("1 records were left as they are; see the conflicts");
    assert!(
        out.stdout.contains(
            "numbers already held in the space (pass --offset <n>): 1\n  SHOP-80 FTR-80 -> FTR-80\n"
        ),
        "{}",
        out.stdout
    );
    assert!(
        out.stdout
            .contains("project Ops: 4 records checked, nothing written (dry run)"),
        "{}",
        out.stdout
    );
    assert!(h.stub.under("PUT", "/_p99/").is_empty());
    assert!(h.stub.calls("POST", "/_p99/v1/import/finish").is_empty());
    assert!(
        h.stub
            .under("POST", "/_p99/v1/import")
            .iter()
            .all(|r| r.param("dry_run") == Some("1"))
    );

    bring(&h, &["--project", "Ops"]).refused(
        "1 Jira numbers are already held by cards in this space; pass --offset <n> to move them (--dry-run lists them)",
    );
    assert!(sent(&h).is_empty());
    assert!(!h.dir.join("cache/p99-keys-main.json").exists());
}

#[test]
fn us_import_001_a_bundle_goes_to_a_project_with_no_host_and_each_card_to_its_lane() {
    let h = home("us-import-project", &[]);
    let dir = h.dir.join("bundle");
    std::fs::create_dir_all(&dir).unwrap();
    let lines = [
        json!({"type": "item", "key": "TSK-31", "kind": "task", "title": "Rotate the café's keys", "lane": "planned",
               "reporter": {"email": "ada@example.com"}, "created_at": "2025-03-01T10:00:00Z"}),
        json!({"type": "item", "key": "TSK-32", "kind": "task", "title": "Check the release", "lane": "releasing",
               "reporter": {"email": "ada@example.com"}, "created_at": "2025-03-01T10:00:00Z"}),
    ];
    let text: Vec<String> = lines.iter().map(Value::to_string).collect();
    std::fs::write(dir.join("bundle.jsonl"), text.join("\n")).unwrap();
    let out = h.p99(&["import", "bundle", "--project", "Ops"]);
    out.ok();
    assert!(
        out.stdout.contains("project Ops: 2 records imported"),
        "{}",
        out.stdout
    );
    let records = sent(&h);
    assert_eq!(
        records
            .iter()
            .map(|r| r["lane"].clone())
            .collect::<Vec<_>>(),
        [json!("planned"), json!("releasing")]
    );
    assert_eq!(
        h.stub
            .call("POST", "/_p99/v1/import/finish")
            .param("project"),
        Some("Ops")
    );

    std::fs::write(
        dir.join("bundle.jsonl"),
        lines[0].to_string().replace("planned", "testing"),
    )
    .unwrap();
    let bad = h.p99(&["import", "bundle", "--project", "Ops"]);
    assert_eq!(bad.code, Some(1));
    assert!(bad.stderr.contains("line 1: item: lane must be one of new, planned, in-progress, validating, releasing, done"), "{}", bad.stderr);
}

#[test]
fn us_import_001_a_person_the_bundle_cannot_name_lands_on_unknown() {
    let h = home("us-import-unknown", &[]);
    let dir = h.dir.join("bundle");
    std::fs::create_dir_all(&dir).unwrap();
    let lines = [
        json!({"type": "item", "key": "BUG-41", "kind": "bug", "title": "The café's receipt is blank",
               "reporter": {"name": "Someone"}, "assignee": "Grace", "created_at": "2025-03-01T10:00:00Z"}),
        json!({"type": "item", "key": "BUG-42", "kind": "bug", "title": "The menu loads twice",
               "reporter": {"email": "not an address"}, "created_at": "2025-03-01T10:00:00Z"}),
        json!({"type": "comment", "item": "BUG-41", "uid": "c-1", "author": {"email": ""},
               "body": "Seen it too.", "created_at": "2025-03-02T09:00:00Z"}),
    ];
    let text: Vec<String> = lines.iter().map(Value::to_string).collect();
    std::fs::write(dir.join("bundle.jsonl"), text.join("\n")).unwrap();
    let out = h.p99(&["import", "bundle", "--project", "Ops"]);
    out.ok();
    assert!(
        out.stdout.contains("project Ops: 3 records imported"),
        "{}",
        out.stdout
    );
    let unknown = json!({"email": "unknown@users.invalid", "name": "John Doe"});
    let records = sent(&h);
    assert_eq!(records[0]["reporter"], unknown);
    assert_eq!(records[0]["assignee"], "unknown@users.invalid");
    assert_eq!(records[1]["reporter"], unknown);
    assert_eq!(records[2]["author"], unknown);
}

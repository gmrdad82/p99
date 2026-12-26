use crate::fake;
use crate::home;
use crate::stub;

use serde_json::{Value, json};

use home::Home;
use stub::{Reply, Req, Stub};

const CARD: &str = r#"{"key":"TSK-9101","kind":"task","project":"Shop","status":"in-progress","label":"In progress","lane":2,
 "title":"Export keeps every audio track","host":"",
 "reporter":{"name":"Ada Lovelace","username":"ada","agent":false,"via":null},
 "created_at":"2026-10-22T08:00:00.000Z","changed_at":"2026-10-22T09:12:00.000Z",
 "changed_by":null,"comments":0,"links":[]}"#;

fn answer(worker_host: &'static str) -> impl Fn(&Req) -> Reply + Send + Sync + 'static {
    move |req: &Req| {
        let card: Value = serde_json::from_str(CARD).unwrap();
        match (req.method.as_str(), req.path.as_str()) {
            ("GET", "/_p99/v1/issues/TSK-9101" | "/_p99/v1/issues/9101") => {
                let mut thread = stub::thread(9101, "Export keeps every audio track");
                thread["issue"]["key"] = json!("TSK-9101");
                thread["url"] = json!(format!("https://{worker_host}/TSK-9101"));
                Reply::ok(thread)
            }
            ("GET", "/_p99/v1/cards") => Reply::ok(json!({"cards": [card], "next_cursor": null})),
            ("POST", "/_p99/v1/cards") => Reply::json(201, json!({"card": card})),
            _ => fake::any(req),
        }
    }
}

fn space(slug: &str, handle: Option<&str>, worker_host: &'static str) -> Home {
    let stub = Stub::new(answer(worker_host));
    let text = home::config(&stub.base)
        .replace(
            "default_space = \"main\"",
            &format!("default_space = \"{slug}\""),
        )
        .replace("[spaces.main]", &format!("[spaces.{slug}]"))
        .replace(
            "[spaces.main.projects]",
            &format!("[spaces.{slug}.projects]"),
        )
        .replace("space = \"main\"", &format!("space = \"{slug}\""));
    let text = match handle {
        Some(handle) => text.replace(
            "name = \"Acme Co\"\n",
            &format!("name = \"Acme Co\"\nhandle = \"{handle}\"\n"),
        ),
        None => text,
    };
    Home::with_config(&format!("card-links-{slug}"), stub, &text)
}

fn both(value: &Value, handle: &str, key: &str, worker_host: &str, what: &str) {
    assert_eq!(
        value["url"],
        json!(format!("https://p99.pitomd.com/{handle}/{key}")),
        "{what}: {value}"
    );
    assert_eq!(
        value["app_url"],
        json!(format!("p99://card/{handle}/{key}")),
        "{what}: {value}"
    );
    let text = value.to_string();
    assert!(
        !text.contains(&format!("//{worker_host}/")),
        "{what} names the space's own host: {text}"
    );
}

#[test]
fn card_links() {
    for (slug, handle, worker_host) in [
        ("acme", None, "p99.acme.example.com"),
        ("initech", None, "99.initech.example"),
        ("gx", Some("globex"), "99.globex.example"),
    ] {
        let h = space(slug, handle, worker_host);
        let handle = handle.unwrap_or(slug);

        let shown = h.p99(&["show", "TSK-9101", "--json"]);
        shown.ok();
        both(
            &shown.json(),
            handle,
            "TSK-9101",
            worker_host,
            "p99 show --json",
        );

        let text = h.p99(&["show", "TSK-9101"]);
        text.ok();
        assert!(
            text.stdout
                .contains(&format!("link: https://p99.pitomd.com/{handle}/TSK-9101\n"))
                && text
                    .stdout
                    .contains(&format!("app:  p99://card/{handle}/TSK-9101\n")),
            "{}",
            text.stdout
        );
        assert!(
            !text.stdout.contains(&format!("//{worker_host}")),
            "{}",
            text.stdout
        );

        let cards = h.p99(&["cards", "--json"]);
        cards.ok();
        both(
            &cards.json()["cards"][0],
            handle,
            "TSK-9101",
            worker_host,
            "p99 cards --json",
        );

        let made = h.p99(&[
            "card",
            "new",
            "--project",
            "Shop",
            "--title",
            "Export keeps every audio track",
            "--json",
        ]);
        made.ok();
        both(
            &made.json()["card"],
            handle,
            "TSK-9101",
            worker_host,
            "p99 card new --json",
        );

        let listed = h.p99(&["list", "--json"]);
        listed.ok();
        let issues = listed.json()["issues"].clone();
        assert!(!issues.as_array().unwrap().is_empty(), "{issues}");
        for issue in issues.as_array().unwrap() {
            let key = issue["key"].as_str().unwrap();
            both(issue, handle, key, worker_host, "p99 list --json");
        }
    }
}

#[test]
fn p99_keys_prints_the_apps_key_table_and_every_listed_key_has_its_handler_in_the_app() {
    let h = Home::new("keys", fake::any);
    let text = h.p99(&["keys"]);
    text.ok();
    for line in [
        "Board and moving around",
        "This overlay",
        "  ?  ",
        "Shift X",
        "Drop: to Done with ✗ and a reason",
        "w then a",
    ] {
        assert!(text.stdout.contains(line), "{line}\n{}", text.stdout);
    }
    assert!(
        !text.stdout.to_lowercase().contains("check"),
        "{}",
        text.stdout
    );
    let said = h.p99(&["keys", "--json"]).json();
    let ids: Vec<&str> = said["groups"]
        .as_array()
        .unwrap()
        .iter()
        .flat_map(|g| g["keys"].as_array().unwrap())
        .map(|k| k["id"].as_str().unwrap())
        .collect();
    let table = p99::keys::table();
    assert_eq!(ids.len(), table.keys.len());
    let app = std::fs::read_to_string(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("ui/qml/P99/App.qml"),
    )
    .unwrap();
    for key in &table.keys {
        let handled = format!("\"{}\": ", key.id);
        match &key.by {
            None => assert!(
                app.contains(&handled),
                "{} has no handler in App.qml",
                key.id
            ),
            Some(file) => assert!(!app.contains(&handled), "{} is handled in {file}", key.id),
        }
    }
    assert_eq!(said["groups"][0]["keys"][0]["shown"], "← → ↑ ↓  h j k l");
}

#[test]
fn the_history_names_the_agent_that_got_the_go() {
    let home = Home::new("show-go-with", |req| {
        if req.method == "GET" && req.path.starts_with("/_p99/v1/issues/") {
            let ada = json!({"name": "Ada Lovelace", "username": "ada", "agent": false});
            let said = |minute: u32, detail: Value| {
                json!({"kind": "answer", "at": format!("2026-10-22T09:{minute}:00.000Z"),
                    "actor": "ada@example.com", "actor_name": "Ada Lovelace", "by": ada, "detail": detail})
            };
            let mut thread = stub::thread(9101, "One request at a time");
            thread["events"] = json!([
                said(10, json!({"go": true, "with": "codex"})),
                said(
                    20,
                    json!({"go": true, "with": "claude", "note": "small steps"})
                ),
                said(30, json!({"go": true})),
            ]);
            return Reply::ok(thread);
        }
        fake::any(req)
    });
    let shown = home.p99(&["show", "TSK-9101"]);
    shown.ok();
    for line in [
        "answer  Go with Codex\n",
        "answer  Go with Claude: small steps\n",
        "answer  {\"go\":true}\n",
    ] {
        assert!(shown.stdout.contains(line), "{line}: {}", shown.stdout);
    }
    let read = home.p99(&["show", "TSK-9101", "--json"]);
    read.ok();
    assert!(read.stdout.contains("\"with\""), "{}", read.stdout);
}

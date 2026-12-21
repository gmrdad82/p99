use serde_json::json;

use crate::fake;
use crate::home::Home;

#[test]
fn us_projects_002_p99_projects_order_puts_the_projects_in_my_order_and_reset_forgets_it() {
    let h = Home::new("us-projects-order", fake::any);

    let out = h.p99(&["projects", "order", "blog", "Shop"]);
    out.ok();
    assert_eq!(out.stdout, "your order in main: Blog, Shop\n");
    let put = h.stub.call("PUT", "/_p99/v1/project-order");
    assert!(put.signed);
    assert_eq!(put.json(), json!({"projects": ["blog", "Shop"]}));

    let said = h.p99(&["projects", "order", "Shop", "--json"]);
    said.ok();
    assert_eq!(said.json()["projects"], json!(["Shop", "Blog"]));
    assert_eq!(said.json()["space"]["slug"], "main");

    let reset = h.p99(&["projects", "order", "--reset"]);
    reset.ok();
    assert_eq!(
        reset.stdout,
        "your order in main is the space's own again, by name\n"
    );
    let calls = h.stub.calls("PUT", "/_p99/v1/project-order");
    assert_eq!(calls.last().unwrap().json(), json!({"projects": []}));

    h.p99(&["projects", "order"])
        .clap("the following required arguments were not provided:");
    h.p99(&["projects", "order", "Shop", "--reset"])
        .clap("the argument '[NAMES]...' cannot be used with '--reset'");
}

#[test]
fn us_projects_002_a_project_the_space_lacks_is_refused_in_one_line() {
    let h = Home::new("us-projects-order-missing", fake::any);

    h.p99(&["projects", "order", "Nowhere", "Shop"])
        .refused("no project is called Nowhere");
}

const VIEWER_REFUSED: &str =
    "a Viewer sees cards and comments on them; only an Editor or an Owner changes a card";

fn member(name: &str, role: &'static str) -> Home {
    let stub = crate::stub::Stub::new(move |req: &crate::stub::Req| {
        if req.is("POST", "/_p99/api/projects") {
            if req.header("authorization").is_none() {
                return crate::stub::Reply::problem(401, "a code is required");
            }
            if role == "viewer" {
                return crate::stub::Reply::problem(403, VIEWER_REFUSED);
            }
            let name = req.json()["name"].as_str().unwrap_or("").to_owned();
            return crate::stub::Reply::json(
                201,
                json!({"project": {"name": name, "open": 0, "closed": 0}}),
            );
        }
        fake::any(req)
    });
    let text = crate::home::config(&stub.base).replace(
        &format!("key = \"{}\"", crate::stub::KEY),
        "session = \"abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ\"",
    );
    Home::with_config(name, stub, &text)
}

#[test]
fn us_projects_003_an_editor_creates_a_project_and_a_viewer_hears_why_not() {
    let editor = member("us-projects-add-editor", "editor");
    let out = editor.p99(&["projects", "add", "Mobile", "--json"]);
    out.ok();
    assert_eq!(
        out.json()["project"],
        json!({"name": "Mobile", "open": 0, "closed": 0})
    );
    assert_eq!(out.json()["space"]["slug"], "main");
    let sent = editor.stub.call("POST", "/_p99/api/projects");
    assert_eq!(sent.json(), json!({"name": "Mobile"}));
    assert!(
        editor.config().contains("Mobile = []"),
        "{}",
        editor.config()
    );
    editor.p99(&["projects", "add", "Docs"]).ok();

    let viewer = member("us-projects-add-viewer", "viewer");
    viewer
        .p99(&["projects", "add", "Mobile"])
        .refused(VIEWER_REFUSED);
    assert!(!viewer.config().contains("Mobile"), "{}", viewer.config());
}

#[test]
fn us_projects_004_an_archived_project_is_marked_in_the_listing_and_the_json() {
    let stub = crate::stub::Stub::new(|req: &crate::stub::Req| {
        if req.is("GET", "/_p99/v1/space") {
            return crate::stub::Reply::ok(json!({
                "space": {"slug": "main", "name": "Acme Co"},
                "projects": [
                    {"name": "Shop", "tint": 2, "open": 3, "closed": 1, "active": "2026-12-20T10:00:00Z"},
                    {"name": "Old", "tint": 5, "open": 0, "closed": 4, "active": null, "archived": true},
                    {"name": "Quiet", "tint": 6, "open": 1, "closed": 0, "active": "2026-12-01T10:00:00Z"},
                ],
            }));
        }
        fake::any(req)
    });
    let text = crate::home::config(&stub.base);
    let h = Home::with_config("us-projects-archived", stub, &text);

    let at = [("P99_NOW", "1797379200")];
    let out = h.p99_env(&["projects"], &at);
    out.ok();
    let lines: Vec<&str> = out.stdout.lines().collect();
    assert!(lines[1].starts_with("Shop") && !lines[1].contains("archived"));
    assert!(!lines[1].contains("forgotten"));
    assert!(lines[2].starts_with("Old") && lines[2].ends_with("  archived"));
    assert!(lines[3].starts_with("Quiet") && lines[3].ends_with("  forgotten"));

    let json = h.p99_env(&["projects", "--json"], &at);
    json.ok();
    let projects = &json.json()["projects"];
    assert_eq!(projects[0]["archived"], false);
    assert_eq!(projects[0]["tint"], 2);
    assert_eq!(projects[0]["active"], "2026-12-20T10:00:00Z");
    assert_eq!(projects[0]["forgotten"], false);
    assert_eq!(projects[1]["archived"], true);
    assert_eq!(projects[1]["forgotten"], false);
    assert_eq!(projects[1]["name"], "Old");
    assert_eq!(projects[2]["forgotten"], true);
}

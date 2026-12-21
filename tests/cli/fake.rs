#![allow(dead_code)]

use serde_json::{Value, json};

use crate::stub::{Reply, Req, code, issue, minted, summary, thread};

pub const VERSION: &str = env!("CARGO_PKG_VERSION");

pub fn any(req: &Req) -> Reply {
    let path = req.path.as_str();
    if path.starts_with("/health/")
        && let Some(at) = path.find("/_p99/v1/")
    {
        let mut inner = req.clone();
        inner.path = path[at..].to_owned();
        return worker(&inner);
    }
    if path.starts_with("/_p99/") {
        worker(req)
    } else if path.starts_with("/cf/") {
        cloudflare(req)
    } else if path.starts_with("/gh/") {
        github(req)
    } else if path.starts_with("/resend/") {
        resend(req)
    } else if path.starts_with("/health/") {
        Reply::ok(json!({"version": VERSION}))
    } else {
        Reply::problem(404, "no such route")
    }
}

fn segments<'a>(req: &'a Req, prefix: &str) -> Vec<&'a str> {
    req.path
        .strip_prefix(prefix)
        .unwrap_or("")
        .split('/')
        .filter(|s| !s.is_empty())
        .collect()
}

pub const PROJECTS: [&str; 2] = ["Shop", "Blog"];

pub fn put_order(body: &Value) -> Reply {
    let mut order: Vec<&str> = Vec::new();
    for asked in body["projects"].as_array().into_iter().flatten() {
        let asked = asked.as_str().unwrap_or("").trim();
        match PROJECTS.iter().find(|p| p.eq_ignore_ascii_case(asked)) {
            Some(found) => {
                if !order.contains(found) {
                    order.push(found);
                }
            }
            None => return Reply::problem(404, &format!("no project is called {asked}")),
        }
    }
    let rest: Vec<&str> = PROJECTS
        .iter()
        .copied()
        .filter(|p| !order.contains(p))
        .collect();
    order.extend(rest);
    Reply::ok(json!({"projects": order}))
}

pub fn purge_plan() -> Value {
    json!({
            "purged": false,
            "dry_run": true,
            "tables": [
                {
                    "name": "hosts",
                    "rows": 4
                },
                {
                    "name": "hooks",
                    "rows": 4
                },
                {
                    "name": "github",
                    "rows": 2
                },
                {
                    "name": "github_deliveries",
                    "rows": 1
                }
            ],
            "columns": [
                {
                    "table": "items",
                    "column": "host",
                    "filled": 6
                },
                {
                    "table": "follows",
                    "column": "host",
                    "filled": 6
                },
                {
                    "table": "boards",
                    "column": "host",
                    "filled": 0
                },
                {
                    "table": "open_counts",
                    "column": "host",
                    "filled": 4
                },
                {
                    "table": "done_counts",
                    "column": "host",
                    "filled": 2
                },
                {
                    "table": "follow_counts",
                    "column": "host",
                    "filled": 5
                }
            ],
            "indexes": [
                "items_host",
                "items_host_reporter",
                "items_label",
                "boards_owner",
                "boards_host",
                "hosts_project"
            ],
            "rebuilt": [
                "open_counts",
                "done_counts",
                "follow_counts"
            ],
            "hosts": [
                {
                    "host": "blog.example.com",
                    "project": "Blog",
                    "without_project": 0,
                    "cards": 2,
                    "open": 1,
                    "pages": 2,
                    "attachments": 1,
                    "screenshots": 1,
                    "hooks": 1,
                    "github": null,
                    "hooks_lost": 0,
                    "github_lost": null,
                    "connections_kept": true
                },
                {
                    "host": "docs.example.com",
                    "project": "Shop",
                    "without_project": 0,
                    "cards": 1,
                    "open": 1,
                    "pages": 1,
                    "attachments": 1,
                    "screenshots": 0,
                    "hooks": 1,
                    "github": null,
                    "hooks_lost": 0,
                    "github_lost": null,
                    "connections_kept": true
                },
                {
                    "host": "old.example.com",
                    "project": null,
                    "without_project": 1,
                    "cards": 1,
                    "open": 1,
                    "pages": 1,
                    "attachments": 2,
                    "screenshots": 1,
                    "hooks": 1,
                    "github": "acme/old",
                    "hooks_lost": 1,
                    "github_lost": "acme/old",
                    "connections_kept": false
                },
                {
                    "host": "shop.example.com",
                    "project": "Shop",
                    "without_project": 0,
                    "cards": 2,
                    "open": 1,
                    "pages": 2,
                    "attachments": 3,
                    "screenshots": 2,
                    "hooks": 1,
                    "github": "acme/shop",
                    "hooks_lost": 0,
                    "github_lost": null,
                    "connections_kept": true
                }
            ],
            "cards": {
                "total": 7,
                "without_project": 1,
                "with_page": 6,
                "attachments": 7,
                "screenshots": 4
            },
            "keeps": [
                "its project (a card filed through a site with no project stays without one; its page address still names the site)",
                "its page address (page_url, page_path, page_title)",
                "its screenshots, regions, pages and files as attachments",
                "its comments, events, marks and follows"
            ],
            "steps": 7,
            "step_names": [
                "start",
                "counts",
                "triggers",
                "items",
                "follows",
                "boards",
                "tables"
            ]
        }
    )
}

pub fn purge_step(step: u64) -> Value {
    json!({"purged": false, "step": step, "of": 3, "did": if step == 1 { "noted what the purge drops and moves" } else { "dropped items.host" }})
}

pub fn purged() -> Value {
    json!({
        "purged": true,
        "step": 3,
        "of": 3,
        "did": "carried the last hooks and GitHub links and dropped hosts, hooks, github",
        "moved": 12,
        "steps": 3,
        "tables": [{"name": "hosts", "rows": 2}, {"name": "hooks", "rows": 1}, {"name": "github", "rows": 1}],
        "columns": [{"table": "items", "column": "host", "filled": 14}],
    })
}

pub fn nothing_to_purge() -> Value {
    json!({
        "purged": true,
        "nothing": "nothing to purge: the sites and their columns are already gone",
        "last": {"at": "2026-12-01T09:30:00.000Z", "by": "ada@example.com", "moved": 12, "tables": ["hosts", "hooks", "github"], "columns": ["items.host"], "hosts": 2},
    })
}

fn number(raw: &str) -> i64 {
    raw.parse().unwrap_or(0)
}

pub fn worker(req: &Req) -> Reply {
    let s = segments(req, "/_p99/v1/");
    let body = req.json();
    match (req.method.as_str(), s.as_slice()) {
        ("GET", ["hosts", "purge"]) => Reply::ok(purge_plan()),
        ("POST", ["hosts", "purge"]) if body["yes"] == true => Reply::ok(purged()),
        ("POST", ["hosts", "purge"]) => Reply::problem(
            400,
            "a purge needs {\"yes\":true}; look at GET /hosts/purge first",
        ),
        ("GET", ["space"]) => Reply::ok(json!({
            "space": {"slug": "main", "name": "Acme Co"},
            "projects": [
                {"name": "Shop", "open": 3, "closed": 1},
                {"name": "Blog", "open": 0, "closed": 2},
            ],
        })),
        ("PUT", ["project-order"]) => put_order(&body),
        ("POST", ["projects"]) => Reply::json(201, json!({"project": {"name": body["name"]}})),
        ("PATCH", ["projects", _]) => Reply::ok(json!({"project": {"name": body["name"]}})),
        ("GET", ["codes"]) => Reply::ok(json!({"codes": [
            code(4, "Grace Hopper", "grace@example.com", &["Shop"]),
            code(5, "Ada Lovelace", "ada@example.com", &["Shop", "Blog"]),
        ]})),
        ("PATCH", ["codes", id]) => {
            let mut held = code(number(id), "Grace Hopper", "grace@example.com", &["Shop"]);
            held["grant"] = body["grant"].clone();
            if body["role"].is_string() {
                held["manager"] = json!(body["role"] == "owner");
                held["role"] = body["role"].clone();
            }
            Reply::ok(json!({"code": held}))
        }
        ("POST", ["codes"]) => {
            let projects: Vec<&str> = body["grant"]["projects"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .collect();
            let mail = (body["mail"] == true).then_some("sent");
            let mut made = minted(
                9,
                body["name"].as_str().unwrap_or(""),
                body["email"].as_str().unwrap_or(""),
                &projects,
                mail,
            );
            made["code"]["manager"] = json!(body["role"] == "owner");
            made["code"]["role"] = body["role"].clone();
            made["code"]["grant"] = body["grant"].clone();
            if body["totp"] == true {
                made["code"]["totp"] = json!(true);
                made["totp_key"] = json!("JBSWY3DPEHPK3PXP");
                if mail.is_some() {
                    made["totp_mail"] = json!("sent");
                }
            }
            Reply::json(201, made)
        }
        ("POST", ["codes", id, "relink"]) => {
            let id = number(id);
            let mut made = minted(
                id + 10,
                "Grace Hopper",
                "grace@example.com",
                &["Shop"],
                (body["mail"] == true).then_some("sent"),
            );
            made["revoked"] = code(id, "Grace Hopper", "grace@example.com", &["Shop"]);
            if body["new_totp"] != true {
                made["totp"] = json!("carried");
            } else {
                made["totp"] = json!("new");
                made["totp_key"] = json!("JBSWY3DPEHPK3PXP");
                if body["mail"] == true {
                    made["totp_mail"] = json!("sent");
                }
            }
            Reply::ok(made)
        }
        ("POST", ["codes", id, "revoke"]) => {
            let mut revoked = code(number(id), "Grace Hopper", "grace@example.com", &["Shop"]);
            revoked["revoked_at"] = json!("2026-10-03T08:00:00.000Z");
            Reply::ok(revoked)
        }
        ("POST", ["codes", id, "totp"]) => {
            let mut held = code(number(id), "Grace Hopper", "grace@example.com", &["Shop"]);
            held["totp"] = json!(true);
            let mut set = json!({"code": held, "totp_key": "JBSWY3DPEHPK3PXP"});
            if req.query.iter().any(|(k, v)| k == "mail" && v == "1") {
                set["mail"] = json!("sent");
            }
            Reply::ok(set)
        }
        ("POST", ["people", "rename"]) => Reply::ok(json!({
            "from": body["from"],
            "to": body["to"],
            "items": 3,
            "assigned": 1,
            "comments": 2,
            "events": 4,
            "attachments": 0,
            "codes": 1,
        })),
        ("GET", ["issues"]) => Reply::ok(json!({
            "issues": [
                summary(12, "The total does not update", "2026-10-02T10:00:00.000Z"),
                summary(14, "The cart forgets an item", "2026-10-04T10:00:00.000Z"),
            ],
            "next_cursor": null,
        })),
        ("GET", ["issues", n]) => Reply::ok(thread(number(n), "The total does not update")),
        ("POST", ["issues"]) => {
            let mut made = issue(21, body["title"].as_str().unwrap_or(""));
            made["kind"] = body["kind"].clone();
            made["body"] = body["body"].clone();
            Reply::json(201, made)
        }
        ("PATCH", ["issues", n]) => {
            let mut changed = issue(number(n), "The total does not update");
            if let Some(title) = body["title"].as_str() {
                changed["title"] = json!(title);
            }
            if let Some(text) = body["body"].as_str() {
                changed["body"] = json!(text);
            }
            if let Some(assignee) = body.get("assignee") {
                changed["assignee"] = match assignee.as_str() {
                    Some(name) => json!({"username": name}),
                    None => Value::Null,
                };
            }
            match body["resolution"].as_str() {
                Some("abandoned") => changed["stage"] = json!("dropped"),
                Some("duplicate") => {
                    changed["stage"] = json!("duplicate");
                    changed["duplicate_of"] = body["duplicate_of"].clone();
                }
                _ => {}
            }
            Reply::ok(changed)
        }
        ("POST", ["cards"]) => Reply::json(
            201,
            json!({"card": {
                "key": "BUG-21",
                "kind": body["kind"],
                "project": body["project"],
                "status": "new",
                "label": "Inbox",
                "lane": null,
                "title": body["title"],
                "reporter": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                "created_at": "2026-10-03T08:00:00.000Z",
                "changed_at": "2026-10-03T08:00:00.000Z",
                "changed_by": null,
                "comments": 0,
            }}),
        ),
        ("POST", ["cards", key, "comments"]) => Reply::json(
            201,
            json!({
                "key": key,
                "comment": {
                    "id": 31,
                    "author": {"name": "Ada Lovelace", "username": "ada.lovelace"},
                    "body": body["body"],
                    "internal": body["internal"],
                    "created_at": "2026-10-03T08:00:00.000Z",
                },
            }),
        ),
        ("POST", ["issues", _, "comments"]) => Reply::json(
            201,
            json!({
                "id": 31,
                "client_uid": body["client_uid"],
                "author": {"email": "ada@example.com", "name": "Ada Lovelace", "manager": true},
                "body": body["body"],
                "internal": body["internal"],
                "created_at": "2026-10-03T08:00:00.000Z",
            }),
        ),
        ("PUT", ["issues", _, "attachments", uid]) => Reply::json(
            201,
            json!({
                "id": 41,
                "client_uid": uid,
                "role": req.param("role").unwrap_or(""),
                "name": req.param("name").unwrap_or(""),
                "type": req.header("content-type").unwrap_or(""),
                "bytes": req.body.len(),
                "comment_id": req.param("comment").map(number),
            }),
        ),
        ("GET", ["files", id, "view"]) => Reply::json(
            200,
            json!({
                "id": number(id),
                "name": "review.html",
                "type": "text/html",
                "url": format!("https://p99.example.com/_p99/view/{id}/1800000000/{}", "0".repeat(32)),
            }),
        ),
        ("GET", ["files", _]) => Reply::raw(200, "text/plain", b"line one\nline two\n")
            .with("content-disposition", "attachment; filename=\"notes.txt\""),
        ("POST", ["merge"]) => {
            let items: Vec<String> = body["items"]
                .as_array()
                .into_iter()
                .flatten()
                .filter_map(Value::as_str)
                .map(|n| format!("BUG-{n}"))
                .collect();
            Reply::ok(json!({
                "into": format!("BUG-{}", body["into"].as_str().unwrap_or("")),
                "merged": items,
                "unchanged": [],
            }))
        }
        ("DELETE", ["issues", n]) => Reply::ok(json!({
            "key": format!("BUG-{n}"),
            "comments": 2,
            "files": 1,
            "retrying": 0,
            "unlinked": [],
        })),
        ("POST", ["builds"]) => Reply::json(201, json!({"ok": true})),
        ("POST", ["move"]) => Reply::ok(json!({"card": {
            "key": format!("BUG-{}", body["key"].as_str().unwrap_or("")),
            "kind": "bug",
            "title": "The total does not update",
            "label": body["to"],
            "assignee": null,
            "order": null,
        }})),
        ("GET", ["hooks"]) => Reply::ok(json!({"hooks": [{
            "project": "Shop",
            "service": "slack",
            "hint": "x9Qz",
            "events": ["new", "comment"],
            "created_at": "2026-10-01T09:30:00.000Z",
            "updated_at": "2026-10-01T09:30:00.000Z",
            "last_status": "200",
            "last_at": "2026-10-02T11:15:00.000Z",
        }, {
            "project": "Shop",
            "service": "discord",
            "hint": "Aa12",
            "events": ["new", "comment", "status", "shipped"],
        }]})),
        ("PUT", ["hooks", project]) => {
            let url = body["url"].as_str().unwrap_or("");
            let service = body["service"].as_str().map_or_else(
                || {
                    if url.contains("discord") {
                        "discord"
                    } else {
                        "slack"
                    }
                },
                |s| if s == "discord" { "discord" } else { "slack" },
            );
            let events = if body["events"].is_array() {
                body["events"].clone()
            } else {
                json!(["new", "comment", "status", "shipped"])
            };
            let hint: String = url
                .chars()
                .rev()
                .take(4)
                .collect::<Vec<_>>()
                .into_iter()
                .rev()
                .collect();
            Reply::ok(json!({
                "project": project,
                "service": service,
                "hint": hint,
                "events": events,
            }))
        }
        ("DELETE", ["hooks", _]) => Reply::ok(json!({"removed": 1})),
        ("POST", ["hooks", _, "test"]) => Reply::ok(json!({"results": [
            {"service": "slack", "hint": "x9Qz", "ok": true, "status": "200"},
        ]})),
        ("GET", ["github"]) => Reply::ok(json!({"projects": [{
            "project": "Shop",
            "repo": "acme/shop",
            "hook_id": 77,
            "webhook": "https://p99.example.com/_p99/v1/github",
            "secrets": {"token": "GITHUB_TOKEN_D21B2CDF12B74C75", "hook": "GITHUB_HOOK_D21B2CDF12B74C75"},
            "token": true,
            "secret": true,
        }]})),
        ("PUT", ["github", project]) => Reply::ok(json!({
            "project": project,
            "repo": body["repo"],
            "hook_id": body["hook_id"],
        })),
        ("DELETE", ["github", project]) => Reply::ok(json!({
            "project": project,
            "repo": "acme/shop",
            "hook_id": 77,
            "hook_removed": true,
            "secrets": ["GITHUB_TOKEN_D21B2CDF12B74C75", "GITHUB_HOOK_D21B2CDF12B74C75"],
        })),
        ("POST", ["issues", n, "github"]) => Reply::ok(json!({
            "key": format!("BUG-{n}"),
            "url": format!("https://github.com/acme/shop/issues/{n}"),
            "existing": false,
        })),
        _ => Reply::problem(404, "no such route"),
    }
}

pub fn cloudflare(req: &Req) -> Reply {
    let s = segments(req, "/cf/");
    match (req.method.as_str(), s.as_slice()) {
        ("GET", ["user", "tokens", "verify"]) => Reply::cf(json!({"status": "active"})),
        ("GET", ["accounts"]) => Reply::ok(json!({
            "success": true,
            "result": [{"id": "acc1", "name": "Example"}],
            "result_info": {"total_pages": 1},
        })),
        ("GET", ["zones"]) => Reply::ok(json!({
            "success": true,
            "result": [{"id": "z1", "name": "example.com"}],
            "result_info": {"total_pages": 1},
        })),
        ("GET", ["zones", _, "workers", "routes"]) => Reply::cf(json!([])),
        ("POST", ["zones", _, "workers", "routes"]) => Reply::cf(json!({"id": "r1"})),
        ("GET", ["accounts", _, "workers", "domains"]) => Reply::cf(json!([])),
        ("GET", ["accounts", _, "pages", "projects"]) => Reply::cf(json!([])),
        ("GET", ["accounts", _, "workers", "scripts"]) => Reply::cf(json!([])),
        ("GET", ["accounts", _, "workers", "scripts", _, "settings"]) => {
            Reply::cf(json!({"bindings": []}))
        }
        ("GET", ["accounts", _, "workers", "scripts", _, "secrets"]) => {
            Reply::cf(json!([{"name": "KEY_P99", "type": "secret_text"}]))
        }
        ("PUT", ["accounts", _, "workers", "scripts", _, "secrets"]) => Reply::cf(json!({})),
        ("DELETE", ["accounts", _, "workers", "scripts", _, "secrets", _]) => Reply::cf(json!({})),
        ("PUT", ["accounts", _, "workers", "scripts", _]) => Reply::cf(json!({})),
        ("PUT", ["accounts", _, "workers", "scripts", _, "schedules"]) => Reply::cf(json!({})),
        ("GET", ["accounts", _, "workers", "subdomain"]) => {
            Reply::cf(json!({"subdomain": "example"}))
        }
        ("POST", ["accounts", _, "workers", "scripts", _, "subdomain"]) => Reply::cf(json!({})),
        ("GET", ["accounts", _, "d1", "database"]) => Reply::ok(json!({
            "success": true,
            "result": [],
            "result_info": {"total_pages": 1},
        })),
        ("POST", ["accounts", _, "d1", "database"]) => Reply::cf(json!({
            "uuid": "db1",
            "name": req.json()["name"],
        })),
        ("POST", ["accounts", _, "d1", "database", _, "query"]) => {
            Reply::cf(json!([{"results": [], "success": true}]))
        }
        ("GET", ["accounts", _, "r2", "buckets"]) => Reply::cf(json!({"buckets": []})),
        ("POST", ["accounts", _, "r2", "buckets"]) => Reply::cf(json!({})),
        _ => Reply::cf_error(404, 7003, "Could not route to the path"),
    }
}

pub fn github(req: &Req) -> Reply {
    let s = segments(req, "/gh/");
    match (req.method.as_str(), s.as_slice()) {
        ("GET", ["repos", owner, name]) => Reply::ok(json!({
            "full_name": format!("{owner}/{name}"),
            "has_issues": true,
        })),
        ("GET", ["repos", _, _, "hooks"]) => Reply::ok(json!([])),
        ("POST", ["repos", _, _, "hooks"]) => Reply::json(201, json!({"id": 77})),
        ("PATCH", ["repos", _, _, "hooks", id]) => Reply::ok(json!({"id": number(id)})),
        _ => Reply::json(404, json!({"message": "Not Found"})),
    }
}

pub fn resend(req: &Req) -> Reply {
    match (req.method.as_str(), req.path.as_str()) {
        ("GET", "/resend/domains") => Reply::ok(json!({"data": [
            {"name": "example.com", "status": "verified"},
            {"name": "example.org", "status": "pending"},
        ]})),
        _ => Reply::json(404, json!({"message": "Not Found"})),
    }
}

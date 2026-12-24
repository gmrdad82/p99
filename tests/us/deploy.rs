use serde_json::{Value, json};

use super::cloudflare::{
    Cloud, KEY, PEPPER, RESEND, TOKEN, UPLOAD, VERSION, all, cf_calls, configured, inserted,
    is_hex, live, metadata, never_shows, refuses_and_changes_nothing, since, space_config, spaced,
    sqls, uploads_in, with, writes_in,
};

const HOOK: &str = "https://hooks.example.com/p99-Us2Wm9QrTe";

fn current() -> Cloud {
    let mut cloud = live();
    cloud.secrets = vec![
        ("KEY_P99".into(), KEY.into()),
        ("MANAGERS".into(), "ada@example.com".into()),
        ("CODE_PEPPER".into(), PEPPER.into()),
        ("RESEND_API_KEY".into(), RESEND.into()),
    ];
    cloud
        .bindings
        .push(json!({"type": "plain_text", "name": "HOOK_URL", "text": HOOK}));
    cloud.routes = vec![("example.com/_p99/*".into(), "p99".into())];
    cloud
}

#[test]
fn us_deploy_001_an_up_to_date_space_deploys_and_keeps_every_secret() {
    let (h, cf) = with("us-deploy-current", current(), |base| {
        space_config(base).replace(
            &format!("token = \"{TOKEN}\""),
            "token = { command = [\"p99-secret-tool-that-must-never-run\"] }",
        )
    });
    let secrets = cf.lock().unwrap().secrets.clone();

    let out = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert!(
        out.stdout.contains("every migration is applied"),
        "{}",
        out.stdout
    );
    let first = cf_calls(&h);
    let bearer = format!("Bearer {TOKEN}");
    assert!(
        first
            .iter()
            .all(|r| r.header("authorization") == Some(bearer.as_str())),
        "a Cloudflare call went without the token from the environment"
    );
    assert!(inserted(&h).is_empty(), "{:?}", inserted(&h));
    assert!(
        !first
            .iter()
            .any(|r| r.method == "PUT" && r.path.ends_with("/secrets")),
        "deploy rewrote a secret"
    );
    let uploads = uploads_in(&first);
    assert_eq!(uploads.len(), 1);
    let body = uploads[0].text();
    let sent = metadata(&body);
    assert!(sent.get("migrations").is_none(), "{sent}");
    assert_eq!(sent["keep_bindings"], json!(["secret_text"]));
    let bound = |name: &str| {
        sent["bindings"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["name"] == name)
            .unwrap_or_else(|| panic!("{name} is not bound: {sent}"))["text"]
            .clone()
    };
    assert_eq!(bound("SPACE"), "main");
    assert_eq!(bound("SPACE_NAME"), "Example Co");
    assert_eq!(bound("VERSION"), VERSION);
    assert_eq!(bound("HOOK_URL"), HOOK);
    for secret in [TOKEN, KEY, RESEND, PEPPER] {
        assert!(!body.contains(secret), "the upload carried a secret");
    }
    assert_eq!(cf.lock().unwrap().secrets, secrets);

    let n = first.len();
    let again = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    again.ok();
    assert_eq!(
        writes_in(&since(&h, n)),
        writes_in(&first),
        "a second deploy did something the first didn't"
    );
    assert_eq!(cf.lock().unwrap().secrets, secrets);
    never_shows(&[&out, &again], &[HOOK]);
}

#[test]
fn us_deploy_001_deploy_without_a_worker_says_to_run_setup_and_writes_nothing() {
    let (h, cf) = spaced("us-deploy-no-worker", Cloud::default());
    let out = h.p99(&["deploy"]);
    out.refused("the account has no Worker called p99; run p99 setup");
    let calls = cf_calls(&h);
    assert!(writes_in(&calls).is_empty(), "{:?}", writes_in(&calls));
    assert!(calls.iter().all(|r| !r.path.ends_with("/query")));
    let state = cf.lock().unwrap();
    assert!(!state.worker && state.secrets.is_empty() && state.routes.is_empty());
    drop(state);
    never_shows(&[&out], &[]);
}

fn refusal(path: &str) -> &'static str {
    if path == "/workers/routes" {
        "no route for example.com"
    } else {
        "Authentication error (10000)"
    }
}

#[test]
fn us_deploy_001_a_refused_deploy_changes_nothing_on_the_space() {
    for (n, path) in ["/workers/scripts", "/secrets", "/workers/routes"]
        .into_iter()
        .enumerate()
    {
        let mut cloud = current();
        cloud.denied = vec![path];
        let (h, cf) = spaced(&format!("us-deploy-refused-{n}"), cloud);
        let out = refuses_and_changes_nothing(&h, &cf, &["deploy"], refusal(path));
        assert!(
            all(&out).contains("Authentication error (10000)") && all(&out).contains(path),
            "{path}: {}",
            all(&out)
        );
        never_shows(&[&out], &[]);
    }

    let mut cloud = current();
    cloud.denied = vec!["PUT /workers/scripts/p99"];
    let (h, cf) = spaced("us-deploy-refused-upload", cloud);
    let before = cf.lock().unwrap().state();
    let out = h.p99(&["deploy"]);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(
        all(&out).contains("Authentication error (10000)"),
        "{}",
        all(&out)
    );
    let calls = cf_calls(&h);
    assert_eq!(writes_in(&calls), [format!("PUT {UPLOAD}")]);
    assert_eq!(cf.lock().unwrap().state(), before);
    assert!(sqls(&h).iter().all(|(s, _)| s.starts_with("SELECT ")));
    never_shows(&[&out], &[]);

    let mut cloud = current();
    cloud.routes = vec![("example.com/_p99/*".into(), "other".into())];
    let (h, cf) = spaced("us-deploy-route-held", cloud);
    let out = refuses_and_changes_nothing(&h, &cf, &["deploy"], "no route for example.com");
    assert!(
        out.stdout
            .contains("  !!  the route example.com/_p99/* already runs the Worker other"),
        "{}",
        out.stdout
    );
    never_shows(&[&out], &[]);
}

#[test]
fn us_deploy_001_a_cloudflare_failure_mid_deploy_keeps_the_running_worker_and_the_next_deploy_finishes()
 {
    let (h, cf) = configured(
        "us-deploy-502-upload",
        Cloud {
            broken: Some(("PUT", "/workers/scripts/p99")),
            ..live()
        },
    );
    let out = h.p99(&["deploy"]);
    out.refused("Cloudflare /accounts/acc1/workers/scripts/p99: HTTP 502");
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.binding("VERSION")["text"], "1.9.0");
        assert_eq!(state.secrets, live().secrets);
        assert!(state.routes.is_empty());
    }
    let calls = cf_calls(&h);
    assert!(
        writes_in(&calls)
            .iter()
            .all(|w| w == &format!("PUT {UPLOAD}")
                || w.starts_with("D1 CREATE TABLE IF NOT EXISTS d1_migrations")),
        "{:?}",
        writes_in(&calls)
    );
    assert!(sqls(&h).iter().all(|(s, _)| s.starts_with("SELECT ")
        || s.starts_with("CREATE TABLE IF NOT EXISTS d1_migrations")));
    cf.lock().unwrap().broken = None;
    h.p99(&["deploy"]).ok();
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.binding("VERSION")["text"], VERSION);
        assert_eq!(state.secret("KEY_P99").as_deref(), Some(crate::stub::KEY));
        assert_eq!(state.secret("MANAGERS").as_deref(), Some("ada@example.com"));
    }

    let (h, cf) = configured(
        "us-deploy-502-schedules",
        Cloud {
            broken: Some(("PUT", "/schedules")),
            ..live()
        },
    );
    let out = h.p99(&["deploy", "--json"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    let report = out.json();
    assert_eq!(report["ok"], false);
    assert_eq!(
        report["error"],
        "Cloudflare /accounts/acc1/workers/scripts/p99/schedules: HTTP 502"
    );
    assert_eq!(h.stub.calls("PUT", UPLOAD).len(), 1);
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.binding("VERSION")["text"], VERSION);
        assert_eq!(state.secret("KEY_P99").as_deref(), Some(crate::stub::KEY));
        assert_eq!(state.secret("MANAGERS").as_deref(), Some("ada@example.com"));
        assert!(state.secret("CODE_PEPPER").is_none());
        assert!(state.routes.is_empty());
    }
    assert!(h.stub.under("GET", "/health/").is_empty());

    cf.lock().unwrap().broken = None;
    let again = h.p99(&["deploy", "--json"]);
    again.ok();
    assert_eq!(again.json()["ok"], true);
    let state = cf.lock().unwrap();
    assert!(state.secret("CODE_PEPPER").is_some_and(|p| is_hex(&p)));
    assert_eq!(state.secret("KEY_P99").as_deref(), Some(crate::stub::KEY));
    assert_eq!(state.secret("MANAGERS").as_deref(), Some("ada@example.com"));
    assert_eq!(state.binding("DB")["database_id"], "db1");
    let mut routes = state.routes.clone();
    routes.sort();
    assert_eq!(
        routes,
        [
            ("dev.example.com/_p99/*".to_owned(), "p99".to_owned()),
            ("shop.example.com/_p99/*".to_owned(), "p99".to_owned()),
        ]
    );
    drop(state);
    never_shows(&[&out, &again], &[crate::stub::KEY, "cf-token"]);
}

#[test]
fn us_deploy_001_a_space_with_its_own_page_address_serves_the_page_there_after_deploy() {
    let (h, cf) = with("us-deploy-app", current(), |base| {
        space_config(base).replace(
            "database_id = \"db1\"\n",
            "database_id = \"db1\"\napp = \"p99.example.com\"\n",
        )
    });
    let out = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert!(
        all(&out).contains("the P99 page answers on https://p99.example.com/"),
        "{}",
        all(&out)
    );
    let first = cf_calls(&h);
    let uploads = uploads_in(&first);
    assert_eq!(uploads.len(), 1);
    let sent = metadata(&uploads[0].text());
    let app_host: Vec<&Value> = sent["bindings"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|b| b["name"] == "APP_HOST")
        .collect();
    assert_eq!(
        app_host,
        [&json!({"type": "plain_text", "name": "APP_HOST", "text": "p99.example.com"})]
    );
    let attached = first
        .iter()
        .position(|r| {
            r.is("PUT", "/cf/accounts/acc1/workers/domains")
                && r.json()["hostname"] == "p99.example.com"
        })
        .expect("the page's address got no Custom Domain");
    assert_eq!(first[attached].json()["service"], "p99");
    assert!(
        first.iter().position(|r| r.is("PUT", UPLOAD)).unwrap() < attached,
        "the Custom Domain was attached before the Worker that serves it"
    );
    {
        let held = cf.lock().unwrap();
        assert_eq!(held.binding("APP_HOST")["text"], "p99.example.com");
        assert_eq!(
            held.domains,
            [("p99.example.com".to_owned(), "p99".to_owned())]
        );
        assert_eq!(
            held.routes
                .iter()
                .filter(|(p, w)| p == "example.com/_p99/*" && w == "p99")
                .count(),
            1,
            "{:?}",
            held.routes
        );
    }

    let n = first.len();
    let again = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
    again.ok();
    assert_eq!(again.json()["app"], "https://p99.example.com/");
    assert!(
        !since(&h, n)
            .iter()
            .any(|r| r.is("POST", "/cf/zones/z1/workers/routes")
                || r.is("PUT", "/cf/accounts/acc1/workers/domains")),
        "a second deploy added a route or a Custom Domain again"
    );
    never_shows(&[&out, &again], &[HOOK]);
}

#[test]
fn us_deploy_001_a_space_whose_page_sits_on_one_of_its_sites_serves_it_under_p99_and_leaves_the_site_alone()
 {
    let (h, cf) = with("us-deploy-app-site", current(), |base| {
        space_config(base).replace(
            "database_id = \"db1\"\n",
            "database_id = \"db1\"\napp = \"Example.com\"\n",
        )
    });
    let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert_eq!(out.json()["app"], "https://example.com/_p99");
    let first = cf_calls(&h);
    let sent = metadata(&uploads_in(&first)[0].text());
    let app_host: Vec<&Value> = sent["bindings"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|b| b["name"] == "APP_HOST")
        .collect();
    assert_eq!(
        app_host,
        [&json!({"type": "plain_text", "name": "APP_HOST", "text": "example.com/_p99"})]
    );
    assert!(
        !first
            .iter()
            .any(|r| r.method == "POST" && r.path.ends_with("/subdomain")),
        "a space with its page on a site turned on workers.dev"
    );
    let held = cf.lock().unwrap();
    let mut ours: Vec<&str> = held
        .routes
        .iter()
        .filter(|(_, w)| w == "p99")
        .map(|(p, _)| p.as_str())
        .collect();
    ours.sort();
    assert_eq!(ours, SITE_ROUTES);
}

const SITE_ROUTES: [&str; 4] = [
    "example.com/.well-known/oauth-authorization-server/_p99*",
    "example.com/.well-known/oauth-protected-resource/_p99*",
    "example.com/_p99",
    "example.com/_p99/*",
];

#[test]
fn us_deploy_001_a_page_on_a_site_gets_the_connectors_two_routes_once_and_they_go_with_the_site() {
    let (h, cf) = paged("us-deploy-connector", current(), "example.com");
    let out = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    for route in &SITE_ROUTES[..2] {
        assert!(
            all(&out).contains(&format!("added the route {route} → p99")),
            "{}",
            all(&out)
        );
    }
    let n = cf_calls(&h).len();
    h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]).ok();
    assert!(
        !since(&h, n)
            .iter()
            .any(|r| r.is("POST", "/cf/zones/z1/workers/routes")),
        "a second deploy added a route again"
    );
    assert_eq!(ours(&cf), SITE_ROUTES);

    let mut cloud = current();
    cloud
        .routes
        .push((SITE_ROUTES[1].to_owned(), "shop-www".into()));
    let (h, _cf) = paged("us-deploy-connector-taken", cloud, "example.com");
    let out = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(
        all(&out).contains(&format!(
            "the route {} already runs the Worker shop-www",
            SITE_ROUTES[1]
        )),
        "{}",
        all(&out)
    );
    assert!(
        !cf_calls(&h).iter().any(|r| r.is("PUT", UPLOAD)),
        "nothing is uploaded when a route is taken"
    );

    let mut cloud = current();
    for path in ["oauth-authorization-server", "oauth-protected-resource"] {
        cloud.routes.push((
            format!("shop.example.com/.well-known/{path}/_p99*"),
            "p99".into(),
        ));
    }
    let (h, cf) = paged("us-deploy-connector-left", cloud, "example.com");
    h.p99_env(&["deploy", "--remove-unused"], &[("P99_TOKEN", TOKEN)])
        .ok();
    assert_eq!(ours(&cf), SITE_ROUTES);
}

fn paged(story: &str, cloud: Cloud, app: &str) -> (crate::home::Home, super::cloudflare::Shared) {
    with(story, cloud, |base| {
        space_config(base).replace(
            "database_id = \"db1\"\n",
            &format!("database_id = \"db1\"\napp = \"{app}\"\n"),
        )
    })
}

fn ours(cf: &super::cloudflare::Shared) -> Vec<String> {
    let mut found: Vec<String> = cf
        .lock()
        .unwrap()
        .routes
        .iter()
        .filter(|(_, w)| w == "p99")
        .map(|(p, _)| p.clone())
        .collect();
    found.sort();
    found
}

#[test]
fn us_deploy_001_a_page_on_a_host_with_nothing_behind_it_takes_the_whole_host_and_reads_both_addresses_back()
 {
    let mut cloud = current();
    cloud.dns = vec![json!({"type": "AAAA", "content": "100::", "proxied": true})];
    let (h, cf) = paged("us-deploy-originless", cloud, "example.com");
    let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    let mut whole = SITE_ROUTES.to_vec();
    whole.push("example.com/*");
    whole.sort();
    assert_eq!(ours(&cf), whole);
    assert_eq!(
        out.json()["boards"],
        json!([
            {"url": "https://example.com/_p99", "ok": true, "status": 200},
            {"url": "https://example.com/", "ok": true, "status": 200},
        ])
    );
    let first = cf_calls(&h);
    let routed = first
        .iter()
        .position(|r| {
            r.is("POST", "/cf/zones/z1/workers/routes") && r.json()["pattern"] == "example.com/*"
        })
        .unwrap();
    assert!(first.iter().position(|r| r.is("PUT", UPLOAD)).unwrap() < routed);

    let n = first.len();
    h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]).ok();
    assert!(
        !since(&h, n)
            .iter()
            .any(|r| r.is("POST", "/cf/zones/z1/workers/routes")),
        "a second deploy added a route again"
    );

    let mut cloud = current();
    cloud.dns = vec![json!({"type": "A", "content": "203.0.113.5", "proxied": true})];
    let (h, cf) = paged("us-deploy-real-origin", cloud, "example.com");
    let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    assert_eq!(ours(&cf), SITE_ROUTES);
    assert_eq!(
        out.json()["boards"],
        json!([
            {"url": "https://example.com/_p99", "ok": true, "status": 200},
            {"url": "https://example.com/", "ok": true, "status": 200},
        ])
    );
}

#[test]
fn us_deploy_001_a_board_that_answers_522_after_the_upload_fails_the_deploy() {
    for (n, app, path, url) in [
        (
            0,
            "p99.example.com",
            "/health/p99.example.com/",
            "https://p99.example.com/",
        ),
        (
            1,
            "example.com",
            "/health/example.com/",
            "https://example.com/",
        ),
    ] {
        let mut cloud = current();
        cloud.dns = vec![json!({"type": "AAAA", "content": "100::", "proxied": true})];
        cloud.down = Some((path, 522));
        let (h, _cf) = paged(&format!("us-deploy-522-{n}"), cloud, app);
        let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
        assert_eq!(out.code, Some(1), "{}", all(&out));
        let report = out.json();
        assert_eq!(report["ok"], false);
        assert_eq!(
            report["error"],
            format!("the board at {url} answers HTTP 522, not 200")
        );
        assert!(
            report["boards"]
                .as_array()
                .unwrap()
                .contains(&json!({"url": url, "ok": false, "status": 522})),
            "{report}"
        );
        never_shows(&[&out], &[HOOK]);
    }
}

#[test]
fn us_deploy_001_a_page_host_whose_dns_records_cant_be_read_stops_the_deploy_naming_the_space() {
    let mut refused = current();
    refused.denied = vec!["/dns_records"];
    let mut failing = current();
    failing.broken = Some(("GET", "/dns_records"));
    for (story, cloud, said, hint) in [
        (
            "us-deploy-dns-refused",
            refused,
            "Cloudflare /zones/z1/dns_records: Authentication error (10000)",
            true,
        ),
        (
            "us-deploy-dns-502",
            failing,
            "Cloudflare /zones/z1/dns_records: HTTP 502",
            false,
        ),
    ] {
        let (h, cf) = paged(story, cloud, "example.com");
        let why =
            "couldn't read the DNS records of example.com, so the space main is not deployed: ";
        let out = refuses_and_changes_nothing(&h, &cf, &["deploy"], why);
        assert!(out.stderr.contains(said), "{}", out.stderr);
        assert_eq!(
            out.stderr
                .contains("give the token Zone › DNS: Read on the zone example.com"),
            hint,
            "{}",
            out.stderr
        );

        let again = h.p99(&["deploy", "--json"]);
        assert_eq!(again.code, Some(1), "{}", all(&again));
        let report = again.json();
        assert_eq!(report["ok"], false);
        let error = report["error"].as_str().unwrap();
        assert!(error.contains(why) && error.contains(said), "{error}");
        assert!(uploads_in(&cf_calls(&h)).is_empty());
        assert!(h.stub.under("GET", "/health/").is_empty());
        never_shows(&[&out, &again], &[HOOK]);
    }
}

#[test]
fn us_deploy_001_a_bare_host_that_answers_522_fails_the_deploy_when_only_p99_is_routed_there() {
    let server = json!({"type": "A", "content": "203.0.113.5", "proxied": true});
    let placeholder = json!({"type": "AAAA", "content": "100::", "proxied": true});
    for (story, dns, held) in [
        ("us-deploy-bare-522-server", vec![server], false),
        ("us-deploy-bare-522-no-record", Vec::new(), false),
        ("us-deploy-bare-522-held", vec![placeholder], true),
    ] {
        let mut cloud = current();
        cloud.dns = dns;
        if held {
            cloud
                .routes
                .push(("example.com/*".into(), "shop-www".into()));
        }
        cloud.down = Some(("/health/example.com/", 522));
        let (h, cf) = paged(story, cloud, "example.com");
        let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
        assert_eq!(out.code, Some(1), "{story}: {}", all(&out));
        assert_eq!(ours(&cf), SITE_ROUTES);
        let report = out.json();
        assert_eq!(report["ok"], false);
        assert_eq!(
            report["error"],
            "the bare host https://example.com/ answers HTTP 522"
        );
        assert_eq!(
            report["boards"],
            json!([
                {"url": "https://example.com/_p99", "ok": true, "status": 200},
                {"url": "https://example.com/", "ok": false, "status": 522},
            ])
        );
        never_shows(&[&out], &[HOOK]);
    }
}

#[test]
fn us_deploy_001_a_sites_own_answer_at_its_bare_host_passes_the_deploy() {
    for status in [301, 401, 404] {
        let mut cloud = current();
        cloud.dns = vec![json!({"type": "A", "content": "203.0.113.5", "proxied": true})];
        cloud.down = Some(("/health/example.com/", status));
        let (h, _cf) = paged(&format!("us-deploy-site-{status}"), cloud, "example.com");
        let out = h.p99_env(&["deploy", "--json"], &[("P99_TOKEN", TOKEN)]);
        out.ok();
        assert_eq!(
            out.json()["boards"][1],
            json!({"url": "https://example.com/", "ok": true, "status": status})
        );
    }
}

#[test]
fn us_deploy_001_a_space_that_drops_its_own_address_moves_to_workers_dev_and_its_old_routes_go_only_when_asked()
 {
    let mut cloud = current();
    cloud.routes = vec![
        ("p99.example.com/*".into(), "p99".into()),
        ("example.com/_p99/*".into(), "p99".into()),
        ("shop.example.com/_p99/*".into(), "p99".into()),
        ("blog.example.com/*".into(), "blog".into()),
        ("*.example.com/_p99/*".into(), "p99".into()),
    ];
    cloud.dns = vec![
        json!({"id": "rec-p99", "type": "AAAA", "name": "p99.example.com", "content": "100::", "proxied": true}),
    ];
    cloud.rows = vec![(
        "SELECT host FROM hosts",
        json!([{"host": "example.com"}, {"host": "shop.example.com"}]),
    )];
    cloud.domains = vec![
        ("old.example.com".into(), "p99".into()),
        ("www.example.com".into(), "site".into()),
    ];
    let (h, cf) = with("us-deploy-drop-app", cloud, space_config);
    let listed = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    listed.ok();
    let told = all(&listed);
    assert!(
        told.contains("the space's address is now https://p99.example.workers.dev/_p99"),
        "{told}"
    );
    assert!(
        told.contains("the route p99.example.com/* serves p99.example.com, which the space no longer uses: left as it is; p99 deploy --remove-unused removes it"),
        "{told}"
    );
    assert!(
        told.contains("the Custom Domain old.example.com leads to this space"),
        "{told}"
    );
    assert!(
        !cf_calls(&h)
            .iter()
            .any(|r| r.method == "DELETE" && !r.path.contains("/secrets/")),
        "a plain deploy removed something"
    );
    assert_eq!(cf.lock().unwrap().routes.len(), 5);
    assert_eq!(cf.lock().unwrap().dns.len(), 1);
    let out = h.p99_env(&["deploy", "--remove-unused"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    let said = all(&out);
    assert!(
        said.contains("removed the route p99.example.com/*"),
        "{said}"
    );
    assert!(
        said.contains("removed the Custom Domain old.example.com"),
        "{said}"
    );
    {
        let held = cf.lock().unwrap();
        let patterns: Vec<&str> = held.routes.iter().map(|(p, _)| p.as_str()).collect();
        assert_eq!(
            patterns,
            [
                "example.com/_p99/*",
                "shop.example.com/_p99/*",
                "blog.example.com/*",
                "*.example.com/_p99/*"
            ],
            "only the dropped address's route goes; sites, wildcards and other Workers stay"
        );
        assert!(
            held.dns.is_empty(),
            "the placeholder that only led to P99 goes"
        );
        assert_eq!(
            held.domains,
            [("www.example.com".to_owned(), "site".to_owned())]
        );
    }
    let config = h.config();
    assert!(
        config.contains("url = \"https://p99.example.workers.dev/_p99\""),
        "{config}"
    );
    let n = cf_calls(&h).len();
    let again = h.p99_env(&["deploy", "--remove-unused"], &[("P99_TOKEN", TOKEN)]);
    again.ok();
    assert!(
        !since(&h, n)
            .iter()
            .any(|r| r.method == "DELETE" && !r.path.contains("/secrets/")),
        "a second deploy removes nothing more"
    );
    never_shows(&[&listed, &out, &again], &[HOOK]);
}

#[test]
fn us_deploy_001_a_purged_space_without_a_hosts_table_still_lists_its_unused_routes() {
    let mut cloud = current();
    cloud.routes = vec![("p99.example.com/*".into(), "p99".into())];
    cloud.dns = vec![
        json!({"id": "rec-p99", "type": "AAAA", "name": "p99.example.com", "content": "100::", "proxied": true}),
    ];
    cloud.rows = vec![(
        "SELECT host FROM hosts",
        json!({"d1_error": "no such table: hosts: SQLITE_ERROR"}),
    )];
    let (h, cf) = with("us-deploy-purged", cloud, space_config);
    let out = h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN)]);
    out.ok();
    let told = all(&out);
    assert!(!told.contains("couldn't be read"), "{told}");
    assert!(
        told.contains("the route p99.example.com/* serves p99.example.com, which the space no longer uses: left as it is; p99 deploy --remove-unused removes it"),
        "{told}"
    );
    assert!(
        cf.lock()
            .unwrap()
            .routes
            .iter()
            .any(|(p, _)| p == "p99.example.com/*")
    );
}

#[test]
fn us_push_002_deploy_hands_the_worker_the_apple_push_key_and_refuses_half_of_it() {
    const P8: &str =
        "-----BEGIN PRIVATE KEY-----\nnot-a-real-key-fixture\n-----END PRIVATE KEY-----";
    let (h, cf) = with("us-push-002-deploy", current(), |base| {
        space_config(base).replace(
            "\n[hosts.",
            "apns_kid = \"ABC123DEFG\"\napns_team = \"TEAM123456\"\napns_key = { env = \"P99_APNS_FIXTURE\" }\n\n[hosts.",
        )
    });
    let out = h.p99_env(
        &["deploy"],
        &[("P99_TOKEN", TOKEN), ("P99_APNS_FIXTURE", P8)],
    );
    out.ok();
    assert!(
        all(&out).contains(
            "secrets APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID: push to Apple devices is on"
        ),
        "{}",
        all(&out)
    );
    assert!(!all(&out).contains("not-a-real-key-fixture"));
    let state = cf.lock().unwrap();
    assert_eq!(state.secret("APNS_KEY").as_deref(), Some(P8));
    assert_eq!(state.secret("APNS_KEY_ID").as_deref(), Some("ABC123DEFG"));
    assert_eq!(state.secret("APNS_TEAM_ID").as_deref(), Some("TEAM123456"));
    drop(state);
    h.write(&h.config().replace("apns_team = \"TEAM123456\"\n", ""));
    h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN), ("P99_APNS_FIXTURE", P8)])
        .refused("push to Apple devices needs apns_key, apns_kid and apns_team together in the space's config; set all three or none");
}

#[test]
fn us_push_003_deploy_hands_the_worker_the_firebase_key_and_refuses_a_file_that_is_not_one() {
    const PEM: &str =
        "-----BEGIN PRIVATE KEY-----\nnot-a-real-key-fixture\n-----END PRIVATE KEY-----";
    let json = serde_json::json!({
        "type": "service_account",
        "project_id": "p99-example",
        "private_key_id": "0123456789abcdef",
        "private_key": PEM,
        "client_email": "push@p99-example.iam.gserviceaccount.com",
        "token_uri": "https://oauth2.googleapis.com/token"
    })
    .to_string();
    let (h, cf) = with("us-push-003-deploy", current(), |base| {
        space_config(base).replace(
            "\n[hosts.",
            "fcm_key = { env = \"P99_FCM_FIXTURE\" }\n\n[hosts.",
        )
    });
    let out = h.p99_env(
        &["deploy"],
        &[("P99_TOKEN", TOKEN), ("P99_FCM_FIXTURE", json.as_str())],
    );
    out.ok();
    assert!(
        all(&out).contains(
            "secrets FCM_KEY, FCM_PROJECT_ID and FCM_CLIENT_EMAIL: push to Android devices is on, through Firebase project p99-example"
        ),
        "{}",
        all(&out)
    );
    assert!(!all(&out).contains("not-a-real-key-fixture"));
    assert!(!all(&out).contains("APNS_KEY"));
    let state = cf.lock().unwrap();
    assert_eq!(state.secret("FCM_KEY").as_deref(), Some(PEM));
    assert_eq!(
        state.secret("FCM_PROJECT_ID").as_deref(),
        Some("p99-example")
    );
    assert_eq!(
        state.secret("FCM_CLIENT_EMAIL").as_deref(),
        Some("push@p99-example.iam.gserviceaccount.com")
    );
    assert_eq!(state.secret("APNS_KEY"), None);
    drop(state);
    let wrong = json.replace("service_account", "authorized_user");
    h.p99_env(&["deploy"], &[("P99_TOKEN", TOKEN), ("P99_FCM_FIXTURE", wrong.as_str())])
        .refused("fcm_key must give the service account's JSON key from the Firebase console (Project settings > Service accounts > Generate new private key)");
}

#[test]
fn us_push_004_the_deploy_that_holds_the_profile_store_hands_it_the_push_keys() {
    const P8: &str =
        "-----BEGIN PRIVATE KEY-----\nnot-a-real-key-fixture\n-----END PRIVATE KEY-----";
    let firebase = serde_json::json!({
        "type": "service_account",
        "project_id": "p99-example",
        "private_key_id": "0123456789abcdef",
        "private_key": P8,
        "client_email": "push@p99-example.iam.gserviceaccount.com",
        "token_uri": "https://oauth2.googleapis.com/token"
    })
    .to_string();
    let store = || {
        let mut cloud = current();
        cloud.rows = vec![(
            "SELECT value FROM settings WHERE key = 'sign_public'",
            json!([{ "value": "public-half" }]),
        )];
        cloud
    };
    let (h, _cf) = with("us-push-004-store", store(), |base| {
        space_config(base).replace(
            "\n[hosts.",
            "apns_kid = \"ABC123DEFG\"\napns_team = \"TEAM123456\"\napns_key = { env = \"P99_APNS_FIXTURE\" }\nfcm_key = { env = \"P99_FCM_FIXTURE\" }\n\n[hosts.",
        )
    });
    let out = h.p99_env(
        &["deploy"],
        &[
            ("P99_TOKEN", TOKEN),
            ("P99_APNS_FIXTURE", P8),
            ("P99_FCM_FIXTURE", firebase.as_str()),
            ("P99_PROFILES", "profiles.example.com"),
        ],
    );
    out.ok();
    let told = all(&out);
    for line in [
        "the profile store forwards the banners of the spaces that linked themselves: secrets APNS_KEY, APNS_KEY_ID and APNS_TEAM_ID: push to Apple devices is on",
        "the profile store forwards the banners of the spaces that linked themselves: secrets FCM_KEY, FCM_PROJECT_ID and FCM_CLIENT_EMAIL: push to Android devices is on, through Firebase project p99-example",
    ] {
        assert!(told.contains(line), "{told}");
    }
    assert!(!told.contains("not-a-real-key-fixture"));
    let put = |worker: &str| -> Vec<String> {
        cf_calls(&h)
            .iter()
            .filter(|r| {
                r.method == "PUT"
                    && r.path
                        .ends_with(&format!("/workers/scripts/{worker}/secrets"))
            })
            .map(|r| r.json()["name"].as_str().unwrap_or_default().to_owned())
            .filter(|n| n.starts_with("APNS_") || n.starts_with("FCM_"))
            .collect()
    };
    let names = [
        "APNS_KEY",
        "APNS_KEY_ID",
        "APNS_TEAM_ID",
        "FCM_KEY",
        "FCM_PROJECT_ID",
        "FCM_CLIENT_EMAIL",
    ];
    assert_eq!(put("p99"), names);
    assert_eq!(put("p99-profiles"), names);
    let upload = cf_calls(&h)
        .into_iter()
        .find(|r| r.method == "PUT" && r.path.ends_with("/workers/scripts/p99-profiles"))
        .expect("the profile store was not uploaded");
    let body = String::from_utf8_lossy(&upload.body).into_owned();
    for module in [
        "link-push.js",
        "apns.js",
        "fcm.js",
        "connector-door.js",
        "connector-spaces.js",
        "web/connect.js",
        "web/connect.css",
    ] {
        assert!(
            body.contains(&format!("\"{module}\"")),
            "{module} is not uploaded"
        );
    }
    let metadata: serde_json::Value = body
        .lines()
        .find(|line| line.starts_with('{') && line.contains("main_module"))
        .and_then(|line| serde_json::from_str(line).ok())
        .expect("the upload has no metadata");
    assert!(
        metadata["bindings"]
            .as_array()
            .unwrap()
            .contains(&super::cloudflare::rate("1003")),
        "the shared board counts the connector's calls with the space's own counter"
    );

    let (h, _cf) = spaced("us-push-004-none", store());
    let out = h.p99_env(
        &["deploy"],
        &[
            ("P99_TOKEN", TOKEN),
            ("P99_PROFILES", "profiles.example.com"),
        ],
    );
    out.ok();
    assert!(
        all(&out).contains("the profile store holds no push key, so it forwards no banners for the spaces that linked themselves: set apns_key, apns_kid and apns_team, or fcm_key, under this space in the config and deploy again"),
        "{}",
        all(&out)
    );
    assert!(cf_calls(&h).iter().all(|r| {
        !r.json()["name"]
            .as_str()
            .unwrap_or_default()
            .starts_with("APNS_")
    }));
}

const HINT: &str = "  --  this space is not on the shared sign-in https://p99.pitomd.com; p99 spaces link main lists it there for the people it invites";

fn door_calls(h: &crate::home::Home) -> usize {
    h.stub
        .seen()
        .iter()
        .filter(|r| r.path.contains("/id/link/") || r.path.ends_with("/link/sync"))
        .count()
}

fn linked() -> Cloud {
    let mut cloud = current();
    cloud
        .secrets
        .push(("LINK_KEY".into(), "link-key-Us5Tn1".into()));
    cloud.bindings.extend([
        json!({"type": "plain_text", "name": "PROFILES_LINK", "text": "self"}),
        json!({"type": "plain_text", "name": "HANDLE", "text": "acme-2"}),
    ]);
    cloud
}

#[test]
fn us_deploy_002_a_space_set_up_before_the_shared_sign_in_is_not_linked_and_is_told_how() {
    let (h, cf) = spaced("us-deploy-002-unlinked", current());
    let out = h.p99(&["deploy"]);
    out.ok();
    assert_eq!(door_calls(&h), 0, "deploy called the shared sign-in");
    assert_eq!(out.stdout.matches("p99 spaces link").count(), 1);
    assert!(out.stdout.lines().any(|l| l == HINT), "{}", out.stdout);
    let main = h.toml()["spaces"]["main"].clone();
    assert!(main.get("link").is_none() && main.get("handle").is_none());
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.text("PROFILES_LINK"), None);
        assert!(state.secret("LINK_KEY").is_none());
        assert_eq!(state.text("HANDLE").as_deref(), Some("main"));
    }

    for (door, wish) in [(Some("none"), ""), (None, "link = \"none\"\n")] {
        let (h, _cf) = with("us-deploy-002-quiet", current(), |base| {
            space_config(base).replace("[hosts.", &format!("{wish}\n[hosts."))
        });
        let envs: Vec<(&str, &str)> = door.map(|d| ("P99_DOOR", d)).into_iter().collect();
        let out = h.p99_env(&["deploy"], &envs);
        out.ok();
        assert!(!all(&out).contains("p99 spaces link"), "{}", all(&out));
        assert_eq!(door_calls(&h), 0);
    }
}

#[test]
fn us_deploy_002_a_self_linked_worker_keeps_its_link_and_the_config_learns_its_handle() {
    let (h, cf) = spaced("us-deploy-002-adopts", linked());
    assert!(!h.config().contains("handle"));
    let out = h.p99(&["deploy"]);
    out.ok();
    assert_eq!(door_calls(&h), 0, "deploy called the shared sign-in");
    assert!(
        !cf_calls(&h)
            .iter()
            .any(|r| r.method == "PUT" && r.path.ends_with("/secrets")),
        "deploy put a secret"
    );
    let uploads = uploads_in(&cf_calls(&h));
    assert_eq!(uploads.len(), 1);
    let sent = metadata(&uploads[0].text());
    let bound = |name: &str| {
        sent["bindings"]
            .as_array()
            .unwrap()
            .iter()
            .find(|b| b["name"] == name)
            .map(|b| b["text"].clone())
    };
    assert_eq!(bound("PROFILES_LINK"), Some(json!("self")));
    assert_eq!(bound("HANDLE"), Some(json!("acme-2")));
    assert_eq!(bound("SPACE"), Some(json!("main")));
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.secret("LINK_KEY").as_deref(), Some("link-key-Us5Tn1"));
        assert_eq!(state.text("PROFILES_LINK").as_deref(), Some("self"));
        assert_eq!(state.text("HANDLE").as_deref(), Some("acme-2"));
    }
    let config = h.toml();
    assert_eq!(config["spaces"]["main"]["handle"].as_str(), Some("acme-2"));
    assert_eq!(config["spaces"]["main"]["link"].as_str(), Some("self"));
    assert!(
        out.stdout
            .contains("  ok  the space stays on the shared sign-in as acme-2"),
        "{}",
        out.stdout
    );
    assert!(!out.stdout.contains("p99 spaces link"), "{}", out.stdout);
    never_shows(&[&out], &["link-key-Us5Tn1"]);

    let text = h.config();
    h.p99(&["deploy"]).ok();
    assert_eq!(h.config(), text);
    assert_eq!(door_calls(&h), 0);
}

#[test]
fn us_deploy_002_a_worker_whose_link_key_is_gone_is_recorded_as_off_the_shared_sign_in() {
    let mut cloud = linked();
    cloud.secrets.retain(|(name, _)| name != "LINK_KEY");
    let (h, cf) = with("us-deploy-002-gone", cloud, |base| {
        space_config(base).replace("[hosts.", "handle = \"acme-2\"\nlink = \"self\"\n\n[hosts.")
    });
    let out = h.p99(&["deploy"]);
    out.ok();
    assert_eq!(door_calls(&h), 0, "deploy called the shared sign-in");
    let config = h.toml();
    assert_eq!(config["spaces"]["main"]["link"].as_str(), Some("none"));
    assert_eq!(config["spaces"]["main"]["handle"].as_str(), Some("acme-2"));
    assert!(
        out.stdout.contains(
            "  --  the space is no longer on the shared sign-in: its link key is gone; p99 spaces link main lists it again"
        ),
        "{}",
        out.stdout
    );
    let state = cf.lock().unwrap();
    assert_eq!(state.text("PROFILES_LINK"), None);
    assert!(state.secret("LINK_KEY").is_none());
}

fn refused_before_any_write(h: &crate::home::Home, cf: &super::cloudflare::Shared, why: &str) {
    let (before, config) = (cf.lock().unwrap().state(), h.config());
    let out = h.p99_env(&["deploy"], &[("P99_PROFILES", "profiles.example.com")]);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    assert!(out.stderr.contains(why), "{}", out.stderr);
    let calls = cf_calls(h);
    assert!(writes_in(&calls).is_empty(), "{:?}", writes_in(&calls));
    assert!(uploads_in(&calls).is_empty());
    assert_eq!(door_calls(h), 0);
    assert_eq!(cf.lock().unwrap().state(), before);
    assert_eq!(h.config(), config);
}

#[test]
fn us_deploy_003_the_stores_token_never_links_a_name_a_self_linked_space_holds_or_held() {
    for (name, handle, row) in [
        ("us-deploy-003-slug", "", "main"),
        ("us-deploy-003-handle", "handle = \"acme\"\n", "acme"),
    ] {
        let mut cloud = current();
        cloud.databases.push(("dbp".into(), "p99-profiles".into()));
        cloud.rows = vec![(
            "FROM links WHERE handle IN (?1, ?2) UNION SELECT handle FROM link_gone",
            json!([{ "handle": row }]),
        )];
        let (h, cf) = with(name, cloud, |base| {
            space_config(base).replace("[hosts.", &format!("{handle}\n[hosts."))
        });
        refused_before_any_write(
            &h,
            &cf,
            &format!(
                "the shared sign-in already knows {row} as a space that linked itself, so main cannot be linked under it with the profile store's token; set handle = \"<another name>\" under [spaces.main] in the config and deploy again"
            ),
        );
        let asked = sqls(&h)
            .into_iter()
            .find(|(sql, _)| sql.contains("FROM links"))
            .expect("the store was not asked");
        assert_eq!(
            asked.1,
            json!(["main", if handle.is_empty() { "main" } else { "acme" }])
        );
    }
}

#[test]
fn us_deploy_003_a_self_linked_space_is_not_linked_a_second_time_with_the_stores_token() {
    let (h, cf) = spaced("us-deploy-003-self", linked());
    refused_before_any_write(
        &h,
        &cf,
        "the space main linked itself to the shared sign-in as acme-2, and P99_PROFILES would link it a second time with the profile store's token; unlink it first with p99 spaces unlink main, or deploy without P99_PROFILES",
    );
}

fn store() -> Cloud {
    let mut cloud = current();
    cloud.rows = vec![(
        "SELECT value FROM settings WHERE key = 'sign_public'",
        json!([{ "value": "public-half" }]),
    )];
    cloud
}

pub(crate) fn deploy_json(name: &str, how: &str) -> Value {
    let (cloud, envs): (Cloud, Vec<(&str, &str)>) = match how {
        "self" => (linked(), vec![]),
        "token" => (
            store(),
            vec![
                ("P99_TOKEN", TOKEN),
                ("P99_PROFILES", "profiles.example.com"),
            ],
        ),
        _ => (current(), vec![]),
    };
    let (h, _cf) = spaced(name, cloud);
    h.p99_env(&["deploy", "--json"], &envs).ok().json()
}

#[test]
fn us_deploy_004_deploy_json_says_how_the_space_stands_on_the_shared_sign_in() {
    const DOOR: &str = "https://p99.pitomd.com";
    assert_eq!(
        deploy_json("us-deploy-004-self", "self")["shared_sign_in"],
        json!({ "linked": true, "handle": "acme-2", "door": DOOR, "how": "self" })
    );
    assert_eq!(
        deploy_json("us-deploy-004-token", "token")["shared_sign_in"],
        json!({ "linked": true, "handle": "main", "door": DOOR, "how": "token" })
    );
    assert_eq!(
        deploy_json("us-deploy-004-none", "none")["shared_sign_in"],
        json!({ "linked": false, "handle": null, "door": null, "how": "none" })
    );

    let mut held = current();
    held.secrets
        .push(("PROFILES_KEY".into(), "store-key-Us4Rd7".into()));
    held.bindings
        .push(json!({"type": "plain_text", "name": "DOOR", "text": "https://door.example.com/"}));
    let (h, _cf) = with("us-deploy-004-held", held, |base| {
        space_config(base).replace("[hosts.", "handle = \"acme\"\n\n[hosts.")
    });
    assert_eq!(
        h.p99(&["deploy", "--json"]).ok().json()["shared_sign_in"],
        json!({ "linked": true, "handle": "acme", "door": "https://door.example.com", "how": "token" })
    );

    let mut gone = linked();
    gone.secrets.retain(|(name, _)| name != "LINK_KEY");
    let (h, _cf) = spaced("us-deploy-004-stale", gone);
    assert_eq!(
        h.p99(&["deploy", "--json"]).ok().json()["shared_sign_in"],
        json!({ "linked": false, "handle": null, "door": null, "how": "none" })
    );
}

#[test]
fn us_deploy_003_a_handle_another_space_holds_on_the_store_is_refused_in_one_sentence() {
    let mut cloud = store();
    cloud.errors = vec![(
        "INSERT INTO door_spaces",
        "UNIQUE constraint failed: door_spaces.handle: SQLITE_CONSTRAINT",
    )];
    let (h, cf) = with("us-deploy-003-clash", cloud, |base| {
        space_config(base).replace("[hosts.", "handle = \"acme\"\n\n[hosts.")
    });
    let envs = [
        ("P99_TOKEN", TOKEN),
        ("P99_PROFILES", "profiles.example.com"),
    ];
    let why = "the handle acme is already another space's on the shared sign-in; set handle = \"<another name>\" under [spaces.main] in the config and deploy again";
    let out = h.p99_env(&["deploy"], &envs);
    out.refused(why);
    assert!(
        !out.stderr.contains("UNIQUE constraint"),
        "the database's own words were shown: {}",
        out.stderr
    );
    {
        let state = cf.lock().unwrap();
        assert!(state.secret("PROFILES_KEY").is_none());
        assert!(state.secret("PROFILES_URL").is_none());
    }
    let out = h.p99_env(&["deploy", "--json"], &envs);
    assert_eq!(out.code, Some(1), "{}", all(&out));
    let said = out.json();
    assert_eq!(said["ok"], false);
    assert_eq!(said["error"], why);
    assert_eq!(
        said["shared_sign_in"],
        json!({ "linked": false, "handle": null, "door": null, "how": "none" })
    );
    never_shows(&[&out], &[]);
}

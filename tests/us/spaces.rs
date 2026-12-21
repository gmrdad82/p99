use serde_json::json;

use crate::fake;
use crate::home::{self, Home};
use crate::stub::{KEY, Reply, Stub};

fn two_spaces(name: &str) -> (Home, Stub) {
    let work = Stub::new(fake::any);
    let main = Stub::new(fake::any);
    let text = format!(
        "{}\n[spaces.work]\nname = \"Client Co\"\naccount_id = \"acc2\"\ntoken = \"cf-token-work\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n\n[spaces.work.projects]\nPortal = [\"work.example.org\"]\n\n[hosts.\"work.example.org\"]\nspace = \"work\"\n",
        home::config(&main.base),
        work.base
    );
    (Home::with_config(name, main, &text), work)
}

#[test]
fn us_spaces_001_p99_spaces_lists_each_space_and_space_sends_a_command_to_that_one_alone() {
    let (h, work) = two_spaces("us-spaces-two");

    let listed = h.p99(&["spaces", "--json"]);
    listed.ok();
    let answer = listed.json();
    let spaces = answer["spaces"].as_array().unwrap();
    assert_eq!(spaces.len(), 2, "{answer}");
    let main = spaces.iter().find(|s| s["slug"] == "main").unwrap();
    let client = spaces.iter().find(|s| s["slug"] == "work").unwrap();
    assert_eq!(main["name"], "Acme Co");
    assert_eq!(main["url"], h.stub.worker());
    assert_eq!(main["default"], true);
    assert_eq!(client["name"], "Client Co");
    assert_eq!(client["url"], work.worker());
    assert_eq!(client["default"], false);
    assert_eq!(client["projects"], json!([{"name": "Portal"}]));

    let text = h.p99(&["spaces"]);
    text.ok();
    let row = text
        .lines()
        .into_iter()
        .find(|l| l.starts_with("work "))
        .unwrap_or_else(|| panic!("no row for work:\n{}", text.stdout));
    assert!(
        row.contains("Client Co") && row.contains(&work.worker()) && row.contains("Portal"),
        "{row}"
    );
    assert!(h.stub.seen().is_empty() && work.seen().is_empty());

    h.p99(&["projects", "--space", "work", "--json"]).ok();
    assert_eq!(work.calls("GET", "/_p99/v1/space").len(), 1);
    assert!(work.seen().iter().all(|r| r.signed));
    assert!(h.stub.seen().is_empty(), "the default space was called");
    let heard = work.seen().len();

    h.p99(&["projects", "--json"]).ok();
    assert_eq!(h.stub.calls("GET", "/_p99/v1/space").len(), 1);
    assert_eq!(work.seen().len(), heard, "the other space was called");
}

const LEGACY: &str = r#"default_account = "main"

[me]
name = "Ada Lovelace"
email = "ada@example.com"

[accounts.main]
account_id = "acc1"
token = "cf-token"
key = "test-secret"
url = "BASE/_p99"

[hosts."shop.example.com"]
account = "main"
"#;

#[test]
fn us_spaces_001_an_old_accounts_config_is_refused_and_names_each_new_key() {
    let stub = Stub::new(fake::any);
    let text = LEGACY.replace("BASE", &stub.base);
    let h = Home::with_config("us-spaces-legacy", stub, &text);

    let out = h.p99(&["spaces"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    for line in [
        "default_account is now default_space",
        "[accounts.main] is now [spaces.main]",
        "account = under [hosts.shop.example.com] is now space =",
    ] {
        assert!(out.stderr.contains(line), "{}", out.stderr);
    }
    assert!(out.stdout.is_empty(), "{}", out.stdout);
    assert_eq!(h.config(), text);
}

#[test]
fn us_spaces_001_the_account_flag_is_gone() {
    let (h, _work) = two_spaces("us-spaces-no-account-flag");

    let out = h.p99(&["spaces", "--account", "main"]);
    assert_eq!(out.code, Some(2), "{}", out.stderr);
    assert!(out.stderr.contains("--account"), "{}", out.stderr);
}

#[test]
fn us_spaces_001_an_unknown_space_is_refused_and_says_where_to_look() {
    let (h, work) = two_spaces("us-spaces-unknown");

    let out = h.p99(&["projects", "--space", "nowhere"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.contains("p99: no space is called nowhere"),
        "{}",
        out.stderr
    );
    assert_eq!(out.stderr.lines().count(), 1, "{}", out.stderr);

    h.p99(&["spaces", "--space", "nowhere"])
        .refused("no space is called nowhere; p99 spaces lists them");
    assert!(h.stub.seen().is_empty() && work.seen().is_empty());
}

const LIMITED: &str = "This space's database has used up today's free Cloudflare reads; it works again after midnight UTC, or on a paid Workers plan";

const PAUSE: &str = "This space reached its Cloudflare daily limit. It comes back at the daily reset, or once the Cloudflare plan is upgraded. Your cards are safe.";

fn one_space_down(name: &str, down: fn() -> Reply) -> (Home, Stub) {
    let work = Stub::new(move |req| {
        if req.path.starts_with("/_p99/v1/issues") {
            down()
        } else {
            fake::any(req)
        }
    });
    let main = Stub::new(fake::any);
    let text = format!(
        "{}\n[spaces.work]\nname = \"Client Co\"\naccount_id = \"acc2\"\ntoken = \"cf-token-work\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n",
        home::config(&main.base),
        work.base
    );
    (Home::with_config(name, main, &text), work)
}

#[test]
fn us_spaces_001_a_list_across_spaces_names_the_one_out_of_reach_and_shows_the_others() {
    let (h, work) = one_space_down("us-spaces-one-down", || Reply::problem(503, LIMITED));

    let text = h.p99(&["list", "--all"]);
    text.ok();
    assert!(
        text.stdout.contains("The total does not update"),
        "{}",
        text.stdout
    );
    assert_eq!(
        text.stderr,
        format!("Client Co: {PAUSE} Showing the others.\n")
    );
    assert!(!work.calls("GET", "/_p99/v1/issues").is_empty());

    let json = h.p99(&["list", "--all", "--json"]);
    json.ok();
    let answer = json.json();
    assert_eq!(answer["issues"].as_array().unwrap().len(), 2, "{answer}");
    assert_eq!(answer["spaces"].as_array().unwrap().len(), 1, "{answer}");
    assert_eq!(answer["missed"][0]["space"], "work");
    assert_eq!(answer["missed"][0]["reason"], PAUSE, "{answer}");
    assert!(json.stderr.is_empty(), "{}", json.stderr);

    let (bare, _work) = one_space_down("us-spaces-one-500", || Reply::raw(500, "", b""));
    let out = bare.p99(&["list", "--all", "--json"]);
    out.ok();
    assert_eq!(
        out.json()["missed"],
        json!([{"space": "work", "reason": "the Worker answered 500"}])
    );

    let alone = h.p99(&["list", "--space", "work"]);
    assert_eq!(alone.code, Some(1));
    assert_eq!(alone.stderr, format!("p99: {PAUSE}\n"));
}

#[test]
fn us_spaces_002_the_daily_usage_meter_is_gone_and_nothing_asks_a_worker_for_it() {
    let (h, work) = two_spaces("us-spaces-no-meter");

    let today = h.p99(&["spaces", "--today"]);
    assert_eq!(today.code, Some(2), "{}", today.stderr);
    assert!(today.stderr.contains("--today"), "{}", today.stderr);
    let quota = h.p99(&["settings", "quota"]);
    assert_eq!(quota.code, Some(2), "{}", quota.stderr);
    assert!(quota.stderr.contains("quota"), "{}", quota.stderr);
    let free = h.p99(&["settings", "notifications", "--free"]);
    assert_eq!(free.code, Some(2), "{}", free.stderr);

    h.p99(&["spaces"]).ok();
    h.p99(&["list", "--all"]).ok();
    h.p99(&["spaces", "--json"]).ok();
    for stub in [&h.stub, &work] {
        assert!(
            stub.seen().iter().all(|r| !r.path.ends_with("/today")),
            "{:?}",
            stub.seen()
                .iter()
                .map(|r| r.path.clone())
                .collect::<Vec<_>>()
        );
    }
}

#[test]
fn us_spaces_001_p99_spaces_zone_shows_a_spaces_zone_and_sets_only_a_real_iana_one() {
    let (h, _work) = two_spaces("us-spaces-zone");
    let shown = h.p99(&["spaces", "zone", "work", "--json"]).json();
    assert_eq!(shown, json!({"slug": "work", "zone": "UTC", "set": false}));
    h.p99(&["spaces", "zone", "work", "Mars/Olympus"])
        .refused("Mars/Olympus is not an IANA time zone; use a name such as Europe/Madrid, America/New_York or UTC");
    assert!(!h.config().contains("Mars"), "a refused zone is not saved");
    let set = h
        .p99(&["spaces", "zone", "work", "Europe/Madrid", "--json"])
        .json();
    assert_eq!(
        set,
        json!({"slug": "work", "zone": "Europe/Madrid", "set": true})
    );
    assert_eq!(
        h.toml()["spaces"]["work"]["zone"].as_str(),
        Some("Europe/Madrid")
    );
    let said = h.p99(&["spaces", "zone", "work"]);
    assert_eq!(said.ok().stdout.trim(), "work: Europe/Madrid");
    h.p99(&["spaces", "zone", "elsewhere"])
        .refused("no space is called elsewhere; p99 spaces lists them");
}

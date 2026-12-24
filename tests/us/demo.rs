use crate::fake;
use crate::home::Home;

fn tree(dir: &std::path::Path) -> Vec<(std::path::PathBuf, Vec<u8>)> {
    let mut out = Vec::new();
    for entry in std::fs::read_dir(dir).into_iter().flatten().flatten() {
        let path = entry.path();
        if path.is_dir() {
            out.extend(tree(&path));
        } else {
            out.push((path.clone(), std::fs::read(&path).unwrap_or_default()));
        }
    }
    out.sort();
    out
}

fn kept(h: &Home) -> Vec<(std::path::PathBuf, Vec<u8>)> {
    let mut all = tree(&h.dir);
    all.retain(|(path, _)| {
        !path.components().any(|c| {
            c.as_os_str() == "cache" || c.as_os_str() == ".cache" || c.as_os_str() == "sample"
        })
    });
    all
}

#[test]
fn us_demo_001_anyone_reads_two_spaces_of_sample_cards_with_no_account() {
    let h = Home::new("us-demo-read", fake::any);
    std::fs::remove_file(h.file()).unwrap();

    let spaces = h.p99(&["--demo", "--json", "spaces"]);
    spaces.ok();
    let slugs: Vec<String> = spaces.json()["spaces"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["slug"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(slugs, ["juniper", "studio", "lantern"]);
    assert_eq!(spaces.json()["spaces"][0]["sample"], true);

    let board = h.p99(&["--demo", "--json", "board"]).json();
    let lanes = board["board"]["lanes"].as_array().unwrap();
    assert_eq!(lanes.len(), 6);
    assert!(lanes.iter().all(|l| l["total"].as_u64().unwrap() > 0));

    let text = h.p99(&["--demo", "board"]);
    text.ok();
    for said in ["New (", "In progress (", "Done (", "BUG-12"] {
        assert!(text.stdout.contains(said), "{said}:\n{}", text.stdout);
    }

    let waiting = h.p99(&["--demo", "--json", "cards", "--waiting"]).json();
    assert_eq!(waiting["cards"][0]["pinned"], true);
    assert!(waiting["count"].as_u64().unwrap() >= 5);

    let studio = h
        .p99(&["--demo", "--space", "studio", "--json", "cards"])
        .json();
    assert!(
        studio["cards"]
            .as_array()
            .unwrap()
            .iter()
            .any(|c| c["key"] == "BUG-7")
    );
    h.p99(&["--demo", "--space", "work", "cards"])
        .refused("the sample data has no space work; it holds juniper, studio, lantern");

    let people = h.p99(&["--demo", "--json", "people"]).json();
    assert_eq!(people["people"].as_array().unwrap().len(), 6);
    let profile = h.p99(&["--demo", "--json", "profile"]).json();
    assert_eq!(profile["name"], "Mira Okafor");

    assert!(!h.file().exists(), "the sample data wrote a config");
    assert!(h.stub.seen().is_empty(), "the sample data asked a Worker");
}

#[test]
fn us_demo_002_a_write_answers_from_memory_and_is_gone_on_the_next_run() {
    let h = Home::new("us-demo-write", fake::any);
    let before = kept(&h);

    let moved = h.p99(&["--demo", "--json", "card", "status", "BUG-31", "done"]);
    moved.ok();
    assert_eq!(moved.json()["sample"], true);
    assert_eq!(moved.json()["card"]["lane"], "done");
    let text = h.p99(&["--demo", "card", "status", "BUG-31", "validating"]);
    text.ok();
    assert!(
        text.stdout
            .starts_with("moved BUG-31 to Validating (sample data: nothing is saved)\n"),
        "{}",
        text.stdout
    );

    let again = h.p99(&["--demo", "--json", "show", "BUG-31"]).json();
    assert_eq!(again["issue"]["status"], "new", "a run keeps nothing");

    for (args, key) in [
        (
            vec![
                "card",
                "comment",
                "BUG-12",
                "Fixed on the test shop, @tomas.r",
            ],
            "BUG-12",
        ),
        (vec!["assign", "BUG-30", "jun"], "BUG-30"),
        (
            vec![
                "mark",
                "TSK-37",
                "cross",
                "--note",
                "The small icon is blurry",
            ],
            "TSK-37",
        ),
        (vec!["pin", "FTR-18"], "FTR-18"),
        (vec!["dismiss", "BUG-24"], "BUG-24"),
        (vec!["react", "BUG-12", "103", "🎉"], "BUG-12"),
        (vec!["edit", "ASK-9", "--due", "2027-01-08"], "ASK-9"),
        (
            vec!["card", "move", "FTR-15", "--to", "validating"],
            "FTR-15",
        ),
    ] {
        let mut all = vec!["--demo", "--json"];
        all.extend(args.iter().copied());
        let out = h.p99(&all);
        out.ok();
        assert_eq!(out.json()["sample"], true, "{args:?}");
        assert_eq!(out.json()["card"]["key"], key, "{args:?}");
    }
    let filed = h
        .p99(&[
            "--demo",
            "--json",
            "card",
            "new",
            "--project",
            "Checkout",
            "--kind",
            "bug",
            "--title",
            "Gift card balance hides behind the keyboard",
        ])
        .json();
    assert_eq!(filed["card"]["lane"], "new");
    assert_eq!(filed["card"]["key"], "BUG-45");

    assert_eq!(kept(&h), before, "the config or the local copy changed");
    assert!(h.stub.seen().is_empty(), "a sample write reached a Worker");
}

#[test]
fn us_demo_003_what_needs_a_real_space_says_so_in_one_sentence() {
    let h = Home::new("us-demo-refused", fake::any);
    h.p99(&[
        "--demo",
        "invite",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
    ])
    .refused("Sample data sends no invites. Leave it to invite people to your own space.");
    h.p99(&["--demo", "signin", "grace@example.com"])
        .refused("Leave the sample data first, then sign in or join your own space.");
    h.p99(&["--demo", "deploy"])
        .refused("Sample data has no Cloudflare account. Leave it to create your own space.");
    h.p99(&["--demo", "hooks"])
        .refused("Sample data reaches no other service. Leave it to connect your own space.");
    assert!(h.stub.seen().is_empty());
}

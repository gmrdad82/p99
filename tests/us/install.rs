use crate::fake;
use crate::home::Home;

fn nothing_set_up(name: &str) -> Home {
    let h = Home::new(name, fake::any);
    std::fs::remove_file(h.file()).unwrap();
    h
}

#[test]
fn us_install_001_the_demo_lists_the_sample_cards_and_opens_a_thread_with_nothing_set_up() {
    let h = nothing_set_up("us-install-demo");

    let cards = h.p99(&["list", "--demo"]);
    cards.ok();
    for said in ["BUG-12", "ASK-9", "Checkout"] {
        assert!(cards.stdout.contains(said), "{said}:\n{}", cards.stdout);
    }
    assert!(!cards.stdout.contains('\x1b'), "{}", cards.stdout);
    let listed = h.p99(&["list", "--demo", "--json"]);
    listed.ok();
    assert!(
        listed.json()["issues"].as_array().unwrap().len() > 5,
        "{}",
        listed.stdout
    );

    let thread = h.p99(&["show", "12", "--demo"]);
    thread.ok();
    assert!(
        thread.stdout.starts_with(
            "BUG-12  Bug  In progress\nThe total does not update after a coupon is removed\n"
        ),
        "{}",
        thread.stdout
    );

    let codes = h.p99(&["invites", "--demo"]);
    codes.ok();
    assert!(
        codes
            .stdout
            .contains("Mira Okafor <mira@juniper.example>  Owner"),
        "{}",
        codes.stdout
    );

    assert!(!h.file().exists(), "the demo wrote a config");
    let mut left: Vec<String> = std::fs::read_dir(&h.dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().to_string_lossy().into_owned())
        .collect();
    left.sort();
    assert_eq!(left, ["run"], "the demo wrote a file");
    assert!(h.stub.seen().is_empty(), "the demo called out");
}

#[test]
fn us_install_001_without_a_space_a_command_says_how_to_make_one() {
    let h = nothing_set_up("us-install-no-space");

    h.p99(&["list"]).refused("no space yet; run p99 setup");
    h.p99(&["list", "--space", "shop"])
        .refused("no space is called shop");

    assert!(!h.file().exists(), "a command wrote a config");
    assert!(h.stub.seen().is_empty());
}

fn commands(usage: &str) -> Vec<String> {
    usage
        .lines()
        .skip_while(|line| line.trim() != "Commands:")
        .skip(1)
        .take_while(|line| line.starts_with("  "))
        .filter_map(|line| line.split_whitespace().next())
        .filter(|name| *name != "help")
        .map(str::to_string)
        .collect()
}

#[test]
fn us_install_001_a_bare_p99_prints_every_command() {
    let h = nothing_set_up("us-install-bare");
    let out = h.p99(&[]);
    out.ok();
    assert_eq!(out.code, Some(0));
    assert!(out.stderr.is_empty(), "{}", out.stderr);
    let first = format!("p99 {}: ", env!("CARGO_PKG_VERSION"));
    assert!(out.stdout.starts_with(&first), "{}", out.stdout);
    for line in out.stdout.lines() {
        assert!(!line.trim_start().starts_with("error:"), "{line}");
        assert!(!line.trim_start().starts_with("Usage:"), "{line}");
    }
    assert!(!out.stdout.contains('\x1b'), "{}", out.stdout);

    let rows: Vec<&str> = out
        .stdout
        .lines()
        .filter(|line| line.starts_with("  p99 "))
        .collect();
    let column = rows[0].len() - rows[0][2..].split("  ").last().unwrap().trim_start().len();
    let mut listed = Vec::new();
    for row in &rows {
        let (left, right) = row.split_at(column);
        assert!(left.ends_with("  ") && !right.starts_with(' '), "{row}");
        assert!(!right.is_empty() && !right.ends_with('.'), "{row}");
        let path: Vec<&str> = left
            .split_whitespace()
            .take_while(|word| !word.starts_with(['<', '[', '-']))
            .collect();
        listed.push(path.join(" "));
    }

    let mut wanted = Vec::new();
    for command in commands(&h.p99(&["--help"]).stdout) {
        let help = h.p99(&[&command, "--help"]).stdout;
        let verbs = commands(&help);
        if verbs.is_empty() || help.contains("[COMMAND]") {
            wanted.push(format!("p99 {command}"));
        }
        wanted.extend(verbs.iter().map(|verb| format!("p99 {command} {verb}")));
    }
    for path in &wanted {
        let times = listed.iter().filter(|seen| *seen == path).count();
        assert_eq!(times, 1, "{path} is listed {times} times:\n{}", out.stdout);
    }
    for path in &listed {
        assert!(
            path == "p99" || wanted.contains(path),
            "{path} is no command"
        );
    }

    assert!(h.stub.seen().is_empty());
}

#[cfg(unix)]
#[test]
fn us_install_001_the_readme_and_guides_say_card_never_item_or_report() {
    use std::path::PathBuf;
    use std::process::Command;

    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let guard = root.join("bin/no-old-words");

    let docs = Command::new(&guard).output().unwrap();
    assert_eq!(
        docs.status.code(),
        Some(0),
        "{}{}",
        String::from_utf8_lossy(&docs.stdout),
        String::from_utf8_lossy(&docs.stderr)
    );
    assert!(docs.stdout.is_empty());

    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("us-install-old-words");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(dir.join("guides")).unwrap();
    std::fs::write(
        dir.join("guides/work.md"),
        "---\ntitle: Work the Inbox\n---\n\nA card names its `reporter` and its `items`.\n\n```\n{\"type\":\"item\"}\nannounced 4f1c2a9e main v1.4.0 to production: 3 items (2 fixes)\n```\n\nSee [the guide](inbox.md) and ![a still](../images/inbox.gif).\n\nWho reported it shows on the card.\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("clean.md"),
        "<img src=\"lockup.svg\" alt=\"P99, issue and feedback reporter\">\n\nPlease report security issues privately.\n\nEach itemised reportage is fine, and so are reports_of and `inbox`.\n",
    )
    .unwrap();

    let out = Command::new(&guard).arg(&dir).output().unwrap();
    assert_eq!(out.status.code(), Some(1));
    let text = String::from_utf8(out.stdout).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines.len(), 3, "{text}");
    assert!(lines[0].ends_with("/guides/work.md:2:title: Work the Inbox"));
    assert!(lines[1].ends_with(
        "/guides/work.md:9:announced 4f1c2a9e main v1.4.0 to production: 3 items (2 fixes)"
    ));
    assert!(lines[2].ends_with("/guides/work.md:14:Who reported it shows on the card."));

    let missing = Command::new(&guard)
        .arg(dir.join("no-such-page.md"))
        .output()
        .unwrap();
    assert_eq!(missing.status.code(), Some(2));
}

#[cfg(unix)]
#[test]
fn us_install_002_the_readme_and_guides_name_neither_the_agpl_nor_the_old_repository() {
    use std::path::PathBuf;
    use std::process::Command;

    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let guard = root.join("bin/no-old-words");

    let dir = PathBuf::from(env!("CARGO_TARGET_TMPDIR")).join("us-install-old-licence");
    let _ = std::fs::remove_dir_all(&dir);
    std::fs::create_dir_all(&dir).unwrap();
    std::fs::write(
        dir.join("history.md"),
        "Versions up to 1.7.x stay under the MIT licence.\n",
    )
    .unwrap();
    std::fs::write(
        dir.join("old.md"),
        "P99 is free software under the AGPL-3.0.\n\nGet it from [GitHub](https://github.com/example/p99/releases).\n\n```\ngit clone https://github.com/example/p99\n```\n",
    )
    .unwrap();

    let history = Command::new(&guard)
        .arg(dir.join("history.md"))
        .output()
        .unwrap();
    assert_eq!(history.status.code(), Some(0));
    assert!(history.stdout.is_empty());

    let old = Command::new(&guard)
        .arg(dir.join("old.md"))
        .output()
        .unwrap();
    assert_eq!(old.status.code(), Some(1));
    let text = String::from_utf8(old.stdout).unwrap();
    let lines: Vec<&str> = text.lines().collect();
    assert_eq!(lines.len(), 3, "{text}");
    assert!(lines[0].ends_with("/old.md:1:P99 is free software under the AGPL-3.0."));
    assert!(lines[1].contains("/old.md:3:"));
    assert!(lines[2].ends_with("/old.md:6:git clone https://github.com/example/p99"));
}

use crate::exe;
use std::process::{Command, Output, Stdio};

fn home() -> std::path::PathBuf {
    exe::tmp_root().join("p99-stories-marks-home")
}

fn p99(args: &[&str]) -> Output {
    let home = home();
    Command::new(exe::p99())
        .args(args)
        .env("HOME", &home)
        .env("XDG_CONFIG_HOME", home.join("config"))
        .env("XDG_DATA_HOME", home.join("data"))
        .env_remove("P99_AGENT")
        .env_remove("NO_COLOR")
        .stdin(Stdio::null())
        .output()
        .unwrap()
}

fn text(args: &[&str]) -> String {
    let out = p99(args);
    assert_eq!(
        out.status.code(),
        Some(0),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout).unwrap()
}

#[test]
fn show_names_an_agent_reporter_with_the_robot_and_its_label() {
    let out = text(&["--demo", "show", "BUG-26"]);
    assert!(out.contains("filed by Jun Takahashi ✻ (runner)"), "{out}");
    assert!(!out.contains('*'), "{out}");
}

#[test]
fn show_names_a_person_plainly_with_no_robot_and_no_label() {
    let out = text(&["--demo", "show", "FTR-14"]);
    assert!(out.contains("filed by Tomas Reyes in"), "{out}");
    assert!(!out.contains("✻"), "{out}");
    assert!(!out.contains("(runner)"), "{out}");
}

#[test]
fn show_json_carries_via_on_an_agent_and_null_on_a_person() {
    let agent: serde_json::Value =
        serde_json::from_str(&text(&["--demo", "--json", "show", "BUG-26"])).unwrap();
    assert_eq!(agent["issue"]["reporter"]["agent"], true);
    assert_eq!(agent["issue"]["reporter"]["via"], "runner");
    assert_eq!(agent["events"][0]["via"], "runner");
    let person: serde_json::Value =
        serde_json::from_str(&text(&["--demo", "--json", "show", "FTR-14"])).unwrap();
    assert_eq!(person["issue"]["reporter"]["agent"], false);
    assert!(person["issue"]["reporter"]["via"].is_null());
    assert!(person["events"][0]["via"].is_null());
}

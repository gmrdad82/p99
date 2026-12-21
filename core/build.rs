use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

fn main() {
    println!("cargo:rerun-if-env-changed=P99_BUILD");
    println!("cargo:rerun-if-changed=src");
    println!("cargo:rerun-if-changed=Cargo.toml");
    let given = std::env::var("P99_BUILD")
        .ok()
        .map(|stamp| stamp.trim().to_owned())
        .filter(|stamp| !stamp.is_empty());
    let stamp = given.unwrap_or_else(|| {
        let commit = Command::new("git")
            .args(["rev-parse", "--short=12", "HEAD"])
            .output()
            .ok()
            .filter(|out| out.status.success())
            .map(|out| String::from_utf8_lossy(&out.stdout).trim().to_owned())
            .filter(|commit| !commit.is_empty())
            .unwrap_or_else(|| "unknown".to_owned());
        let at = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .map_or(0, |since| since.as_secs());
        format!("{commit}.{at}")
    });
    println!("cargo:rustc-env=P99_BUILD={stamp}");
    lanes();
}

fn lanes() {
    let file = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../ui/package/versions");
    println!("cargo:rerun-if-changed={}", file.display());
    let text = std::fs::read_to_string(&file).unwrap_or_else(|e| panic!("{}: {e}", file.display()));
    for lane in ["linux", "macos", "web", "android", "ios"] {
        let version = text
            .lines()
            .filter_map(|line| line.split_once('='))
            .find(|(name, _)| name.trim() == lane)
            .map(|(_, version)| version.trim().to_owned())
            .unwrap_or_else(|| panic!("{} names no {lane}", file.display()));
        let parts: Vec<&str> = version.split('.').collect();
        assert!(
            parts.len() == 2
                && parts
                    .iter()
                    .all(|part| !part.is_empty() && part.bytes().all(|b| b.is_ascii_digit())),
            "{} gives {lane} {version}, not X.Y",
            file.display()
        );
        println!(
            "cargo:rustc-env=P99_LANE_{}={version}",
            lane.to_ascii_uppercase()
        );
    }
}

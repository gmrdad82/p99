use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const DIRS: [&str; 2] = ["render/web", "worker/test"];

fn call_text(text: &str, open: usize) -> &str {
    let mut depth = 0usize;
    for (at, ch) in text[open..].char_indices() {
        match ch {
            '(' => depth += 1,
            ')' => {
                depth -= 1;
                if depth == 0 {
                    return &text[open..open + at + 1];
                }
            }
            _ => {}
        }
    }
    &text[open..]
}

fn unmuted(text: &str) -> usize {
    let mut misses = 0;
    for verb in [".launch(", ".launchPersistentContext("] {
        for (at, _) in text.match_indices(verb) {
            let before = &text[at.saturating_sub(24)..at];
            let call = call_text(text, at + verb.len() - 1);
            let real = before.contains("chromium") || call.contains("executablePath");
            if real && !call.contains("--mute-audio") {
                misses += 1;
            }
        }
    }
    misses
}

fn tracked(root: &Path) -> Vec<String> {
    let out = Command::new("git")
        .arg("-C")
        .arg(root)
        .args(["ls-files", "-z", "--"])
        .args(DIRS)
        .output()
        .expect("git ls-files runs");
    assert!(out.status.success(), "git ls-files");
    String::from_utf8_lossy(&out.stdout)
        .split('\0')
        .filter(|name| name.ends_with(".mjs") || name.ends_with(".js"))
        .map(str::to_owned)
        .collect()
}

#[test]
fn every_test_browser_launches_muted() {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let files = tracked(&root);
    assert!(
        files
            .iter()
            .any(|name| name == "worker/test/sheet-stage.mjs")
    );
    let mut hits: Vec<String> = files
        .into_iter()
        .filter(|name| fs::read_to_string(root.join(name)).is_ok_and(|text| unmuted(&text) > 0))
        .collect();
    hits.sort();
    assert_eq!(
        hits,
        Vec::<String>::new(),
        "launch Chromium with --mute-audio"
    );
}

#[test]
fn a_launch_without_mute_audio_is_named() {
    let bare = "const b = await chromium.launch({ args: [\"--hide-scrollbars\"] });";
    let wrapped = "const b = await (await chromium()).launch({\n  executablePath: x,\n});";
    let muted = "const b = await chromium.launch({ args: [\"--mute-audio\", f(\"x\")] });";
    let fake = "const b = await type.launch();";
    assert_eq!(unmuted(bare), 1);
    assert_eq!(unmuted(wrapped), 1);
    assert_eq!(unmuted(muted), 0);
    assert_eq!(unmuted(fake), 0);
}

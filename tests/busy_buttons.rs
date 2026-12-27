use std::collections::BTreeSet;
use std::fs;
use std::path::{Path, PathBuf};

const BACKGROUND: [&str; 13] = [
    "back",
    "loadProfile",
    "loadCommandState",
    "refreshCommand",
    "loadCodes",
    "loadConnections",
    "loadSharedConnections",
    "rereadConnections",
    "loadSignIns",
    "loadDoorSpaces",
    "freshenDoor",
    "pushToken",
    "pushProof",
];

const BOUND: [(&str, &str); 4] = [
    ("comment", "Backend.sendingFiles("),
    ("fetchFile", "Backend.fetching("),
    ("openAttachment", "Backend.fetching("),
    ("attach", "Backend.uploading("),
];

const UNTRACKED: [(&str, &str); 7] = [
    ("App.qml", "askCode"),
    ("App.qml", "openAttachment"),
    ("CardDetail.qml", "openAttachment"),
    ("CardDetail.qml", "comment"),
    ("Sheet.qml", "attach"),
    ("Board.qml", "refresh"),
    ("Lane.qml", "refresh"),
];

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read(path: &Path) -> String {
    fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn quoted(list: &str) -> BTreeSet<String> {
    list.split('"')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

fn slow_calls() -> BTreeSet<String> {
    let engine = read(&root().join("ui/bridge/src/engine.rs"));
    let at = engine.find("const SLOW").expect("engine.rs keeps SLOW");
    let rest = &engine[at..];
    quoted(&rest[rest.find('[').unwrap() + 1..rest.find("];").unwrap()])
}

fn network_list(backend: &str) -> BTreeSet<String> {
    let at = backend
        .find("readonly property var network: [")
        .expect("Backend.qml keeps its network list");
    let rest = &backend[at..];
    quoted(&rest[rest.find('[').unwrap() + 1..rest.find(']').unwrap()])
}

fn functions(source: &str) -> Vec<(String, String)> {
    let mut heads = Vec::new();
    let mut from = 0;
    while let Some(at) = source[from..].find("\n    function ") {
        let start = from + at + "\n    function ".len();
        let name: String = source[start..]
            .chars()
            .take_while(|c| c.is_alphanumeric() || *c == '_')
            .collect();
        heads.push((from + at, name));
        from = start;
    }
    let mut out = Vec::new();
    for (i, (at, name)) in heads.iter().enumerate() {
        let end = heads.get(i + 1).map(|h| h.0).unwrap_or(source.len());
        let mut body = &source[*at..end];
        if let Some(cut) = body.find("\n    property ") {
            body = &body[..cut];
        }
        out.push((name.clone(), body.to_owned()));
    }
    out
}

fn calls_any(body: &str, words: &BTreeSet<String>) -> bool {
    words.iter().any(|w| {
        body.contains(&format!("call(\"{w}\"")) || body.contains(&format!("write(\"{w}\""))
    })
}

fn returns_flight(body: &str) -> bool {
    body.lines().any(|line| {
        let line = line.trim_start();
        line.starts_with("return ")
            && (line.contains("call(\"") || line.contains("write(\"") || line.contains("lift("))
    })
}

fn waiting_wrappers(backend: &str, network: &BTreeSet<String>) -> Vec<(String, String)> {
    functions(backend)
        .into_iter()
        .filter(|(name, body)| {
            name != "lift" && name != "call" && (calls_any(body, network) || body.contains("lift("))
        })
        .collect()
}

fn qml_files() -> Vec<PathBuf> {
    let mut files: Vec<PathBuf> = fs::read_dir(root().join("ui/qml/P99"))
        .unwrap()
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|p| p.extension().is_some_and(|x| x == "qml"))
        .collect();
    for extra in ["ui/desktop", "ui/mobile"] {
        if let Ok(dir) = fs::read_dir(root().join(extra)) {
            files.extend(
                dir.filter_map(|e| e.ok().map(|e| e.path()))
                    .filter(|p| p.extension().is_some_and(|x| x == "qml")),
            );
        }
    }
    files.sort();
    files
}

#[test]
fn the_app_waits_on_the_network_for_exactly_the_calls_the_bridge_runs_apart() {
    let backend = read(&root().join("ui/qml/P99/Backend.qml"));
    assert_eq!(
        network_list(&backend),
        slow_calls(),
        "Backend.qml's network list and the bridge's SLOW list name the same calls"
    );
}

#[test]
fn every_call_that_waits_on_the_network_hands_its_flight_back() {
    let backend = read(&root().join("ui/qml/P99/Backend.qml"));
    let network = network_list(&backend);
    let mut missing = Vec::new();
    for (name, body) in waiting_wrappers(&backend, &network) {
        if BACKGROUND.contains(&name.as_str()) || BOUND.iter().any(|(n, _)| *n == name) {
            continue;
        }
        if !returns_flight(&body) {
            missing.push(name);
        }
    }
    assert!(
        missing.is_empty(),
        "these Backend functions wait on the network but return no flight for a button to track: {missing:?}"
    );
}

#[test]
fn every_network_action_in_the_app_is_tracked_by_a_busy_control() {
    let backend = read(&root().join("ui/qml/P99/Backend.qml"));
    let network = network_list(&backend);
    let wrappers: BTreeSet<String> = waiting_wrappers(&backend, &network)
        .into_iter()
        .map(|(name, _)| name)
        .filter(|name| !BACKGROUND.contains(&name.as_str()))
        .collect();
    let mut loose = Vec::new();
    let mut all = String::new();
    for path in qml_files() {
        let file = path.file_name().unwrap().to_string_lossy().into_owned();
        if file == "Backend.qml" || file == "FixtureBackend.qml" {
            continue;
        }
        let text = read(&path);
        all.push_str(&text);
        for word in &network {
            if text.contains(&format!("Backend.call(\"{word}\"")) {
                loose.push(format!(
                    "{file}: Backend.call(\"{word}\") bypasses a tracked wrapper"
                ));
            }
        }
        for name in &wrappers {
            let needle = format!("Backend.{name}(");
            let mut from = 0;
            while let Some(at) = text[from..].find(&needle) {
                let at = from + at;
                from = at + needle.len();
                if text[..at].ends_with("track(") {
                    continue;
                }
                if UNTRACKED.contains(&(file.as_str(), name.as_str())) {
                    continue;
                }
                let line = text[..at].lines().count() + 1;
                loose.push(format!("{file}:{line}: {needle}…) is not inside track(…)"));
            }
        }
    }
    for (name, binding) in BOUND {
        assert!(
            all.contains(binding),
            "{name} has no control bound to {binding}…) to show its wait"
        );
    }
    assert!(
        loose.is_empty(),
        "network actions without a busy control:\n{}",
        loose.join("\n")
    );
}

#[test]
fn the_button_carries_one_busy_state() {
    let btn = read(&root().join("ui/qml/P99/Btn.qml"));
    let busy = read(&root().join("ui/qml/P99/Busy.qml"));
    for piece in [
        "Busy { id: work",
        "function track(id)",
        "function press()",
        "active: b.waiting",
        "Keys.onPressed",
        "objectName: \"btn-busy\"",
    ] {
        assert!(btn.contains(piece), "Btn.qml lacks {piece}");
    }
    let pulse = read(&root().join("ui/qml/P99/Pulse.qml"));
    for piece in ["appearAfter: 150", "holdAtLeast: 300", "pulse.wave(period)"] {
        assert!(busy.contains(piece), "Busy.qml lacks {piece}");
    }
    assert!(
        pulse.contains("0.5 - 0.5 * Math.cos("),
        "the busy breath is a sine, eased at both ends"
    );
    assert!(!busy.contains("duration: 0"), "the busy breath never steps");
}

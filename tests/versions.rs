use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const SHIPPED_ANDROID_CODE: u64 = 1;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read(path: &str) -> String {
    fs::read_to_string(root().join(path)).unwrap()
}

fn after(text: &str, start: &str, prefix: &str) -> String {
    let from = text.find(start).unwrap_or_else(|| panic!("no {start}"));
    let line = text[from..]
        .lines()
        .find(|line| line.starts_with(prefix))
        .unwrap_or_else(|| panic!("no {prefix} after {start}"));
    line[prefix.len()..]
        .trim()
        .trim_matches(|c| c == '"' || c == ' ')
        .split(' ')
        .next()
        .unwrap()
        .to_owned()
}

fn mobile(platform: &str, file: Option<&Path>) -> (String, u64) {
    let mut command = Command::new("bash");
    command
        .arg(root().join("ui/package/mobile-version"))
        .arg(platform);
    if let Some(file) = file {
        command.arg(file);
    }
    let out = command.output().unwrap();
    assert!(
        out.status.success(),
        "mobile-version {platform}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    let text = String::from_utf8(out.stdout).unwrap();
    let mut parts = text.split_whitespace();
    let version = parts.next().unwrap().to_owned();
    let code = parts.next().unwrap().parse().unwrap();
    (version, code)
}

#[test]
fn desktop_numbers_are_the_workspace_version() {
    let workspace = after(&read("Cargo.toml"), "[workspace.package]", "version = ");
    let cmake = after(
        &read("ui/CMakeLists.txt"),
        "project(p99app",
        "project(p99app VERSION",
    );
    let bridge = after(&read("ui/bridge/Cargo.toml"), "[package]", "version = ");
    let lock = after(&read("Cargo.lock"), "name = \"p99\"\n", "version = ");
    let core_lock = after(&read("Cargo.lock"), "name = \"p99-core\"\n", "version = ");
    let bridge_lock = after(
        &read("ui/bridge/Cargo.lock"),
        "name = \"p99_ui_bridge\"\n",
        "version = ",
    );
    let bridge_core_lock = after(
        &read("ui/bridge/Cargo.lock"),
        "name = \"p99-core\"\n",
        "version = ",
    );
    for (what, version) in [
        ("ui/CMakeLists.txt", &cmake),
        ("ui/bridge/Cargo.toml", &bridge),
        ("Cargo.lock p99", &lock),
        ("Cargo.lock p99-core", &core_lock),
        ("ui/bridge/Cargo.lock p99_ui_bridge", &bridge_lock),
        ("ui/bridge/Cargo.lock p99-core", &bridge_core_lock),
    ] {
        assert_eq!(version, &workspace, "{what} differs from the workspace");
    }
}

#[test]
fn mobile_numbers_come_from_the_mobile_versions_file() {
    let file = read("ui/package/mobile-versions");
    for platform in ["android", "ios"] {
        let line = file
            .lines()
            .find(|line| line.starts_with(&format!("{platform} = ")))
            .unwrap_or_else(|| panic!("ui/package/mobile-versions names no {platform}"));
        let (version, _) = mobile(platform, None);
        assert_eq!(line, format!("{platform} = {version}"));
    }
    let cmake = read("ui/CMakeLists.txt");
    assert!(cmake.contains("package/mobile-version ${P99_MOBILE_PLATFORM}"));
    let app = read("ui/qml/P99/CMakeLists.txt");
    assert!(!app.contains("${PROJECT_VERSION}"));
    for key in [
        "QT_ANDROID_VERSION_NAME ${P99_APP_VERSION}",
        "QT_ANDROID_VERSION_CODE ${P99_ANDROID_VERSION_CODE}",
        "CFBundleShortVersionString -string ${P99_APP_VERSION}",
        "P99_VERSION=\"${P99_APP_VERSION}\"",
    ] {
        assert!(app.contains(key), "ui/qml/P99/CMakeLists.txt lacks {key}");
    }
    for script in [
        "ui/package/android/package",
        "ui/package/android/bundle",
        "ui/package/ios/store",
    ] {
        let text = read(script);
        assert!(
            text.contains("package/mobile-version"),
            "{script} does not read ui/package/mobile-version"
        );
        assert!(
            !text.contains("rev-list --count"),
            "{script} counts commits"
        );
    }
}

#[test]
fn the_android_version_code_rises_above_every_shipped_apk() {
    let (version, code) = mobile("android", None);
    assert!(
        code > SHIPPED_ANDROID_CODE,
        "Android {version} has versionCode {code}, not above the shipped {SHIPPED_ANDROID_CODE}"
    );
    assert!(code <= 2_100_000_000);
    let dir = root()
        .join("tmp/versions-test")
        .join(std::process::id().to_string());
    fs::create_dir_all(&dir).unwrap();
    let file = dir.join("mobile-versions");
    let mut last = SHIPPED_ANDROID_CODE;
    for version in [
        "1.0", "1.0.1", "1.0.999", "1.1", "1.10", "2.0", "2.0.1", "10.0",
    ] {
        fs::write(&file, format!("android = {version}\nios = 1.0\n")).unwrap();
        let (read, code) = mobile("android", Some(&file));
        assert_eq!(read, version);
        assert!(code > last, "{version} gives {code}, not above {last}");
        last = code;
    }
    fs::write(&file, "android = 1.1000\nios = 1.0\n").unwrap();
    let refused = Command::new("bash")
        .arg(root().join("ui/package/mobile-version"))
        .arg("android")
        .arg(&file)
        .output()
        .unwrap();
    assert!(!refused.status.success());
    fs::remove_dir_all(&dir).unwrap();
}

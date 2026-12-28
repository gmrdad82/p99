use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

const LANES: [&str; 6] = ["linux", "macos", "windows", "web", "android", "ios"];
const DRAFT_ANDROID_CODE: u64 = 1_008_001;
const SHIPPED_IOS_BUILD: u64 = 6;
const INTERNAL: &str = "1.0.0";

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

fn lane(name: &str, file: Option<&Path>) -> Vec<String> {
    let mut command = Command::new("bash");
    command.arg(root().join("ui/package/version")).arg(name);
    if let Some(file) = file {
        command.arg(file);
    }
    let out = command.output().unwrap();
    assert!(
        out.status.success(),
        "version {name}: {}",
        String::from_utf8_lossy(&out.stderr)
    );
    String::from_utf8(out.stdout)
        .unwrap()
        .split_whitespace()
        .map(str::to_owned)
        .collect()
}

fn refused(name: &str, file: &Path) -> bool {
    !Command::new("bash")
        .arg(root().join("ui/package/version"))
        .arg(name)
        .arg(file)
        .output()
        .unwrap()
        .status
        .success()
}

fn scratch() -> PathBuf {
    let dir = root()
        .join("tmp/versions-test")
        .join(std::process::id().to_string());
    fs::create_dir_all(&dir).unwrap();
    dir
}

#[test]
fn every_lane_has_one_version_in_the_lanes_file_and_the_build_reports_it() {
    let file = read("ui/package/versions");
    for name in LANES {
        let line = file
            .lines()
            .find(|line| line.starts_with(&format!("{name} = ")))
            .unwrap_or_else(|| panic!("ui/package/versions names no {name}"));
        let said = lane(name, None);
        assert_eq!(line, format!("{name} = {}", said[0]));
        let parts: Vec<&str> = said[0].split('.').collect();
        assert_eq!(parts.len(), 3, "{name} {} is not X.Y.Z", said[0]);
        assert_eq!(p99_core::lane::of(name), Some(said[0].as_str()), "{name}");
    }
    assert_eq!(
        p99_core::VERSION,
        p99_core::lane::of(p99_core::lane::NAME).unwrap()
    );
    let out = Command::new(env!("CARGO_BIN_EXE_p99"))
        .arg("--version")
        .output()
        .unwrap();
    assert_eq!(
        String::from_utf8(out.stdout).unwrap().trim(),
        format!("p99 {} ({})", p99_core::VERSION, p99_core::lane::NAME)
    );
    if cfg!(target_os = "linux") {
        assert_eq!(p99_core::lane::NAME, "linux");
    }
    if cfg!(target_os = "macos") {
        assert_eq!(p99_core::lane::NAME, "macos");
    }
    if cfg!(windows) {
        assert_eq!(p99_core::lane::NAME, "windows");
    }
}

#[test]
fn the_cargo_version_is_internal_and_nothing_a_person_sees_reads_it() {
    let workspace = after(&read("Cargo.toml"), "[workspace.package]", "version = ");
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
        ("Cargo.toml", &workspace),
        ("ui/bridge/Cargo.toml", &bridge),
        ("Cargo.lock p99", &lock),
        ("Cargo.lock p99-core", &core_lock),
        ("ui/bridge/Cargo.lock p99_ui_bridge", &bridge_lock),
        ("ui/bridge/Cargo.lock p99-core", &bridge_core_lock),
    ] {
        assert_eq!(version, INTERNAL, "{what}");
    }
    assert!(read("ui/CMakeLists.txt").contains("project(p99app LANGUAGES"));
    for path in [
        "src/main.rs",
        "src/bundle.rs",
        "src/setup.rs",
        "src/profiles.rs",
        "src/skill.rs",
        "core/src/lib.rs",
        "core/src/client.rs",
    ] {
        assert!(
            !read(path).contains("CARGO_PKG_VERSION"),
            "{path} shows the internal Cargo version"
        );
    }
    for script in [
        "ui/package/linux/package",
        "ui/package/macos/package",
        "ui/package/macos/remote",
        "ui/package/windows/package",
        "ui/package/sign",
    ] {
        assert!(
            !read(script).contains("workspace.package"),
            "{script} reads the internal Cargo version"
        );
    }
}

#[test]
fn each_package_and_the_app_build_read_their_own_lane() {
    let cmake = read("ui/CMakeLists.txt");
    assert!(cmake.contains("package/version ${P99_LANE}"));
    for name in ["android", "ios", "macos", "windows", "linux"] {
        assert!(cmake.contains(&format!("set(P99_LANE {name})")), "{name}");
    }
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
    for (script, name) in [
        ("ui/package/linux/package", "linux"),
        ("ui/package/macos/package", "macos"),
        ("ui/package/macos/remote", "macos"),
        ("ui/package/windows/package", "windows"),
        ("ui/package/android/package", "android"),
        ("ui/package/android/bundle", "android"),
        ("ui/package/ios/store", "ios"),
    ] {
        let text = read(script);
        assert!(
            text.contains(&format!("package/version\" {name}")),
            "{script} doesn't read the {name} lane"
        );
        assert!(
            !text.contains("rev-list --count"),
            "{script} counts commits"
        );
    }
    let sign = read("ui/package/sign");
    assert!(sign.contains("release: $v"));
    assert!(sign.contains("lane: $lane"));
    assert!(sign.contains(&format!(
        "BEFORE_LANES={}\n",
        p99_core::update::BEFORE_LANES
    )));
    assert!(sign.contains("version: ($before + \"+\" + $v)"));
    let health = read("src/setup.rs");
    assert!(health.contains("const VERSION: &str = p99::lane::WEB;"));
    assert!(read("src/bundle.rs").contains("const VERSION: &str = p99::lane::WEB;"));
}

#[test]
fn the_changelog_has_a_section_for_every_lane_at_its_version() {
    let log = read("CHANGELOG.md");
    for (name, heading) in [
        ("linux", "Linux"),
        ("macos", "macOS"),
        ("windows", "Windows"),
        ("web", "Web"),
        ("android", "Android"),
        ("ios", "iOS"),
    ] {
        let version = p99_core::lane::of(name).unwrap();
        assert!(
            log.contains(&format!("\n## {heading} {version}\n")),
            "CHANGELOG.md has no ## {heading} {version}"
        );
    }
}

#[test]
fn the_next_android_upload_is_above_every_shipped_apk_and_codes_only_rise() {
    let said = lane("android", None);
    let code: u64 = said[1].parse().unwrap();
    assert!(
        code > DRAFT_ANDROID_CODE,
        "Android {} has versionCode {code}, not above the uploaded {DRAFT_ANDROID_CODE}",
        said[0]
    );
    assert!(code <= 2_100_000_000);
    let dir = scratch();
    let file = dir.join("versions");
    let mut last = DRAFT_ANDROID_CODE;
    for (version, build, said) in [
        ("1.0.0", 2, "1.0.0"),
        ("1.0", 3, "1.0.0"),
        ("1.0.1", 4, "1.0.1"),
        ("1.1.0", 5, "1.1.0"),
        ("1.10.2", 999, "1.10.2"),
        ("2.0.0", 1000, "2.0.0"),
        ("10.0.0", 99999, "10.0.0"),
    ] {
        fs::write(
            &file,
            format!("android = {version}\nandroid-build = {build}\n"),
        )
        .unwrap();
        let out = lane("android", Some(&file));
        assert_eq!(out[0], said);
        let code: u64 = out[1].parse().unwrap();
        assert!(
            code > last,
            "{version} build {build} gives {code}, not above {last}"
        );
        last = code;
    }
    for bad in [
        "android = 1.1000\nandroid-build = 1\n",
        "android = 1.0.1000\nandroid-build = 1\n",
        "android = 1.0.1.2\nandroid-build = 1\n",
        "android = 1.0\nandroid-build = 100000\n",
        "android = 1.0\nandroid-build = 0\n",
        "android = 1.0\n",
    ] {
        fs::write(&file, bad).unwrap();
        assert!(refused("android", &file), "{bad}");
    }
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_next_ios_build_is_above_every_upload_and_the_store_never_goes_below_it() {
    let said = lane("ios", None);
    let build: u64 = said[1].parse().unwrap();
    assert!(
        build > SHIPPED_IOS_BUILD,
        "iOS {} takes build {build}, not above the uploaded {SHIPPED_IOS_BUILD}",
        said[0]
    );
    let store = read("ui/package/ios/store");
    assert!(store.contains("floor"));
    let dir = scratch();
    let file = dir.join("versions");
    fs::write(&file, "ios = 1.0\n").unwrap();
    assert!(refused("ios", &file));
    fs::write(&file, "ios = 1.0\nios-build = 0\n").unwrap();
    assert!(refused("ios", &file));
    for name in ["linux", "macos", "windows", "web"] {
        fs::write(&file, format!("{name} = 1.0.1.1\n")).unwrap();
        assert!(refused(name, &file), "{name}");
        fs::write(&file, format!("{name} = 1.2\n")).unwrap();
        assert_eq!(lane(name, Some(&file)), ["1.2.0"]);
        fs::write(&file, format!("{name} = 1.7.1\n")).unwrap();
        assert_eq!(lane(name, Some(&file)), ["1.7.1"]);
    }
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn every_client_sends_a_wire_version_that_every_worker_takes() {
    let kit = read("worker/src/kit.js");
    let oldest: u64 = after(
        &kit,
        "export const OLDEST_CLIENT",
        "export const OLDEST_CLIENT = ",
    )
    .trim_end_matches(';')
    .parse()
    .unwrap();
    let major: u64 = p99_core::client::WIRE
        .split('.')
        .next()
        .unwrap()
        .parse()
        .unwrap();
    assert!(
        major >= oldest,
        "wire {} is below the Worker's {oldest}",
        p99_core::client::WIRE
    );
    assert!(major >= 5, "a Worker of 5.0.x refuses a client under 5");
    assert!(p99_core::client::WIRE.contains('.'));
}

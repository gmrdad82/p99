use std::collections::HashMap;
use std::io::{BufRead, BufReader, Write};
use std::net::TcpListener;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use flate2::Compression;
use flate2::write::GzEncoder;
use serde_json::json;
use sha2::{Digest, Sha256};

use super::minisign::sign;
use super::*;

const RUNNING: &str = "5.0.0";
const NEWER: &str = "5.1.0";
const SEED: [u8; 32] = [71; 32];
const OTHER: [u8; 32] = [72; 32];
const ISSUED: u64 = 4_102_444_800;

type Routes = Arc<Mutex<HashMap<String, Vec<u8>>>>;

struct Feed {
    base: String,
    routes: Routes,
    hits: Arc<Mutex<Vec<String>>>,
}

impl Feed {
    fn new() -> Feed {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let routes: Routes = Arc::default();
        let hits: Arc<Mutex<Vec<String>>> = Arc::default();
        let (served, seen) = (Arc::clone(&routes), Arc::clone(&hits));
        std::thread::spawn(move || {
            for stream in listener.incoming().flatten() {
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut first = String::new();
                if reader.read_line(&mut first).is_err() {
                    continue;
                }
                loop {
                    let mut line = String::new();
                    if reader.read_line(&mut line).unwrap_or(0) == 0 || line == "\r\n" {
                        break;
                    }
                }
                let path = first.split_whitespace().nth(1).unwrap_or("/").to_owned();
                seen.lock().unwrap().push(path.clone());
                let body = served.lock().unwrap().get(&path).cloned();
                let mut stream = stream;
                let (status, body) = match body {
                    Some(body) => ("200 OK", body),
                    None => ("404 Not Found", Vec::new()),
                };
                let _ = write!(
                    stream,
                    "HTTP/1.1 {status}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                    body.len()
                );
                let _ = stream.write_all(&body);
            }
        });
        Feed { base, routes, hits }
    }

    fn put(&self, path: &str, body: Vec<u8>) {
        self.routes.lock().unwrap().insert(path.to_owned(), body);
    }

    fn list(&self, path: &str, list: &serde_json::Value, seed: &[u8; 32]) {
        let raw = list.to_string().into_bytes();
        let sig = sign::minisig(seed, &raw, &format!("timestamp:{ISSUED}\tfile:{path}"));
        self.put(&format!("/{path}.minisig"), sig);
        self.put(&format!("/{path}"), raw);
    }
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn tar_entry(raw: &mut Vec<u8>, name: &str, body: &[u8], mode: u32) {
    let mut header = [0u8; 512];
    header[..name.len()].copy_from_slice(name.as_bytes());
    header[100..108].copy_from_slice(format!("{mode:07o}\0").as_bytes());
    header[108..116].copy_from_slice(b"0000000\0");
    header[116..124].copy_from_slice(b"0000000\0");
    header[124..136].copy_from_slice(format!("{:011o}\0", body.len()).as_bytes());
    header[136..148].copy_from_slice(b"00000000000\0");
    header[148..156].copy_from_slice(b"        ");
    header[156] = b'0';
    header[257..263].copy_from_slice(b"ustar\0");
    let sum: u32 = header.iter().map(|b| u32::from(*b)).sum();
    header[148..156].copy_from_slice(format!("{sum:06o}\0 ").as_bytes());
    raw.extend_from_slice(&header);
    raw.extend_from_slice(body);
    raw.resize(raw.len() + (512 - body.len() % 512) % 512, 0);
}

fn tarball(files: &[(&str, &[u8], u32)]) -> Vec<u8> {
    let mut raw = Vec::new();
    for (name, body, mode) in files {
        tar_entry(&mut raw, name, body, *mode);
    }
    raw.resize(raw.len() + 1024, 0);
    let mut gz = GzEncoder::new(Vec::new(), Compression::fast());
    gz.write_all(&raw).unwrap();
    gz.finish().unwrap()
}

fn zip(entries: &[(&str, &[u8], u32)]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut central = Vec::new();
    for (name, body, mode) in entries {
        let mut crc = flate2::Crc::new();
        crc.update(body);
        let local = out.len() as u32;
        out.extend_from_slice(&[0x50, 0x4b, 0x03, 0x04, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        out.extend_from_slice(&crc.sum().to_le_bytes());
        out.extend_from_slice(&(body.len() as u32).to_le_bytes());
        out.extend_from_slice(&(body.len() as u32).to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name.as_bytes());
        out.extend_from_slice(body);
        central.extend_from_slice(&[0x50, 0x4b, 0x01, 0x02, 20, 3, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
        central.extend_from_slice(&crc.sum().to_le_bytes());
        central.extend_from_slice(&(body.len() as u32).to_le_bytes());
        central.extend_from_slice(&(body.len() as u32).to_le_bytes());
        central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        central.extend_from_slice(&[0, 0, 0, 0, 0, 0, 0, 0]);
        central.extend_from_slice(&(mode << 16).to_le_bytes());
        central.extend_from_slice(&local.to_le_bytes());
        central.extend_from_slice(name.as_bytes());
    }
    let at = out.len() as u32;
    let count = entries.len() as u16;
    out.extend_from_slice(&central);
    out.extend_from_slice(&[0x50, 0x4b, 0x05, 0x06, 0, 0, 0, 0]);
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&count.to_le_bytes());
    out.extend_from_slice(&(central.len() as u32).to_le_bytes());
    out.extend_from_slice(&at.to_le_bytes());
    out.extend_from_slice(&[0, 0]);
    out
}

fn scratch(name: &str) -> PathBuf {
    let dir = crate::paths::home().unwrap().join(format!("update-{name}"));
    let _ = fs::remove_dir_all(&dir);
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn script(says: &str) -> Vec<u8> {
    format!("#!/bin/sh\necho \"$@\" >> \"$(dirname \"$0\")/{says}\"\n").into_bytes()
}

struct Release {
    feed: Feed,
    dir: PathBuf,
    source: Source,
}

#[derive(Clone, Copy, PartialEq)]
enum Fault {
    None,
    Tampered,
    Forged,
    WrongApp,
    WrongSha,
    SharedOnly,
    OtherLane,
}

fn entry(feed: &Feed, path: &str, body: Vec<u8>, sha: Option<String>) -> serde_json::Value {
    let value = json!({
        "url": format!("{}/{path}", feed.base),
        "sha256": sha.unwrap_or_else(|| hex(&Sha256::digest(&body))),
        "size": body.len(),
    });
    feed.put(&format!("/{path}"), body);
    value
}

fn release(name: &str, platform: &str, version: &str, fault: Fault) -> Release {
    let feed = Feed::new();
    let dir = scratch(name);
    let wrong = (fault == Fault::WrongSha).then(|| hex(&Sha256::digest(b"other bytes")));
    let tar = tarball(&[
        ("p99", &script("p99-ran"), 0o755),
        ("p99-app", b"the new app", 0o755),
        ("p99.png", b"an icon", 0o644),
    ]);
    let folder = if is_lane(version) {
        format!("{APP}/{}/{version}", lane_of(platform))
    } else {
        format!("{APP}/{version}")
    };
    let mut platform_entry = entry(
        &feed,
        &format!("{folder}/p99-app-v{version}-{platform}.tar.gz"),
        tar,
        wrong.clone(),
    );
    let bundle = zip(&[
        ("P99.app/", b"", 0o40755),
        ("P99.app/Contents/MacOS/p99-app", b"the new app", 0o100755),
        ("P99.app/Contents/MacOS/p99", &script("p99-ran"), 0o100755),
        ("P99.app/Contents/Current", b"MacOS", 0o120755),
        ("__MACOSX/._P99.app", b"fork", 0o100644),
    ]);
    platform_entry["app"] = entry(
        &feed,
        &format!("{folder}/P99-macos-arm64.app.zip"),
        bundle,
        wrong.clone(),
    );
    platform_entry["bundle"] = entry(
        &feed,
        &format!("{APP}/windows/{version}/P99-{version}-setup.exe"),
        script("installer-ran"),
        wrong,
    );
    let app = if fault == Fault::WrongApp { "p99" } else { APP };
    let list = if is_lane(version) {
        json!({
            "version": format!("{BEFORE_LANES}+{version}"),
            "app": app,
            "lane": if fault == Fault::OtherLane { "macos" } else { lane_of(platform) },
            "release": version,
            "issued": ISSUED,
            "platforms": {platform: platform_entry},
        })
    } else {
        json!({
            "version": version,
            "app": app,
            "issued": ISSUED,
            "platforms": {platform: platform_entry},
            "releases": [{"version": "4.9.0", "platforms": {platform: platform_entry.clone()}}],
        })
    };
    let signer = if fault == Fault::Forged { OTHER } else { SEED };
    let path = if fault == Fault::SharedOnly {
        format!("{APP}/latest.json")
    } else {
        format!("{APP}/{platform}/{LIST}")
    };
    feed.list(&path, &list, &signer);
    if fault == Fault::Tampered {
        let raw = list.to_string().replace(version, "9.9.9").into_bytes();
        feed.put(&format!("/{path}"), raw);
    }
    let root = match platform {
        "macos-arm64" => dir.join("Applications").join(BUNDLE),
        "windows-x86_64" => dir.join("Programs").join("P99"),
        _ => dir.join(".local"),
    };
    let source = Source {
        feed: feed.base.clone(),
        key: sign::public(&SEED),
        platform: platform.to_owned(),
        running: RUNNING.to_owned(),
        exe: Some(root.join("bin").join("p99")),
        root: Some(root),
        staging: dir.join("staging"),
    };
    Release { feed, dir, source }
}

const LINUX: &str = "linux-x86_64";

#[test]
fn versions_compare_by_their_numbers_and_prerelease() {
    assert!(is_newer("5.1.0", "5.0.0"));
    assert!(is_newer("5.0.10", "5.0.9"));
    assert!(is_newer("5.0.0", "5.0.0-rc.1"));
    assert!(is_newer("5.0.0-rc.2", "5.0.0-rc.1"));
    assert!(!is_newer("5.0.0+build", "5.0.0"));
    assert!(!is_newer("5.0.0", "5.0.0"));
    assert!(!is_newer("nonsense", "5.0.0"));
}

#[test]
fn every_lane_version_is_newer_than_every_version_before_the_reset() {
    assert!(is_newer("1.0", "5.0.7"));
    assert!(is_newer("1.0", "99.99.99"));
    assert!(is_newer("1.1", "1.0"));
    assert!(is_newer("1.10", "1.9"));
    assert!(is_newer("2.0", "1.999"));
    assert!(!is_newer("5.0.7", "1.0"));
    assert!(!is_newer("5.0.8+1.0", "1.0"));
    assert!(!is_newer("5.0.7", "1.1"));
    assert!(!is_newer("1.0", "1.1"));
    assert!(!is_newer("1.0", "1.0"));
    assert!(is_lane("1.0") && !is_lane("5.0.7") && is_lane("1.0.0") && is_lane("1.7.1"));
    assert!(is_newer("1.7.1", "1.7"));
    assert!(is_newer("1.7.10", "1.7.9"));
    assert!(is_newer("1.8.0", "1.7.99"));
    assert!(!is_newer("1.7.0", "1.7"));
    assert!(!is_newer("1.7", "1.7.0"));
    assert!(!is_newer("1.0.0", "1.8"));
    assert!(is_newer("1.0.0", "5.0.7"));
    assert!(!is_newer("5.0.8+1.7.1", "1.7"));
}

fn with_running(source: &Source, running: &str) -> Source {
    Source {
        running: running.to_owned(),
        ..source.clone()
    }
}

#[test]
fn an_install_from_5_0_7_takes_the_first_lane_release_and_lane_installs_never_go_back() {
    let r = release("reset", LINUX, "1.0", Fault::None);
    let path = format!("/{APP}/{LINUX}/{LIST}");
    let list: serde_json::Value =
        serde_json::from_slice(r.feed.routes.lock().unwrap().get(&path).unwrap()).unwrap();
    let (version, url) = field::listed(&list, LINUX).unwrap().unwrap();
    assert_eq!(version, "5.0.8+1.0");
    assert!(field::is_newer(&version, "5.0.7"));
    assert!(field::is_newer(&version, "5.0.0"));
    assert!(
        url.ends_with(&format!("/{APP}/linux/1.0/p99-app-v1.0-{LINUX}.tar.gz")),
        "{url}"
    );
    assert!(field::version_parts("1.0").is_none());
    let from_5_0_7 = with_running(&r.source, "5.0.7");
    let checked = check(&from_5_0_7).unwrap();
    assert!(checked.available);
    assert_eq!(checked.latest, "1.0");
    let at_1_0 = with_running(&r.source, "1.0");
    assert!(!check(&at_1_0).unwrap().available);
    let next = release("reset-next", LINUX, "1.1", Fault::None);
    let next_list: serde_json::Value =
        serde_json::from_slice(next.feed.routes.lock().unwrap().get(&path).unwrap()).unwrap();
    let (old_sees, _) = field::listed(&next_list, LINUX).unwrap().unwrap();
    assert!(field::is_newer(&old_sees, "5.0.7"));
    let at_1_0 = with_running(&next.source, "1.0");
    assert!(check(&at_1_0).unwrap().available);
    assert_eq!(download_and_stage(&at_1_0).unwrap(), Some("1.1".to_owned()));
    let at_1_1 = with_running(&next.source, "1.1");
    let before = release("reset-before", LINUX, "5.0.7", Fault::None);
    assert!(
        !check(&with_running(&before.source, "1.1"))
            .unwrap()
            .available
    );
    assert_eq!(
        download_and_stage(&with_running(&before.source, "1.1")).unwrap(),
        None
    );
    assert!(!check(&at_1_1).unwrap().available);
    let left = at_1_1.staging.join("5.0.8+1.0");
    fs::create_dir_all(&left).unwrap();
    fs::write(
        left.join(READY),
        json!({"version": "5.0.8+1.0", "platform": LINUX, "kind": "tree", "path": "tree"})
            .to_string(),
    )
    .unwrap();
    assert_eq!(staged(&at_1_1), None);
    assert_eq!(apply_staged_at_start(&at_1_1).unwrap(), None);
    assert!(!left.exists());
}

#[test]
fn a_mac_on_5_0_7_takes_the_first_macos_lane_bundle() {
    let mac = "macos-arm64";
    let r = release("reset-mac", mac, "1.0", Fault::None);
    let path = format!("/{APP}/{mac}/{LIST}");
    let list: serde_json::Value =
        serde_json::from_slice(r.feed.routes.lock().unwrap().get(&path).unwrap()).unwrap();
    assert_eq!(list["lane"], "macos");
    let (version, url) = field::listed(&list, mac).unwrap().unwrap();
    assert!(field::is_newer(&version, "5.0.7"));
    assert!(url.ends_with("P99-macos-arm64.app.zip"), "{url}");
    let from_5_0_7 = with_running(&r.source, "5.0.7");
    assert_eq!(
        download_and_stage(&from_5_0_7).unwrap(),
        Some("1.0".to_owned())
    );
    assert_eq!(
        apply_staged_at_start(&from_5_0_7).unwrap(),
        Some("1.0".to_owned())
    );
    assert!(!check(&with_running(&r.source, "1.0")).unwrap().available);
}

#[test]
fn a_lane_list_served_for_another_lane_is_refused() {
    let r = release("other-lane", LINUX, "1.1", Fault::OtherLane);
    assert_eq!(
        check(&with_running(&r.source, "1.0")).unwrap_err(),
        "the release list isn't the linux lane's, so it was served at the wrong url"
    );
}

#[test]
fn a_release_that_is_not_newer_is_not_available_and_nothing_is_staged() {
    let r = release("latest", LINUX, RUNNING, Fault::None);
    let checked = check(&r.source).unwrap();
    assert_eq!(
        checked,
        Checked {
            current: RUNNING.to_owned(),
            latest: RUNNING.to_owned(),
            notes: format!("{}/{APP}/linux/{RUNNING}/NOTES.md", r.feed.base),
            available: false,
            issued: Some("2100-01-01".to_owned()),
        }
    );
    assert_eq!(download_and_stage(&r.source).unwrap(), None);
    assert_eq!(staged(&r.source), None);
    assert_eq!(auto_pass(&r.source, true), None);
    assert_eq!(auto_pass(&r.source, false), None);
}

#[test]
fn a_newer_release_is_available_from_the_platform_list_and_the_shared_one_is_not_read() {
    let r = release("available", LINUX, NEWER, Fault::None);
    let checked = check(&r.source).unwrap();
    assert!(checked.available);
    assert_eq!(checked.latest, NEWER);
    assert_eq!(
        r.feed.hits.lock().unwrap().first().map(String::as_str),
        Some(format!("/{APP}/{LINUX}/{LIST}").as_str())
    );
    let shared = release("shared", LINUX, NEWER, Fault::SharedOnly);
    assert_eq!(
        check(&shared.source).unwrap_err(),
        format!("no P99 release is published for {LINUX}")
    );
    let other = release("other-platform", "linux-arm64", NEWER, Fault::None);
    assert_eq!(
        check(&Source {
            platform: LINUX.to_owned(),
            ..other.source
        })
        .unwrap_err(),
        format!("no P99 release is published for {LINUX}")
    );
}

#[test]
fn a_changed_list_another_key_or_another_apps_list_is_refused() {
    for (name, fault, said) in [
        ("tampered", Fault::Tampered, minisign::BAD.to_owned()),
        ("forged", Fault::Forged, minisign::BAD.to_owned()),
        (
            "wrong-app",
            Fault::WrongApp,
            format!("the release list isn't {APP}'s, so it was served at the wrong url"),
        ),
    ] {
        let r = release(name, LINUX, NEWER, fault);
        assert_eq!(check(&r.source).unwrap_err(), said, "{name}");
        assert_eq!(download_and_stage(&r.source).unwrap_err(), said, "{name}");
        assert_eq!(staged(&r.source), None);
        assert_eq!(
            auto_pass(&r.source, true),
            Some(Outcome::Failed { why: said })
        );
    }
}

#[test]
fn a_download_whose_checksum_is_not_the_signed_one_stages_nothing() {
    let r = release("sha", LINUX, NEWER, Fault::WrongSha);
    assert_eq!(
        download_and_stage(&r.source).unwrap_err(),
        "the checksum doesn't match the published one"
    );
    assert_eq!(staged(&r.source), None);
    let left: Vec<_> = fs::read_dir(&r.source.staging)
        .unwrap()
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(left, ["lock"]);
}

#[test]
fn an_unreachable_feed_fails_and_a_packaged_install_is_refused_before_any_request() {
    let r = release("down", LINUX, NEWER, Fault::None);
    let down = Source {
        feed: "http://127.0.0.1:1".to_owned(),
        ..r.source.clone()
    };
    let said = format!("couldn't reach http://127.0.0.1:1/{APP}/{LINUX}/{LIST}");
    assert_eq!(check(&down).unwrap_err(), said);
    let packaged = Source {
        exe: Some(PathBuf::from("/usr/bin/p99")),
        ..r.source.clone()
    };
    assert_eq!(
        download_and_stage(&packaged).unwrap_err(),
        packaged_line(Path::new("/usr/bin/p99"))
    );
    assert!(r.feed.hits.lock().unwrap().is_empty());
}

#[test]
fn a_staged_linux_install_waits_for_the_next_start_and_then_lands_in_local() {
    let r = release("linux", LINUX, NEWER, Fault::None);
    let root = r.source.root.clone().unwrap();
    fs::create_dir_all(root.join("bin")).unwrap();
    fs::write(root.join("bin").join("p99-app"), "the old app").unwrap();
    assert_eq!(
        download_and_stage(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(staged(&r.source), Some(NEWER.to_owned()));
    assert_eq!(
        fs::read_to_string(root.join("bin/p99-app")).unwrap(),
        "the old app"
    );
    let hits = r.feed.hits.lock().unwrap().len();
    assert_eq!(
        download_and_stage(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(
        r.feed.hits.lock().unwrap().len(),
        hits + 2,
        "a second stage downloads nothing"
    );

    assert_eq!(
        apply_staged_at_start(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(
        fs::read_to_string(root.join("bin/p99-app")).unwrap(),
        "the new app"
    );
    assert_eq!(fs::read(root.join("bin/p99")).unwrap(), script("p99-ran"));
    assert_eq!(
        fs::read_to_string(root.join("share/p99/p99.png")).unwrap(),
        "an icon"
    );
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = fs::metadata(root.join("bin/p99"))
            .unwrap()
            .permissions()
            .mode();
        assert_eq!(mode & 0o777, 0o755);
        assert_eq!(
            fs::read_to_string(root.join("bin/p99-ran")).unwrap(),
            "skill install\n",
            "the new p99 refreshed the skill"
        );
    }
    assert_eq!(staged(&r.source), None);
    assert_eq!(apply_staged_at_start(&r.source).unwrap(), None);
    let after = Source {
        running: NEWER.to_owned(),
        ..r.source.clone()
    };
    assert_eq!(apply_staged_at_start(&after).unwrap(), None);
    assert!(!r.dir.join("staging").join(NEWER).exists());
}

#[test]
fn a_versioned_linux_install_lands_beside_the_running_one_and_drops_the_older() {
    let feed = Feed::new();
    let dir = scratch("versioned");
    let root = dir.join(".local");
    let versions = root.join("opt/p99");
    let launch = format!("#!/bin/sh\nexec \"$(dirname \"$0\")/../opt/p99/{NEWER}/p99\" \"$@\"\n");
    let (cli, lib) = (
        format!("opt/p99/{NEWER}/p99"),
        format!("opt/p99/{NEWER}/lib/libQt6Core.so.6"),
    );
    let tar = tarball(&[
        (&lib, b"qt", 0o644),
        (&cli, &script("p99-ran"), 0o755),
        ("bin/p99", launch.as_bytes(), 0o755),
        ("bin/p99-app", b"launches the new app", 0o755),
    ]);
    let path = format!("{APP}/{NEWER}/p99-app-v{NEWER}-{LINUX}.tar.gz");
    let list = json!({
        "version": NEWER,
        "app": APP,
        "issued": ISSUED,
        "platforms": {LINUX: entry(&feed, &path, tar, None)},
    });
    feed.list(&format!("{APP}/{LINUX}/{LIST}"), &list, &SEED);
    for (rel, body) in [
        (format!("{RUNNING}/p99"), "the running p99"),
        ("4.9.0/p99".to_owned(), "an older p99"),
        ("p99-app".to_owned(), "the 4.2.16 app"),
    ] {
        fs::create_dir_all(versions.join(&rel).parent().unwrap()).unwrap();
        fs::write(versions.join(rel), body).unwrap();
    }
    fs::create_dir_all(root.join("bin")).unwrap();
    fs::write(root.join("bin/p99"), "the running launcher").unwrap();
    let exe = versions.join(RUNNING).join("p99");
    assert_eq!(root_of(LINUX, &exe, None), Some(root.clone()));
    assert_eq!(root_of(LINUX, &versions.join("notes/p99"), None), None);
    let source = Source {
        feed: feed.base.clone(),
        key: sign::public(&SEED),
        platform: LINUX.to_owned(),
        running: RUNNING.to_owned(),
        exe: Some(exe),
        root: Some(root.clone()),
        staging: dir.join("staging"),
    };
    assert_eq!(launcher(&source, "p99"), Some(root.join("bin/p99")));
    assert_eq!(launcher(&source, "p99-app"), None);

    assert_eq!(download_and_stage(&source).unwrap(), Some(NEWER.to_owned()));
    assert_eq!(
        apply_staged_at_start(&source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(fs::read_to_string(root.join("bin/p99")).unwrap(), launch);
    assert_eq!(
        fs::read(versions.join(NEWER).join("p99")).unwrap(),
        script("p99-ran")
    );
    assert!(versions.join(NEWER).join("lib/libQt6Core.so.6").is_file());
    assert!(
        versions.join(RUNNING).join("p99").is_file(),
        "the running version stays"
    );
    assert!(
        !versions.join("4.9.0").exists(),
        "an older version is dropped"
    );
    assert!(
        versions.join("p99-app").is_file(),
        "only version folders are dropped"
    );
    #[cfg(unix)]
    assert_eq!(
        fs::read_to_string(versions.join(NEWER).join("p99-ran")).unwrap(),
        "skill install\n",
        "the launcher ran the new p99, which refreshed the skill"
    );
}

#[test]
fn a_linux_install_keeps_the_folder_it_runs_from_when_its_name_is_not_its_version() {
    let feed = Feed::new();
    let dir = scratch("bridged");
    let root = dir.join(".local");
    let versions = root.join("opt/p99");
    let launch = format!("#!/bin/sh\nexec \"$(dirname \"$0\")/../opt/p99/{NEWER}/p99\" \"$@\"\n");
    let cli = format!("opt/p99/{NEWER}/p99");
    let tar = tarball(&[
        (&cli, &script("p99-ran"), 0o755),
        ("bin/p99", launch.as_bytes(), 0o755),
        ("bin/p99-app", b"launches the new app", 0o755),
    ]);
    let path = format!("{APP}/{NEWER}/p99-app-v{NEWER}-{LINUX}.tar.gz");
    let list = json!({
        "version": NEWER,
        "app": APP,
        "issued": ISSUED,
        "platforms": {LINUX: entry(&feed, &path, tar, None)},
    });
    feed.list(&format!("{APP}/{LINUX}/{LIST}"), &list, &SEED);
    for rel in ["1.8/p99", "1.7/p99"] {
        fs::create_dir_all(versions.join(rel).parent().unwrap()).unwrap();
        fs::write(versions.join(rel), "a p99").unwrap();
    }
    fs::create_dir_all(root.join("bin")).unwrap();
    let exe = versions.join("1.8").join("p99");
    let source = Source {
        feed: feed.base.clone(),
        key: sign::public(&SEED),
        platform: LINUX.to_owned(),
        running: RUNNING.to_owned(),
        exe: Some(exe),
        root: Some(root.clone()),
        staging: dir.join("staging"),
    };
    assert_eq!(download_and_stage(&source).unwrap(), Some(NEWER.to_owned()));
    assert_eq!(
        apply_staged_at_start(&source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert!(versions.join(NEWER).join("p99").is_file());
    assert!(
        versions.join("1.8/p99").is_file(),
        "the folder this p99 runs from stays"
    );
    assert!(
        !versions.join("1.7").exists(),
        "an older version is dropped"
    );
}
#[test]
fn an_older_staged_version_is_dropped_at_start_not_applied() {
    let r = release("stale", LINUX, NEWER, Fault::None);
    download_and_stage(&r.source).unwrap();
    let newer = Source {
        running: "6.0.0".to_owned(),
        ..r.source.clone()
    };
    assert_eq!(staged(&newer), None);
    assert_eq!(apply_staged_at_start(&newer).unwrap(), None);
    assert!(!r.source.staging.join(NEWER).exists());
    assert!(!r.source.root.unwrap().join("bin/p99-app").exists());
}

#[test]
fn auto_on_stages_silently_and_auto_off_only_says_a_version_is_available() {
    let r = release("auto", LINUX, NEWER, Fault::None);
    assert_eq!(
        auto_pass(&r.source, false),
        Some(Outcome::Available {
            version: NEWER.to_owned()
        })
    );
    assert_eq!(staged(&r.source), None);
    assert_eq!(
        auto_pass(&r.source, true),
        Some(Outcome::Staged {
            version: NEWER.to_owned()
        })
    );
    assert_eq!(staged(&r.source), Some(NEWER.to_owned()));
    assert_eq!(EVERY, Duration::from_secs(21_600));
}

#[cfg(unix)]
#[test]
fn a_mac_bundle_is_swapped_whole_and_nothing_is_left_beside_it() {
    let r = release("mac", "macos-arm64", NEWER, Fault::None);
    let bundle = r.source.root.clone().unwrap();
    fs::create_dir_all(bundle.join("Contents/MacOS")).unwrap();
    fs::write(bundle.join("Contents/MacOS/p99-app"), "the old app").unwrap();
    fs::write(bundle.join("Contents/MacOS/gone"), "an old file").unwrap();
    assert_eq!(
        download_and_stage(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(
        apply_staged_at_start(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(
        fs::read_to_string(bundle.join("Contents/MacOS/p99-app")).unwrap(),
        "the new app"
    );
    assert!(!bundle.join("Contents/MacOS/gone").exists());
    assert_eq!(
        fs::read_link(bundle.join("Contents/Current")).unwrap(),
        Path::new("MacOS")
    );
    assert_eq!(
        fs::read_to_string(bundle.join("Contents/MacOS/p99-ran")).unwrap(),
        "skill install\n"
    );
    let mut beside: Vec<_> = fs::read_dir(bundle.parent().unwrap())
        .unwrap()
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    beside.sort();
    assert_eq!(beside, [BUNDLE]);
}

#[cfg(unix)]
#[test]
fn a_windows_installer_is_run_silently_once_at_start() {
    let r = release("windows", "windows-x86_64", NEWER, Fault::None);
    assert_eq!(
        download_and_stage(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    assert_eq!(
        apply_staged_at_start(&r.source).unwrap(),
        Some(NEWER.to_owned())
    );
    let ran = r.source.staging.join(NEWER).join("installer-ran");
    for _ in 0..100 {
        if ran.exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(fs::read_to_string(&ran).unwrap(), "/S\n");
    assert_eq!(apply_staged_at_start(&r.source).unwrap(), None);
}

#[cfg(unix)]
#[test]
fn a_windows_installer_the_app_starts_opens_it_again() {
    let mut r = release("windows-app", "windows-x86_64", NEWER, Fault::None);
    r.source.exe = Some(r.source.root.clone().unwrap().join("p99-app.exe"));
    download_and_stage(&r.source).unwrap();
    apply_staged_at_start(&r.source).unwrap();
    let ran = r.source.staging.join(NEWER).join("installer-ran");
    for _ in 0..100 {
        if ran.exists() {
            break;
        }
        std::thread::sleep(Duration::from_millis(20));
    }
    assert_eq!(fs::read_to_string(&ran).unwrap(), "/S /OPEN\n");
}

#[test]
fn the_shipped_source_reads_test_overrides_only_in_a_debug_build() {
    let env = |name: &str| match name {
        "P99_UPDATE_TEST_FEED" => Some("http://127.0.0.1:9/".to_owned()),
        "P99_UPDATE_TEST_KEY" => Some("RWQtest".to_owned()),
        "P99_UPDATE_TEST_EXE" => Some("/home/ada/.local/bin/p99".to_owned()),
        _ => None,
    };
    let debug = source(true, env);
    assert_eq!(debug.feed, "http://127.0.0.1:9");
    assert_eq!(debug.key, "RWQtest");
    assert_eq!(debug.exe, Some(PathBuf::from("/home/ada/.local/bin/p99")));
    if platform() == LINUX {
        assert_eq!(debug.root, Some(PathBuf::from("/home/ada/.local")));
    }
    let release = source(false, env);
    assert_eq!(release.feed, FEED);
    assert_eq!(release.key, RELEASE_KEY);
    assert_eq!(release.exe, std::env::current_exe().ok());
    assert_eq!(release.staging, crate::local::data_dir().join("update"));
    assert_eq!(
        root_of(LINUX, Path::new("/x/target/release/p99"), None),
        None,
        "a build folder isn't an install"
    );
}

#[test]
fn a_version_the_sync_process_stages_is_what_the_open_app_reads_and_restarts_into() {
    let next = "1.99.0";
    let r = release("waiting", LINUX, next, Fault::None);
    let here = Source {
        running: crate::VERSION.to_owned(),
        staging: crate::local::data_dir().join("update"),
        ..r.source.clone()
    };
    assert_eq!(
        auto_pass(&here, true),
        Some(Outcome::Staged {
            version: next.to_owned()
        })
    );
    let config = r.dir.join("config.toml");
    fs::write(&config, "").unwrap();
    let core = crate::api::Core::open(
        crate::api::OpenOptions {
            config: Some(config),
            data: Some(r.dir.join("data")),
            offline: true,
        },
        |_| {},
    )
    .unwrap();
    let state = core.update_state();
    assert_eq!(state.staged.as_deref(), Some(next));
    assert_eq!(state.available, None);
    assert_eq!(state.running, crate::VERSION);
    assert_eq!(apply_staged_at_start(&here).unwrap().as_deref(), Some(next));
    assert_eq!(
        fs::read(r.source.root.clone().unwrap().join("bin/p99-app")).unwrap(),
        b"the new app"
    );
    assert_eq!(core.update_state().staged, None);
}

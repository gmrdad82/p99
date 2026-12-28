use std::fs;
use std::path::PathBuf;
use std::process::Command;

use base64::Engine;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{Ed25519KeyPair, KeyPair};
use serde_json::Value;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn read(name: &str) -> String {
    fs::read_to_string(root().join("ui/package/windows").join(name)).unwrap()
}

fn scratch(name: &str) -> PathBuf {
    let dir = root()
        .join("tmp/windows-package-test")
        .join(format!("{name}-{}", std::process::id()));
    fs::create_dir_all(&dir).unwrap();
    dir
}

fn throwaway_key() -> (String, String) {
    let seed = [7u8; 32];
    let id = [9u8; 8];
    let pair = Ed25519KeyPair::from_seed_unchecked(&seed).unwrap();
    let public = pair.public_key().as_ref();
    let secret = [b"Ed\0\0B2", &[0u8; 48][..], &id, &seed, public, &[0u8; 32]].concat();
    (
        STANDARD.encode(secret),
        STANDARD.encode([b"Ed", &id[..], public].concat()),
    )
}

#[test]
fn every_download_is_pinned_by_size_and_checksum() {
    let list = read("downloads.txt");
    let mut names = Vec::new();
    for line in list.lines().filter(|line| !line.starts_with('#')) {
        let parts: Vec<&str> = line.split_whitespace().collect();
        let [name, sum, bytes, url] = parts[..] else {
            panic!("{line}");
        };
        assert!(
            sum.len() == 64 && sum.bytes().all(|b| b.is_ascii_hexdigit()),
            "{name}"
        );
        assert!(bytes.parse::<u64>().unwrap() > 0, "{name}");
        assert!(url.starts_with("https://"), "{name}");
        assert!(!names.contains(&name), "{name} is there twice");
        names.push(name);
    }
    let qt = read("package")
        .lines()
        .find_map(|line| line.strip_prefix("QT=").map(str::to_owned))
        .unwrap();
    assert!(read("fetch").contains(&format!("\nQT={qt}\n")));
    for line in list.lines().filter(|line| line.contains("download.qt.io")) {
        assert!(line.contains(&format!("/{qt}-")), "{line} is not Qt {qt}");
    }
}

#[test]
fn a_download_that_is_not_the_pinned_file_is_refused() {
    let dir = scratch("fetch");
    let kit = dir.join("kit");
    fs::create_dir_all(kit.join("downloads")).unwrap();
    fs::write(kit.join("downloads/one.zip"), "another file").unwrap();
    let list = dir.join("downloads.txt");
    fs::write(
        &list,
        format!(
            "one.zip {} 12 https://example.com/one.zip\n",
            "0".repeat(64)
        ),
    )
    .unwrap();
    let out = Command::new("bash")
        .arg(root().join("ui/package/windows/fetch"))
        .arg("--offline")
        .env("P99_WINDOWS_KIT", &kit)
        .env("P99_WINDOWS_DOWNLOADS", &list)
        .output()
        .unwrap();
    assert!(!out.status.success());
    let said = String::from_utf8_lossy(&out.stderr);
    assert!(said.contains("is not the pinned file"), "{said}");
    assert!(!kit.join("downloads/one.zip.unpacked").exists());
    fs::remove_dir_all(&dir).unwrap();
}

#[test]
fn the_signed_windows_list_names_the_installer_as_its_bundle() {
    let version = p99_core::lane::WINDOWS;
    let dir = scratch("sign");
    let out = dir.join(version);
    let folder = format!("p99-app/windows/{version}");
    let setup = format!("{folder}/P99-{version}-setup.exe");
    fs::create_dir_all(out.join(&folder)).unwrap();
    fs::write(out.join(&setup), "the installer").unwrap();
    fs::write(out.join(&folder).join("NOTES.md"), "Notes\n").unwrap();
    let (secret, public) = throwaway_key();
    let done = Command::new("bash")
        .arg(root().join("ui/package/sign"))
        .arg("windows")
        .arg(&out)
        .env("RELEASE_SIGNING_KEY", secret)
        .env("P99_RELEASE_PUBLIC", public)
        .env("P99_RELEASES_BASE", "https://releases.example.com")
        .output()
        .unwrap();
    assert!(
        done.status.success(),
        "{}",
        String::from_utf8_lossy(&done.stderr)
    );
    let said = String::from_utf8(done.stdout).unwrap();
    let list = "p99-app/windows-x86_64/release.json";
    let read: Value = serde_json::from_str(&fs::read_to_string(out.join(list)).unwrap()).unwrap();
    assert_eq!(read["lane"], "windows");
    assert_eq!(read["release"], version);
    let entry = &read["platforms"]["windows-x86_64"];
    assert_eq!(
        entry["bundle"]["url"],
        format!("https://releases.example.com/{setup}")
    );
    assert_eq!(entry["bundle"]["size"], 13);
    assert_eq!(entry["bundle"]["sha256"].as_str().unwrap().len(), 64);
    for file in [&setup, list] {
        assert!(out.join(format!("{file}.minisig")).is_file(), "{file}");
        assert!(said.contains(file), "{file}");
    }
    assert!(!out.join("p99-app/windows-x86_64/latest.json").exists());
    assert!(!said.contains("latest.json"));
    fs::remove_dir_all(&dir).unwrap();
}

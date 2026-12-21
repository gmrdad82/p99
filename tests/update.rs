use std::path::PathBuf;
use std::sync::{Arc, Mutex};

use base64::Engine as _;
use base64::engine::general_purpose::STANDARD;
use ring::signature::{Ed25519KeyPair, KeyPair};
use serde_json::json;
use sha2::{Digest, Sha256};

use crate::home::{Home, Out};
use crate::stub::Reply;

const RUNNING: &str = p99_core::VERSION;
const NEWER: &str = "1.99";
const SEED: [u8; 32] = [71; 32];
const OTHER: [u8; 32] = [72; 32];
const ISSUED: u64 = 4_102_444_800;

type Routes = Arc<Mutex<Vec<(String, Vec<u8>)>>>;

#[derive(Clone, Copy, PartialEq)]
enum Fault {
    None,
    Tampered,
    Forged,
    WrongSha,
    Down,
}

fn public(seed: &[u8; 32]) -> String {
    let pair = Ed25519KeyPair::from_seed_unchecked(seed).unwrap();
    let mut raw = b"Ed".to_vec();
    raw.extend_from_slice(&seed[..8]);
    raw.extend_from_slice(pair.public_key().as_ref());
    STANDARD.encode(raw)
}

fn minisig(seed: &[u8; 32], raw: &[u8]) -> Vec<u8> {
    let pair = Ed25519KeyPair::from_seed_unchecked(seed).unwrap();
    let sig = pair.sign(&p99_core::update::blake2b512(raw));
    let trusted = format!("timestamp:{ISSUED}\tfile:p99-app/latest.json");
    let mut line = b"ED".to_vec();
    line.extend_from_slice(&seed[..8]);
    line.extend_from_slice(sig.as_ref());
    let mut signed = sig.as_ref().to_vec();
    signed.extend_from_slice(trusted.as_bytes());
    format!(
        "untrusted comment: test\n{}\ntrusted comment: {trusted}\n{}\n",
        STANDARD.encode(line),
        STANDARD.encode(pair.sign(&signed).as_ref())
    )
    .into_bytes()
}

fn crc32(bytes: &[u8]) -> u32 {
    let mut crc = !0u32;
    for byte in bytes {
        crc ^= u32::from(*byte);
        for _ in 0..8 {
            crc = if crc & 1 == 1 {
                (crc >> 1) ^ 0xedb8_8320
            } else {
                crc >> 1
            };
        }
    }
    !crc
}

fn gzip(raw: &[u8]) -> Vec<u8> {
    let mut out = vec![0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255];
    let mut blocks = raw.chunks(65_535).peekable();
    if blocks.peek().is_none() {
        out.extend_from_slice(&[1, 0, 0, 0xff, 0xff]);
    }
    while let Some(block) = blocks.next() {
        out.push(u8::from(blocks.peek().is_none()));
        let len = block.len() as u16;
        out.extend_from_slice(&len.to_le_bytes());
        out.extend_from_slice(&(!len).to_le_bytes());
        out.extend_from_slice(block);
    }
    out.extend_from_slice(&crc32(raw).to_le_bytes());
    out.extend_from_slice(&(raw.len() as u32).to_le_bytes());
    out
}

fn tarball(files: &[(&str, &[u8])]) -> Vec<u8> {
    let mut raw = Vec::new();
    for (name, body) in files {
        let mut header = [0u8; 512];
        header[..name.len()].copy_from_slice(name.as_bytes());
        header[100..108].copy_from_slice(b"0000755\0");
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
    raw.resize(raw.len() + 1024, 0);
    gzip(&raw)
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

const NEW_P99: &[u8] =
    b"#!/bin/sh\necho \"$@\" >> \"$(dirname \"$0\")/skill-ran\"\necho \"p99 1.99 (linux)\"\n";

struct Release {
    home: Home,
    exe: PathBuf,
    feed: String,
    key: String,
}

fn release(name: &str, version: &str, fault: Fault) -> Release {
    let platform = p99_core::update::platform();
    let archive = tarball(&[("p99", NEW_P99), ("p99-app", b"the new app")]);
    let sha = if fault == Fault::WrongSha {
        hex(&Sha256::digest(b"other bytes"))
    } else {
        hex(&Sha256::digest(&archive))
    };
    let tail = format!("/p99-app/{version}/p99-app-v{version}-{platform}.tar.gz");
    let routes: Routes = Arc::default();
    let shared = Arc::clone(&routes);
    let home = Home::new(name, move |req| {
        shared
            .lock()
            .unwrap()
            .iter()
            .find(|(path, _)| *path == req.path)
            .map_or_else(
                || Reply::raw(404, "", b""),
                |(_, body)| Reply::raw(200, "application/octet-stream", body),
            )
    });
    let base = home.stub.base.clone();
    let list = json!({
        "version": format!("{}+{version}", p99_core::update::BEFORE_LANES),
        "app": "p99-app",
        "lane": p99_core::update::lane_of(platform),
        "release": version,
        "issued": ISSUED,
        "platforms": {platform: {"url": format!("{base}{tail}"), "sha256": sha, "size": archive.len()}},
    })
    .to_string()
    .into_bytes();
    let signature = minisig(
        if fault == Fault::Forged {
            &OTHER
        } else {
            &SEED
        },
        &list,
    );
    let served = if fault == Fault::Tampered {
        String::from_utf8(list)
            .unwrap()
            .replace(version, "1.98")
            .into_bytes()
    } else {
        list
    };
    let path = format!("/p99-app/{platform}/{}", p99_core::update::LIST);
    *routes.lock().unwrap() = vec![
        (format!("{path}.minisig"), signature),
        (path, served),
        (tail, archive),
    ];
    let bin = home.dir.join(".local").join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let exe = bin.join("p99");
    std::fs::write(&exe, "the old p99").unwrap();
    Release {
        home,
        exe,
        feed: if fault == Fault::Down {
            "http://127.0.0.1:1".to_owned()
        } else {
            base
        },
        key: public(&SEED),
    }
}

impl Release {
    fn run(&self, args: &[&str]) -> Out {
        self.run_as(args, self.exe.to_str().unwrap())
    }

    fn run_as(&self, args: &[&str], exe: &str) -> Out {
        let mut all = vec!["update"];
        all.extend_from_slice(args);
        self.home.p99_env(
            &all,
            &[
                ("P99_UPDATE_TEST_FEED", &self.feed),
                ("P99_UPDATE_TEST_KEY", &self.key),
                ("P99_UPDATE_TEST_EXE", exe),
            ],
        )
    }

    fn kept(&self) {
        assert_eq!(std::fs::read(&self.exe).unwrap(), b"the old p99");
        assert!(!self.exe.with_file_name("p99-app").exists());
    }
}

#[test]
fn update_a_release_that_is_not_newer_leaves_everything_as_it_is() {
    let r = release("update-latest", RUNNING, Fault::None);
    let out = r.run(&[]);
    out.ok();
    assert_eq!(out.stdout, format!("p99 {RUNNING} is the latest\n"));
    r.kept();
}

#[test]
fn update_check_names_the_release_and_installs_nothing() {
    let r = release("update-check", NEWER, Fault::None);
    let out = r.run(&["--check"]);
    out.ok();
    assert_eq!(
        out.stdout,
        format!("p99 {NEWER} is out; p99 update installs it\n")
    );
    let out = r.run(&["--check", "--json"]);
    out.ok();
    let said = out.json();
    assert_eq!(said["status"], "available");
    assert_eq!(said["running"], RUNNING);
    assert_eq!(said["version"], NEWER);
    assert_eq!(said["issued"], "2100-01-01");
    assert_eq!(said["window"], serde_json::Value::Null);
    r.kept();
}

#[cfg(target_os = "linux")]
#[test]
fn update_a_newer_release_installs_the_whole_install_and_refreshes_the_skill() {
    let r = release("update-install", NEWER, Fault::None);
    let out = r.run(&["--json"]);
    out.ok();
    let said = out.json();
    assert_eq!(said["status"], "installed");
    assert_eq!(said["version"], NEWER);
    assert_eq!(std::fs::read(&r.exe).unwrap(), NEW_P99);
    assert_eq!(
        std::fs::read_to_string(r.exe.with_file_name("p99-app")).unwrap(),
        "the new app"
    );
    assert_eq!(
        std::fs::read_to_string(r.exe.with_file_name("skill-ran")).unwrap(),
        "skill install\n"
    );
    let staging = r.home.dir.join("data").join("p99").join("update");
    let left: Vec<String> = std::fs::read_dir(&staging)
        .unwrap()
        .flatten()
        .map(|entry| entry.file_name().to_string_lossy().into_owned())
        .collect();
    assert_eq!(left, ["lock"], "the staged copy stays after install");
}

#[cfg(target_os = "linux")]
#[test]
fn update_says_it_updated_in_words_and_names_deploy() {
    let r = release("update-words", NEWER, Fault::None);
    let out = r.run(&[]);
    out.ok();
    assert_eq!(
        out.stdout,
        format!("updated p99 {RUNNING} to {NEWER}; p99 deploy carries the new Worker\n")
    );
}

#[test]
fn update_a_changed_or_forged_list_is_refused_and_the_old_install_kept() {
    for (name, fault) in [
        ("update-tampered", Fault::Tampered),
        ("update-forged", Fault::Forged),
    ] {
        let r = release(name, NEWER, fault);
        r.run(&[]).refused(&format!(
            "the release list's signature does not verify; p99 {RUNNING} was kept"
        ));
        r.kept();
    }
}

#[cfg(target_os = "linux")]
#[test]
fn update_an_archive_whose_sha256_is_not_the_signed_one_is_refused() {
    let r = release("update-sha", NEWER, Fault::WrongSha);
    r.run(&[]).refused(&format!(
        "the checksum does not match the published one; p99 {RUNNING} was kept"
    ));
    r.kept();
}

#[test]
fn update_a_server_that_cannot_be_reached_changes_nothing() {
    let r = release("update-down", NEWER, Fault::Down);
    let platform = p99_core::update::platform();
    r.run(&[]).refused(&format!(
        "couldn't reach http://127.0.0.1:1/p99-app/{platform}/release.json; p99 {RUNNING} was kept"
    ));
    r.kept();
}

#[test]
fn update_a_binary_under_a_package_managers_folder_is_refused_before_any_request() {
    let r = release("update-packaged", NEWER, Fault::None);
    for exe in [
        "/usr/bin/p99",
        "/nix/store/abc-p99/bin/p99",
        "/snap/p99/1/bin/p99",
        "/app/bin/p99",
    ] {
        r.run_as(&[], exe).refused(&format!(
            "{exe} is under a package manager's folder; update p99 with that package manager"
        ));
    }
    assert!(
        r.home.stub.seen().is_empty(),
        "a package-managed path made a request"
    );
}

#[test]
fn update_auto_is_off_until_turned_on_and_reads_back() {
    let r = release("update-auto", NEWER, Fault::None);
    assert_eq!(r.run(&["--auto"]).stdout, "auto-update off\n");
    r.run(&["auto", "on"]).ok();
    assert_eq!(r.run(&["--auto"]).stdout, "auto-update on\n");
    let shown = r.run(&["auto", "--json"]);
    shown.ok();
    assert_eq!(shown.json(), json!({"auto_update": true}));
    r.run(&["--auto", "off"]).ok();
    assert_eq!(r.run(&["auto"]).stdout, "auto-update off\n");
    r.run(&["auto", "maybe"]).clap("invalid value 'maybe'");
    r.run(&["--now"]).clap("unexpected argument '--now' found");
    assert!(r.home.stub.seen().is_empty(), "the switch asked the feed");
    r.kept();
}

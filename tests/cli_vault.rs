#![cfg(unix)]

use crate::fake;
use crate::home;
use crate::stub;

use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};

use serde_json::json;

use home::Home;
use stub::{KEY, Reply, Stub, summary};

const REF: &str = "op://Example/p99/key";

fn fake_op(dir: &Path, body: &str) -> PathBuf {
    let bin = dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let file = bin.join("op");
    std::fs::write(
        &file,
        format!("#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$(dirname \"$0\")/asked\"\n{body}\n"),
    )
    .unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
    bin
}

fn vaulted(name: &str) -> Home {
    let stub = Stub::new(|req| {
        if req.is("GET", "/_p99/v1/issues") {
            Reply::ok(
                json!({"issues": [summary(1, "Checkout fails", "2026-10-01T09:30:00.000Z")], "next_cursor": null}),
            )
        } else {
            fake::any(req)
        }
    });
    let text =
        home::config(&stub.base).replace(&format!("key = \"{KEY}\""), &format!("key = \"{REF}\""));
    Home::with_config(name, stub, &text)
}

fn path_with(bin: &Path) -> String {
    format!("{}:/usr/bin:/bin", bin.display())
}

#[test]
fn a_key_kept_in_the_vault_is_read_with_op_and_signs_every_call() {
    let h = vaulted("vault-read");
    let bin = fake_op(
        &h.dir,
        &format!(
            "if [ \"$1\" = read ] && [ \"$3\" = \"{REF}\" ]; then printf '%s' '{KEY}'; else exit 9; fi"
        ),
    );
    let out = h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))]);
    out.ok();
    assert_eq!(out.json()["issues"][0]["title"], "Checkout fails");
    let calls = h.stub.seen();
    assert!(!calls.is_empty());
    assert!(
        calls.iter().all(|c| c.signed),
        "every call signs with the key the vault tool gave"
    );
    let asked = std::fs::read_to_string(bin.join("asked")).unwrap();
    assert_eq!(asked, format!("read --no-newline {REF}\n"));
}

#[test]
fn a_vault_value_with_a_trailing_newline_does_not_sign() {
    let h = vaulted("vault-newline");
    let bin = fake_op(&h.dir, &format!("printf '%s\\n' '{KEY}'"));
    let out = h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))]);
    assert!(!h.stub.seen().is_empty(), "{}", out.stderr);
    assert!(
        h.stub.seen().iter().all(|c| !c.signed),
        "a key with a newline is not the key: {}",
        out.stderr
    );
}

#[test]
fn op_refusing_names_the_reference_and_what_op_said() {
    let h = vaulted("vault-refused");
    let bin = fake_op(
        &h.dir,
        "echo '[ERROR] 2026/10/22 09:30:00 could not read secret' >&2\nexit 1",
    );
    h.p99_env(&["list"], &[("PATH", &path_with(&bin))])
        .refused(&format!(
            "{REF}: [ERROR] 2026/10/22 09:30:00 could not read secret"
        ));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn op_answering_bytes_that_are_not_text_is_refused() {
    let h = vaulted("vault-bytes");
    let bin = fake_op(&h.dir, "printf '\\377\\376'");
    h.p99_env(&["list"], &[("PATH", &path_with(&bin))])
        .refused(&format!("{REF}: not UTF-8"));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn without_op_installed_the_reference_says_to_install_it() {
    let h = vaulted("vault-missing");
    let empty = h.dir.join("empty");
    std::fs::create_dir_all(&empty).unwrap();
    let out = h.p99_env(&["list"], &[("PATH", empty.to_str().unwrap())]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.starts_with(&format!("p99: {REF}: "))
            && out.stderr.ends_with("; is the op command installed?\n"),
        "{}",
        out.stderr
    );
    assert!(out.stdout.is_empty());
    assert!(h.stub.seen().is_empty());
}

#[test]
fn a_plain_key_never_runs_op() {
    let h = Home::new("vault-plain", |req| {
        if req.is("GET", "/_p99/v1/issues") {
            Reply::ok(json!({"issues": [], "next_cursor": null}))
        } else {
            fake::any(req)
        }
    });
    let bin = fake_op(&h.dir, "exit 9");
    let out = h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))]);
    out.ok();
    assert!(!bin.join("asked").exists(), "op ran for a plain key");
    assert!(h.stub.seen().iter().all(|c| c.signed));
}

const GH_REF: &str = "op://Example/github/token";

fn github_set(h: &Home, bin: &Path) -> home::Out {
    h.p99_env(
        &[
            "github",
            "set",
            "shop.example.com",
            "--repo",
            "acme/shop",
            "--token-ref",
            GH_REF,
        ],
        &[("PATH", &path_with(bin))],
    )
}

#[test]
fn a_github_token_kept_in_the_vault_is_read_with_op_and_trimmed() {
    let h = Home::new("vault-gh-read", fake::any);
    let bin = fake_op(
        &h.dir,
        &format!(
            "if [ \"$1\" = read ] && [ \"$3\" = \"{GH_REF}\" ]; then printf ' ghp_vaulted \\n'; else exit 9; fi"
        ),
    );
    github_set(&h, &bin).ok();
    let asked = std::fs::read_to_string(bin.join("asked")).unwrap();
    assert_eq!(asked, format!("read --no-newline {GH_REF}\n"));
    let repo = h.stub.call("GET", "/gh/repos/acme/shop");
    assert_eq!(repo.header("authorization"), Some("Bearer ghp_vaulted"));
    let stored = h
        .stub
        .calls("PUT", "/cf/accounts/acc1/workers/scripts/p99/secrets");
    let tokens: Vec<_> = stored
        .iter()
        .map(|c| c.json())
        .filter(|j| {
            j["name"]
                .as_str()
                .is_some_and(|n| n.starts_with("GITHUB_TOKEN_"))
        })
        .collect();
    assert_eq!(tokens.len(), 1, "{tokens:?}");
    assert_eq!(tokens[0]["text"], "ghp_vaulted");
    assert!(stored.iter().all(|c| c.json()["text"] != " ghp_vaulted \n"));
}

#[test]
fn a_github_token_the_vault_holds_empty_is_refused_before_github_is_asked() {
    let h = Home::new("vault-gh-empty", fake::any);
    let bin = fake_op(&h.dir, "printf ' \\n\\t'");
    github_set(&h, &bin).refused(&format!("{GH_REF} is empty"));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn a_github_token_op_refuses_names_the_reference_and_what_op_said() {
    let h = Home::new("vault-gh-refused", fake::any);
    let bin = fake_op(
        &h.dir,
        "echo '[ERROR] \"github\" is not an item in the \"Example\" vault' >&2\nexit 1",
    );
    github_set(&h, &bin).refused(&format!(
        "{GH_REF}: [ERROR] \"github\" is not an item in the \"Example\" vault"
    ));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn a_github_token_without_op_installed_says_to_install_it() {
    let h = Home::new("vault-gh-missing", fake::any);
    let empty = h.dir.join("empty");
    std::fs::create_dir_all(&empty).unwrap();
    let out = h.p99_env(
        &[
            "github",
            "set",
            "shop.example.com",
            "--repo",
            "acme/shop",
            "--token-ref",
            GH_REF,
        ],
        &[("PATH", empty.to_str().unwrap())],
    );
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.starts_with(&format!("p99: {GH_REF}: "))
            && out.stderr.ends_with("; is the op command installed?\n"),
        "{}",
        out.stderr
    );
    assert!(h.stub.seen().is_empty());
}

#[test]
fn a_github_token_the_vault_gives_that_is_not_utf8_is_refused_before_github_is_asked() {
    let h = Home::new("vault-gh-bytes", fake::any);
    let bin = fake_op(&h.dir, "printf 'ghp_\\377'");
    github_set(&h, &bin).refused(&format!("{GH_REF}: not UTF-8"));
    assert!(h.stub.seen().is_empty());
}

const SECRET_REF: &str = "secret:p99-key";

fn listing() -> Stub {
    Stub::new(|req| {
        if req.is("GET", "/_p99/v1/issues") {
            Reply::ok(
                json!({"issues": [summary(1, "Checkout fails", "2026-10-01T09:30:00.000Z")], "next_cursor": null}),
            )
        } else {
            fake::any(req)
        }
    })
}

fn secreted(name: &str, reference: &str, command: Option<&str>) -> Home {
    let stub = listing();
    let mut text = home::config(&stub.base).replace(
        &format!("key = \"{KEY}\""),
        &format!("key = \"{reference}\""),
    );
    if let Some(command) = command {
        text.push_str(&format!("\n[secrets]\ncommand = {command}\n"));
    }
    Home::with_config(name, stub, &text)
}

fn fake_tool(dir: &Path, tool: &str, body: &str) -> PathBuf {
    let bin = dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let file = bin.join(tool);
    std::fs::write(
        &file,
        format!("#!/bin/sh\nprintf '%s\\n' \"$*\" >> \"$(dirname \"$0\")/asked\"\n{body}\n"),
    )
    .unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
    bin
}

const PASS: &str = r#"["fake-pass", "show", "p99/{name}"]"#;

#[test]
fn a_key_named_secret_is_read_once_through_the_secret_command_and_signs_every_call() {
    let h = secreted("secret-read", SECRET_REF, Some(PASS));
    let bin = fake_tool(
        &h.dir,
        "fake-pass",
        &format!(
            "if [ \"$1\" = show ] && [ \"$2\" = p99/p99-key ]; then echo '{KEY}'; else exit 9; fi"
        ),
    );
    let out = h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))]);
    out.ok();
    assert_eq!(out.json()["issues"][0]["title"], "Checkout fails");
    let calls = h.stub.seen();
    assert!(!calls.is_empty());
    assert!(calls.iter().all(|c| c.signed));
    assert!(!out.stdout.contains(KEY) && !out.stderr.contains(KEY));
    let asked = std::fs::read_to_string(bin.join("asked")).unwrap();
    assert_eq!(asked, "show p99/p99-key\n");
    assert!(!h.config().contains(KEY));
}

#[test]
fn the_secret_command_refusing_names_the_reference_and_what_it_said() {
    let h = secreted("secret-refused", SECRET_REF, Some(PASS));
    let bin = fake_tool(
        &h.dir,
        "fake-pass",
        "echo 'p99/p99-key is not in the password store' >&2\nexit 1",
    );
    h.p99_env(&["list"], &[("PATH", &path_with(&bin))])
        .refused(&format!(
            "{SECRET_REF}: p99/p99-key is not in the password store"
        ));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn without_the_tool_installed_the_reference_says_to_install_it() {
    let h = secreted("secret-missing", SECRET_REF, Some(PASS));
    let empty = h.dir.join("empty");
    std::fs::create_dir_all(&empty).unwrap();
    let out = h.p99_env(&["list"], &[("PATH", empty.to_str().unwrap())]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr.starts_with(&format!("p99: {SECRET_REF}: "))
            && out.stderr.ends_with("; is fake-pass installed?\n"),
        "{}",
        out.stderr
    );
    assert!(h.stub.seen().is_empty());
}

#[test]
fn a_secret_name_with_no_command_set_says_how_to_set_one() {
    let h = secreted("secret-unset", SECRET_REF, None);
    h.p99(&["list"]).refused(&format!(
        "{SECRET_REF}: needs a secret command: set [secrets] command in the config, such as [\"pass\", \"show\", \"{{name}}\"]"
    ));
    assert!(h.stub.seen().is_empty());
}

#[test]
fn an_older_config_naming_its_keys_the_old_way_upgrades_once_and_keeps_reading_them() {
    let legacy = format!("{}p99-key", p99::vault::LEGACY);
    let tool = p99::vault::LEGACY.trim_end_matches(':');
    let h = secreted("secret-legacy", &legacy, None);
    let bin = fake_tool(
        &h.dir,
        tool,
        "if [ \"$1\" = run ] && [ \"$2\" = p99-key ] && [ \"$3\" = P99_SECRET_VALUE ] && [ \"$4\" = -- ]; then shift 4; P99_SECRET_VALUE='KEYVALUE' exec \"$@\"; else exit 9; fi"
            .replace("KEYVALUE", KEY)
            .as_str(),
    );
    let before = h.config();
    let out = h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))]);
    out.ok();
    assert_eq!(out.json()["issues"][0]["title"], "Checkout fails");
    let after = h.config();
    assert!(
        after.starts_with(&before),
        "nothing the person wrote changes"
    );
    let added = &after[before.len()..];
    assert_eq!(
        added,
        format!(
            "\n[secrets]\ncommand = [\"{tool}\", \"run\", \"{{name}}\", \"P99_SECRET_VALUE\", \"--\", \"printenv\", \"P99_SECRET_VALUE\"]\n"
        )
    );
    assert!(!after.contains(KEY));
    h.p99_env(&["list", "--json"], &[("PATH", &path_with(&bin))])
        .ok();
    assert_eq!(h.config(), after, "the upgrade is written once");
    let asked = std::fs::read_to_string(bin.join("asked")).unwrap();
    assert_eq!(
        asked.lines().collect::<Vec<_>>(),
        ["run p99-key P99_SECRET_VALUE -- printenv P99_SECRET_VALUE"; 2]
    );
}

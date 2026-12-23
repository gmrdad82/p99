use std::ffi::OsString;
use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde::Deserialize;
use serde_json::{Value, json};

use crate::engine::Failure;

pub const MISSING: &str = "P99's command line was not found beside the app or on PATH. Install P99 again with its installer, which puts p99 beside the app, then try once more.";

#[derive(Debug, Clone, Deserialize)]
pub struct NewSpace {
    pub token: String,
    pub name: String,
    pub slug: String,
    #[serde(default)]
    pub person: String,
    #[serde(default)]
    pub email: String,
    #[serde(default)]
    pub account: Option<String>,
}

pub fn locate(beside: Option<&Path>, path: Option<OsString>) -> Option<PathBuf> {
    let name = if cfg!(windows) { "p99.exe" } else { "p99" };
    let near = beside.map(|dir| dir.join(name)).filter(|p| p.is_file());
    near.or_else(|| {
        path.and_then(|p| {
            std::env::split_paths(&p)
                .map(|dir| dir.join(name))
                .find(|p| p.is_file())
        })
    })
}

pub fn installed() -> Option<PathBuf> {
    let beside = std::env::current_exe()
        .ok()
        .and_then(|exe| exe.parent().map(Path::to_path_buf));
    locate(beside.as_deref(), std::env::var_os("PATH"))
}

fn arguments(request: &NewSpace) -> Vec<String> {
    let mut out = vec![
        "setup".to_owned(),
        "--json".to_owned(),
        "--token-stdin".to_owned(),
        "--name".to_owned(),
        request.person.trim().to_owned(),
        "--email".to_owned(),
        request.email.trim().to_owned(),
        "--slug".to_owned(),
        request.slug.trim().to_owned(),
    ];
    if !request.name.trim().is_empty() {
        out.push("--space-name".to_owned());
        out.push(request.name.trim().to_owned());
    }
    if let Some(account) = request.account.as_deref().filter(|a| !a.trim().is_empty()) {
        out.push("--account".to_owned());
        out.push(account.trim().to_owned());
    }
    out.push("--store".to_owned());
    out.push("keychain".to_owned());
    out
}

fn kind_of(code: &str) -> &'static str {
    match code {
        "bad-token" => "BadToken",
        "missing-permission" => "MissingPermission",
        "name-taken" => "NameTaken",
        "missing-answer" => "MissingAnswer",
        _ => "Refused",
    }
}

pub fn run(program: &Path, request: &NewSpace, step: &dyn Fn(Value)) -> Result<Value, Failure> {
    if request.token.trim().is_empty() {
        return Err(Failure::new(
            "BadToken",
            "Paste the Cloudflare token first.",
        ));
    }
    if request.person.trim().is_empty() || request.email.trim().is_empty() {
        return Err(Failure::new(
            "MissingAnswer",
            "Give your name and e-mail: you become the space's first Owner.",
        ));
    }
    let mut child = Command::new(program)
        .args(arguments(request))
        .env_remove("P99_TOKEN")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|why| Failure::new("Missing", format!("{MISSING} ({why})")))?;
    if let Some(mut stdin) = child.stdin.take() {
        let token = format!("{}\n", request.token.trim());
        let _ = stdin.write_all(token.as_bytes());
    }
    let mut outcome: Option<Result<Value, Failure>> = None;
    if let Some(stdout) = child.stdout.take() {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            let Ok(said) = serde_json::from_str::<Value>(line.trim()) else {
                continue;
            };
            if let Some(error) = said.get("error") {
                let code = error["code"].as_str().unwrap_or_default();
                let mut message = error["message"]
                    .as_str()
                    .unwrap_or("Creating the space stopped.")
                    .to_owned();
                if let Some(lacks) = error["permission"]
                    .as_str()
                    .filter(|p| !message.contains(p))
                {
                    message = format!("{message} The token lacks {lacks}.");
                }
                outcome = Some(Err(Failure::new(kind_of(code), message)));
            } else if said["done"] == json!(true) {
                outcome = Some(Ok(said["space"].clone()));
            } else if let Some(id) = said["step"].as_str().filter(|id| *id != "done") {
                let status = match said["state"].as_str() {
                    Some("done") => "done",
                    Some("failed") => "failed",
                    _ => "working",
                };
                step(json!({
                    "event": "setup-step",
                    "step": id,
                    "status": status,
                    "message": said["message"].as_str().unwrap_or_default(),
                }));
            }
        }
    }
    let status = child
        .wait()
        .map_err(|why| Failure::new("Refused", why.to_string()))?;
    match outcome {
        Some(result) => result,
        None if status.success() => Err(Failure::new(
            "Refused",
            "Setup finished without saying which space it made. Run p99 setup in a terminal to see why.",
        )),
        None => Err(Failure::new(
            "Refused",
            "Setup stopped before the space was made. Run p99 setup in a terminal to see why.",
        )),
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::sync::{Arc, Mutex};

    use super::*;

    fn place(name: &str) -> PathBuf {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("setup")
            .join(format!("{}-{name}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    #[cfg(unix)]
    fn fake(dir: &Path, body: &str) -> PathBuf {
        use std::os::unix::fs::PermissionsExt;
        let script = dir.join("p99");
        fs::write(&script, format!("#!/bin/sh\n{body}\n")).unwrap();
        fs::set_permissions(&script, fs::Permissions::from_mode(0o700)).unwrap();
        script
    }

    fn ask(slug: &str) -> NewSpace {
        NewSpace {
            token: "made-up-cloudflare-token".into(),
            name: "Example Shop".into(),
            slug: slug.into(),
            person: "Ada Lovelace".into(),
            email: "ada@example.com".into(),
            account: None,
        }
    }

    #[test]
    fn the_command_beside_the_app_comes_before_path() {
        let near = place("near");
        let far = place("far");
        fs::write(near.join(if cfg!(windows) { "p99.exe" } else { "p99" }), "").unwrap();
        fs::write(far.join(if cfg!(windows) { "p99.exe" } else { "p99" }), "").unwrap();
        let path = std::env::join_paths([far.clone()]).unwrap();
        assert_eq!(
            locate(Some(&near), Some(path.clone())).unwrap().parent(),
            Some(near.as_path())
        );
        let empty = place("empty");
        assert_eq!(
            locate(Some(&empty), Some(path)).unwrap().parent(),
            Some(far.as_path())
        );
        assert_eq!(locate(Some(&empty), None), None);
    }

    #[cfg(unix)]
    #[test]
    fn setup_reads_the_token_on_stdin_and_reports_each_step() {
        let dir = place("steps");
        let said = dir.join("said");
        let script = fake(
            &dir,
            &format!(
                "read token\necho \"$@\" > '{0}'\necho \"$token\" >> '{0}'\nenv | grep -c made-up >> '{0}'\n\
                 echo '{{\"step\":\"token\",\"state\":\"start\"}}'\necho 'not json'\n\
                 echo '{{\"step\":\"token\",\"state\":\"done\"}}'\necho '{{\"step\":\"account\",\"state\":\"done\"}}'\necho '{{\"step\":\"database\",\"state\":\"done\",\"message\":\"p99-example\"}}'\necho '{{\"step\":\"done\",\"state\":\"done\"}}'\n\
                 echo '{{\"done\":true,\"space\":{{\"slug\":\"example-shop\",\"name\":\"Example Shop\",\"shared_sign_in\":{{\"state\":\"linked\",\"handle\":\"example-shop\",\"door\":\"https://p99.example.com\",\"accepted\":false,\"next\":[\"p99 signin ada@example.com\",\"p99 spaces accept example-shop\"]}}}}}}'",
                said.display()
            ),
        );
        let heard = Arc::new(Mutex::new(Vec::new()));
        let keep = Arc::clone(&heard);
        let space = run(&script, &ask("example-shop"), &move |e| {
            keep.lock().unwrap().push(e)
        })
        .unwrap();
        assert_eq!(space["slug"], "example-shop");
        assert_eq!(
            space["shared_sign_in"],
            json!({
                "state": "linked",
                "handle": "example-shop",
                "door": "https://p99.example.com",
                "accepted": false,
                "next": ["p99 signin ada@example.com", "p99 spaces accept example-shop"]
            }),
            "the sheet is told where the space stands on the shared sign-in"
        );
        let steps: Vec<String> = heard
            .lock()
            .unwrap()
            .iter()
            .map(|e| {
                format!(
                    "{}:{}",
                    e["step"].as_str().unwrap(),
                    e["status"].as_str().unwrap()
                )
            })
            .collect();
        assert_eq!(
            steps,
            [
                "token:working",
                "token:done",
                "account:done",
                "database:done"
            ]
        );
        let lines = fs::read_to_string(&said).unwrap();
        let lines: Vec<&str> = lines.lines().collect();
        assert_eq!(
            lines[0],
            "setup --json --token-stdin --name Ada Lovelace --email ada@example.com --slug example-shop --space-name Example Shop --store keychain"
        );
        assert!(!lines[0].contains("made-up"));
        assert_eq!(lines[1], "made-up-cloudflare-token");
        assert_eq!(lines[2], "0");
    }

    #[cfg(unix)]
    #[test]
    fn setup_errors_arrive_in_plain_words_with_their_kind() {
        let dir = place("errors");
        let script = fake(
            &dir,
            "read token\necho '{\"step\":\"token\",\"state\":\"failed\"}'\necho '{\"error\":{\"code\":\"missing-permission\",\"message\":\"Cloudflare refused the token.\",\"permission\":\"Account › D1: Edit\"}}'\nexit 1",
        );
        let failed = run(&script, &ask("example-shop"), &|_| {}).unwrap_err();
        assert_eq!(failed.kind, "MissingPermission");
        assert!(failed.message.contains("D1: Edit"));
        let silent = fake(&dir, "read token\nexit 3");
        assert_eq!(
            run(&silent, &ask("x"), &|_| {}).unwrap_err().kind,
            "Refused"
        );
        let gone = run(&dir.join("nothing-here"), &ask("x"), &|_| {}).unwrap_err();
        assert_eq!(gone.kind, "Missing");
        let empty = NewSpace {
            token: " ".into(),
            ..ask("x")
        };
        assert_eq!(run(&script, &empty, &|_| {}).unwrap_err().kind, "BadToken");
        let nobody = NewSpace {
            email: String::new(),
            ..ask("x")
        };
        assert_eq!(
            run(&script, &nobody, &|_| {}).unwrap_err().kind,
            "MissingAnswer"
        );
    }
}

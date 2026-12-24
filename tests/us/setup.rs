use serde_json::json;

use super::cloudflare::{
    Cloud, SIGN_CODE, SIGN_TOTP, Shared, TOKEN, UPLOAD, all, blank, cf_calls, configured, door_at,
    fresh, inserted, is_hex, metadata, never_shows, sha256_hex, shipped, since, sqls, writes_in,
};
use crate::home::{Home, Out};

const ME: [&str; 4] = ["--name", "Ada Lovelace", "--email", "ada@example.com"];
const PERMISSIONS: [&str; 5] = [
    "Account › Workers Scripts: Edit",
    "Account › D1: Edit",
    "Account › Workers R2 Storage: Edit",
    "Zone › Workers Routes: Edit",
    "Zone › Zone: Read",
];

fn setup(h: &Home, extra: &[&str]) -> Out {
    let mut args = vec!["setup", "--yes"];
    args.extend(ME);
    args.extend(extra);
    h.p99_env(&args, &[("P99_TOKEN", TOKEN)])
}

fn every_cloudflare_call_carried_the_token(h: &Home) {
    let bearer = format!("Bearer {TOKEN}");
    let calls = cf_calls(h);
    assert!(!calls.is_empty());
    for call in &calls {
        assert_eq!(
            call.header("authorization"),
            Some(bearer.as_str()),
            "{} {}",
            call.method,
            call.path
        );
    }
}

fn no_space_in(h: &Home) -> bool {
    let config = h.toml();
    config
        .get("spaces")
        .is_none_or(|t| t.as_table().is_some_and(toml::map::Map::is_empty))
}

#[test]
fn us_setup_001_one_run_makes_everything_p99_needs_and_a_second_run_changes_nothing() {
    let (h, cf) = blank("us-setup-once", fresh());
    let first = setup(&h, &["--host", "Shop.Example.com", "--no-mail"]);
    first.ok();

    let config = h.toml();
    let main = &config["spaces"]["main"];
    assert_eq!(config["default_space"].as_str(), Some("main"));
    assert!(config.get("accounts").is_none(), "{}", h.config());
    assert_eq!(main["account_id"].as_str(), Some("acc1"));
    assert_eq!(main["database_id"].as_str(), Some("db-made"));
    let key = main["key"].as_str().unwrap().to_owned();
    assert!(is_hex(&key), "{key}");
    assert_eq!(
        config["hosts"]["shop.example.com"]["space"].as_str(),
        Some("main")
    );
    assert!(main.get("projects").is_none(), "{}", h.config());
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        let mode = std::fs::metadata(h.file()).unwrap().permissions().mode();
        assert_eq!(mode & 0o777, 0o600);
    }

    assert_eq!(inserted(&h), shipped());
    let written = sqls(&h);
    assert!(
        written
            .iter()
            .all(|(s, _)| !s.starts_with("INSERT INTO projects")
                && !s.starts_with("INSERT INTO hosts")
                && !s.starts_with("UPDATE items")),
        "setup wrote a site or a project: {written:?}"
    );

    let (pepper, made) = {
        let state = cf.lock().unwrap();
        assert!(state.worker);
        assert_eq!(state.binding("DB")["database_id"], "db-made");
        assert_eq!(state.binding("BUCKET")["bucket_name"], "p99");
        assert_eq!(state.binding("RATE")["namespace_id"], "1002");
        assert_eq!(state.secret("KEY_P99").as_deref(), Some(key.as_str()));
        assert_eq!(state.secret("MANAGERS").as_deref(), Some("ada@example.com"));
        assert_eq!(
            state.routes,
            [("shop.example.com/_p99/*".to_owned(), "p99".to_owned())]
        );
        assert_eq!(state.buckets, ["p99"]);
        (
            state.secret("CODE_PEPPER").expect("no CODE_PEPPER"),
            state.databases.clone(),
        )
    };
    assert!(is_hex(&pepper) && pepper != key);
    for line in [
        "  ok  Cloudflare accepts the token",
        "  ok  created the D1 database p99 (db-made)",
        "  ok  created the R2 bucket p99",
        "  ok  added the route shop.example.com/_p99/* → p99",
        "The space main is set up:",
    ] {
        assert!(
            first.stdout.contains(line),
            "{line} missing:\n{}",
            first.stdout
        );
    }

    let text = h.config();
    let n = cf_calls(&h).len();
    let again = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "main",
            "--host",
            "shop.example.com",
            "--no-mail",
        ],
        &[("P99_TOKEN", TOKEN)],
    );
    again.ok();
    assert_eq!(h.config(), text, "the second run rewrote the config");
    let later = since(&h, n);
    for (method, path) in [
        ("POST", "/cf/accounts/acc1/d1/database"),
        ("POST", "/cf/accounts/acc1/r2/buckets"),
        ("POST", "/cf/zones/z1/workers/routes"),
    ] {
        assert!(
            !later.iter().any(|r| r.is(method, path)),
            "{method} {path} ran again"
        );
    }
    assert!(
        super::cloudflare::inserted_in(&later).is_empty(),
        "a migration ran twice"
    );
    let upload = later.iter().find(|r| r.is("PUT", UPLOAD)).unwrap();
    assert!(metadata(&upload.text()).get("migrations").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.secret("KEY_P99"), Some(key.clone()));
    assert_eq!(state.secret("CODE_PEPPER"), Some(pepper.clone()));
    assert_eq!(state.databases, made);
    assert_eq!(state.routes.len(), 1);
    assert_eq!(state.applied, shipped());
    drop(state);
    assert!(
        again
            .stdout
            .contains("  --  continuing the setup of the space main"),
        "{}",
        again.stdout
    );
    never_shows(&[&first, &again], &[key.as_str(), pepper.as_str()]);
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
mod terminal {
    use std::ffi::CStr;
    use std::fs::{File, OpenOptions};
    use std::io::{Read, Write};
    use std::os::fd::{AsRawFd, FromRawFd};
    use std::os::raw::{c_char, c_int};
    use std::os::unix::fs::OpenOptionsExt;
    use std::process::Stdio;
    use std::sync::mpsc;
    use std::time::{Duration, Instant};

    use crate::home::{Home, Out};

    unsafe extern "C" {
        fn posix_openpt(flags: c_int) -> c_int;
        fn grantpt(fd: c_int) -> c_int;
        fn unlockpt(fd: c_int) -> c_int;
        fn ptsname(fd: c_int) -> *mut c_char;
        fn fcntl(fd: c_int, cmd: c_int, ...) -> c_int;
        fn tcgetattr(fd: c_int, termios: *mut u64) -> c_int;
        fn tcsetattr(fd: c_int, action: c_int, termios: *const u64) -> c_int;
    }

    const O_RDWR: c_int = 2;
    #[cfg(target_os = "macos")]
    const O_NOCTTY: c_int = 0x20000;
    #[cfg(target_os = "linux")]
    const O_NOCTTY: c_int = 0o400;
    #[cfg(target_os = "linux")]
    const O_CLOEXEC: c_int = 0o2000000;
    #[cfg(target_os = "macos")]
    const O_CLOEXEC: c_int = 0;
    const F_SETFD: c_int = 2;
    const FD_CLOEXEC: c_int = 1;
    const TCSANOW: c_int = 0;
    const ICRNL: u64 = 0o400;
    const DEADLINE: Duration = Duration::from_secs(60);

    fn pty() -> (File, File) {
        let _held = crate::NAMING.lock().unwrap();
        let fd = unsafe { posix_openpt(O_RDWR | O_NOCTTY | O_CLOEXEC) };
        assert!(fd >= 0, "{}", std::io::Error::last_os_error());
        let master = unsafe { File::from_raw_fd(fd) };
        assert_eq!(unsafe { fcntl(fd, F_SETFD, FD_CLOEXEC) }, 0);
        assert_eq!(unsafe { grantpt(fd) }, 0);
        assert_eq!(unsafe { unlockpt(fd) }, 0);
        let name = unsafe { ptsname(fd) };
        assert!(!name.is_null());
        let name = unsafe { CStr::from_ptr(name) }.to_str().unwrap().to_owned();
        let slave = OpenOptions::new()
            .read(true)
            .write(true)
            .custom_flags(O_NOCTTY)
            .open(name)
            .unwrap();
        let mut termios = [0u64; 32];
        assert_eq!(
            unsafe { tcgetattr(slave.as_raw_fd(), termios.as_mut_ptr()) },
            0
        );
        termios[0] &= !ICRNL;
        assert_eq!(
            unsafe { tcsetattr(slave.as_raw_fd(), TCSANOW, termios.as_ptr()) },
            0
        );
        (master, slave)
    }

    pub fn walk(h: &Home, args: &[&str], envs: &[(&str, &str)], script: &[(&str, &[u8])]) -> Out {
        let (mut master, slave) = pty();
        let mut cmd = h.command(args, envs);
        cmd.stdin(Stdio::from(slave))
            .stdout(Stdio::piped())
            .stderr(Stdio::piped());
        let mut child = cmd.spawn().unwrap();
        drop(cmd);
        let mut stdout = child.stdout.take().unwrap();
        let mut stderr = child.stderr.take().unwrap();
        let (chunks, heard) = mpsc::channel::<Vec<u8>>();
        let reader = std::thread::spawn(move || {
            let mut buf = [0u8; 4096];
            loop {
                match stdout.read(&mut buf) {
                    Ok(0) | Err(_) => break,
                    Ok(n) => {
                        if chunks.send(buf[..n].to_vec()).is_err() {
                            break;
                        }
                    }
                }
            }
        });
        let err = std::thread::spawn(move || {
            let mut text = String::new();
            let _ = stderr.read_to_string(&mut text);
            text
        });
        let deadline = Instant::now() + DEADLINE;
        let mut seen: Vec<u8> = Vec::new();
        let mut from = 0;
        let mut stuck = None;
        for (prompt, typed) in script {
            loop {
                let text = String::from_utf8_lossy(&seen[from..]).into_owned();
                if let Some(at) = text.find(prompt) {
                    from += text[..at + prompt.len()].len();
                    master.write_all(typed).unwrap();
                    master.flush().unwrap();
                    break;
                }
                let left = deadline.saturating_duration_since(Instant::now());
                match heard.recv_timeout(left) {
                    Ok(chunk) => seen.extend(chunk),
                    Err(_) => {
                        stuck = Some(*prompt);
                        break;
                    }
                }
            }
            if stuck.is_some() {
                break;
            }
        }
        if stuck.is_some() {
            let _ = child.kill();
        }
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            match heard.recv_timeout(left) {
                Ok(chunk) => seen.extend(chunk),
                Err(mpsc::RecvTimeoutError::Disconnected) => break,
                Err(mpsc::RecvTimeoutError::Timeout) => {
                    let _ = child.kill();
                    stuck = stuck.or(Some("the end of setup"));
                }
            }
        }
        let status = child.wait().unwrap();
        reader.join().unwrap();
        drop(master);
        let stdout = String::from_utf8_lossy(&seen).into_owned();
        let stderr = err.join().unwrap();
        assert!(
            stuck.is_none(),
            "p99 {args:?} never reached {stuck:?}\nstdout: {stdout}\nstderr: {stderr}"
        );
        Out {
            code: status.code(),
            stdout,
            stderr,
        }
    }
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn us_setup_001_the_walk_at_a_terminal_explains_each_permission_and_hides_the_token() {
    let (h, cf) = blank("us-setup-terminal", fresh());
    let empty = h.dir.join("no-tools");
    std::fs::create_dir_all(&empty).unwrap();
    let mut args = vec!["setup"];
    args.extend(ME);
    args.extend(["--no-vault", "--no-mail", "--host", "shop.example.com"]);
    let typed = format!("{TOKEN}\r");
    let out = terminal::walk(
        &h,
        &args,
        &[("PATH", empty.to_str().unwrap())],
        &[
            ("Choice [1]: ", b"1\n"),
            ("Paste the token (hidden): ", typed.as_bytes()),
            ("Choice [1]: ", b"\n"),
            ("The 6-digit code (Enter skips): ", b"\n"),
        ],
    );
    out.ok();

    let text = &out.stdout;
    let asked = text
        .find("Where does the token come from?")
        .expect("setup never asked where the token comes from");
    let pasted = text
        .find("Paste the token (hidden): ")
        .expect("setup never asked for the token");
    for permission in PERMISSIONS {
        let at = text
            .find(permission)
            .unwrap_or_else(|| panic!("{permission} is never explained:\n{text}"));
        assert!(at < asked && asked < pasted, "{permission}:\n{text}");
    }
    assert!(
        text.contains("  ok  Cloudflare accepts the token"),
        "{text}"
    );
    every_cloudflare_call_carried_the_token(&h);
    assert_eq!(
        h.toml()["spaces"]["main"]["token"].as_str(),
        Some(TOKEN),
        "the pasted token was not kept"
    );
    assert!(cf.lock().unwrap().worker);
    assert!(
        !all(&out).contains(TOKEN),
        "the token showed:\n{}",
        all(&out)
    );
}

fn lacks(name: &str, cloud: Cloud, hosts: &[&str], said: &str) {
    let (h, cf) = blank(name, cloud);
    let mut extra = vec!["--no-mail"];
    for host in hosts {
        extra.extend(["--host", *host]);
    }
    let out = setup(&h, &extra);
    out.refused(said);
    assert_eq!(
        out.stderr
            .lines()
            .filter(|l| l.starts_with("p99: "))
            .count(),
        1,
        "{}",
        out.stderr
    );
    assert!(
        out.stdout.contains("  !!  The token lacks:"),
        "{}",
        out.stdout
    );
    assert!(
        writes_in(&cf_calls(&h)).is_empty(),
        "{name}: {:?}",
        writes_in(&cf_calls(&h))
    );
    let state = cf.lock().unwrap();
    assert!(!state.worker && state.databases.is_empty() && state.buckets.is_empty());
    assert!(state.routes.is_empty());
    drop(state);
    assert!(no_space_in(&h), "{}", h.config());
    never_shows(&[&out], &[]);
}

#[test]
fn us_setup_001_a_token_without_the_zone_permissions_is_refused_and_nothing_is_made() {
    lacks(
        "us-setup-lacks-routes",
        Cloud {
            denied: vec!["/workers/routes"],
            ..fresh()
        },
        &["shop.example.com"],
        "the token lacks Zone › Workers Routes: Edit on example.com (for shop.example.com)",
    );
    lacks(
        "us-setup-lacks-zone",
        Cloud {
            zoneless: true,
            ..fresh()
        },
        &["shop.example.com"],
        "the token lacks Zone › Zone: Read on the zone of shop.example.com",
    );
}

#[test]
fn us_setup_001_a_route_another_worker_holds_is_named_and_that_host_is_left_out() {
    let cloud = Cloud {
        routes: vec![("shop.example.com/_p99/*".into(), "shop-www".into())],
        ..fresh()
    };
    let (h, cf) = blank("us-setup-taken-route", cloud);
    let out = setup(
        &h,
        &[
            "--json",
            "--host",
            "shop.example.com",
            "--host",
            "blog.example.com",
            "--no-mail",
        ],
    );
    assert_eq!(out.code, Some(0), "{}", out.stderr);
    let report = out.json();
    assert_eq!(report["ok"], false);
    assert_eq!(report["failed"], json!(["shop.example.com"]));
    assert!(
        out.stderr.contains("  !!  the route shop.example.com/_p99/* already runs the Worker shop-www; P99 leaves it alone (remove it in the dashboard to give it to p99)"),
        "{}",
        out.stderr
    );
    assert!(
        out.stderr.contains(
            "Not added: shop.example.com. Fix what's named above and run p99 setup again."
        ),
        "{}",
        out.stderr
    );
    let config = h.toml();
    assert!(config["hosts"].get("shop.example.com").is_none());
    assert_eq!(
        config["hosts"]["blog.example.com"]["space"].as_str(),
        Some("main")
    );
    let state = cf.lock().unwrap();
    assert!(state.worker);
    assert!(
        state
            .routes
            .contains(&("shop.example.com/_p99/*".to_owned(), "shop-www".to_owned()))
    );
    assert!(
        state
            .routes
            .contains(&("blog.example.com/_p99/*".to_owned(), "p99".to_owned()))
    );
    drop(state);
    assert!(
        !sqls(&h)
            .iter()
            .any(|(s, p)| s.starts_with("INSERT INTO hosts") && p[0] == "shop.example.com")
    );
}

#[test]
fn us_setup_001_setup_for_someone_else_makes_their_email_the_first_owner_beside_adas_own_space() {
    let (h, cf) = configured("us-setup-someone-else", fresh());
    let before = h.toml();
    let out = h.run(
        &[
            "setup",
            "--space",
            "work",
            "--no-vault",
            "--no-mail",
            "--host",
            "client.example.com",
        ],
        &[("P99_TOKEN", TOKEN)],
        Some("n\nGrace Hopper\ngrace@example.com\n\n"),
    );
    out.ok();
    for asked in [
        "Act as Ada Lovelace <ada@example.com> in this space? [Y/n]: ",
        "Your name in this space, as P99 shows it [Ada Lovelace]: ",
        "Your e-mail in this space (it becomes its first Owner): ",
    ] {
        assert!(out.stdout.contains(asked), "{asked}:\n{}", out.stdout);
    }
    assert!(
        out.stdout
            .contains("adding the space work; other spaces stay as they are"),
        "{}",
        out.stdout
    );
    assert_eq!(
        cf.lock().unwrap().secret("MANAGERS").as_deref(),
        Some("grace@example.com")
    );

    let after = h.toml();
    let mut main = before["spaces"]["main"].as_table().unwrap().clone();
    for key in ["worker", "database", "bucket"] {
        main.entry(key).or_insert_with(|| "p99".into());
    }
    assert_eq!(after["spaces"]["main"].as_table().unwrap(), &main);
    assert_eq!(after["me"], before["me"]);
    assert_eq!(after["default_space"], before["default_space"]);
    for host in ["shop.example.com", "dev.example.com"] {
        let mut kept = before["hosts"][host].as_table().unwrap().clone();
        kept.remove("env");
        assert_eq!(after["hosts"][host].as_table().unwrap(), &kept, "{host}");
    }
    let work = &after["spaces"]["work"];
    assert_eq!(work["me"]["email"].as_str(), Some("grace@example.com"));
    assert_eq!(work["me"]["name"].as_str(), Some("Grace Hopper"));
    assert_eq!(work["account_id"].as_str(), Some("acc1"));
    assert_eq!(
        after["hosts"]["client.example.com"]["space"].as_str(),
        Some("work")
    );
    never_shows(&[&out], &[]);
}

#[cfg(unix)]
fn kept(h: &Home, name: &str, text: &str, mode: u32) -> String {
    use std::os::unix::fs::PermissionsExt;
    let file = h.dir.join(name);
    std::fs::write(&file, text).unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(mode)).unwrap();
    file.display().to_string()
}

#[cfg(unix)]
const OWN_KEY: &str = "0f1e2d3c4b5a69788796a5b4c3d2e1f00f1e2d3c4b5a69788796a5b4c3d2e1f0";
#[cfg(unix)]
const MAIL_KEY: &str = "re_us_story_Wq8Tz2Lm4Xv9";
#[cfg(unix)]
const SENDER: &str = "P99 <p99@example.com>";

#[cfg(unix)]
fn secret_of(cf: &Shared, name: &str) -> Option<String> {
    cf.lock().unwrap().secret(name)
}

#[cfg(unix)]
#[test]
fn us_setup_002_each_secret_comes_from_a_file_a_variable_or_a_command_and_the_config_keeps_only_where()
 {
    let (h, cf) = blank("us-setup-sources", fresh());
    let script = kept(
        &h,
        "print-token.sh",
        &format!("printf '%s\\n' {TOKEN}\n"),
        0o600,
    );
    let key_file = kept(&h, "key", &format!("{OWN_KEY}\n"), 0o600);
    let token = format!("command:sh {script}");
    let key = format!("file:{key_file}");
    let envs = [("P99_STORY_MAIL_KEY", MAIL_KEY)];
    let mut args = vec!["setup", "--yes"];
    args.extend(ME);
    args.extend([
        "--token",
        &token,
        "--key-from",
        &key,
        "--resend-key",
        "env:P99_STORY_MAIL_KEY",
        "--mail-from",
        SENDER,
        "--host",
        "shop.example.com",
    ]);
    let first = h.p99_env(&args, &envs);
    first.ok();

    let config = h.toml();
    let main = &config["spaces"]["main"];
    let words: Vec<&str> = main["token"]["command"]
        .as_array()
        .expect("the config keeps the token's command")
        .iter()
        .map(|w| w.as_str().unwrap())
        .collect();
    assert_eq!(words, ["sh", script.as_str()]);
    assert_eq!(main["key"]["file"].as_str(), Some(key_file.as_str()));
    assert_eq!(
        main["resend_key"]["env"].as_str(),
        Some("P99_STORY_MAIL_KEY")
    );
    let text = h.config();
    for secret in [TOKEN, OWN_KEY, MAIL_KEY] {
        assert!(
            !text.contains(secret),
            "a secret reached the config:\n{text}"
        );
    }
    assert_eq!(secret_of(&cf, "KEY_P99").as_deref(), Some(OWN_KEY));
    assert_eq!(secret_of(&cf, "RESEND_API_KEY").as_deref(), Some(MAIL_KEY));
    every_cloudflare_call_carried_the_token(&h);
    assert_eq!(
        h.stub
            .call("GET", "/resend/domains")
            .header("authorization"),
        Some(format!("Bearer {MAIL_KEY}").as_str())
    );

    let again = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "main",
            "--host",
            "shop.example.com",
        ],
        &envs,
    );
    again.ok();
    assert_eq!(h.config(), text, "the second run rewrote the config");
    assert_eq!(secret_of(&cf, "KEY_P99").as_deref(), Some(OWN_KEY));
    every_cloudflare_call_carried_the_token(&h);
    never_shows(&[&first, &again], &[OWN_KEY, MAIL_KEY]);
}

#[cfg(unix)]
#[test]
fn us_setup_002_a_secret_source_that_cannot_be_read_is_named_and_nothing_is_made() {
    let run = |h: &Home, extra: &[&str], envs: &[(&str, &str)]| -> Out {
        let mut args = vec!["setup", "--yes", "--no-mail"];
        args.extend(ME);
        args.extend(extra);
        h.p99_env(&args, envs)
    };

    let (h, _cf) = blank("us-setup-source-open", fresh());
    let path = kept(&h, "token", TOKEN, 0o644);
    let spec = format!("file:{path}");
    let out = run(&h, &["--token", &spec], &[]);
    out.refused(&format!(
        "{path}: other users can read this file; make it yours alone (chmod 600)"
    ));
    assert!(h.stub.seen().is_empty());
    never_shows(&[&out], &[]);

    let (h, _cf) = blank("us-setup-source-unset", fresh());
    let out = run(&h, &["--token", "env:P99_STORY_UNSET"], &[]);
    out.refused("P99_STORY_UNSET: the variable is not set");
    assert!(h.stub.seen().is_empty());

    let (h, _cf) = blank("us-setup-source-failed", fresh());
    let script = kept(
        &h,
        "token.sh",
        "echo 'the vault is locked' >&2; exit 3",
        0o600,
    );
    let spec = format!("command:sh {script}");
    let out = run(&h, &["--token", &spec], &[]);
    out.refused("sh: the vault is locked");
    assert!(h.stub.seen().is_empty());

    let (h, cf) = blank("us-setup-source-key-open", fresh());
    let path = kept(&h, "key", OWN_KEY, 0o644);
    let spec = format!("file:{path}");
    let out = run(&h, &["--key-from", &spec], &[("P99_TOKEN", TOKEN)]);
    out.refused(&format!(
        "{path}: other users can read this file; make it yours alone (chmod 600)"
    ));
    assert!(secret_of(&cf, "KEY_P99").is_none());
    assert!(!h.stub.writes().iter().any(|r| r.is("PUT", UPLOAD)));
    never_shows(&[&out], &[OWN_KEY]);
}

fn asked(h: &Home, method: &str, end: &str) -> Vec<serde_json::Value> {
    h.stub
        .seen()
        .iter()
        .filter(|r| r.method == method && r.path.ends_with(end))
        .map(|r| r.json())
        .collect()
}

fn again(h: &Home, extra: &[&str]) -> Out {
    let mut args = vec!["setup", "--yes", "--space", "main"];
    args.extend(extra);
    h.p99_env(&args, &[("P99_TOKEN", TOKEN)])
}

fn otpauth() -> String {
    format!(
        "otpauth://totp/P99%20main:ada@example.com?secret={SIGN_TOTP}&issuer=P99%20main&algorithm=SHA1&digits=6&period=30"
    )
}

#[test]
fn us_setup_003_setup_again_leaves_the_owners_code_alone() {
    let (h, cf) = blank("us-setup-owner-again", fresh());
    let first = setup(&h, &["--host", "shop.example.com", "--no-mail"]);
    first.ok();
    let minted = asked(&h, "POST", "/v1/codes");
    assert_eq!(minted.len(), 1);
    assert_eq!(minted[0]["email"], "ada@example.com");
    assert_eq!(minted[0]["role"], "owner");
    assert_eq!(minted[0]["grant"], json!({"space": true}));
    assert_eq!(minted[0]["totp"], true);
    assert_eq!(minted[0]["mail"], false);
    let config = h.toml();
    assert_eq!(config["spaces"]["main"]["code"].as_str(), Some(SIGN_CODE));
    assert_eq!(
        config["spaces"]["main"]["authenticator"].as_str(),
        Some(otpauth().as_str())
    );
    let said = format!(
        "  ok  your sign-in (personal code and authenticator) is in {} (mode 0600), as code and authenticator under [spaces.main]",
        h.file().display()
    );
    assert!(first.stdout.contains(&said), "{}", first.stdout);

    let text = h.config();
    let second = again(&h, &["--no-mail"]);
    second.ok();
    assert_eq!(h.config(), text);
    assert_eq!(asked(&h, "POST", "/v1/codes").len(), 1);
    assert!(asked(&h, "POST", "/revoke").is_empty());
    assert_eq!(cf.lock().unwrap().codes.len(), 1);
    assert!(
        second.stdout.contains(
            "  --  ada@example.com already has code 1 with an authenticator; it is left as it is"
        ),
        "{}",
        second.stdout
    );
    never_shows(&[&first, &second], &[SIGN_CODE, SIGN_TOTP]);
}

#[test]
fn us_setup_003_the_sign_in_is_mailed_only_when_mail_is_on_and_asked() {
    let mail = [
        "--host",
        "shop.example.com",
        "--resend-key",
        "env:P99_STORY_MAIL_KEY",
        "--mail-from",
        "P99 <p99@example.com>",
    ];
    for (name, extra, sends) in [
        ("us-setup-owner-mail-quiet", vec![], false),
        ("us-setup-owner-mail-asked", vec!["--mail-me"], true),
    ] {
        let (h, _cf) = blank(name, fresh());
        let mut args = vec!["setup", "--yes", "--json"];
        args.extend(ME);
        args.extend(mail);
        args.extend(extra);
        let out = h.p99_env(
            &args,
            &[
                ("P99_TOKEN", TOKEN),
                ("P99_STORY_MAIL_KEY", "re_us_story_Wq8Tz2Lm4Xv9"),
            ],
        );
        out.ok();
        assert_eq!(asked(&h, "POST", "/v1/codes")[0]["mail"], sends, "{name}");
        assert_eq!(
            out.json()["sign_in"],
            json!({"state": "made", "code_id": 1, "kept": "config", "mailed": sends}),
        );
        never_shows(&[&out], &[SIGN_CODE, SIGN_TOTP]);
    }

    let (h, _cf) = blank("us-setup-owner-mail-off", fresh());
    let out = setup(&h, &["--host", "shop.example.com", "--mail-me"]);
    out.ok();
    assert_eq!(asked(&h, "POST", "/v1/codes")[0]["mail"], false);
    assert!(
        out.stdout
            .contains("  --  mail is off for this space, so nothing was mailed"),
        "{}",
        out.stdout
    );
}

#[cfg(unix)]
fn op(h: &Home, fails_on: &str) -> String {
    use std::os::unix::fs::PermissionsExt;
    let bin = h.dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let file = bin.join("op");
    std::fs::write(
        &file,
        format!(
            r#"#!/bin/sh
here=$(dirname "$0")
case "$1 $2" in
"item create")
  body=$(cat)
  case "$body" in *'{fails_on}'*) echo 'the vault is read-only' >&2; exit 1;; esac
  printf '%s\n' "$body" >> "$here/made"
  n=$(wc -l < "$here/made")
  printf '{{"id":"item%s","vault":{{"id":"v1"}}}}' $n ;;
"read --no-newline")
  case "$3" in
  */item1/*) printf '%s' '{TOKEN}' ;;
  *) printf '%s' "$(cat "$here/key")" ;;
  esac ;;
*) echo 2.0.0 ;;
esac
"#
        ),
    )
    .unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
    format!("{}:/usr/bin:/bin", bin.display())
}

#[cfg(unix)]
fn vaulted(h: &Home, path: &str) -> Out {
    std::fs::write(h.dir.join("bin/key"), OWN_KEY).unwrap();
    let mut args = vec!["setup", "--yes", "--no-mail", "--vault", "Work"];
    args.extend(ME);
    args.extend(["--host", "shop.example.com"]);
    let made = h.dir.join("bin/made");
    let out = h.p99_env(&args, &[("P99_TOKEN", TOKEN), ("PATH", path)]);
    assert!(made.exists(), "{}", all(&out));
    out
}

#[cfg(unix)]
#[test]
fn us_setup_003_with_a_vault_the_code_and_authenticator_go_there_and_never_reach_the_config() {
    let (h, _cf) = blank("us-setup-owner-vault", fresh());
    let path = op(&h, "never-fails");
    let out = vaulted(&h, &path);
    out.ok();

    let made = std::fs::read_to_string(h.dir.join("bin/made")).unwrap();
    let item: serde_json::Value = made
        .lines()
        .map(|l| serde_json::from_str::<serde_json::Value>(l).unwrap())
        .find(|v| v["title"] == "P99 sign-in (main)")
        .expect("no sign-in item");
    let field = |id: &str| {
        item["fields"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["id"] == id)
            .unwrap_or_else(|| panic!("no {id}"))
            .clone()
    };
    assert_eq!(field("username")["value"], "ada@example.com");
    assert_eq!(field("credential")["value"], SIGN_CODE);
    assert_eq!(field("authenticator")["type"], "OTP");
    assert_eq!(field("authenticator")["value"], otpauth());

    let config = h.toml();
    let main = &config["spaces"]["main"];
    assert!(main["code"].as_str().unwrap().ends_with("/credential"));
    assert!(
        main["authenticator"]
            .as_str()
            .unwrap()
            .ends_with("/authenticator")
    );
    let text = h.config();
    assert!(
        !text.contains(SIGN_CODE) && !text.contains(SIGN_TOTP),
        "{text}"
    );
    assert!(
        out.stdout.contains(
            "  ok  your sign-in (personal code and authenticator) is in the vault Work, item \"P99 sign-in (main)\""
        ),
        "{}",
        out.stdout
    );
    never_shows(&[&out], &[SIGN_CODE, SIGN_TOTP]);
}

#[cfg(unix)]
#[test]
fn us_setup_003_a_sign_in_nothing_can_keep_is_revoked_and_the_next_run_makes_one() {
    let (h, cf) = blank("us-setup-owner-unkept", fresh());
    let path = op(&h, "P99 sign-in");
    let out = vaulted(&h, &path);
    out.ok();
    assert!(
        out.stdout.contains("  !!  your sign-in isn't ready: ")
            && out.stdout.contains("the vault is read-only")
            && out
                .stdout
                .contains("nothing kept the new code, so code 1 is revoked; run p99 setup again"),
        "{}",
        out.stdout
    );
    assert!(cf.lock().unwrap().codes[0]["revoked_at"].is_string());
    let config = h.toml();
    assert!(config["spaces"]["main"].get("code").is_none());
    assert!(config["spaces"]["main"].get("authenticator").is_none());
    never_shows(&[&out], &[SIGN_CODE, SIGN_TOTP]);

    let next = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "main",
            "--no-vault",
            "--no-mail",
        ],
        &[("P99_TOKEN", TOKEN), ("PATH", &path)],
    );
    next.ok();
    assert_eq!(cf.lock().unwrap().codes.len(), 2);
    assert_eq!(h.toml()["spaces"]["main"]["code"].as_str(), Some(SIGN_CODE));
}

fn stepped(h: &Home, extra: &[&str], stdin: &str) -> (Out, Vec<serde_json::Value>) {
    let mut args = vec!["setup", "--json", "--token-stdin"];
    args.extend(ME);
    args.extend(extra);
    let out = h.p99_in(&args, stdin);
    let lines = out
        .stdout
        .lines()
        .map(|line| serde_json::from_str(line).unwrap_or_else(|_| panic!("not JSON: {line}")))
        .collect();
    (out, lines)
}

fn steps_of(lines: &[serde_json::Value]) -> Vec<(String, String)> {
    lines
        .iter()
        .filter(|l| l.get("step").is_some())
        .map(|l| {
            (
                l["step"].as_str().unwrap().to_owned(),
                l["state"].as_str().unwrap().to_owned(),
            )
        })
        .collect()
}

fn pairs(want: &[(&str, &str)]) -> Vec<(String, String)> {
    want.iter()
        .map(|(a, b)| ((*a).to_owned(), (*b).to_owned()))
        .collect()
}

#[test]
fn us_setup_004_the_app_sets_up_a_space_with_no_questions_and_one_line_per_step() {
    let (h, _cf) = blank("us-setup-004-steps", fresh());
    let (out, lines) = stepped(
        &h,
        &[
            "--slug",
            "acme",
            "--space-name",
            "Acme Co",
            "--account",
            "acc1",
            "--store",
            "keychain",
            "--host",
            "shop.example.com",
        ],
        &format!("{TOKEN}\n"),
    );
    out.ok();
    assert!(!out.stdout.contains(TOKEN) && !out.stderr.contains(TOKEN));
    assert_eq!(
        steps_of(&lines),
        pairs(&[
            ("token", "start"),
            ("token", "done"),
            ("account", "done"),
            ("database", "start"),
            ("database", "done"),
            ("migrations", "start"),
            ("migrations", "done"),
            ("files", "start"),
            ("files", "done"),
            ("worker", "start"),
            ("worker", "done"),
            ("sign-in", "start"),
            ("sign-in", "done"),
            ("done", "done"),
        ])
    );
    let last = lines.last().unwrap();
    assert_eq!(last["done"], true);
    assert_eq!(last["space"]["slug"], "acme");
    assert_eq!(last["space"]["name"], "Acme Co");
    assert_eq!(last["space"]["account_id"], "acc1");
    assert_eq!(last["space"]["token"], "keychain");
    let config = h.toml();
    let acme = &config["spaces"]["acme"];
    assert_eq!(acme["token"].as_str(), Some("keychain:acme.token"));
    assert_eq!(acme["key"].as_str(), Some("keychain:acme.key"));
    assert_eq!(acme["code"].as_str(), Some("keychain:acme.code"));
    assert_eq!(
        acme["authenticator"].as_str(),
        Some("keychain:acme.authenticator")
    );
    assert!(!h.config().contains(TOKEN));
    assert_eq!(
        std::fs::read_to_string(h.dir.join("keychain").join("p99.acme.token")).unwrap(),
        TOKEN
    );
}

fn refused_as(name: &str, cloud: Cloud, extra: &[&str], stdin: &str) -> serde_json::Value {
    let (h, _cf) = blank(name, cloud);
    let (out, lines) = stepped(&h, extra, stdin);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(!out.stdout.contains(TOKEN) && !out.stderr.contains(TOKEN));
    let failed: Vec<&serde_json::Value> = lines.iter().filter(|l| l["state"] == "failed").collect();
    assert_eq!(failed.len(), 1, "{lines:?}");
    lines.last().unwrap()["error"].clone()
}

#[test]
fn us_setup_004_a_refusal_ends_in_one_error_line_with_its_code() {
    let bad = refused_as(
        "us-setup-004-bad",
        Cloud {
            refuse: true,
            ..fresh()
        },
        &[],
        TOKEN,
    );
    assert_eq!(bad["code"], "bad-token");
    let empty = refused_as("us-setup-004-empty", fresh(), &[], "\n");
    assert_eq!(empty["code"], "bad-token");
    let lacking = refused_as(
        "us-setup-004-lacks",
        Cloud {
            denied: vec!["/workers/routes"],
            ..fresh()
        },
        &["--host", "shop.example.com"],
        TOKEN,
    );
    assert_eq!(lacking["code"], "missing-permission");
    assert_eq!(
        lacking["permission"],
        "Zone › Workers Routes: Edit on example.com (for shop.example.com)"
    );
    let taken = refused_as(
        "us-setup-004-taken",
        Cloud {
            others: vec![(
                "p99".into(),
                vec![json!({"type": "d1", "name": "DB", "database_id": "someone-elses"})],
            )],
            ..fresh()
        },
        &[],
        TOKEN,
    );
    assert_eq!(taken["code"], "name-taken");
}

const DOOR: &str = "https://p99.pitomd.com";
const RESERVE: &str = "/health/p99.pitomd.com/id/link/reserve";
const CONFIRM: &str = "/health/p99.pitomd.com/id/link/confirm";
const SYNC: &str = "/health/board.example.com/_p99/v1/link/sync";
const BOARD: [&str; 5] = ["--slug", "acme", "--host", "board.example.com", "--no-mail"];

fn door_calls(h: &Home) -> Vec<crate::stub::Req> {
    h.stub
        .seen()
        .into_iter()
        .filter(|r| r.path.contains("/id/link/"))
        .collect()
}

fn at(h: &Home, method: &str, path: &str) -> Vec<usize> {
    h.stub
        .seen()
        .iter()
        .enumerate()
        .filter(|(_, r)| r.is(method, path))
        .map(|(n, _)| n)
        .collect()
}

fn text_bound(sent: &serde_json::Value, name: &str) -> Option<String> {
    sent["bindings"]
        .as_array()?
        .iter()
        .find(|b| b["name"] == name)?["text"]
        .as_str()
        .map(str::to_owned)
}

fn link_key_puts(h: &Home) -> Vec<usize> {
    h.stub
        .seen()
        .iter()
        .enumerate()
        .filter(|(_, r)| {
            r.method == "PUT" && r.path.ends_with("/secrets") && r.json()["name"] == "LINK_KEY"
        })
        .map(|(n, _)| n)
        .collect()
}

#[test]
fn us_setup_005_a_new_space_ends_on_the_shared_sign_in_with_only_its_own_token() {
    let (h, cf) = blank("us-setup-005-linked", fresh());
    let first = setup(&h, &BOARD);
    first.ok();

    let reserves = h.stub.calls("POST", RESERVE);
    assert_eq!(reserves.len(), 1);
    let asked = reserves[0].json();
    let key_hash = asked["key_hash"].as_str().unwrap().to_owned();
    assert!(is_hex(&key_hash), "{asked}");
    assert_eq!(
        asked,
        json!({ "host": "board.example.com", "want": "acme", "name": "acme", "key_hash": key_hash, "v": 1 })
    );

    let (reserved, uploads) = (at(&h, "POST", RESERVE)[0], at(&h, "PUT", UPLOAD));
    assert_eq!(uploads.len(), 2, "setup uploaded more than twice");
    assert!(uploads[0] < reserved && reserved < uploads[1]);
    let seen = h.stub.seen();
    let before = metadata(&seen[uploads[0]].text());
    assert_eq!(text_bound(&before, "PROFILES_LINK"), None);
    let sent = metadata(&seen[uploads[1]].text());
    assert_eq!(text_bound(&sent, "HANDLE").as_deref(), Some("acme"));
    assert_eq!(text_bound(&sent, "PROFILES_LINK").as_deref(), Some("self"));
    assert_eq!(text_bound(&sent, "DOOR").as_deref(), Some(DOOR));

    let put = link_key_puts(&h);
    assert_eq!(put.len(), 1);
    let confirms = at(&h, "POST", CONFIRM);
    assert_eq!(confirms.len(), 1);
    assert_eq!(
        seen[confirms[0]].json(),
        json!({ "handle": "acme", "host": "board.example.com", "v": 1 })
    );
    let syncs = at(&h, "POST", SYNC);
    assert_eq!(syncs.len(), 1);
    assert!(seen[syncs[0]].body.is_empty());
    assert!(uploads[1] < put[0] && put[0] < confirms[0] && confirms[0] < syncs[0]);

    let link_key = {
        let state = cf.lock().unwrap();
        assert_eq!(state.synced, 1);
        assert_eq!(state.text("HANDLE").as_deref(), Some("acme"));
        assert_eq!(state.text("PROFILES_LINK").as_deref(), Some("self"));
        assert!(state.secret("PROFILES_KEY").is_none());
        assert!(state.secret("PROFILES_URL").is_none());
        assert!(state.door.rows[0].live);
        state.secret("LINK_KEY").expect("no LINK_KEY")
    };
    assert_eq!(sha256_hex(&link_key), key_hash);
    assert!(is_hex(&link_key));

    every_cloudflare_call_carried_the_token(&h);
    for call in door_calls(&h) {
        assert_eq!(call.header("authorization"), None, "{}", call.path);
        let body = call.text();
        assert!(!body.contains(TOKEN) && !body.contains(&link_key), "{body}");
    }

    let config = h.toml();
    let acme = &config["spaces"]["acme"];
    assert_eq!(acme["handle"].as_str(), Some("acme"));
    assert_eq!(acme["link"].as_str(), Some("self"));
    assert!(!h.config().contains(&link_key));
    for line in [
        "  ok  the space is on the shared sign-in https://p99.pitomd.com as acme",
        "  shared sign-in      acme at https://p99.pitomd.com",
    ] {
        assert!(
            first.stdout.contains(line),
            "{line} missing:\n{}",
            first.stdout
        );
    }
    never_shows(&[&first], &[link_key.as_str()]);

    let text = h.config();
    let again = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "acme",
            "--host",
            "board.example.com",
            "--no-mail",
            "--json",
        ],
        &[("P99_TOKEN", TOKEN)],
    );
    assert_eq!(
        again.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme", DOOR)
    );
    assert_eq!(h.config(), text, "the second run rewrote the config");
    assert_eq!(h.stub.calls("POST", RESERVE).len(), 1);
    assert_eq!(h.stub.calls("POST", CONFIRM).len(), 1);
    assert_eq!(link_key_puts(&h).len(), 1);
    let state = cf.lock().unwrap();
    assert_eq!(state.secret("LINK_KEY"), Some(link_key));
    assert_eq!(state.text("PROFILES_LINK").as_deref(), Some("self"));
    assert_eq!(state.text("HANDLE").as_deref(), Some("acme"));
    assert_eq!(state.synced, 2);
}

#[test]
fn us_setup_005_a_handle_that_is_taken_comes_back_numbered_and_is_the_one_kept() {
    let mut cloud = fresh();
    cloud.door.taken = vec!["acme".into()];
    let (h, cf) = blank("us-setup-005-numbered", cloud);
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    assert_eq!(
        out.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme-2", DOOR)
    );
    assert_eq!(h.stub.calls("POST", RESERVE)[0].json()["want"], "acme");
    assert_eq!(
        h.toml()["spaces"]["acme"]["handle"].as_str(),
        Some("acme-2")
    );
    let uploads = h.stub.calls("PUT", UPLOAD);
    assert_eq!(uploads.len(), 2, "the numbered handle cost an upload");
    assert_eq!(
        text_bound(&metadata(&uploads[1].text()), "HANDLE").as_deref(),
        Some("acme-2")
    );
    assert_eq!(h.stub.calls("POST", CONFIRM)[0].json()["handle"], "acme-2");
    let state = cf.lock().unwrap();
    assert_eq!(state.text("HANDLE").as_deref(), Some("acme-2"));
    assert_eq!(state.text("SPACE").as_deref(), Some("acme"));
    assert_eq!(state.synced, 1);
}

#[test]
fn us_setup_005_the_first_space_of_a_person_asks_for_the_name_of_its_address() {
    let (h, cf) = blank("us-setup-005-main", fresh());
    setup(&h, &["--host", "board.example.com", "--no-mail"]).ok();
    assert_eq!(h.stub.calls("POST", RESERVE)[0].json()["want"], "example");
    assert_eq!(
        h.toml()["spaces"]["main"]["handle"].as_str(),
        Some("example")
    );
    assert_eq!(
        cf.lock().unwrap().text("HANDLE").as_deref(),
        Some("example")
    );
}

#[test]
fn us_setup_005_no_shared_sign_in_and_a_door_of_none_call_no_door() {
    let (h, cf) = blank("us-setup-005-off", fresh());
    let mut args = BOARD.to_vec();
    args.extend(["--no-shared-sign-in", "--json"]);
    let out = setup(&h, &args);
    let shared = out.ok().json()["shared_sign_in"].clone();
    assert_eq!(shared["state"], "none");
    assert_eq!(shared["why"], "--no-shared-sign-in was given");
    assert!(door_calls(&h).is_empty(), "the door was called");
    assert!(h.stub.calls("POST", SYNC).is_empty());
    assert_eq!(h.toml()["spaces"]["acme"]["link"].as_str(), Some("none"));
    assert!(h.toml()["spaces"]["acme"].get("handle").is_none());
    {
        let state = cf.lock().unwrap();
        assert_eq!(state.text("PROFILES_LINK"), None);
        assert!(state.secret("LINK_KEY").is_none());
        assert_eq!(state.text("HANDLE").as_deref(), Some("acme"));
    }
    let n = h.stub.seen().len();
    let again = setup(&h, &["--space", "acme", "--no-mail", "--json"]);
    assert_eq!(again.ok().json()["shared_sign_in"]["state"], "none");
    assert!(
        !h.stub.seen()[n..]
            .iter()
            .any(|r| r.path.contains("/id/link/")),
        "a later setup linked a space that was kept off"
    );

    let (h, cf) = blank("us-setup-005-no-door", fresh());
    let mut args = vec!["setup", "--yes", "--json"];
    args.extend(ME);
    args.extend(BOARD);
    let out = h.p99_env(&args, &[("P99_TOKEN", TOKEN), ("P99_DOOR", "none")]);
    let shared = out.ok().json()["shared_sign_in"].clone();
    assert_eq!(shared["state"], "none");
    assert!(shared.get("door").is_none(), "{shared}");
    assert!(door_calls(&h).is_empty(), "the door was called");
    assert!(h.toml()["spaces"]["acme"].get("link").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.text("PROFILES_LINK"), None);
    assert!(state.secret("LINK_KEY").is_none());
}

#[test]
fn us_setup_005_a_door_address_of_its_own_is_the_one_the_space_links_to() {
    let (h, cf) = blank("us-setup-005-elsewhere", fresh());
    let other = door_at(&cf);
    let mut args = vec!["setup", "--yes", "--json"];
    args.extend(ME);
    args.extend(BOARD);
    let out = h.p99_env(
        &args,
        &[("P99_TOKEN", TOKEN), ("P99_DOOR", other.base.as_str())],
    );
    assert_eq!(
        out.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme", &other.base)
    );
    assert!(door_calls(&h).is_empty(), "the default door was called");
    assert_eq!(other.calls("POST", "/id/link/reserve").len(), 1);
    assert_eq!(other.calls("POST", "/id/link/confirm").len(), 1);
    let state = cf.lock().unwrap();
    assert_eq!(state.text("DOOR"), Some(other.base.clone()));
    assert_eq!(state.text("PROFILES_LINK").as_deref(), Some("self"));
    assert_eq!(state.synced, 1);
}

#[test]
fn us_setup_005_a_link_the_door_cannot_confirm_leaves_the_space_set_up_and_the_next_run_finishes_it()
 {
    let mut cloud = fresh();
    cloud.door.not_yet = true;
    let (h, cf) = blank("us-setup-005-unconfirmed", cloud);
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    let answer = out.ok().json();
    assert_eq!(answer["ok"], true);
    assert_eq!(answer["sign_in"]["state"], "made");
    let shared = &answer["shared_sign_in"];
    assert_eq!(shared["state"], "failed");
    assert_eq!(shared["door"], DOOR);
    assert_eq!(
        shared["why"],
        "the space doesn't prove its link yet; try again in a moment"
    );
    assert!(shared.get("handle").is_none(), "{shared}");
    assert_eq!(h.stub.calls("POST", CONFIRM).len(), 3);
    assert!(h.stub.calls("POST", SYNC).is_empty());
    assert!(
        out.stderr
            .contains("  --  the space is not on the shared sign-in https://p99.pitomd.com yet: "),
        "{}",
        out.stderr
    );
    {
        let mut state = cf.lock().unwrap();
        assert!(state.secret("PROFILES_KEY").is_none());
        assert!(state.secret("PROFILES_URL").is_none());
        assert!(!state.door.rows[0].live);
        assert_eq!(state.synced, 0);
        state.door.not_yet = false;
    }

    let again = setup(&h, &["--space", "acme", "--no-mail", "--json"]);
    assert_eq!(
        again.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme", DOOR)
    );
    assert_eq!(h.stub.calls("POST", RESERVE).len(), 1);
    assert_eq!(h.stub.calls("POST", CONFIRM).len(), 4);
    assert_eq!(link_key_puts(&h).len(), 1);
    let state = cf.lock().unwrap();
    assert!(state.door.rows[0].live);
    assert_eq!(state.synced, 1);
}

#[test]
fn us_setup_005_a_later_setup_of_a_space_that_used_its_days_sign_in_mails_says_so_in_one_line() {
    const SPENT: &str = "the shared sign-in has sent this space's sign-in mails for today: the people invited today can sign in from tomorrow, and more can be invited then";
    let (h, cf) = blank("us-setup-005-mails-spent", fresh());
    let mut args = BOARD.to_vec();
    args.push("--json");
    let first = setup(&h, &args);
    assert!(first.ok().json()["shared_sign_in"].get("why").is_none());
    assert!(!first.stderr.contains("sign-in mails"), "{}", first.stderr);
    cf.lock().unwrap().mails_spent = true;
    let again = setup(&h, &["--space", "acme", "--no-mail", "--json"]);
    assert_eq!(again.ok().json()["shared_sign_in"]["why"], SPENT);
    assert_eq!(again.stderr.matches(SPENT).count(), 1, "{}", again.stderr);
}

#[test]
fn us_setup_005_a_door_that_refuses_the_space_is_a_note_and_setup_still_ends() {
    let mut cloud = fresh();
    cloud.door.closed = Some((
        429,
        "the shared sign-in holds as many spaces as it takes for now",
    ));
    let (h, cf) = blank("us-setup-005-refused", cloud);
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    let answer = out.ok().json();
    assert_eq!(answer["ok"], true);
    assert_eq!(
        answer["shared_sign_in"],
        json!({
            "state": "failed",
            "door": DOOR,
            "why": "the shared sign-in holds as many spaces as it takes for now",
        })
    );
    assert_eq!(h.stub.calls("PUT", UPLOAD).len(), 2);
    assert!(h.stub.calls("POST", CONFIRM).is_empty());
    assert!(link_key_puts(&h).is_empty());
    let state = cf.lock().unwrap();
    assert_eq!(state.text("PROFILES_LINK"), None);
    assert_eq!(state.text("HANDLE").as_deref(), Some("acme"));
    assert_eq!(
        state.text("APP_HOST").as_deref(),
        Some("board.example.com/_p99")
    );
}

const PROOF: &str = "/health/board.example.com/_p99/link";

#[test]
fn us_setup_005_setup_waits_for_the_space_to_show_its_link_before_it_asks_for_the_confirm() {
    let mut cloud = fresh();
    cloud.proof_late = 1;
    let (h, cf) = blank("us-setup-005-late", cloud);
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    assert_eq!(
        out.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme", DOOR)
    );
    let (looks, confirms) = (at(&h, "GET", PROOF), at(&h, "POST", CONFIRM));
    assert_eq!(looks.len(), 2);
    assert_eq!(confirms.len(), 1);
    assert!(link_key_puts(&h)[0] < looks[0] && looks[1] < confirms[0]);
    for look in h.stub.calls("GET", PROOF) {
        assert_eq!(look.header("authorization"), None);
        assert!(look.body.is_empty());
    }
    assert_eq!(cf.lock().unwrap().synced, 1);
}

#[test]
fn us_setup_005_a_space_that_existed_before_is_not_linked_by_a_later_setup() {
    let (h, cf) = blank("us-setup-005-existing", fresh());
    let mut args = vec!["setup", "--yes", "--json"];
    args.extend(ME);
    args.extend(BOARD);
    h.p99_env(&args, &[("P99_TOKEN", TOKEN), ("P99_DOOR", "none")])
        .ok();
    assert!(h.toml()["spaces"]["acme"].get("link").is_none());

    let again = setup(&h, &["--space", "acme", "--no-mail", "--json"]);
    let shared = again.ok().json()["shared_sign_in"].clone();
    assert_eq!(shared["state"], "none");
    assert_eq!(
        shared["why"],
        "this space is not on the shared sign-in https://p99.pitomd.com; p99 spaces link acme lists it there for the people it invites"
    );
    assert!(door_calls(&h).is_empty(), "a later setup linked the space");
    assert!(h.stub.calls("POST", SYNC).is_empty());
    assert!(link_key_puts(&h).is_empty());
    assert!(h.toml()["spaces"]["acme"].get("link").is_none());
    assert!(h.toml()["spaces"]["acme"].get("handle").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.text("PROFILES_LINK"), None);
    assert!(state.secret("LINK_KEY").is_none());
}

#[test]
fn us_setup_005_the_profile_store_path_links_nothing_by_itself() {
    let (h, cf) = blank("us-setup-005-store-path", fresh());
    let mut args = vec!["setup", "--yes", "--json"];
    args.extend(ME);
    args.extend(BOARD);
    let out = h.p99_env(
        &args,
        &[("P99_TOKEN", TOKEN), ("P99_PROFILES", "p99.pitomd.com")],
    );
    let shared = out.ok().json()["shared_sign_in"].clone();
    assert_eq!(shared["state"], "none");
    assert!(door_calls(&h).is_empty(), "the door was called");
    assert!(link_key_puts(&h).is_empty());
    assert!(h.toml()["spaces"]["acme"].get("link").is_none());
    assert_eq!(cf.lock().unwrap().text("PROFILES_LINK"), None);

    let mut cloud = fresh();
    cloud
        .secrets
        .push(("PROFILES_KEY".into(), "store-key-Qm4Zr8".into()));
    let (h, cf) = blank("us-setup-005-store-held", cloud);
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    let shared = out.ok().json()["shared_sign_in"].clone();
    assert_eq!(
        shared,
        json!({ "state": "none", "why": "this space is linked with the profile store's token" })
    );
    assert!(door_calls(&h).is_empty(), "the door was called");
    assert!(link_key_puts(&h).is_empty());
    assert!(h.toml()["spaces"]["acme"].get("link").is_none());
    let state = cf.lock().unwrap();
    assert_eq!(state.text("PROFILES_LINK"), None);
    assert_eq!(
        state.secret("PROFILES_KEY").as_deref(),
        Some("store-key-Qm4Zr8")
    );
    never_shows(&[&out], &["store-key-Qm4Zr8"]);
}

const DOOR_API: &str = "/health/p99.pitomd.com/id/api";

fn door_api(h: &Home, method: &str, route: &str) -> Vec<crate::stub::Req> {
    h.stub.calls(method, &format!("{DOOR_API}/{route}"))
}

fn checked_as(h: &Home, email: &str, client: Option<&str>) -> (u16, serde_json::Value) {
    let agent = p99::client::http(std::time::Duration::from_secs(10));
    let post = |route: &str, body: serde_json::Value| {
        let mut request = ureq::http::Request::builder()
            .method("POST")
            .uri(format!("{}{DOOR_API}/{route}", h.stub.base))
            .header("Content-Type", "application/json");
        if let Some(client) = client {
            request = request.header("X-P99-Client", client);
        }
        let mut response = agent
            .run(request.body(body.to_string().into_bytes()).unwrap())
            .unwrap();
        let status = response.status().as_u16();
        let said: serde_json::Value = response
            .body_mut()
            .read_json()
            .unwrap_or(serde_json::Value::Null);
        (status, said)
    };
    assert_eq!(post("code", json!({ "email": email })).0, 202);
    post("check", json!({ "email": email, "code": "246810" }))
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn us_setup_006_a_second_run_at_a_terminal_asks_before_mailing_another_code_and_mails_one_at_most()
{
    let (h, cf) = blank("us-setup-006-terminal-again", fresh());
    let empty = h.dir.join("no-tools");
    std::fs::create_dir_all(&empty).unwrap();
    let mut args = vec!["setup"];
    args.extend(ME);
    args.extend(["--no-vault"]);
    args.extend(BOARD);
    let typed = format!("{TOKEN}\r");
    let env = [("PATH", empty.to_str().unwrap())];
    let first = terminal::walk(
        &h,
        &args,
        &env,
        &[
            ("Choice [1]: ", b"1\n"),
            ("Paste the token (hidden): ", typed.as_bytes()),
            ("Choice [1]: ", b"\n"),
            ("The 6-digit code (Enter skips): ", b"\n"),
        ],
    );
    first.ok();
    assert_eq!(door_api(&h, "POST", "code").len(), 1, "the first run mails");
    assert!(!first.stdout.contains("Mail a code to"), "{}", first.stdout);
    let question = "Mail a code to ada@example.com now? [y/N]: ";

    let no = terminal::walk(&h, &args, &env, &[(question, b"\n")]);
    no.ok();
    assert_eq!(
        door_api(&h, "POST", "code").len(),
        1,
        "a run she answered no to mailed a code:\n{}",
        no.stdout
    );
    assert!(
        no.stdout
            .contains("you have not accepted it yet\r\n      under ada@example.com")
            || no
                .stdout
                .contains("you have not accepted it yet\n      under ada@example.com"),
        "{}",
        no.stdout
    );
    assert!(!no.stdout.contains("is on its way"), "{}", no.stdout);
    for line in ["p99 signin ada@example.com", "p99 spaces accept acme"] {
        assert!(no.stdout.contains(line), "{line} missing:\n{}", no.stdout);
    }
    assert_eq!(door_api(&h, "POST", "check").len(), 0);

    let yes = terminal::walk(
        &h,
        &args,
        &env,
        &[
            (question, b"y\n"),
            ("The 6-digit code (Enter skips): ", b"135790\n"),
            ("The 6-digit code (Enter skips): ", b"135790\n"),
            ("The 6-digit code (Enter skips): ", b"246810\n"),
        ],
    );
    yes.ok();
    assert_eq!(
        door_api(&h, "POST", "code").len(),
        2,
        "a run mails one code however many she types wrong:\n{}",
        yes.stdout
    );
    assert_eq!(door_api(&h, "POST", "check").len(), 3);
    assert_eq!(yes.stdout.matches("is on its way").count(), 1);
    assert_eq!(
        cf.lock().unwrap().door.state_of("acme", "ada@example.com"),
        Some("accepted")
    );

    let after = terminal::walk(&h, &args, &env, &[]);
    after.ok();
    assert!(!after.stdout.contains("Mail a code to"), "{}", after.stdout);
    assert_eq!(
        door_api(&h, "POST", "code").len(),
        2,
        "an accepted space mails nothing"
    );
}

#[cfg(any(target_os = "linux", target_os = "macos"))]
#[test]
fn us_setup_006_at_a_terminal_the_owner_signs_in_at_the_shared_sign_in_and_accepts_the_new_space() {
    let (h, cf) = blank("us-setup-006-terminal", fresh());
    let empty = h.dir.join("no-tools");
    std::fs::create_dir_all(&empty).unwrap();
    let mut args = vec!["setup"];
    args.extend(ME);
    args.extend(["--no-vault"]);
    args.extend(BOARD);
    let typed = format!("{TOKEN}\r");
    let out = terminal::walk(
        &h,
        &args,
        &[("PATH", empty.to_str().unwrap())],
        &[
            ("Choice [1]: ", b"1\n"),
            ("Paste the token (hidden): ", typed.as_bytes()),
            ("Choice [1]: ", b"\n"),
            ("The 6-digit code (Enter skips): ", b"135790\n"),
            ("The 6-digit code (Enter skips): ", b"246810\n"),
        ],
    );
    out.ok();

    let asked = door_api(&h, "POST", "code");
    assert_eq!(asked.len(), 1, "one code was mailed");
    let mark = asked[0].json()["browser"].clone();
    assert_eq!(
        asked[0].json(),
        json!({ "email": "ada@example.com", "browser": mark })
    );
    let checks = door_api(&h, "POST", "check");
    assert_eq!(checks.len(), 2, "the wrong code and the right one");
    for check in &checks {
        assert!(
            matches!(check.header("x-p99-client"), None | Some("desktop")),
            "the check said it came from {:?}",
            check.header("x-p99-client")
        );
        assert_eq!(check.header("origin"), None);
        assert_eq!(check.header("authorization"), None);
    }
    assert_eq!(
        checks[1].json(),
        json!({ "email": "ada@example.com", "code": "246810", "browser": mark })
    );
    let accepts = door_api(&h, "POST", "accept");
    assert_eq!(accepts.len(), 1);
    assert_eq!(accepts[0].json(), json!({ "handle": "acme" }));
    let seen = h.stub.seen();
    let order = |method: &str, route: &str| {
        seen.iter()
            .position(|r| r.is(method, &format!("{DOOR_API}/{route}")))
            .unwrap()
    };
    let synced = seen.iter().position(|r| r.is("POST", SYNC)).unwrap();
    assert!(
        synced < order("POST", "code")
            && order("POST", "code") < order("POST", "check")
            && order("POST", "check") < order("POST", "accept")
    );
    for call in seen.iter().filter(|r| r.path.contains("/id/api/")) {
        let body = call.text();
        assert!(!body.contains(TOKEN), "the Cloudflare token left: {body}");
    }
    assert_eq!(
        cf.lock().unwrap().door.state_of("acme", "ada@example.com"),
        Some("accepted")
    );

    let text = &out.stdout;
    for line in [
        "A 6-digit code is on its way to ada@example.com.",
        "  --  that code is wrong or expired",
        "  ok  signed in at the shared sign-in https://p99.pitomd.com as ada@example.com",
        "  ok  you accepted acme on the shared sign-in https://p99.pitomd.com",
    ] {
        assert!(text.contains(line), "{line} missing:\n{text}");
    }
    assert!(!text.contains("p99 spaces accept acme"), "{text}");
    let config = h.toml();
    assert_eq!(config["door"]["email"].as_str(), Some("ada@example.com"));
    let token = config["door"]["token"].as_str().unwrap().to_owned();
    assert!(!text.contains(&token), "the sign-in token showed");

    let door = format!("{}/health/p99.pitomd.com", h.stub.base);
    let listed = h
        .p99_env(&["signin", "--list", "--json"], &[("P99_DOOR", &door)])
        .ok()
        .json();
    assert_eq!(listed["invites"], json!([]));
    assert_eq!(listed["spaces"].as_array().unwrap().len(), 1);
    let space = &listed["spaces"][0];
    assert_eq!(space["handle"], "acme");
    assert_eq!(space["url"], "https://board.example.com/_p99/");
    assert_eq!(space["joined"], json!(true));
    assert_eq!(space["space"], "acme");

    let (status, said) = checked_as(&h, "ada@example.com", Some("ios"));
    assert_eq!(status, 200, "{said}");
    assert_eq!(said["spaces"][0]["handle"], "acme");
    let (status, said) = checked_as(&h, "grace@example.com", Some("ios"));
    assert_eq!(status, 403, "the stand-in lets any phone in: {said}");
    assert_eq!(said["code"], "desktop_first");

    let again = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "acme",
            "--host",
            "board.example.com",
            "--no-mail",
            "--json",
        ],
        &[("P99_TOKEN", TOKEN)],
    );
    assert_eq!(
        again.ok().json()["shared_sign_in"],
        json!({ "state": "linked", "handle": "acme", "door": DOOR, "accepted": true })
    );
    assert_eq!(door_api(&h, "POST", "accept").len(), 1);
    assert_eq!(door_api(&h, "POST", "code").len(), 3);
}

#[test]
fn us_setup_006_off_a_terminal_setup_names_the_two_commands_and_mails_no_code() {
    let (h, cf) = blank("us-setup-006-json", fresh());
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    let said = out.ok().json();
    assert_eq!(
        said["shared_sign_in"],
        json!({
            "state": "linked", "handle": "acme", "door": DOOR, "accepted": false,
            "next": ["p99 signin ada@example.com", "p99 spaces accept acme"],
        })
    );
    assert!(
        h.stub.seen().iter().all(|r| !r.path.contains("/id/api/")),
        "setup asked the shared sign-in for a code or a list"
    );
    for line in ["  p99 signin ada@example.com", "  p99 spaces accept acme"] {
        assert!(out.stderr.contains(line), "{line} missing:\n{}", out.stderr);
    }
    assert_eq!(
        cf.lock().unwrap().door.state_of("acme", "ada@example.com"),
        Some("pending"),
        "the owner's seat waits for the owner"
    );
    assert!(
        h.toml()
            .get("door")
            .is_none_or(|d| d.get("token").is_none())
    );

    let plain = h.p99_env(
        &[
            "setup",
            "--yes",
            "--space",
            "acme",
            "--host",
            "board.example.com",
            "--no-mail",
        ],
        &[("P99_TOKEN", TOKEN)],
    );
    let text = &plain.ok().stdout;
    let at = text
        .find("See the space in your own list on the shared sign-in:")
        .unwrap_or_else(|| panic!("no next lines:\n{text}"));
    assert!(
        text[at..].contains("  p99 signin ada@example.com\n  p99 spaces accept acme"),
        "{text}"
    );
    assert!(door_api(&h, "POST", "code").is_empty());

    let door = format!("{}/health/p99.pitomd.com", h.stub.base);
    let env = [("P99_DOOR", door.as_str())];
    h.p99_env(&["signin", "ada@example.com"], &env).ok();
    let signed = h
        .p99_env(
            &["signin", "ada@example.com", "--code", "246810", "--json"],
            &env,
        )
        .ok()
        .json();
    assert_eq!(signed["spaces"], json!([]));
    assert_eq!(
        signed["invites"],
        json!([{ "handle": "acme", "name": "acme", "url": "https://board.example.com/_p99/" }])
    );
    let accepted = h
        .p99_env(&["spaces", "accept", "acme", "--json"], &env)
        .ok()
        .json();
    assert_eq!(accepted["joined"], json!(true));
    assert_eq!(accepted["space"], "acme");
    assert_eq!(
        cf.lock().unwrap().door.state_of("acme", "ada@example.com"),
        Some("accepted")
    );
}

#[test]
fn us_setup_006_setup_accepts_at_once_for_an_owner_already_signed_in_at_the_shared_sign_in() {
    let (h, cf) = blank("us-setup-006-signed-in", fresh());
    let door = format!("{}/health/p99.pitomd.com", h.stub.base);
    let env = [("P99_DOOR", door.as_str())];
    h.p99_env(&["signin", "ada@example.com"], &env).ok();
    h.p99_env(&["signin", "ada@example.com", "--code", "246810"], &env)
        .ok();
    let codes = door_api(&h, "POST", "code").len();
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    assert_eq!(
        out.ok().json()["shared_sign_in"],
        json!({ "state": "linked", "handle": "acme", "door": DOOR, "accepted": true })
    );
    assert_eq!(
        door_api(&h, "POST", "code").len(),
        codes,
        "a code was mailed"
    );
    assert_eq!(door_api(&h, "POST", "check").len(), 1);
    let accepts = door_api(&h, "POST", "accept");
    assert_eq!(accepts.len(), 1);
    assert_eq!(accepts[0].json(), json!({ "handle": "acme" }));
    assert_eq!(
        cf.lock().unwrap().door.state_of("acme", "ada@example.com"),
        Some("accepted")
    );
    assert!(
        out.stderr
            .contains("  ok  you accepted acme on the shared sign-in https://p99.pitomd.com"),
        "{}",
        out.stderr
    );
}

#[test]
fn us_setup_006_setup_accepts_nothing_for_a_sign_in_under_another_e_mail() {
    let (h, cf) = blank("us-setup-006-other-e-mail", fresh());
    let door = format!("{}/health/p99.pitomd.com", h.stub.base);
    let env = [("P99_DOOR", door.as_str())];
    h.p99_env(&["signin", "grace@example.com"], &env).ok();
    h.p99_env(&["signin", "grace@example.com", "--code", "246810"], &env)
        .ok();
    let token = h.toml()["door"]["token"].as_str().unwrap().to_owned();
    let codes = door_api(&h, "POST", "code").len();
    let mut args = BOARD.to_vec();
    args.push("--json");
    let out = setup(&h, &args);
    assert_eq!(
        out.ok().json()["shared_sign_in"],
        super::door::linked_unaccepted("acme", DOOR)
    );
    assert!(
        out.stderr.contains(
            "the shared sign-in https://p99.pitomd.com holds no invitation to acme for grace@example.com yet"
        ),
        "{}",
        out.stderr
    );
    assert!(door_api(&h, "POST", "accept").is_empty());
    assert_eq!(
        door_api(&h, "POST", "code").len(),
        codes,
        "a code was mailed"
    );
    assert_eq!(door_api(&h, "POST", "check").len(), 1);
    let state = cf.lock().unwrap();
    assert_eq!(
        state.door.state_of("acme", "ada@example.com"),
        Some("pending"),
        "the owner's seat was accepted under another person's sign-in"
    );
    assert_eq!(state.door.state_of("acme", "grace@example.com"), None);
    drop(state);
    let config = h.toml();
    assert_eq!(config["door"]["email"].as_str(), Some("grace@example.com"));
    assert_eq!(config["door"]["token"].as_str(), Some(token.as_str()));
}

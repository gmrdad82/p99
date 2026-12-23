use serde_json::json;

use crate::home::Home;
use crate::stub::{Reply, Req, Stub};

const CODE: &str = "246810";
const TOKEN: &str = "door-token-0123456789abcdefghijklmnopqrstuvw";
const MISSED: &str = "no space knows that P99 code; check it against your invite mail";
const NEEDS_TOTP: &str = "this code also needs the 6-digit code from your authenticator";
const SESSION: &str = "space-token-0123456789abcdefghijklmnopqrstu";

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Link {
    pub handle: String,
    pub host: String,
    pub name: String,
    pub key_hash: String,
    pub live: bool,
}

#[derive(Clone, Debug, Default)]
pub struct Links {
    pub taken: Vec<String>,
    pub rows: Vec<Link>,
    pub not_yet: bool,
    pub closed: Option<(u16, &'static str)>,
    pub gone: Vec<String>,
    pub deaf: Option<(u16, &'static str)>,
}

pub struct Proof {
    pub handle: String,
    pub key_hash: String,
}

fn refused(status: u16, error: &str, code: Option<&str>) -> Reply {
    let mut body = json!({ "error": error });
    if let Some(code) = code {
        body["code"] = json!(code);
    }
    Reply::json(status, body)
}

fn handle_fits(text: &str) -> bool {
    let mut bytes = text.bytes();
    text.len() <= 63
        && bytes
            .next()
            .is_some_and(|b| b.is_ascii_lowercase() || b.is_ascii_digit())
        && bytes.all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
}

pub fn link_routes(links: &mut Links, proof: Option<Proof>, req: &Req) -> Option<Reply> {
    let at = req.path.find("/id/link/")?;
    let route = &req.path[at + "/id/link/".len()..];
    let given = req.json();
    if req.method != "POST" {
        return Some(refused(404, "no such route", None));
    }
    if given["v"] != 1 {
        return Some(refused(
            400,
            "this p99 is newer or older than the shared sign-in; update p99",
            None,
        ));
    }
    if route == "unlink" {
        let handle = given["handle"].as_str().unwrap_or_default().to_owned();
        if let Some((status, why)) = links.deaf {
            return Some(refused(status, why, None));
        }
        let Some(at) = links.rows.iter().position(|r| r.handle == handle && r.live) else {
            return Some(refused(404, "no such link", None));
        };
        let still = proof
            .as_ref()
            .is_some_and(|p| p.handle == handle && p.key_hash == links.rows[at].key_hash);
        if still {
            return Some(refused(
                409,
                "the space still proves its link; remove its link key first",
                Some("still_linked"),
            ));
        }
        links.rows.remove(at);
        links.gone.push(handle.clone());
        return Some(Reply::ok(
            json!({ "unlinked": true, "handle": handle, "v": 1 }),
        ));
    }
    let host = given["host"].as_str().unwrap_or_default().to_owned();
    if host.is_empty() || host.contains([':', '/']) || !host.contains('.') {
        return Some(refused(
            400,
            "a space links by a public host name, not an IP address or a private name",
            None,
        ));
    }
    let proves = |row: &Link| {
        proof
            .as_ref()
            .is_some_and(|p| p.handle == row.handle && p.key_hash == row.key_hash)
    };
    Some(match route {
        "reserve" => {
            let want = given["want"].as_str().unwrap_or_default().to_owned();
            let name = given["name"].as_str().unwrap_or_default().to_owned();
            let key_hash = given["key_hash"].as_str().unwrap_or_default().to_owned();
            if !handle_fits(&want) {
                return Some(refused(
                    400,
                    "a handle is 1 to 63 lowercase letters, digits or dashes, starting with a letter or digit",
                    None,
                ));
            }
            if name.trim().is_empty() {
                return Some(refused(400, "a space's name has 1 to 64 characters", None));
            }
            if key_hash.len() != 64
                || !key_hash
                    .bytes()
                    .all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b))
            {
                return Some(refused(
                    400,
                    "key_hash is the SHA-256 of the link key, 64 lowercase hex digits",
                    None,
                ));
            }
            if let Some((status, why)) = links.closed {
                return Some(refused(status, why, None));
            }
            if ["main", "p99", "admin"].contains(&want.as_str()) {
                return Some(refused(409, &format!("{want} is reserved"), None));
            }
            if let Some(was) = links.rows.iter().find(|r| r.host == host && r.live)
                && proves(was)
            {
                return Some(refused(
                    409,
                    &format!("this address is already linked as {}", was.handle),
                    Some("already_linked"),
                ));
            }
            links.rows.retain(|r| r.host != host);
            let used = |handle: &str| {
                links.taken.iter().any(|t| t == handle)
                    || links.rows.iter().any(|r| r.handle == handle)
            };
            let handle = (1..=99)
                .map(|n| {
                    if n == 1 {
                        want.clone()
                    } else {
                        format!("{want}-{n}")
                    }
                })
                .find(|h| !used(h))
                .unwrap_or_else(|| want.clone());
            links.rows.push(Link {
                handle: handle.clone(),
                host,
                name,
                key_hash,
                live: false,
            });
            Reply::json(
                201,
                json!({ "handle": handle, "held_until": "2027-01-03T09:15:00.000Z", "v": 1 }),
            )
        }
        "confirm" => {
            let handle = given["handle"].as_str().unwrap_or_default();
            let not_yet = links.not_yet;
            let Some(row) = links
                .rows
                .iter_mut()
                .find(|r| r.handle == handle && r.host == host)
            else {
                return Some(refused(
                    404,
                    "no such reservation; link the space again",
                    None,
                ));
            };
            let proved = proof
                .as_ref()
                .is_some_and(|p| p.handle == row.handle && p.key_hash == row.key_hash);
            if not_yet || !proved {
                return Some(refused(
                    409,
                    "the space doesn't prove its link yet; try again in a moment",
                    Some("not_yet"),
                ));
            }
            row.live = true;
            Reply::ok(
                json!({ "handle": handle, "url": format!("https://{host}/_p99/"), "state": "live", "v": 1 }),
            )
        }
        _ => refused(404, "no such route", None),
    })
}

fn stand_in() -> Stub {
    Stub::new(move |req: &Req| {
        let base = format!("http://{}", req.header("host").unwrap_or(""));
        let listed = json!([
            { "handle": "acme", "slug": "acme", "name": "Acme Co", "url": format!("{base}/_p99/") },
            { "handle": "globex", "slug": "gx", "name": "Globex", "url": format!("{base}/_p99/") },
        ]);
        if req.is("POST", "/id/api/find") {
            if req.json()["code"] != "k7m2-q9x4-ab3d" {
                return Reply::json(404, json!({ "error": MISSED }));
            }
            Reply::ok(json!({ "spaces": [listed[1].clone()] }))
        } else if req.is("POST", "/id/api/code") {
            Reply::json(202, json!({ "sent": true }))
        } else if req.is("POST", "/id/api/check") {
            if req.json()["code"] != CODE {
                return Reply::json(401, json!({ "error": "that code is wrong or expired" }));
            }
            Reply::ok(
                json!({ "token": TOKEN, "email": "ada@example.com", "expires_at": "2027-01-03T09:00:00Z", "spaces": listed }),
            )
        } else if req.is("GET", "/id/api/spaces") {
            if req.header("authorization") != Some(&format!("Bearer {TOKEN}")) {
                return Reply::json(401, json!({ "error": "sign in again" }));
            }
            Reply::ok(json!({ "email": "ada@example.com", "spaces": listed }))
        } else if req.is("POST", "/_p99/app/session") {
            let asked = req.json();
            if asked["code"] == "k7m2-q9x4-ab3d" && asked.get("totp").is_none() {
                return Reply::json(
                    401,
                    json!({ "error": "unauthorized", "message": NEEDS_TOTP }),
                );
            }
            if asked["code"] != "k7m2-q9x4-ab3d" || asked["totp"] != "135790" {
                return Reply::json(
                    401,
                    json!({ "error": "unauthorized", "message": "that code doesn't match" }),
                );
            }
            Reply::ok(json!({
                "token": SESSION, "expires_at": "2027-01-03T09:00:00Z", "email": "ada@example.com",
                "name": "Ada Lovelace", "role": "editor",
                "space": { "slug": "gx", "name": "Globex", "handle": "globex" },
            }))
        } else if req.is("GET", "/_p99/api/issues") {
            if req.header("authorization") != Some(&format!("Bearer {SESSION}"))
                || req.header("x-p99-app") != Some("1")
            {
                return Reply::json(
                    401,
                    json!({ "error": "unauthorized", "message": "sign in again" }),
                );
            }
            Reply::ok(json!({ "items": [], "next_cursor": null }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    })
}

fn home(name: &str) -> Home {
    Home::with_config(
        name,
        stand_in(),
        "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n",
    )
}

#[test]
fn us_door_002_signin_mails_a_code_and_the_code_lists_her_spaces() {
    let h = home("us-door-002-signin");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let asked = h.p99_env(&["signin", "Ada@Example.com"], &door);
    asked.ok();
    assert!(
        asked.stdout.contains("a 6-digit code is on its way"),
        "{}",
        asked.stdout
    );
    assert_eq!(
        h.stub.call("POST", "/id/api/code").json(),
        json!({ "email": "ada@example.com" })
    );
    h.p99_env(&["signin", "ada@example.com", "--code", "000000"], &door)
        .refused("that code is wrong or expired");
    let signed = h.p99_env(
        &["signin", "ada@example.com", "--code", CODE, "--json"],
        &door,
    );
    let answer = signed.ok().json();
    assert_eq!(answer["email"], "ada@example.com");
    let handles: Vec<_> = answer["spaces"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| (s["handle"].clone(), s["joined"].clone()))
        .collect();
    assert_eq!(
        handles,
        [
            (json!("acme"), json!(false)),
            (json!("globex"), json!(false))
        ]
    );
    let config = h.toml();
    assert_eq!(config["door"]["email"].as_str(), Some("ada@example.com"));
    assert_eq!(config["door"]["token"].as_str(), Some(TOKEN));
}

#[test]
fn us_door_002_join_adds_the_space_and_p99_reaches_it_with_its_token() {
    let h = home("us-door-002-join");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["join", "globex", "--code", "zzzz-zzzz-zzzz"], &door)
        .refused(MISSED);
    h.p99_env(&["signin", "ada@example.com", "--code", CODE], &door)
        .ok();
    h.p99_env(&["join", "nowhere", "--code", "k7m2-q9x4-ab3d"], &door)
        .refused("that code belongs to Globex (globex), not nowhere");
    h.p99_env(
        &[
            "join",
            "globex",
            "--code",
            "k7m2-q9x4-ab3d",
            "--totp",
            "000000",
        ],
        &door,
    )
    .refused("that code doesn't match");
    let joined = h.p99_env(
        &[
            "join",
            "globex",
            "--code",
            "k7m2-q9x4-ab3d",
            "--totp",
            "135790",
            "--json",
        ],
        &door,
    );
    let answer = joined.ok().json();
    assert_eq!(
        (answer["space"].as_str(), answer["role"].as_str()),
        (Some("globex"), Some("editor"))
    );
    let config = h.toml();
    let space = &config["spaces"]["globex"];
    assert_eq!(space["session"].as_str(), Some(SESSION));
    assert_eq!(space["handle"].as_str(), Some("globex"));
    assert_eq!(
        space["url"].as_str(),
        Some(format!("{}/_p99", h.stub.base).as_str())
    );
    assert!(space.get("key").is_none() && space.get("token").is_none());
    h.p99_env(&["list", "--space", "globex", "--json"], &door)
        .ok();
    assert_eq!(h.stub.calls("GET", "/_p99/api/issues").len(), 1);
    let again = h.p99_env(
        &["signin", "ada@example.com", "--code", CODE, "--json"],
        &door,
    );
    let listed = again.ok().json();
    assert_eq!(listed["spaces"][1]["joined"], json!(true));
}

#[test]
fn us_door_002_join_with_code_alone() {
    let h = Home::with_config("us-door-002-code-alone", stand_in(), "");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["join", "--code", "k7m2-q9x4-ab3d"], &door)
        .refused(&format!("{NEEDS_TOTP}; add --totp <6 digits>"));
    let link = format!("{}/globex#p99=k7m2-q9x4-ab3d", h.stub.base);
    let joined = h.p99_env(
        &["join", "--code", &link, "--totp", "135790", "--json"],
        &door,
    );
    let answer = joined.ok().json();
    assert_eq!(answer["space"], "globex");
    assert_eq!(answer["name"], "Globex");
    assert_eq!(answer["email"], "ada@example.com");
    assert_eq!(
        h.stub.calls("POST", "/id/api/find")[1].json(),
        json!({ "code": "k7m2-q9x4-ab3d" })
    );
    assert!(h.stub.calls("POST", "/id/api/code").is_empty());
    assert!(h.stub.calls("POST", "/id/api/check").is_empty());
    let config = h.toml();
    assert_eq!(config["door"]["email"].as_str(), Some("ada@example.com"));
    assert!(config["door"].get("token").is_none());
    let space = &config["spaces"]["globex"];
    assert_eq!(space["session"].as_str(), Some(SESSION));
    assert_eq!(
        space["url"].as_str(),
        Some(format!("{}/_p99", h.stub.base).as_str())
    );
    h.p99_env(&["list", "--space", "globex", "--json"], &door)
        .ok();
    assert_eq!(h.stub.calls("GET", "/_p99/api/issues").len(), 1);
}

#[test]
fn us_door_003_join_a_space_by_its_address_with_no_shared_sign_in() {
    let h = Home::with_config("us-door-003-address", stand_in(), "");
    let shared = Stub::new(|_| {
        Reply::json(
            500,
            json!({ "error": "the shared sign-in must not be asked" }),
        )
    });
    let door = [("P99_DOOR", shared.base.as_str())];
    let address = h.stub.base.clone();
    h.p99_env(
        &["join", "--url", &address, "--code", "k7m2-q9x4-ab3d"],
        &door,
    )
    .refused(&format!("{NEEDS_TOTP}; add --totp <6 digits>"));
    let joined = h
        .p99_env(
            &[
                "join",
                "--url",
                &address,
                "--code",
                "k7m2-q9x4-ab3d",
                "--totp",
                "135790",
                "--json",
            ],
            &door,
        )
        .ok()
        .json();
    assert_eq!(joined["space"], "globex");
    assert_eq!(joined["name"], "Globex");
    assert_eq!(joined["email"], "ada@example.com");
    let space = &h.toml()["spaces"]["globex"];
    assert_eq!(space["session"].as_str(), Some(SESSION));
    let base = format!("{address}/_p99");
    assert_eq!(space["url"].as_str(), Some(base.as_str()));
    assert_eq!(space["board"].as_str(), Some(base.as_str()));
    h.p99_env(&["list", "--space", "globex", "--json"], &door)
        .ok();
    assert_eq!(h.stub.calls("GET", "/_p99/api/issues").len(), 1);
    assert!(h.stub.calls("POST", "/id/api/find").is_empty());
    assert!(shared.seen().is_empty(), "the shared sign-in was asked");
}

#[test]
fn us_door_003_an_invite_link_on_the_space_s_own_address_joins_with_no_url() {
    let h = Home::with_config("us-door-003-link", stand_in(), "");
    let shared = Stub::new(|_| {
        Reply::json(
            500,
            json!({ "error": "the shared sign-in must not be asked" }),
        )
    });
    let door = [("P99_DOOR", shared.base.as_str())];
    let link = format!("{}/#p99=k7m2-q9x4-ab3d", h.stub.base);
    let joined = h
        .p99_env(
            &["join", "--code", &link, "--totp", "135790", "--json"],
            &door,
        )
        .ok()
        .json();
    assert_eq!(joined["space"], "globex");
    assert!(shared.seen().is_empty());
    h.p99_env(
        &[
            "join",
            "--url",
            "not an address",
            "--code",
            "k7m2-q9x4-ab3d",
        ],
        &door,
    )
    .refused("enter the space's address, such as p99.example.com, or paste the invite link that carries it");
}

fn kept_in_keychain(h: &Home, name: &str) -> Option<String> {
    std::fs::read_to_string(h.dir.join("keychain").join(format!("p99.{name}"))).ok()
}

#[test]
fn us_keys_001_signin_and_join_keep_their_secrets_in_the_keychain_when_asked() {
    let h = home("us-keys-001-store");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(
        &[
            "signin",
            "ada@example.com",
            "--code",
            CODE,
            "--store",
            "keychain",
        ],
        &door,
    )
    .ok();
    let config = h.config();
    assert!(
        config.contains("token = \"keychain:door.token\""),
        "{config}"
    );
    assert!(!config.contains(TOKEN));
    assert_eq!(kept_in_keychain(&h, "door.token").as_deref(), Some(TOKEN));

    h.write(&format!("{config}\n[secrets]\ndefault = \"keychain\"\n"));
    let joined = h.p99_env(
        &[
            "join",
            "globex",
            "--code",
            "k7m2-q9x4-ab3d",
            "--totp",
            "135790",
            "--json",
        ],
        &door,
    );
    let out = joined.ok();
    assert!(!out.stdout.contains(SESSION) && !out.stderr.contains(SESSION));
    let config = h.toml();
    assert_eq!(
        config["spaces"]["globex"]["session"].as_str(),
        Some("keychain:globex.session")
    );
    assert_eq!(
        kept_in_keychain(&h, "globex.session").as_deref(),
        Some(SESSION)
    );
    h.p99_env(&["list", "--space", "globex", "--json"], &door)
        .ok();
    assert_eq!(h.stub.calls("GET", "/_p99/api/issues").len(), 1);

    h.p99_env(&["join", "--code", "k7m2-q9x4-ab3d", "--store", "safe"], &door)
        .refused("safe is no place to keep a secret; where a new secret is kept: keychain, config (the config file, mode 0600), or command:<name> (a name your [secrets] command already reads)");
}

#[test]
fn us_keys_001_without_store_the_cli_keeps_what_it_kept_before() {
    let h = home("us-keys-001-plain");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["signin", "ada@example.com", "--code", CODE], &door)
        .ok();
    assert!(h.config().contains(TOKEN));
    assert!(!h.dir.join("keychain").exists());
}

#[test]
fn us_keys_002_secrets_move_takes_a_secret_out_of_the_config_and_never_prints_it() {
    let h = home("us-keys-002-move");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["signin", "ada@example.com", "--code", CODE], &door)
        .ok();
    let moved = h.p99(&[
        "secrets",
        "move",
        "door.token",
        "--to",
        "keychain",
        "--json",
    ]);
    let out = moved.ok();
    assert!(!out.stdout.contains(TOKEN) && !out.stderr.contains(TOKEN));
    assert_eq!(out.json()["kind"], "keychain");
    assert!(!h.config().contains(TOKEN));
    assert_eq!(kept_in_keychain(&h, "door.token").as_deref(), Some(TOKEN));

    let bin = h.dir.join("bin");
    std::fs::create_dir_all(&bin).unwrap();
    let pass = bin.join("fake-pass");
    std::fs::write(
        &pass,
        format!("#!/bin/sh\n[ \"$1\" = show ] && [ \"$2\" = door.token ] && echo '{TOKEN}' && exit 0\necho \"p99/$2 is not there\" >&2\nexit 1\n"),
    )
    .unwrap();
    use std::os::unix::fs::PermissionsExt;
    std::fs::set_permissions(&pass, std::fs::Permissions::from_mode(0o755)).unwrap();
    let text = format!(
        "{}\n[secrets]\ncommand = [\"{}\", \"show\", \"{{name}}\"]\n",
        h.config(),
        pass.display()
    );
    h.write(&text);
    h.p99(&["secrets", "move", "door.token", "--to", "command:elsewhere"])
        .refused("secret:elsewhere: p99/elsewhere is not there");
    let moved = h.p99(&["secrets", "move", "door.token", "--to", "command"]);
    let out = moved.ok();
    assert!(!out.stdout.contains(TOKEN));
    assert!(h.config().contains("token = \"secret:door.token\""));
    assert_eq!(
        kept_in_keychain(&h, "door.token"),
        None,
        "the keychain copy is gone"
    );
    h.p99(&["secrets", "move", "main.nothing", "--to", "keychain"])
        .refused("the config holds no secret main.nothing; name one of door.token, or <space>.token, .key, .session, .code, .resend_key, .access_client_secret, .authenticator, .apns_key or .fcm_key");
}

#[test]
fn us_door_005_signin_list_reads_her_spaces_again_and_signout_forgets_the_sign_in() {
    let h = home("us-door-005-signout");
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["signin", "--list"], &door)
        .refused("you're not signed in on this device; run p99 signin <your e-mail>");
    h.p99_env(&["signin", "ada@example.com", "--code", CODE], &door)
        .ok();
    let listed = h.p99_env(&["signin", "--list", "--json"], &door);
    let answer = listed.ok().json();
    assert_eq!(answer["email"], "ada@example.com");
    assert_eq!(answer["spaces"][1]["handle"], "globex");
    assert_eq!(answer["spaces"][1]["joined"], false);
    let plain = h.p99_env(&["signin", "--list"], &door);
    assert!(
        plain
            .ok()
            .stdout
            .contains("globex  Globex  p99 join globex --code <your code>"),
        "{}",
        plain.stdout
    );
    h.p99_env(&["signin", "--list", "ada@example.com"], &door)
        .clap("the argument '--list' cannot be used with");

    let out = h.p99_env(&["signout", "--json"], &door);
    let said = out.ok().json();
    assert_eq!(said["signed_out"], true);
    assert_eq!(said["email"], "ada@example.com");
    assert_eq!(h.stub.calls("POST", "/id/api/signout").len(), 1);
    let config = h.toml();
    assert!(
        config
            .get("door")
            .and_then(|d| d.get("token"))
            .is_none_or(|t| t.as_str() == Some(""))
    );
    assert!(
        config
            .get("door")
            .and_then(|d| d.get("email"))
            .is_none_or(|e| e.as_str() == Some(""))
    );
    let again = h.p99_env(&["signout"], &door);
    assert!(
        again
            .ok()
            .stdout
            .starts_with("You weren't signed in by e-mail")
    );
    h.p99_env(&["signin", "--list"], &door)
        .refused("you're not signed in on this device; run p99 signin <your e-mail>");
}

#[test]
fn us_door_005_a_sign_in_the_shared_board_ended_is_forgotten_at_the_next_list() {
    let h = Home::with_config(
        "us-door-005-ended",
        stand_in(),
        "[door]\nemail = \"ada@example.com\"\ntoken = \"an-ended-door-token\"\n",
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    h.p99_env(&["signin", "--list"], &door)
        .refused("sign in again: your sign-in on this device ended; run p99 signin <your e-mail>");
    let config = h.toml();
    assert!(
        config
            .get("door")
            .and_then(|d| d.get("token"))
            .is_none_or(|t| t.as_str() == Some(""))
    );
    assert!(
        config
            .get("door")
            .and_then(|d| d.get("email"))
            .is_none_or(|e| e.as_str() == Some(""))
    );
    h.p99_env(&["signin", "--list"], &door)
        .refused("you're not signed in on this device; run p99 signin <your e-mail>");
}

fn named(handle: &'static str, worker: &'static str, name: &'static str) -> Stub {
    Stub::new(move |req: &Req| {
        let base = format!("http://{}", req.header("host").unwrap_or(""));
        let listed = json!([
            { "handle": handle, "slug": handle, "name": name, "url": format!("{base}/_p99/") },
        ]);
        if req.is("POST", "/id/api/check") {
            Reply::ok(
                json!({ "token": TOKEN, "email": "ada@example.com", "expires_at": "2027-01-03T09:00:00Z", "spaces": listed }),
            )
        } else if req.is("GET", "/id/api/spaces") {
            Reply::ok(json!({ "email": "ada@example.com", "spaces": listed }))
        } else if req.is("POST", "/_p99/app/session") {
            Reply::ok(json!({
                "token": SESSION, "expires_at": "2027-01-03T09:00:00Z", "email": "ada@example.com",
                "name": "Ada Lovelace", "role": "viewer",
                "space": { "slug": "main", "name": name, "handle": worker },
            }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    })
}

#[test]
fn us_door_006_a_listed_space_with_the_name_of_her_own_on_another_address_joins_beside_it() {
    let mine = "[spaces.main]\nname = \"Mine\"\nurl = \"https://p99.example.com/_p99\"\nboard = \"https://p99.example.com/_p99\"\nkey = \"made-up-key\"\n";
    let h = Home::with_config(
        "us-door-006-same-name",
        named("main", "main", "Their Space"),
        mine,
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let signed = h
        .p99_env(
            &["signin", "ada@example.com", "--code", CODE, "--json"],
            &door,
        )
        .ok()
        .json();
    assert_eq!(signed["spaces"][0]["handle"], "main");
    assert_eq!(signed["spaces"][0]["joined"], json!(false));
    assert!(signed["spaces"][0].get("space").is_none());
    let lines = h.p99_env(&["signin", "--list"], &door).ok().stdout.clone();
    assert!(
        lines.contains("main  Their Space  p99 join main --code <your code>"),
        "{lines}"
    );
    let address = h.stub.base.clone();
    let joined = h
        .p99_env(
            &[
                "join",
                "--url",
                &address,
                "--code",
                "k7m2-q9x4-ab3d",
                "--json",
            ],
            &door,
        )
        .ok()
        .json();
    assert_eq!(joined["space"], "main-2");
    assert_eq!(joined["handle"], "main");
    let config = h.toml();
    let spaces = config["spaces"].as_table().unwrap();
    assert_eq!(spaces.len(), 2);
    let own = &spaces["main"];
    assert_eq!(own["url"].as_str(), Some("https://p99.example.com/_p99"));
    assert_eq!(own["board"].as_str(), Some("https://p99.example.com/_p99"));
    assert_eq!(own["key"].as_str(), Some("made-up-key"));
    assert_eq!(own["name"].as_str(), Some("Mine"));
    assert!(own.get("session").is_none() && own.get("handle").is_none());
    let theirs = &spaces["main-2"];
    let base = format!("{address}/_p99");
    assert_eq!(theirs["url"].as_str(), Some(base.as_str()));
    assert_eq!(theirs["session"].as_str(), Some(SESSION));
    assert_eq!(theirs["handle"].as_str(), Some("main"));
    assert!(theirs.get("key").is_none());
    let again = h
        .p99_env(&["signin", "--list", "--json"], &door)
        .ok()
        .json();
    assert_eq!(again["spaces"][0]["joined"], json!(true));
    assert_eq!(again["spaces"][0]["space"], "main-2");
    let lines = h.p99_env(&["signin", "--list"], &door).ok().stdout.clone();
    assert!(
        lines.contains("main  Their Space  joined as main-2"),
        "{lines}"
    );
    h.p99_env(
        &["join", "--url", &address, "--code", "k7m2-q9x4-ab3d"],
        &door,
    )
    .ok();
    assert_eq!(h.toml()["spaces"].as_table().unwrap().len(), 2);
}

#[test]
fn us_door_007_a_space_joined_as_main_and_later_listed_as_acme_is_the_same_space() {
    let h = Home::with_config(
        "us-door-007-listed-later",
        named("acme", "main", "Acme Co"),
        "",
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let address = h.stub.base.clone();
    let joined = h
        .p99_env(
            &[
                "join",
                "--url",
                &address,
                "--code",
                "k7m2-q9x4-ab3d",
                "--json",
            ],
            &door,
        )
        .ok()
        .json();
    assert_eq!(joined["space"], "main");
    assert_eq!(h.toml()["spaces"]["main"]["handle"].as_str(), Some("main"));
    let signed = h
        .p99_env(
            &["signin", "ada@example.com", "--code", CODE, "--json"],
            &door,
        )
        .ok()
        .json();
    assert_eq!(signed["spaces"][0]["handle"], "acme");
    assert_eq!(signed["spaces"][0]["joined"], json!(true));
    assert_eq!(signed["spaces"][0]["space"], "main");
    let config = h.toml();
    let spaces = config["spaces"].as_table().unwrap();
    assert_eq!(spaces.len(), 1);
    assert_eq!(spaces["main"]["handle"].as_str(), Some("acme"));
    assert_eq!(spaces["main"]["session"].as_str(), Some(SESSION));
    let lines = h.p99_env(&["signin", "--list"], &door).ok().stdout.clone();
    assert!(lines.contains("acme  Acme Co  joined as main"), "{lines}");
    assert_eq!(h.toml()["spaces"].as_table().unwrap().len(), 1);
}

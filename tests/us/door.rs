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

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Seat {
    pub handle: String,
    pub email: String,
    pub state: &'static str,
}

#[derive(Clone, Debug, Default)]
pub struct Links {
    pub taken: Vec<String>,
    pub rows: Vec<Link>,
    pub not_yet: bool,
    pub standing: Option<(usize, u64)>,
    pub closed: Option<(u16, &'static str)>,
    pub gone: Vec<String>,
    pub deaf: Option<(u16, &'static str)>,
    pub seats: Vec<Seat>,
    pub mailed: Vec<String>,
    pub sessions: Vec<(String, String)>,
    pub set_up: Vec<String>,
}

pub const DESKTOP_FIRST: &str = "Set up P99 on your computer first, then sign in here.";
const NO_INVITE: &str = "no invitation from that space waits for you";

impl Links {
    fn stands(&mut self) -> Option<u64> {
        let (left, wait) = self.standing?;
        self.standing = (left > 1).then_some((left - 1, wait));
        Some(wait)
    }

    pub fn seat(&mut self, handle: &str, email: &str) {
        let email = email.trim().to_lowercase();
        if email.is_empty()
            || self
                .seats
                .iter()
                .any(|s| s.handle == handle && s.email == email)
        {
            return;
        }
        self.seats.push(Seat {
            handle: handle.to_owned(),
            email,
            state: "pending",
        });
    }

    pub fn state_of(&self, handle: &str, email: &str) -> Option<&'static str> {
        self.seats
            .iter()
            .find(|s| s.handle == handle && s.email == email)
            .map(|s| s.state)
    }

    fn listed(&self, email: &str) -> (Vec<serde_json::Value>, Vec<serde_json::Value>) {
        let of = |state: &str| -> Vec<&Link> {
            self.rows
                .iter()
                .filter(|r| r.live && self.state_of(&r.handle, email) == Some(state))
                .collect()
        };
        let url = |r: &Link| format!("https://{}/_p99/", r.host);
        (
            of("accepted")
                .into_iter()
                .map(|r| json!({ "handle": r.handle, "slug": r.handle, "name": r.name, "url": url(r), "linked": true, "version": null }))
                .collect(),
            of("pending")
                .into_iter()
                .map(|r| json!({ "handle": r.handle, "name": r.name, "url": url(r) }))
                .collect(),
        )
    }
}

pub fn linked_unaccepted(handle: &str, door: &str) -> serde_json::Value {
    json!({
        "state": "linked", "handle": handle, "door": door, "accepted": false,
        "next": ["p99 signin ada@example.com", format!("p99 spaces accept {handle}")],
    })
}

fn companion(req: &Req) -> bool {
    let said = req
        .header("x-p99-client")
        .unwrap_or("")
        .trim()
        .to_lowercase();
    req.header("origin").is_some() || !(said.is_empty() || said == "desktop")
}

pub fn api_routes(links: &mut Links, req: &Req) -> Option<Reply> {
    let at = req.path.find("/id/api/")?;
    let route = &req.path[at + "/id/api/".len()..];
    let given = req.json();
    let text = |name: &str| {
        given[name]
            .as_str()
            .unwrap_or_default()
            .trim()
            .to_lowercase()
    };
    if req.method == "POST" && route == "code" {
        links.mailed.push(text("email"));
        return Some(Reply::json(202, json!({ "sent": true })));
    }
    if req.method == "POST" && route == "check" {
        let email = text("email");
        if given["code"] != CODE || !links.mailed.contains(&email) {
            return Some(refused(401, "that code is wrong or expired", None));
        }
        let phone = companion(req);
        if phone && !links.set_up.contains(&email) {
            return Some(refused(403, DESKTOP_FIRST, Some("desktop_first")));
        }
        if !phone && !links.set_up.contains(&email) {
            links.set_up.push(email.clone());
        }
        links.mailed.retain(|e| *e != email);
        let token = format!("{}{:03}", &TOKEN[..40], links.sessions.len());
        links.sessions.push((token.clone(), email.clone()));
        let (spaces, invites) = links.listed(&email);
        return Some(Reply::ok(
            json!({ "token": token, "email": email, "expires_at": "2027-01-03T09:00:00Z", "spaces": spaces, "invites": invites }),
        ));
    }
    let bearer = req
        .header("authorization")
        .and_then(|v| v.strip_prefix("Bearer "))
        .unwrap_or_default();
    let Some(email) = links
        .sessions
        .iter()
        .find(|(token, _)| token == bearer)
        .map(|(_, email)| email.clone())
    else {
        return Some(refused(401, "sign in again", None));
    };
    if req.method == "GET" && route == "spaces" {
        let (spaces, invites) = links.listed(&email);
        return Some(Reply::ok(
            json!({ "email": email, "spaces": spaces, "invites": invites }),
        ));
    }
    if req.method == "POST" && (route == "accept" || route == "decline") {
        let handle = text("handle");
        let host = given["url"]
            .as_str()
            .and_then(|url| url.trim().strip_prefix("https://"))
            .map(|rest| {
                rest.split(['/', ':'])
                    .next()
                    .unwrap_or_default()
                    .to_lowercase()
            })
            .unwrap_or_default();
        let Some(row) = links
            .rows
            .iter()
            .find(|r| {
                r.live
                    && ((!handle.is_empty() && r.handle == handle)
                        || (handle.is_empty() && !host.is_empty() && r.host == host))
            })
            .cloned()
        else {
            return Some(refused(404, NO_INVITE, None));
        };
        let Some(seat) = links
            .seats
            .iter_mut()
            .find(|s| s.handle == row.handle && s.email == email)
        else {
            return Some(refused(404, NO_INVITE, None));
        };
        if route == "decline" {
            seat.state = "declined";
            return Some(Reply::ok(json!({ "declined": true, "handle": row.handle })));
        }
        seat.state = "accepted";
        return Some(Reply::ok(json!({
            "accepted": true,
            "space": { "handle": row.handle, "slug": row.handle, "name": row.name,
                "url": format!("https://{}/_p99/", row.host), "linked": true, "version": null },
        })));
    }
    Some(refused(404, "no such route", None))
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
        if let Some(wait) = links.stands() {
            let mut reply = json!({ "error": "the space doesn't answer; its listing lapses by itself", "code": "not_yet" });
            reply["wait"] = json!(wait);
            return Some(Reply::json(503, reply));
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
            if let Some(wait) = links.stands() {
                return Some(Reply::json(
                    409,
                    json!({ "error": "the space doesn't prove its link yet; try again in a moment", "code": "not_yet", "wait": wait }),
                ));
            }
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
    let sent = h.stub.call("POST", "/id/api/code").json();
    assert_eq!(
        sent,
        json!({ "email": "ada@example.com", "browser": sent["browser"] })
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
fn us_door_002_a_sign_in_on_a_day_the_mail_limit_was_reached_says_so_for_every_e_mail() {
    let h = Home::with_config(
        "us-door-002-capped",
        Stub::new(|req: &Req| {
            if req.is("POST", "/id/api/code") {
                Reply::json(202, json!({ "sent": true, "capped": true }))
            } else {
                Reply::json(404, json!({ "error": "no such route" }))
            }
        }),
        "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n",
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let mut said = Vec::new();
    for email in ["ada@example.com", "nobody@example.org"] {
        let asked = h.p99_env(&["signin", email], &door);
        asked.ok();
        let lines = asked.lines();
        assert_eq!(
            lines[0],
            "Too many sign-in mails went out today. Try again tomorrow."
        );
        assert_eq!(
            lines[1],
            format!("If a code still reached {email}, run p99 signin {email} --code <code>")
        );
        assert_eq!(lines.len(), 2, "{}", asked.stdout);
        said.push(asked.stdout.replace(email, "<e-mail>"));
        let told = h.p99_env(&["signin", email, "--json"], &door);
        assert_eq!(
            told.ok().json(),
            json!({ "email": email, "sent": true, "capped": true, "said": "Too many sign-in mails went out today. Try again tomorrow." })
        );
    }
    assert_eq!(said[0], said[1], "the same words for every e-mail");
}

#[test]
fn us_door_002_a_code_asked_for_again_names_the_longer_code_and_sends_this_machines_mark() {
    let marks = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
    let kept = marks.clone();
    let h = Home::with_config(
        "us-door-002-longer",
        Stub::new(move |req: &Req| {
            kept.lock().unwrap().push(req.json()["browser"].clone());
            Reply::json(202, json!({ "sent": true, "longer": true }))
        }),
        "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n",
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let asked = h.p99_env(&["signin", "ada@example.com"], &door);
    asked.ok();
    assert_eq!(
        asked.lines()[1],
        "Codes were asked for more than once today, so P99 may have mailed a longer code instead; give it after --code the same way"
    );
    let told = h.p99_env(&["signin", "ada@example.com", "--json"], &door);
    assert_eq!(
        told.ok().json(),
        json!({ "email": "ada@example.com", "sent": true, "longer": true })
    );
    let marks = marks.lock().unwrap();
    assert_eq!(marks.len(), 2);
    assert_eq!(marks[0], marks[1], "one mark a machine");
    assert_eq!(marks[0].as_str().map(str::len), Some(43));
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
    h.p99_env(&["signin", "--list"], &door).refused("you're not signed in on this device; run p99 signin <your e-mail>, or join a space with p99 join");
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
    h.p99_env(&["signin", "--list"], &door).refused("you're not signed in on this device; run p99 signin <your e-mail>, or join a space with p99 join");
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
        .refused("sign in again: the shared sign-in ended on this device and your spaces here stay; run p99 signin <your e-mail>");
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
    h.p99_env(&["signin", "--list"], &door).refused("you're not signed in on this device; run p99 signin <your e-mail>, or join a space with p99 join");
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

fn inviting() -> (Stub, std::sync::Arc<std::sync::Mutex<Links>>) {
    let mut links = Links::default();
    for (handle, host, name) in [
        ("harbor", "p99.harbor.example.net", "Harbor Bikes"),
        ("lab", "board.lab.example.org", "The Lab"),
        ("vault", "p99.vault.example.org", "Vault"),
    ] {
        links.rows.push(Link {
            handle: handle.to_owned(),
            host: host.to_owned(),
            name: name.to_owned(),
            key_hash: "0".repeat(64),
            live: true,
        });
    }
    links.seat("harbor", "ada@example.com");
    links.seat("lab", "ada@example.com");
    links.seat("vault", "grace@example.com");
    let state = std::sync::Arc::new(std::sync::Mutex::new(links));
    let held = state.clone();
    let stub = Stub::new(move |req: &Req| {
        api_routes(&mut held.lock().unwrap(), req)
            .unwrap_or_else(|| Reply::json(404, json!({ "error": "no such route" })))
    });
    (stub, state)
}

#[test]
fn us_door_008_an_invitation_shows_apart_with_its_address_until_she_accepts_or_declines_it() {
    let (stub, state) = inviting();
    let h = Home::with_config(
        "us-door-008-invitations",
        stub,
        "[me]\nname = \"Ada Lovelace\"\nemail = \"ada@example.com\"\n",
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let before = h.p99_env(&["spaces", "--json"], &door).ok().json();
    assert_eq!(before["invites"], json!([]));
    assert!(
        h.stub.seen().is_empty(),
        "the door was asked with no sign-in"
    );
    h.p99_env(&["spaces", "accept", "harbor"], &door)
        .refused("the shared sign-in is not set up on this device; run p99 signin <your e-mail>");
    assert!(h.stub.seen().is_empty());

    h.p99_env(&["signin", "ada@example.com"], &door).ok();
    let signed = h
        .p99_env(
            &["signin", "ada@example.com", "--code", CODE, "--json"],
            &door,
        )
        .ok()
        .json();
    assert_eq!(signed["spaces"], json!([]), "a pending space is not listed");
    let harbor = json!({ "handle": "harbor", "name": "Harbor Bikes", "url": "https://p99.harbor.example.net/_p99/" });
    let lab =
        json!({ "handle": "lab", "name": "The Lab", "url": "https://board.lab.example.org/_p99/" });
    assert_eq!(signed["invites"], json!([harbor, lab]));

    let listed = h.p99_env(&["spaces", "--json"], &door).ok().json();
    assert_eq!(listed["spaces"], json!([]));
    assert_eq!(listed["invites"], json!([harbor, lab]));
    let text = h.p99_env(&["spaces"], &door).ok().stdout.clone();
    let line = text
        .lines()
        .find(|l| l.contains("Harbor Bikes"))
        .unwrap_or_else(|| panic!("no invitation line:\n{text}"));
    assert!(
        line.starts_with("https://p99.harbor.example.net/_p99/")
            && line.ends_with("p99 spaces accept harbor"),
        "{text}"
    );
    let lines = h.p99_env(&["signin", "--list"], &door).ok().stdout.clone();
    assert!(
        lines.contains("https://board.lab.example.org/_p99/  The Lab  p99 spaces accept lab"),
        "{lines}"
    );

    let accepted = h
        .p99_env(&["spaces", "accept", "harbor", "--json"], &door)
        .ok()
        .json();
    assert_eq!(
        accepted,
        json!({ "accepted": true, "handle": "harbor", "name": "Harbor Bikes",
            "url": "https://p99.harbor.example.net/_p99/", "joined": false })
    );
    let after = h
        .p99_env(&["signin", "--list", "--json"], &door)
        .ok()
        .json();
    assert_eq!(after["spaces"][0]["handle"], "harbor");
    assert_eq!(after["spaces"][0]["joined"], json!(false));
    assert_eq!(after["invites"], json!([lab]));
    assert!(
        h.toml()
            .get("spaces")
            .is_none_or(|t| t.as_table().is_some_and(toml::map::Map::is_empty)),
        "accepting joined a space by itself"
    );

    let declined = h
        .p99_env(&["spaces", "decline", "lab", "--json"], &door)
        .ok()
        .json();
    assert_eq!(
        declined,
        json!({ "declined": true, "handle": "lab", "removed": null, "kept": null })
    );
    let listed = h.p99_env(&["spaces", "--json"], &door).ok().json();
    assert_eq!(listed["invites"], json!([]));
    assert_eq!(
        state.lock().unwrap().state_of("lab", "ada@example.com"),
        Some("declined")
    );

    h.p99_env(&["spaces", "accept", "vault"], &door)
        .refused("no invitation from that space waits for you");
    assert_eq!(
        state.lock().unwrap().state_of("vault", "grace@example.com"),
        Some("pending"),
        "another person's invitation was touched"
    );

    let text = h
        .p99_env(&["spaces", "decline", "harbor"], &door)
        .ok()
        .stdout
        .clone();
    assert!(text.starts_with("Declined harbor"), "{text}");
    let last = h
        .p99_env(&["signin", "--list", "--json"], &door)
        .ok()
        .json();
    assert_eq!(last["spaces"], json!([]));
    assert_eq!(last["invites"], json!([]));
}

#[test]
fn us_door_008_joining_a_space_by_its_address_accepts_its_invitation_only_when_she_is_signed_in() {
    let space = named("harbor", "harbor", "Harbor Bikes");
    let host = space.base.trim_start_matches("http://").to_owned();
    let seats = std::sync::Arc::new(std::sync::Mutex::new("pending"));
    let held = seats.clone();
    let invite_url = format!("{}/_p99/", space.base);
    let door = Stub::new(move |req: &Req| {
        if req.header("authorization") != Some(&format!("Bearer {TOKEN}")) {
            return Reply::json(401, json!({ "error": "sign in again" }));
        }
        let mut state = held.lock().unwrap();
        let shown = json!({ "handle": "harbor", "name": "Harbor Bikes", "url": invite_url });
        if req.is("GET", "/id/api/spaces") {
            let invites = if *state == "pending" {
                json!([shown])
            } else {
                json!([])
            };
            Reply::ok(json!({ "email": "ada@example.com", "spaces": [], "invites": invites }))
        } else if req.is("POST", "/id/api/accept") {
            *state = "accepted";
            Reply::ok(
                json!({ "accepted": true, "space": { "handle": "harbor", "slug": "harbor",
                "name": "Harbor Bikes", "url": invite_url, "linked": true, "version": null } }),
            )
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let h = Home::with_config("us-door-008-join-accepts", door, "");
    let env = [("P99_DOOR", h.stub.base.as_str())];
    let join = [
        "join",
        "--url",
        space.base.as_str(),
        "--code",
        "k7m2-q9x4-ab3d",
        "--json",
    ];
    let joined = h.p99_env(&join, &env).ok().json();
    assert_eq!(joined["space"], "harbor");
    assert!(
        h.stub.seen().is_empty(),
        "with no sign-in the shared sign-in was asked"
    );
    assert_eq!(*seats.lock().unwrap(), "pending");

    let text = h.config();
    assert!(text.contains("[door]\n"), "{text}");
    let text = text.replace("[door]\n", &format!("[door]\ntoken = \"{TOKEN}\"\n"));
    h.write(&text);
    h.p99_env(&join, &env).ok();
    let accepts = h.stub.calls("POST", "/id/api/accept");
    assert_eq!(accepts.len(), 1);
    assert_eq!(
        accepts[0].json(),
        json!({ "url": format!("{}/_p99/", space.base) })
    );
    assert_eq!(*seats.lock().unwrap(), "accepted");
    h.p99_env(&join, &env).ok();
    assert_eq!(
        h.stub.calls("POST", "/id/api/accept").len(),
        1,
        "a space with no pending invitation is never named to the shared sign-in"
    );
    for call in h.stub.seen() {
        assert!(!call.text().contains("k7m2"), "the code left for the door");
        if call.method == "GET" {
            assert!(!call.path.contains(&host));
        }
    }
}

#[test]
fn us_door_008_spaces_still_lists_when_the_shared_sign_in_fails_or_ended_the_sign_in() {
    for (name, status, said) in [
        ("us-door-008-door-down", 500, "the store is down"),
        ("us-door-008-door-ended", 401, "sign in again"),
    ] {
        let stub = Stub::new(move |_: &Req| Reply::json(status, json!({ "error": said })));
        let h = Home::with_config(name, stub, &format!("[door]\ntoken = \"{TOKEN}\"\n"));
        let env = [("P99_DOOR", h.stub.base.as_str())];
        let out = h.p99_env(&["spaces", "--json"], &env);
        let listed = out.ok().json();
        assert!(listed["spaces"].is_array(), "{listed}");
        assert_eq!(listed["invites"], json!([]));
        assert_eq!(
            listed["shared_sign_in"],
            if status == 500 {
                "no_answer"
            } else {
                "answered"
            }
        );
        assert_eq!(h.stub.calls("GET", "/id/api/spaces").len(), 1);
        assert_eq!(
            out.stderr.contains("could not be asked for invitations"),
            status == 500,
            "{}",
            out.stderr
        );
        assert!(!out.stderr.contains(TOKEN) && !out.stdout.contains(TOKEN));
        h.p99_env(&["spaces", "--space", "nowhere", "--json"], &env);
        assert_eq!(
            h.stub.calls("GET", "/id/api/spaces").len(),
            1,
            "a named space asked the shared sign-in"
        );
    }
}

#[test]
fn us_door_008_spaces_waits_three_seconds_for_the_shared_sign_in_then_lists_what_this_machine_knows()
 {
    let stub = Stub::new(move |_: &Req| {
        std::thread::sleep(std::time::Duration::from_secs(8));
        Reply::ok(json!({ "email": "ada@example.com", "spaces": [], "invites": [] }))
    });
    let h = Home::with_config(
        "us-door-008-door-hangs",
        stub,
        &format!(
            "[door]\ntoken = \"{TOKEN}\"\n\n[spaces.shop]\nname = \"Example Shop\"\nurl = \"https://p99.example.com\"\nkey = \"made-up-key\"\n"
        ),
    );
    let env = [
        ("P99_DOOR", h.stub.base.as_str()),
        ("P99_TEST_LIMITS", "0.1"),
    ];
    let said = "the shared sign-in did not answer in 3 seconds; the spaces above are the ones this machine knows, and invitations are not shown";
    let began = std::time::Instant::now();
    let out = h.p99_env(&["spaces", "--json"], &env);
    let took = began.elapsed();
    let listed = out.ok().json();
    assert!(
        took >= std::time::Duration::from_millis(300) && took < std::time::Duration::from_secs(6),
        "p99 spaces --json took {took:?}"
    );
    assert!(listed["spaces"].is_array(), "{listed}");
    assert_eq!(listed["spaces"][0]["slug"], "shop", "{listed}");
    assert_eq!(listed["invites"], json!([]));
    assert_eq!(listed["shared_sign_in"], "no_answer");
    assert_eq!(out.stderr.matches(said).count(), 1, "{}", out.stderr);
    assert_eq!(out.stderr.trim().lines().count(), 1, "{}", out.stderr);

    let began = std::time::Instant::now();
    let plain = h.p99_env(&["spaces"], &env);
    let took = began.elapsed();
    plain.ok();
    assert!(
        took < std::time::Duration::from_secs(6),
        "p99 spaces took {took:?}"
    );
    assert!(
        plain.stdout.contains("SPACE") && plain.stdout.contains("Example Shop"),
        "{}",
        plain.stdout
    );
    assert_eq!(plain.stderr.matches(said).count(), 1, "{}", plain.stderr);
    assert!(!plain.stderr.contains(TOKEN) && !plain.stdout.contains(TOKEN));

    let named = h.p99_env(&["spaces", "--space", "nowhere", "--json"], &env);
    assert!(!named.stderr.contains(said), "{}", named.stderr);

    let answers = Stub::new(move |_: &Req| {
        Reply::ok(
            json!({ "email": "ada@example.com", "spaces": [], "invites": [
            { "handle": "harbor", "name": "Harbor Bikes", "url": "https://p99.harbor.example.net/_p99/" }
        ] }),
        )
    });
    let quick = Home::with_config(
        "us-door-008-door-answers",
        answers,
        &format!("[door]\ntoken = \"{TOKEN}\"\n"),
    );
    let env = [("P99_DOOR", quick.stub.base.as_str())];
    let listed = quick.p99_env(&["spaces", "--json"], &env).ok().json();
    assert_eq!(listed["shared_sign_in"], "answered");
    assert_eq!(listed["invites"][0]["handle"], "harbor");

    let out_of = Home::with_config(
        "us-door-008-no-sign-in",
        Stub::new(move |_: &Req| Reply::json(500, json!({ "error": "never asked" }))),
        "",
    );
    let env = [("P99_DOOR", out_of.stub.base.as_str())];
    let listed = out_of.p99_env(&["spaces", "--json"], &env).ok().json();
    assert_eq!(listed["shared_sign_in"], "not_asked");
    assert!(out_of.stub.seen().is_empty());
}

#[test]
fn us_door_009_declining_an_accepted_space_she_only_joined_removes_it_from_this_machine_and_one_she_holds_a_key_for_stays()
 {
    let seats = std::sync::Arc::new(std::sync::Mutex::new(vec!["harbor", "shop"]));
    let held = seats.clone();
    let stub = Stub::new(move |req: &Req| {
        let base = format!("http://{}", req.header("host").unwrap_or(""));
        if req.is("POST", "/_p99/app/session") {
            return Reply::ok(json!({
                "token": SESSION, "expires_at": "2027-01-03T09:00:00Z", "email": "ada@example.com",
                "name": "Ada Lovelace", "role": "viewer",
                "space": { "slug": "harbor", "name": "Harbor Bikes", "handle": "harbor" },
            }));
        }
        if req.is("POST", "/_p99/app/signout") {
            return Reply::ok(json!({ "ok": true }));
        }
        if !req.path.starts_with("/id/") {
            return Reply::json(404, json!({ "error": "no such route" }));
        }
        if req.header("authorization") != Some(&format!("Bearer {TOKEN}")) {
            return Reply::json(401, json!({ "error": "sign in again" }));
        }
        let mut seats = held.lock().unwrap();
        if req.is("GET", "/id/api/spaces") {
            let spaces: Vec<serde_json::Value> = seats
                .iter()
                .map(|handle| {
                    let url = if *handle == "harbor" {
                        format!("{base}/_p99/")
                    } else {
                        "https://p99.shop.example.com/_p99/".to_owned()
                    };
                    json!({ "handle": handle, "slug": handle, "name": handle, "url": url, "linked": true, "version": null })
                })
                .collect();
            Reply::ok(json!({ "email": "ada@example.com", "spaces": spaces, "invites": [] }))
        } else if req.is("POST", "/id/api/decline") {
            let handle = req.json()["handle"].as_str().unwrap_or_default().to_owned();
            if !seats.iter().any(|seat| *seat == handle) {
                return Reply::json(
                    404,
                    json!({ "error": "no invitation from that space waits for you" }),
                );
            }
            seats.retain(|seat| *seat != handle);
            Reply::ok(json!({ "declined": true, "handle": handle }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let h = Home::with_config(
        "us-door-009-leave",
        stub,
        &format!(
            "[door]\ntoken = \"{TOKEN}\"\n\n[spaces.shop]\nname = \"Shop\"\nhandle = \"shop\"\nurl = \"https://p99.shop.example.com/_p99\"\nkey = \"made-up-key\"\n"
        ),
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let joined = h
        .p99_env(
            &[
                "join",
                "--url",
                h.stub.base.as_str(),
                "--code",
                "k7m2-q9x4-ab3d",
                "--json",
            ],
            &door,
        )
        .ok()
        .json();
    assert_eq!(joined["space"], "harbor");
    assert_eq!(h.toml()["spaces"].as_table().unwrap().len(), 2);
    let listed = h.p99_env(&["spaces", "--json"], &door).ok().json();
    assert!(
        listed["spaces"]
            .as_array()
            .unwrap()
            .iter()
            .any(|s| s["slug"] == "harbor"),
        "{listed}"
    );

    let declined = h
        .p99_env(&["spaces", "decline", "harbor", "--json"], &door)
        .ok()
        .json();
    assert_eq!(
        declined,
        json!({ "declined": true, "handle": "harbor", "removed": "harbor", "kept": null })
    );
    let ended = h.stub.calls("POST", "/_p99/app/signout");
    assert_eq!(ended.len(), 1, "the space is asked once to end the session");
    assert_eq!(
        ended[0].header("authorization"),
        Some(format!("Bearer {SESSION}").as_str())
    );
    let config = h.toml();
    let spaces = config["spaces"].as_table().unwrap();
    assert_eq!(spaces.keys().collect::<Vec<_>>(), ["shop"]);
    assert!(!h.config().contains(SESSION), "the session is kept nowhere");
    assert_eq!(*seats.lock().unwrap(), ["shop"]);

    let text = h
        .p99_env(&["spaces", "decline", "shop"], &door)
        .ok()
        .stdout
        .clone();
    assert_eq!(
        text.trim(),
        "Declined shop: it is off your list on the shared sign-in; shop stays on this machine, which set it up or holds a key for it"
    );
    assert_eq!(
        h.toml()["spaces"]["shop"]["key"].as_str(),
        Some("made-up-key")
    );
    assert_eq!(h.stub.calls("POST", "/_p99/app/signout").len(), 1);
    assert!(seats.lock().unwrap().is_empty());
    h.p99_env(&["spaces", "decline", "harbor"], &door)
        .refused("no invitation from that space waits for you");
}

#[test]
fn us_door_010_after_declining_a_space_she_joined_joining_it_again_by_its_address_brings_it_back() {
    let seat = std::sync::Arc::new(std::sync::Mutex::new("accepted"));
    let held = seat.clone();
    let stub = Stub::new(move |req: &Req| {
        let base = format!("http://{}", req.header("host").unwrap_or(""));
        if req.is("POST", "/_p99/app/session") {
            return Reply::ok(json!({
                "token": SESSION, "expires_at": "2027-01-03T09:00:00Z", "email": "ada@example.com",
                "name": "Ada Lovelace", "role": "viewer",
                "space": { "slug": "harbor", "name": "Harbor Bikes", "handle": "harbor" },
            }));
        }
        if req.is("POST", "/_p99/app/signout") {
            return Reply::ok(json!({ "ok": true }));
        }
        if !req.path.starts_with("/id/") {
            return Reply::json(404, json!({ "error": "no such route" }));
        }
        if req.header("authorization") != Some(&format!("Bearer {TOKEN}")) {
            return Reply::json(401, json!({ "error": "sign in again" }));
        }
        let mut seat = held.lock().unwrap();
        let url = format!("{base}/_p99/");
        let shown = json!({ "handle": "harbor", "name": "Harbor Bikes", "url": url });
        let full = json!({ "handle": "harbor", "slug": "harbor", "name": "Harbor Bikes", "url": url, "linked": true, "version": null });
        if req.is("GET", "/id/api/spaces") {
            Reply::ok(match *seat {
                "accepted" => {
                    json!({ "email": "ada@example.com", "spaces": [full], "invites": [] })
                }
                _ => {
                    json!({ "email": "ada@example.com", "spaces": [], "invites": [], "declined": [shown] })
                }
            })
        } else if req.is("POST", "/id/api/decline") && req.json()["handle"] == "harbor" {
            *seat = "declined";
            Reply::ok(json!({ "declined": true, "handle": "harbor" }))
        } else if req.is("POST", "/id/api/accept") && req.json()["url"] == url.as_str() {
            *seat = "accepted";
            Reply::ok(json!({ "accepted": true, "space": full }))
        } else {
            Reply::json(404, json!({ "error": "no such route" }))
        }
    });
    let h = Home::with_config(
        "us-door-010-back",
        stub,
        &format!("[door]\ntoken = \"{TOKEN}\"\n"),
    );
    let door = [("P99_DOOR", h.stub.base.as_str())];
    let join = [
        "join",
        "--url",
        h.stub.base.as_str(),
        "--code",
        "k7m2-q9x4-ab3d",
        "--json",
    ];
    assert_eq!(h.p99_env(&join, &door).ok().json()["space"], "harbor");
    assert!(
        h.stub.calls("POST", "/id/api/accept").is_empty(),
        "a space already in her list is not accepted again"
    );
    let declined = h
        .p99_env(&["spaces", "decline", "harbor", "--json"], &door)
        .ok()
        .json();
    assert_eq!(declined["removed"], "harbor");
    assert_eq!(*seat.lock().unwrap(), "declined");
    let gone = h.p99_env(&["spaces", "--json"], &door).ok().json();
    assert_eq!(gone["spaces"], json!([]));
    assert_eq!(
        gone["invites"],
        json!([]),
        "a space she left is no invitation"
    );
    assert!(
        h.toml()
            .get("spaces")
            .is_none_or(|t| t.as_table().is_some_and(toml::map::Map::is_empty))
    );

    assert_eq!(h.p99_env(&join, &door).ok().json()["space"], "harbor");
    let accepts = h.stub.calls("POST", "/id/api/accept");
    assert_eq!(accepts.len(), 1, "joining it again accepts it again");
    assert_eq!(
        accepts[0].json(),
        json!({ "url": format!("{}/_p99/", h.stub.base) })
    );
    assert_eq!(*seat.lock().unwrap(), "accepted");
    let back = h
        .p99_env(&["signin", "--list", "--json"], &door)
        .ok()
        .json();
    assert_eq!(back["spaces"][0]["handle"], "harbor");
    assert_eq!(back["spaces"][0]["joined"], json!(true));
    assert_eq!(
        h.toml()["spaces"]["harbor"]["handle"].as_str(),
        Some("harbor")
    );
    for call in h.stub.seen() {
        if call.path.starts_with("/id/") {
            assert!(!call.text().contains("k7m2"), "the code left for the door");
        }
    }
}

use crate::fake;
use crate::home;
use crate::stub;

use std::process::Command;

use serde_json::{Value, json};

use home::Home;
use stub::{KEY, Reply, Req, Stub, code, minted};

fn home(name: &str) -> Home {
    Home::new(name, fake::any)
}

#[test]
fn invite_mails_a_new_code_and_shows_only_what_the_owner_may_see() {
    let h = home("invite");
    let out = h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--owner",
        "--totp",
    ]);
    out.ok();
    assert_eq!(
        out.lines(),
        [
            "Grace Hopper <grace@example.com> (Owner)",
            "mailed the link to grace@example.com (projects: Shop)",
            "mailed the authenticator key to grace@example.com in the same mail",
        ]
    );
    assert!(!out.stdout.contains("abcd-efgh-jkmn"));
    assert!(!out.stdout.contains("JBSWY3DPEHPK3PXP"));
    assert!(!out.stdout.contains("otpauth"));
    let sent = h.stub.call("POST", "/_p99/v1/codes");
    assert!(sent.signed);
    let body = sent.json();
    assert_eq!(body["grant"], json!({"projects": ["Shop"]}));
    assert!(body.get("hosts").is_none());
    assert_eq!(body["role"], "owner");
    assert!(body.get("manager").is_none());
    assert_eq!(body["totp"], true);
    assert_eq!(body["mail"], true);
    assert_eq!(body["name"], "Grace Hopper");
}

#[test]
fn invite_space_alone_grants_the_whole_space_and_project_grants_some() {
    let h = home("invite-grants");
    let out = h.p99(&[
        "invite",
        "--space",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--no-mail",
    ]);
    out.ok();
    assert!(!out.stdout.contains("link:"), "{}", out.stdout);
    let named = h.p99(&[
        "invite",
        "--space",
        "main",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--no-mail",
    ]);
    named.ok();
    let sent = h.stub.calls("POST", "/_p99/v1/codes");
    assert_eq!(sent[0].json()["grant"], json!({"space": true}));
    assert_eq!(sent[1].json()["grant"], json!({"space": true}));
    h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--project",
        "Blog",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--no-mail",
        "--json",
    ])
    .ok();
    let sent = h.stub.calls("POST", "/_p99/v1/codes");
    assert_eq!(
        sent[2].json()["grant"],
        json!({"projects": ["Shop", "Blog"]})
    );
    let json = h
        .p99(&[
            "invite",
            "--project",
            "Shop",
            "--name",
            "G",
            "--email",
            "g@example.com",
            "--no-mail",
            "--json",
        ])
        .json();
    assert_eq!(json["space"], json!({"slug": "main", "name": "Acme Co"}));
    assert_eq!(json["code"]["grant"], json!({"projects": ["Shop"]}));
}

#[test]
fn invite_refuses_a_site_and_a_grant_that_is_missing() {
    let h = home("invite-grant-bad");
    h.p99(&[
        "invite",
        "shop.example.com",
        "--project",
        "Shop",
        "--name",
        "G",
        "--email",
        "g@example.com",
    ])
    .clap("unexpected argument 'shop.example.com'");
    h.p99(&["invite", "--name", "G", "--email", "g@example.com"])
        .refused("say what the code grants: --space for the whole space, or --project <name> (repeat it)");
    assert!(h.stub.writes().is_empty());
}

#[test]
fn inviting_yourself_prints_your_own_link_and_mails_it_only_when_asked() {
    let h = home("invite-self");
    let out = h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Ada Lovelace",
        "--email",
        " ADA@example.com ",
    ]);
    out.ok();
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/codes")[0].json()["mail"],
        false
    );
    assert_eq!(
        out.lines()[2],
        "this is your own link: P99 keeps it nowhere, so save it in your password manager if you want it there"
    );
    let out = h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Ada Lovelace",
        "--email",
        "ada@example.com",
        "--mail-me",
    ]);
    out.ok();
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/codes")[1].json()["mail"],
        true
    );
    assert!(
        out.stdout
            .contains("mailed the link to ada@example.com (projects: Shop)")
    );
    assert!(out.stdout.contains("secret: abcd-efgh-jkmn"));
    h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "A",
        "--email",
        "a@example.com",
        "--mail-me",
        "--no-mail",
    ])
    .clap("the argument '");
}

fn mail_said(said: &'static str) -> Home {
    Home::new(&format!("invite-mail-{said}"), move |req: &Req| {
        if req.is("POST", "/_p99/v1/codes") {
            Reply::json(
                201,
                minted(
                    9,
                    "Grace Hopper",
                    "grace@example.com",
                    &["Shop"],
                    Some(said),
                ),
            )
        } else {
            fake::any(req)
        }
    })
}

#[test]
fn invite_says_why_a_mail_did_not_go_out() {
    for (said, note) in [
        (
            "off",
            "mail is off for this space, so nothing was mailed; send the link yourself (p99 email set turns mail on)",
        ),
        (
            "skipped",
            "this e-mail takes no mail; send the link yourself",
        ),
        ("failed", "the mail didn't go out; send the link yourself"),
    ] {
        let h = mail_said(said);
        let out = h.p99(&[
            "invite",
            "--project",
            "Shop",
            "--name",
            "Grace Hopper",
            "--email",
            "grace@example.com",
        ]);
        out.ok();
        let lines = out.lines();
        assert_eq!(lines[1], "secret: abcd-efgh-jkmn", "{said}");
        assert_eq!(lines[lines.len() - 2], note, "{said}");
        assert_eq!(
            lines[lines.len() - 1],
            "this is the only time the secret is shown"
        );
    }
}

#[test]
fn invite_json_and_its_refusals() {
    let h = home("invite-json");
    let out = h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--json",
    ]);
    out.ok();
    let answer = out.json();
    assert_eq!(answer["code"]["id"], 9);
    assert_eq!(answer["secret"], "abcd-efgh-jkmn");
    assert_eq!(answer["mail"], "sent");
    h.p99(&["invite", "--project", "Shop", "--email", "g@example.com"])
        .clap("the following required arguments were not provided:");
    let replayed = Home::new("invite-replayed", |req: &Req| {
        if req.is("POST", "/_p99/v1/codes") {
            let mut made = minted(9, "G", "g@example.com", &["Shop"], None);
            made.as_object_mut().unwrap().remove("secret");
            Reply::ok(made)
        } else {
            fake::any(req)
        }
    });
    replayed
        .p99(&[
            "invite",
            "--project",
            "Shop",
            "--name",
            "G",
            "--email",
            "g@example.com",
        ])
        .refused("this invite was already minted; revoke it and invite again");
}

fn code_row(id: i64, state: &str, who: &str, role: &str, grant: &str, last: &str) -> String {
    format!(
        "{id:>4}  {state}  {who}  {role}  ...k3x9  2026-10-01 09:30  grant: {grant}  last used: {last}"
    )
}

#[test]
fn invites_lists_each_code_with_its_role_state_and_last_use() {
    let h = Home::new("invites", |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            let mut manager = code(6, "Linus", "linus@example.com", &["Blog"]);
            manager["manager"] = json!(true);
            manager["totp"] = json!(true);
            manager["revoked_at"] = json!("2026-10-03T00:00:00Z");
            manager["last_used_at"] = json!("2026-10-02T18:45:10Z");
            Reply::ok(json!({"codes": [
                code(4, "Grace Hopper", "grace@example.com", &["Shop"]),
                manager,
            ]}))
        } else {
            fake::any(req)
        }
    });
    let out = h.p99(&["invites"]);
    out.ok();
    assert_eq!(out.lines().len(), 2, "{}", out.stdout);
    let out = h.p99(&["invites", "--project", "blog"]);
    out.ok();
    assert_eq!(
        out.lines(),
        [code_row(
            6,
            "revoked",
            "Linus <linus@example.com>",
            "Owner, totp",
            "projects: Blog",
            "2026-10-02 18:45"
        ),]
    );
    assert!(
        h.stub
            .calls("GET", "/_p99/v1/codes")
            .iter()
            .all(|c| c.query.is_empty())
    );
    let answer = h.p99(&["invites", "--json"]).json();
    assert_eq!(answer["codes"][1]["id"], 6);
    let empty = Home::new("invites-empty", |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            Reply::ok(json!({}))
        } else {
            fake::any(req)
        }
    });
    assert_eq!(empty.p99(&["invites"]).stdout, "no codes\n");
}

fn two_codes(name: &str) -> Home {
    codes_home(name, false)
}

fn codes_home(name: &str, with_pending: bool) -> Home {
    Home::new(name, move |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            let mut owner = code(6, "Ada Lovelace", "ada@example.com", &["Shop"]);
            owner["manager"] = json!(true);
            owner["role"] = json!("owner");
            owner["last_used_at"] = json!("2026-10-02T08:00:00Z");
            let mut pending = code(8, "Frances Allen", "frances@example.com", &["Shop"]);
            pending["resend"] = json!(true);
            let mut revoked = code(4, "Grace Hopper", "grace@example.com", &["Shop"]);
            revoked["role"] = json!("user");
            revoked["revoked_at"] = json!("2026-10-03T00:00:00Z");
            let codes = if with_pending {
                json!([owner, pending, revoked])
            } else {
                json!([owner, revoked])
            };
            Reply::ok(json!({ "codes": codes }))
        } else if req.is("POST", "/_p99/v1/codes/8/revoke") {
            Reply::ok(code(8, "Frances Allen", "frances@example.com", &["Shop"]))
        } else if req.is("DELETE", "/_p99/v1/codes/8") {
            Reply::ok(json!({"id": 8, "deleted": true}))
        } else if req.is("POST", "/_p99/v1/codes/8/resend") {
            Reply::ok(
                json!({"code": code(8, "Frances Allen", "frances@example.com", &["Shop"]), "mail": "sent"}),
            )
        } else if req.is("DELETE", "/_p99/v1/codes/4") {
            Reply::ok(json!({"id": 4, "deleted": true}))
        } else if req.is("DELETE", "/_p99/v1/codes/6") {
            Reply::problem(409, "revoke it first")
        } else {
            fake::any(req)
        }
    })
}

#[test]
fn invites_and_its_codes_alias_print_every_role_as_owner_editor_or_viewer() {
    let h = two_codes("invites-roles");
    for command in ["invites", "codes"] {
        let out = h.p99(&[command]);
        out.ok();
        let roles: Vec<&str> = out
            .lines()
            .iter()
            .map(|l| {
                if l.contains("  Owner  ") {
                    "Owner"
                } else if l.contains("  Editor  ") {
                    "Editor"
                } else {
                    l
                }
            })
            .collect();
        assert_eq!(roles, ["Owner", "Editor"], "{}", out.stdout);
        for old in ["manager", "member", "person", "reporter", "User"] {
            assert!(!out.stdout.contains(old), "{old}: {}", out.stdout);
        }
    }
    let answer = h.p99(&["codes", "--json"]).json();
    let pairs: Vec<(Value, Value)> = answer["codes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| (c["manager"].clone(), c["role"].clone()))
        .collect();
    assert_eq!(
        pairs,
        [
            (json!(true), json!("owner")),
            (json!(false), json!("editor"))
        ]
    );
}

#[test]
fn a_role_filter_takes_owner_editor_or_viewer_alone() {
    let h = two_codes("invites-role-filter");
    let none = h.p99(&["invites", "--role", "viewer"]);
    none.ok();
    assert_eq!(none.lines(), ["no codes"], "{}", none.stdout);
    for (word, id) in [("owner", "6"), ("editor", "4")] {
        let out = h.p99(&["invites", "--role", word]);
        out.ok();
        assert_eq!(out.lines().len(), 1, "{word}: {}", out.stdout);
        assert!(
            out.lines()[0].trim_start().starts_with(id),
            "{word}: {}",
            out.stdout
        );
        let answer = h.p99(&["codes", "--role", word, "--json"]).json();
        assert_eq!(answer["codes"].as_array().unwrap().len(), 1, "{word}");
        assert_eq!(answer["codes"][0]["id"].to_string(), id, "{word}");
    }
    let out = h.p99(&["invites", "--role", "guest"]);
    out.clap("invalid value 'guest' for '--role <ROLE>'");
    assert!(
        out.stderr
            .contains("[possible values: owner, editor, viewer]"),
        "{}",
        out.stderr
    );
    h.p99(&["codes", "--role", "Admin"])
        .clap("invalid value 'Admin' for '--role <ROLE>'");
    for old in ["manager", "person", "reporter", "user"] {
        h.p99(&["invites", "--role", old])
            .clap(&format!("invalid value '{old}' for '--role <ROLE>'"));
    }
}

#[test]
fn invite_owner_mints_an_owner_and_the_old_manager_flag_is_gone() {
    let h = home("invite-owner");
    let out = h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--owner",
        "--no-mail",
    ]);
    out.ok();
    let sent = h.stub.call("POST", "/_p99/v1/codes").json();
    assert_eq!(sent["role"], "owner");
    let gone = home("invite-manager");
    gone.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--manager",
        "--no-mail",
    ])
    .clap("unexpected argument '--manager' found");
    assert!(gone.stub.seen().is_empty());
    let h = home("invite-user");
    h.p99(&[
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--no-mail",
    ])
    .ok();
    assert_eq!(
        h.stub.call("POST", "/_p99/v1/codes").json()["role"],
        "editor"
    );
}

#[test]
fn invites_delete_removes_a_revoked_code_with_yes_and_names_it() {
    let h = two_codes("invites-delete");
    let out = h.p99(&["invites", "delete", "4", "--yes"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "deleted code 4 of Grace Hopper <grace@example.com>\n"
    );
    let call = h.stub.call("DELETE", "/_p99/v1/codes/4");
    assert!(call.signed);
    assert!(call.text().is_empty());
    let answer = h.p99(&["codes", "delete", "4", "--yes", "--json"]).json();
    assert_eq!(answer, json!({"id": 4, "deleted": true}));
}

#[test]
fn invites_delete_refuses_an_active_code_before_any_delete() {
    let h = two_codes("invites-delete-active");
    h.p99(&["invites", "delete", "6", "--yes"])
        .refused("code 6 has signed in: revoke it first, p99 revoke 6");
    h.p99(&["codes", "delete", "6", "--yes", "--json"])
        .refused("code 6 has signed in: revoke it first, p99 revoke 6");
    assert!(h.stub.calls("DELETE", "/_p99/v1/codes/6").is_empty());
}

#[test]
fn invites_delete_takes_an_invite_never_used_as_the_app_does_and_resend_mails_it_again() {
    let h = codes_home("invites-delete-pending", true);
    let listed = h.p99(&["invites", "--json"]).json();
    assert_eq!(listed["codes"][1]["resend"], true);
    assert_eq!(listed["codes"][0]["resend"], false);

    let again = h.p99(&["invites", "resend", "8"]);
    again.ok();
    assert_eq!(
        again.stdout,
        "mailed the invite to frances@example.com again\n"
    );
    let call = h.stub.call("POST", "/_p99/v1/codes/8/resend");
    assert!(call.signed);
    assert!(call.body.is_empty(), "the signed resend sends no body");
    let said = h.p99(&["invites", "resend", "8", "--json"]).json();
    assert_eq!(said["mail"], "sent");

    let out = h.p99(&["invites", "delete", "8", "--yes"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "deleted code 8 of Frances Allen <frances@example.com>\n"
    );
    let order: Vec<String> = h
        .stub
        .writes()
        .iter()
        .filter(|r| r.path.starts_with("/_p99/v1/codes/8"))
        .map(|r| format!("{} {}", r.method, r.path))
        .collect();
    assert_eq!(
        order,
        [
            "POST /_p99/v1/codes/8/resend",
            "POST /_p99/v1/codes/8/resend",
            "POST /_p99/v1/codes/8/revoke",
            "DELETE /_p99/v1/codes/8"
        ]
    );
}

#[test]
fn invites_delete_says_plainly_when_no_code_has_that_id() {
    let h = two_codes("invites-delete-missing");
    h.p99(&["invites", "delete", "9", "--yes"])
        .refused("no such code 9");
    assert!(h.stub.under("DELETE", "/_p99/v1/codes").is_empty());
}

#[test]
fn invites_delete_without_a_terminal_needs_yes_and_calls_nothing() {
    let h = two_codes("invites-delete-no-terminal");
    let out = h.p99_in(&["invites", "delete", "4"], "3fpd\n");
    out.refused(
        "deleting code 4 needs --yes when no one is at a terminal to type its last four characters back",
    );
    assert!(h.stub.seen().is_empty());
}

#[test]
fn invites_delete_passes_on_what_the_worker_refuses() {
    let h = Home::new("invites-delete-raced", |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            let mut revoked = code(4, "Grace Hopper", "grace@example.com", &["Shop"]);
            revoked["revoked_at"] = json!("2026-10-03T00:00:00Z");
            Reply::ok(json!({"codes": [revoked]}))
        } else if req.is("DELETE", "/_p99/v1/codes/4") {
            Reply::problem(404, "no such code")
        } else {
            fake::any(req)
        }
    });
    h.p99(&["invites", "delete", "4", "--yes"])
        .refused("no such code (404)");
}

#[test]
fn invites_delete_takes_one_numeric_id() {
    let h = two_codes("invites-delete-clap");
    h.p99(&["invites", "delete"])
        .clap("the following required arguments were not provided:");
    h.p99(&["codes", "delete", "BUG-4", "--yes"])
        .clap("invalid value 'BUG-4' for '<ID>'");
    h.p99(&["invites", "delete", "4", "5", "--yes"])
        .clap("unexpected argument '5' found");
    assert!(h.stub.seen().is_empty());
}

fn revoked_code_four(name: &'static str) -> impl Fn(&Req) -> Reply + Send + Sync + 'static {
    move |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            let mut revoked = code(4, name, "grace@example.com", &["Work"]);
            revoked["revoked_at"] = json!("2026-10-03T00:00:00Z");
            Reply::ok(json!({"codes": [revoked]}))
        } else if req.is("DELETE", "/_p99/v1/codes/4") {
            Reply::ok(json!({"id": 4, "deleted": true}))
        } else {
            fake::any(req)
        }
    }
}

fn two_spaces(name: &str) -> (Home, Stub) {
    let work = Stub::new(revoked_code_four("Grace Hopper"));
    let main = Stub::new(revoked_code_four("Ada Lovelace"));
    let text = format!(
        "{}\n[spaces.work]\naccount_id = \"acc2\"\ntoken = \"t\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n\n[hosts.\"work.example.org\"]\nspace = \"work\"\n",
        home::config(&main.base),
        work.base
    );
    (Home::with_config(name, main, &text), work)
}

#[test]
fn invites_delete_with_a_space_deletes_in_that_space_only() {
    let (h, work) = two_spaces("invites-delete-host");
    let out = h.p99(&["invites", "--space", "work", "delete", "4", "--yes"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "deleted code 4 of Grace Hopper <grace@example.com>\n"
    );
    assert!(work.call("DELETE", "/_p99/v1/codes/4").signed);
    assert!(h.stub.seen().is_empty());
    h.p99(&["invites", "delete", "4", "--yes"]).ok();
    assert_eq!(h.stub.calls("DELETE", "/_p99/v1/codes/4").len(), 1);
    assert_eq!(work.calls("DELETE", "/_p99/v1/codes/4").len(), 1);
}

#[test]
fn invites_totp_with_a_space_adds_the_authenticator_in_that_space() {
    let (h, work) = two_spaces("invites-totp-host");
    h.p99(&["invites", "--space", "work", "totp", "4"]).ok();
    assert_eq!(work.calls("POST", "/_p99/v1/codes/4/totp").len(), 1);
    assert!(h.stub.seen().is_empty());
}

#[test]
fn invites_totp_mails_the_setup_or_shows_the_new_key_once() {
    let h = home("invites-totp");
    let out = h.p99(&["invites", "totp", "4"]);
    out.ok();
    assert_eq!(
        out.lines(),
        [
            "code 4 of Grace Hopper <grace@example.com> now asks for an authenticator code",
            "mailed the authenticator key to grace@example.com",
        ]
    );
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/codes/4/totp")[0].query,
        [("mail".to_owned(), "1".to_owned())]
    );
    let mailed = h.p99(&["invites", "totp", "4", "--json"]).json();
    assert_eq!(mailed["mail"], "sent");
    assert!(mailed.get("totp_key").is_none());
    assert!(mailed.get("otpauth").is_none());
    let out = h.p99(&["invites", "totp", "4", "--no-mail"]);
    out.ok();
    assert_eq!(
        out.lines(),
        [
            "code 4 of Grace Hopper <grace@example.com> now asks for an authenticator code",
            "key:    JBSWY3DPEHPK3PXP   (paste it as a one-time password or setup key; totp is the same as a link)",
            "totp:   otpauth://totp/P99%20Acme%20Co:grace@example.com?secret=JBSWY3DPEHPK3PXP&issuer=P99%20Acme%20Co&algorithm=SHA1&digits=6&period=30",
            "send these apart from the link; each browser asks for its 6-digit code once",
            "this is the only time the key is shown",
        ]
    );
    assert!(
        h.stub.calls("POST", "/_p99/v1/codes/4/totp")[2]
            .query
            .is_empty()
    );
    let answer = h
        .p99(&["invites", "totp", "4", "--no-mail", "--json"])
        .json();
    assert_eq!(answer["totp_key"], "JBSWY3DPEHPK3PXP");
    assert_eq!(
        answer["otpauth"],
        "otpauth://totp/P99%20Acme%20Co:grace@example.com?secret=JBSWY3DPEHPK3PXP&issuer=P99%20Acme%20Co&algorithm=SHA1&digits=6&period=30"
    );
    h.p99(&["invites", "totp", "x"])
        .clap("invalid value 'x' for '<ID>'");
}

#[test]
fn revoke_names_the_code_and_a_missing_one_is_said_plainly() {
    let h = Home::new("revoke", |req: &Req| {
        if req.is("POST", "/_p99/v1/codes/99/revoke") {
            Reply::problem(404, "no such code")
        } else {
            fake::any(req)
        }
    });
    let out = h.p99(&["revoke", "4"]);
    out.ok();
    assert_eq!(
        out.stdout,
        "revoked code 4 of Grace Hopper <grace@example.com>\n"
    );
    assert!(h.stub.call("POST", "/_p99/v1/codes/4/revoke").signed);
    let answer = h.p99(&["revoke", "4", "--json"]).json();
    assert_eq!(answer["revoked_at"], "2026-10-03T08:00:00.000Z");
    h.p99(&["revoke", "99"]).refused("no such code (404)");
}

#[test]
fn relink_by_id_or_email_mails_the_person_and_keeps_their_authenticator() {
    let h = home("relink");
    let expected = [
        "Grace Hopper <grace@example.com> (Editor)",
        "code 14 replaces code 4, which no longer works",
        "mailed the link to grace@example.com (projects: Shop)",
        "the authenticator carries over: the same app keeps giving the 6-digit codes",
    ];
    let out = h.p99(&["relink", "4"]);
    out.ok();
    assert_eq!(out.lines(), expected);
    let body = h.stub.call("POST", "/_p99/v1/codes/4/relink").json();
    assert_eq!(body["mail"], true);
    assert!(body.get("new_totp").is_none());
    let out = h.p99(&["relink", "Grace@Example.com", "--project", "shop"]);
    out.ok();
    assert_eq!(out.lines(), expected);
    assert_eq!(h.stub.calls("POST", "/_p99/v1/codes/4/relink").len(), 2);
    h.p99(&["relink", "4", "--new-totp", "--no-mail"]).ok();
    let body = &h.stub.calls("POST", "/_p99/v1/codes/4/relink")[2].json();
    assert_eq!(body["new_totp"], true);
    assert!(body.get("mail").is_none());
    let answer = h.p99(&["relink", "4", "--json"]).json();
    assert_eq!(answer["revoked"]["id"], 4);
}

#[test]
fn relink_self_prints_your_own_new_link() {
    let h = home("relink-self");
    let out = h.p99(&["relink", "--self", "--project", "Blog"]);
    out.ok();
    assert!(
        h.stub
            .call("POST", "/_p99/v1/codes/5/relink")
            .json()
            .get("mail")
            .is_none()
    );
    let lines = out.lines();
    assert_eq!(lines[2], "secret: abcd-efgh-jkmn");
    assert_eq!(
        lines[lines.len() - 2],
        "this is your own link: P99 keeps it nowhere, so save it in your password manager if you want it there"
    );
    h.p99(&["relink", "5", "--mail-me"]).ok();
    assert_eq!(
        h.stub.calls("POST", "/_p99/v1/codes/5/relink")[1].json()["mail"],
        true
    );
    h.p99(&["relink", "--self", "4"]).clap("the argument '");
    h.p99(&["relink"])
        .clap("the following required arguments were not provided:");
}

#[test]
fn relink_refuses_what_names_no_single_code() {
    let h = Home::new("relink-bad", |req: &Req| {
        if req.is("GET", "/_p99/v1/codes") {
            Reply::ok(json!({"codes": [
                code(4, "Grace Hopper", "grace@example.com", &["Shop"]),
                code(7, "Grace Hopper", "grace@example.com", &["Blog"]),
            ]}))
        } else {
            fake::any(req)
        }
    });
    h.p99(&["relink", "linus@example.com"])
        .refused("linus@example.com holds no active code; p99 invite mints one");
    h.p99(&["relink", "grace@example.com"]).refused(
        "grace@example.com holds several codes: 4 (projects: Shop), 7 (projects: Blog); name one by id or --project",
    );
    h.p99(&["relink", "grace@example.com", "--project", "Docs"])
        .refused("grace@example.com holds no active code on Docs; p99 invite mints one");
    h.p99(&["relink", "bob"])
        .refused("bob is neither a code id nor an e-mail; p99 invites lists both");
    h.p99(&["relink", "99999999999999999999"])
        .refused("99999999999999999999 is not a code id");
    assert!(h.stub.under("POST", "/_p99/").is_empty());
    let stub = Stub::new(fake::any);
    let text = format!(
        "[spaces.main]\naccount_id = \"acc1\"\ntoken = \"t\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n",
        stub.base
    );
    let nobody = Home::with_config("relink-nobody", stub, &text);
    nobody
        .p99(&["relink", "--self"])
        .refused("--self needs your e-mail in the config's [me]; p99 setup asks for it");
}

fn with_code(name: &str, code: &str) -> Home {
    let stub = Stub::new(fake::any);
    let text = home::config(&stub.base).replace("url = ", &format!("code = \"{code}\"\nurl = "));
    Home::with_config(name, stub, &text)
}

#[test]
fn link_prints_your_own_link_from_the_code_the_config_keeps() {
    let h = with_code("link-print", " ABCD-EFGH-JKMN ");
    let out = h.p99_env(
        &["link", "--print"],
        &[("P99_DOOR", "https://board.example.com/")],
    );
    out.ok();
    assert_eq!(
        out.stdout,
        "https://board.example.com/main#p99=abcdefghjkmn\n"
    );
    let out = h.p99(&["link", "--print", "--json"]);
    assert_eq!(
        out.json(),
        json!({"space": "main", "link": "https://p99.pitomd.com/main#p99=abcdefghjkmn"})
    );
    h.p99(&["link", "shop.example.com", "--print"])
        .clap("unexpected argument 'shop.example.com'");
    assert!(h.stub.seen().is_empty());
}

#[test]
fn link_refuses_a_bad_or_missing_code() {
    let h = with_code("link-bad", "abcd-efgh");
    h.p99(&["link", "--print"])
        .refused("the code kept for the space main is not a 12-character P99 code");
    let none = home("link-none");
    let out = none.p99(&["link", "--print"]);
    out.refused(&format!(
        "the space main keeps no code of yours; add code = \"<your code>\" under [spaces.main] in {} (the file at mode 600), or code = {{ file = \"…\" }}, {{ env = \"…\" }} or {{ command = [\"…\"] }} to read it from elsewhere",
        none.file().display()
    ));
}

#[cfg(unix)]
fn script(dir: &std::path::Path, name: &str, body: &str) -> std::path::PathBuf {
    use std::os::unix::fs::PermissionsExt;
    let file = dir.join(name);
    std::fs::write(&file, format!("#!/bin/sh\n{body}\n")).unwrap();
    std::fs::set_permissions(&file, std::fs::Permissions::from_mode(0o755)).unwrap();
    file
}

#[cfg(unix)]
#[test]
fn link_opens_the_browser_the_environment_names() {
    let h = with_code("link-open", "abcdefghjkmn");
    let opener = script(
        &h.dir,
        "open-it",
        "printf '%s' \"$1\" > \"$(dirname \"$0\")/opened\"",
    );
    let out = h.p99_env(&["link"], &[("P99_BROWSER", opener.to_str().unwrap())]);
    out.ok();
    assert_eq!(out.stdout, "opened P99 at https://p99.pitomd.com/main\n");
    assert_eq!(
        std::fs::read_to_string(h.dir.join("opened")).unwrap(),
        "https://p99.pitomd.com/main#p99=abcdefghjkmn"
    );
    let out = h.p99_env(
        &["link", "--json"],
        &[("P99_BROWSER", opener.to_str().unwrap())],
    );
    assert_eq!(
        out.json(),
        json!({"space": "main", "board": "https://p99.pitomd.com/main", "opened": true})
    );
    let refusing = script(&h.dir, "refuse", "exit 3");
    h.p99_env(&["link"], &[("P99_BROWSER", refusing.to_str().unwrap())])
        .refused(&format!(
            "{} could not open the browser; p99 link --print prints the link instead",
            refusing.display()
        ));
    let missing = h.dir.join("no-browser");
    let out = h.p99_env(&["link"], &[("P99_BROWSER", missing.to_str().unwrap())]);
    assert_eq!(out.code, Some(1));
    assert!(
        out.stderr
            .starts_with(&format!("p99: {}: ", missing.display()))
            && out
                .stderr
                .ends_with("; p99 link --print prints the link instead\n"),
        "{}",
        out.stderr
    );
}

#[test]
fn people_says_each_role_of_someone_whose_role_differs_by_project() {
    let h = Home::new("people-roles", |req: &Req| {
        if !req.is("GET", "/_p99/v1/people") {
            return fake::any(req);
        }
        Reply::ok(json!({"people": [
            {"username": "alan", "name": "Alan Turing", "role": "owner", "avatar": null, "projects": null,
             "roles": [{"role": "owner", "projects": ["Checkout"]}, {"role": "viewer", "projects": null}]},
            {"username": "grace", "name": "Grace Hopper", "role": "editor", "avatar": null, "projects": ["Shop"]},
        ]}))
    });
    let out = h.p99(&["people"]);
    out.ok();
    assert!(
        out.stdout
            .contains("@alan  Alan Turing  Owner in Checkout, Viewer in every other project\n"),
        "{}",
        out.stdout
    );
    assert!(
        out.stdout.contains("@grace  Grace Hopper  Editor  Shop\n"),
        "{}",
        out.stdout
    );
    let listed = h.p99(&["people", "--json"]).json();
    assert_eq!(
        listed["people"][0]["roles"],
        json!([{"role": "Owner", "projects": ["Checkout"]}, {"role": "Viewer", "projects": null}])
    );
    assert!(listed["people"][1].get("roles").is_none());
}

#[test]
fn people_rename_moves_everything_and_says_what_moved() {
    let h = home("people");
    let out = h.p99(&["people", "rename", "grace@example.com", "grace@example.org"]);
    out.ok();
    assert_eq!(
        out.lines(),
        [
            "moved grace@example.com to grace@example.org: 3 cards, 1 assigned, 2 comments, 4 events, 0 attachments, 1 codes",
            "set the same e-mail in your config's [me] so new work lands there too",
        ]
    );
    assert_eq!(
        h.stub.call("POST", "/_p99/v1/people/rename").json(),
        json!({"from": "grace@example.com", "to": "grace@example.org"})
    );
    let answer = h
        .p99(&[
            "people",
            "rename",
            "a@example.com",
            "b@example.com",
            "--json",
        ])
        .json();
    assert_eq!(answer["items"], 3);
    h.p99(&["people", "rename", "a@example.com"])
        .clap("the following required arguments were not provided:");
}

fn git(dir: &std::path::Path, args: &[&str]) {
    let status = Command::new("git")
        .args([
            "-c",
            "user.name=Ada Lovelace",
            "-c",
            "user.email=ada@example.com",
            "-c",
            "commit.gpgsign=false",
            "-c",
            "tag.gpgsign=false",
            "-c",
            "init.defaultBranch=main",
        ])
        .args(args)
        .current_dir(dir)
        .env("HOME", dir)
        .env("GIT_CONFIG_NOSYSTEM", "1")
        .output()
        .unwrap();
    assert!(
        status.status.success(),
        "git {args:?}: {}",
        String::from_utf8_lossy(&status.stderr)
    );
}

fn repo(h: &Home) -> std::path::PathBuf {
    let dir = h.dir.join("repo");
    std::fs::create_dir_all(&dir).unwrap();
    git(&dir, &["init", "-q", "-b", "main"]);
    std::fs::write(dir.join("a.txt"), "a").unwrap();
    git(&dir, &["add", "a.txt"]);
    git(
        &dir,
        &[
            "commit",
            "-q",
            "-m",
            "Fix the total\n\nFixes: BUG-12, BUG-13\nRefs: FTR-4",
        ],
    );
    std::fs::write(dir.join("b.txt"), "b").unwrap();
    git(&dir, &["add", "b.txt"]);
    git(
        &dir,
        &["commit", "-q", "-m", "Tidy the cart\n\nRefs: IMP-7"],
    );
    dir
}

fn announce(h: &Home, dir: &std::path::Path, args: &[&str]) -> home::Out {
    let mut cmd = h.command(args, &[("GIT_CONFIG_NOSYSTEM", "1")]);
    cmd.current_dir(dir);
    let out = cmd.output().unwrap();
    home::Out {
        code: out.status.code(),
        stdout: String::from_utf8_lossy(&out.stdout).into_owned(),
        stderr: String::from_utf8_lossy(&out.stderr).into_owned(),
    }
}

#[test]
fn announce_tells_the_worker_which_items_this_checkout_fixed() {
    let h = home("announce");
    let dir = repo(&h);
    let out = announce(
        &h,
        &dir,
        &["announce", "shop.example.com", "--version", "v1.0.0"],
    );
    out.ok();
    let sent = h.stub.call("POST", "/_p99/v1/builds");
    assert!(sent.signed);
    assert_eq!(sent.header("x-p99-actor"), None);
    let build = sent.json();
    let sha = build["sha"].as_str().unwrap().to_owned();
    assert_eq!(sha.len(), 40);
    assert_eq!(build["branch"], "main");
    assert_eq!(build["version"], "v1.0.0");
    assert_eq!(build["dirty"], false);
    assert_eq!(build["host"], "shop.example.com");
    assert!(build.get("env").is_none());
    let items: Vec<(i64, String)> = build["items"]
        .as_array()
        .unwrap()
        .iter()
        .map(|i| {
            (
                i["id"].as_i64().unwrap(),
                i["rel"].as_str().unwrap().to_owned(),
            )
        })
        .collect();
    assert_eq!(
        items,
        [
            (7, "refs".to_owned()),
            (12, "fixes".to_owned()),
            (13, "fixes".to_owned()),
            (4, "refs".to_owned()),
        ]
    );
    assert_eq!(
        out.stdout,
        format!(
            "announced {} main v1.0.0 to shop.example.com: 4 cards (2 fixes)\n",
            &sha[..8]
        )
    );
}

#[test]
fn announce_with_flags_a_range_and_a_dirty_tree() {
    let h = home("announce-flags");
    let dir = repo(&h);
    std::fs::write(dir.join("c.txt"), "c").unwrap();
    let out = announce(
        &h,
        &dir,
        &[
            "announce",
            "shop.example.com",
            "--branch",
            "release",
            "--rev",
            "HEAD~1..HEAD",
            "--json",
        ],
    );
    out.ok();
    let answer = out.json();
    assert_eq!(answer["branch"], "release");
    assert_eq!(answer["dirty"], true);
    assert_eq!(answer["items"], 1);
    assert_eq!(answer["sent"], true);
    assert!(!answer["version"].as_str().unwrap().is_empty());
    let build = h.stub.call("POST", "/_p99/v1/builds").json();
    assert_eq!(build["host"], "shop.example.com");
    assert_eq!(build["items"][0]["id"], 7);
    let out = announce(
        &h,
        &dir,
        &["announce", "dev.example.com", "--version", "v2"],
    );
    out.ok();
    assert!(
        out.stdout
            .contains(" (dirty) to dev.example.com: 4 cards (2 fixes)"),
        "{}",
        out.stdout
    );
}

#[test]
fn announce_refusals_name_what_is_missing() {
    let h = home("announce-bad");
    let dir = repo(&h);
    announce(&h, &dir, &["announce"]).refused("name a host");
    announce(&h, &dir, &["announce", "gone.example.com"])
        .refused("no host is called gone.example.com; the config's [hosts] lists them");
    let mut cmd = h.command(&["announce", "shop.example.com"], &[]);
    cmd.current_dir(&h.dir).env("GIT_DIR", h.dir.join("no-git"));
    let out = cmd.output().unwrap();
    assert_eq!(out.status.code(), Some(1));
    let err = String::from_utf8_lossy(&out.stderr);
    assert!(err.starts_with("p99: git log: "), "{err}");
    assert!(h.stub.seen().is_empty());
    let refused = Home::new("announce-refused", |req: &Req| {
        if req.is("POST", "/_p99/v1/builds") {
            Reply::problem(400, "no host is called shop.example.com")
        } else {
            fake::any(req)
        }
    });
    let dir = repo(&refused);
    announce(&refused, &dir, &["announce", "shop.example.com"])
        .refused("no host is called shop.example.com (400)");
}

#[cfg(unix)]
#[test]
fn a_config_others_can_read_is_refused_before_any_call() {
    use std::os::unix::fs::PermissionsExt;
    let h = home("config-readable");
    std::fs::set_permissions(h.file(), std::fs::Permissions::from_mode(0o644)).unwrap();
    h.p99(&["spaces"]).refused(&format!(
        "{} holds a secret and others can read it; run chmod 600 on it",
        h.file().display()
    ));
    assert!(h.stub.seen().is_empty());
    h.write("key = \n");
    let out = h.p99(&["spaces"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr
            .starts_with(&format!("p99: {}: ", h.file().display())),
        "{}",
        out.stderr
    );
}

#[test]
fn the_harness_never_hands_p99_a_real_browser_or_display() {
    let h = with_code("harness-env", "abcdefghjkmn");
    let cmd = h.command(&["link"], &[]);
    let envs: Vec<_> = cmd.get_envs().collect();
    let set = |name: &str| {
        envs.iter()
            .find(|(k, _)| *k == name)
            .map(|(_, v)| v.map(std::path::PathBuf::from))
    };
    assert_eq!(set("DISPLAY"), Some(None));
    assert_eq!(set("WAYLAND_DISPLAY"), Some(None));
    let browser = set("P99_BROWSER").flatten().unwrap();
    assert!(browser.starts_with(&h.dir) && !browser.exists());
    assert!(
        set("XDG_RUNTIME_DIR")
            .flatten()
            .unwrap()
            .starts_with(&h.dir)
    );
    let out = h.p99(&["link"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr
            .starts_with(&format!("p99: {}: ", browser.display())),
        "{}",
        out.stderr
    );
}

#[test]
fn spaces_lists_slug_name_worker_and_projects_without_calling_the_worker() {
    let h = home("spaces");
    let out = h.p99(&["spaces"]);
    out.ok();
    let w = h.stub.worker().len();
    assert_eq!(
        out.lines(),
        [
            format!("{:<5}  {:<7}  {:<w$}  PROJECTS", "SPACE", "NAME", "WORKER"),
            format!(
                "{:<5}  {:<7}  {:<w$}  Blog, Shop",
                "main",
                "Acme Co",
                h.stub.worker()
            ),
        ]
    );
    let answer = h.p99(&["spaces", "--json"]).json();
    let main = &answer["spaces"][0];
    assert_eq!(main["slug"], "main");
    assert_eq!(main["name"], "Acme Co");
    assert_eq!(main["url"], h.stub.worker());
    assert_eq!(main["default"], true);
    assert_eq!(main["projects"][0], json!({"name": "Blog"}));
    assert_eq!(
        main["colour"],
        json!({"slot": 0, "light": "#7036d1", "dark": "#9768ff"})
    );
    let demo = h.p99(&["--demo", "spaces", "--json"]).json();
    let slots: Vec<&Value> = demo["spaces"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| &s["colour"]["slot"])
        .collect();
    assert_eq!(slots, [&json!(0), &json!(7), &json!(4)]);
    h.p99(&["spaces", "--space", "work"])
        .refused("no space is called work; p99 spaces lists them");
    assert!(h.stub.seen().is_empty());
    std::fs::remove_file(h.file()).unwrap();
    assert_eq!(h.p99(&["spaces"]).stdout, "no spaces yet; run p99 setup\n");
}

#[test]
fn a_bare_space_flag_means_the_whole_space_only_where_a_grant_is_asked() {
    let h = home("space-bare");
    h.p99(&["list", "--space"])
        .refused("--space names a space here; p99 spaces lists them");
    assert!(h.stub.seen().is_empty());
}

#[test]
fn invites_set_changes_a_grant_and_never_mails() {
    let h = home("invites-set");
    let out = h.p99(&[
        "invites",
        "set",
        "4",
        "--project",
        "shop",
        "--project",
        "Blog",
    ]);
    out.ok();
    assert_eq!(
        out.stdout,
        "code 4 of Grace Hopper <grace@example.com> now grants projects: shop, Blog; no one was mailed\n"
    );
    let call = h.stub.call("PATCH", "/_p99/v1/codes/4");
    assert!(call.signed);
    assert_eq!(
        call.json(),
        json!({"grant": {"projects": ["shop", "Blog"]}})
    );
    let whole = h.p99(&["invites", "set", "4", "--space"]);
    whole.ok();
    assert!(
        whole
            .stdout
            .contains("now grants the whole space; no one was mailed")
    );
    assert_eq!(
        h.stub.calls("PATCH", "/_p99/v1/codes/4")[1].json(),
        json!({"grant": {"space": true}})
    );
    let parked = h.p99(&["invites", "set", "4", "--park"]);
    parked.ok();
    assert_eq!(
        parked.stdout,
        "code 4 of Grace Hopper <grace@example.com> is parked: it opens nothing and is not revoked; no one was mailed\n"
    );
    assert_eq!(
        h.stub.calls("PATCH", "/_p99/v1/codes/4")[2].json(),
        json!({"grant": {"projects": []}})
    );
    let json = h
        .p99(&["codes", "set", "4", "--project", "Shop", "--json"])
        .json();
    assert_eq!(json["grant"], json!({"projects": ["Shop"]}));
    assert_eq!(json["space"], json!({"slug": "main", "name": "Acme Co"}));
    assert_eq!(h.stub.writes().len(), 4);
    assert!(h.stub.writes().iter().all(|r| r.path == "/_p99/v1/codes/4"));
    assert!(
        h.stub
            .writes()
            .iter()
            .all(|r| r.json().get("mail").is_none())
    );
}

#[test]
fn invites_set_names_the_role_only_when_it_changes() {
    let h = home("invites-set-role");
    let both = h.p99(&[
        "invites",
        "set",
        "4",
        "--project",
        "Blog",
        "--role",
        "viewer",
    ]);
    both.ok();
    assert_eq!(
        both.stdout,
        "code 4 of Grace Hopper <grace@example.com> now grants projects: Blog as a Viewer; no one was mailed\n"
    );
    assert_eq!(
        h.stub.call("PATCH", "/_p99/v1/codes/4").json(),
        json!({"grant": {"projects": ["Blog"]}, "role": "viewer"})
    );
    let role = h.p99(&["invites", "set", "4", "--role", "owner"]);
    role.ok();
    assert_eq!(
        role.stdout,
        "code 4 of Grace Hopper <grace@example.com> is now an Owner; no one was mailed\n"
    );
    assert_eq!(
        h.stub.calls("PATCH", "/_p99/v1/codes/4")[1].json(),
        json!({"role": "owner"})
    );
}

#[test]
fn invites_set_reads_the_code_out_of_the_workers_reply() {
    let h = Home::new("invites-set-shape", |req: &Req| {
        if req.is("PATCH", "/_p99/v1/codes/4") {
            let mut held = code(4, "Grace Hopper", "grace@example.com", &["Shop"]);
            held["grant"] = req.json()["grant"].clone();
            Reply::ok(json!({"code": held}))
        } else {
            fake::any(req)
        }
    });
    let json = h
        .p99(&["invites", "set", "4", "--project", "Blog", "--json"])
        .json();
    assert_eq!(json["id"], 4);
    assert_eq!(json["grant"], json!({"projects": ["Blog"]}));
    assert!(json.get("code").is_none());
    let bare = Home::new("invites-set-bare", |req: &Req| {
        if req.is("PATCH", "/_p99/v1/codes/4") {
            Reply::ok(code(4, "Grace Hopper", "grace@example.com", &[]))
        } else {
            fake::any(req)
        }
    });
    bare.p99(&["invites", "set", "4", "--park"])
        .refused("unexpected answer: no code in the reply");
}

#[test]
fn a_named_space_with_no_project_says_it_grants_the_whole_space_before_sending() {
    let h = Home::new("invite-whole-named", |req: &Req| {
        if req.is("POST", "/_p99/v1/codes") || req.is("PATCH", "/_p99/v1/codes/4") {
            Reply::problem(503, "held")
        } else {
            fake::any(req)
        }
    });
    let note = "--space main with no --project grants the whole space Acme Co";
    let out = h.p99(&[
        "invite",
        "--space",
        "main",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
        "--owner",
        "--no-mail",
    ]);
    out.refused("held (503)");
    assert!(
        out.stderr
            .contains(&format!("{note} as an Owner; --project <name> grants less")),
        "{}",
        out.stderr
    );
    let set = h.p99(&["invites", "set", "4", "--space", "main"]);
    set.refused("held");
    assert!(
        set.stderr
            .contains(&format!("{note}; --project <name> grants less")),
        "{}",
        set.stderr
    );
    let bare = h.p99(&["invites", "set", "4", "--space"]);
    assert!(
        !bare.stderr.contains("with no --project"),
        "{}",
        bare.stderr
    );
    let some = h.p99(&[
        "invites",
        "set",
        "4",
        "--space",
        "main",
        "--project",
        "Shop",
    ]);
    assert!(
        !some.stderr.contains("with no --project"),
        "{}",
        some.stderr
    );
}

#[test]
fn invites_set_refuses_a_missing_or_clashing_grant_before_any_call() {
    let h = home("invites-set-bad");
    h.p99(&["invites", "set", "4"]).refused(
        "say what changes: --space for the whole space, --project <name> for some, --park for nothing, or --role",
    );
    h.p99(&["invites", "set", "4", "--park", "--project", "Shop"])
        .clap("the argument '");
    h.p99(&["invites", "set"])
        .clap("the following required arguments were not provided:");
    h.p99(&["invites", "set", "x", "--park"])
        .clap("invalid value 'x' for '<ID>'");
    assert!(h.stub.seen().is_empty());
}

#[test]
fn invites_set_on_a_worker_without_grants_says_deploy() {
    let h = Home::new("invites-set-old", |req: &Req| {
        if req.under("PATCH", "/_p99/v1/codes/") {
            Reply::problem(404, "no such route")
        } else {
            fake::any(req)
        }
    });
    h.p99(&["invites", "set", "4", "--park"])
        .refused("this Worker has no cards yet; run p99 deploy");
}

fn two_spaces_without_a_default() -> (Home, Stub) {
    let main = Stub::new(fake::any);
    let work = Stub::new(fake::any);
    let text = format!(
        "{}\n[spaces.work]\naccount_id = \"acc2\"\ntoken = \"t\"\nkey = \"{KEY}\"\nurl = \"{}/_p99\"\n\n[spaces.work.projects]\nDocs = [\"work.example.org\"]\n\n[hosts.\"work.example.org\"]\nspace = \"work\"\n",
        home::config(&main.base).replace("default_space = \"main\"\n", ""),
        work.base
    );
    (
        Home::with_config("two-spaces-no-default", main, &text),
        work,
    )
}

#[test]
fn invite_finds_the_space_that_holds_the_projects_when_several_are_configured() {
    let (h, work) = two_spaces_without_a_default();
    let out = h.p99(&[
        "invite",
        "--project",
        "docs",
        "--name",
        "G",
        "--email",
        "g@example.com",
        "--no-mail",
        "--json",
    ]);
    out.ok();
    assert_eq!(
        work.call("POST", "/_p99/v1/codes").json()["grant"],
        json!({"projects": ["docs"]})
    );
    assert!(h.stub.seen().is_empty());
    assert_eq!(out.json()["space"], json!({"slug": "work", "name": "work"}));
    h.p99(&[
        "invite",
        "--space",
        "--name",
        "G",
        "--email",
        "g@example.com",
    ])
    .refused("several spaces; name one with --space");
    h.p99(&[
        "invite",
        "--project",
        "Nowhere",
        "--name",
        "G",
        "--email",
        "g@example.com",
    ])
    .refused("several spaces; name one with --space");
}

const LEGACY: &str = r#"default_account = "main"

[me]
name = "Ada Lovelace"
email = "ada@example.com"

[accounts.main]
account_id = "acc1"
token = "cf-token"
key = "test-secret"
url = "BASE/_p99"

[hosts."shop.example.com"]
account = "main"
"#;

fn legacy_home(name: &str) -> Home {
    let stub = Stub::new(fake::any);
    let text = LEGACY.replace("BASE", &stub.base);
    Home::with_config(name, stub, &text)
}

#[test]
fn a_legacy_config_is_refused_naming_each_old_key_and_is_left_as_it_was() {
    let h = legacy_home("legacy");
    let before = h.config();
    let out = h.p99(&["spaces"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    for line in [
        "default_account is now default_space",
        "[accounts.main] is now [spaces.main]",
        "account = under [hosts.shop.example.com] is now space =",
    ] {
        assert!(out.stderr.contains(line), "{}", out.stderr);
    }
    assert_eq!(h.config(), before);
}

#[test]
fn the_new_names_say_nothing_and_a_host_with_no_space_is_refused() {
    let h = home("renamed-quiet");
    let out = h.p99(&["spaces"]);
    out.ok();
    assert!(out.stderr.is_empty(), "{}", out.stderr);
    let plain = h.config();
    h.write(&format!(
        "{plain}\n[hosts.\"nowhere.example.com\"]\nenv = \"production\"\n"
    ));
    let out = h.p99(&["spaces"]);
    assert_eq!(out.code, Some(1), "{}", out.stderr);
    assert!(
        out.stderr
            .contains("the host nowhere.example.com names no space"),
        "{}",
        out.stderr
    );
}

const DRY_RUN: &str = r#"Purge the sites of the space main: a dry run, nothing changes.

Tables to drop
  hosts              4 rows
  hooks              4 rows
  github             2 rows
  github_deliveries  1 row

Columns to drop
  items.host          6 rows filled
  follows.host        6 rows filled
  boards.host         0 rows filled
  open_counts.host    4 rows filled; the table is rebuilt per project
  done_counts.host    2 rows filled; the table is rebuilt per project
  follow_counts.host  5 rows filled; the table is rebuilt per project
Indexes to drop: items_host, items_host_reporter, items_label, boards_owner, boards_host, hosts_project (items_label and boards_owner come back without the site)

Sites
  blog.example.com  project Blog  2 cards, 1 attachment, 1 screenshot
  docs.example.com  project Shop  1 card, 1 attachment
  old.example.com   no project    1 card, 2 attachments, 1 screenshot; the card stays without a project
  shop.example.com  project Shop  2 cards, 3 attachments, 2 screenshots

Not carried over
  old.example.com: 1 hook and the GitHub link acme/old (the site has no project)

Cards: 7 in all, 6 on a page, 1 without a project; 7 attachments, 4 of them screenshots.
Every card keeps:
  - its project (a card filed through a site with no project stays without one; its page address still names the site)
  - its page address (page_url, page_path, page_title)
  - its screenshots, regions, pages and files as attachments
  - its comments, events, marks and follows

The purge runs in 7 steps, each one short request: p99 hosts purge --space main --yes runs them all, and run again it carries on where it stopped.
Nothing else in this Cloudflare account is touched: only the D1 database `p99` of this space.
"#;

const NOT_READY: &str = "migration 0047 is not applied here yet; deploy this Worker with p99 deploy (its plan included) first, then purge";

#[test]
fn hosts_purge_dry_run_says_what_goes_per_site_what_stays_behind_and_changes_nothing() {
    let h = home("purge-dry");
    let out = h.p99(&["hosts", "purge", "--dry-run"]);
    out.ok();
    assert_eq!(out.stdout, DRY_RUN);
    assert!(h.stub.call("GET", "/_p99/v1/hosts/purge").signed);
    assert!(h.stub.writes().is_empty());
    let answer = h.p99(&["hosts", "purge", "--dry-run", "--json"]).json();
    assert_eq!(answer["space"], "main");
    assert_eq!(answer["database"], "p99");
    assert_eq!(answer["dry_run"], true);
    assert_eq!(answer["purged"], false);
    assert_eq!(answer["steps"], 7);
    assert_eq!(answer["hosts"][2]["github_lost"], "acme/old");
    assert_eq!(answer["cards"]["total"], 7);
    assert!(h.stub.writes().is_empty());
}

#[test]
fn hosts_purge_without_a_flag_refuses_in_one_line_and_calls_nothing() {
    let h = home("purge-ask");
    let out = h.p99(&["hosts", "purge"]);
    out.refused("look at p99 hosts purge --dry-run first, then pass --yes to purge for good");
    assert_eq!(out.stderr.lines().count(), 1, "{}", out.stderr);
    assert!(h.stub.seen().is_empty());
    h.p99(&["hosts", "purge", "--dry-run", "--yes"])
        .clap("the argument '");
    h.p99(&["hosts"]).clap("'p99 hosts' requires a subcommand");
    for gone in [
        &["hosts", "add", "new.example.com"][..],
        &["hosts", "set", "shop.example.com"],
        &["hosts", "remove", "shop.example.com"],
        &["feed", "on", "shop.example.com"],
    ] {
        assert_eq!(h.p99(gone).code, Some(2), "{gone:?}");
    }
    assert!(h.stub.seen().is_empty());
}

#[test]
fn hosts_purge_yes_runs_every_step_until_done_and_says_each() {
    let steps = std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0));
    let seen = steps.clone();
    let h = Home::new("purge-yes", move |req: &Req| {
        if req.is("POST", "/_p99/v1/hosts/purge") {
            let n = seen.fetch_add(1, std::sync::atomic::Ordering::SeqCst) % 3 + 1;
            if n < 3 {
                return Reply::ok(fake::purge_step(n));
            }
        }
        fake::any(req)
    });
    let out = h.p99(&["hosts", "purge", "--yes"]);
    out.ok();
    let sent = h.stub.calls("POST", "/_p99/v1/hosts/purge");
    assert_eq!(sent.len(), 3);
    assert!(
        sent.iter()
            .all(|s| s.signed && s.json() == json!({"yes": true}))
    );
    assert_eq!(
        out.lines(),
        [
            "step 1 of 3: noted what the purge drops and moves",
            "step 2 of 3: dropped items.host",
            "step 3 of 3: carried the last hooks and GitHub links and dropped hosts, hooks, github",
            "Purged the sites of the space main in 3 steps; 12 cards moved into their projects.",
            "Nothing else in this Cloudflare account is touched: only the D1 database `p99` of this space.",
        ]
    );
    let answer = h.p99(&["hosts", "purge", "--yes", "--json"]).json();
    assert_eq!(answer["purged"], true);
    assert_eq!(answer["moved"], 12);
    assert_eq!(answer["space"], "main");
    assert_eq!(answer["did"].as_array().unwrap().len(), 3);
}

#[test]
fn hosts_purge_after_a_purge_says_nothing_to_purge_both_ways() {
    let h = Home::new("purge-done", |req: &Req| {
        if req.path == "/_p99/v1/hosts/purge" {
            Reply::ok(fake::nothing_to_purge())
        } else {
            fake::any(req)
        }
    });
    for flag in ["--dry-run", "--yes"] {
        let out = h.p99(&["hosts", "purge", flag]);
        out.ok();
        assert_eq!(
            out.lines(),
            [
                "main: nothing to purge: the sites and their columns are already gone",
                "purged 2026-12-01 09:30 by ada@example.com; 12 cards moved into their projects",
            ],
            "{flag}"
        );
    }
    let answer = h.p99(&["hosts", "purge", "--dry-run", "--json"]).json();
    assert_eq!(
        answer["nothing"],
        "nothing to purge: the sites and their columns are already gone"
    );
    assert_eq!(answer["last"]["moved"], 12);
}

#[test]
fn hosts_purge_before_0047_shows_the_workers_refusal_as_it_is() {
    let h = Home::new("purge-early", |req: &Req| {
        if req.path == "/_p99/v1/hosts/purge" {
            Reply::problem(409, NOT_READY)
        } else {
            fake::any(req)
        }
    });
    for flag in ["--dry-run", "--yes"] {
        h.p99(&["hosts", "purge", flag])
            .refused(&format!("{NOT_READY} (409)"));
    }
}

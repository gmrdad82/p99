use serde_json::json;

use crate::fake;
use crate::home::Home;
use crate::stub::{Reply, Req, minted};

fn mail_said(said: &'static str) -> Home {
    Home::new(&format!("us-invite-mail-{said}"), move |req: &Req| {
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
fn us_invite_001_a_mail_that_did_not_go_out_says_why() {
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
        assert_eq!(
            lines[0], "Grace Hopper <grace@example.com> (Editor)",
            "{said}"
        );
        assert_eq!(lines[1], "secret: abcd-efgh-jkmn", "{said}");
        assert!(!out.stdout.contains("link:"), "{said}");
        assert_eq!(lines[lines.len() - 2], note, "{said}");
        assert_eq!(
            lines[lines.len() - 1],
            "this is the only time the secret is shown",
            "{said}"
        );
        assert!(!out.stdout.contains("mailed the link"), "{said}");
        let writes = h.stub.writes();
        assert_eq!(writes.len(), 1, "{said}: the invite is the only write");
        let sent = writes[0].json();
        assert_eq!(sent["mail"], true, "{said}");
        assert_eq!(sent["grant"], json!({"projects": ["Shop"]}), "{said}");
    }
}

#[test]
fn us_invite_002_an_invite_that_does_not_say_what_it_grants_is_refused_and_nothing_is_minted() {
    let h = Home::new("us-invite-grant-bad", fake::any);
    h.p99(&["invite", "--name", "G", "--email", "g@example.com"])
        .refused("say what the code grants: --space for the whole space, or --project <name> (repeat it)");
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
    .clap("unexpected argument 'shop.example.com' found");
    assert!(h.stub.calls("POST", "/_p99/v1/codes").is_empty());
    assert!(h.stub.writes().is_empty());
}

#[test]
fn us_invite_003_invites_set_without_a_choice_or_with_an_unknown_project_is_refused() {
    let h = Home::new("us-invite-set", |req: &Req| {
        let asked = req.json()["grant"]["projects"][0]
            .as_str()
            .map(str::to_owned);
        let unknown = asked.as_deref().filter(|p| !fake::PROJECTS.contains(p));
        if let (true, Some(asked)) = (req.is("PATCH", "/_p99/v1/codes/4"), unknown) {
            Reply::problem(
                400,
                &format!("no project is called {asked}; p99 projects add makes one"),
            )
        } else {
            fake::any(req)
        }
    });
    h.p99(&["invites", "set", "4"]).refused(
        "say what changes: --space for the whole space, --project <name> for some, --park for nothing, or --role",
    );
    h.p99(&["invites", "set", "4", "--project", "Shop", "--park"])
        .clap("the argument '");
    assert!(h.stub.writes().is_empty());
    h.p99(&["invites", "set", "4", "--project", "Nope"])
        .refused("no project is called Nope; p99 projects add makes one");
    let tried = h.stub.calls("PATCH", "/_p99/v1/codes/4");
    assert_eq!(tried.len(), 1);
    assert_eq!(tried[0].json()["grant"], json!({"projects": ["Nope"]}));
    h.p99(&["invites", "set", "4", "--project", "Shop"]).ok();
    assert_eq!(h.stub.calls("PATCH", "/_p99/v1/codes/4").len(), 2);
    let parked = h.p99(&["invites", "set", "4", "--park"]);
    parked.ok();
    assert_eq!(
        parked.stdout,
        "code 4 of Grace Hopper <grace@example.com> is parked: it opens nothing and is not revoked; no one was mailed\n"
    );
    assert!(h.stub.calls("POST", "/_p99/v1/codes").is_empty());
}

#[test]
fn us_invite_001_an_invalid_address_is_refused_as_unknowns() {
    let h = Home::new("us-invite-unknown", fake::any);
    for email in ["unknown@users.invalid", "Grace@Example.INVALID"] {
        let out = h.p99(&[
            "invite",
            "--project",
            "Shop",
            "--name",
            "John Doe",
            "--email",
            email,
        ]);
        out.refused(
            "John Doe is P99's placeholder for people an import couldn't name; it can't sign in",
        );
    }
    assert!(h.stub.writes().is_empty(), "nothing is minted");
}

const SPENT: &str = "the shared sign-in has sent this space's sign-in mails for today: the people invited today can sign in from tomorrow, and more can be invited then";

fn spent_home(name: &str, spent: bool) -> Home {
    Home::new(name, move |req: &Req| {
        if req.is("POST", "/_p99/v1/codes") {
            let mut said = minted(
                9,
                "Grace Hopper",
                "grace@example.com",
                &["Shop"],
                Some("sent"),
            );
            if spent {
                said["sign_in_mails"] = json!("spent");
            }
            Reply::json(201, said)
        } else {
            fake::any(req)
        }
    })
}

#[test]
fn us_invite_004_an_invite_on_a_day_the_space_used_its_sign_in_mails_says_when_they_can_sign_in() {
    let args = [
        "invite",
        "--project",
        "Shop",
        "--name",
        "Grace Hopper",
        "--email",
        "grace@example.com",
    ];
    let h = spent_home("us-invite-mails-spent", true);
    let out = h.p99(&args);
    out.ok();
    assert_eq!(
        out.lines().iter().filter(|line| **line == SPENT).count(),
        1,
        "{}",
        out.stdout
    );
    assert!(out.stdout.contains("mailed the link to grace@example.com"));
    let mut json_args = args.to_vec();
    json_args.push("--json");
    assert_eq!(h.p99(&json_args).ok().json()["sign_in_mails"], "spent");

    let calm = spent_home("us-invite-mails-calm", false);
    let out = calm.p99(&args);
    out.ok();
    assert!(!out.stdout.contains("sign-in mails"), "{}", out.stdout);
    assert!(
        calm.p99(&json_args)
            .ok()
            .json()
            .get("sign_in_mails")
            .is_none()
    );
}

use serde_json::json;

use crate::cli::{Global, account_of, client_for, print_json, print_totp};
use crate::config::Config;
use crate::wire::{Code, Minted, Relink, out};

#[derive(Debug, clap::Args)]
pub struct RelinkArgs {
    #[arg(
        required_unless_present = "me",
        help = "the code's id, from p99 invites, or the person's e-mail"
    )]
    pub target: Option<String>,
    #[arg(
        long = "self",
        conflicts_with = "target",
        help = "your own code: the e-mail of the configured person"
    )]
    pub me: bool,
    #[arg(
        long,
        value_name = "name",
        help = "with an e-mail: the code that reaches this project"
    )]
    pub project: Option<String>,
    #[arg(
        long,
        help = "give the new code a new authenticator instead of keeping the person's"
    )]
    pub new_totp: bool,
    #[arg(long, help = "print the new link here instead of mailing it")]
    pub no_mail: bool,
    #[arg(
        long,
        conflicts_with = "no_mail",
        help = "also mail your own new link to you; it is printed here either way"
    )]
    pub mail_me: bool,
}

#[derive(Debug, clap::Args)]
pub struct LinkArgs {
    #[arg(long, help = "print the link instead of opening it")]
    pub print: bool,
}

pub fn owner(config: &Config, account: &str, email: &str) -> bool {
    let me = config.me_for(account);
    !me.email.is_empty() && me.email.trim().eq_ignore_ascii_case(email.trim())
}

pub fn mailing(owner: bool, no_mail: bool, mail_me: bool) -> bool {
    !no_mail && (!owner || mail_me)
}

pub fn shown(minted: &Minted) -> Result<serde_json::Value, String> {
    let mut value = serde_json::to_value(minted).map_err(|e| e.to_string())?;
    if minted.totp_mail.as_deref() == Some("sent")
        && let Some(fields) = value.as_object_mut()
    {
        fields.remove("totp_key");
    }
    Ok(value)
}

pub fn report(minted: &Minted, space: &str, owner: bool, asked: bool) -> Result<(), String> {
    let code = &minted.code;
    out!("{} <{}> ({})", code.name, code.email, code.role().word());
    if let Some(old) = &minted.revoked {
        out!(
            "code {} replaces code {}, which no longer works",
            code.id,
            old.id
        );
    }
    let sent = minted.mail.as_deref() == Some("sent");
    if sent {
        out!("mailed the link to {} ({})", code.email, code.reach());
    }
    if !sent || owner {
        let Some(secret) = &minted.secret else {
            return Err("this code was already minted; revoke it and mint again".into());
        };
        out!("secret: {secret}");
        if let Some(board) = &minted.board {
            out!("board:  {board}");
        }
    }
    match (minted.totp.as_deref(), minted.totp_mail.as_deref()) {
        (Some("carried"), _) => {
            out!("the authenticator carries over: the same app keeps giving the 6-digit codes")
        }
        (_, Some("sent")) => {
            out!(
                "mailed the authenticator key to {} in the same mail",
                code.email
            )
        }
        _ => {
            if let Some(key) = &minted.totp_key {
                print_totp(code, key, space);
            }
        }
    }
    if crate::door_link::mails_spent(minted.sign_in_mails.as_deref()) {
        out!("{}", crate::door_link::MAILS_SPENT);
    }
    if sent && !owner {
        return Ok(());
    }
    let note = match minted.mail.as_deref() {
        Some("sent") | None if owner => {
            "this is your own link: P99 keeps it nowhere, so save it in your password manager if you want it there"
        }
        Some("sent") | None if !asked => "",
        Some("off") => {
            "mail is off for this space, so nothing was mailed; send the link yourself (p99 email set turns mail on)"
        }
        Some("skipped") => "this e-mail takes no mail; send the link yourself",
        _ => "the mail didn't go out; send the link yourself",
    };
    if !note.is_empty() {
        out!("{note}");
    }
    println!("this is the only time the secret is shown");
    Ok(())
}

fn active(code: &Code) -> bool {
    code.revoked_at.is_none()
}

fn pick(codes: Vec<Code>, email: &str, project: Option<&str>) -> Result<i64, String> {
    let held: Vec<Code> = codes
        .into_iter()
        .filter(|c| active(c) && c.email.eq_ignore_ascii_case(email))
        .filter(|c| project.is_none_or(|p| c.reaches(Some(p))))
        .collect();
    let on = project.map(|p| format!(" on {p}")).unwrap_or_default();
    match held.as_slice() {
        [] => Err(format!(
            "{email} holds no active code{on}; p99 invite mints one"
        )),
        [one] => Ok(one.id),
        many => Err(format!(
            "{email} holds several codes{on}: {}; name one by id or --project",
            many.iter()
                .map(|c| format!("{} ({})", c.id, c.reach()))
                .collect::<Vec<_>>()
                .join(", ")
        )),
    }
}

pub fn relink(config: &Config, global: &Global, args: &RelinkArgs) -> Result<(), String> {
    let (client, account) = client_for(config, global)?;
    let me = config.me_for(&account);
    let project = args.project.as_deref().map(str::trim);
    let codes = client.codes()?;
    let id = match args.target.as_deref().map(str::trim) {
        Some(raw) if !raw.is_empty() && raw.bytes().all(|b| b.is_ascii_digit()) => raw
            .parse::<i64>()
            .map_err(|_| format!("{raw} is not a code id"))?,
        Some(email) if email.contains('@') => pick(codes.clone(), email, project)?,
        Some(raw) => {
            return Err(format!(
                "{raw} is neither a code id nor an e-mail; p99 invites lists both"
            ));
        }
        None if me.email.is_empty() => {
            return Err(
                "--self needs your e-mail in the config's [me]; p99 setup asks for it".into(),
            );
        }
        None => pick(codes.clone(), &me.email, project)?,
    };
    let mine = args.me
        || codes
            .iter()
            .any(|c| c.id == id && owner(config, &account, &c.email));
    let asked = mailing(mine, args.no_mail, args.mail_me);
    let minted = client.relink(
        id,
        &Relink {
            client_uid: crate::client::uid(),
            new_totp: args.new_totp,
            mail: asked,
        },
    )?;
    if global.json {
        return print_json(&shown(&minted)?);
    }
    report(
        &minted,
        crate::cli::space_name(config, &account),
        mine,
        asked,
    )
}

fn code_of(config: &Config, account: &str) -> Result<String, String> {
    let entry = config
        .accounts
        .get(account)
        .ok_or_else(|| format!("no space is called {account}"))?;
    let Some(store) = entry.code.as_ref().filter(|s| !s.is_blank()) else {
        return Err(format!(
            "the space {account} keeps no code of yours; add code = \"<your code>\" under [spaces.{account}] in {} (the file at mode 600), or code = {{ file = \"…\" }}, {{ env = \"…\" }} or {{ command = [\"…\"] }} to read it from elsewhere",
            crate::config::path().display()
        ));
    };
    let raw = crate::config::secret(store)?;
    let code: String = raw
        .trim()
        .chars()
        .filter(|c| *c != '-' && !c.is_whitespace())
        .collect::<String>()
        .to_ascii_lowercase();
    if code.len() != 12 || !code.chars().all(|c| c.is_ascii_alphanumeric()) {
        return Err(format!(
            "the code kept for the space {account} is not a 12-character P99 code"
        ));
    }
    Ok(code)
}

pub fn open(url: &str) -> Result<(), String> {
    launch(url, "p99 link --print")
}

pub use p99::browser::launch;

pub fn link(config: &Config, global: &Global, args: &LinkArgs) -> Result<(), String> {
    let account = account_of(config, global)?;
    if let Some(board) = config
        .accounts
        .get(&account)
        .and_then(|a| a.board.as_deref())
    {
        let url = format!("{}/", board.trim_end_matches('/'));
        if args.print {
            if global.json {
                return print_json(&json!({"space": account, "link": url}));
            }
            println!("{url}");
            return Ok(());
        }
        open(&url)?;
        if global.json {
            return print_json(&json!({"space": account, "board": url, "opened": true}));
        }
        println!("opened P99 at {url}");
        return Ok(());
    }
    let door = p99::door::address_of(Some(config)).ok_or_else(|| {
        "no sign-in address: [door] address or P99_DOOR says none; set one to open the board"
            .to_owned()
    })?;
    let board = format!("{door}/{}", p99::card_link::handle(config, &account));
    let url = format!("{board}#p99={}", code_of(config, &account)?);
    if args.print {
        if global.json {
            return print_json(&json!({"space": account, "link": url}));
        }
        println!("{url}");
        return Ok(());
    }
    open(&url)?;
    if global.json {
        return print_json(&json!({"space": account, "board": board, "opened": true}));
    }
    println!("opened P99 at {board}");
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn code(id: i64, email: &str, projects: &[&str], revoked: bool) -> Code {
        Code {
            id,
            email: email.into(),
            grant: Some(crate::wire::Grant::of(
                projects.iter().map(|p| (*p).to_owned()).collect(),
            )),
            revoked_at: revoked.then(|| "2026-10-01T00:00:00Z".into()),
            ..Code::default()
        }
    }

    #[test]
    fn an_email_names_one_active_code_or_says_which() {
        let codes = || {
            vec![
                code(1, "grace@example.com", &["Shop"], true),
                code(2, "Grace@example.com", &["Shop"], false),
                code(3, "grace@example.com", &["Blog"], false),
                code(4, "ada@example.com", &["Shop"], false),
            ]
        };
        assert_eq!(pick(codes(), "grace@example.com", Some("shop")), Ok(2));
        assert!(
            pick(codes(), "grace@example.com", None)
                .unwrap_err()
                .contains("2 (projects: Shop), 3 (projects: Blog)")
        );
        assert!(pick(codes(), "linus@example.com", None).is_err());
    }

    #[test]
    fn the_owner_is_mailed_only_when_asked() {
        assert!(!mailing(true, false, false));
        assert!(mailing(true, false, true));
        assert!(mailing(false, false, false));
        assert!(!mailing(false, true, false));
    }
}

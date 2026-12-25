use serde_json::json;

use crate::cli::Global;
use p99::config::Config;
use p99::door;
use p99::wire::out;

#[derive(clap::Args)]
pub struct SigninArgs {
    #[arg(
        help = "your e-mail; P99 mails a 6-digit code to it",
        required_unless_present = "list"
    )]
    pub email: Option<String>,
    #[arg(
        long,
        conflicts_with_all = ["email", "code", "store"],
        help = "list the spaces your sign-in reaches, joined or not, with no new code"
    )]
    pub list: bool,
    #[arg(
        long,
        help = "the code we just mailed you: 6 digits, or the longer one"
    )]
    pub code: Option<String>,
    #[arg(long, value_name = "where", help = p99::keychain::STORE_HELP)]
    pub store: Option<String>,
}

#[derive(clap::Args)]
pub struct JoinArgs {
    #[arg(help = "the space's handle; optional, since P99 finds the space your code belongs to")]
    pub handle: Option<String>,
    #[arg(long, help = "your P99 code, or the invite link that carries it")]
    pub code: String,
    #[arg(
        long,
        value_name = "address",
        help = "the space's own address, such as p99.example.com (its web board); the code goes only to that space. An invite link that carries the address needs no --url"
    )]
    pub url: Option<String>,
    #[arg(
        long,
        help = "the 6-digit code from your authenticator, when the code has one"
    )]
    pub totp: Option<String>,
    #[arg(long, value_name = "where", help = p99::keychain::STORE_HELP)]
    pub store: Option<String>,
}

fn store_of(config: &Config, given: Option<&str>) -> Result<p99::keychain::Store, String> {
    match given {
        Some(text) => p99::keychain::Store::parse(text),
        None => Ok(p99::keychain::Store::default_of(config)),
    }
}

fn print_json(value: &serde_json::Value) -> Result<(), String> {
    out!("{}", crate::wire::pretty(value)?);
    Ok(())
}

fn listed(config: &Config, spaces: &[door::Space]) -> Vec<serde_json::Value> {
    spaces
        .iter()
        .zip(door::joined_slugs(config, spaces))
        .map(|(s, slug)| {
            let mut row = json!({
                "handle": s.handle,
                "name": s.name,
                "url": s.url,
                "joined": slug.is_some(),
            });
            if let Some(slug) = slug {
                row["space"] = json!(slug);
            }
            row
        })
        .collect()
}

fn space_lines(config: &Config, spaces: &[door::Space]) {
    for (s, slug) in spaces.iter().zip(door::joined_slugs(config, spaces)) {
        match slug {
            Some(slug) if slug != s.handle => {
                out!("{}  {}  joined as {slug}", s.handle, s.name);
            }
            Some(_) => out!("{}  {}  joined", s.handle, s.name),
            None => out!(
                "{}  {}  p99 join {} --code <your code>",
                s.handle,
                s.name,
                s.handle
            ),
        }
    }
}

pub const NO_SHARED: &str =
    "the shared sign-in is not set up on this device; run p99 signin <your e-mail>";
pub const NOT_SIGNED_IN: &str = "you're not signed in on this device; run p99 signin <your e-mail>, or join a space with p99 join";
const SHARED_FOR: &str = "The shared sign-in is not set up here: p99 signin <your e-mail> finds your spaces on another device";

pub(crate) fn ended(mut config: Config, why: &str) -> String {
    door::forget(&mut config);
    match config.save() {
        Ok(()) => {
            format!(
                "{why}: the shared sign-in ended on this device and your spaces here stay; run p99 signin <your e-mail>"
            )
        }
        Err(unsaved) => unsaved,
    }
}

pub(crate) fn session(config: &Config) -> Result<(String, String), String> {
    let token = door::token_of(config).ok_or(NO_SHARED)?;
    Ok((door::id_of(config)?, token))
}

fn invited(invites: &[door::Invite]) -> Vec<serde_json::Value> {
    invites
        .iter()
        .map(|i| json!({ "handle": i.handle, "name": i.name, "url": i.url }))
        .collect()
}

fn invite_lines(invites: &[door::Invite]) {
    if invites.is_empty() {
        return;
    }
    out!("Invitations, each listed only once you accept it:");
    for i in invites {
        out!("{}  {}  p99 spaces accept {}", i.url, i.name, i.handle);
    }
}

pub fn waiting(config: &Config) -> Result<Vec<door::Invite>, String> {
    let Ok((base, token)) = session(config) else {
        return Ok(Vec::new());
    };
    match door::listed_at(&base, &token) {
        Ok(listed) => Ok(listed.invites),
        Err(why) if why == door::SIGNED_OUT => Ok(Vec::new()),
        Err(why) => Err(why),
    }
}

pub const DOOR_WAIT: std::time::Duration = std::time::Duration::from_secs(3);
pub const NO_ANSWER: &str = "the shared sign-in did not answer in 3 seconds; the spaces above are the ones this machine knows, and invitations are not shown";

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Asked {
    Answered,
    NoAnswer,
    Skipped,
}

impl Asked {
    pub fn word(self) -> &'static str {
        match self {
            Asked::Answered => "answered",
            Asked::NoAnswer => "no_answer",
            Asked::Skipped => "not_asked",
        }
    }
}

fn waiting_within(
    config: &Config,
    wait: std::time::Duration,
) -> Option<Result<Vec<door::Invite>, String>> {
    let (sender, receiver) = std::sync::mpsc::channel();
    let asked = config.clone();
    std::thread::spawn(move || {
        let _ = sender.send(waiting(&asked));
    });
    receiver.recv_timeout(wait).ok()
}

pub fn spaces_invites(config: &Config, quiet: bool) -> (Vec<serde_json::Value>, Asked) {
    if session(config).is_err() {
        return (Vec::new(), Asked::Skipped);
    }
    let (invites, asked) = match waiting_within(config, p99::pace::limit(DOOR_WAIT)) {
        Some(Ok(invites)) => (invites, Asked::Answered),
        Some(Err(why)) => {
            eprintln!("the shared sign-in could not be asked for invitations: {why}");
            (Vec::new(), Asked::NoAnswer)
        }
        None => {
            eprintln!("{NO_ANSWER}");
            (Vec::new(), Asked::NoAnswer)
        }
    };
    if !quiet && !invites.is_empty() {
        out!("\nInvitations on the shared sign-in, each listed only once you accept it:");
        let urls = invites
            .iter()
            .map(|i| i.url.chars().count())
            .fold(7, usize::max);
        let names = invites
            .iter()
            .map(|i| i.name.chars().count())
            .fold(4, usize::max);
        out!("{:<urls$}  {:<names$}  ACCEPT", "ADDRESS", "NAME");
        for i in &invites {
            out!(
                "{:<urls$}  {:<names$}  p99 spaces accept {}",
                i.url,
                i.name,
                i.handle
            );
        }
    }
    (invited(&invites), asked)
}

#[derive(Debug, clap::Args)]
pub struct InviteArgs {
    #[arg(help = "the space's handle, as p99 spaces lists the invitation")]
    pub handle: String,
}

pub fn accept(config: &mut Config, global: &Global, args: &InviteArgs) -> Result<(), String> {
    let (base, token) = session(config)?;
    let space = match door::accept_at(&base, &token, &args.handle) {
        Err(why) if why == door::SIGNED_OUT => return Err(ended(config.clone(), &why)),
        said => said?,
    };
    if door::adopt(config, std::slice::from_ref(&space)) {
        config.save()?;
    }
    let slug = door::joined_slug(config, &space);
    if global.json {
        let mut said = json!({
            "accepted": true,
            "handle": space.handle,
            "name": space.name,
            "url": space.url,
            "joined": slug.is_some(),
        });
        if let Some(slug) = slug {
            said["space"] = json!(slug);
        }
        return print_json(&said);
    }
    match slug {
        Some(slug) => out!(
            "Accepted {} ({}) at {}: it is in your list on the shared sign-in, and --space {slug} reaches it here",
            space.name,
            space.handle,
            space.url
        ),
        None => out!(
            "Accepted {} ({}) at {}: it is in your list on the shared sign-in; join it on this device with p99 join --url {} --code <your code>",
            space.name,
            space.handle,
            space.url,
            space.url
        ),
    }
    Ok(())
}

pub fn decline(config: &mut Config, global: &Global, args: &InviteArgs) -> Result<(), String> {
    let (base, token) = session(config)?;
    let listed = match door::listed_at(&base, &token) {
        Err(why) if why == door::SIGNED_OUT => return Err(ended(config.clone(), &why)),
        listed => listed?,
    };
    let handle = match door::decline_at(&base, &token, &args.handle) {
        Err(why) if why == door::SIGNED_OUT => return Err(ended(config.clone(), &why)),
        said => said?,
    };
    let joined = listed
        .spaces
        .iter()
        .find(|space| space.handle == handle)
        .and_then(|space| door::joined_slug(config, space));
    let removed = match &joined {
        Some(slug) => {
            door::forget_joined(config, Config::save, &p99::local::Local::open(), slug, true)?
        }
        None => false,
    };
    let (gone, kept) = match (joined, removed) {
        (Some(slug), true) => (Some(slug), None),
        (slug, _) => (None, slug),
    };
    if global.json {
        return print_json(
            &json!({ "declined": true, "handle": handle, "removed": gone, "kept": kept }),
        );
    }
    match (gone, kept) {
        (Some(slug), _) => out!(
            "Declined {handle}: it is off your list on the shared sign-in, and {slug} is removed from this machine: signed out there, with the secrets kept for it and its local copy"
        ),
        (_, Some(slug)) => out!(
            "Declined {handle}: it is off your list on the shared sign-in; {slug} stays on this machine, which set it up or holds a key for it"
        ),
        _ => out!("Declined {handle}: it is off your list on the shared sign-in"),
    }
    Ok(())
}

fn person_json(profile: &p99::profile::Profile) -> serde_json::Value {
    json!({ "name": profile.name, "username": profile.username, "email": profile.email })
}

fn known(config: &Config) -> Option<p99::profile::Profile> {
    let local = p99::local::Local::open();
    let places = p99::profile::places(config, None, &[]).ok()?;
    let asked = p99::profile::ask(
        config,
        Some(&local),
        &places,
        &p99::profile::Change::default(),
        &None,
    );
    let value = match asked {
        Ok(mine) => mine.value,
        Err(_) => local.kept_profile()?["profile"].take(),
    };
    Some(p99::profile::Profile::read(&value)).filter(|p| !p.username.is_empty())
}

pub fn through(config: &Config) -> String {
    let names: Vec<&str> = config
        .accounts
        .iter()
        .map(|(slug, space)| space.title(slug))
        .collect();
    let word = if names.len() == 1 { "space" } else { "spaces" };
    format!("through your {word} on this device: {}", names.join(", "))
}

fn list_spaces(config: &Config, global: &Global) -> Result<(), String> {
    let person = known(config);
    if person.is_none() && config.accounts.is_empty() {
        return Err(NOT_SIGNED_IN.to_owned());
    }
    if global.json {
        let spaces: Vec<_> = config
            .accounts
            .iter()
            .map(|(slug, space)| {
                json!({
                    "handle": space.handle_of(slug),
                    "name": space.title(slug),
                    "url": space.url,
                    "joined": true,
                    "space": slug,
                })
            })
            .collect();
        return print_json(&json!({
            "email": null,
            "shared": false,
            "person": person.as_ref().map(person_json),
            "spaces": spaces,
            "invites": [],
        }));
    }
    match person {
        Some(person) => out!(
            "Signed in as {} @{} {}",
            person.name,
            person.username,
            through(config)
        ),
        None => out!(
            "Signed in {}, which {} not say who you are right now",
            through(config),
            if config.accounts.len() == 1 {
                "does"
            } else {
                "do"
            }
        ),
    }
    out!("{SHARED_FOR}");
    Ok(())
}

fn list(global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    if door::token_of(&config).is_none() {
        return list_spaces(&config, global);
    }
    let (base, token) = session(&config)?;
    let listed = match door::listed_at(&base, &token) {
        Err(why) if why == door::SIGNED_OUT => return Err(ended(config, &why)),
        listed => listed?,
    };
    let (spaces, invites) = (listed.spaces, listed.invites);
    let mut config = config;
    if door::adopt(&mut config, &spaces) {
        config.save()?;
    }
    if global.json {
        return print_json(&json!({
            "email": config.door.email,
            "shared": true,
            "person": p99::local::Local::open()
                .kept_profile()
                .map(|kept| person_json(&p99::profile::Profile::read(&kept["profile"]))),
            "spaces": self::listed(&config, &spaces),
            "invites": invited(&invites),
        }));
    }
    out!("Signed in as {} at the shared sign-in", config.door.email);
    if spaces.is_empty() {
        out!("No space holds this e-mail yet");
    }
    space_lines(&config, &spaces);
    invite_lines(&invites);
    Ok(())
}

pub fn signout(global: &Global) -> Result<(), String> {
    let mut config = Config::load()?;
    let left = door::leave(&config, &p99::local::data_dir(), true);
    door::forget(&mut config);
    config.save()?;
    if global.json {
        return print_json(&json!({
            "email": left.email,
            "signed_out": left.signed_in,
            "push": left.push,
        }));
    }
    if !left.signed_in {
        out!("You weren't signed in by e-mail on this device; your spaces stay as they are");
        return Ok(());
    }
    out!(
        "Signed out of the shared sign-in{} on this device; your spaces stay here with their keys and codes, and p99 signin signs in again",
        left.email
            .as_deref()
            .map(|email| format!(" ({email})"))
            .unwrap_or_default()
    );
    Ok(())
}

pub fn signin(args: &SigninArgs, global: &Global) -> Result<(), String> {
    if args.list {
        return list(global);
    }
    let email = args
        .email
        .as_deref()
        .unwrap_or_default()
        .trim()
        .to_lowercase();
    let Some(code) = args.code.as_deref() else {
        let door::Asked { capped, longer } = door::ask_code(&email)?;
        if global.json {
            let mut said = json!({ "email": email, "sent": true });
            if capped {
                said["capped"] = json!(true);
                said["said"] = json!(door::MAILS_CAPPED);
            }
            if longer {
                said["longer"] = json!(true);
            }
            return print_json(&said);
        }
        if capped {
            out!("{}", door::MAILS_CAPPED);
            out!("If a code still reached {email}, run p99 signin {email} --code <code>");
            return Ok(());
        }
        out!(
            "If a space holds {email}, a 6-digit code is on its way; run p99 signin {email} --code <code>"
        );
        if longer {
            out!(
                "Codes were asked for more than once today, so P99 may have mailed a longer code instead; give it after --code the same way"
            );
        }
        return Ok(());
    };
    let mut config = Config::load()?;
    let store = store_of(&config, args.store.as_deref())?;
    let signed = door::check(&email, code.trim())?;
    door::keep_signed(&mut config, &signed);
    door::adopt(&mut config, &signed.spaces);
    config.keep_secret("door.token", &store)?;
    config.save()?;
    if global.json {
        return print_json(&json!({
            "email": signed.email,
            "spaces": listed(&config, &signed.spaces),
            "invites": invited(&signed.invites),
        }));
    }
    out!("Signed in as {} at the shared sign-in", signed.email);
    if signed.spaces.is_empty() {
        out!("No space holds this e-mail yet");
    }
    space_lines(&config, &signed.spaces);
    invite_lines(&signed.invites);
    Ok(())
}

pub fn join(args: &JoinArgs, global: &Global) -> Result<(), String> {
    let mut config = Config::load()?;
    let store = store_of(&config, args.store.as_deref())?;
    let space = match (
        &args.url,
        door::direct(&args.code, door::address_of(Some(&config)).as_deref()),
    ) {
        (Some(address), _) => door::space_at(address)?,
        (None, Some(space)) => space,
        (None, None) => door::found(&door::id_of(&config)?, &args.code)?,
    };
    if let Some(handle) = &args.handle
        && !space.handle.is_empty()
        && space.handle != *handle
    {
        return Err(format!(
            "that code belongs to {} ({}), not {handle}",
            space.name, space.handle
        ));
    }
    let joined = door::join(&space.url, &args.code, args.totp.as_deref()).map_err(|why| {
        if why == door::NEEDS_TOTP {
            format!("{why}; add --totp <6 digits>")
        } else {
            why
        }
    })?;
    let space = door::named(space, &joined);
    let slug = door::keep_joined(&mut config, &space, &joined);
    config.keep_secret(&format!("{slug}.session"), &store)?;
    config.save()?;
    door::accept_joined(&config, &space.url);
    if global.json {
        return print_json(&json!({
            "space": slug,
            "handle": space.handle,
            "name": space.name,
            "email": joined.email,
            "role": joined.role,
            "expires_at": joined.expires_at,
        }));
    }
    out!(
        "Joined {} as {} ({}); --space {slug} reaches it",
        space.name,
        joined.email,
        joined.role
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_shared_sign_in_is_given_the_three_seconds_the_line_says() {
        assert_eq!(DOOR_WAIT, std::time::Duration::from_secs(3));
        assert!(NO_ANSWER.contains(&format!("in {} seconds", DOOR_WAIT.as_secs())));
    }
}

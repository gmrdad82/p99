use serde_json::json;

use crate::cli::Global;
use p99::config::Config;
use p99::door;
use p99::wire::out;

#[derive(clap::Args)]
pub struct SigninArgs {
    #[arg(help = "your e-mail; P99 mails a 6-digit code to it")]
    pub email: String,
    #[arg(long, help = "the 6-digit code we just mailed you")]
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
        help = "the space's own address, such as p99.example.com (its web board); P99 then talks only to that space. An invite link that carries the address needs no --url"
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

pub fn signin(args: &SigninArgs, global: &Global) -> Result<(), String> {
    let email = args.email.trim().to_lowercase();
    let Some(code) = args.code.as_deref() else {
        door::ask_code(&email)?;
        if global.json {
            return print_json(&json!({ "email": email, "sent": true }));
        }
        out!(
            "If a space holds {email}, a 6-digit code is on its way; run p99 signin {email} --code <code>"
        );
        return Ok(());
    };
    let mut config = Config::load()?;
    let store = store_of(&config, args.store.as_deref())?;
    let signed = door::check(&email, code.trim())?;
    door::keep_signed(&mut config, &signed);
    config.keep_secret("door.token", &store)?;
    config.save()?;
    let listed: Vec<_> = signed
        .spaces
        .iter()
        .map(|s| {
            json!({
                "handle": s.handle,
                "name": s.name,
                "url": s.url,
                "joined": door::joined_slug(&config, s).is_some(),
            })
        })
        .collect();
    if global.json {
        return print_json(&json!({ "email": signed.email, "spaces": listed }));
    }
    out!("Signed in as {}", signed.email);
    if signed.spaces.is_empty() {
        out!("No space holds this e-mail yet");
    }
    for s in &signed.spaces {
        match door::joined_slug(&config, s) {
            Some(_) => out!("{}  {}  joined", s.handle, s.name),
            None => out!(
                "{}  {}  p99 join {} --code <your code>",
                s.handle,
                s.name,
                s.handle
            ),
        }
    }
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

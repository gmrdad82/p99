use serde_json::json;

use crate::cli::Global;
use p99::config::{Config, Secret};
use p99::keychain::{self, Store};
use p99::wire::out;

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Action,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "move one secret of the config to the system keychain or to your secret command; the value is never printed"
    )]
    Move {
        #[arg(
            value_name = "name",
            help = "door.token, or <space>.token, .key, .session, .code, .resend_key, .access_client_secret, .authenticator, .apns_key or .fcm_key"
        )]
        name: String,
        #[arg(
            long,
            value_name = "where",
            help = "keychain, or command:<name> for a name your [secrets] command already reads (command alone keeps the secret's own name)"
        )]
        to: String,
    },
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    match &args.action {
        Action::Move { name, to } => move_one(name, to, global),
    }
}

fn move_one(name: &str, to: &str, global: &Global) -> Result<(), String> {
    let store = match to.trim() {
        "command" => Store::Command(name.to_owned()),
        other => Store::parse(other)?,
    };
    if store == Store::Config {
        return Err(
            "p99 secrets move takes a secret out of the config, to keychain or command".to_owned(),
        );
    }
    let mut config = Config::load()?;
    let slot = config.secret_slot(name).ok_or_else(|| {
        format!(
            "the config holds no secret {name}; name one of {}",
            p99::config::SECRET_NAMES
        )
    })?;
    let was = slot.clone();
    let before = was.kept();
    let plain = was.read()?;
    let kept = store.keep(name, Secret::Text(plain))?;
    *slot = kept.clone();
    config.save()?;
    if let Secret::Text(text) = &was
        && let Some(old) = keychain::named(text)
        && kept != was
    {
        let _ = keychain::forget(old);
    }
    if global.json {
        out!(
            "{}",
            json!({ "name": name, "was": before, "kept": kept.kept(), "kind": kept.kind() })
        );
        return Ok(());
    }
    out!("{name} was {before}; it is now {}", kept.kept());
    Ok(())
}

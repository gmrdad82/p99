use serde_json::json;

use crate::cli::{Global, print_json, when};
use crate::signin::{ended, session};
use p99::config::Config;
use p99::door::{self, SignIn};
use p99::wire::out;

pub const PERSON_ENDS: &str =
    "only a person ends a sign-in; run it without --agent, at your own terminal";
const NO_DEVICE: &str = "a device not used since this list began";

#[derive(Debug, clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Option<Action>,
}

#[derive(Debug, clap::Subcommand)]
pub enum Action {
    #[command(about = "end one sign-in by its id, or every one but this device's with --others")]
    End {
        #[arg(
            help = "the sign-in's id, from p99 signins",
            required_unless_present = "others"
        )]
        id: Option<String>,
        #[arg(
            long,
            conflicts_with = "id",
            help = "end every sign-in but the one on this device"
        )]
        others: bool,
    },
}

fn line(s: &SignIn, widest: usize) -> String {
    let device = s.device.as_deref().unwrap_or(NO_DEVICE);
    let seen = s
        .seen_at
        .as_deref()
        .map_or_else(String::new, |at| format!("  last used {} UTC", when(at)));
    let here = if s.current { "  this device" } else { "" };
    format!(
        "{}  {device:<widest$}  signed in {} UTC{seen}{here}",
        s.id,
        when(&s.at)
    )
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    if args.action.is_some() && global.agent.is_some() {
        return Err(PERSON_ENDS.to_owned());
    }
    let config = Config::load()?;
    let (base, token) = session(&config)?;
    let said = match &args.action {
        None => list(&config, &base, &token, global),
        Some(Action::End { id, .. }) => end(&base, &token, id.as_deref(), global),
    };
    match said {
        Err(why) if why == door::SIGNED_OUT => Err(ended(config, &why)),
        said => said,
    }
}

fn list(config: &Config, base: &str, token: &str, global: &Global) -> Result<(), String> {
    let signins = door::sign_ins_at(base, token)?;
    if global.json {
        return print_json(&json!({ "email": config.door.email, "signins": signins }));
    }
    out!(
        "{} is signed in to the shared board on {}:",
        config.door.email,
        if signins.len() == 1 {
            "1 device".to_owned()
        } else {
            format!("{} devices", signins.len())
        }
    );
    let widest = signins
        .iter()
        .map(|s| s.device.as_deref().unwrap_or(NO_DEVICE).chars().count())
        .max()
        .unwrap_or(0);
    for s in &signins {
        out!("{}", line(s, widest));
    }
    if signins.len() > 1 {
        out!("End one with p99 signins end <id>, or all but this device with --others");
    }
    Ok(())
}

fn end(base: &str, token: &str, id: Option<&str>, global: &Global) -> Result<(), String> {
    let count = door::end_sign_in_at(base, token, id)?;
    if global.json {
        return print_json(&json!({ "ended": count }));
    }
    match count {
        0 => out!("No other device is signed in"),
        1 => out!("Ended 1 sign-in to the shared board"),
        n => out!("Ended {n} sign-ins to the shared board"),
    }
    if count > 0 {
        out!(
            "A space opened on that device keeps its own sign-in: a new P99 code from that space's Owner ends it"
        );
    }
    Ok(())
}

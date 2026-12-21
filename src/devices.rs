use serde_json::{Value, json};

use crate::cli::Global;
use p99::config::Config;
use p99::wire::{out, print_json};

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Option<Action>,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "stop push notifications to one of your devices, by the id p99 devices shows"
    )]
    Remove {
        #[arg(value_name = "id", help = "the device's id, as p99 devices lists it")]
        id: u64,
    },
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    let (client, space) = crate::cli::client_for(&config, global)?;
    match &args.action {
        None => {
            let listed = client.devices().map_err(crate::card::refusal)?;
            let devices = listed["devices"].as_array().cloned().unwrap_or_default();
            if global.json {
                return print_json(&json!({ "space": space, "devices": devices }));
            }
            if devices.is_empty() {
                out!("{space}: no device of yours gets push notifications");
                return Ok(());
            }
            for d in &devices {
                out!("{}", line(d));
            }
            Ok(())
        }
        Some(Action::Remove { id }) => {
            let removed = client.remove_device(*id).map_err(crate::card::refusal)?;
            if global.json {
                return print_json(
                    &json!({ "space": space, "id": id, "removed": removed["removed"] }),
                );
            }
            out!("{space}: device {id} gets no more push notifications");
            Ok(())
        }
    }
}

fn line(d: &Value) -> String {
    let text = |k: &str| d[k].as_str().unwrap_or_default().to_owned();
    let name = Some(text("name"))
        .filter(|n| !n.is_empty())
        .unwrap_or_else(|| text("platform"));
    format!(
        "{:>4}  {name}  {} {}  …{}  last seen {}",
        d["id"],
        text("platform"),
        text("environment"),
        text("token_end"),
        text("last_seen").get(..10).unwrap_or_default()
    )
}

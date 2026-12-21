use serde_json::json;

use crate::config::Config;
use p99_core::update::{self, Source};

#[derive(Debug, clap::Args)]
pub struct UpdateArgs {
    #[command(subcommand)]
    pub action: Option<UpdateAction>,
    #[arg(long, help = "say whether a newer release is out and install nothing")]
    pub check: bool,
    #[arg(
        long,
        value_name = "on|off",
        num_args = 0..=1,
        default_missing_value = "show",
        value_parser = ["on", "off", "show"],
        help = "show whether the app checks for, downloads and stages a newer P99 by itself, or turn that on or off; off by default"
    )]
    pub auto: Option<String>,
}

#[derive(Debug, clap::Subcommand)]
pub enum UpdateAction {
    #[command(
        about = "show whether the app checks for, downloads and stages a newer P99 by itself, or turn that on or off; off by default"
    )]
    Auto {
        #[arg(
            value_name = "on|off",
            value_parser = ["on", "off"],
            help = "turn it on or off; without this p99 shows it"
        )]
        to: Option<String>,
    },
    #[command(
        about = "compare the open P99 window with the P99 installed on disk; reads no network"
    )]
    Status,
}

fn auto_line(json: bool, on: bool) -> Result<(), String> {
    if json {
        println!("{}", json!({ "auto_update": on }));
    } else {
        println!("auto-update {}", if on { "on" } else { "off" });
    }
    Ok(())
}

pub fn keep_auto_at(file: &std::path::Path, on: bool) -> Result<(), String> {
    let mut config = Config::load_from(file)?;
    config.auto_update = on;
    config.save_to(file)
}

fn auto(to: Option<&str>, json: bool) -> Result<(), String> {
    match to {
        Some(to) => {
            keep_auto_at(&crate::config::path(), to == "on")?;
            auto_line(json, to == "on")
        }
        None => auto_line(json, Config::load()?.auto_update),
    }
}

pub fn run(args: &UpdateArgs, json: bool) -> Result<(), String> {
    Config::load()?;
    if let Some(UpdateAction::Status) = &args.action {
        if args.check || args.auto.is_some() {
            return Err("p99 update status takes no flags but --json".to_owned());
        }
        return status(json, &update::shipped());
    }
    if let Some(UpdateAction::Auto { to }) = &args.action {
        if args.check || args.auto.is_some() {
            return Err("p99 update auto takes on, off or nothing".to_owned());
        }
        return auto(to.as_deref(), json);
    }
    if let Some(word) = &args.auto {
        return auto(Some(word.as_str()).filter(|word| *word != "show"), json);
    }
    execute(args.check, json, &update::shipped())
}

fn shown(build: &update::installed::Build) -> String {
    match &build.build {
        Some(stamp) => format!("{} (build {stamp})", build.version),
        None => build.version.clone(),
    }
}

fn status(json: bool, source: &Source) -> Result<(), String> {
    let open = update::installed::open_app();
    let app = open
        .as_ref()
        .map(|open| update::installed::app_status(source, open));
    let installed = app.as_ref().map_or_else(
        || {
            source.root.as_deref().and_then(|root| {
                update::installed::on_disk(&source.platform, root, source.exe.as_deref())
            })
        },
        |app| app.installed.clone(),
    );
    if json {
        return crate::wire::print_json(&json!({
            "cli": { "version": source.running, "build": p99_core::BUILD },
            "app": app.as_ref().map(|app| json!({
                "pid": open.as_ref().map(|open| open.pid),
                "version": app.running.version,
                "build": app.running.build,
                "replaced": app.replaced,
            })),
            "installed": installed,
            "restart": app.as_ref().is_some_and(|app| app.restart),
        }));
    }
    match &installed {
        Some(build) => println!("installed: P99 {}", shown(build)),
        None => println!("installed: none found beside this p99"),
    }
    match &app {
        Some(app) if app.restart => println!(
            "open window: P99 {}; a newer P99 is installed, restart the window to use it",
            shown(&app.running)
        ),
        Some(app) => println!(
            "open window: P99 {}; it runs what is installed",
            shown(&app.running)
        ),
        None => println!("open window: none"),
    }
    Ok(())
}

enum Found {
    Latest,
    Newer(String),
    Installed(String),
}

fn execute(check: bool, json: bool, source: &Source) -> Result<(), String> {
    let exe = source
        .exe
        .as_deref()
        .ok_or("can't tell where this p99 runs from, so nothing was installed")?;
    if update::packaged(exe) {
        return Err(update::packaged_line(exe));
    }
    let running = source.running.as_str();
    let kept = |why: String| format!("{why}; p99 {running} was kept");
    let checked = update::check(source).map_err(kept)?;
    let found = if !checked.available {
        Found::Latest
    } else if check {
        Found::Newer(checked.latest.clone())
    } else {
        update::download_and_stage(source).map_err(kept)?;
        update::apply_staged_at_start(source).map_err(kept)?;
        Found::Installed(checked.latest.clone())
    };
    if json {
        let (status, version) = match &found {
            Found::Latest => ("latest", running),
            Found::Newer(version) => ("available", version.as_str()),
            Found::Installed(version) => ("installed", version.as_str()),
        };
        return crate::wire::print_json(&json!({
            "status": status,
            "running": running,
            "version": version,
            "issued": checked.issued,
            "notes": checked.notes,
            "note": null,
            "window": null,
        }));
    }
    match found {
        Found::Latest => println!("p99 {running} is the latest"),
        Found::Newer(version) => println!("p99 {version} is out; p99 update installs it"),
        Found::Installed(version) => {
            println!("updated p99 {running} to {version}; p99 deploy carries the new Worker")
        }
    }
    Ok(())
}

mod app;
#[cfg(target_os = "macos")]
mod appservice;
mod backup;
mod boards;
mod bundle;
mod channel;
mod cli;
mod cloudflare;
mod connections;
mod devices;
mod docs;
mod door_link;
mod email;
mod export;
mod github;
mod gui;
mod hooks;
mod import;
mod jira;
mod link;
mod links;
mod local_media;
mod migrate;
mod profiles;
mod purge;
mod reader;
mod secrets;
mod service;
mod setup;
mod signin;
mod signins;
mod summary;
mod trailers;
mod turns;

use std::process::ExitCode;

use clap::{Parser, Subcommand};
use p99::{
    ASK, card, client, config, done, hub, local, markdown, one_board, secret, settings, skill,
    update, vault, waits, wire,
};

const NAME: &str = env!("CARGO_PKG_NAME");
const VERSION: &str = p99::lane::SHOWN;

#[derive(Parser)]
#[command(
    name = "p99",
    bin_name = "p99",
    version = VERSION,
    about = "P99: an issue board on your own Cloudflare account",
    after_help = ASK,
    subcommand_required = true,
    arg_required_else_help = false
)]
struct P99 {
    #[command(subcommand)]
    command: Command,
    #[command(flatten)]
    global: cli::Global,
}

#[derive(Subcommand)]
enum Command {
    #[command(
        about = "set up a space, step by step: the Cloudflare token, D1, R2, the Worker, routes and keys"
    )]
    Setup(setup::SetupArgs),
    #[command(about = "upload this version's Worker to a space")]
    Deploy(setup::DeployArgs),
    #[command(
        about = "show, read-only, what this version's data-changing migrations would do on a space"
    )]
    Migrate(migrate::MigrateArgs),
    #[command(
        about = "dump a space, or all of them, read-only into a folder: every D1 table as SQL and every R2 file"
    )]
    Export(export::ExportArgs),
    #[command(
        about = "keep a night of every space and the profile store in your backup folder, encrypted to your public key and checked; --status, --verify and --restore read what is there"
    )]
    Backup(backup::BackupArgs),
    #[command(about = "print the address of the space's web board")]
    App,
    #[command(hide = true)]
    Gui,
    #[command(about = "list the Worker build embedded in this binary, without touching Cloudflare")]
    Bundle,
    #[command(
        about = "show or set the app's notifications and look (light, dark or auto); auto-update is p99 update auto"
    )]
    Settings(settings::Args),
    #[command(
        about = "install the newest P99 (the app, p99 and its skill) from releases.pitomd.com, signed and checked; --check only looks"
    )]
    Update(update::UpdateArgs),
    #[command(
        about = "turn mail on or off for a space, or show how it is set",
        arg_required_else_help = false
    )]
    Email(email::EmailArgs),
    #[command(
        about = "show or set your own name, username and picture; one e-mail carries them to every space"
    )]
    Profile(profiles::ProfileArgs),
    #[command(
        about = "sign in once with your e-mail and a mailed code, and list the spaces that hold you"
    )]
    Signin(signin::SigninArgs),
    #[command(
        about = "sign out of the shared sign-in on this device: forget its token and stop push to this device; joined spaces stay"
    )]
    Signout,
    #[command(
        about = "list the devices signed in to the shared board with your e-mail, or end one",
        arg_required_else_help = false
    )]
    Signins(signins::Args),
    #[command(about = "join a space with your P99 code alone, so p99 reaches it")]
    Join(signin::JoinArgs),
    #[command(
        about = "list your devices that get push notifications from a space, or remove one",
        arg_required_else_help = false
    )]
    Devices(devices::Args),
    #[command(
        about = "list who is connected through Claude or ChatGPT in each space, how to connect them, or disconnect one",
        arg_required_else_help = false
    )]
    Connections(connections::Args),
    #[command(
        about = "move a secret of the config to the system keychain or your secret command",
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Secrets(secrets::Args),
    #[command(
        about = "install the P99 skill for every agent on this computer, or show for which ones it is installed",
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Skill(skill::Args),
    #[command(
        about = "put p99 on your PATH: link ~/.local/bin/p99 to this p99, the one inside P99.app on macOS",
        subcommand_required = true,
        name = "command",
        arg_required_else_help = false
    )]
    Link(link::Args),
    #[command(
        about = "let one agent session hear what people write to you on P99: claim the reader, take pings, acknowledge them",
        after_help = "Ping kinds: mention, reply, reactions (on your comment), assigned, due, mark (anyone else setting, changing or clearing the check or cross of any card in the claimed scope, with the card's title and the mark's note), and for the deliverer of a card (whoever assigned it to its current assignee, else its creator) the checker's moved (a lane move), reacted (any emoji on any comment of the card) and commented; a move made with a handback gives only assigned. Your own actions and your agent's never ping. test is the pipe check. Pings reach the claiming session through the hook at its next prompt or tool call: no session keeps a watcher running.",
        subcommand_required = true,
        arg_required_else_help = false
    )]
    Reader(reader::Args),
    #[command(flatten)]
    Work(cli::Command),
    #[command(
        about = "print P99's licence and the notices of the open-source work p99 carries, as the app's Settings › About › Licences"
    )]
    Licences,
    #[command(
        about = "print the desktop app's keyboard shortcuts, grouped as its ? overlay shows them"
    )]
    Keys,
    #[command(name = "docs-cli", hide = true)]
    DocsCli,
}

fn main() -> ExitCode {
    p99::client::ring();
    if std::env::args_os().len() == 1 {
        print!("{}", summary::text());
        return ExitCode::SUCCESS;
    }
    let p99 = P99::parse();
    if p99.global.demo {
        return finish(sample(p99.command, &p99.global));
    }
    let result = match p99.command {
        Command::Setup(args) => setup::setup(&args, &p99.global),
        Command::Deploy(args) => setup::deploy(&args, &p99.global),
        Command::Migrate(args) => migrate::run(&args, &p99.global),
        Command::Export(args) => export::run(&args, &p99.global),
        Command::Backup(args) => backup::run(&args, &p99.global),
        Command::App => app::run(&p99.global),
        Command::Gui => return gui::run(&p99.global),
        Command::Bundle => bundle::run(&p99.global),
        Command::Settings(args) => settings::run(&args, p99.global.json),
        Command::Update(args) => update::run(&args, p99.global.json),
        Command::Email(args) => email::run(&args, &p99.global),
        Command::Skill(args) => skill::run(&args, p99.global.json),
        Command::Link(args) => link::run(&args, p99.global.json),
        Command::Profile(args) => profiles::run(&args, &p99.global),
        Command::Signin(args) => signin::signin(&args, &p99.global),
        Command::Signout => signin::signout(&p99.global),
        Command::Signins(args) => signins::run(&args, &p99.global),
        Command::Join(args) => signin::join(&args, &p99.global),
        Command::Devices(args) => devices::run(&args, &p99.global),
        Command::Connections(args) => connections::run(&args, &p99.global),
        Command::Secrets(args) => secrets::run(&args, &p99.global),
        Command::Reader(args) => reader::run(&args, &p99.global),
        Command::Work(command) => cli::run(command, &p99.global),
        Command::Licences => licences(p99.global.json),
        Command::Keys => keys(p99.global.json),
        Command::DocsCli => docs::run(),
    };
    finish(result)
}

fn keys(json: bool) -> Result<(), String> {
    if json {
        let table = p99::keys::table();
        let groups: Vec<serde_json::Value> = table
            .groups
            .iter()
            .map(|group| {
                let keys: Vec<serde_json::Value> = table
                    .keys
                    .iter()
                    .filter(|k| &k.group == group)
                    .map(|k| {
                        serde_json::json!({
                            "id": k.id,
                            "keys": k.caps,
                            "shown": k.keys(),
                            "says": k.says,
                            "screen": k.screen(),
                        })
                    })
                    .collect();
                serde_json::json!({ "group": group, "keys": keys })
            })
            .collect();
        return cli::print_json(&serde_json::json!({ "groups": groups }));
    }
    p99::wire::out!("{}", p99::keys::lines());
    Ok(())
}

const LICENCE: &str = include_str!("../LICENSE");
const NOTICES: &str = include_str!("../NOTICE");

fn licences(json: bool) -> Result<(), String> {
    if json {
        return cli::print_json(&serde_json::json!({
            "licence": "MIT",
            "text": LICENCE,
            "notices": NOTICES,
        }));
    }
    p99::wire::out!("{LICENCE}\n{}", NOTICES.trim_end());
    Ok(())
}

fn finish(result: Result<(), String>) -> ExitCode {
    match result {
        Ok(()) => ExitCode::SUCCESS,
        Err(why) => {
            eprintln!("{NAME}: {}", cli::calm(why));
            ExitCode::FAILURE
        }
    }
}

fn sample(command: Command, global: &cli::Global) -> Result<(), String> {
    match command {
        Command::Work(command) => cli::demo::run(command, global),
        Command::Profile(args) if args.unchanged() => profiles::sample(global),
        Command::Connections(args) => connections::sample(&args, global),
        Command::Signin(_)
        | Command::Signout
        | Command::Signins(_)
        | Command::Join(_)
        | Command::Devices(_)
        | Command::Secrets(_) => Err(p99::demo::NO_SIGN_IN.to_owned()),
        Command::Setup(_)
        | Command::Deploy(_)
        | Command::Migrate(_)
        | Command::Export(_)
        | Command::Backup(_) => Err(p99::demo::NO_SPACE.to_owned()),
        Command::Email(_) | Command::Reader(_) => Err(p99::demo::NO_CONNECTION.to_owned()),
        Command::Licences => licences(global.json),
        Command::Keys => keys(global.json),
        _ => Err("this command doesn't use the sample data; run it without --demo".to_owned()),
    }
}

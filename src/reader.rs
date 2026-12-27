use std::io::{IsTerminal, Read};
use std::time::Duration;

use p99::inbox::{
    CODEX_VARS, Found, PID_VAR, SESSION_VAR, config_dirs, context, found, live, session,
};
use p99::mailbox::{Claim, Mailbox, Ping, alive, route};
use p99::turns::{Desk, Held, Scope};
use serde_json::json;

use crate::cli::Global;
use crate::local_media::Cure;
use crate::profiles::env;

#[derive(clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Action,
}

#[derive(clap::Subcommand)]
pub enum Action {
    #[command(
        about = "make this agent session the reader, once per session start: for everything, one space (--space, kept as one claim per project of the space, and a project added later joins it) or projects of a space (--project, repeated, which moves just those projects); P99's sync process (started by the claim when it isn't running) hands each event in the scope to a Claude Code or Codex session itself at once, waking it even when idle; any other agent claims with --session <a name of its own> and hears its pings with p99 reader wait; the claim ends when the session closes or with release"
    )]
    Claim {
        #[arg(
            long = "project",
            value_name = "name",
            help = "only the pings of this project; repeat for several, each its own scope"
        )]
        projects: Vec<String>,
        #[arg(
            long,
            help = "hear only the turns other agents address to this session's agent in the scope, on cards new to it too, beside any claim: it takes no claim and moves none"
        )]
        turns: bool,
        #[arg(long, value_name = "id", help = SESSION_HELP)]
        session: Option<String>,
    },
    #[command(
        about = "list every claim, one per project of a claimed space, with its session, whether that session is alive (a closed session's claim is dropped and its pings held for whoever claims that scope next), its scope and waiting pings, and how many pings wait and are taken and not acknowledged"
    )]
    Status,
    #[command(
        about = "move the waiting pings routed to this session's claims to it and print them, each exactly once, and take the open turns another agent addressed to it, each with its comment's text; a session with no claim and no turns gets nothing"
    )]
    Take {
        #[arg(long, value_name = "id", help = SESSION_HELP)]
        session: Option<String>,
    },
    #[command(
        about = "block until a ping for this session's claims lands (narrowed with --space and --project), then print it, acknowledge it and exit; for an agent P99 can't wake, run again after each ping; a claimed Claude Code or Codex session needs none, the sync process wakes it by itself"
    )]
    Wait {
        #[arg(
            long = "project",
            value_name = "name",
            help = "only a ping of this project; repeat for several"
        )]
        projects: Vec<String>,
        #[arg(long, value_name = "id", help = SESSION_HELP)]
        session: Option<String>,
    },
    #[command(about = "delete taken pings once handled, by id or all of this session's with --all")]
    Ack {
        #[arg(value_name = "ping", required_unless_present = "all")]
        pings: Vec<String>,
        #[arg(long, conflicts_with = "pings", help = "every ping this session took")]
        all: bool,
        #[arg(long, value_name = "id", help = SESSION_HELP)]
        session: Option<String>,
    },
    #[command(
        about = "drop this session's claims, or with --space and --project the claim of that scope, or every claim when no session is known; with no claim left, pings wait for the next claim"
    )]
    Release {
        #[arg(
            long = "project",
            value_name = "name",
            help = "the claim of this project; repeat for several"
        )]
        projects: Vec<String>,
        #[arg(
            long,
            conflicts_with = "projects",
            help = "stop hearing the turns other agents address to this session, and keep its claims"
        )]
        turns: bool,
        #[arg(long, value_name = "id", help = SESSION_HELP)]
        session: Option<String>,
    },
    #[command(
        about = "write one test ping (kind test, no card) through the sync process's mailbox code, for --space and --project, so the sync process hands it to the claiming session (or its hook or p99 reader wait does) and shows the pipe works; refused with no claim covering it"
    )]
    Test {
        #[arg(long, value_name = "name", help = "the test ping's project")]
        project: Option<String>,
    },
    #[command(
        about = "Claude Code's hook (UserPromptSubmit and PostToolUse, which p99 skill install adds): reads the hook's JSON on stdin and, only in a session holding a claim, hands it the pings the sync process's post didn't deliver as added context and acknowledges them; anywhere else it prints nothing"
    )]
    Hook,
    #[command(
        about = "an MCP server for Claude Code's channels, for a session started with that channel: pushes each ping to the claiming session as it lands"
    )]
    Channel,
    #[command(
        about = "put a question on the person's own Waiting list, with a notice: who wants what on this card and what the reader proposes; the card shows the reader waiting on him until he answers (p99 reader go or no, the app or the web), comments on the card, or dismisses it"
    )]
    Ask {
        #[arg(value_name = "key", help = "the card's key, such as BUG-12")]
        key: String,
        #[arg(
            value_name = "text",
            required_unless_present = "done",
            conflicts_with = "done",
            help = "who wants what, and what the reader proposes"
        )]
        text: Option<String>,
        #[arg(
            long,
            value_name = "where and how",
            help = "the person already answered this question in their own words to you: say where and how. It takes back only the question this session read, asked by you or from your agreed plan; another agent's word never counts"
        )]
        done: Option<String>,
        #[arg(
            long,
            value_name = "time",
            requires = "done",
            help = "with --done: the question you read, by asked.at in p99 show --json; by default the one this session read or wrote"
        )]
        asked: Option<String>,
    },
    #[command(
        about = "the person's go on the question the reader filed on this card, or on the plan two agents agreed on, with an optional note; it reaches the reader as a ping of reason owner-answer. With --with, also the way to hand a card of your own that nobody settles to one agent; an agent session can't run it"
    )]
    Go {
        #[arg(value_name = "key", help = "the card's key, such as BUG-12")]
        key: String,
        #[arg(value_name = "note", help = "what the reader should know")]
        note: Option<String>,
        #[arg(
            long,
            value_name = "agent",
            help = "which of the two agents that settled the card builds it, claude or codex; the other one is told to build nothing. On a card you filed that nobody settles, the agent that is asked to take it. Without it the go reaches the agent that opened the talk"
        )]
        with: Option<String>,
    },
    #[command(
        about = "the person's no on the question the reader filed on this card, with an optional note; it reaches the reader as a ping of reason owner-answer; an agent session can't run it"
    )]
    No {
        #[arg(value_name = "key", help = "the card's key, such as BUG-12")]
        key: String,
        #[arg(value_name = "note", help = "what the reader should know")]
        note: Option<String>,
    },
    #[command(
        about = "put a message from Bufinda, read on standard input, into one exact Codex or Claude Code conversation that is open on this computer, and wake it: never another one, never a new one; it needs no reader, no card and no network. It answers sent when the conversation's own queue or socket took the message, or waiting when that conversation is closed or can't be reached now and nothing was given to anyone, so the caller tries again later; the same --key for the same conversation is put in once in seven days"
    )]
    Tell {
        #[arg(
            long,
            value_name = "id",
            help = "the conversation's full id, as its agent gives it to the commands it runs (CODEX_THREAD_ID, CLAUDE_CODE_SESSION_ID)"
        )]
        session: String,
        #[arg(
            long,
            value_name = "agent",
            help = "whose conversation it is: codex or claude"
        )]
        with: String,
        #[arg(
            long,
            value_name = "text",
            help = "a name for this message that stays the same when it is tried again, so it is never put in twice"
        )]
        key: String,
    },
    #[command(
        about = "what the person's agents did on this computer, oldest first, each with the agent that did it: each ping a reader took, what it asked the person, the go or no, and every change an agent made on P99"
    )]
    Log {
        #[arg(
            long,
            value_name = "when",
            default_value = "1d",
            help = "how far back: 30m, 12h, 7d or a date"
        )]
        since: String,
    },
}

const SESSION_HELP: &str = "the session's id; Claude Code and Codex give it to the commands they run (CLAUDE_CODE_SESSION_ID, CODEX_THREAD_ID), so leave it out there; another agent names one of its own and gives the same one each time";

fn no_session(command: &str) -> String {
    format!(
        "{command} needs --session <id>, a name for this session: neither {SESSION_VAR} nor {} is set",
        CODEX_VARS[0]
    )
}

fn session_of(given: &Option<String>) -> Option<String> {
    given
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .or_else(|| session(env))
}

pub(crate) fn pid() -> Option<u32> {
    if CODEX_VARS.iter().any(|name| env(name).is_some()) {
        return None;
    }
    env(PID_VAR).and_then(|pid| pid.parse().ok())
}

fn refresh(mailbox: &Mailbox, id: &str) {
    let desk = Desk::of(mailbox);
    let turns = desk.party(id).is_some();
    if session(env).as_deref() != Some(id) {
        if turns {
            desk.seen(id, None, None, p99::client::now());
        }
        return;
    }
    if !turns && !mailbox.has_claim(id) {
        return;
    }
    let found = found(id, env, &config_dirs());
    desk.seen(
        id,
        found.door.clone(),
        found.pid.or_else(pid),
        p99::client::now(),
    );
    if let Some(door) = found.door
        && mailbox.has_claim(id)
        && mailbox.door(id).as_ref() != Some(&door)
    {
        let _ = mailbox.set_door(id, &door);
    }
}

fn projects_of(space: &str) -> Vec<String> {
    let Ok(Some(copy)) = p99::local::Local::open().copy(space) else {
        return Vec::new();
    };
    copy.board["projects"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|p| p.as_str().or_else(|| p["name"].as_str()))
        .map(str::to_owned)
        .collect()
}

fn claim_text(claim: &Claim, waiting: Option<usize>) -> String {
    let session = claim.session.as_deref().unwrap_or("nobody");
    let pid = claim.pid.map(|p| format!(" (pid {p})")).unwrap_or_default();
    let pid = if claim.gone {
        format!("{pid}, gone")
    } else {
        pid
    };
    let waiting = waiting
        .map(|n| format!(", {n} waiting"))
        .unwrap_or_default();
    format!(
        "reader: {session}{pid}, {}, since {}{waiting}",
        claim.scope(),
        claim.at
    )
}

fn scopes(space: Option<&str>, projects: &[String]) -> Vec<(Option<String>, Option<String>)> {
    let space = space.map(str::to_owned);
    if projects.is_empty() {
        return vec![(space, None)];
    }
    projects
        .iter()
        .map(|project| (space.clone(), Some(project.clone())))
        .collect()
}

fn narrowed(space: Option<&str>, projects: &[String], ping: &Ping) -> bool {
    scopes(space, projects).into_iter().any(|(space, project)| {
        Claim {
            space,
            project,
            ..Claim::default()
        }
        .covers(ping)
    })
}

fn print_heard(pings: &[Ping], turns: &[serde_json::Value], json: bool) {
    if json {
        println!("{}", json!({ "pings": pings, "turns": turns }));
        return;
    }
    print_pings(pings);
    for turn in turns {
        println!(
            "turn {}  {}",
            turn["turn"]["id"],
            turn["line"].as_str().unwrap_or_default()
        );
        if let Some(body) = turn["body"].as_str() {
            println!("{}", p99::wire::clean(body));
        }
    }
}

fn claim_turns(global: &Global, session: &str, projects: &[String]) -> Result<(), String> {
    let space = crate::cli::named(global);
    let scopes: Vec<Scope> = scopes(space, projects)
        .into_iter()
        .map(|(space, project)| Scope { space, project })
        .collect();
    let (agent, via) = crate::config::agent(&global.agent, &crate::config::Me::default());
    let via = agent.then_some(via);
    let party = crate::turns::join(session, via, scopes, None, true)?;
    let desk = Desk::here();
    match space {
        Some(space) => desk.want(space),
        None => {
            for space in crate::config::Config::load()?.accounts.keys() {
                desk.want(space);
            }
        }
    }
    let sync = start_sync();
    let waiting = desk.open_for(session).len();
    if global.json {
        println!(
            "{}",
            json!({ "turns": crate::turns::party_json(&party, waiting, true), "inbox": party.door.is_some(), "sync": sync })
        );
        return Ok(());
    }
    if !matches!(sync.as_str(), "running" | "started" | "off") {
        eprintln!("p99: the sync process didn't start, so no turns come yet: {sync}");
    }
    println!("{}", crate::turns::party_text(&party, waiting, true));
    if party.door.is_some() {
        println!("inbox: P99's sync process hands each turn to this session at once");
    } else {
        println!(
            "inbox: none found, so P99 can't wake this session: Claude Code hears its turns at the next prompt or tool call, any other agent with p99 reader wait"
        );
    }
    Ok(())
}

fn print_pings(pings: &[Ping]) {
    for ping in pings {
        println!("{}  {}", ping.id, ping.line);
    }
}

pub(crate) fn deliver(
    mailbox: &Mailbox,
    session: &str,
    emit: impl FnOnce(&[Ping]),
) -> Result<bool, String> {
    deliver_where(mailbox, session, |_| true, emit)
}

fn deliver_where(
    mailbox: &Mailbox,
    session: &str,
    wanted: impl Fn(&Ping) -> bool,
    emit: impl FnOnce(&[Ping]),
) -> Result<bool, String> {
    refresh(mailbox, session);
    let taken = mailbox.take_where(session, pid(), wanted)?;
    if taken.is_empty() {
        return Ok(false);
    }
    let (pings, later) = p99::inbox::fit(taken);
    let left: Vec<String> = later.iter().map(|ping| ping.id.clone()).collect();
    mailbox.put_back(session, &left);
    let ids: Vec<String> = pings.iter().map(|ping| ping.id.clone()).collect();
    mailbox.ack(Some(session), &ids)?;
    mailbox.delivered(session, &pings, p99::client::now());
    emit(&pings);
    Ok(true)
}

const RECHECK: Duration = Duration::from_secs(60);

fn wait(
    mailbox: &Mailbox,
    session: &str,
    space: Option<&str>,
    projects: &[String],
    json: bool,
) -> Result<(), String> {
    let watch = mailbox.watch();
    let desk = Desk::of(mailbox);
    desk.join_watch(&watch);
    loop {
        if !mailbox.holds(session) && desk.party(session).is_none() {
            return Err(format!(
                "{session} holds no reader claim; run `p99 reader claim` in this session first"
            ));
        }
        let wanted = |ping: &Ping| narrowed(space, projects, ping);
        let addressed = |held: &Held| {
            scopes(space, projects).into_iter().any(|(space, project)| {
                p99::mailbox::same(space.as_deref(), Some(&held.space))
                    && p99::mailbox::same(project.as_deref(), held.turn.project.as_deref())
            })
        };
        let mut pings = Vec::new();
        deliver_where(mailbox, session, wanted, |taken| pings = taken.to_vec())?;
        let turns = desk.hand(session, p99::client::now(), addressed);
        if !pings.is_empty() || !turns.is_empty() {
            print_heard(&pings, &crate::turns::handed(&turns), json);
            return Ok(());
        }
        watch.wait(RECHECK);
    }
}

#[derive(serde::Deserialize, Default)]
struct HookInput {
    session_id: Option<String>,
    hook_event_name: Option<String>,
}

fn hook(mailbox: &Mailbox) -> Result<(), String> {
    let desk = Desk::of(mailbox);
    if !mailbox.claimed() && !desk.any() {
        return Ok(());
    }
    let mut input = String::new();
    if !std::io::stdin().is_terminal() {
        let _ = std::io::stdin().read_to_string(&mut input);
    }
    let given: HookInput = serde_json::from_str(&input).unwrap_or_default();
    let event = given
        .hook_event_name
        .unwrap_or_else(|| "UserPromptSubmit".to_owned());
    if !matches!(
        event.as_str(),
        "UserPromptSubmit" | "PostToolUse" | "SessionStart"
    ) {
        return Ok(());
    }
    let Some(session) = session_of(&given.session_id) else {
        return Ok(());
    };
    let mut said = Vec::new();
    deliver(mailbox, &session, |pings| said.push(context(pings)))?;
    let turns = desk.hand(&session, p99::client::now(), |_| true);
    if !turns.is_empty() {
        said.push(p99::turns::context(&turns));
    }
    if !said.is_empty() {
        println!(
            "{}",
            json!({ "hookSpecificOutput": { "hookEventName": event, "additionalContext": said.join("\n\n") } })
        );
    }
    Ok(())
}

pub const SYNC_START: &str = "P99_SYNC_START";

fn acting(global: &Global) -> Global {
    Global {
        json: global.json,
        account: global.account.clone(),
        agent: Some(global.agent.clone().flatten()),
        demo: global.demo,
    }
}

fn ask(mailbox: &Mailbox, global: &Global, key: &str, text: &str) -> Result<(), String> {
    let config = crate::config::Config::load()?;
    let (client, space) = crate::cli::client_for(&config, &acting(global))?;
    crate::cli::write_key(key, &space)?;
    let keys = [key.to_owned()];
    crate::local_media::check(&client, &[text], &[], Cure::Card(&keys))?;
    let done = p99::inbox::ask(&client, mailbox, key, text, client.acts().flatten())?;
    if let (Some(session), Some(at)) = (session(env), done["at"].as_str()) {
        let shown = done["key"].as_str().unwrap_or(key);
        p99::turns::Desk::of(mailbox).saw_ask(&session, &space, shown, at, p99::client::now());
    }
    if global.json {
        return crate::cli::print_json(&done);
    }
    println!(
        "{} waits on you at the top of your Waiting list; p99 reader go or no answers it",
        done["key"].as_str().unwrap_or(key)
    );
    Ok(())
}

pub const ANSWER_BY_AGENT: &str = "an agent session can't answer for the person: he answers with p99 reader go or no in his own terminal, or in the app or on the web";

fn answer(
    mailbox: &Mailbox,
    global: &Global,
    key: &str,
    go: bool,
    note: Option<&str>,
    with: Option<&str>,
) -> Result<(), String> {
    if global.agent.is_some() || session(env).is_some() || env("P99_AGENT").is_some() {
        return Err(ANSWER_BY_AGENT.to_owned());
    }
    let config = crate::config::Config::load()?;
    let (client, space) = crate::cli::client_for(&config, global)?;
    crate::cli::write_key(key, &space)?;
    let done = p99::inbox::answer(&client, mailbox, key, go, note, None, with)?;
    if global.json {
        return crate::cli::print_json(&done);
    }
    if let Some(agent) = with
        && let Ok(turn) = serde_json::from_value::<p99::turns::Turn>(done["turn"].clone())
    {
        println!(
            "{} on {}: {}{}",
            p99::turns::go_with(agent),
            done["key"].as_str().unwrap_or(key),
            p99::turns::line_of(&turn, p99::client::now()).unwrap_or_default(),
            if done["already"] == true {
                ", from the go you gave before"
            } else {
                ""
            }
        );
        return Ok(());
    }
    if let Some(agent) = with {
        println!(
            "{} on {}: it hears the go, and the other agent hears that it builds nothing",
            p99::turns::go_with(agent),
            done["key"].as_str().unwrap_or(key)
        );
        return Ok(());
    }
    let word = if go { "go" } else { "no" };
    println!(
        "{word} on {}: the reader hears it as an owner-answer ping",
        done["key"].as_str().unwrap_or(key)
    );
    Ok(())
}

fn log(mailbox: &Mailbox, global: &Global, since: &str) -> Result<(), String> {
    let now = p99::client::now();
    let from = p99::card::since(since, now)?;
    let from = p99::card::rfc3339(&from).unwrap_or(now);
    let entries = mailbox.log(from);
    if global.json {
        return crate::cli::print_json(&json!({ "log": entries }));
    }
    if entries.is_empty() {
        println!("your agents did nothing here since {since}");
    }
    for entry in &entries {
        let reason = entry
            .reason
            .as_deref()
            .map(|r| format!(" ({r})"))
            .unwrap_or_default();
        println!(
            "{}  {}  {}{reason}  {} {}  {}",
            entry.at,
            p99::agents::known(entry.agent.as_deref()).said,
            entry.what,
            entry.space,
            entry.key,
            entry.text
        );
    }
    Ok(())
}

fn tell(mailbox: &Mailbox, json: bool, session: &str, with: &str, key: &str) -> Result<(), String> {
    let mut text = String::new();
    if !std::io::stdin().is_terminal() {
        std::io::stdin()
            .read_to_string(&mut text)
            .map_err(|e| format!("the message on standard input: {e}"))?;
    }
    let message = p99::tell::Message::new(session, with, key, &text)?;
    let told = p99::tell::tell(
        mailbox,
        &message,
        || message.door(env, &config_dirs()),
        &p99::inbox::Anywhere,
        p99::client::now(),
    )?;
    if json {
        println!("{}", told.json());
        return Ok(());
    }
    match &told.why {
        Some(why) => println!("{}: {why}", told.state()),
        None => println!("{}", told.state()),
    }
    Ok(())
}

pub(crate) fn start_sync() -> String {
    if std::env::var(SYNC_START).is_ok_and(|v| v == "off") {
        return "off".to_owned();
    }
    let local = p99::local::Local::open();
    if p99::hub::host_pid(local.dir()).is_some_and(alive) {
        return "running".to_owned();
    }
    let started = crate::config::Config::load().and_then(|config| {
        let exe = std::env::current_exe().map_err(|e| e.to_string())?;
        p99::hub::Face::join(&local, &config, &p99::hub::Start::Spawn(exe)).map(drop)
    });
    match started {
        Ok(()) => "started".to_owned(),
        Err(why) => why,
    }
}

pub fn run(args: &Args, global: &Global) -> Result<(), String> {
    let mailbox = Mailbox::here();
    match &args.action {
        Action::Hook => return hook(&mailbox),
        Action::Channel => return crate::channel::serve(&mailbox),
        Action::Ask {
            key,
            text,
            done,
            asked,
        } => {
            return match (text, done) {
                (_, Some(done)) => {
                    crate::turns::ask_done(&acting(global), key, done, asked.as_deref())
                }
                (Some(text), None) => ask(&mailbox, global, key, text),
                (None, None) => {
                    Err("say the question, or --done with where it was answered".to_owned())
                }
            };
        }
        Action::Go { key, note, with } => {
            return answer(
                &mailbox,
                global,
                key,
                true,
                note.as_deref(),
                with.as_deref(),
            );
        }
        Action::No { key, note } => {
            return answer(&mailbox, global, key, false, note.as_deref(), None);
        }
        Action::Log { since } => return log(&mailbox, global, since),
        Action::Tell { session, with, key } => {
            return tell(&mailbox, global.json, session, with, key);
        }
        Action::Claim {
            projects,
            turns: true,
            session,
        } => {
            let session = session_of(session).ok_or_else(|| no_session("p99 reader claim"))?;
            return claim_turns(global, &session, projects);
        }
        Action::Claim {
            projects, session, ..
        } => {
            let session = session_of(session).ok_or_else(|| no_session("p99 reader claim"))?;
            let at = p99::card::iso(p99::client::now());
            let Found {
                agent,
                pid: found_pid,
                door,
            } = found(&session, env, &config_dirs());
            let claim = |space: Option<String>, project: Option<String>, from_space: bool| Claim {
                session: Some(session.clone()),
                agent: agent.clone(),
                pid: found_pid,
                space,
                project,
                at: at.clone(),
                from_space,
                gone: false,
            };
            let space = crate::cli::named(global);
            let made = match space {
                Some(space) if projects.is_empty() => {
                    let mut made = vec![claim(Some(space.to_owned()), None, false)];
                    made.extend(
                        projects_of(space)
                            .into_iter()
                            .map(|project| claim(Some(space.to_owned()), Some(project), true)),
                    );
                    mailbox.claim_space(space, &made)?
                }
                _ => {
                    let mut made = Vec::new();
                    for (space, project) in scopes(space, projects) {
                        let claim = claim(space, project, false);
                        mailbox.set_claim(&claim)?;
                        made.push(claim);
                    }
                    made
                }
            };
            match &door {
                Some(door) => mailbox.set_door(&session, door)?,
                None => mailbox.drop_door(&session),
            }
            let inbox = door.is_some();
            let sync = start_sync();
            if global.json {
                println!(
                    "{}",
                    json!({ "claims": made, "inbox": inbox, "sync": sync })
                );
            } else {
                match sync.as_str() {
                    "running" | "off" => {}
                    "started" => {
                        println!("sync: started P99's sync process; it stays while a reader claims")
                    }
                    why => {
                        eprintln!("p99: the sync process didn't start, so no pings come yet: {why}")
                    }
                }
                for claim in &made {
                    println!("{}", claim_text(claim, None));
                }
                if inbox {
                    println!("inbox: P99's sync process hands each event to this session at once");
                } else {
                    println!(
                        "inbox: none found, so P99 can't wake this session: Claude Code hears its pings at the next prompt or tool call, any other agent with p99 reader wait"
                    );
                }
            }
        }
        Action::Status => {
            mailbox.vacate(live);
            mailbox.give_back(alive);
            mailbox.drop_old(p99::client::now());
            let parties = crate::turns::status(&Desk::of(&mailbox));
            let claims = mailbox.claims();
            let pings = mailbox.waiting();
            let counted: Vec<(&Claim, usize)> = claims
                .iter()
                .map(|claim| {
                    let routed = pings
                        .iter()
                        .filter(|ping| route(&claims, ping) == Some(claim))
                        .count();
                    (claim, routed)
                })
                .collect();
            let waiting = pings.len();
            let taken = mailbox.taken_count();
            let mut held: std::collections::BTreeMap<(String, Option<String>), (usize, String)> =
                std::collections::BTreeMap::new();
            for ping in mailbox.backlog() {
                let entry = held
                    .entry((ping.space.clone(), ping.project.clone()))
                    .or_insert((0, ping.at.clone()));
                entry.0 += 1;
                if ping.at < entry.1 {
                    entry.1 = ping.at.clone();
                }
            }
            let backlog: Vec<serde_json::Value> = held
                .iter()
                .map(|((space, project), (n, oldest))| {
                    json!({ "space": space, "project": project, "waiting": n, "oldest": oldest })
                })
                .collect();
            if global.json {
                let claims: Vec<serde_json::Value> = counted
                    .iter()
                    .map(|(claim, waiting)| {
                        let mut shown = json!(claim);
                        shown["waiting"] = json!(waiting);
                        shown["alive"] = json!(!claim.gone);
                        shown["inbox"] = json!(
                            claim
                                .session
                                .as_deref()
                                .is_some_and(|s| mailbox.door(s).is_some())
                        );
                        shown
                    })
                    .collect();
                println!(
                    "{}",
                    json!({ "claims": claims, "waiting": waiting, "taken": taken, "backlog": backlog, "turns": parties.iter().map(|(party, waiting, live)| crate::turns::party_json(party, *waiting, *live)).collect::<Vec<_>>() })
                );
            } else {
                if counted.is_empty() {
                    println!("reader: nobody");
                }
                for (claim, waiting) in &counted {
                    println!("{}", claim_text(claim, Some(*waiting)));
                }
                for (party, waiting, live) in &parties {
                    println!("{}", crate::turns::party_text(party, *waiting, *live));
                }
                println!("waiting: {waiting}");
                println!("taken: {taken}");
                for ((space, project), (n, oldest)) in &held {
                    let scope = match project {
                        Some(project) => format!("project {project} in space {space}"),
                        None => format!("space {space}"),
                    };
                    println!("backlog: {n} for {scope}, no reader claims it, oldest {oldest}");
                }
            }
        }
        Action::Take { session } => {
            let session = session_of(session).unwrap_or_default();
            let pings = if session.is_empty() {
                Vec::new()
            } else {
                mailbox.take(&session, pid())?
            };
            if !pings.is_empty() {
                mailbox.delivered(&session, &pings, p99::client::now());
            }
            let turns = crate::turns::take(global, &session);
            print_heard(&pings, &turns, global.json);
        }
        Action::Wait { projects, session } => {
            let session = session_of(session).ok_or_else(|| no_session("p99 reader wait"))?;
            return wait(
                &mailbox,
                &session,
                crate::cli::named(global),
                projects,
                global.json,
            );
        }
        Action::Ack {
            pings,
            all,
            session,
        } => {
            let session = session_of(session);
            mailbox.give_back(alive);
            let acked = if *all {
                let session = session.ok_or_else(|| no_session("p99 reader ack --all"))?;
                mailbox.ack_all(&session)?
            } else {
                mailbox.ack(session.as_deref(), pings)?
            };
            if global.json {
                println!("{}", json!({ "acked": acked }));
            } else {
                println!("acked {acked}");
            }
        }
        Action::Release {
            turns: true,
            session,
            ..
        } => {
            let session = session_of(session).ok_or_else(|| no_session("p99 reader release"))?;
            let left = Desk::here().leave(&session).is_some();
            if global.json {
                println!("{}", json!({ "released": u8::from(left), "claims": [] }));
            } else if left {
                println!("released the turns of {session}");
            } else {
                println!("released nothing");
            }
        }
        Action::Release {
            projects, session, ..
        } => {
            let space = crate::cli::named(global);
            let dropped = if space.is_some() || !projects.is_empty() {
                let wanted = scopes(space, projects);
                mailbox.release(|claim| {
                    !wanted.iter().any(|(space, project)| {
                        claim.same_scope(space.as_deref(), project.as_deref())
                    })
                })?
            } else {
                match session_of(session) {
                    Some(session) => mailbox
                        .release(|claim| claim.session.as_deref() != Some(session.as_str()))?,
                    None => mailbox.release(|_| false)?,
                }
            };
            if global.json {
                println!(
                    "{}",
                    json!({ "released": dropped.len(), "claims": dropped })
                );
            } else if dropped.is_empty() {
                println!("released nothing");
            } else {
                for claim in &dropped {
                    println!("released {}", claim_text(claim, None));
                }
            }
        }
        Action::Test { project } => {
            let claims = mailbox.claims();
            if claims.is_empty() {
                return Err(
                    "no session has claimed the reader; run `p99 reader claim` in the session that should hear pings, then test again"
                        .to_owned(),
                );
            }
            let ping = Ping {
                space: crate::cli::named(global).unwrap_or_default().to_owned(),
                project: project.clone(),
                kind: "test".to_owned(),
                line: "P99 reader test ping".to_owned(),
                ..Ping::default()
            };
            let Some(to) = route(&claims, &ping).cloned() else {
                return Err(format!(
                    "no claim covers {}; name a claimed space with --space and its project with --project",
                    Claim {
                        space: (!ping.space.is_empty()).then(|| ping.space.clone()),
                        project: ping.project.clone(),
                        ..Claim::default()
                    }
                    .scope()
                ));
            };
            let ids = mailbox.post(&[&ping], p99::client::now())?;
            let id = ids.into_iter().next().unwrap_or_default();
            if global.json {
                let mut sent = json!(ping);
                sent["id"] = json!(id);
                println!("{}", json!({ "ping": sent, "to": to }));
            } else {
                println!("test ping {id} waits for {}", claim_text(&to, None));
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use p99::mailbox::Ledger;
    use p99::pings::{Me, thread};
    use p99::wire::Thread;
    use std::path::Path;

    const START: i64 = 1_796_000_000;

    fn marked(events: &[(&str, &str, &str, i64, Option<&str>)]) -> Thread {
        let events: Vec<_> = events
            .iter()
            .map(|(email, name, username, seconds, to)| {
                json!({
                    "actor": email, "actor_name": name, "kind": "mark",
                    "detail": {"from": null, "to": to}, "at": p99::card::iso(START + seconds),
                    "by": {"name": name, "username": username},
                })
            })
            .collect();
        serde_json::from_value(json!({
            "issue": {
                "id": 1, "key": "TSK-7", "kind": "task", "title": "Ship the budget import",
                "project": "Payroll", "created_at": p99::card::iso(START - 100),
                "updated_at": p99::card::iso(START - 100),
                "reporter": {"email": "ada@example.com", "name": "Ada Lovelace"},
            },
            "comments": [],
            "events": events,
        }))
        .unwrap()
    }

    #[test]
    fn mark_ping_reaches_the_hook_and_wait_exactly_once() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("p99-reader-mark-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let mailbox = Mailbox::at(root.clone());
        mailbox
            .set_claim(&Claim {
                session: Some("reader".to_owned()),
                space: Some("initech".to_owned()),
                ..Claim::default()
            })
            .unwrap();
        let me = Me {
            emails: vec!["ada@example.com".to_owned()],
            usernames: vec!["ada.lovelace".to_owned()],
        };
        let mut ledger = Ledger::new(START);
        ledger.settle(START);
        let grace = ("grace@example.com", "Grace Hopper", "grace.hopper");
        let mut hear = |events: &[(&str, &str, &str, i64, Option<&str>)], at: i64| {
            let pings = thread("initech", &mut ledger, &marked(events), &me, START + at);
            mailbox
                .post(&pings.iter().collect::<Vec<_>>(), START + at)
                .unwrap();
        };
        let check = (grace.0, grace.1, grace.2, 10, Some("check"));
        hear(&[check], 20);
        let mut heard = Vec::new();
        assert!(deliver(&mailbox, "reader", |p| heard.extend_from_slice(p)).unwrap());
        assert_eq!(
            heard.iter().map(|p| p.line.as_str()).collect::<Vec<_>>(),
            ["Grace Hopper set ✓ on TSK-7 (Ship the budget import)"]
        );
        assert!(
            !deliver(&mailbox, "reader", |_| ()).unwrap(),
            "the hook gets it once"
        );

        hear(&[check], 30);
        let cross = (grace.0, grace.1, grace.2, 40, Some("cross"));
        let own = ("ada@example.com", "Ada Lovelace", "ada.lovelace", 41, None);
        hear(&[check, cross, own], 50);
        assert_eq!(
            mailbox.waiting_count(),
            1,
            "the second change once, the person's own none"
        );
        wait(&mailbox, "reader", Some("initech"), &[], true).unwrap();
        assert_eq!(
            mailbox.waiting_count(),
            0,
            "wait delivered and acknowledged it"
        );
        assert!(
            mailbox.take("reader", None).unwrap().is_empty(),
            "never again"
        );
        let _ = std::fs::remove_dir_all(&root);
    }
}

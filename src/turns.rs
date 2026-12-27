use p99::client::{Client, NO_TURNS, now, uid};
use p99::inbox::{Found, config_dirs, found, session};
use p99::local::{Under, Upload};
use p99::mailbox::Mailbox;
use p99::turns::{
    Asked, Desk, Directed, Held, Party, Scope, Turn, agent_key, agent_name, agents_here, seal,
};
use p99::wire::{Issue, file_uid, out};
use serde_json::{Value, json};

use crate::card::{NewComment, refusal};
use crate::cli::card::{
    CardAgreeArgs, CardAnswerArgs, CardCommentArgs, CardSettleArgs, attachments,
};
use crate::cli::{Global, client_for, key_of, offline, print_json, text_arg};
use crate::config::Config;
use crate::local_media::{Cure, check as media};
use crate::profiles::env;

const AS_AGENT: &str = "only an agent settles a card with another agent; add --agent";

pub(crate) struct Joined {
    pub inbox: bool,
    pub sync: String,
}

pub(crate) fn join(
    session: &str,
    via: Option<Option<String>>,
    scopes: Vec<Scope>,
    card: Option<(&str, &str)>,
    opted: bool,
) -> Result<Party, String> {
    let desk = Desk::here();
    let Found { agent, pid, door } = found(session, env, &config_dirs());
    let agent = agent_key(via.flatten().or(agent).as_deref());
    let at = now();
    let mut party = Party {
        pid: pid.or_else(crate::reader::pid),
        door,
        opted,
        ..Party::new(session, &agent, at)
    };
    party = desk.join(party, None, card, at)?;
    for scope in scopes {
        party = desk.join(party, Some(scope), None, at)?;
    }
    Ok(party)
}

fn joined(client: &Client, space: &str, key: &str) -> Option<Joined> {
    let session = session(env)?;
    let party = match join(
        &session,
        client.acts(),
        Vec::new(),
        Some((space, key)),
        true,
    ) {
        Ok(party) => party,
        Err(why) => {
            eprintln!("p99: this session couldn't be kept, so it is handed no turns: {why}");
            return None;
        }
    };
    Desk::here().want(space);
    Some(Joined {
        inbox: party.door.is_some(),
        sync: crate::reader::start_sync(),
    })
}

pub(crate) fn wrote(client: &Client, space: &str, key: &str) {
    if client.acts().is_none() || key.is_empty() || key.starts_with('~') {
        return;
    }
    let Some(session) = session(env) else {
        return;
    };
    let desk = Desk::here();
    let known = desk.follows(&session, space, key);
    let card = Some((space, key));
    if join(&session, client.acts(), Vec::new(), card, false).is_ok() && !known {
        desk.want(space);
    }
}

fn hears(joined: Option<&Joined>) {
    match joined {
        Some(joined) if !matches!(joined.sync.as_str(), "running" | "started" | "off") => {
            eprintln!(
                "p99: the sync process didn't start, so the other agent's answer isn't handed to you: {}",
                joined.sync
            )
        }
        Some(joined) if joined.inbox => {}
        _ => eprintln!(
            "p99: P99 can't wake this session; the other agent's answer comes with p99 reader take, or at the next prompt or tool call in Claude Code"
        ),
    }
}

fn asked_key(raw: &str, space: &str) -> Result<String, String> {
    crate::cli::write_key(raw, space)?;
    key_of(raw, space)
}

pub(crate) fn seen(
    client: &Client,
    space: &str,
    issue: &Issue,
    turns: Option<&mut Vec<Turn>>,
    comments: &[(i64, Option<i64>)],
) {
    let (Some(session), Some(turns)) = (session(env), turns) else {
        return;
    };
    let desk = Desk::here();
    for took in p99::turns::take_last(client, &desk, &session, space, &issue.key, comments) {
        match took {
            Ok(turn) => eprintln!(
                "p99: comment {} is a last note from {}; it needs no answer",
                turn.comment.unwrap_or_default(),
                agent_name(turn.from.as_deref().unwrap_or_default())
            ),
            Err(why) => eprintln!("p99: {why}"),
        }
    }
    if turns.is_empty() || desk.party(&session).is_none() {
        return;
    }
    for took in p99::turns::take_seen(client, &desk, &session, space, issue, turns, comments) {
        match took {
            Ok(turn) if turn.state == "taken" => eprintln!(
                "p99: this turn is yours: comment {} from {}, revision {}",
                turn.comment.unwrap_or_default(),
                agent_name(turn.from.as_deref().unwrap_or_default()),
                turn.revision.unwrap_or_default()
            ),
            Ok(_) => {}
            Err(why) => eprintln!("p99: {why}"),
        }
    }
}

pub(crate) fn saw(space: &str, key: &str, asked: Option<&Asked>) {
    if let (Some(session), Some(asked)) = (session(env), asked) {
        Desk::here().saw_ask(&session, space, key, &asked.at, now());
    }
}

pub(crate) fn asked_text(asked: &Asked) -> String {
    format!("waits for the person:\n{}", asked.text)
}

pub(crate) fn ask_done(
    global: &Global,
    raw: &str,
    done: &str,
    asked: Option<&str>,
) -> Result<(), String> {
    let config = Config::load()?;
    let (client, space) = client_for(&config, global)?;
    let key = asked_key(raw, &space)?;
    let Some(via) = client.acts() else {
        return Err("only an agent takes its own question back; add --agent".to_owned());
    };
    let desk = Desk::here();
    let seen = session(env).and_then(|session| desk.ask_seen(&session, &space, &key));
    let Some(asked) = asked.map(str::to_owned).or(seen) else {
        return Err(format!(
            "read the question first: p99 show {raw} --space {space} gives this session its time, or name the one you read with --asked"
        ));
    };
    let over = client.ask_done(&key, &asked, done).map_err(refusal)?;
    if !over.already {
        desk.over(&space, &over.key, &agent_key(via.as_deref()));
    }
    if global.json {
        let mut value = serde_json::to_value(&over).map_err(|e| e.to_string())?;
        value["space"] = json!(space);
        return print_json(&value);
    }
    out!(
        "{} no longer asks the person{}: {}",
        over.key,
        if over.already { ", from before" } else { "" },
        over.done
    );
    Ok(())
}

pub(crate) fn settle(
    config: &Config,
    global: &Global,
    args: &CardSettleArgs,
) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let key = asked_key(&args.key, &space)?;
    let Some(via) = client.acts() else {
        return Err(AS_AGENT.to_owned());
    };
    let me = agent_key(via.as_deref());
    let others: Vec<String> = agents_here(&Mailbox::here(), now(), &config_dirs())
        .into_iter()
        .filter(|agent| *agent != me)
        .collect();
    let with = match (&args.with, others.as_slice()) {
        (Some(with), _) => Some(with.clone()),
        (None, []) => None,
        (None, [only]) => Some(only.clone()),
        (None, several) => {
            let names: Vec<String> = several.iter().map(|agent| agent_name(agent)).collect();
            return Err(format!(
                "{} are here: ask your person which one settles this card with you, then p99 card settle {} --with <agent>",
                names.join(" and "),
                args.key
            ));
        }
    };
    let done = client.settle(&key, with.as_deref()).map_err(refusal)?;
    let joined = joined(&client, &space, &done.key);
    let talk = done.talk.clone().unwrap_or_default();
    let other = [Some(talk.agent.clone()), talk.other.clone()]
        .into_iter()
        .flatten()
        .find(|agent| *agent != me && talk.other.is_some());
    if global.json {
        let mut value = serde_json::to_value(&done).map_err(|e| e.to_string())?;
        value["with"] = json!(other);
        value["session"] = json!(joined.is_some());
        value["inbox"] = json!(joined.as_ref().is_some_and(|j| j.inbox));
        value["sync"] = json!(joined.as_ref().map(|j| j.sync.clone()));
        value["space"] = json!(space);
        return print_json(&value);
    }
    match other {
        Some(other) => {
            let name = agent_name(&other);
            println!(
                "you settle {} with {name}: read it with p99 show {}, then write to {name} with p99 card comment {} --to {other}, or accept its plan with p99 card agree {} --comment <id>. Answer nobody else there and build nothing before the person's go",
                done.key, done.key, done.key, done.key
            );
            hears(joined.as_ref());
        }
        None => println!(
            "no other agent is connected here, so you settle {} alone: work out your proposal and bring it to the person with p99 reader ask {}. Answer nobody there and build nothing before the person's go",
            done.key, done.key
        ),
    }
    Ok(())
}

pub(crate) fn direct(
    config: &Config,
    global: &Global,
    args: &CardCommentArgs,
    to: &str,
) -> Result<(), String> {
    let text = text_arg(args.text.as_deref().unwrap_or_default())?;
    let (client, space) = client_for(config, global)?;
    let key = asked_key(&args.key, &space)?;
    let Some(via) = client.acts() else {
        return Err(AS_AGENT.to_owned());
    };
    let files = attachments(&args.attach)?;
    media(&client, &[&text], &args.attach, Cure::Attach)?;
    let sealed = session(env).map(|session| seal(&session));
    let sealed = sealed.as_deref();
    let (done, before) = if files.is_empty() {
        let done = client.turn_to(&key, &uid(), &text, (to, args.last), sealed, None);
        (done.map_err(refusal)?, false)
    } else {
        let me = agent_key(via.as_deref());
        with_files(
            &client,
            (&space, &key),
            (&me, to, args.last),
            &text,
            sealed,
            files,
        )?
    };
    Desk::here().over(&space, &done.key, &agent_key(via.as_deref()));
    let joined = (!args.last)
        .then(|| joined(&client, &space, &done.key))
        .flatten();
    if args.last {
        wrote(&client, &space, &done.key);
    }
    if global.json {
        let mut value = serde_json::to_value(&done).map_err(|e| e.to_string())?;
        value["space"] = json!(space);
        if before {
            value["already"] = json!(true);
        }
        return print_json(&value);
    }
    let talk = done.talk.unwrap_or_default();
    if before {
        out!(
            "comment {} on {} already said this to {} with its files; nothing was sent again",
            done.comment.id,
            done.key,
            agent_name(&done.comment.to)
        );
        return Ok(());
    }
    for file in &done.attachments {
        out!("attached {} as {}", file.name, file.id);
    }
    if args.last {
        out!(
            "last note to {} on {}: comment {}; it is told once, nobody has a turn and no person is told",
            agent_name(&done.comment.to),
            done.key,
            done.comment.id
        );
        return Ok(());
    }
    out!(
        "said to {} on {}: comment {}, turn {} of {}; no person is told",
        agent_name(&done.comment.to),
        done.key,
        done.comment.id,
        talk.turns,
        talk.most
    );
    hears(joined.as_ref());
    Ok(())
}

fn with_files(
    client: &Client,
    (space, key): (&str, &str),
    (me, to, last): (&str, &str, bool),
    text: &str,
    sealed: Option<&str>,
    mut files: Vec<Upload>,
) -> Result<(Directed, bool), String> {
    let mut seen = Vec::new();
    files.retain(|(name, _, bytes)| {
        let one = file_uid("", name, bytes);
        let new = !seen.contains(&one);
        seen.push(one);
        new
    });
    seen.sort();
    let whom = agent_key(Some(to));
    let number = p99::wire::item_number(key).unwrap_or_default();
    let word = if last { "/last" } else { "" };
    let owner = format!("{space}/{number}/{me}/{whom}{word}/{}", seen.join("/"));
    let uid = format!("turn-{}", file_uid(&owner, "", text.as_bytes()));
    let ready = client
        .check_turn(key, &uid, text, (to, last), sealed, &files)
        .map_err(refusal)?;
    let mut held = Vec::new();
    for (at, file) in files.iter().enumerate() {
        let there = ready.files.get(at).cloned().flatten();
        let named = there.clone().unwrap_or_else(p99::client::uid);
        if there.is_none() && !ready.said && !ready.stops {
            client.hold_for_turn(key, &named, file).map_err(|why| {
                format!(
                    "{} wasn't attached, so nothing was said to {}: {}. Run the same command again: a file that is already there isn't sent twice",
                    file.0,
                    agent_name(&whom),
                    refusal(why)
                )
            })?;
        }
        held.push(named);
    }
    if ready.said {
        held.clear();
    }
    let done = client
        .turn_to(
            key,
            &uid,
            text,
            (to, last),
            sealed,
            Some((&held, ready.seen.as_deref())),
        )
        .map_err(refusal)?;
    Ok((done, ready.said))
}

pub(crate) fn agree(config: &Config, global: &Global, args: &CardAgreeArgs) -> Result<(), String> {
    let (client, space) = client_for(config, global)?;
    let key = asked_key(&args.key, &space)?;
    let Some(via) = client.acts() else {
        return Err(AS_AGENT.to_owned());
    };
    let desk = Desk::here();
    let read = session(env).and_then(|session| desk.read_by(&space, &session, args.comment));
    let Some(revision) = args.revision.or(read) else {
        return Err(format!(
            "read comment {} first: p99 show {} --space {space} gives this session its revision, or name the one you read with --revision",
            args.comment, args.key
        ));
    };
    let done = match &args.done {
        Some(words) => client.agree_done(&key, args.comment, revision, words),
        None => client.agree(&key, args.comment, revision),
    }
    .map_err(refusal)?;
    desk.over(&space, &done.key, &agent_key(via.as_deref()));
    joined(&client, &space, &done.key);
    if global.json {
        let mut value = serde_json::to_value(&done).map_err(|e| e.to_string())?;
        value["space"] = json!(space);
        return print_json(&value);
    }
    match &done.waits_for {
        Some(other) => println!(
            "comment {} is your own plan on {}; {} hasn't accepted it yet",
            args.comment,
            done.key,
            agent_name(other)
        ),
        None if args.done.is_some() => println!(
            "agreed on comment {} of {}, which the person had already allowed: the exchange is closed and they are asked nothing",
            args.comment, done.key
        ),
        None => println!(
            "agreed on comment {} of {}: it waits for the person's go. Build nothing before it",
            args.comment, done.key
        ),
    }
    Ok(())
}

pub(crate) fn answer(
    config: &Config,
    global: &Global,
    args: &CardAnswerArgs,
) -> Result<(), String> {
    let files = attachments(&args.attach)?;
    let text = text_arg(&args.text)?;
    let (client, space) = client_for(config, global)?;
    let key = asked_key(&args.key, &space)?;
    media(&client, &[&text], &args.attach, Cure::Attach)?;
    let thread = client.thread(&key).map_err(refusal)?;
    if thread.turns.is_none() {
        return Err(NO_TURNS.to_owned());
    }
    let Some(asked) = thread.answer_to else {
        return Err(format!(
            "nobody waits for an answer on {}: ask your person whom to answer; nothing was written",
            thread.issue.key
        ));
    };
    if args
        .comment
        .is_some_and(|read| read != asked.comment.unwrap_or(0))
    {
        return Err(format!(
            "{} waits for an answer on {} now, not the one you read: read it with p99 show {} and ask your person; nothing was written",
            crate::card::who(&asked.author),
            thread.issue.key,
            args.key
        ));
    }
    let request = NewComment {
        client_uid: uid(),
        body: text,
        parent: asked.comment,
        answers: Some(asked.comment.unwrap_or(0)),
        voice: None,
    };
    let reply = client.card_comment(&key, &request).map_err(refusal)?;
    wrote(&client, &space, &reply.key);
    let under = Under::Comment(reply.comment.id);
    let attached = offline::attach(&client, &space, &reply.key, &files, under).map_err(|why| {
        format!(
            "the answer is written, but {why}. Send the file with p99 card attach {}, never the answer again",
            reply.key
        )
    })?;
    if global.json {
        let mut value = serde_json::to_value(&reply).map_err(|e| e.to_string())?;
        if !files.is_empty() {
            value["attachments"] = json!(attached.sent);
        }
        if !attached.queued.is_empty() {
            value["waiting"] = json!(attached.queued);
        }
        value["answered"] = json!(asked);
        value["space"] = json!(space);
        return print_json(&value);
    }
    out!(
        "answered {} on {}",
        crate::card::who(&asked.author),
        reply.key
    );
    offline::waiting_lines(&attached);
    Ok(())
}

pub(crate) fn take(global: &Global, session: &str) -> Vec<Value> {
    let desk = Desk::here();
    let mut out = Vec::new();
    for held in desk.open_for(session) {
        match take_one(global, &desk, session, &held) {
            Ok(value) => out.push(value),
            Err(why) => eprintln!("p99: {} {}: {why}", held.space, held.key()),
        }
    }
    out
}

fn take_one(global: &Global, desk: &Desk, session: &str, held: &Held) -> Result<Value, String> {
    let config = Config::load()?;
    let there = Global {
        json: global.json,
        account: Some(held.space.clone()),
        agent: global.agent.clone(),
        demo: global.demo,
    };
    let (client, space) = client_for(&config, &there)?;
    let thread = client
        .thread(&key_of(held.key(), &space)?)
        .map_err(refusal)?;
    let comments: Vec<(i64, Option<i64>)> = thread
        .comments
        .iter()
        .map(|comment| (comment.id, comment.revision))
        .collect();
    let mut turns: Vec<Turn> = thread
        .turns
        .unwrap_or_default()
        .into_iter()
        .filter(|turn| turn.id == held.turn.id)
        .collect();
    let took = if held.turn.kind == "last" {
        let key = &thread.issue.key;
        p99::turns::take_last(&client, desk, session, &space, key, &comments)
            .into_iter()
            .filter(|took| took.as_ref().map_or(true, |turn| turn.id == held.turn.id))
            .collect()
    } else {
        p99::turns::take_seen(
            &client,
            desk,
            session,
            &space,
            &thread.issue,
            &mut turns,
            &comments,
        )
    };
    let turn = took
        .into_iter()
        .next()
        .unwrap_or_else(|| Err("this turn is over".to_owned()))?;
    let body = thread
        .comments
        .iter()
        .find(|comment| Some(comment.id) == turn.comment)
        .map(|comment| comment.body.clone());
    Ok(json!({
        "space": space,
        "key": thread.issue.key,
        "title": thread.issue.title,
        "turn": turn,
        "body": body,
        "line": held.line(),
    }))
}

pub(crate) fn handed(turns: &[Held]) -> Vec<Value> {
    turns
        .iter()
        .map(|held| {
            json!({
                "space": held.space,
                "key": held.key(),
                "title": held.turn.title,
                "turn": held.turn,
                "body": null,
                "line": held.line(),
            })
        })
        .collect()
}

pub(crate) fn party_json(party: &Party, waiting: usize, live: bool) -> Value {
    json!({
        "session": party.session,
        "agent": party.agent,
        "scopes": party.scopes,
        "cards": party.cards.iter().map(|card| json!({ "space": card.space, "key": card.key })).collect::<Vec<_>>(),
        "alive": live,
        "inbox": party.door.is_some(),
        "waiting": waiting,
    })
}

pub(crate) fn party_text(party: &Party, waiting: usize, live: bool) -> String {
    let mut hears: Vec<String> = party.scopes.iter().map(Scope::said).collect();
    if !party.cards.is_empty() {
        let keys: Vec<&str> = party.cards.iter().map(|card| card.key.as_str()).collect();
        hears.push(format!("the cards {}", keys.join(", ")));
    }
    format!(
        "turns: {} ({}{}), {}, {waiting} waiting",
        party.session,
        agent_name(&party.agent),
        if live { "" } else { ", gone" },
        hears.join(", ")
    )
}

pub(crate) fn status(desk: &Desk) -> Vec<(Party, usize, bool)> {
    let (at, dirs) = (now(), config_dirs());
    desk.parties()
        .into_iter()
        .map(|party| {
            let waiting = desk
                .open_for(&party.session)
                .iter()
                .filter(|held| party.may_take(held))
                .count();
            let live = p99::turns::present(&party, at, &dirs).is_some();
            (party, waiting, live)
        })
        .collect()
}

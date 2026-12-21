use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::cli::{Global, client_for, print_json, when};
use crate::client::{encode, query};
use crate::config::Config;
use crate::wire::out;

const EVENTS: [&str; 4] = ["new", "comment", "status", "shipped"];

#[derive(Debug, clap::Args)]
pub struct HooksArgs {
    #[arg(long, value_name = "name", help = "only this project's hooks")]
    pub project: Option<String>,
    #[command(subcommand)]
    pub action: Option<HooksAction>,
}

#[derive(Debug, clap::Subcommand)]
pub enum HooksAction {
    #[command(
        about = "post a project's events to a Slack or Discord incoming webhook; setting a service again replaces its URL"
    )]
    Set(SetArgs),
    #[command(about = "stop posting a project's events, to both services or to one")]
    Remove(RemoveArgs),
    #[command(about = "post one test message to each of a project's hooks")]
    Test {
        #[arg(help = "the project")]
        project: String,
    },
}

#[derive(Debug, clap::Args)]
#[command(group(clap::ArgGroup::new("url").required(true).args(["slack", "discord", "url_ref"])))]
pub struct SetArgs {
    #[arg(help = "the project whose cards it posts")]
    pub project: String,
    #[arg(
        long,
        value_name = "url",
        help = "a Slack incoming webhook, https://hooks.slack.com/services/…"
    )]
    pub slack: Option<String>,
    #[arg(
        long,
        value_name = "url",
        help = "a Discord webhook, https://discord.com/api/webhooks/…"
    )]
    pub discord: Option<String>,
    #[arg(
        long,
        value_name = "ref",
        help = "read the webhook URL from an environment variable (env:NAME), a file only you can read (file:PATH) or a command (command:WORDS), so it never sits in the shell's history"
    )]
    pub url_ref: Option<String>,
    #[arg(
        long,
        value_name = "events",
        value_delimiter = ',',
        value_parser = EVENTS,
        help = "what to post: new, comment, status, shipped; all four for a new hook, unchanged when left out"
    )]
    pub on: Vec<String>,
}

#[derive(Debug, clap::Args)]
pub struct RemoveArgs {
    #[arg(help = "the project")]
    pub project: String,
    #[arg(long, conflicts_with = "discord", help = "only the Slack hook")]
    pub slack: bool,
    #[arg(long, help = "only the Discord hook")]
    pub discord: bool,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Hook {
    #[serde(default)]
    pub project: Option<String>,
    pub service: String,
    pub hint: String,
    #[serde(default)]
    pub events: Vec<String>,
    #[serde(default)]
    pub created_at: String,
    #[serde(default)]
    pub updated_at: String,
    #[serde(default)]
    pub last_status: Option<String>,
    #[serde(default)]
    pub last_at: Option<String>,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct Sent {
    pub service: String,
    pub hint: String,
    pub ok: bool,
    pub status: String,
}

#[derive(Deserialize)]
struct HookList {
    hooks: Vec<Hook>,
}

#[derive(Deserialize)]
struct SentList {
    results: Vec<Sent>,
}

pub fn run(config: &Config, global: &Global, args: &HooksArgs) -> Result<(), String> {
    match &args.action {
        None => list(config, global, args.project.as_deref()),
        Some(HooksAction::Set(a)) => set(config, global, a),
        Some(HooksAction::Remove(a)) => remove(config, global, a),
        Some(HooksAction::Test { project }) => test(config, global, project),
    }
}

fn resolve(reference: &str) -> Result<String, String> {
    if let Some(name) = reference.strip_prefix("env:") {
        return std::env::var(name)
            .ok()
            .map(|v| v.trim().to_owned())
            .filter(|v| !v.is_empty())
            .ok_or_else(|| format!("the environment variable {name} is empty or not set"));
    }
    if crate::vault::is_reference(reference)
        || reference.starts_with("file:")
        || reference.starts_with("command:")
    {
        return crate::vault::resolve_ref(reference);
    }
    Err(format!(
        "{reference}: --url-ref takes env:NAME, file:PATH or command:WORDS"
    ))
}

fn line(hook: &Hook) -> String {
    let last = match (&hook.last_status, &hook.last_at) {
        (Some(status), Some(at)) => format!("{status} {}", when(at)),
        _ => "never sent".to_owned(),
    };
    format!(
        "{}  {}  ...{}  {}  last: {last}",
        hook.project.as_deref().unwrap_or("-"),
        hook.service,
        hook.hint,
        hook.events.join(","),
    )
}

fn list(config: &Config, global: &Global, project: Option<&str>) -> Result<(), String> {
    let (client, _) = client_for(config, global)?;
    let mut found: HookList = client.json("GET", "/v1/hooks", None)?;
    if let Some(project) = project.map(str::trim) {
        found.hooks.retain(|h| {
            h.project
                .as_deref()
                .is_some_and(|p| p.eq_ignore_ascii_case(project))
        });
    }
    if global.json {
        return print_json(&json!({"hooks": found.hooks}));
    }
    if found.hooks.is_empty() {
        println!("no hooks yet; p99 hooks set <project> --slack <url> or --discord <url>");
    }
    for hook in &found.hooks {
        out!("{}", line(hook));
    }
    Ok(())
}

fn set(config: &Config, global: &Global, args: &SetArgs) -> Result<(), String> {
    let project = crate::card::project(&args.project)?;
    let (service, url) = match (&args.slack, &args.discord, &args.url_ref) {
        (Some(url), _, _) => (Some("slack"), url.trim().to_owned()),
        (_, Some(url), _) => (Some("discord"), url.trim().to_owned()),
        (_, _, Some(reference)) => (None, resolve(reference)?),
        _ => return Err("give --slack, --discord or --url-ref".to_owned()),
    };
    let mut body = json!({"url": url, "service": service});
    if !args.on.is_empty() {
        body["events"] = Value::from(args.on.clone());
    }
    let (client, _) = client_for(config, global)?;
    let pq = format!("/v1/hooks/{}", encode(&project));
    let hook: Hook = client.json("PUT", &pq, Some(body))?;
    if global.json {
        return print_json(&hook);
    }
    out!(
        "{} posts {} on {} to ...{}",
        hook.service,
        hook.events.join(", "),
        hook.project.as_deref().unwrap_or(&project),
        hook.hint
    );
    Ok(())
}

fn remove(config: &Config, global: &Global, args: &RemoveArgs) -> Result<(), String> {
    let project = crate::card::project(&args.project)?;
    let service = if args.slack {
        Some("slack")
    } else if args.discord {
        Some("discord")
    } else {
        None
    };
    let (client, _) = client_for(config, global)?;
    let pq = format!(
        "/v1/hooks/{}{}",
        encode(&project),
        query(&[("service", service.map(str::to_owned))])
    );
    client.delete(&pq)?;
    if global.json {
        return print_json(&json!({"removed": {"project": project, "service": service}}));
    }
    match service {
        Some(s) => out!("removed the {s} hook of {project}"),
        None => out!("removed the hooks of {project}"),
    }
    Ok(())
}

fn test(config: &Config, global: &Global, project: &str) -> Result<(), String> {
    let project = crate::card::project(project)?;
    let (client, _) = client_for(config, global)?;
    let pq = format!("/v1/hooks/{}/test", encode(&project));
    let sent: SentList = client.json("POST", &pq, None)?;
    if global.json {
        print_json(&json!({"results": sent.results}))?;
    } else {
        for s in &sent.results {
            let said = if s.ok {
                "posted".to_owned()
            } else {
                format!("failed ({})", s.status)
            };
            out!("{} ...{}  {said}", s.service, s.hint);
        }
    }
    if sent.results.iter().all(|s| s.ok) {
        Ok(())
    } else {
        Err(format!("a hook of {project} did not take the test message"))
    }
}

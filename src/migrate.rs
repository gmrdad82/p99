use std::collections::BTreeMap;

use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::bundle::{self, GATED};
use crate::cli::Global;
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config};

#[derive(Debug, clap::Args)]
pub struct MigrateArgs {
    #[arg(
        long,
        required = true,
        help = "print, read-only, what this version's data-changing migrations would do on the space, ending with the hash `p99 deploy --accept-plan` takes"
    )]
    pub plan: bool,
}

pub const FLOOR: &str = "0024";

const Q_HELD: &str = "SELECT EXISTS (SELECT 1 FROM items) + EXISTS (SELECT 1 FROM codes) AS held";

const Q_USERNAMES: &str = "SELECT email, username FROM people";

const Q_AGENTS: &str = "SELECT lower(trim(email)) AS email, max(name) AS name, sum(n) AS actions FROM (SELECT reporter_email AS email, reporter_name AS name, count(*) AS n FROM items WHERE reporter_agent = 1 GROUP BY reporter_email UNION ALL SELECT author_email, author_name, count(*) FROM comments WHERE author_agent = 1 GROUP BY author_email UNION ALL SELECT actor_email, NULL, count(*) FROM events WHERE actor_agent = 1 AND actor_email IS NOT NULL GROUP BY actor_email) GROUP BY lower(trim(email)) ORDER BY 1";

const Q_KINDS: &str =
    "SELECT kind, count(*) AS items, sum(open) AS open FROM items GROUP BY kind ORDER BY kind";

const Q_HOSTS: &str = "SELECT host, CASE WHEN json_valid(config_json) THEN json_extract(config_json, '$.above') END AS above, CASE WHEN json_valid(config_json) THEN json_extract(config_json, '$.off') END AS off FROM hosts ORDER BY host";

const Q_SITES: &str = "SELECT h.host, p.name AS project, (SELECT count(*) FROM items i WHERE i.host = h.host) AS cards, (SELECT count(*) FROM items i WHERE i.host = h.host AND i.project_id IS NULL) AS joining FROM hosts h LEFT JOIN projects p ON p.id = h.project_id ORDER BY h.host";

const Q_SITE_HOOKS: &str = "SELECT k.host, k.service, h.project_id, p.name AS project FROM hooks k LEFT JOIN hosts h ON h.host = k.host LEFT JOIN projects p ON p.id = h.project_id ORDER BY k.updated_at DESC, k.host";

const Q_SITE_GITHUB: &str = "SELECT g.host, g.repo, h.project_id, p.name AS project FROM github g LEFT JOIN hosts h ON h.host = g.host LEFT JOIN projects p ON p.id = h.project_id ORDER BY g.updated_at DESC, g.host";

const Q_DELIVERIES: &str = "SELECT count(*) AS n FROM github_deliveries";

const SITES_GATE: &str = "0047";

pub fn run(_args: &MigrateArgs, global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    let (name, account) = config.account(global.account.as_deref())?;
    let cf = Cloudflare::new(&crate::config::token(account)?);
    let applied = crate::setup::applied(&cf, &account.account_id, &account.database_id)?;
    let fresh = floor(&cf, account, &applied)?;
    let plan = plan(&cf, account, &applied, fresh)?;
    let hash = hash(&plan);
    if global.json {
        p99::wire::print_json(&json!({
            "account": name,
            "hash": hash,
            "plan": plan,
        }))?;
    } else {
        print!("{}", render(name, &plan, &hash));
    }
    Ok(())
}

pub fn gated_pending(applied: &[String]) -> Vec<String> {
    GATED
        .iter()
        .filter(|prefix| !applied.iter().any(|a| numbered(a, prefix)))
        .map(|prefix| {
            bundle::MIGRATIONS
                .iter()
                .find(|(name, _)| numbered(name, prefix))
                .map_or_else(|| (*prefix).to_owned(), |(name, _)| (*name).to_owned())
        })
        .collect()
}

fn numbered(name: &str, prefix: &str) -> bool {
    name.strip_prefix(prefix)
        .is_some_and(|rest| rest.starts_with('_'))
}

pub fn floor(cf: &Cloudflare, account: &Account, applied: &[String]) -> Result<bool, String> {
    if applied.is_empty() {
        return Ok(true);
    }
    if applied.iter().any(|a| numbered(a, FLOOR)) {
        return Ok(false);
    }
    let held = select(cf, account, Q_HELD)?
        .first()
        .is_none_or(|row| count(row, "held") > 0);
    if held {
        return Err(below_floor());
    }
    Ok(true)
}

pub fn below_floor() -> String {
    format!(
        "this space is older than migration {FLOOR}, and this P99 no longer carries the plans for the steps before it: deploy it with P99 4.0.13 or earlier first, then run p99 deploy again"
    )
}

pub fn gate(
    cf: &Cloudflare,
    account: &Account,
    applied: &[String],
    accept: Option<&str>,
) -> Result<Option<String>, String> {
    let fresh = floor(cf, account, applied)?;
    let pending = gated_pending(applied);
    if fresh || pending.is_empty() {
        return Ok(None);
    }
    let Some(given) = accept.map(crate::config::host_key) else {
        return Err(format!(
            "{} change this space's data: read `p99 migrate --plan`, answer its decisions, then run again with --accept-plan <hash>",
            pending.join(", ")
        ));
    };
    if given.len() != 64 || !given.chars().all(|c| c.is_ascii_hexdigit()) {
        return Err(
            "--accept-plan takes the 64-character hash `p99 migrate --plan` ends with".into(),
        );
    }
    let now = hash(&plan(cf, account, applied, false)?);
    if given != now {
        return Err(
            "the plan changed since that hash was taken (the database moved on): read `p99 migrate --plan` again and run with its new hash"
                .into(),
        );
    }
    Ok(Some(now))
}

pub fn hash(plan: &Value) -> String {
    let mut text = String::new();
    canonical(plan, &mut text);
    p99::sign::hex(&Sha256::digest(text.as_bytes()))
}

fn canonical(value: &Value, out: &mut String) {
    match value {
        Value::Object(map) => {
            out.push('{');
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort();
            for (i, key) in keys.into_iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&Value::String(key.clone()).to_string());
                out.push(':');
                canonical(&map[key], out);
            }
            out.push('}');
        }
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                canonical(item, out);
            }
            out.push(']');
        }
        other => out.push_str(&other.to_string()),
    }
}

fn select(cf: &Cloudflare, account: &Account, sql: &str) -> Result<Vec<Value>, String> {
    reads(sql)?;
    Ok(cf.query(&account.account_id, &account.database_id, sql, &[])?)
}

fn select_kept(
    cf: &Cloudflare,
    account: &Account,
    sql: &str,
    table: &str,
) -> Result<Vec<Value>, String> {
    match select(cf, account, sql) {
        Err(why) if why.contains(&format!("no such table: {table}")) => Ok(Vec::new()),
        other => other,
    }
}

fn reads(sql: &str) -> Result<(), String> {
    if !sql.starts_with("SELECT ") || sql.contains(';') {
        return Err("the plan only reads, one SELECT at a time".into());
    }
    Ok(())
}

fn text(row: &Value, key: &str) -> String {
    row[key].as_str().unwrap_or_default().to_owned()
}

fn count(row: &Value, key: &str) -> i64 {
    row[key]
        .as_i64()
        .or_else(|| row[key].as_f64().map(|f| f as i64))
        .unwrap_or(0)
}

fn many(n: i64, one: &str) -> String {
    format!("{n} {one}{}", if n == 1 { "" } else { "s" })
}

fn person(name: &str, email: &str) -> String {
    if name.trim().is_empty() {
        email.to_owned()
    } else {
        format!("{} <{email}>", name.trim())
    }
}

pub fn plan(
    cf: &Cloudflare,
    account: &Account,
    applied: &[String],
    fresh: bool,
) -> Result<Value, String> {
    let pending = gated_pending(applied);
    let mut plan = json!({
        "account_id": account.account_id,
        "database_id": account.database_id,
        "pending": pending,
    });
    if fresh || pending.is_empty() {
        plan["decisions"] = json!([]);
        return Ok(plan);
    }
    let mut decisions: Vec<String> = Vec::new();
    let mut usernames: BTreeMap<String, String> = BTreeMap::new();
    for row in select(cf, account, Q_USERNAMES)? {
        usernames.insert(text(&row, "email"), text(&row, "username"));
    }

    let mut agents = Vec::new();
    for row in select(cf, account, Q_AGENTS)? {
        let email = text(&row, "email");
        let shown = usernames.get(&email).map(|u| agent_shown(u));
        if shown.is_none() {
            decisions.push(format!(
                "{} acts through agents but has no code and no assigned cards, so 0012 gives them no username: mint them a code, or accept that their agent actions show without one",
                person(&text(&row, "name"), &email)
            ));
        }
        agents.push(json!({
            "email": email,
            "name": text(&row, "name"),
            "actions": count(&row, "actions"),
            "shown": shown,
        }));
    }
    plan["agents"] = Value::Array(agents);

    let mut kinds = Vec::new();
    for row in select(cf, account, Q_KINDS)? {
        let kind = text(&row, "kind");
        let prefix = crate::wire::prefix_of(&kind);
        if prefix.is_none() {
            decisions.push(format!(
                "{} cards have the kind {kind}, which is not one of {}: change their kind first",
                count(&row, "items"),
                crate::wire::KINDS.join(", ")
            ));
        }
        kinds.push(json!({
            "kind": kind,
            "prefix": prefix,
            "items": count(&row, "items"),
            "open": count(&row, "open"),
        }));
    }
    plan["kinds"] = Value::Array(kinds);

    let mut hosts = Vec::new();
    for row in select_kept(cf, account, Q_HOSTS, "hosts")? {
        let off: Vec<Value> = row["off"]
            .as_str()
            .and_then(|s| serde_json::from_str::<Value>(s).ok())
            .and_then(|v| v.as_array().cloned())
            .unwrap_or_default();
        hosts.push(json!({
            "host": text(&row, "host"),
            "above": row["above"].as_str(),
            "off": off,
        }));
    }
    plan["hosts"] = Value::Array(hosts);
    if pending.iter().any(|p| numbered(p, SITES_GATE)) {
        plan["sites"] = sites(cf, account, &mut decisions)?;
    }
    plan["url"] = json!(account.url);
    plan["decisions"] = json!(decisions);
    Ok(plan)
}

fn render(account: &str, plan: &Value, hash: &str) -> String {
    let mut out = String::new();
    let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
    let pending: Vec<String> = list(&plan["pending"])
        .iter()
        .filter_map(|v| v.as_str().map(str::to_owned))
        .collect();
    out.push_str(&format!("Migration plan for the space {account}\n"));
    if pending.is_empty() || plan.get("kinds").is_none() {
        out.push_str("  nothing to migrate: the database is new or already past every gated migration; deploy needs no --accept-plan\n");
        out.push_str(&format!("\nPlan hash: {hash}\n"));
        return out;
    }
    out.push_str(&format!("  pending: {}\n", pending.join(", ")));
    let agents = list(&plan["agents"]);
    out.push_str("\nAgents act as their person\n");
    if agents.is_empty() {
        out.push_str("  no agent actions\n");
    }
    for row in agents {
        out.push_str(&format!(
            "  {}: {}, shown as {}\n",
            person(&text(&row, "name"), &text(&row, "email")),
            many(count(&row, "actions"), "action"),
            row["shown"].as_str().unwrap_or("(no username)")
        ));
    }

    out.push_str("\nKinds and keys\n");
    let kinds: Vec<String> = list(&plan["kinds"])
        .iter()
        .map(|row| {
            format!(
                "{} {} ({} open)",
                row["prefix"]
                    .as_str()
                    .map_or_else(|| text(row, "kind"), |p| format!("{p}-")),
                count(row, "items"),
                count(row, "open")
            )
        })
        .collect();
    out.push_str(&format!(
        "  {}\n",
        if kinds.is_empty() {
            "no cards".to_owned()
        } else {
            kinds.join(", ")
        }
    ));

    out.push_str("\nHosts (their settings carry over)\n");
    for row in list(&plan["hosts"]) {
        let mut said = Vec::new();
        if let Some(above) = row["above"].as_str() {
            said.push(format!("above {above}"));
        }
        let off = list(&row["off"]);
        if !off.is_empty() {
            said.push(format!("off on {}", many(off.len() as i64, "path")));
        }
        if said.is_empty() {
            said.push("no settings to carry".to_owned());
        }
        out.push_str(&format!("  {}: {}\n", text(&row, "host"), said.join(", ")));
    }
    if let Some(url) = plan["url"].as_str() {
        out.push_str(&format!("  the CLI's url {url} stays\n"));
    }
    if plan["sites"].is_object() {
        render_sites(&plan["sites"], &mut out);
    }

    out.push_str("\nDecisions\n");
    let decisions = list(&plan["decisions"]);
    if decisions.is_empty() {
        out.push_str("  none: nothing here needs an answer\n");
    }
    for d in decisions {
        out.push_str(&format!("  - {}\n", d.as_str().unwrap_or_default()));
    }
    out.push_str(&format!(
        "\nPlan hash: {hash}\nOnce the decisions are answered: p99 deploy --accept-plan {hash}\n"
    ));
    out
}

fn sites(cf: &Cloudflare, account: &Account, decisions: &mut Vec<String>) -> Result<Value, String> {
    let mut hosts = Vec::new();
    for row in select_kept(cf, account, Q_SITES, "hosts")? {
        let project = row["project"].as_str().map(str::to_owned);
        if project.is_none() && count(&row, "cards") > 0 {
            decisions.push(format!(
                "{} has no project, so its {} stay without one: accept it, or move them with p99 edit --project after the deploy",
                text(&row, "host"),
                many(count(&row, "cards"), "card")
            ));
        }
        hosts.push(json!({
            "host": text(&row, "host"),
            "project": project,
            "cards": count(&row, "cards"),
            "joining": if project.is_some() { count(&row, "joining") } else { 0 },
        }));
    }
    let mut hooks = Vec::new();
    let mut hooked: Vec<(i64, String)> = Vec::new();
    for row in select_kept(cf, account, Q_SITE_HOOKS, "hooks")? {
        let (host, service) = (text(&row, "host"), text(&row, "service"));
        let project = row["project"].as_str().map(str::to_owned);
        let stays = match (&project, row["project_id"].as_i64()) {
            (Some(name), Some(id)) if hooked.contains(&(id, service.clone())) => Some(format!(
                "{name} already takes the {service} hook of another site"
            )),
            (Some(_), Some(id)) => {
                hooked.push((id, service.clone()));
                None
            }
            _ => Some("its site has no project".to_owned()),
        };
        if let Some(why) = &stays {
            decisions.push(format!(
                "the {service} hook of {host} stays behind ({why}) and stops posting: accept it, or set it again with p99 hooks set <project> after the deploy"
            ));
        }
        hooks.push(json!({
            "host": host,
            "service": service,
            "project": project,
            "moves": stays.is_none(),
            "why": stays,
        }));
    }
    let mut github = Vec::new();
    let mut linked: Vec<i64> = Vec::new();
    let mut repos: Vec<String> = Vec::new();
    for row in select_kept(cf, account, Q_SITE_GITHUB, "github")? {
        let (host, repo) = (text(&row, "host"), text(&row, "repo"));
        let project = row["project"].as_str().map(str::to_owned);
        let stays = match (&project, row["project_id"].as_i64()) {
            (Some(name), Some(id)) if linked.contains(&id) => {
                Some(format!("{name} is already linked to another repository"))
            }
            (Some(_), Some(_)) if repos.contains(&repo.to_lowercase()) => {
                Some(format!("{repo} is already linked to another project"))
            }
            (Some(_), Some(id)) => {
                linked.push(id);
                repos.push(repo.to_lowercase());
                None
            }
            _ => Some("its site has no project".to_owned()),
        };
        if let Some(why) = &stays {
            decisions.push(format!(
                "the GitHub link of {host} to {repo} stays behind ({why}): accept it, or link it again with p99 github set <project> after the deploy"
            ));
        }
        github.push(json!({
            "host": host,
            "repo": repo,
            "project": project,
            "moves": stays.is_none(),
            "why": stays,
        }));
    }
    let deliveries = select_kept(cf, account, Q_DELIVERIES, "github_deliveries")?
        .first()
        .map_or(0, |row| count(row, "n"));
    Ok(json!({
        "hosts": hosts,
        "hooks": hooks,
        "github": github,
        "deliveries": deliveries,
    }))
}

fn render_sites(sites: &Value, out: &mut String) {
    let list = |v: &Value| v.as_array().cloned().unwrap_or_default();
    out.push_str("\nCards join their site's project (0047)\n");
    let hosts = list(&sites["hosts"]);
    if hosts.is_empty() {
        out.push_str("  no sites\n");
    }
    for row in hosts {
        let host = text(&row, "host");
        let cards = many(count(&row, "cards"), "card");
        match row["project"].as_str() {
            Some(project) => out.push_str(&format!(
                "  {host} -> {project}: {cards}, {} joining it\n",
                count(&row, "joining")
            )),
            None => out.push_str(&format!(
                "  {host}: no project; its {cards} stay without one\n"
            )),
        }
    }
    for row in list(&sites["hooks"]) {
        let (host, service) = (text(&row, "host"), text(&row, "service"));
        match (row["moves"].as_bool(), row["project"].as_str()) {
            (Some(true), Some(project)) => out.push_str(&format!(
                "  hook: the {service} hook of {host} moves to {project}\n"
            )),
            _ => out.push_str(&format!(
                "  hook: the {service} hook of {host} stays behind: {}\n",
                text(&row, "why")
            )),
        }
    }
    for row in list(&sites["github"]) {
        let (host, repo) = (text(&row, "host"), text(&row, "repo"));
        match (row["moves"].as_bool(), row["project"].as_str()) {
            (Some(true), Some(project)) => {
                out.push_str(&format!("  GitHub: {repo} of {host} moves to {project}\n"))
            }
            _ => out.push_str(&format!(
                "  GitHub: {repo} of {host} stays behind: {}\n",
                text(&row, "why")
            )),
        }
    }
    let n = count(sites, "deliveries");
    out.push_str(&format!(
        "  {n} GitHub deliver{} carried over\n",
        if n == 1 { "y" } else { "ies" }
    ));
}

fn agent_shown(username: &str) -> String {
    format!("@{username} {}", p99::agents::known(None).said)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::BTreeSet;

    #[test]
    fn an_agent_in_the_plan_shows_with_the_robot_never_an_asterisk() {
        assert_eq!(agent_shown("ada.lovelace"), "@ada.lovelace ✻");
        assert!(!agent_shown("ada.lovelace").contains('*'));
    }

    #[test]
    fn the_hash_is_the_sha256_of_sorted_compact_json() {
        let a = json!({"b": [1, {"y": "é", "x": null}], "a": true});
        let mut text = String::new();
        canonical(&a, &mut text);
        assert_eq!(text, r#"{"a":true,"b":[1,{"x":null,"y":"é"}]}"#);
        assert_eq!(hash(&a).len(), 64);
        assert_ne!(hash(&a), hash(&json!({"a": false, "b": []})));
    }

    #[test]
    fn a_migration_that_changes_data_waits_for_a_plan() {
        for (name, sql) in bundle::MIGRATIONS {
            if GATED.contains(&&name[..4]) || name.starts_with("0021_") || name.starts_with("0022_")
            {
                continue;
            }
            let made = made_here(sql);
            let mut in_trigger = false;
            for line in sql.lines() {
                let line = line.trim().to_ascii_uppercase();
                if line.starts_with("CREATE TRIGGER ") {
                    in_trigger = !line.ends_with("END;");
                    continue;
                }
                if in_trigger {
                    in_trigger = !line.ends_with("END;");
                    continue;
                }
                let schema = line.starts_with("DROP INDEX ")
                    || line.starts_with("DROP TRIGGER ")
                    || (line.starts_with("ALTER TABLE ") && line.contains(" DROP COLUMN "));
                let derived = line.starts_with("INSERT INTO ")
                    && (line.ends_with("DO NOTHING;")
                        || made.iter().any(|t| {
                            line[12..].starts_with(t.as_str())
                                && line[12 + t.len()..].starts_with([' ', '('])
                        }));
                if schema || derived {
                    continue;
                }
                let writes = ["UPDATE ", "DELETE ", "INSERT ", "REPLACE ", "DROP "]
                    .iter()
                    .any(|word| line.starts_with(word));
                assert!(
                    !writes && !line.contains(" DROP "),
                    "{name} changes data, so its number belongs in GATED: {line}"
                );
            }
        }
    }

    fn made_here(sql: &str) -> Vec<String> {
        sql.lines()
            .filter_map(|line| {
                let line = line.trim().to_ascii_uppercase();
                let rest = line
                    .strip_prefix("CREATE TABLE ")
                    .or_else(|| line.strip_prefix("CREATE VIRTUAL TABLE "))?;
                Some(rest.split([' ', '(']).next()?.to_owned())
            })
            .collect()
    }

    #[test]
    fn a_migration_may_fill_what_it_creates_without_a_plan() {
        assert_eq!(
            made_here(
                "CREATE TABLE open_counts (\n  n INTEGER\n);\nCREATE VIRTUAL TABLE items_find USING fts5(x);"
            ),
            vec!["OPEN_COUNTS".to_owned(), "ITEMS_FIND".to_owned()]
        );
        for (name, _) in bundle::MIGRATIONS {
            if name.starts_with("0044_") || name.starts_with("0045_") {
                assert!(
                    !GATED.contains(&&name[..4]),
                    "{name} only adds and fills what it adds"
                );
            }
        }
    }

    #[test]
    fn gated_migrations_are_known_by_their_number() {
        let names: Vec<String> = bundle::MIGRATIONS
            .iter()
            .map(|(n, _)| (*n).to_owned())
            .collect();
        let numbers: BTreeSet<&str> = names.iter().map(|n| &n[..4]).collect();
        assert_eq!(numbers.len(), names.len());
        assert!(names.iter().all(|n| n.as_bytes()[4] == b'_'));
        assert!(GATED.windows(2).all(|w| w[0] < w[1]));
        let past: Vec<String> = GATED.iter().map(|g| format!("{g}_x.sql")).collect();
        assert!(gated_pending(&past).is_empty());
        assert_eq!(gated_pending(&[]).len(), GATED.len());
        let v17: Vec<String> = bundle::MIGRATIONS[..3]
            .iter()
            .map(|(n, _)| (*n).to_owned())
            .collect();
        assert_eq!(
            gated_pending(&v17).first().map(String::as_str),
            Some("0004_boards.sql")
        );
    }

    #[test]
    fn small_words_count_people_and_numbers_the_same_way_everywhere() {
        assert_eq!(many(0, "tag"), "0 tags");
        assert_eq!(many(1, "tag"), "1 tag");
        assert_eq!(many(2, "item"), "2 items");
        assert_eq!(person("", "ada@example.com"), "ada@example.com");
        assert_eq!(person("  ", "ada@example.com"), "ada@example.com");
        assert_eq!(
            person(" Ada Lovelace ", "ada@example.com"),
            "Ada Lovelace <ada@example.com>"
        );
        let row = json!({"n": 3, "f": 2.9, "s": "x", "bad": "7"});
        assert_eq!(count(&row, "n"), 3);
        assert_eq!(count(&row, "f"), 2);
        assert_eq!(count(&row, "bad"), 0);
        assert_eq!(count(&row, "none"), 0);
        assert_eq!(text(&row, "s"), "x");
        assert_eq!(text(&row, "n"), "");
        assert!(numbered("0004_boards.sql", "0004"));
        assert!(!numbered("00040_x.sql", "0004"));
        assert!(!numbered("0004", "0004"));
        assert!(!numbered("0005_labels.sql", "0004"));
    }

    #[test]
    fn the_plan_reads_one_select_and_nothing_else() {
        for sql in [
            "DELETE FROM items",
            "select 1",
            "SELECT 1; DROP TABLE items",
            " SELECT 1",
        ] {
            assert_eq!(
                reads(sql),
                Err("the plan only reads, one SELECT at a time".into()),
                "{sql}"
            );
        }
        assert_eq!(reads("SELECT name FROM d1_migrations ORDER BY id"), Ok(()));
    }

    #[test]
    fn the_plan_of_a_database_with_nothing_gated_says_so_and_ends_with_its_hash() {
        let plan = json!({"pending": [], "decisions": []});
        let out = render("main", &plan, "abc123");
        assert!(out.starts_with("Migration plan for the space main\n"));
        assert!(out.contains("nothing to migrate"));
        assert!(out.contains("deploy needs no --accept-plan"));
        assert!(out.ends_with("\nPlan hash: abc123\n"), "{out}");
    }

    #[test]
    fn the_plan_of_a_database_past_0019_queries_no_dropped_column() {
        let all: Vec<String> = bundle::MIGRATIONS
            .iter()
            .map(|(n, _)| (*n).to_owned())
            .collect();
        assert!(all.iter().any(|n| n.starts_with("0019_")));
        let account = Account::default();
        let cf = Cloudflare::at("t", "http://127.0.0.1:9");
        let plan = plan(&cf, &account, &all, false).unwrap();
        assert_eq!(plan["pending"], json!([]));
        assert_eq!(plan["decisions"], json!([]));
    }

    #[test]
    fn gated_pending_names_each_missing_gate_by_its_shipped_file() {
        let all: Vec<String> = bundle::MIGRATIONS
            .iter()
            .map(|(n, _)| (*n).to_owned())
            .collect();
        let gates: Vec<String> = GATED
            .iter()
            .map(|g| all.iter().find(|n| numbered(n, g)).unwrap().clone())
            .collect();
        assert_eq!(gated_pending(&[]), gates);
        assert_eq!(gated_pending(&all[..11]), gates[2..]);
        assert!(gated_pending(&all).is_empty());
    }
}

use clap::{Arg, Command, CommandFactory};

pub fn text() -> String {
    let mut root = crate::P99::command();
    root.build();
    let mut rows = Vec::new();
    for cmd in visible(&root) {
        let path = format!("p99 {}", cmd.get_name());
        let subs = visible(cmd);
        if subs.is_empty() || !cmd.is_subcommand_required_set() {
            rows.push(row(&path, cmd));
        }
        for sub in subs {
            rows.push(row(&format!("{path} {}", sub.get_name()), sub));
        }
    }
    rows.push((
        "p99 --help".to_owned(),
        "the full help; p99 <command> --help for one command".to_owned(),
    ));
    rows.push(("p99 --version".to_owned(), "print the version".to_owned()));
    let width = rows.iter().map(|(left, _)| left.len()).max().unwrap_or(0) + 3;
    let mut out = format!(
        "p99 {}: an issue board on your own Cloudflare account\n\n",
        crate::VERSION
    );
    for (left, right) in rows {
        out.push_str(&format!("  {left:width$}{right}\n"));
    }
    out.push_str(
        "\nEvery command takes --json for scripts, --space <slug> and --agent[=<label>].\n",
    );
    out.push_str(crate::ASK);
    out.push('\n');
    out
}

fn visible(cmd: &Command) -> Vec<&Command> {
    cmd.get_subcommands()
        .filter(|sub| !sub.is_hide_set() && sub.get_name() != "help")
        .collect()
}

fn row(path: &str, cmd: &Command) -> (String, String) {
    let mut left = path.to_owned();
    for arg in cmd.get_arguments().filter(|a| shown(a)) {
        if let Some(word) = usage(arg) {
            left.push(' ');
            left.push_str(&word);
        }
    }
    if cmd.has_subcommands() {
        left.push_str(" [<command>]");
    }
    let about = cmd
        .get_about()
        .map(|a| a.to_string())
        .unwrap_or_default()
        .trim()
        .trim_end_matches('.')
        .to_owned();
    (left, about)
}

fn shown(arg: &Arg) -> bool {
    !arg.is_hide_set()
        && !arg.is_global_set()
        && !matches!(
            arg.get_action(),
            clap::ArgAction::Help
                | clap::ArgAction::HelpShort
                | clap::ArgAction::HelpLong
                | clap::ArgAction::Version
        )
}

fn usage(arg: &Arg) -> Option<String> {
    let value = arg
        .get_value_names()
        .and_then(|names| names.first())
        .map(|name| name.to_lowercase())
        .unwrap_or_else(|| arg.get_id().as_str().to_owned());
    let many = matches!(arg.get_action(), clap::ArgAction::Append)
        || arg.get_num_args().is_some_and(|n| n.max_values() > 1);
    let dots = if many { "..." } else { "" };
    if arg.is_positional() {
        return Some(if arg.is_required_set() {
            format!("<{value}>{dots}")
        } else {
            format!("[<{value}>{dots}]")
        });
    }
    let long = arg.get_long()?;
    arg.is_required_set().then(|| {
        if arg.get_action().takes_values() {
            format!("--{long} <{value}>")
        } else {
            format!("--{long}")
        }
    })
}

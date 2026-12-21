use std::io::{self, IsTerminal};

use super::{Global, client_for, key_of, print_json};
use crate::config::Config;
use crate::wire::out;

#[derive(Debug, clap::Args)]
pub struct DeleteArgs {
    #[arg(help = "the card to delete, such as BUG-12")]
    pub key: String,
    #[arg(
        long,
        value_name = "id",
        help = "delete only this comment of the card, by its id from p99 show --json: for everyone, with its reactions and files, while replies to it stay; Owners only"
    )]
    pub comment: Option<i64>,
    #[arg(
        long,
        help = "delete without asking, for scripts and agents; there is no undo"
    )]
    pub yes: bool,
}

fn plural(n: u64, one: &str) -> String {
    if n == 1 {
        format!("1 {one}")
    } else {
        format!("{n} {one}s")
    }
}

fn typed_back(key: &str, title: &str, comments: i64, files: usize) -> Result<bool, String> {
    let said = format!(
        "{key}  {}\nDeleting it removes its {}, {} and history for good; GitHub keeps its own issue.",
        crate::wire::clean(title),
        plural(u64::try_from(comments).unwrap_or(0), "comment"),
        plural(files as u64, "file"),
    );
    let line = super::confirm(
        &mut io::stdin().lock(),
        &mut io::stderr(),
        &said,
        &format!("Type {key} to delete it"),
    )?;
    Ok(line.eq_ignore_ascii_case(key))
}

fn delete_comment(
    config: &Config,
    global: &Global,
    args: &DeleteArgs,
    comment: i64,
) -> Result<(), String> {
    if comment <= 0 {
        return Err(format!("{comment} is not a comment id"));
    }
    let (client, space) = client_for(config, global)?;
    let number = key_of(&args.key, &space)?;
    if !args.yes {
        if !io::stdin().is_terminal() {
            return Err(format!(
                "deleting comment {comment} of {} needs --yes when no one is at a terminal to type the comment id back",
                args.key
            ));
        }
        let line = super::confirm(
            &mut io::stdin().lock(),
            &mut io::stderr(),
            &format!(
                "Comment {comment} on {}: deleting it removes it for everyone, with its reactions and files; replies to it stay.",
                args.key
            ),
            &format!("Type {comment} to delete it"),
        )?;
        if line != comment.to_string() {
            return Err(format!(
                "comment {comment} is kept: the id typed back didn't match"
            ));
        }
    }
    let done = client.delete_comment(&number, comment)?;
    if global.json {
        return print_json(&done);
    }
    out!(
        "{}: comment {} deleted with {}",
        done.key,
        done.comment,
        plural(done.files, "file")
    );
    if done.reports > 0 {
        out!(
            "{} on it closed as removed",
            plural(done.reports, "open report")
        );
    }
    Ok(())
}

pub fn delete(config: &Config, global: &Global, args: &DeleteArgs) -> Result<(), String> {
    if let Some(comment) = args.comment {
        return delete_comment(config, global, args, comment);
    }
    let (client, space) = client_for(config, global)?;
    let number = key_of(&args.key, &space)?;
    if !args.yes {
        if !io::stdin().is_terminal() {
            return Err(format!(
                "deleting {} needs --yes when no one is at a terminal to type the key back",
                args.key
            ));
        }
        let thread = client.thread(&number)?;
        let key = thread.issue.key.clone();
        if !typed_back(
            &key,
            &thread.issue.title,
            thread.issue.comments,
            thread.attachments.len(),
        )? {
            return Err(format!("{key} is kept: the key typed back didn't match"));
        }
    }
    let done = client.delete_item(&number)?;
    crate::local::Local::open().forget_card(&space, &done.key);
    if global.json {
        return print_json(&done);
    }
    out!(
        "{} deleted with {} and {}",
        done.key,
        plural(done.comments, "comment"),
        plural(done.files, "file")
    );
    if done.retrying > 0 {
        out!(
            "{} still being removed from storage; the Worker retries every 15 minutes",
            plural(done.retrying, "file")
        );
    }
    if !done.unlinked.is_empty() {
        out!(
            "{} were merged into it: unlinked, and back in New",
            done.unlinked.join(", ")
        );
    }
    Ok(())
}

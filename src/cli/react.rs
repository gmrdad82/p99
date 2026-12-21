use super::{Global, client_for, key_of, offline, print_json, write_key};
use crate::config::Config;
use crate::local::{Draft, Pending};
use crate::wire::{REACTIONS, Reaction, out, reaction_of};

#[derive(Debug, clap::Args)]
pub struct ReactArgs {
    #[arg(help = "the card's key, such as BUG-12, or its number")]
    pub key: String,
    #[arg(help = "the comment's id, as p99 show --json lists it")]
    pub comment: i64,
    #[arg(help = "one of 👍 👎 👀 ✅ 🎉, or its word: agree, disagree, looking, done, nice")]
    pub emoji: String,
    #[arg(long, help = "take your reaction back")]
    pub off: bool,
}

fn not_a_reaction(raw: &str) -> String {
    let five = REACTIONS
        .iter()
        .map(|(emoji, word)| format!("{emoji} {word}"))
        .collect::<Vec<_>>()
        .join(", ");
    format!("{raw} is not a reaction; give one of {five}")
}

pub(super) fn counts(reactions: &[Reaction]) -> String {
    if reactions.is_empty() {
        return "no reactions".to_owned();
    }
    reactions
        .iter()
        .map(|r| {
            format!(
                "{} {}{}",
                r.emoji,
                r.count,
                if r.mine { " (you)" } else { "" }
            )
        })
        .collect::<Vec<_>>()
        .join("  ")
}

pub fn react(config: &Config, global: &Global, args: &ReactArgs) -> Result<(), String> {
    let emoji = reaction_of(&args.emoji).ok_or_else(|| not_a_reaction(&args.emoji))?;
    let (client, space) = client_for(config, global)?;
    write_key(&args.key, &space)?;
    let on = !args.off;
    let done = offline::write(
        &client,
        &space,
        global,
        |key| client.react(&key_of(key, &space)?, args.comment, emoji, on),
        || Draft {
            space: space.clone(),
            key: args.key.clone(),
            write: Pending::React {
                comment: args.comment,
                emoji: emoji.to_owned(),
                on,
            },
        },
    )?;
    let Some(done) = done else { return Ok(()) };
    if global.json {
        return print_json(&done);
    }
    let did = if done.on { "reacted" } else { "took back" };
    out!(
        "{} comment {}: {did} {}  ({})",
        done.key,
        done.comment,
        done.emoji,
        counts(&done.reactions)
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_five_take_their_emoji_or_their_word_and_nothing_else() {
        assert_eq!(reaction_of("👍"), Some("👍"));
        assert_eq!(reaction_of(" Agree "), Some("👍"));
        assert_eq!(reaction_of("nice"), Some("🎉"));
        assert_eq!(reaction_of("❤️"), None);
        assert_eq!(reaction_of("+1"), None);
        assert!(
            not_a_reaction("❤️").contains("👍 agree, 👎 disagree, 👀 looking, ✅ done, 🎉 nice")
        );
    }
}

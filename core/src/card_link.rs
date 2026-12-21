use serde_json::{Value, json};

use crate::config::Config;

pub fn handle<'a>(config: &'a Config, space: &'a str) -> &'a str {
    config
        .accounts
        .get(space)
        .map_or(space, |account| account.handle_of(space))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Links {
    pub url: String,
    pub app_url: String,
}

pub fn card(config: &Config, space: &str, key: &str) -> Links {
    let handle = handle(config, space);
    let own = config.accounts.get(space).and_then(|a| a.board.as_deref());
    Links {
        url: match own {
            Some(board) => format!("{}/{key}", board.trim_end_matches('/')),
            None => crate::door::address_of(Some(config))
                .map(|door| format!("{door}/{handle}/{key}"))
                .unwrap_or_default(),
        },
        app_url: format!("p99://card/{handle}/{key}"),
    }
}

pub fn add(value: &mut Value, config: &Config, space: &str, key: &str) {
    if key.is_empty() {
        return;
    }
    if let Some(fields) = value.as_object_mut() {
        let links = card(config, space, key);
        fields.insert("url".into(), json!(links.url));
        fields.insert("app_url".into(), json!(links.app_url));
    }
}

pub fn add_each(cards: Option<&mut Value>, config: &Config, space: &str) {
    let Some(list) = cards.and_then(Value::as_array_mut) else {
        return;
    };
    for card in list {
        let key = card
            .get("key")
            .and_then(Value::as_str)
            .unwrap_or_default()
            .to_owned();
        let space = card
            .get("space")
            .and_then(Value::as_str)
            .filter(|s| config.accounts.contains_key(*s))
            .unwrap_or(space)
            .to_owned();
        if !space.is_empty() {
            add(card, config, &space, &key);
        }
    }
}

pub fn local_link(config: &Config, link: &str) -> String {
    let Some(rest) = link.strip_prefix("p99://") else {
        return link.to_owned();
    };
    let slug_of = |said: &str| -> String {
        if config.accounts.contains_key(said) {
            return said.to_owned();
        }
        config
            .accounts
            .iter()
            .find(|(slug, account)| account.handle_of(slug) == said)
            .map_or_else(|| said.to_owned(), |(slug, _)| slug.clone())
    };
    let (head, query) = rest.split_once('?').unwrap_or((rest, ""));
    let head = match head.strip_prefix("card/").map(|p| p.split_once('/')) {
        Some(Some((space, key))) => format!("card/{}/{key}", slug_of(space)),
        _ => head.to_owned(),
    };
    let query: Vec<String> = query
        .split('&')
        .filter(|pair| !pair.is_empty())
        .map(|pair| match pair.strip_prefix("space=") {
            Some(space) => format!("space={}", slug_of(space)),
            None => pair.to_owned(),
        })
        .collect();
    if query.is_empty() {
        format!("p99://{head}")
    } else {
        format!("p99://{head}?{}", query.join("&"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::Account;

    fn config() -> Config {
        let mut config = Config::default();
        config.accounts.insert("acme".into(), Account::default());
        config.accounts.insert("initech".into(), Account::default());
        config.accounts.insert(
            "gx".into(),
            Account {
                handle: Some("globex".into()),
                ..Account::default()
            },
        );
        config
    }

    #[test]
    fn every_space_links_the_shared_board_and_the_app_by_its_handle() {
        let config = config();
        for (space, handle) in [("acme", "acme"), ("initech", "initech"), ("gx", "globex")] {
            assert_eq!(
                card(&config, space, "TSK-9101"),
                Links {
                    url: format!("https://p99.pitomd.com/{handle}/TSK-9101"),
                    app_url: format!("p99://card/{handle}/TSK-9101"),
                }
            );
        }
    }

    #[test]
    fn a_space_joined_by_its_address_links_its_cards_on_its_own_board_beside_the_shared_ones() {
        let mut config = config();
        config.accounts.insert(
            "harbor".into(),
            Account {
                board: Some("https://p99.harbor.example/_p99/".into()),
                ..Account::default()
            },
        );
        assert_eq!(
            card(&config, "harbor", "BUG-7"),
            Links {
                url: "https://p99.harbor.example/_p99/BUG-7".into(),
                app_url: "p99://card/harbor/BUG-7".into(),
            }
        );
        assert_eq!(
            card(&config, "acme", "BUG-1").url,
            "https://p99.pitomd.com/acme/BUG-1"
        );
    }

    #[test]
    fn a_link_by_handle_opens_the_space_the_window_knows_by_its_slug() {
        let config = config();
        assert_eq!(
            local_link(&config, "p99://card/globex/OPS-12"),
            "p99://card/gx/OPS-12"
        );
        assert_eq!(
            local_link(&config, "p99://card/acme/BUG-1"),
            "p99://card/acme/BUG-1"
        );
        assert_eq!(
            local_link(&config, "p99://board?space=globex&lane=done"),
            "p99://board?space=gx&lane=done"
        );
        assert_eq!(
            local_link(&config, "p99://card/elsewhere/A-1"),
            "p99://card/elsewhere/A-1"
        );
    }
}

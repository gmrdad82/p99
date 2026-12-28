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

fn joined(account: &crate::config::Account) -> bool {
    !account.key.is_empty() || account.session.is_some()
}

fn numbered(slug: &str) -> u64 {
    slug.rsplit_once('-')
        .and_then(|(_, n)| n.parse().ok())
        .unwrap_or(1)
}

fn slug_of(config: &Config, said: &str, host: Option<&str>) -> Option<String> {
    let mut named: Vec<&String> = config
        .accounts
        .iter()
        .filter(|(slug, account)| slug.as_str() == said || account.handle_of(slug) == said)
        .map(|(slug, _)| slug)
        .collect();
    if let Some(host) = host
        && let Some(there) = named
            .iter()
            .find(|slug| crate::door::sits_at(config, slug, host))
    {
        return Some((*there).clone());
    }
    named.sort_by_key(|slug| {
        let account = &config.accounts[*slug];
        let said_so = account.handle.as_deref().map(str::trim) == Some(said);
        std::cmp::Reverse((joined(account), said_so, numbered(slug)))
    });
    named.first().map(|slug| (*slug).clone())
}

fn key_like(word: &str) -> bool {
    word.split_once('-').is_some_and(|(letters, digits)| {
        (1..=10).contains(&letters.len())
            && letters.chars().all(|c| c.is_ascii_alphabetic())
            && (1..=15).contains(&digits.len())
            && digits.chars().all(|c| c.is_ascii_digit())
    })
}

fn web_link(config: &Config, link: &str) -> Option<String> {
    let rest = link
        .strip_prefix("https://")
        .or_else(|| link.strip_prefix("http://"))?;
    let rest = rest.split(['?', '#']).next().unwrap_or(rest);
    let (host, path) = rest.split_once('/')?;
    let host = host.to_ascii_lowercase();
    let words: Vec<&str> = path
        .trim_end_matches('/')
        .split('/')
        .filter(|word| *word != "_p99")
        .collect();
    let at = |said: &str| slug_of(config, said, Some(&host));
    match words.as_slice() {
        [space, key] if key_like(key) => Some(format!("p99://card/{}/{key}", at(space)?)),
        [key] if key_like(key) => {
            let mut here = config
                .accounts
                .keys()
                .filter(|slug| crate::door::sits_at(config, slug, &host));
            let slug = here.next().filter(|_| here.next().is_none())?;
            Some(format!("p99://card/{slug}/{key}"))
        }
        [space] if !space.is_empty() => Some(format!("p99://board?space={}", at(space)?)),
        _ => None,
    }
}

pub type Said = (String, String, Option<bool>);

pub const MOST_ASKED: usize = 50;

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Named {
    pub written: String,
    pub space: String,
    pub handle: String,
    pub key: String,
    pub title: String,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Place {
    pub space: String,
    pub key: String,
    pub elsewhere: bool,
}

pub fn place(config: &Config, home: &str, written: &str) -> Option<Place> {
    let here = |space: String, key: &str| {
        let known = config.accounts.get(&space).is_some_and(joined);
        (known && key_like(key)).then(|| Place {
            space,
            key: key.to_ascii_uppercase(),
            elsewhere: false,
        })
    };
    let word = written.trim_end_matches('/');
    if let Some(rest) = word.strip_prefix("p99://card/") {
        return match rest.split_once('/') {
            Some((space, key)) => here(slug_of(config, space, None)?, key),
            None => here(home.to_owned(), rest),
        };
    }
    if let Some(rest) = word
        .strip_prefix("https://")
        .or_else(|| word.strip_prefix("http://"))
    {
        let host = rest.split('/').next()?.to_ascii_lowercase();
        let link = web_link(config, word)?;
        let (space, key) = link.strip_prefix("p99://card/")?.split_once('/')?;
        let door = crate::door::address_of(Some(config))
            .and_then(|door| Some(door.split_once("://")?.1.to_ascii_lowercase()));
        let ours =
            door.as_deref() == Some(host.as_str()) || crate::door::sits_at(config, space, &host);
        return ours.then(|| here(space.to_owned(), key)).flatten();
    }
    match word.split_once('/') {
        Some((space, key)) => here(slug_of(config, space, None)?, key),
        None => key_like(word).then(|| Place {
            space: home.to_owned(),
            key: word.to_owned(),
            elsewhere: true,
        }),
    }
}

pub fn joined_spaces(config: &Config) -> Vec<String> {
    config
        .accounts
        .iter()
        .filter(|(_, account)| joined(account))
        .map(|(slug, _)| slug.clone())
        .collect()
}

pub fn choose<T>(
    place: &Place,
    spaces: &[String],
    mut find: impl FnMut(&str, &str) -> Option<T>,
) -> Option<T> {
    let home = place.space.as_str();
    if let Some(found) = find(home, &place.key) {
        return Some(found);
    }
    if !place.elsewhere {
        return None;
    }
    let mut others = spaces
        .iter()
        .filter(|space| *space != home)
        .filter_map(|space| find(space, &place.key));
    others.next().filter(|_| others.next().is_none())
}

pub fn local_link(config: &Config, link: &str) -> String {
    let Some(rest) = link.strip_prefix("p99://") else {
        return web_link(config, link.trim()).unwrap_or_else(|| link.to_owned());
    };
    let slug_of = |said: &str| slug_of(config, said, None).unwrap_or_else(|| said.to_owned());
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

    fn at(url: &str, handle: Option<&str>, session: bool) -> Account {
        Account {
            url: Some(url.to_owned()),
            handle: handle.map(str::to_owned),
            session: session.then(|| crate::config::Secret::Text("made-up-session".into())),
            ..Account::default()
        }
    }

    #[test]
    fn two_entries_that_share_a_handle_open_by_the_links_address_else_the_newest_joined() {
        let mut config = Config::default();
        config.accounts.insert(
            "main".into(),
            at("https://p99.example.com/_p99", None, true),
        );
        config.accounts.insert(
            "main-2".into(),
            at("https://p99.example.org/_p99", Some("main"), true),
        );
        config.accounts.insert(
            "main-3".into(),
            at("https://p99.example.net/_p99", Some("main"), true),
        );
        config.accounts.insert(
            "main-4".into(),
            at("https://old.example.net/_p99", Some("main"), false),
        );
        for (link, opens) in [
            (
                "https://p99.example.com/main/BUG-1",
                "p99://card/main/BUG-1",
            ),
            (
                "https://p99.example.org/main/BUG-1",
                "p99://card/main-2/BUG-1",
            ),
            (
                "https://P99.Example.net/_p99/main/BUG-1?x=1",
                "p99://card/main-3/BUG-1",
            ),
            (
                "https://p99.example.org/_p99/BUG-1",
                "p99://card/main-2/BUG-1",
            ),
            ("https://p99.example.org/main", "p99://board?space=main-2"),
            (
                "https://old.example.net/main/BUG-1",
                "p99://card/main-4/BUG-1",
            ),
            (
                "https://p99.pitomd.com/main/BUG-1",
                "p99://card/main-3/BUG-1",
            ),
            ("p99://card/main/BUG-1", "p99://card/main-3/BUG-1"),
            (
                "p99://board?space=main&lane=done",
                "p99://board?space=main-3&lane=done",
            ),
            ("p99://card/main-2/BUG-1", "p99://card/main-2/BUG-1"),
            (
                "https://p99.pitomd.com/elsewhere/BUG-1",
                "https://p99.pitomd.com/elsewhere/BUG-1",
            ),
            (
                "https://nowhere.example.com/_p99/BUG-1",
                "https://nowhere.example.com/_p99/BUG-1",
            ),
            ("https://example.com/", "https://example.com/"),
        ] {
            assert_eq!(local_link(&config, link), opens, "{link}");
        }
        config.accounts.get_mut("main-3").unwrap().session = None;
        assert_eq!(
            local_link(&config, "p99://card/main/BUG-1"),
            "p99://card/main-2/BUG-1",
            "an entry that isn't joined comes after one that is"
        );
        config.accounts.remove("main-2");
        assert_eq!(
            local_link(&config, "p99://card/main/BUG-1"),
            "p99://card/main/BUG-1"
        );
    }
}

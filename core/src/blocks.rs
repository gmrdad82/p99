use std::collections::BTreeMap;

use serde::{Deserialize, Serialize};
use serde_json::Value;

use crate::client::Client;
use crate::config::Config;
use crate::local::Local;

pub const FILE: &str = "blocks.json";
const LOCK: &str = "blocks.lock";
pub const MYSELF: &str = "You can't block yourself.";
pub const NAMELESS: &str = "Name the person by their username, such as lena.b.";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Blocked {
    pub username: String,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub name: String,
    #[serde(default, deserialize_with = "crate::wire::lenient")]
    pub at: String,
}

pub type Kept = BTreeMap<String, Vec<Blocked>>;

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Across {
    pub username: String,
    pub name: String,
    pub at: String,
    pub spaces: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Missed {
    Invalid(String),
    Space(String),
}

pub fn no_one(username: &str) -> String {
    format!("No one called {username} is in your spaces.")
}

pub fn kept(local: &Local) -> Kept {
    crate::local::read::<Kept>(&local.dir().join(FILE))
        .ok()
        .flatten()
        .unwrap_or_default()
}

pub fn of(local: &Local, space: &str) -> Vec<String> {
    kept(local)
        .remove(space)
        .unwrap_or_default()
        .into_iter()
        .map(|b| b.username.to_lowercase())
        .collect()
}

pub fn hides(blocked: &[String], username: Option<&str>) -> bool {
    username
        .map(|u| u.trim().trim_start_matches('@'))
        .filter(|u| !u.is_empty())
        .is_some_and(|u| blocked.iter().any(|b| b.eq_ignore_ascii_case(u)))
}

fn change(local: &Local, edit: impl FnOnce(&mut Kept)) -> Result<(), String> {
    let _held = local.lock(LOCK)?;
    let mut all = kept(local);
    edit(&mut all);
    all.retain(|_, list| !list.is_empty());
    crate::local::write_atomically(&local.dir().join(FILE), &all)
}

pub fn keep_one(local: &Local, space: &str, blocked: Blocked) -> Result<(), String> {
    change(local, |all| {
        let list = all.entry(space.to_owned()).or_default();
        list.retain(|b| !b.username.eq_ignore_ascii_case(&blocked.username));
        list.push(blocked);
    })
}

pub fn drop_one(local: &Local, space: &str, username: &str) -> Result<(), String> {
    change(local, |all| {
        if let Some(list) = all.get_mut(space) {
            list.retain(|b| !b.username.eq_ignore_ascii_case(username));
        }
    })
}

pub fn replace(local: &Local, space: &str, list: Vec<Blocked>) -> Result<(), String> {
    change(local, |all| {
        all.insert(space.to_owned(), list);
    })
}

pub fn keep_only(local: &Local, slugs: &[&str]) -> Result<(), String> {
    change(local, |all| {
        all.retain(|space, _| slugs.contains(&space.as_str()))
    })
}

pub fn username_of(raw: &str, mine: &[String]) -> Result<String, Missed> {
    let username = raw.trim().trim_start_matches('@').to_lowercase();
    if username.is_empty() || username.chars().any(char::is_whitespace) {
        return Err(Missed::Invalid(NAMELESS.to_owned()));
    }
    if mine.iter().any(|m| m.eq_ignore_ascii_case(&username)) {
        return Err(Missed::Invalid(MYSELF.to_owned()));
    }
    Ok(username)
}

fn people(local: &Local, space: &str) -> Option<Vec<Value>> {
    let copy = local.copy(space).ok().flatten()?;
    copy.board["people"]
        .as_array()
        .filter(|list| !list.is_empty())
        .cloned()
}

fn listed_in(local: &Local, space: &str, username: &str) -> Option<bool> {
    people(local, space).map(|list| {
        list.iter().any(|p| {
            p["username"]
                .as_str()
                .is_some_and(|u| u.eq_ignore_ascii_case(username))
        })
    })
}

fn name_in(local: &Local, space: &str, username: &str) -> Option<String> {
    people(local, space)?.into_iter().find_map(|p| {
        p["username"]
            .as_str()
            .filter(|u| u.eq_ignore_ascii_case(username))
            .and(p["name"].as_str())
            .filter(|n| !n.is_empty())
            .map(str::to_owned)
    })
}

fn myself(why: &str) -> bool {
    crate::client::status_of(why) == Some(400) && why.contains("block yourself")
}

pub fn set(
    config: &Config,
    local: &Local,
    username: &str,
    on: bool,
    only: Option<&str>,
    client_of: impl Fn(&str) -> Result<Client, String>,
) -> Result<Across, Missed> {
    let cached = gather(&kept(local))
        .into_iter()
        .find(|a| a.username.eq_ignore_ascii_case(username));
    let mut took = Across {
        username: username.to_owned(),
        ..Across::default()
    };
    let mut trouble: Option<String> = None;
    for slug in config.accounts.keys() {
        if only.is_some_and(|o| o != slug) || listed_in(local, slug, username) == Some(false) {
            continue;
        }
        let client = match client_of(slug) {
            Ok(client) => client,
            Err(why) => {
                trouble.get_or_insert(why);
                continue;
            }
        };
        let done = if on {
            client.block(username).map(|blocked| {
                if took.name.is_empty() {
                    took.name.clone_from(&blocked.name);
                }
                if took.at.is_empty() {
                    took.at.clone_from(&blocked.at);
                }
                let _ = keep_one(local, slug, blocked);
            })
        } else {
            client.unblock(username).map(|_| {
                let _ = drop_one(local, slug, username);
            })
        };
        match done {
            Ok(()) => took.spaces.push(slug.clone()),
            Err(why) if crate::client::status_of(&why) == Some(404) => {}
            Err(why) if myself(&why) => return Err(Missed::Invalid(MYSELF.to_owned())),
            Err(why) => {
                trouble.get_or_insert(why);
            }
        }
    }
    if took.spaces.is_empty() {
        return Err(match trouble {
            Some(why) => Missed::Space(why),
            None => Missed::Invalid(no_one(username)),
        });
    }
    if took.name.is_empty() {
        took.name = cached
            .map(|c| c.name)
            .filter(|n| !n.is_empty())
            .or_else(|| {
                took.spaces
                    .iter()
                    .find_map(|slug| name_in(local, slug, username))
            })
            .unwrap_or_else(|| username.to_owned());
    }
    if took.at.is_empty() || !on {
        took.at = crate::card::iso(crate::client::now());
    }
    Ok(took)
}

pub fn gather(kept: &Kept) -> Vec<Across> {
    let mut by: BTreeMap<String, Across> = BTreeMap::new();
    for (space, list) in kept {
        for blocked in list {
            let one = by
                .entry(blocked.username.to_lowercase())
                .or_insert_with(|| Across {
                    username: blocked.username.clone(),
                    ..Across::default()
                });
            if one.name.is_empty() {
                one.name.clone_from(&blocked.name);
            }
            if blocked.at > one.at {
                one.at.clone_from(&blocked.at);
            }
            if !one.spaces.contains(space) {
                one.spaces.push(space.clone());
            }
        }
    }
    let mut all: Vec<Across> = by
        .into_values()
        .map(|mut a| {
            if a.name.is_empty() {
                a.name.clone_from(&a.username);
            }
            a
        })
        .collect();
    all.sort_by_key(|a| a.name.to_lowercase());
    all
}

pub fn refresh(
    config: &Config,
    local: &Local,
    only: Option<&str>,
    client_of: impl Fn(&str) -> Result<Client, String>,
) -> Vec<Across> {
    for slug in config.accounts.keys() {
        if only.is_some_and(|o| o != slug) {
            continue;
        }
        if let Ok(list) = client_of(slug).and_then(|client| client.blocks()) {
            let _ = replace(local, slug, list);
        }
    }
    let held: Vec<&str> = config.accounts.keys().map(String::as_str).collect();
    let _ = keep_only(local, &held);
    listed(local, only)
}

pub fn listed(local: &Local, only: Option<&str>) -> Vec<Across> {
    gather(&kept(local))
        .into_iter()
        .filter_map(|mut a| {
            if let Some(only) = only {
                a.spaces.retain(|s| s == only);
            }
            (!a.spaces.is_empty()).then_some(a)
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn local(name: &str) -> Local {
        let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("blocks")
            .join(format!("{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        Local::at(dir)
    }

    fn one(username: &str, name: &str, at: &str) -> Blocked {
        Blocked {
            username: username.into(),
            name: name.into(),
            at: at.into(),
        }
    }

    #[test]
    fn the_cache_keeps_each_space_s_list_and_gathers_one_entry_per_person() {
        let local = local("cache");
        assert!(kept(&local).is_empty());
        keep_one(
            &local,
            "acme",
            one("lena.b", "Lena Brandt", "2026-12-19T09:00:00Z"),
        )
        .unwrap();
        keep_one(
            &local,
            "lab",
            one("lena.b", "Lena Brandt", "2026-12-20T09:00:00Z"),
        )
        .unwrap();
        keep_one(&local, "lab", one("jun", "", "2026-12-18T09:00:00Z")).unwrap();
        assert!(local.dir().join(FILE).is_file());
        assert_eq!(of(&local, "acme"), ["lena.b"]);
        let all = gather(&kept(&local));
        assert_eq!(all.len(), 2);
        assert_eq!(all[0].username, "jun");
        assert_eq!(all[0].name, "jun");
        assert_eq!(all[1].spaces, ["acme", "lab"]);
        assert_eq!(all[1].at, "2026-12-20T09:00:00Z");
        assert_eq!(listed(&local, Some("acme")).len(), 1);
        drop_one(&local, "acme", "LENA.B").unwrap();
        assert!(of(&local, "acme").is_empty());
        keep_only(&local, &["acme"]).unwrap();
        assert!(kept(&local).is_empty());
        let _ = std::fs::remove_dir_all(local.dir());
    }

    #[test]
    fn a_username_is_checked_before_any_space_is_asked() {
        let mine = vec!["mira".to_owned()];
        assert_eq!(username_of(" @Lena.B ", &mine).unwrap(), "lena.b");
        assert_eq!(
            username_of("@Mira", &mine).unwrap_err(),
            Missed::Invalid(MYSELF.into())
        );
        assert_eq!(
            username_of("  ", &mine).unwrap_err(),
            Missed::Invalid(NAMELESS.into())
        );
        assert!(hides(&["lena.b".into()], Some("@Lena.B")));
        assert!(!hides(&["lena.b".into()], None));
        assert!(!hides(&["lena.b".into()], Some("jun")));
    }
}

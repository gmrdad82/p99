use serde::{Deserialize, Serialize};

use crate::client::Client;
use crate::config::Config;

pub const NO_SHARED: &str = "the shared board has no P99 connector yet; it runs an older P99";
pub const GONE: &str = "no such connection, or it has ended";

pub const ENDED_BY_OLD: &str =
    "an old sign-in was used again, so P99 ended it. Connect it again if you still use it";

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Holder {
    pub name: String,
    #[serde(default)]
    pub username: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Connection {
    pub id: i64,
    pub client: String,
    #[serde(default)]
    pub via: Option<String>,
    pub person: Holder,
    pub yours: bool,
    pub started_at: String,
    #[serde(default)]
    pub last_used_at: Option<String>,
    #[serde(default)]
    pub ended_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ended_by: Option<String>,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub shared: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Way {
    pub client: String,
    #[serde(default)]
    pub via: Option<String>,
    #[serde(default)]
    pub note: Option<String>,
    #[serde(default)]
    pub command: Option<String>,
    pub steps: Vec<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Connect {
    pub name: String,
    pub address: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub shared: bool,
    pub ways: Vec<Way>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Connected {
    #[serde(default)]
    pub everyone: bool,
    #[serde(default)]
    pub connect: Option<Connect>,
    pub connections: Vec<Connection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Usable {
    pub space: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slug: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Reached {
    pub space: String,
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub slug: Option<String>,
    pub added_at: String,
    #[serde(default)]
    pub ended_at: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SharedConnection {
    pub id: i64,
    pub kind: String,
    pub client: String,
    #[serde(default)]
    pub via: Option<String>,
    pub started_at: String,
    #[serde(default)]
    pub last_used_at: Option<String>,
    #[serde(default)]
    pub until: Option<String>,
    #[serde(default)]
    pub ended_at: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub ended_by: Option<String>,
    pub spaces: Vec<Reached>,
}

impl SharedConnection {
    pub fn live(&self) -> impl Iterator<Item = &Reached> {
        self.spaces.iter().filter(|s| s.ended_at.is_none())
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Shared {
    pub connect: Connect,
    pub spaces: Vec<Usable>,
    pub connections: Vec<SharedConnection>,
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Granted {
    pub grant: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Added {
    pub id: i64,
    pub space: String,
    pub added: bool,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct TakenOff {
    pub id: i64,
    pub space: String,
    pub ended: bool,
    pub left: i64,
}

fn slug_of(config: &Config, handle: &str) -> Option<String> {
    config
        .accounts
        .iter()
        .find(|(slug, entry)| entry.handle_of(slug) == handle)
        .map(|(slug, _)| slug.clone())
}

pub fn handle_of(config: &Config, space: &str) -> String {
    config
        .accounts
        .get(space)
        .map_or(space, |entry| entry.handle_of(space))
        .to_owned()
}

impl Shared {
    pub fn on_this_device(mut self, config: &Config) -> Shared {
        for space in &mut self.spaces {
            space.slug = slug_of(config, &space.space);
        }
        for space in self.connections.iter_mut().flat_map(|c| &mut c.spaces) {
            space.slug = slug_of(config, &space.space);
        }
        self
    }

    pub fn one(&self, id: i64) -> Result<&SharedConnection, String> {
        self.connections
            .iter()
            .find(|c| c.id == id && c.ended_at.is_none())
            .ok_or_else(|| GONE.to_owned())
    }
}

pub fn add_space(
    door: &str,
    token: &str,
    client: &Client,
    handle: &str,
    id: i64,
) -> Result<Added, String> {
    let shared = crate::door::connections_at(door, token)?;
    let one = shared.one(id)?;
    if let Some(held) = one.live().find(|s| s.space == handle) {
        return Err(format!("{} may use {} already", one.client, held.name));
    }
    let granted = client.connection_grant(&one.kind)?;
    crate::door::add_connection_space_at(door, token, id, handle, &granted.grant)
}

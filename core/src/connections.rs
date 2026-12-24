use serde::{Deserialize, Serialize};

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

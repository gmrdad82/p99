use std::collections::BTreeMap;

use serde_json::{Value, json};

use crate::client::{Client, segment};
use crate::config::Config;
use crate::local::Local;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Sort {
    #[default]
    Manual,
    Activity,
}

impl Sort {
    pub fn read(value: &Value) -> Sort {
        Sort::from_word(value.as_str().unwrap_or(""))
    }

    pub fn from_word(word: &str) -> Sort {
        match word {
            "activity" | "smart" => Sort::Activity,
            _ => Sort::Manual,
        }
    }

    pub fn word(self) -> &'static str {
        match self {
            Sort::Manual => "manual",
            Sort::Activity => "activity",
        }
    }

    pub fn said(self) -> &'static str {
        match self {
            Sort::Manual => "manual",
            Sort::Activity => "smart",
        }
    }

    pub fn other(self) -> Sort {
        match self {
            Sort::Manual => Sort::Activity,
            Sort::Activity => Sort::Manual,
        }
    }
}

#[derive(Clone, Debug, Default, PartialEq, Eq)]
pub struct Profile {
    pub email: String,
    pub name: String,
    pub username: String,
    pub avatar: Option<String>,
    pub sort_spaces: Sort,
    pub sort_projects: Sort,
    pub space_order: Vec<String>,
    pub space_colours: BTreeMap<String, usize>,
}

impl Profile {
    pub fn read(value: &Value) -> Profile {
        let text = |name: &str| value[name].as_str().unwrap_or("").to_owned();
        Profile {
            email: text("email"),
            name: text("name"),
            username: text("username"),
            avatar: value["avatar"].as_str().map(str::to_owned),
            sort_spaces: Sort::read(&value["sort_spaces"]),
            sort_projects: Sort::read(&value["sort_projects"]),
            space_order: value["space_order"]
                .as_array()
                .map(|slugs| {
                    slugs
                        .iter()
                        .filter_map(|slug| slug.as_str().map(str::to_owned))
                        .collect()
                })
                .unwrap_or_default(),
            space_colours: value["space_colours"]
                .as_object()
                .map(|colours| {
                    colours
                        .iter()
                        .filter_map(|(slug, n)| {
                            Some((slug.clone(), usize::try_from(n.as_u64()?).ok()?))
                        })
                        .collect()
                })
                .unwrap_or_default(),
        }
    }
}

pub fn picture_type(bytes: &[u8]) -> Option<&'static str> {
    if bytes.starts_with(b"\x89PNG") {
        Some("image/png")
    } else if bytes.starts_with(&[0xff, 0xd8, 0xff]) {
        Some("image/jpeg")
    } else if bytes.len() >= 12 && &bytes[..4] == b"RIFF" && &bytes[8..12] == b"WEBP" {
        Some("image/webp")
    } else {
        None
    }
}

pub fn picture_in(file: &std::path::Path) -> Result<(&'static str, Vec<u8>), String> {
    let bytes = std::fs::read(file).map_err(|e| format!("can't read {}: {e}", file.display()))?;
    let kind = picture_type(&bytes)
        .ok_or_else(|| format!("{} isn't a PNG, JPEG or WebP image", file.display()))?;
    Ok((kind, bytes))
}

pub const SHARED: &str = "shared";

pub fn read(client: &Client) -> Result<Value, String> {
    client.json("GET", "/v1/me/profile", None)
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Place {
    Door { base: String, token: String },
    Space(String),
}

impl Place {
    pub fn word(&self) -> &str {
        match self {
            Place::Door { .. } => SHARED,
            Place::Space(slug) => slug,
        }
    }

    fn named(&self) -> String {
        match self {
            Place::Door { .. } => "the shared sign-in".to_owned(),
            Place::Space(slug) => format!("the space {slug}"),
        }
    }
}

pub fn places(
    config: &Config,
    named: Option<&str>,
    order: &[String],
) -> Result<Vec<Place>, String> {
    if let Some(named) = named {
        return Ok(vec![Place::Space(
            config.account(Some(named))?.0.to_owned(),
        )]);
    }
    let mut out = Vec::new();
    if let (Some(token), Ok(base)) = (crate::door::token_of(config), crate::door::id_of(config)) {
        out.push(Place::Door { base, token });
    }
    let mut slugs: Vec<String> = Vec::new();
    for slug in config
        .default_account
        .iter()
        .chain(order)
        .chain(config.accounts.keys())
    {
        if config.accounts.contains_key(slug) && !slugs.contains(slug) {
            slugs.push(slug.clone());
        }
    }
    out.extend(slugs.into_iter().map(Place::Space));
    if out.is_empty() {
        return Err("no space yet; run p99 setup or join one".into());
    }
    Ok(out)
}

#[derive(Clone, Copy, Debug, Default)]
pub struct Change<'a> {
    pub name: Option<&'a str>,
    pub username: Option<&'a str>,
    pub sort_spaces: Option<&'a str>,
    pub sort_projects: Option<&'a str>,
    pub space_order: Option<&'a [String]>,
    pub space_colours: Option<&'a BTreeMap<String, usize>>,
    pub picture: Option<(&'static str, &'a [u8])>,
    pub no_picture: bool,
}

impl Change<'_> {
    pub fn reads_only(&self) -> bool {
        self.renames().is_empty()
            && self.prefs().is_empty()
            && self.picture.is_none()
            && !self.no_picture
    }

    fn renames(&self) -> serde_json::Map<String, Value> {
        let mut out = serde_json::Map::new();
        if let Some(name) = self.name {
            out.insert("name".into(), json!(name));
        }
        if let Some(username) = self.username {
            out.insert("username".into(), json!(username));
        }
        out
    }

    fn prefs(&self) -> serde_json::Map<String, Value> {
        let mut out = serde_json::Map::new();
        if let Some(spaces) = self.sort_spaces {
            out.insert("sort_spaces".into(), json!(spaces));
        }
        if let Some(projects) = self.sort_projects {
            out.insert("sort_projects".into(), json!(projects));
        }
        if let Some(order) = self.space_order {
            out.insert("space_order".into(), json!(order));
        }
        if let Some(colours) = self.space_colours {
            out.insert("space_colours".into(), json!(colours));
        }
        out
    }
}

#[derive(Clone, Debug)]
pub struct Mine {
    pub value: Value,
    pub from: Place,
    pub skipped: Vec<String>,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Missed {
    pub said: String,
    pub offline: bool,
    pub refused: bool,
}

struct Skip {
    said: String,
    offline: bool,
}

pub fn ask(
    config: &Config,
    local: Option<&Local>,
    places: &[Place],
    change: &Change,
    agent: &Option<Option<String>>,
) -> Result<Mine, Missed> {
    let mut skips: Vec<Skip> = Vec::new();
    for place in places {
        let (tried, client) = match place {
            Place::Door { base, token } => (at_door(base, token, change), None),
            Place::Space(slug) => match Client::for_account(config, slug, agent) {
                Ok(client) => {
                    let client = match local {
                        Some(local) => client.keeping(local.clone()),
                        None => client,
                    };
                    (at_space(&client, change), Some(client))
                }
                Err(why) => {
                    skips.push(Skip {
                        said: format!("{}: {why}", place.named()),
                        offline: false,
                    });
                    continue;
                }
            },
        };
        match tried {
            Ok(value) => {
                return Ok(Mine {
                    value,
                    from: place.clone(),
                    skipped: skips.into_iter().map(|s| s.said).collect(),
                });
            }
            Err(why) => match skipped(place, &why, || client.as_ref().and_then(Client::version)) {
                Some(skip) => skips.push(skip),
                None => {
                    return Err(Missed {
                        said: why,
                        offline: false,
                        refused: true,
                    });
                }
            },
        }
    }
    let offline = !skips.is_empty() && skips.iter().all(|s| s.offline);
    let what = if change.reads_only() { "read" } else { "saved" };
    let why: Vec<String> = skips.into_iter().map(|s| s.said).collect();
    Err(Missed {
        said: format!("your profile couldn't be {what}: {}", why.join("; ")),
        offline,
        refused: false,
    })
}

fn bare(why: &str) -> &str {
    match (crate::client::status_of(why), why.rsplit_once(" (")) {
        (Some(_), Some((head, _))) => head,
        _ => why,
    }
}

fn skipped(place: &Place, why: &str, version: impl FnOnce() -> Option<String>) -> Option<Skip> {
    let named = place.named();
    if why.starts_with("cannot reach ") {
        return Some(Skip {
            said: format!("{named} didn't answer ({})", crate::reach::reason(why)),
            offline: true,
        });
    }
    let said = if crate::reach::pause_of(why) {
        format!(
            "{named} reached its Cloudflare daily limit; it comes back at the daily reset, or once the Cloudflare plan is upgraded"
        )
    } else {
        match crate::client::status_of(why) {
            Some(429) => format!("{named} asked to slow down for a minute"),
            Some(404) if bare(why) == "no such route" => match version() {
                Some(version) => {
                    format!("{named} runs an older P99 ({version}) that doesn't keep your profile")
                }
                None => format!("{named} runs an older P99 that doesn't keep your profile"),
            },
            Some(426) => format!("{named} needs a newer P99 here: {}", bare(why)),
            Some(401 | 403 | 404) => format!("{named} refused: {}", bare(why)),
            Some(500..=599) => format!("{named} has trouble: {}", bare(why)),
            _ => return None,
        }
    };
    Some(Skip {
        said,
        offline: false,
    })
}

fn at_space(client: &Client, change: &Change) -> Result<Value, String> {
    let mut asked = change.renames();
    asked.extend(change.prefs());
    let mut value = Value::Null;
    if !asked.is_empty() {
        value = client.json("PATCH", "/v1/me/profile", Some(Value::Object(asked)))?;
    }
    let mut avatar = None;
    if let Some((kind, bytes)) = change.picture {
        let set: Value = client.put_bytes("/v1/me/avatar", kind, bytes)?;
        avatar = Some(set["avatar"].clone());
    }
    if change.no_picture {
        client.delete("/v1/me/avatar")?;
        avatar = Some(Value::Null);
    }
    if !value.is_object() {
        value = read(client)?;
    }
    if let Some(avatar) = avatar {
        value["avatar"] = avatar;
    }
    Ok(value)
}

fn door_json(method: &str, url: &str, body: Option<Value>, token: &str) -> Result<Value, String> {
    let bytes = body.map(|b| b.to_string().into_bytes());
    let answer = crate::door::ask(
        method,
        url,
        bytes.as_deref().map(|b| ("application/json", b)),
        token,
    )?;
    Ok(serde_json::from_slice(&answer.bytes).unwrap_or(Value::Null))
}

fn at_door(base: &str, token: &str, change: &Change) -> Result<Value, String> {
    let renames = change.renames();
    if !renames.is_empty() {
        door_json(
            "PATCH",
            &format!("{base}/id/api/profile"),
            Some(Value::Object(renames)),
            token,
        )?;
    }
    let prefs = change.prefs();
    if !prefs.is_empty() {
        door_json(
            "PATCH",
            &format!("{base}/id/api/prefs"),
            Some(Value::Object(prefs)),
            token,
        )?;
    }
    if let Some((kind, bytes)) = change.picture {
        crate::door::ask(
            "PUT",
            &format!("{base}/id/api/avatar"),
            Some((kind, bytes)),
            token,
        )?;
    }
    if change.no_picture {
        door_json("DELETE", &format!("{base}/id/api/avatar"), None, token)?;
    }
    let read = door_json("GET", &format!("{base}/id/api/profile"), None, token)?;
    Ok(flat(&read["profile"]))
}

pub fn flat(stored: &Value) -> Value {
    let mut out = json!({
        "email": stored["email"],
        "name": stored["name"],
        "username": stored["username"],
        "avatar": stored["avatar"],
    });
    if let Some(prefs) = stored["prefs"].as_object() {
        for (key, value) in prefs {
            out[key] = value.clone();
        }
    }
    out
}

pub fn face_version(avatar: &str) -> Option<String> {
    if let Some(version) = crate::faces::version(avatar) {
        return Some(version.to_owned());
    }
    let last = avatar.rsplit('/').next()?;
    (!last.is_empty() && !avatar.contains('?') && segment(last).is_ok()).then(|| last.to_owned())
}

pub fn door_picture(base: &str, token: &str) -> Result<Vec<u8>, String> {
    Ok(crate::door::ask("GET", &format!("{base}/id/api/avatar"), None, token)?.bytes)
}

pub fn picture(client: &Client, who: &str) -> Result<Vec<u8>, String> {
    let who = segment(who)?;
    match who.strip_prefix(crate::faces::ICON) {
        Some(of) => client.bytes(&format!("/v1/icons/{of}")),
        None => client.bytes(&format!("/v1/avatars/{who}")),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_picture_is_known_by_its_first_bytes() {
        assert_eq!(picture_type(b"\x89PNG\r\n\x1a\n...."), Some("image/png"));
        assert_eq!(picture_type(&[0xff, 0xd8, 0xff, 0xe0]), Some("image/jpeg"));
        assert_eq!(picture_type(b"RIFF\0\0\0\0WEBPVP8 "), Some("image/webp"));
        assert_eq!(picture_type(b"GIF89a"), None);
    }
}

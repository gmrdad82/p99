use std::time::Duration;

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use crate::config::Config;
use crate::secret::Secret;

pub const SHARED: &str = "https://p99.pitomd.com";
pub const ADDRESS_VAR: &str = "P99_DOOR";
pub const UNLINKED: &str = "none";
pub const NO_DOOR: &str = "this machine has no shared sign-in address ([door] address is none); join a space with a code its owner gives you";
pub const NEEDS_TOTP: &str = "this code also needs the 6-digit code from your authenticator";
pub const SIGNED_OUT: &str = "sign in again";
pub const DESKTOP_FIRST: &str = "Set up P99 on your computer first, then sign in here.";
pub const MAILS_CAPPED: &str = "Too many sign-in mails went out today. Try again tomorrow.";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Space {
    pub handle: String,
    pub slug: String,
    pub name: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub direct: bool,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub linked: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Invite {
    pub handle: String,
    #[serde(default)]
    pub name: String,
    pub url: String,
}

#[derive(Clone, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Listed {
    pub spaces: Vec<Space>,
    #[serde(default, deserialize_with = "invites_of")]
    pub invites: Vec<Invite>,
    #[serde(default, deserialize_with = "invites_of")]
    pub declined: Vec<Invite>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Signed {
    pub token: String,
    pub email: String,
    pub expires_at: String,
    pub spaces: Vec<Space>,
    #[serde(default, deserialize_with = "invites_of")]
    pub invites: Vec<Invite>,
}

fn invites_of<'de, D: serde::Deserializer<'de>>(from: D) -> Result<Vec<Invite>, D::Error> {
    let given = Value::deserialize(from)?;
    Ok(given
        .as_array()
        .map(|rows| {
            rows.iter()
                .filter_map(|row| serde_json::from_value::<Invite>(row.clone()).ok())
                .filter(|invite| !invite.handle.trim().is_empty() && place(&invite.url).is_some())
                .collect()
        })
        .unwrap_or_default())
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Mine {
    pub username: String,
    #[serde(default = "yes")]
    pub chosen: bool,
}

fn yes() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Joined {
    pub token: String,
    pub expires_at: String,
    pub email: String,
    pub name: String,
    pub role: String,
    pub space: Named,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Named {
    pub slug: String,
    pub name: String,
    pub handle: String,
}

fn trimmed(value: &str) -> Option<String> {
    let value = value.trim().trim_end_matches('/');
    (!value.is_empty()).then(|| value.to_owned())
}

pub fn address_of(config: Option<&Config>) -> Option<String> {
    let given = std::env::var(ADDRESS_VAR)
        .ok()
        .and_then(|v| trimmed(&v))
        .or_else(|| config.and_then(|c| trimmed(&c.door.address)));
    match given {
        Some(word) if word.eq_ignore_ascii_case(UNLINKED) => None,
        Some(address) => Some(address),
        None => Some(SHARED.to_owned()),
    }
}

pub fn address() -> Option<String> {
    address_of(Config::load().ok().as_ref())
}

pub fn id() -> Result<String, String> {
    address().ok_or_else(|| NO_DOOR.to_owned())
}

pub fn id_of(config: &Config) -> Result<String, String> {
    address_of(Some(config)).ok_or_else(|| NO_DOOR.to_owned())
}

fn call(
    method: &str,
    url: &str,
    body: Option<Value>,
    bearer: Option<&str>,
) -> Result<Value, String> {
    tagged(method, url, body, bearer, None).map(|said| said.value)
}

struct Said {
    status: u16,
    tag: Option<String>,
    value: Value,
}

fn tagged(
    method: &str,
    url: &str,
    body: Option<Value>,
    bearer: Option<&str>,
    known: Option<&str>,
) -> Result<Said, String> {
    static AGENT: std::sync::LazyLock<ureq::Agent> =
        std::sync::LazyLock::new(|| crate::client::http(Duration::from_secs(15)));
    let agent = &*AGENT;
    let mut request = ureq::http::Request::builder()
        .method(method)
        .uri(url)
        .header("X-P99-App", "1")
        .header("X-P99-Version", crate::client::WIRE)
        .header("X-P99-Client", crate::platform::CLIENT);
    if let Some(token) = bearer {
        request = request.header("Authorization", format!("Bearer {token}"));
    }
    if let Some(tag) = known {
        request = request.header("If-None-Match", tag);
    }
    let sent = match body {
        Some(body) => agent.run(
            request
                .header("Content-Type", "application/json")
                .body(body.to_string().into_bytes())
                .map_err(|e| e.to_string())?,
        ),
        None => agent.run(request.body(()).map_err(|e| e.to_string())?),
    };
    let mut response = sent.map_err(|e| format!("cannot reach {url}: {e}"))?;
    let status = response.status().as_u16();
    let tag = response
        .headers()
        .get("etag")
        .and_then(|v| v.to_str().ok())
        .map(str::to_owned);
    let bytes = response
        .body_mut()
        .with_config()
        .limit(1 << 20)
        .read_to_vec()
        .map_err(|e| format!("cannot read the answer of {url}: {e}"))?;
    let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
    if status >= 400 {
        let said = value["message"]
            .as_str()
            .or(value["error"].as_str())
            .map_or_else(|| format!("{url} answered {status}"), str::to_owned);
        return Err(said);
    }
    Ok(Said { status, tag, value })
}

pub struct Answer {
    pub content_type: String,
    pub bytes: Vec<u8>,
}

pub fn ask(
    method: &str,
    url: &str,
    body: Option<(&str, &[u8])>,
    bearer: &str,
) -> Result<Answer, String> {
    static AGENT: std::sync::LazyLock<ureq::Agent> =
        std::sync::LazyLock::new(|| crate::client::http(Duration::from_secs(30)));
    let request = ureq::http::Request::builder()
        .method(method)
        .uri(url)
        .header("X-P99-App", "1")
        .header("X-P99-Version", crate::client::WIRE)
        .header("X-P99-Client", crate::platform::CLIENT)
        .header("Authorization", format!("Bearer {bearer}"));
    let sent = match body {
        Some((kind, bytes)) => AGENT.run(
            request
                .header("Content-Type", kind)
                .body(bytes.to_vec())
                .map_err(|e| e.to_string())?,
        ),
        None => AGENT.run(request.body(()).map_err(|e| e.to_string())?),
    };
    let mut response = sent.map_err(|e| format!("cannot reach {url}: {e}"))?;
    let status = response.status().as_u16();
    let content_type = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .unwrap_or("")
        .to_owned();
    let bytes = response
        .body_mut()
        .with_config()
        .limit(1 << 20)
        .read_to_vec()
        .map_err(|e| format!("cannot read the answer of {url}: {e}"))?;
    if status >= 400 {
        let value: Value = serde_json::from_slice(&bytes).unwrap_or(Value::Null);
        return Err(
            match value["message"].as_str().or(value["error"].as_str()) {
                Some(said) => format!("{} ({status})", crate::wire::clean(said)),
                None => format!("the Worker answered {status}"),
            },
        );
    }
    Ok(Answer {
        content_type,
        bytes,
    })
}

fn parsed<T: for<'de> Deserialize<'de>>(value: Value, url: &str) -> Result<T, String> {
    serde_json::from_value(value)
        .map_err(|e| format!("{url} answered in a shape p99 doesn't know: {e}"))
}

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize)]
pub struct Asked {
    pub capped: bool,
    pub longer: bool,
}

const DEVICE_KEY: &str = "door-device";

pub fn device_key(dir: &std::path::Path) -> Option<String> {
    use base64::Engine;
    let file = dir.join(DEVICE_KEY);
    let kept = std::fs::read_to_string(&file).unwrap_or_default();
    let kept = kept.trim();
    if kept.len() == 43
        && kept
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
    {
        return Some(kept.to_owned());
    }
    let mut bytes = [0u8; 32];
    crate::random::random(&mut bytes).ok()?;
    let key = base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes);
    crate::local::private_dir(dir).ok()?;
    crate::paths::write_private(&file, key.as_bytes()).ok()?;
    Some(key)
}

fn with_device(mut body: Value, device: Option<&str>) -> Value {
    if let Some(key) = device {
        body["browser"] = json!(key);
    }
    body
}

pub fn ask_code(email: &str) -> Result<Asked, String> {
    ask_code_at(
        &id()?,
        email,
        device_key(&crate::local::data_dir()).as_deref(),
    )
}

pub fn check(email: &str, code: &str) -> Result<Signed, String> {
    check_at(
        &id()?,
        email,
        code,
        device_key(&crate::local::data_dir()).as_deref(),
    )
}

pub fn spaces(token: &str) -> Result<Vec<Space>, String> {
    spaces_at(&id()?, token)
}

pub fn ask_code_at(base: &str, email: &str, device: Option<&str>) -> Result<Asked, String> {
    call(
        "POST",
        &format!("{base}/id/api/code"),
        Some(with_device(json!({ "email": email }), device)),
        None,
    )
    .map(|said| Asked {
        capped: said["capped"] == true,
        longer: said["longer"] == true,
    })
}

pub fn check_at(
    base: &str,
    email: &str,
    code: &str,
    device: Option<&str>,
) -> Result<Signed, String> {
    let url = format!("{base}/id/api/check");
    parsed(
        call(
            "POST",
            &url,
            Some(with_device(json!({ "email": email, "code": code }), device)),
            None,
        )?,
        &url,
    )
}

pub fn spaces_at(base: &str, token: &str) -> Result<Vec<Space>, String> {
    listed_at(base, token).map(|listed| listed.spaces)
}

pub fn listed_at(base: &str, token: &str) -> Result<Listed, String> {
    let url = format!("{base}/id/api/spaces");
    parsed(call("GET", &url, None, Some(token))?, &url)
}

pub enum Fresh {
    Same,
    Changed(Listed, Option<String>),
}

pub fn listed_since_at(base: &str, token: &str, tag: Option<&str>) -> Result<Fresh, String> {
    let url = format!("{base}/id/api/spaces");
    let said = tagged("GET", &url, None, Some(token), tag)?;
    if said.status == 304 && tag.is_some() {
        return Ok(Fresh::Same);
    }
    Ok(Fresh::Changed(parsed(said.value, &url)?, said.tag))
}

pub fn accept_at(base: &str, token: &str, handle: &str) -> Result<Space, String> {
    accepted(base, token, json!({ "handle": handle.trim() }))
}

pub fn accept_url_at(base: &str, token: &str, address: &str) -> Result<Space, String> {
    accepted(base, token, json!({ "url": address.trim() }))
}

fn accepted(base: &str, token: &str, body: Value) -> Result<Space, String> {
    let url = format!("{base}/id/api/accept");
    let value = call("POST", &url, Some(body), Some(token))?;
    parsed(value["space"].clone(), &url)
}

pub fn decline_at(base: &str, token: &str, handle: &str) -> Result<String, String> {
    let url = format!("{base}/id/api/decline");
    let value = call(
        "POST",
        &url,
        Some(json!({ "handle": handle.trim() })),
        Some(token),
    )?;
    Ok(value["handle"]
        .as_str()
        .map_or_else(|| handle.trim().to_owned(), str::to_owned))
}

pub fn same_place(one: &str, other: &str) -> bool {
    matches!((place(one), place(other)), (Some(a), Some(b)) if a == b)
}

pub fn invited<'a>(invites: &'a [Invite], address: &str) -> Option<&'a Invite> {
    invites
        .iter()
        .find(|invite| same_place(&invite.url, address))
}

pub fn accept_joined_at(base: &str, token: &str, address: &str) -> Result<Option<Space>, String> {
    let listed = listed_at(base, token)?;
    match invited(&listed.invites, address).or_else(|| invited(&listed.declined, address)) {
        Some(invite) => accept_url_at(base, token, &invite.url).map(Some),
        None => Ok(None),
    }
}

pub fn accept_joined(config: &Config, address: &str) -> Option<Space> {
    let token = token_of(config)?;
    let base = id_of(config).ok()?;
    accept_joined_at(&base, &token, address).ok().flatten()
}

pub fn sign_out_at(base: &str, token: &str) -> Result<(), String> {
    call(
        "POST",
        &format!("{base}/id/api/signout"),
        Some(json!({})),
        Some(token),
    )
    .map(drop)
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct SignIn {
    pub id: String,
    #[serde(default)]
    pub device: Option<String>,
    pub at: String,
    #[serde(default)]
    pub seen_at: Option<String>,
    pub expires_at: String,
    #[serde(default)]
    pub current: bool,
}

pub fn sign_ins_at(base: &str, token: &str) -> Result<Vec<SignIn>, String> {
    #[derive(Deserialize)]
    struct Said {
        signins: Vec<SignIn>,
    }
    let url = format!("{base}/id/api/signins");
    parsed::<Said>(call("GET", &url, None, Some(token))?, &url).map(|said| said.signins)
}

pub fn end_sign_in_at(base: &str, token: &str, id: Option<&str>) -> Result<u64, String> {
    #[derive(Deserialize)]
    struct Said {
        ended: u64,
    }
    let url = format!("{base}/id/api/signins/end");
    let body = match id {
        Some(id) => json!({ "id": id }),
        None => json!({ "others": true }),
    };
    parsed::<Said>(call("POST", &url, Some(body), Some(token))?, &url).map(|said| said.ended)
}

#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Renewed {
    #[serde(default)]
    pub renewed: bool,
    pub expires_at: String,
}

pub fn renew_at(base: &str, token: &str) -> Result<Renewed, String> {
    let url = format!("{base}/id/api/renew");
    parsed(call("POST", &url, Some(json!({})), Some(token))?, &url)
}

pub fn device_at(
    base: &str,
    token: &str,
    held: &crate::push::Held,
    replaces: Option<&str>,
) -> Result<(), String> {
    let mut body = json!({
        "platform": held.platform,
        "token": held.token,
        "environment": held.environment,
        "bundle": crate::push::BUNDLE,
    });
    if let Some(old) = replaces.filter(|old| *old != held.token) {
        body["replaces"] = json!(old);
    }
    call(
        "PUT",
        &format!("{base}/id/api/device"),
        Some(body),
        Some(token),
    )
    .map(drop)
}

pub fn prove_device_at(
    base: &str,
    token: &str,
    device: &str,
    challenge: &str,
) -> Result<(), String> {
    call(
        "POST",
        &format!("{base}/id/api/device/prove"),
        Some(json!({ "token": device, "challenge": challenge })),
        Some(token),
    )
    .map(drop)
}

pub fn forget_device_at(base: &str, token: &str, device: &str) -> Result<(), String> {
    call(
        "DELETE",
        &format!("{base}/id/api/device"),
        Some(json!({ "token": device })),
        Some(token),
    )
    .map(drop)
}

pub fn profile_at(base: &str, token: &str) -> Result<Mine, String> {
    let url = format!("{base}/id/api/profile");
    let value = call("GET", &url, None, Some(token))?;
    parsed(value["profile"].clone(), &url)
}

pub fn name_at(base: &str, token: &str, username: &str) -> Result<String, String> {
    let url = format!("{base}/id/api/profile");
    let value = call(
        "PATCH",
        &url,
        Some(json!({ "username": username })),
        Some(token),
    )?;
    parsed(value["profile"]["username"].clone(), &url)
}

fn of_connector(why: String) -> String {
    if why == "no such route" {
        crate::connections::NO_SHARED.to_owned()
    } else {
        why
    }
}

fn connector<T: for<'de> Deserialize<'de>>(
    method: &str,
    url: &str,
    body: Option<Value>,
    token: &str,
) -> Result<T, String> {
    parsed(
        call(method, url, body, Some(token)).map_err(of_connector)?,
        url,
    )
}

pub fn connections_at(base: &str, token: &str) -> Result<crate::connections::Shared, String> {
    connector("GET", &format!("{base}/id/api/connections"), None, token)
}

pub fn end_connection_at(base: &str, token: &str, id: i64) -> Result<(), String> {
    let url = format!("{base}/id/api/connections/{id}/end");
    connector::<Value>("POST", &url, Some(json!({})), token).map(drop)
}

pub fn add_connection_space_at(
    base: &str,
    token: &str,
    id: i64,
    handle: &str,
    grant: &str,
) -> Result<crate::connections::Added, String> {
    let url = format!("{base}/id/api/connections/{id}/spaces");
    let body = json!({ "space": handle, "grant": grant });
    connector("POST", &url, Some(body), token)
}

pub fn drop_connection_space_at(
    base: &str,
    token: &str,
    id: i64,
    handle: &str,
) -> Result<crate::connections::TakenOff, String> {
    let plain = |c: char| c.is_ascii_alphanumeric() || c == '-';
    if handle.is_empty() || !handle.chars().all(plain) {
        return Err(format!("no space is called {handle}"));
    }
    let url = format!("{base}/id/api/connections/{id}/spaces/{handle}/end");
    connector("POST", &url, Some(json!({})), token)
}

pub fn pasted_code(pasted: &str) -> String {
    let text = pasted.trim();
    let lower = text.to_ascii_lowercase();
    let Some(at) = lower.find("#p99=") else {
        return text.to_owned();
    };
    text[at + 5..]
        .chars()
        .take_while(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_')
        .collect()
}

pub fn join(base: &str, code: &str, totp: Option<&str>) -> Result<Joined, String> {
    let url = format!("{}/app/session", base.trim_end_matches('/'));
    let mut body = json!({ "code": pasted_code(code) });
    if let Some(totp) = totp {
        body["totp"] = json!(totp.trim());
    }
    parsed(call("POST", &url, Some(body), None)?, &url)
}

pub const NO_ADDRESS: &str =
    "enter the space's address, such as p99.example.com, or paste the invite link that carries it";

pub fn space_at(address: &str) -> Result<Space, String> {
    let text = address.trim();
    let (scheme, rest) = match text.find("://") {
        Some(at) => (text[..at].to_ascii_lowercase(), &text[at + 3..]),
        None => ("https".to_owned(), text),
    };
    let end = rest
        .find(|c: char| matches!(c, '/' | '#' | '?') || c.is_whitespace())
        .unwrap_or(rest.len());
    let host = rest[..end].to_ascii_lowercase();
    let fine = !host.is_empty()
        && !text.contains(char::is_whitespace)
        && (host.contains('.') || host.contains(':') || host == "localhost")
        && host
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | ':' | '[' | ']'))
        && (scheme == "https" || scheme == "http");
    if !fine {
        return Err(NO_ADDRESS.to_owned());
    }
    Ok(Space {
        handle: String::new(),
        slug: String::new(),
        name: host.clone(),
        url: format!("{scheme}://{host}/_p99"),
        direct: true,
        linked: false,
    })
}

pub fn direct(pasted: &str, door: Option<&str>) -> Option<Space> {
    let lower = pasted.to_ascii_lowercase();
    let from = lower.find("https://").or_else(|| lower.find("http://"))?;
    if pasted_code(pasted) == pasted.trim() {
        return None;
    }
    let space = space_at(&pasted[from..]).ok()?;
    let origin = space.url.trim_end_matches("/_p99").to_owned();
    let door = door.map(|d| d.trim_end_matches('/').to_ascii_lowercase());
    (door.as_deref() != Some(origin.as_str())).then_some(space)
}

pub fn found(base: &str, pasted: &str) -> Result<Space, String> {
    if let Some(space) = direct(pasted, Some(base)) {
        return Ok(space);
    }
    let url = format!("{base}/id/api/find");
    call(
        "POST",
        &url,
        Some(json!({ "code": pasted_code(pasted) })),
        None,
    )
    .and_then(|value| parsed::<Vec<Space>>(value["spaces"].clone(), &url))
    .and_then(|spaces| {
        spaces
            .into_iter()
            .next()
            .ok_or_else(|| "no space knows that P99 code".to_owned())
    })
}

pub fn named(mut space: Space, joined: &Joined) -> Space {
    if space.handle.is_empty() {
        space.handle.clone_from(&joined.space.handle);
        space.name.clone_from(&joined.space.name);
        space.slug.clone_from(&joined.space.slug);
    }
    space
}

fn place(url: &str) -> Option<(String, String)> {
    let text = url.trim();
    let rest = text.find("://").map_or(text, |at| &text[at + 3..]);
    let end = rest.find(['/', '#', '?']).unwrap_or(rest.len());
    let host = rest[..end].to_ascii_lowercase();
    if host.is_empty() {
        return None;
    }
    let path = rest[end..]
        .split(['#', '?'])
        .next()
        .unwrap_or("")
        .trim_end_matches('/');
    let path = path.strip_suffix("/_p99").unwrap_or(path);
    Some((host, path.trim_end_matches('/').to_owned()))
}

fn places(config: &Config, name: &str, entry: &crate::config::Account) -> Vec<(String, String)> {
    [&entry.url, &entry.board]
        .into_iter()
        .filter_map(|held| held.as_deref().and_then(place))
        .chain(config.hosts_of(name).into_iter().filter_map(place))
        .collect()
}

fn bare(entry: &crate::config::Account) -> bool {
    entry.key.is_empty()
        && entry.token.is_empty()
        && entry.account_id.trim().is_empty()
        && entry.access_client_id.is_none()
        && entry.access_client_secret.is_none()
}

fn fits(
    pass: usize,
    name: &str,
    entry: &crate::config::Account,
    held: &[(String, String)],
    space: &Space,
    wanted: Option<&(String, String)>,
) -> bool {
    let here = wanted.is_some_and(|w| held.contains(w));
    let named = !space.handle.is_empty()
        && (entry.handle.as_deref().map(str::trim) == Some(space.handle.as_str())
            || name == space.handle);
    match pass {
        0 => here && named,
        1 => here,
        3 => moved(entry, held, space),
        _ => {
            named
                && if held.is_empty() {
                    bare(entry)
                } else {
                    wanted.is_some_and(|w| held.iter().any(|(host, _)| *host == w.0))
                }
        }
    }
}

fn moved(entry: &crate::config::Account, held: &[(String, String)], space: &Space) -> bool {
    !space.linked
        && !space.direct
        && !space.handle.is_empty()
        && entry.handle.as_deref().map(str::trim) == Some(space.handle.as_str())
        && !held.is_empty()
        && !entry.key.is_empty()
}

fn repoint(config: &mut Config, slug: &str, space: &Space) -> bool {
    let Some(entry) = config.accounts.get(slug) else {
        return false;
    };
    let held = places(config, slug, entry);
    let there = place(&space.url);
    if !entry.account_id.trim().is_empty()
        || !moved(entry, &held, space)
        || there.is_none_or(|there| held.contains(&there))
    {
        return false;
    }
    let url = space.url.trim_end_matches('/').to_owned();
    let Some(entry) = config.accounts.get_mut(slug) else {
        return false;
    };
    if entry.board.is_some() {
        entry.board = Some(url.clone());
    }
    entry.url = Some(url);
    true
}

pub(crate) fn sits_at(config: &Config, name: &str, host: &str) -> bool {
    config.accounts.get(name).is_some_and(|entry| {
        places(config, name, entry)
            .iter()
            .any(|(held, _)| held == host)
    })
}

pub fn joined_slugs(config: &Config, listed: &[Space]) -> Vec<Option<String>> {
    let wanted: Vec<Option<(String, String)>> = listed.iter().map(|s| place(&s.url)).collect();
    let mut out: Vec<Option<String>> = vec![None; listed.len()];
    for pass in 0..4 {
        for (at, space) in listed.iter().enumerate() {
            if out[at].is_some() {
                continue;
            }
            let found = config.accounts.iter().find(|(name, entry)| {
                !out.iter().any(|taken| taken.as_ref() == Some(*name))
                    && fits(
                        pass,
                        name,
                        entry,
                        &places(config, name, entry),
                        space,
                        wanted[at].as_ref(),
                    )
            });
            if let Some((name, _)) = found {
                out[at] = Some(name.clone());
            }
        }
    }
    out
}

pub fn joined_slug(config: &Config, space: &Space) -> Option<String> {
    joined_slugs(config, std::slice::from_ref(space))
        .pop()
        .flatten()
}

pub fn adopt(config: &mut Config, listed: &[Space]) -> bool {
    let slugs = joined_slugs(config, listed);
    let mut changed = false;
    for (space, slug) in listed.iter().zip(slugs) {
        let Some(slug) = slug else { continue };
        changed |= repoint(config, &slug, space);
        let Some(entry) = config.accounts.get_mut(&slug) else {
            continue;
        };
        if space.handle.is_empty()
            || entry.handle_of(&slug) == space.handle
            || !entry.account_id.trim().is_empty()
        {
            continue;
        }
        entry.handle = Some(space.handle.clone());
        changed = true;
    }
    changed
}

pub fn free_slug(config: &Config, space: &Space) -> String {
    let wanted = [space.handle.as_str(), space.slug.as_str()]
        .into_iter()
        .map(str::trim)
        .find(|word| !word.is_empty())
        .map(str::to_owned)
        .or_else(|| place(&space.url).map(|(host, _)| host.replace([':', '[', ']'], "-")))
        .unwrap_or_else(|| "space".to_owned());
    if !config.accounts.contains_key(&wanted) {
        return wanted;
    }
    (2..)
        .map(|n| format!("{wanted}-{n}"))
        .find(|slug| !config.accounts.contains_key(slug))
        .unwrap_or(wanted)
}

pub fn token_of(config: &Config) -> Option<String> {
    if config.door.token.is_empty() {
        return None;
    }
    crate::config::secret(&config.door.token).ok()
}

pub fn keep_signed(config: &mut Config, signed: &Signed) {
    config.door.email = signed.email.clone();
    config.door.token = Secret::Text(signed.token.clone());
}

#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
pub struct Left {
    pub email: Option<String>,
    pub signed_in: bool,
    pub push: bool,
}

pub fn leave(config: &Config, data: &std::path::Path, online: bool) -> Left {
    let mut push = false;
    if let Some(held) = crate::push::held(data) {
        if online {
            crate::push::forget_all(config, &held.token);
        }
        crate::push::drop_held(data);
        push = true;
    }
    let token = token_of(config);
    if let (Some(token), Ok(door)) = (&token, id_of(config)) {
        let _ = sign_out_at(&door, token);
    }
    Left {
        email: (!config.door.email.is_empty()).then(|| config.door.email.clone()),
        signed_in: token.is_some(),
        push,
    }
}

pub fn forget(config: &mut Config) {
    if let Secret::Text(text) = &config.door.token
        && let Some(name) = crate::keychain::named(text)
    {
        let _ = crate::keychain::forget(name);
    }
    config.door.token = Secret::default();
    config.door.email.clear();
}

pub fn forget_joined(
    config: &mut Config,
    save: impl FnOnce(&Config) -> Result<(), String>,
    local: &crate::local::Local,
    slug: &str,
    online: bool,
) -> Result<bool, String> {
    if !config
        .accounts
        .get(slug)
        .is_some_and(crate::config::Account::only_joined)
    {
        return Ok(false);
    }
    if online && let Ok(client) = crate::client::Client::for_account(config, slug, &None) {
        if let Some(held) = crate::push::held(local.dir()) {
            let _ = client.forget_device(&held.token);
        }
        let _ = client.sign_out();
    }
    config.drop_space(slug);
    save(config)?;
    let held: Vec<&str> = config.accounts.keys().map(String::as_str).collect();
    local.keep_only(&held)?;
    Ok(true)
}

pub fn unjoined(config: &Config, spaces: Vec<Space>) -> Vec<Space> {
    let slugs = joined_slugs(config, &spaces);
    spaces
        .into_iter()
        .zip(slugs)
        .filter(|(_, slug)| slug.is_none())
        .map(|(space, _)| space)
        .collect()
}

pub fn keep_joined(config: &mut Config, space: &Space, joined: &Joined) -> String {
    let slug = joined_slug(config, space).unwrap_or_else(|| free_slug(config, space));
    keep_joined_as(config, &slug, space, joined);
    slug
}

pub fn keep_joined_as(config: &mut Config, slug: &str, space: &Space, joined: &Joined) {
    repoint(config, slug, space);
    let entry = config.accounts.entry(slug.to_owned()).or_default();
    entry.name = Some(space.name.clone());
    if !space.handle.trim().is_empty() {
        entry.handle = Some(space.handle.trim().to_owned());
    }
    entry
        .url
        .get_or_insert_with(|| space.url.trim_end_matches('/').to_owned());
    if space.direct {
        entry.board = Some(space.url.trim_end_matches('/').to_owned());
    }
    entry.session = Some(Secret::Text(joined.token.clone()));
    if config.door.email.is_empty() {
        config.door.email = joined.email.clone();
    }
    if config.default_account.is_none() && config.accounts.len() == 1 {
        config.default_account = Some(slug.to_owned());
    }
}

#[cfg(test)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use super::stub::{Reply, Stub};
    use super::{
        Invite, Joined, Listed, Mine, Named, Signed, Space, accept_at, accept_joined_at, adopt,
        decline_at, direct, invited, joined_slug, joined_slugs, keep_joined, listed_at, name_at,
        pasted_code, profile_at, space_at, unjoined,
    };
    use crate::config::Config;

    fn config(text: &str) -> Config {
        toml::from_str(text).unwrap()
    }

    fn listed(handle: &str, url: &str) -> Space {
        Space {
            handle: handle.to_owned(),
            slug: handle.to_owned(),
            name: format!("The {handle} space"),
            url: url.to_owned(),
            direct: false,
            linked: false,
        }
    }

    fn joined(handle: &str, token: &str) -> Joined {
        Joined {
            token: token.to_owned(),
            expires_at: "2027-01-01T00:00:00Z".to_owned(),
            email: "ada@example.com".to_owned(),
            name: "Ada Lovelace".to_owned(),
            role: "editor".to_owned(),
            space: Named {
                slug: "main".to_owned(),
                name: format!("The {handle} space"),
                handle: handle.to_owned(),
            },
        }
    }

    #[test]
    fn a_device_keeps_one_private_key_and_sends_it_with_every_sign_in() {
        let dir = std::env::temp_dir().join(format!(
            "p99-door-device-{}",
            crate::random::hex_of(6).unwrap()
        ));
        let key = super::device_key(&dir).unwrap();
        assert_eq!(key.len(), 43);
        assert_eq!(super::device_key(&dir), Some(key.clone()), "it is kept");
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            let mode = std::fs::metadata(dir.join(super::DEVICE_KEY))
                .unwrap()
                .permissions()
                .mode();
            assert_eq!(mode & 0o777, 0o600);
        }
        std::fs::write(dir.join(super::DEVICE_KEY), "broken").unwrap();
        let next = super::device_key(&dir).unwrap();
        assert!(next.len() == 43 && next != key);
        let sent = std::sync::Arc::new(std::sync::Mutex::new(Vec::new()));
        let kept = sent.clone();
        let door = Stub::new(move |req| {
            kept.lock().unwrap().push(req.json()["browser"].clone());
            Reply::json(202, serde_json::json!({"sent": true}))
        });
        super::ask_code_at(&door.base, "ada@example.com", Some(&next)).unwrap();
        let _ = super::check_at(&door.base, "ada@example.com", "123456", Some(&next));
        assert_eq!(
            *sent.lock().unwrap(),
            [serde_json::json!(next), serde_json::json!(next)]
        );
        std::fs::remove_file(dir.join(super::DEVICE_KEY)).unwrap();
        std::fs::remove_dir(&dir).unwrap();
    }

    #[test]
    fn a_code_request_says_when_the_days_mail_limit_was_reached_and_an_older_door_says_nothing() {
        let door = Stub::new(|req| {
            if req.json()["email"] == "late@example.net" {
                Reply::json(202, serde_json::json!({"sent": true, "capped": true}))
            } else if req.json()["email"] == "twice@example.com" {
                Reply::json(202, serde_json::json!({"sent": true, "longer": true}))
            } else {
                Reply::json(202, serde_json::json!({"sent": true}))
            }
        });
        let asked = |capped, longer| Ok(super::Asked { capped, longer });
        assert_eq!(
            super::ask_code_at(&door.base, "late@example.net", None),
            asked(true, false)
        );
        assert_eq!(
            super::ask_code_at(&door.base, "twice@example.com", None),
            asked(false, true)
        );
        assert_eq!(
            super::ask_code_at(&door.base, "ada@example.com", None),
            asked(false, false)
        );
        assert_eq!(
            super::MAILS_CAPPED,
            "Too many sign-in mails went out today. Try again tomorrow."
        );
    }

    #[test]
    fn a_list_asked_with_its_tag_is_the_same_on_304_and_new_with_the_new_tag_otherwise() {
        use super::Fresh;
        let door = Stub::new(|req| {
            if req.header("if-none-match") == Some("\"tag-one\"") {
                return Reply::raw(304, "application/json", b"").with("etag", "\"tag-one\"");
            }
            Reply::ok(serde_json::json!({"email": "ada@example.com", "spaces": [], "invites": [
                {"handle": "harbor", "name": "Harbor", "url": "https://p99.harbor.example.net/_p99/"},
            ]}))
            .with("etag", "\"tag-one\"")
        });
        let Fresh::Changed(listed, tag) = super::listed_since_at(&door.base, "t", None).unwrap()
        else {
            panic!("a first read is a list");
        };
        assert_eq!(listed.invites.len(), 1);
        assert_eq!(tag.as_deref(), Some("\"tag-one\""));
        assert!(matches!(
            super::listed_since_at(&door.base, "t", tag.as_deref()).unwrap(),
            Fresh::Same
        ));
        assert!(matches!(
            super::listed_since_at(&door.base, "t", Some("\"older\"")).unwrap(),
            Fresh::Changed(_, _)
        ));
        assert_eq!(door.seen()[0].header("if-none-match"), None);
    }

    const OWN_MAIN: &str = "[spaces.main]\nname = \"Mine\"\nurl = \"https://p99.example.com/_p99\"\nboard = \"https://p99.example.com/_p99\"\nkey = \"made-up-key\"\n";

    #[test]
    fn a_listed_space_with_my_space_s_name_on_another_address_is_not_mine_and_joins_beside_it() {
        let mut held = config(OWN_MAIN);
        let theirs = listed("main", "https://p99.example.org/_p99/");
        assert_eq!(joined_slug(&held, &theirs), None);
        assert_eq!(unjoined(&held, vec![theirs.clone()]).len(), 1);
        assert!(!adopt(&mut held, std::slice::from_ref(&theirs)));
        let slug = keep_joined(&mut held, &theirs, &joined("main", "their-session"));
        assert_eq!(slug, "main-2");
        assert_eq!(held.accounts.len(), 2);
        let mine = &held.accounts["main"];
        assert_eq!(mine.url.as_deref(), Some("https://p99.example.com/_p99"));
        assert_eq!(mine.board.as_deref(), Some("https://p99.example.com/_p99"));
        assert_eq!(mine.name.as_deref(), Some("Mine"));
        assert!(mine.session.is_none());
        assert_eq!(
            crate::config::secret(&mine.key).as_deref(),
            Ok("made-up-key")
        );
        let other = &held.accounts["main-2"];
        assert_eq!(other.url.as_deref(), Some("https://p99.example.org/_p99"));
        assert_eq!(other.handle.as_deref(), Some("main"));
        assert!(other.session.is_some());
        assert_eq!(joined_slug(&held, &theirs).as_deref(), Some("main-2"));
        let third = listed("main", "https://p99.example.net/_p99/");
        assert_eq!(joined_slug(&held, &third), None);
        assert_eq!(
            keep_joined(&mut held, &third, &joined("main", "third-session")),
            "main-3"
        );
        assert_eq!(
            keep_joined(&mut held, &theirs, &joined("main", "their-next-session")),
            "main-2",
            "joining it again keeps its entry"
        );
        assert_eq!(held.accounts.len(), 3);
    }

    const KEYED_ACME: &str = "[spaces.acme]\nname = \"Acme\"\nurl = \"https://old.example.com/_p99\"\nkey = \"acme-key\"\nhandle = \"acme\"\n";

    #[test]
    fn a_keyed_space_the_list_names_by_its_handle_at_a_new_address_is_the_same_space_and_takes_the_address()
     {
        let mut held = config(KEYED_ACME);
        let moved = listed("acme", "https://new.example.com/_p99/");
        assert_eq!(joined_slug(&held, &moved).as_deref(), Some("acme"));
        assert!(unjoined(&held, vec![moved.clone()]).is_empty());
        assert!(adopt(&mut held, std::slice::from_ref(&moved)));
        assert!(!adopt(&mut held, std::slice::from_ref(&moved)));
        let entry = &held.accounts["acme"];
        assert_eq!(entry.url.as_deref(), Some("https://new.example.com/_p99"));
        assert!(entry.board.is_none());
        assert_eq!(crate::config::secret(&entry.key).as_deref(), Ok("acme-key"));
        assert_eq!(held.accounts.len(), 1);
        assert_eq!(
            keep_joined(&mut held, &moved, &joined("acme", "acme-next")),
            "acme"
        );
        assert_eq!(held.accounts.len(), 1);

        let mut direct =
            config(&KEYED_ACME.replace("key =", "board = \"https://old.example.com/_p99\"\nkey ="));
        assert!(adopt(&mut direct, std::slice::from_ref(&moved)));
        assert_eq!(
            direct.accounts["acme"].board.as_deref(),
            Some("https://new.example.com/_p99")
        );

        let mut again = config(KEYED_ACME);
        assert_eq!(
            keep_joined(&mut again, &moved, &joined("acme", "acme-next")),
            "acme"
        );
        assert_eq!(
            again.accounts["acme"].url.as_deref(),
            Some("https://new.example.com/_p99")
        );
    }

    #[test]
    fn a_handle_folds_no_self_linked_space_no_entry_without_its_handle_or_key_and_none_still_listed()
     {
        let held = config(KEYED_ACME);
        let hostile = Space {
            linked: true,
            ..listed("acme", "https://new.example.com/_p99/")
        };
        assert_eq!(joined_slug(&held, &hostile), None);
        let mut kept = held.clone();
        assert!(!adopt(&mut kept, std::slice::from_ref(&hostile)));
        assert_eq!(
            kept.accounts["acme"].url.as_deref(),
            Some("https://old.example.com/_p99")
        );

        let unnamed = config(&KEYED_ACME.replace("handle = \"acme\"\n", ""));
        let moved = listed("acme", "https://new.example.com/_p99/");
        assert_eq!(joined_slug(&unnamed, &moved), None);

        let keyless =
            config(&KEYED_ACME.replace("key = \"acme-key\"", "session = \"acme-session\""));
        assert_eq!(joined_slug(&keyless, &moved), None);

        let both = [
            listed("acme-co", "https://old.example.com/_p99/"),
            moved.clone(),
        ];
        assert_eq!(joined_slugs(&held, &both), [Some("acme".to_owned()), None]);

        let mut own = config(
            "[spaces.acme]\nurl = \"https://old.example.com/_p99\"\nkey = \"made-up-key\"\nhandle = \"acme\"\naccount_id = \"a\"\n",
        );
        assert_eq!(joined_slug(&own, &moved).as_deref(), Some("acme"));
        assert!(!adopt(&mut own, std::slice::from_ref(&moved)));
        assert_eq!(
            own.accounts["acme"].url.as_deref(),
            Some("https://old.example.com/_p99"),
            "a space this machine set up keeps the address its deploy wrote"
        );
    }

    #[test]
    fn a_space_joined_under_one_name_and_listed_under_another_on_its_address_is_the_same_space() {
        let mut held = config(
            "[spaces.main]\nname = \"Acme\"\nurl = \"https://p99.acme.example.org/_p99\"\nboard = \"https://p99.acme.example.org/_p99\"\nsession = \"acme-session\"\nhandle = \"main\"\n",
        );
        let shown = listed("acme", "https://P99.Acme.example.org/_p99/");
        assert_eq!(joined_slug(&held, &shown).as_deref(), Some("main"));
        assert!(adopt(&mut held, std::slice::from_ref(&shown)));
        assert!(!adopt(&mut held, std::slice::from_ref(&shown)));
        assert_eq!(held.accounts["main"].handle.as_deref(), Some("acme"));
        assert_eq!(
            keep_joined(&mut held, &shown, &joined("acme", "acme-next")),
            "main"
        );
        assert_eq!(held.accounts.len(), 1);
        let bare = listed("acme", "https://p99.acme.example.org");
        assert_eq!(joined_slug(&held, &bare).as_deref(), Some("main"));
    }

    #[test]
    fn spaces_that_share_a_host_are_told_apart_by_their_path_and_a_name_alone_needs_the_same_host()
    {
        let held = config(
            "[spaces.shop]\nurl = \"https://p99.example.com/shop\"\nsession = \"s\"\n\n[spaces.blog]\nurl = \"https://p99.example.com/old-blog\"\nsession = \"s\"\nhandle = \"journal\"\n\n[spaces.bare]\nsession = \"s\"\n",
        );
        let all = [
            listed("lab", "https://p99.example.com/lab/"),
            listed("shop", "https://p99.example.com/shop/"),
            listed("journal", "https://p99.example.com/journal/"),
            listed("bare", "https://p99.example.net/_p99/"),
            listed("shop", "https://p99.example.net/shop/"),
        ];
        assert_eq!(
            joined_slugs(&held, &all),
            [
                None,
                Some("shop".to_owned()),
                Some("blog".to_owned()),
                Some("bare".to_owned()),
                None
            ]
        );
        let one = [
            listed("acme", "https://p99.example.com/shop/"),
            listed("shop", "https://p99.example.com/shop/"),
        ];
        assert_eq!(
            joined_slugs(&held, &one),
            [None, Some("shop".to_owned())],
            "one entry is the joined copy of one listed space"
        );
    }

    #[test]
    fn a_space_reached_through_its_hosts_or_holding_a_key_is_never_taken_by_a_name_alone() {
        let mut held = config(
            "[spaces.main]\nkey = \"made-up-key\"\n\n[hosts.\"shop.example.com\"]\nspace = \"main\"\n\n[spaces.lab]\nkey = \"made-up-lab-key\"\n",
        );
        let theirs = listed("main", "https://p99.example.org/_p99/");
        let lab = listed("lab", "https://p99.example.net/_p99/");
        assert_eq!(
            joined_slugs(&held, &[theirs.clone(), lab.clone()]),
            [None, None]
        );
        assert_eq!(
            joined_slug(&held, &listed("main", "https://shop.example.com/_p99/")).as_deref(),
            Some("main"),
            "its own host is its address"
        );
        assert_eq!(
            keep_joined(&mut held, &theirs, &joined("main", "their-session")),
            "main-2"
        );
        assert_eq!(
            keep_joined(&mut held, &lab, &joined("lab", "lab-session")),
            "lab-2"
        );
        for own in ["main", "lab"] {
            assert!(held.accounts[own].url.is_none() && held.accounts[own].session.is_none());
        }
        assert_eq!(
            held.accounts["main-2"].url.as_deref(),
            Some("https://p99.example.org/_p99")
        );
    }

    #[test]
    fn a_space_set_up_on_this_machine_keeps_the_handle_its_config_holds() {
        let mut held = config(
            "[spaces.main]\naccount_id = \"acc1\"\nurl = \"https://p99.example.com/_p99\"\nkey = \"made-up-key\"\nhandle = \"next\"\n",
        );
        let shown = listed("acme", "https://p99.example.com/_p99/");
        assert_eq!(joined_slug(&held, &shown).as_deref(), Some("main"));
        assert!(!adopt(&mut held, &[shown]));
        assert_eq!(held.accounts["main"].handle.as_deref(), Some("next"));
    }

    #[test]
    fn a_space_s_address_is_its_host_under_p99_in_every_form_a_person_pastes() {
        for (given, want) in [
            ("p99.example.com", "https://p99.example.com/_p99"),
            ("https://p99.example.com/", "https://p99.example.com/_p99"),
            (
                "HTTPS://P99.Example.com/_p99/BUG-12",
                "https://p99.example.com/_p99",
            ),
            (
                "https://p99.acme.workers.dev/#p99=abcdefghjkmn",
                "https://p99.acme.workers.dev/_p99",
            ),
            (" http://127.0.0.1:8080/_p99 ", "http://127.0.0.1:8080/_p99"),
        ] {
            let space = space_at(given).unwrap();
            assert_eq!(space.url, want, "{given}");
            assert!(space.direct);
        }
        for bad in [
            "",
            "acme",
            "not an address",
            "ftp://p99.example.com",
            "https://",
        ] {
            assert!(space_at(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn only_a_link_on_another_address_than_the_shared_sign_in_joins_directly() {
        let door = Some("https://p99.example.com");
        assert!(direct("abcdefghjkmn", door).is_none());
        assert!(direct("https://p99.example.com/acme#p99=abcdefghjkmn", door).is_none());
        assert!(
            direct(
                "https://p99.example.com/acme#p99=abcdefghjkmn",
                Some("https://p99.example.com/")
            )
            .is_none()
        );
        let own = direct("https://p99.acme.example.org/#p99=abcdefghjkmn", door).unwrap();
        assert_eq!(own.url, "https://p99.acme.example.org/_p99");
        assert!(direct("https://p99.example.com/acme#p99=abcdefghjkmn", None).is_some());
        assert!(
            direct("https://p99.acme.example.org/", door).is_none(),
            "an address alone carries no code"
        );
    }
    use serde_json::json;

    fn door() -> Stub {
        Stub::new(|req| {
            if req.header("authorization") != Some("Bearer door-token") {
                return Reply::problem(401, "sign in again");
            }
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/id/api/profile") => Reply::ok(json!({
                    "profile": {"username": "ada.lovelace", "name": "Ada Lovelace", "chosen": false}
                })),
                ("PATCH", "/id/api/profile") if req.json()["username"] == json!("grace") => {
                    Reply::problem(
                        409,
                        "@grace is taken, or too close to someone else's username",
                    )
                }
                ("PATCH", "/id/api/profile") => Reply::ok(json!({
                    "profile": {"username": req.json()["username"], "name": "Ada Lovelace"}
                })),
                _ => Reply::problem(404, "no such page"),
            }
        })
    }

    #[test]
    fn a_list_with_invitations_parses_and_an_older_door_s_list_has_none() {
        let newer: Listed = serde_json::from_value(json!({
            "email": "ada@example.com",
            "spaces": [{"handle": "acme", "slug": "acme", "name": "Acme", "url": "https://p99.example.com/acme/"},
                       {"handle": "lab", "slug": "lab", "name": "Lab", "url": "https://board.example.org/_p99/", "linked": true, "version": "5.1.0"}],
            "invites": [{"handle": "harbor", "name": "Harbor Bikes", "url": "https://p99.harbor.example.net/_p99/"},
                        {"handle": "", "name": "No handle", "url": "https://x.example.net/_p99/"},
                        {"handle": "odd"}, 7],
        }))
        .unwrap();
        assert_eq!(newer.spaces.len(), 2);
        assert_eq!(
            newer.invites,
            [Invite {
                handle: "harbor".to_owned(),
                name: "Harbor Bikes".to_owned(),
                url: "https://p99.harbor.example.net/_p99/".to_owned(),
            }]
        );
        let older: Listed = serde_json::from_value(json!({
            "email": "ada@example.com",
            "spaces": [{"handle": "acme", "slug": "acme", "name": "Acme", "url": "https://p99.example.com/acme/"}],
        }))
        .unwrap();
        assert_eq!(older.spaces.len(), 1);
        assert!(older.invites.is_empty());
        let signed: Signed = serde_json::from_value(json!({
            "token": "t", "email": "ada@example.com", "expires_at": "2027-01-01T00:00:00Z", "spaces": [],
            "invites": [{"handle": "harbor", "name": "Harbor Bikes", "url": "https://p99.harbor.example.net/_p99/"}],
        }))
        .unwrap();
        assert_eq!(signed.invites.len(), 1);
        let before: Signed = serde_json::from_value(json!({
            "token": "t", "email": "ada@example.com", "expires_at": "2027-01-01T00:00:00Z", "spaces": [],
        }))
        .unwrap();
        assert!(before.invites.is_empty());
        assert!(invited(&newer.invites, "HTTPS://P99.Harbor.example.net").is_some());
        assert!(invited(&newer.invites, "https://harbor.example.net/_p99").is_none());
    }

    #[test]
    fn an_invitation_is_accepted_by_its_handle_or_its_address_and_declined_by_its_handle() {
        let door = Stub::new(|req| {
            if req.header("authorization") != Some("Bearer door-token") {
                return Reply::problem(401, "sign in again");
            }
            let harbor = json!({"handle": "harbor", "slug": "harbor", "name": "Harbor Bikes",
                "url": "https://p99.harbor.example.net/_p99/", "linked": true, "version": null});
            match (req.method.as_str(), req.path.as_str()) {
                ("GET", "/id/api/spaces") => {
                    Reply::ok(json!({"email": "ada@example.com", "spaces": [],
                    "invites": [{"handle": "harbor", "name": "Harbor Bikes", "url": "https://p99.harbor.example.net/_p99/"}]}))
                }
                ("POST", "/id/api/accept")
                    if req.json()["handle"] == "harbor"
                        || req.json()["url"] == "https://p99.harbor.example.net/_p99/" =>
                {
                    Reply::ok(json!({"accepted": true, "space": harbor}))
                }
                ("POST", "/id/api/decline") if req.json()["handle"] == "harbor" => {
                    Reply::ok(json!({"declined": true, "handle": "harbor"}))
                }
                _ => Reply::problem(404, "no invitation from that space waits for you"),
            }
        });
        let listed = listed_at(&door.base, "door-token").unwrap();
        assert_eq!(listed.invites[0].handle, "harbor");
        let space = accept_at(&door.base, "door-token", " harbor ").unwrap();
        assert_eq!(
            (space.handle.as_str(), space.slug.as_str()),
            ("harbor", "harbor")
        );
        assert_eq!(
            accept_at(&door.base, "door-token", "nobody"),
            Err("no invitation from that space waits for you".to_owned())
        );
        assert_eq!(
            decline_at(&door.base, "door-token", "harbor"),
            Ok("harbor".to_owned())
        );
        assert_eq!(
            accept_at(&door.base, "stale", "harbor"),
            Err("sign in again".to_owned())
        );
        let by_address = accept_joined_at(
            &door.base,
            "door-token",
            "https://p99.harbor.example.net/_p99",
        )
        .unwrap();
        assert_eq!(by_address.map(|s| s.handle), Some("harbor".to_owned()));
        assert_eq!(
            door.calls("POST", "/id/api/accept").last().unwrap().json(),
            json!({"url": "https://p99.harbor.example.net/_p99/"})
        );
        let before = door.calls("POST", "/id/api/accept").len();
        assert_eq!(
            accept_joined_at(&door.base, "door-token", "https://p99.example.org/_p99"),
            Ok(None)
        );
        assert_eq!(
            door.calls("POST", "/id/api/accept").len(),
            before,
            "an address no invitation names is never sent"
        );
    }

    #[test]
    fn the_door_reads_the_made_username_and_sets_the_picked_one() {
        let door = door();
        assert_eq!(
            profile_at(&door.base, "door-token"),
            Ok(Mine {
                username: "ada.lovelace".to_owned(),
                chosen: false
            })
        );
        assert_eq!(
            name_at(&door.base, "door-token", "ada"),
            Ok("ada".to_owned())
        );
        assert_eq!(
            door.call("PATCH", "/id/api/profile").json(),
            json!({"username": "ada"})
        );
        assert_eq!(
            name_at(&door.base, "door-token", "grace"),
            Err("@grace is taken, or too close to someone else's username".to_owned())
        );
        assert_eq!(
            profile_at(&door.base, "stale"),
            Err("sign in again".to_owned())
        );
    }

    #[test]
    fn a_pasted_link_gives_its_code_whichever_form_it_takes() {
        for pasted in [
            "abcdefghjkmn",
            "  abcdefghjkmn\n",
            "https://p99.example.com/example#p99=abcdefghjkmn",
            "https://p99.example.com/example/#p99=abcdefghjkmn.",
            "https://shop.example.com/#p99=abcdefghjkmn",
            "HTTPS://SHOP.EXAMPLE.COM/#P99=abcdefghjkmn&x=1",
            "Open Example in P99: https://p99.example.com/example#p99=abcdefghjkmn",
        ] {
            assert_eq!(pasted_code(pasted), "abcdefghjkmn", "{pasted:?}");
        }
        assert_eq!(pasted_code("abcd-efgh-jkmn"), "abcd-efgh-jkmn");
    }
}

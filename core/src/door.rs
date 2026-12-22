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

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Space {
    pub handle: String,
    pub slug: String,
    pub name: String,
    pub url: String,
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub direct: bool,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Signed {
    pub token: String,
    pub email: String,
    pub expires_at: String,
    pub spaces: Vec<Space>,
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
    Ok(value)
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

pub fn ask_code(email: &str) -> Result<(), String> {
    ask_code_at(&id()?, email)
}

pub fn check(email: &str, code: &str) -> Result<Signed, String> {
    check_at(&id()?, email, code)
}

pub fn spaces(token: &str) -> Result<Vec<Space>, String> {
    spaces_at(&id()?, token)
}

pub fn ask_code_at(base: &str, email: &str) -> Result<(), String> {
    call(
        "POST",
        &format!("{base}/id/api/code"),
        Some(json!({ "email": email })),
        None,
    )
    .map(drop)
}

pub fn check_at(base: &str, email: &str, code: &str) -> Result<Signed, String> {
    let url = format!("{base}/id/api/check");
    parsed(
        call(
            "POST",
            &url,
            Some(json!({ "email": email, "code": code })),
            None,
        )?,
        &url,
    )
}

pub fn spaces_at(base: &str, token: &str) -> Result<Vec<Space>, String> {
    let url = format!("{base}/id/api/spaces");
    let value = call("GET", &url, None, Some(token))?;
    parsed(value["spaces"].clone(), &url)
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

pub fn joined_slug(config: &Config, space: &Space) -> Option<String> {
    config
        .accounts
        .iter()
        .find(|(name, entry)| {
            entry.handle.as_deref() == Some(space.handle.as_str()) || **name == space.handle
        })
        .map(|(name, _)| name.clone())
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

pub fn unjoined(config: &Config, spaces: Vec<Space>) -> Vec<Space> {
    spaces
        .into_iter()
        .filter(|space| joined_slug(config, space).is_none())
        .collect()
}

pub fn keep_joined(config: &mut Config, space: &Space, joined: &Joined) -> String {
    let slug = joined_slug(config, space).unwrap_or_else(|| space.handle.clone());
    let entry = config.accounts.entry(slug.clone()).or_default();
    entry.name = Some(space.name.clone());
    entry.handle = Some(space.handle.clone());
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
        config.default_account = Some(slug.clone());
    }
    slug
}

#[cfg(test)]
#[path = "../../tests/cli/stub.rs"]
mod stub;

#[cfg(test)]
mod tests {
    use super::stub::{Reply, Stub};
    use super::{Mine, direct, name_at, pasted_code, profile_at, space_at};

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

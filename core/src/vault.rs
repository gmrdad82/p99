use std::collections::HashMap;
use std::io::Write;
use std::process::{Command, Stdio};
use std::sync::{Mutex, OnceLock, RwLock};

const SCHEME: &str = "op://";
const TOOL: &str = "the op command";
pub const NAMED: &str = "secret:";
pub const SOURCE: &str = "the secret command";
pub const NAME: &str = "{name}";
pub const LEGACY: &str = "pkey:";
pub const LEGACY_VAR: &str = "P99_SECRET_VALUE";

pub fn legacy_command() -> Vec<String> {
    let tool = LEGACY.trim_end_matches(':');
    [tool, "run", NAME, LEGACY_VAR, "--", "printenv", LEGACY_VAR]
        .into_iter()
        .map(str::to_owned)
        .collect()
}

fn command() -> &'static RwLock<Vec<String>> {
    static COMMAND: OnceLock<RwLock<Vec<String>>> = OnceLock::new();
    COMMAND.get_or_init(|| RwLock::new(Vec::new()))
}

pub fn use_command(words: &[String]) {
    if let Ok(mut held) = command().write() {
        *held = words.to_vec();
    }
}

pub fn named(value: &str) -> Option<&str> {
    value
        .strip_prefix(NAMED)
        .or_else(|| value.strip_prefix(LEGACY))
}

pub fn is_reference(value: &str) -> bool {
    value.starts_with(SCHEME) || named(value).is_some() || crate::keychain::named(value).is_some()
}

pub fn source(value: &str) -> &'static str {
    if crate::keychain::named(value).is_some() {
        crate::keychain::SOURCE
    } else if named(value).is_some() {
        SOURCE
    } else {
        TOOL
    }
}

pub fn read(value: &str) -> Result<String, String> {
    if let Some(name) = crate::keychain::named(value) {
        return crate::keychain::read(name);
    }
    if is_reference(value) {
        crate::platform::may_spawn(source(value))?;
    }
    if let Some(name) = named(value) {
        return from_command(value, name);
    }
    if !value.starts_with(SCHEME) {
        return Ok(value.to_owned());
    }
    let out = Command::new("op")
        .args(["read", "--no-newline", value])
        .output()
        .map_err(|error| format!("{value}: {error}; is {TOOL} installed?"))?;
    if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr);
        return Err(format!("{value}: {}", why.trim()));
    }
    String::from_utf8(out.stdout).map_err(|_| format!("{value}: not UTF-8"))
}

pub const NO_COMMAND: &str = "needs a secret command: set [secrets] command in the config, such as [\"pass\", \"show\", \"{name}\"]";

pub fn argv(template: &[String], name: &str) -> Result<Vec<String>, String> {
    if name.is_empty() || name.starts_with('-') || name.chars().any(char::is_control) {
        return Err(format!(
            "{name:?} is not a secret name: give one that starts with no dash"
        ));
    }
    if template.is_empty() {
        return Err(NO_COMMAND.to_owned());
    }
    if !template.iter().any(|word| word.contains(NAME)) {
        return Err(format!(
            "[secrets] command names no {NAME}: put {NAME} where the secret's name goes"
        ));
    }
    Ok(template
        .iter()
        .map(|word| word.replace(NAME, name))
        .collect())
}

fn from_command(value: &str, name: &str) -> Result<String, String> {
    static HELD: OnceLock<Mutex<HashMap<String, String>>> = OnceLock::new();
    let held = HELD.get_or_init(|| Mutex::new(HashMap::new()));
    if let Some(found) = held.lock().map_err(|e| e.to_string())?.get(name) {
        return Ok(found.clone());
    }
    let template = command().read().map_err(|e| e.to_string())?.clone();
    let words = argv(&template, name).map_err(|why| format!("{value}: {why}"))?;
    let out = Command::new(&words[0])
        .args(&words[1..])
        .stdin(Stdio::null())
        .output()
        .map_err(|error| format!("{value}: {error}; is {} installed?", words[0]))?;
    if !out.status.success() {
        let why = String::from_utf8_lossy(&out.stderr);
        return Err(format!("{value}: {}", why.trim()));
    }
    let mut text = String::from_utf8(out.stdout).map_err(|_| format!("{value}: not UTF-8"))?;
    if text.ends_with('\n') {
        text.pop();
    }
    if text.ends_with('\r') {
        text.pop();
    }
    if text.is_empty() {
        return Err(format!("{value}: the secret command gave nothing"));
    }
    held.lock()
        .map_err(|e| e.to_string())?
        .insert(name.to_owned(), text.clone());
    Ok(text)
}

pub fn tool() -> &'static str {
    TOOL
}

pub fn available() -> bool {
    Command::new("op")
        .arg("--version")
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

pub fn store(vault: &str, title: &str, secret: &str) -> Result<String, String> {
    let fields = serde_json::json!([concealed("credential", secret)]);
    let (vault, item) = create(vault, title, fields)?;
    Ok(format!("{SCHEME}{vault}/{item}/credential"))
}

pub fn store_sign_in(
    vault: &str,
    title: &str,
    email: &str,
    code: &str,
    otpauth: &str,
) -> Result<(String, String), String> {
    let fields = serde_json::json!([
        {"id": "username", "type": "STRING", "label": "username", "value": email},
        concealed("credential", code),
        {"id": "authenticator", "type": "OTP", "label": "authenticator", "value": otpauth},
    ]);
    let (vault, item) = create(vault, title, fields)?;
    Ok((
        format!("{SCHEME}{vault}/{item}/credential"),
        format!("{SCHEME}{vault}/{item}/authenticator"),
    ))
}

pub fn vault_of(reference: &str) -> Option<&str> {
    reference
        .strip_prefix(SCHEME)?
        .split('/')
        .next()
        .filter(|vault| !vault.is_empty())
}

fn concealed(name: &str, value: &str) -> serde_json::Value {
    serde_json::json!({"id": name, "type": "CONCEALED", "label": name, "value": value})
}

fn create(vault: &str, title: &str, fields: serde_json::Value) -> Result<(String, String), String> {
    let template = serde_json::json!({
        "title": title,
        "category": "API_CREDENTIAL",
        "fields": fields,
    });
    let mut child = Command::new("op")
        .args(["item", "create", "--vault", vault, "--format", "json"])
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("{error}; is {TOOL} installed?"))?;
    child
        .stdin
        .take()
        .ok_or("no stdin")?
        .write_all(template.to_string().as_bytes())
        .map_err(|error| error.to_string())?;
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(format!(
            "{TOOL}: {}",
            String::from_utf8_lossy(&out.stderr).trim()
        ));
    }
    let item: serde_json::Value =
        serde_json::from_slice(&out.stdout).map_err(|e| format!("{TOOL}: {e}"))?;
    let vault_id = item["vault"]["id"].as_str().unwrap_or(vault);
    let item_id = item["id"]
        .as_str()
        .ok_or_else(|| format!("{TOOL} gave no item id"))?;
    Ok((vault_id.to_owned(), item_id.to_owned()))
}

pub fn resolve_ref(raw: &str) -> Result<String, String> {
    let value = if is_reference(raw) {
        read(raw)?
    } else if let Some(name) = raw.strip_prefix("env:") {
        std::env::var(name).map_err(|_| format!("{raw}: {name} is not set"))?
    } else if raw.starts_with("file:") || raw.starts_with("command:") {
        crate::secret::Secret::from_spec(raw)?.read()?
    } else {
        return Err(format!(
            "{raw} is not a reference; give env:NAME, file:PATH, command:WORDS, secret:NAME or keychain:NAME"
        ));
    };
    let value = value.trim().to_owned();
    if value.is_empty() {
        return Err(format!("{raw} is empty"));
    }
    Ok(value)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_the_op_scheme_is_a_reference() {
        assert!(is_reference("op://vault/item/field"));
        assert!(!is_reference("OP://vault/item/field"));
        assert!(!is_reference(" op://vault/item/field"));
        assert!(!is_reference("env:P99_TOKEN"));
        assert!(!is_reference(""));
        assert!(is_reference("secret:p99-key"));
        assert!(!is_reference("SECRET:p99-key"));
        assert_eq!(named(&format!("{LEGACY}p99-key")), Some("p99-key"));
    }

    #[test]
    fn the_secret_command_is_an_argv_with_the_name_put_in_and_no_shell() {
        let template: Vec<String> = ["pass", "show", "p99/{name}"]
            .into_iter()
            .map(str::to_owned)
            .collect();
        assert_eq!(
            argv(&template, "space key").unwrap(),
            ["pass", "show", "p99/space key"]
        );
        assert!(argv(&template, "-rf").is_err());
        assert!(argv(&template, "").is_err());
        assert_eq!(argv(&[], "k").unwrap_err(), NO_COMMAND);
        assert!(argv(&["pass".to_owned()], "k").is_err());
        let legacy = legacy_command();
        assert_eq!(argv(&legacy, "k").unwrap()[2], "k");
        assert_eq!(legacy[3], LEGACY_VAR);
    }

    #[test]
    fn a_plain_value_reads_as_itself_without_op() {
        assert_eq!(read("plain-secret").unwrap(), "plain-secret");
        assert_eq!(read("").unwrap(), "");
        assert_eq!(read(" spaced \n").unwrap(), " spaced \n");
    }

    #[test]
    fn resolve_ref_reads_an_environment_variable() {
        let path = std::env::var("PATH").unwrap();
        assert_eq!(resolve_ref("env:PATH").unwrap(), path.trim());
    }

    #[test]
    fn resolve_ref_names_an_unset_variable() {
        assert_eq!(
            resolve_ref("env:P99_SURELY_NEVER_SET_7F3A").unwrap_err(),
            "env:P99_SURELY_NEVER_SET_7F3A: P99_SURELY_NEVER_SET_7F3A is not set"
        );
    }

    #[test]
    fn resolve_ref_refuses_a_value_that_is_no_reference() {
        for raw in ["ghp_raw", "", "env", "op:/vault/item"] {
            assert_eq!(
                resolve_ref(raw).unwrap_err(),
                format!(
                    "{raw} is not a reference; give env:NAME, file:PATH, command:WORDS, secret:NAME or keychain:NAME"
                )
            );
        }
    }
}

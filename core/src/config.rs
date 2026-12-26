use std::collections::BTreeMap;
use std::env;
use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

pub use crate::secret::Secret;

#[derive(Clone, Default, Serialize, Deserialize)]
pub struct Config {
    #[serde(
        default,
        rename = "default_space",
        skip_serializing_if = "Option::is_none"
    )]
    pub default_account: Option<String>,
    #[serde(default)]
    pub me: Me,
    #[serde(default, skip_serializing_if = "is_false")]
    pub auto_update: bool,
    #[serde(default, skip_serializing_if = "Window::is_default")]
    pub window: Window,
    #[serde(default, skip_serializing_if = "Door::is_empty")]
    pub door: Door,
    #[serde(default, skip_serializing_if = "Secrets::is_empty")]
    pub secrets: Secrets,
    #[serde(default, rename = "spaces")]
    pub accounts: BTreeMap<String, Account>,
    #[serde(default)]
    pub hosts: BTreeMap<String, Host>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Secrets {
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub command: Vec<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub default: String,
}

impl Secrets {
    pub fn is_empty(&self) -> bool {
        self.command.is_empty() && self.default.is_empty()
    }
}

pub const SECRET_NAMES: &str = "door.token, or <space>.token, .key, .session, .code, .resend_key, .access_client_secret, .authenticator, .apns_key or .fcm_key";

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Door {
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub email: String,
    #[serde(default, skip_serializing_if = "Secret::is_empty")]
    pub token: Secret,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub address: String,
}

impl Door {
    pub fn is_empty(&self) -> bool {
        self.email.is_empty() && self.token.is_empty() && self.address.is_empty()
    }
}

fn old_keys(text: &str) -> Vec<String> {
    let Ok(table) = text.parse::<toml::Table>() else {
        return Vec::new();
    };
    let mut found = Vec::new();
    if table.contains_key("default_account") {
        found.push("default_account is now default_space".to_owned());
    }
    if let Some(accounts) = table.get("accounts").and_then(|v| v.as_table()) {
        for name in accounts.keys() {
            found.push(format!("[accounts.{name}] is now [spaces.{name}]"));
        }
    }
    if let Some(hosts) = table.get("hosts").and_then(|v| v.as_table()) {
        for (host, entry) in hosts {
            if entry.as_table().is_some_and(|t| t.contains_key("account")) {
                found.push(format!("account = under [hosts.{host}] is now space ="));
            }
        }
    }
    found
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Window {
    pub notifications: bool,
    pub look: Look,
    pub font: Font,
    pub code_font: CodeFont,
    pub mode: WindowMode,
    pub oldest: bool,
    pub rail: Rail,
    pub waiting: Order,
    pub go_with: Builder,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Builder {
    #[default]
    Claude,
    Codex,
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Order {
    #[default]
    Oldest,
    Newest,
}

impl Order {
    pub const ALL: [Order; 2] = [Order::Oldest, Order::Newest];

    pub fn word(self) -> &'static str {
        match self {
            Order::Oldest => "oldest",
            Order::Newest => "newest",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Font {
    #[default]
    Default,
    System,
}

impl Font {
    pub const ALL: [Font; 2] = [Font::Default, Font::System];

    pub fn word(self) -> &'static str {
        match self {
            Font::Default => "default",
            Font::System => "system",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum CodeFont {
    #[default]
    JetbrainsMono,
    System,
}

impl CodeFont {
    pub const ALL: [CodeFont; 2] = [CodeFont::JetbrainsMono, CodeFont::System];

    pub fn word(self) -> &'static str {
        match self {
            CodeFont::JetbrainsMono => "jetbrains-mono",
            CodeFont::System => "system",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Rail {
    #[default]
    Open,
    Folded,
}

impl Rail {
    pub const ALL: [Rail; 2] = [Rail::Open, Rail::Folded];

    pub fn word(self) -> &'static str {
        match self {
            Rail::Open => "open",
            Rail::Folded => "folded",
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
#[serde(rename_all = "lowercase")]
pub enum WindowMode {
    Fullscreen,
    Borderless,
    #[default]
    Window,
}

impl WindowMode {
    pub const ALL: [WindowMode; 3] = [
        WindowMode::Fullscreen,
        WindowMode::Borderless,
        WindowMode::Window,
    ];

    pub fn word(self) -> &'static str {
        match self {
            WindowMode::Fullscreen => "fullscreen",
            WindowMode::Borderless => "borderless",
            WindowMode::Window => "window",
        }
    }

    pub fn title(self) -> &'static str {
        match self {
            WindowMode::Fullscreen => "Full screen",
            WindowMode::Borderless => "Borderless",
            WindowMode::Window => "Window",
        }
    }

    pub fn next(self) -> WindowMode {
        match self {
            WindowMode::Fullscreen => WindowMode::Borderless,
            WindowMode::Borderless => WindowMode::Window,
            WindowMode::Window => WindowMode::Fullscreen,
        }
    }
}

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[cfg_attr(feature = "clap", derive(clap::ValueEnum))]
#[serde(rename_all = "lowercase")]
pub enum Look {
    Light,
    Dark,
    #[default]
    Auto,
}

impl Look {
    pub const ALL: [Look; 3] = [Look::Light, Look::Dark, Look::Auto];

    pub fn word(self) -> &'static str {
        match self {
            Look::Light => "light",
            Look::Dark => "dark",
            Look::Auto => "auto",
        }
    }

    pub fn title(self) -> &'static str {
        match self {
            Look::Light => "Light",
            Look::Dark => "Dark",
            Look::Auto => "Auto",
        }
    }

    pub fn next(self) -> Look {
        match self {
            Look::Light => Look::Dark,
            Look::Dark => Look::Auto,
            Look::Auto => Look::Light,
        }
    }

    pub fn dark(self, desktop: Option<bool>) -> Option<bool> {
        match self {
            Look::Light => Some(false),
            Look::Dark => Some(true),
            Look::Auto => desktop,
        }
    }
}

impl Default for Window {
    fn default() -> Window {
        Window {
            notifications: true,
            look: Look::Auto,
            font: Font::Default,
            code_font: CodeFont::JetbrainsMono,
            mode: WindowMode::Window,
            oldest: false,
            rail: Rail::Open,
            waiting: Order::Oldest,
            go_with: Builder::Claude,
        }
    }
}

impl Window {
    fn is_default(&self) -> bool {
        *self == Window::default()
    }
}

pub const WHOLE: &str = "*";

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Me {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub email: String,
    #[serde(default, skip_serializing_if = "is_false")]
    pub agent: bool,
}

fn is_false(value: &bool) -> bool {
    !*value
}

#[derive(Clone, Serialize, Deserialize)]
pub struct Account {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub account_id: String,
    #[serde(default, skip_serializing_if = "Secret::is_empty")]
    pub token: Secret,
    #[serde(default = "p99")]
    pub worker: String,
    #[serde(default = "p99")]
    pub database: String,
    #[serde(default)]
    pub database_id: String,
    #[serde(default = "p99")]
    pub bucket: String,
    #[serde(default, skip_serializing_if = "Secret::is_empty")]
    pub key: Secret,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub url: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub app: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub board: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub resend_key: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mail_from: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub apns_key: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub apns_kid: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub apns_team: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub fcm_key: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub access_client_id: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub access_client_secret: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub code: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub authenticator: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub session: Option<Secret>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub handle: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub link: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub zone: Option<String>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub leaving: Vec<Leaving>,
    #[serde(default, skip_serializing_if = "AccountMe::is_empty")]
    pub me: AccountMe,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub colour: Option<usize>,
    #[serde(default, skip_serializing_if = "BTreeMap::is_empty")]
    pub projects: BTreeMap<String, Vec<String>>,
}

impl Default for Account {
    fn default() -> Account {
        Account {
            name: None,
            account_id: String::new(),
            token: Secret::default(),
            worker: p99(),
            database: p99(),
            database_id: String::new(),
            bucket: p99(),
            key: Secret::default(),
            url: None,
            app: None,
            board: None,
            resend_key: None,
            mail_from: None,
            apns_key: None,
            apns_kid: None,
            apns_team: None,
            fcm_key: None,
            access_client_id: None,
            access_client_secret: None,
            code: None,
            authenticator: None,
            session: None,
            handle: None,
            link: None,
            zone: None,
            leaving: Vec::new(),
            me: AccountMe::default(),
            colour: None,
            projects: BTreeMap::new(),
        }
    }
}

pub const LINK_SELF: &str = "self";
pub const LINK_NONE: &str = "none";

pub fn host_key(raw: &str) -> String {
    raw.trim().to_ascii_lowercase()
}

fn no_host(host: &str) -> String {
    format!("no host is called {host}; the config's [hosts] lists them")
}

fn uses_legacy(text: &str) -> bool {
    text.contains(&format!("\"{}", crate::vault::LEGACY))
        || text.contains(&format!("'{}", crate::vault::LEGACY))
}

fn keep_legacy(file: &Path, text: &str, secrets: &Secrets) -> Result<(), String> {
    let words = toml::Value::try_from(&secrets.command).map_err(|e| e.to_string())?;
    let mut more = text.to_owned();
    if !more.ends_with('\n') {
        more.push('\n');
    }
    more.push_str(&format!("\n[secrets]\ncommand = {words}\n"));
    toml::from_str::<Config>(&more).map_err(|e| e.to_string())?;
    crate::paths::write_private(file, more.as_bytes())
}

impl Config {
    pub fn host(&self, raw: &str) -> Result<String, String> {
        let host = host_key(raw);
        if self.hosts.contains_key(&host) {
            Ok(host)
        } else {
            Err(no_host(&host))
        }
    }

    pub fn host_mut(&mut self, raw: &str) -> Result<&mut Host, String> {
        let host = host_key(raw);
        self.hosts.get_mut(&host).ok_or_else(|| no_host(&host))
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Dropped {
    pub removed: bool,
    pub forgotten: usize,
    pub left: Vec<(String, Option<String>)>,
}

impl Account {
    pub fn secrets(&self) -> Vec<&Secret> {
        [Some(&self.token), Some(&self.key)]
            .into_iter()
            .chain([
                self.session.as_ref(),
                self.code.as_ref(),
                self.resend_key.as_ref(),
                self.apns_key.as_ref(),
                self.fcm_key.as_ref(),
                self.access_client_secret.as_ref(),
                self.authenticator.as_ref(),
            ])
            .flatten()
            .collect()
    }

    pub fn in_keychain(&self) -> Vec<String> {
        self.secrets()
            .into_iter()
            .filter_map(|secret| match secret {
                Secret::Text(text) => crate::keychain::named(text).map(str::to_owned),
                _ => None,
            })
            .collect()
    }

    pub fn only_joined(&self) -> bool {
        self.account_id.trim().is_empty() && self.token.is_blank() && self.key.is_blank()
    }

    pub fn title<'a>(&'a self, slug: &'a str) -> &'a str {
        self.name
            .as_deref()
            .map(str::trim)
            .filter(|n| !n.is_empty())
            .unwrap_or(slug)
    }

    pub fn zone(&self) -> &str {
        self.zone
            .as_deref()
            .map(str::trim)
            .filter(|z| !z.is_empty())
            .unwrap_or("UTC")
    }

    pub fn handle_of<'a>(&'a self, slug: &'a str) -> &'a str {
        self.handle
            .as_deref()
            .map(str::trim)
            .filter(|h| !h.is_empty())
            .unwrap_or(slug)
    }

    pub fn linked(&self) -> bool {
        self.link.as_deref().map(str::trim) == Some(LINK_SELF)
    }

    pub fn unlinked(&self) -> bool {
        self.link.as_deref().map(str::trim) == Some(LINK_NONE)
    }

    pub fn project_of(&self, host: &str) -> Option<&str> {
        self.projects
            .iter()
            .find(|(_, hosts)| hosts.iter().any(|h| h == host))
            .map(|(name, _)| name.as_str())
    }

    pub fn project_named(&self, name: &str) -> Option<&str> {
        self.projects
            .keys()
            .find(|known| known.eq_ignore_ascii_case(name))
            .map(String::as_str)
    }

    pub fn place(&mut self, host: &str, project: &str) {
        for hosts in self.projects.values_mut() {
            hosts.retain(|h| h != host);
        }
        let name = self.project_named(project).unwrap_or(project).to_owned();
        let hosts = self.projects.entry(name).or_default();
        hosts.push(host.to_owned());
        hosts.sort();
    }

    pub fn unplace(&mut self, host: &str) {
        for hosts in self.projects.values_mut() {
            hosts.retain(|h| h != host);
        }
    }

    pub fn remove_project(&mut self, name: &str) {
        if let Some(found) = self.project_named(name).map(str::to_owned) {
            self.projects.remove(&found);
        }
    }

    pub fn rename_project(&mut self, from: &str, to: &str) {
        if let Some(old) = self.project_named(from).map(str::to_owned)
            && let Some(hosts) = self.projects.remove(&old)
        {
            self.projects.insert(to.to_owned(), hosts);
        }
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AccountMe {
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub name: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub email: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub agent: Option<bool>,
}

impl AccountMe {
    pub fn is_empty(&self) -> bool {
        self.name.is_none() && self.email.is_none() && self.agent.is_none()
    }
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Leaving {
    pub door: String,
    pub handle: String,
}

#[derive(Debug, Clone, Default, Serialize, Deserialize)]
pub struct Host {
    #[serde(default, rename = "space")]
    pub account: String,
}

fn p99() -> String {
    "p99".to_owned()
}

pub fn path() -> PathBuf {
    if let Some(file) = env::var_os("P99_CONFIG").filter(|v| !v.is_empty()) {
        return PathBuf::from(file);
    }
    crate::paths::base(crate::paths::Kind::Config)
        .join("p99")
        .join("config.toml")
}

impl Config {
    pub fn load() -> Result<Config, String> {
        Config::load_from(&path())
    }

    pub fn load_from(file: &Path) -> Result<Config, String> {
        let text = match fs::read_to_string(file) {
            Ok(text) => text,
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {
                return Ok(Config::default());
            }
            Err(error) => return Err(format!("{}: {error}", file.display())),
        };
        let old = old_keys(&text);
        if !old.is_empty() {
            return Err(format!(
                "{} uses names from before 1.14.0: {}; rename them and run p99 again",
                file.display(),
                old.join("; ")
            ));
        }
        let mut config: Config =
            toml::from_str(&text).map_err(|error| parse_error(file, &text, &error))?;
        if config.secrets.command.is_empty() && uses_legacy(&text) {
            config.secrets.command = crate::vault::legacy_command();
            let _ = keep_legacy(file, &text, &config.secrets);
        }
        crate::vault::use_command(&config.secrets.command);
        if let Some((host, _)) = config.hosts.iter().find(|(_, h)| h.account.is_empty()) {
            return Err(format!(
                "{}: the host {host} names no space",
                file.display()
            ));
        }
        if config.has_inline_secret()
            && let Some(why) = exposed(file)
        {
            return Err(why);
        }
        Ok(config)
    }

    pub fn secret_slot(&mut self, name: &str) -> Option<&mut Secret> {
        if name == "door.token" {
            return Some(&mut self.door.token);
        }
        let (space, field) = name.rsplit_once('.')?;
        let account = self.accounts.get_mut(space)?;
        match field {
            "token" => Some(&mut account.token),
            "key" => Some(&mut account.key),
            "session" => account.session.as_mut(),
            "code" => account.code.as_mut(),
            "resend_key" => account.resend_key.as_mut(),
            "apns_key" => account.apns_key.as_mut(),
            "fcm_key" => account.fcm_key.as_mut(),
            "access_client_secret" => account.access_client_secret.as_mut(),
            "authenticator" => account.authenticator.as_mut(),
            _ => None,
        }
    }

    pub fn keep_secret(
        &mut self,
        name: &str,
        store: &crate::keychain::Store,
    ) -> Result<(), String> {
        let slot = self.secret_slot(name).ok_or_else(|| {
            format!("the config holds no secret {name}; name one of {SECRET_NAMES}")
        })?;
        let kept = store.keep(name, slot.clone())?;
        *slot = kept;
        Ok(())
    }

    pub fn save(&self) -> Result<(), String> {
        crate::vault::use_command(&self.secrets.command);
        self.save_to(&path())
    }

    pub fn save_to(&self, file: &Path) -> Result<(), String> {
        let text = toml::to_string_pretty(self).map_err(|error| error.to_string())?;
        if let Some(dir) = file.parent() {
            fs::create_dir_all(dir).map_err(|error| format!("{}: {error}", dir.display()))?;
        }
        crate::paths::write_private(file, text.as_bytes())
    }

    pub fn account(&self, name: Option<&str>) -> Result<(&str, &Account), String> {
        if name == Some(WHOLE) {
            return Err("--space names a space here; p99 spaces lists them".into());
        }
        let name = match name.or(self.default_account.as_deref()) {
            Some(name) => name,
            None if self.accounts.len() == 1 => self.accounts.keys().next().unwrap(),
            None if self.accounts.is_empty() => return Err("no space yet; run p99 setup".into()),
            None => return Err("several spaces; name one with --space".into()),
        };
        self.accounts
            .get_key_value(name)
            .map(|(k, v)| (k.as_str(), v))
            .ok_or_else(|| format!("no space is called {name}"))
    }

    pub fn project_of_host(&self, host: &str) -> Option<&str> {
        let space = self.hosts.get(host).map(|h| h.account.as_str())?;
        self.accounts.get(space)?.project_of(host)
    }

    pub fn keychain_of_others(&self, slug: &str) -> Vec<String> {
        self.accounts
            .iter()
            .filter(|(name, _)| name.as_str() != slug)
            .flat_map(|(_, other)| other.in_keychain())
            .collect()
    }

    pub fn drop_space(&mut self, slug: &str) -> Dropped {
        let mut dropped = Dropped::default();
        let Some(account) = self.accounts.get(slug).cloned() else {
            return dropped;
        };
        let shared = self.keychain_of_others(slug);
        for name in account.in_keychain() {
            if shared.contains(&name) {
                dropped.left.push((name, None));
                continue;
            }
            match crate::keychain::forget(&name) {
                Ok(_) => dropped.forgotten += 1,
                Err(why) => dropped.left.push((name, Some(why))),
            }
        }
        self.accounts.remove(slug);
        self.hosts.retain(|_, host| host.account != slug);
        if self.default_account.as_deref() == Some(slug) {
            self.default_account = None;
        }
        dropped.removed = true;
        dropped
    }

    pub fn hosts_of(&self, account: &str) -> Vec<&str> {
        self.hosts
            .iter()
            .filter(|(_, h)| h.account == account)
            .map(|(name, _)| name.as_str())
            .collect()
    }

    pub fn me_for(&self, account: &str) -> Me {
        let mut me = self.me.clone();
        if let Some(over) = self.accounts.get(account).map(|a| &a.me) {
            if let Some(name) = &over.name {
                me.name = name.clone();
            }
            if let Some(email) = &over.email {
                me.email = email.clone();
            }
            if let Some(agent) = over.agent {
                me.agent = agent;
            }
        }
        me
    }

    pub fn bases(&self, account: &str, target: Option<&str>) -> Result<Vec<String>, String> {
        let entry = self
            .accounts
            .get(account)
            .ok_or_else(|| format!("no space is called {account}"))?;
        if let Some(url) = &entry.url {
            return Ok(vec![url.trim_end_matches('/').to_owned()]);
        }
        let mut hosts: Vec<(&str, &Host)> = self
            .hosts
            .iter()
            .filter(|(_, h)| h.account == account)
            .map(|(name, h)| (name.as_str(), h))
            .collect();
        if hosts.is_empty() {
            return Err(format!(
                "the space {account} has no address yet; set its url, or run p99 setup"
            ));
        }
        hosts.sort_by_key(|(name, _)| Some(*name) != target);
        Ok(hosts
            .into_iter()
            .map(|(name, _)| format!("https://{name}/_p99"))
            .collect())
    }

    pub fn has_base(&self, account: &str) -> bool {
        self.accounts.get(account).is_some_and(|a| a.url.is_some())
            || self.hosts.values().any(|h| h.account == account)
    }

    pub fn bases_through(&self, account: &str, host: &str) -> Result<Vec<String>, String> {
        if self.accounts.contains_key(account) && !self.has_base(account) {
            return Ok(vec![format!("https://{host}/_p99")]);
        }
        self.bases(account, Some(host))
    }

    fn has_inline_secret(&self) -> bool {
        self.accounts.values().any(|a| {
            [
                Some(&a.token),
                Some(&a.key),
                a.resend_key.as_ref(),
                a.apns_key.as_ref(),
                a.fcm_key.as_ref(),
                a.access_client_secret.as_ref(),
                a.code.as_ref(),
                a.authenticator.as_ref(),
                a.session.as_ref(),
            ]
            .into_iter()
            .flatten()
            .any(Secret::is_inline)
        })
    }
}

const SECRET_KEYS: [&str; 9] = [
    "session",
    "token",
    "key",
    "resend_key",
    "apns_key",
    "fcm_key",
    "access_client_secret",
    "code",
    "authenticator",
];

const KNOWN_KEYS: [&str; 50] = [
    "go_with",
    "font",
    "code_font",
    "waiting",
    "auto_update",
    "rail",
    "colour",
    "door",
    "session",
    "handle",
    "link",
    "leaving",
    "zone",
    "window",
    "oldest",
    "notifications",
    "look",
    "mode",
    "default_space",
    "me",
    "spaces",
    "projects",
    "hosts",
    "name",
    "email",
    "agent",
    "account_id",
    "token",
    "worker",
    "database",
    "database_id",
    "bucket",
    "key",
    "url",
    "app",
    "board",
    "resend_key",
    "mail_from",
    "apns_key",
    "apns_kid",
    "apns_team",
    "fcm_key",
    "access_client_id",
    "access_client_secret",
    "code",
    "authenticator",
    "space",
    "env",
    "file",
    "command",
];

fn keys_on(line: &str) -> Vec<String> {
    let part = |c: char| c.is_ascii_alphanumeric() || c == '_' || c == '-' || c == '"' || c == '\'';
    line.match_indices('=')
        .filter_map(|(at, _)| {
            let before = line[..at].trim_end();
            let start = before
                .char_indices()
                .rev()
                .find(|(_, c)| !part(*c))
                .map_or(0, |(i, c)| i + c.len_utf8());
            let name = before[start..].trim_matches(|c| c == '"' || c == '\'');
            (!name.is_empty()).then(|| name.to_owned())
        })
        .collect()
}

fn secret_values(text: &str) -> Vec<&str> {
    text.lines()
        .filter(|line| {
            keys_on(line)
                .iter()
                .any(|k| SECRET_KEYS.contains(&k.as_str()))
        })
        .flat_map(|line| {
            line.split(|c: char| c == '=' || c == '"' || c == '\'' || c == ',' || c.is_whitespace())
        })
        .filter(|part| part.len() >= 4 && !SECRET_KEYS.contains(part))
        .collect()
}

fn parse_error(file: &Path, text: &str, error: &toml::de::Error) -> String {
    let message = error.message().trim();
    let leaks = secret_values(text)
        .iter()
        .any(|value| message.contains(value));
    let Some(span) = error.span() else {
        return if leaks {
            format!("{}: not valid TOML", file.display())
        } else {
            format!("{}: {message}", file.display())
        };
    };
    let at = span.start.min(text.len());
    let number = text.as_bytes()[..at]
        .iter()
        .filter(|b| **b == b'\n')
        .count()
        + 1;
    let line = text.lines().nth(number - 1).unwrap_or("");
    let keys = keys_on(line);
    let secret = keys.iter().any(|k| SECRET_KEYS.contains(&k.as_str()));
    let place = match keys.first().filter(|k| KNOWN_KEYS.contains(&k.as_str())) {
        Some(key) => format!("{}: line {number}, key {key}", file.display()),
        None => format!("{}: line {number}", file.display()),
    };
    if secret || leaks {
        format!("{place}: not valid TOML; the value isn't shown")
    } else {
        format!("{place}: {message}")
    }
}

pub fn secret(value: &Secret) -> Result<String, String> {
    value.read()
}

pub fn token(account: &Account) -> Result<String, String> {
    match env::var("P99_TOKEN") {
        Ok(v) if !v.trim().is_empty() => Ok(v),
        _ => secret(&account.token),
    }
}

pub fn key(account: &Account, in_use: bool) -> Result<String, String> {
    key_from(env::var_os("P99_KEY").filter(|_| in_use), &account.key)
}

pub fn key_holder(config: &Config) -> Result<Option<String>, String> {
    holder_from(env::var_os("P99_KEY"), env::var_os("P99_KEY_SPACE"), config)
}

fn holder_from(
    given: Option<std::ffi::OsString>,
    bound: Option<std::ffi::OsString>,
    config: &Config,
) -> Result<Option<String>, String> {
    if given.is_none() {
        return Ok(None);
    }
    key_from(given, &Secret::default())?;
    Ok(match bound {
        Some(name) => name
            .into_string()
            .ok()
            .filter(|name| config.accounts.contains_key(name)),
        None => config.account(None).ok().map(|(name, _)| name.to_owned()),
    })
}

pub fn key_overridden(config: &Config, account: &str) -> bool {
    match key_holder(config) {
        Ok(holder) => holder.as_deref() == Some(account),
        Err(_) => true,
    }
}

fn key_from(given: Option<std::ffi::OsString>, configured: &Secret) -> Result<String, String> {
    let Some(given) = given else {
        return secret(configured);
    };
    match given.into_string() {
        Ok(v) if !v.trim().is_empty() => Ok(v),
        Ok(_) => Err("P99_KEY is set but empty; unset it or give the key".to_owned()),
        Err(_) => Err("P99_KEY isn't text; unset it or give the key".to_owned()),
    }
}

pub fn agent(flag: &Option<Option<String>>, me: &Me) -> (bool, Option<String>) {
    match agent_from(flag, env::var("P99_AGENT").ok().as_deref(), me) {
        (true, None) => (
            true,
            crate::agents::detected(|name| env::var_os(name).is_some_and(|v| !v.is_empty())),
        ),
        given => given,
    }
}

pub fn agent_from(
    flag: &Option<Option<String>>,
    variable: Option<&str>,
    me: &Me,
) -> (bool, Option<String>) {
    let from_env = match variable.map(str::trim) {
        None | Some("") => None,
        Some(word) if word == "0" || word.eq_ignore_ascii_case("false") => Some(None),
        Some(word) if word == "1" || word.eq_ignore_ascii_case("true") => Some(Some(None)),
        Some(label) => Some(Some(crate::card::via(label))),
    };
    let label = from_env.clone().flatten().flatten();
    match flag {
        Some(Some(given)) => (true, crate::card::via(given).or(label)),
        Some(None) => (true, label),
        None => match from_env {
            Some(Some(label)) => (true, label),
            Some(None) => (false, None),
            None => (me.agent, None),
        },
    }
}

fn exposed(file: &Path) -> Option<String> {
    let open = fs::metadata(file).is_ok_and(|m| crate::paths::exposed(file, &m));
    open.then(|| {
        if cfg!(unix) {
            format!(
                "{} holds a secret and others can read it; run chmod 600 on it",
                file.display()
            )
        } else {
            format!(
                "{} holds a secret and sits outside your user profile folder, where P99 can't tell who can read it; keep it under that folder",
                file.display()
            )
        }
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECRET: &str = "s3cr3t-Vq8Lm2Xw7Rk4";

    fn unreachable() -> Secret {
        Secret::Command(vec!["p99-secret-tool-that-must-never-run".into()])
    }
    const OTHER: &str = "s3cr3t-Hd5Tz1Pc9Ny6";

    fn broken(text: &str) -> String {
        let error = toml::from_str::<Config>(text)
            .err()
            .expect("the text is broken");
        parse_error(Path::new("config.toml"), text, &error)
    }

    fn account_with(line: &str) -> String {
        format!("[spaces.main]\naccount_id = \"a\"\n{line}\ndatabase_id = \"d\"\n")
    }

    fn hides(message: &str, secrets: &[&str]) {
        for secret in secrets {
            assert!(
                !message.contains(secret),
                "a secret reached the error: {message}"
            );
            assert!(
                !message.contains(&secret[..10]),
                "part of a secret reached the error: {message}"
            );
        }
    }

    #[test]
    fn a_broken_line_of_every_secret_key_names_line_and_key_never_the_value() {
        for key in [
            "token",
            "key",
            "resend_key",
            "access_client_secret",
            "code",
            "authenticator",
        ] {
            for line in [
                format!("{key} = \"{SECRET}"),
                format!("{key} = {SECRET}"),
                format!("{key} = \"{SECRET}\" x"),
                format!("{key} = 12{SECRET}"),
            ] {
                let message = broken(&account_with(&line));
                hides(&message, &[SECRET]);
                assert!(
                    message.starts_with(&format!("config.toml: line 3, key {key}: ")),
                    "{line}: {message}"
                );
                assert!(message.ends_with("the value isn't shown"), "{message}");
            }
        }
    }

    #[test]
    fn a_secret_of_the_wrong_type_is_not_quoted_back() {
        let message = broken(&account_with(&format!("token = [\"{SECRET}\"]")));
        hides(&message, &[SECRET]);
        assert!(
            message.starts_with("config.toml: line 3, key token: "),
            "{message}"
        );
        let message = broken(&account_with("token = true"));
        assert!(
            message.starts_with("config.toml: line 3, key token: "),
            "{message}"
        );
    }

    #[test]
    fn a_broken_line_with_two_values_hides_both_whichever_comes_first() {
        for line in [
            format!("token = \"{SECRET}\" key = \"{OTHER}\""),
            format!("key = \"{OTHER}\" token = \"{SECRET}"),
            format!("worker = \"p99\" token = \"{SECRET}\""),
            format!("worker = \"p99\", resend_key = {SECRET}"),
            format!("me = {{ name = \"Ada Lovelace\" }} key = \"{OTHER}\" token = {SECRET}"),
        ] {
            let message = broken(&account_with(&line));
            hides(&message, &[SECRET, OTHER]);
            assert!(
                message.starts_with("config.toml: line 3, key "),
                "{line}: {message}"
            );
            assert!(
                message.ends_with("the value isn't shown"),
                "{line}: {message}"
            );
        }
    }

    #[test]
    fn dotted_and_inline_secret_keys_are_hidden_too() {
        let message = broken(&format!(
            "spaces.main.account_id = \"a\"\nspaces.main.token = \"{SECRET}\n"
        ));
        hides(&message, &[SECRET]);
        assert!(
            message.starts_with("config.toml: line 2, key token: "),
            "{message}"
        );
        let message = broken(&format!(
            "[spaces.main]\naccount_id = \"a\"\nme = {{ name = \"Ada Lovelace\", token = {SECRET} }}\n"
        ));
        hides(&message, &[SECRET]);
        assert!(
            message.starts_with("config.toml: line 3, key me: "),
            "{message}"
        );
        assert!(message.ends_with("the value isn't shown"), "{message}");
    }

    #[test]
    fn a_secret_pasted_alone_on_a_line_is_never_named_as_a_key() {
        let message = broken(&format!("{}{SECRET}\n", account_with("token = \"\"")));
        hides(&message, &[SECRET]);
        assert!(message.starts_with("config.toml: line 5"), "{message}");
        let message = broken(&format!("{}{SECRET} = \n", account_with("token = \"\"")));
        hides(&message, &[SECRET]);
        assert!(message.starts_with("config.toml: line 5"), "{message}");
    }

    #[test]
    fn an_unterminated_multiline_secret_never_reaches_the_error() {
        let message = broken(&format!(
            "{}[hosts.\"example.com\"]\nspace = \"main\"\n",
            account_with(&format!("token = \"\"\"{SECRET}"))
        ));
        hides(&message, &[SECRET]);
        assert!(message.starts_with("config.toml: line "), "{message}");
        let message = broken(&account_with(&format!("token = [\n\"{SECRET}\" x\n]")));
        hides(&message, &[SECRET]);
        assert!(message.starts_with("config.toml: line 4"), "{message}");
    }

    #[test]
    fn an_old_site_host_still_reads_as_an_address_and_its_widget_settings_are_dropped() {
        let config: Config = toml::from_str(
            "[spaces.main]\n[hosts.\"shop.example.com\"]\nspace = \"main\"\ncorner = \"top-left\"\nfeed = true\nmask = [\"#card\"]\ncapture = \"off\"\n[hosts.\"shop.example.com\".theme]\naccent = \"#000\"\n[hosts.\"shop.example.com\".offset]\nx = 1\ny = 2\n",
        )
        .unwrap();
        assert_eq!(
            config.bases("main", None).unwrap(),
            ["https://shop.example.com/_p99"]
        );
        let saved = toml::to_string(&config).unwrap();
        assert!(saved.contains("space = \"main\""), "{saved}");
        for gone in ["corner", "feed", "mask", "capture", "theme", "offset"] {
            assert!(!saved.contains(gone), "{gone} in {saved}");
        }
    }

    #[test]
    fn a_broken_plain_line_keeps_its_line_key_and_reason() {
        let message = broken("[hosts.\"example.com\"]\nspace = 5\n");
        assert!(
            message.starts_with("config.toml: line 2, key space: "),
            "{message}"
        );
        assert!(!message.contains("not shown"), "{message}");
        let message = broken("[spaces.main]\nworker = 5\n");
        assert!(message.starts_with("config.toml: line 2"), "{message}");
        assert!(message.contains("worker"), "{message}");
        assert!(!message.contains("not shown"), "{message}");
    }

    #[test]
    fn keys_on_reads_every_key_of_a_line_and_survives_any_text() {
        assert_eq!(keys_on("token = \"a=b\" key = 1"), ["token", "a", "key"]);
        assert_eq!(keys_on("spaces.main.token = 1"), ["token"]);
        assert_eq!(keys_on("\"token\" = 1"), ["token"]);
        assert!(keys_on("é=ü = 1").is_empty());
        assert_eq!(keys_on("ünï_key = 1"), ["_key"]);
        assert!(keys_on("no equals here").is_empty());
        assert!(keys_on("= 1").is_empty());
    }

    #[test]
    fn a_spanless_error_hides_a_secret_it_quotes_and_keeps_any_other_reason() {
        use serde::de::Error as _;
        let text = account_with(&format!("token = \"{SECRET}\""));
        let quoted = toml::de::Error::custom(format!("invalid value {SECRET}"));
        assert!(quoted.span().is_none());
        let message = parse_error(Path::new("config.toml"), &text, &quoted);
        hides(&message, &[SECRET]);
        assert_eq!(message, "config.toml: not valid TOML");
        let plain = toml::de::Error::custom("missing field `account_id`");
        assert_eq!(
            parse_error(Path::new("config.toml"), &text, &plain),
            "config.toml: missing field `account_id`"
        );
    }

    fn named_keys(value: &toml::Value, path: &str, into: &mut Vec<String>) {
        let Some(table) = value.as_table() else {
            return;
        };
        let named = ["spaces", "projects", "hosts"].contains(&path);
        for (key, value) in table {
            if !named {
                into.push(key.clone());
            }
            named_keys(value, if named { "" } else { key }, into);
        }
    }

    #[test]
    fn every_key_a_config_writes_is_known_and_every_credential_is_secret() {
        let full = |s: &str| Some(s.to_owned());
        let mut config = Config {
            default_account: full("main"),
            me: Me {
                name: "Ada Lovelace".into(),
                email: "ada@example.com".into(),
                agent: true,
            },
            auto_update: true,
            window: Window {
                notifications: false,
                look: Look::Dark,
                font: Font::System,
                code_font: CodeFont::System,
                mode: WindowMode::Borderless,
                oldest: false,
                rail: Rail::Folded,
                waiting: Order::Newest,
                go_with: Builder::Codex,
            },
            ..Config::default()
        };
        config.door = Door {
            email: "ada@example.com".into(),
            token: "t".into(),
            address: String::new(),
        };
        config.accounts.insert(
            "main".into(),
            Account {
                name: full("Acme Co"),
                projects: [("Acme Co site".to_owned(), vec!["example.com".to_owned()])].into(),
                account_id: "a".into(),
                token: "t".into(),
                worker: "w".into(),
                database: "d".into(),
                database_id: "i".into(),
                bucket: "b".into(),
                key: "k".into(),
                url: full("https://example.com"),
                app: full("app.example.com"),
                board: full("https://p99.example.com/_p99"),
                resend_key: full("/run/p99/resend").map(Secret::File),
                mail_from: full("P99 <p99@example.com>"),
                apns_key: full("/run/p99/apns.p8").map(Secret::File),
                apns_kid: full("ABC123DEFG"),
                apns_team: full("TEAM123456"),
                fcm_key: full("/run/p99/fcm.json").map(Secret::File),
                session: full("s").map(Secret::Text),
                handle: full("acme"),
                link: full("self"),
                zone: full("Europe/Madrid"),
                access_client_id: full("c"),
                access_client_secret: Some(Secret::Command(vec![
                    "pass".into(),
                    "show".into(),
                    "access".into(),
                ])),
                code: full("P99_CODE").map(Secret::Env),
                authenticator: full("P99_AUTHENTICATOR").map(Secret::Env),
                leaving: vec![Leaving {
                    door: "https://door.example.com".into(),
                    handle: "acme".into(),
                }],
                me: AccountMe {
                    name: full("Grace Hopper"),
                    email: full("grace@example.com"),
                    agent: Some(true),
                },
                colour: Some(2),
            },
        );
        config.hosts.insert(
            "example.com".into(),
            Host {
                account: "main".into(),
            },
        );
        let value: toml::Value = toml::from_str(&toml::to_string(&config).unwrap()).unwrap();
        let mut keys = Vec::new();
        named_keys(&value, "", &mut keys);
        for key in &keys {
            assert!(
                KNOWN_KEYS.contains(&key.as_str()),
                "{key} isn't in KNOWN_KEYS"
            );
            let credential = [
                "token",
                "key",
                "secret",
                "code",
                "password",
                "authenticator",
                "session",
            ]
            .iter()
            .any(|word| key != "code_font" && key.contains(word));
            assert_eq!(
                credential,
                SECRET_KEYS.contains(&key.as_str()),
                "{key}: SECRET_KEYS is out of step"
            );
        }
        for key in SECRET_KEYS.iter().chain(KNOWN_KEYS.iter()) {
            assert!(
                keys.iter().any(|k| k == key),
                "{key} is listed but never written"
            );
        }
    }

    #[test]
    fn a_config_that_parses_still_loads() {
        let config: Config =
            toml::from_str(&account_with(&format!("token = \"{SECRET}\""))).unwrap();
        assert_eq!(config.accounts["main"].token, SECRET);
    }

    #[test]
    fn bases_put_the_target_first_and_ignore_an_old_env() {
        let config: Config = toml::from_str(
            r#"
            [me]
            name = "Ada Lovelace"
            email = "ada@example.com"

            [spaces.main]
            account_id = "a"
            token = ""
            me = { name = "Grace Hopper", email = "grace@example.org" }

            [spaces.custom]
            account_id = "b"
            token = ""
            url = "https://p99.example.org/_p99/"

            [hosts."dev.example.com"]
            space = "main"
            env = "dev"

            [hosts."a.example.com"]
            space = "main"

            [hosts."example.com"]
            space = "main"

            [hosts."example.org"]
            space = "custom"
            "#,
        )
        .unwrap();
        assert_eq!(
            config.bases("main", None).unwrap(),
            [
                "https://a.example.com/_p99",
                "https://dev.example.com/_p99",
                "https://example.com/_p99"
            ]
        );
        assert_eq!(
            config.bases("main", Some("dev.example.com")).unwrap(),
            [
                "https://dev.example.com/_p99",
                "https://a.example.com/_p99",
                "https://example.com/_p99"
            ]
        );
        assert_eq!(
            config.bases("custom", Some("example.org")).unwrap(),
            ["https://p99.example.org/_p99"]
        );
        let me = config.me_for("main");
        assert_eq!(
            (me.name.as_str(), me.email.as_str()),
            ("Grace Hopper", "grace@example.org")
        );
        assert_eq!(config.me_for("custom").email, "ada@example.com");
        assert_eq!(
            config.bases_through("main", "new.example.com").unwrap(),
            config.bases("main", Some("new.example.com")).unwrap()
        );
        assert_eq!(
            config.bases_through("custom", "new.example.org").unwrap(),
            ["https://p99.example.org/_p99"]
        );
        assert!(config.bases_through("gone", "new.example.com").is_err());
    }

    #[test]
    fn a_space_with_no_host_yet_reaches_its_worker_through_the_host_being_added() {
        let config: Config = toml::from_str(
            r#"
            [me]
            name = "Ada Lovelace"
            email = "ada@example.com"

            [spaces.fresh]
            account_id = "a"
            token = ""
            "#,
        )
        .unwrap();
        assert!(!config.has_base("fresh"));
        assert!(config.bases("fresh", None).is_err());
        assert_eq!(
            config.bases_through("fresh", "example.com").unwrap(),
            ["https://example.com/_p99"]
        );
    }

    #[test]
    fn p99_key_comes_first_over_an_inline_key_and_a_reference() {
        let given = |v: &str| Some(std::ffi::OsString::from(v));
        assert_eq!(
            key_from(given("from-env"), &"inline".into()).unwrap(),
            "from-env"
        );
        assert_eq!(
            key_from(given("from-env"), &unreachable()).unwrap(),
            "from-env"
        );
        assert_eq!(
            key_from(given(" padded "), &"inline".into()).unwrap(),
            " padded "
        );
    }

    #[test]
    fn without_p99_key_the_configured_key_is_used() {
        assert_eq!(key_from(None, &"inline".into()).unwrap(), "inline");
    }

    #[test]
    fn an_empty_p99_key_is_refused_without_the_configured_key() {
        for empty in ["", " ", "\t\n  "] {
            assert_eq!(
                key_from(Some(empty.into()), &"inline".into()).unwrap_err(),
                "P99_KEY is set but empty; unset it or give the key"
            );
            assert_eq!(
                key_from(Some(empty.into()), &unreachable()).unwrap_err(),
                "P99_KEY is set but empty; unset it or give the key"
            );
        }
    }

    fn accounts(default: Option<&str>, names: &[&str]) -> Config {
        let mut text = default
            .map(|d| format!("default_space = \"{d}\"\n"))
            .unwrap_or_default();
        for name in names {
            text.push_str(&format!(
                "[spaces.{name}]\naccount_id = \"{name}\"\ntoken = \"\"\n"
            ));
        }
        toml::from_str(&text).unwrap()
    }

    fn bound(name: &str) -> Option<std::ffi::OsString> {
        Some(name.into())
    }

    #[test]
    fn p99_key_belongs_to_the_default_account_unless_p99_key_account_names_one() {
        let account = Account {
            key: "inline".into(),
            ..Account::default()
        };
        assert_eq!(key(&account, false).unwrap(), "inline");
        let given = || Some(std::ffi::OsString::from("from-env"));
        let one = accounts(None, &["main"]);
        assert_eq!(holder_from(None, None, &one).unwrap(), None);
        assert_eq!(holder_from(None, bound("main"), &one).unwrap(), None);
        assert_eq!(
            holder_from(given(), None, &one).unwrap().as_deref(),
            Some("main")
        );
        let two = accounts(Some("other"), &["main", "other"]);
        assert_eq!(
            holder_from(given(), None, &two).unwrap().as_deref(),
            Some("other")
        );
        assert_eq!(
            holder_from(given(), bound("main"), &two)
                .unwrap()
                .as_deref(),
            Some("main")
        );
        assert_eq!(
            holder_from(given(), bound("other"), &two)
                .unwrap()
                .as_deref(),
            Some("other")
        );
    }

    #[test]
    fn an_empty_or_unknown_p99_key_account_binds_p99_key_to_no_account() {
        let given = || Some(std::ffi::OsString::from("from-env"));
        let two = accounts(Some("main"), &["main", "other"]);
        for name in ["", " ", "gone", "Main", " main", "main "] {
            assert_eq!(
                holder_from(given(), bound(name), &two).unwrap(),
                None,
                "{name:?}"
            );
        }
        assert_eq!(
            holder_from(given(), bound("main"), &accounts(None, &[])).unwrap(),
            None
        );
    }

    #[cfg(unix)]
    #[test]
    fn a_p99_key_account_that_is_not_text_binds_no_account() {
        use std::os::unix::ffi::OsStringExt;
        let two = accounts(Some("main"), &["main", "other"]);
        let raw = std::ffi::OsString::from_vec(vec![b'm', 0xff, b'n']);
        assert_eq!(
            holder_from(Some("from-env".into()), Some(raw), &two).unwrap(),
            None
        );
    }

    #[test]
    fn without_p99_key_account_and_no_default_account_p99_key_binds_none() {
        let given = || Some(std::ffi::OsString::from("from-env"));
        let two = accounts(None, &["main", "other"]);
        assert_eq!(holder_from(None, None, &two).unwrap(), None);
        assert_eq!(holder_from(given(), None, &two).unwrap(), None);
        assert_eq!(
            holder_from(given(), bound("other"), &two)
                .unwrap()
                .as_deref(),
            Some("other")
        );
        assert_eq!(
            holder_from(given(), None, &accounts(None, &[])).unwrap(),
            None
        );
        assert_eq!(
            holder_from(given(), None, &accounts(Some("gone"), &["main"])).unwrap(),
            None
        );
    }

    #[test]
    fn an_empty_p99_key_is_refused_whatever_account_it_names() {
        let two = accounts(Some("main"), &["main", "other"]);
        for name in [None, bound("main"), bound("other"), bound("gone")] {
            assert_eq!(
                holder_from(Some(" ".into()), name, &two).unwrap_err(),
                "P99_KEY is set but empty; unset it or give the key"
            );
        }
    }

    #[cfg(unix)]
    #[test]
    fn a_p99_key_that_is_not_text_is_refused_without_echoing_it() {
        use std::os::unix::ffi::OsStringExt;
        let raw = std::ffi::OsString::from_vec(vec![b'k', 0xff, b'y']);
        let why = key_from(Some(raw), &"inline".into()).unwrap_err();
        assert_eq!(why, "P99_KEY isn't text; unset it or give the key");
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("tmp")
            .join(format!("p99-config-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn written(dir: &Path, text: &str, mode: u32) -> PathBuf {
        let file = dir.join("config.toml");
        fs::write(&file, text).unwrap();
        #[cfg(unix)]
        {
            use std::os::unix::fs::PermissionsExt;
            fs::set_permissions(&file, fs::Permissions::from_mode(mode)).unwrap();
        }
        file
    }

    const INLINE: &str = r#"
        [spaces.main]
        account_id = "a"
        token = "cf-inline-token"
        key = { file = "/run/p99/key" }
        "#;

    const REFERENCES: &str = r#"
        [spaces.main]
        account_id = "a"
        token = { command = ["pass", "show", "cloudflare"] }
        key = { env = "P99_KEY_FOR_TESTS" }
        "#;

    #[cfg(unix)]
    #[test]
    fn a_config_holding_a_secret_others_can_read_is_refused() {
        let dir = scratch("readable");
        for mode in [0o644, 0o640, 0o604] {
            let file = written(&dir, INLINE, mode);
            assert_eq!(
                Config::load_from(&file).err().unwrap(),
                format!(
                    "{} holds a secret and others can read it; run chmod 600 on it",
                    file.display()
                )
            );
        }
        let file = written(&dir, INLINE, 0o600);
        assert_eq!(
            Config::load_from(&file).unwrap().accounts["main"].token,
            "cf-inline-token"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_readable_config_of_references_only_still_loads() {
        let dir = scratch("references");
        let file = written(&dir, REFERENCES, 0o644);
        let config = Config::load_from(&file).unwrap();
        assert_eq!(
            config.accounts["main"].token,
            Secret::Command(vec!["pass".into(), "show".into(), "cloudflare".into()])
        );
        assert_eq!(
            config.accounts["main"].key,
            Secret::Env("P99_KEY_FOR_TESTS".into())
        );
        assert!(!config.has_inline_secret());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn every_secret_keeps_its_source_through_a_save_and_a_load() {
        let dir = scratch("sources");
        let mut config: Config = toml::from_str(REFERENCES).unwrap();
        let account = config.accounts.get_mut("main").unwrap();
        account.resend_key = Some(Secret::File("~/.p99-resend".into()));
        account.access_client_secret = Some(Secret::Env("ACCESS_SECRET".into()));
        account.code = Some(Secret::Command(vec![
            "bw".into(),
            "get".into(),
            "p99".into(),
        ]));
        let file = dir.join("config.toml");
        config.save_to(&file).unwrap();
        let text = fs::read_to_string(&file).unwrap();
        assert!(!text.contains("cf-inline"), "{text}");
        let back = Config::load_from(&file).unwrap();
        let (was, now) = (&config.accounts["main"], &back.accounts["main"]);
        assert_eq!(was.token, now.token);
        assert_eq!(was.key, now.key);
        assert_eq!(was.resend_key, now.resend_key);
        assert_eq!(was.access_client_secret, now.access_client_secret);
        assert_eq!(was.code, now.code);
        assert!(!back.has_inline_secret());
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_secret_written_inline_beside_a_source_still_counts_as_inline() {
        let config: Config = toml::from_str(
            "[spaces.main]\naccount_id = \"a\"\ntoken = { env = \"T\" }\nkey = \"inline-key\"\n",
        )
        .unwrap();
        assert!(config.has_inline_secret());
    }

    #[test]
    fn an_old_config_with_a_licence_and_controller_still_loads_and_keeps_its_window_mode() {
        let old = format!(
            "license = \"P99-KEY\"\n[window]\nsounds = false\ncontroller = true\nmode = \"borderless\"\n{REFERENCES}"
        );
        let config: Config = toml::from_str(&old).unwrap();
        assert_eq!(config.window.mode, WindowMode::Borderless);
        assert!(!config.has_inline_secret());
        let written = toml::to_string(&config).unwrap();
        for gone in ["license", "controller", "sounds"] {
            assert!(!written.contains(gone), "{written}");
        }
        assert!(written.contains("mode = \"borderless\""), "{written}");
    }

    #[test]
    fn an_old_config_with_the_window_sketch_loads_and_saves_without_it() {
        let dir = scratch("old-sketch");
        let file = written(&dir, "[window]\nsounds = false\nsketch = true\n", 0o600);
        let config = Config::load_from(&file).unwrap();
        config.save_to(&file).unwrap();
        let text = fs::read_to_string(&file).unwrap();
        assert!(!text.contains("sketch"), "{text}");
        assert!(!text.contains("sounds"), "{text}");
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn malformed_toml_is_named_with_its_file() {
        let dir = scratch("malformed");
        let file = written(&dir, "key = \n", 0o600);
        let error = Config::load_from(&file).err().unwrap();
        assert!(
            error.starts_with(&format!("{}: ", file.display())),
            "{error}"
        );
        assert!(
            error.len() > file.display().to_string().len() + 2,
            "{error}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_config_that_cannot_be_read_is_named_with_its_file() {
        let dir = scratch("unreadable");
        let file = dir.join("config.toml");
        fs::create_dir_all(&file).unwrap();
        let error = Config::load_from(&file).err().unwrap();
        assert!(
            error.starts_with(&format!("{}: ", file.display())),
            "{error}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn a_missing_config_is_the_empty_default() {
        let dir = scratch("missing");
        let config = Config::load_from(&dir.join("config.toml")).unwrap();
        assert!(config.accounts.is_empty() && config.hosts.is_empty());
        let _ = fs::remove_dir_all(&dir);
    }

    fn marked(
        flag: Option<Option<&str>>,
        variable: Option<&str>,
        me: bool,
    ) -> (bool, Option<String>) {
        let flag = flag.map(|f| f.map(str::to_owned));
        let me = Me {
            agent: me,
            ..Me::default()
        };
        agent_from(&flag, variable, &me)
    }

    #[test]
    fn the_agent_flag_and_p99_agent_mark_with_or_without_a_label() {
        assert_eq!(marked(None, None, false), (false, None));
        assert_eq!(marked(None, None, true), (true, None));
        assert_eq!(marked(Some(None), None, false), (true, None));
        assert_eq!(
            marked(Some(Some("pci")), None, false),
            (true, Some("pci".into()))
        );
        assert_eq!(
            marked(None, Some("pci·catalog"), false),
            (true, Some("pci·catalog".into()))
        );
        assert_eq!(marked(None, Some("1"), false), (true, None));
        assert_eq!(marked(None, Some("true"), false), (true, None));
        assert_eq!(marked(None, Some("TRUE"), false), (true, None));
        assert_eq!(marked(None, Some(""), true), (true, None));
        assert_eq!(marked(None, Some("  "), false), (false, None));
        assert_eq!(marked(None, Some("0"), false), (false, None));
        assert_eq!(marked(None, Some("false"), false), (false, None));
    }

    #[test]
    fn p99_agent_zero_turns_off_the_configs_agent_mark() {
        assert_eq!(marked(None, Some("0"), true), (false, None));
        assert_eq!(marked(None, Some(" 0 "), true), (false, None));
        assert_eq!(marked(None, Some("false"), true), (false, None));
        assert_eq!(marked(None, Some("FALSE"), true), (false, None));
        assert_eq!(marked(None, Some(""), true), (true, None));
        assert_eq!(marked(Some(None), Some("0"), true), (true, None));
        assert_eq!(
            marked(Some(Some("pci")), Some("false"), false),
            (true, Some("pci".into()))
        );
    }

    #[test]
    fn p99_agent_zero_turns_off_an_accounts_agent_mark() {
        let config: Config = toml::from_str(
            r#"
            [me]
            name = "Ada Lovelace"
            email = "ada@example.com"

            [spaces.shop]
            account_id = "a"
            token = ""

            [spaces.shop.me]
            agent = true
            "#,
        )
        .unwrap();
        let me = config.me_for("shop");
        assert!(me.agent);
        assert_eq!(agent_from(&None, Some("0"), &me), (false, None));
        assert_eq!(agent_from(&None, None, &me), (true, None));
    }

    #[test]
    fn the_flag_label_wins_and_a_bare_flag_keeps_p99_agents_label() {
        assert_eq!(
            marked(Some(Some("cli")), Some("env"), false),
            (true, Some("cli".into()))
        );
        assert_eq!(
            marked(Some(None), Some("env"), false),
            (true, Some("env".into()))
        );
        assert_eq!(marked(Some(None), Some("0"), false), (true, None));
        assert_eq!(
            marked(Some(Some("")), Some("env"), false),
            (true, Some("env".into()))
        );
        assert_eq!(
            marked(Some(Some("x")), Some("0"), true),
            (true, Some("x".into()))
        );
    }

    #[test]
    fn a_label_is_cleaned_trimmed_and_cut_at_eighty_characters() {
        let long = "é".repeat(100);
        let (agent, via) = marked(Some(Some(&long)), None, false);
        assert!(agent);
        assert_eq!(via.as_deref().map(|v| v.chars().count()), Some(80));
        assert_eq!(
            marked(Some(Some(" a\u{1}b\u{202e} ")), None, false),
            (true, Some("ab".into()))
        );
        assert_eq!(marked(None, Some("\u{7}"), false), (true, None));
    }

    const LEGACY_TEXT: &str = r#"
        default_account = "main"

        [accounts.main]
        account_id = "a"
        token = ""

        [hosts."example.com"]
        account = "main"
        env = "production"
        "#;

    #[test]
    fn a_host_with_no_space_is_refused() {
        let none = "[hosts.\"x.example.com\"]\nenv = \"production\"\n";
        let file = written(&scratch("no-space"), none, 0o600);
        let error = Config::load_from(&file).err().unwrap();
        assert!(
            error.contains("the host x.example.com names no space"),
            "{error}"
        );
    }

    #[test]
    fn old_keys_are_found_by_name_with_their_new_names() {
        assert_eq!(
            old_keys(LEGACY_TEXT),
            vec![
                "default_account is now default_space",
                "[accounts.main] is now [spaces.main]",
                "account = under [hosts.example.com] is now space =",
            ]
        );
        assert!(old_keys("default_space = \"main\"\n[spaces.main]\n").is_empty());
        assert!(old_keys("not toml [").is_empty());
    }

    #[test]
    fn a_config_with_old_keys_is_refused_naming_each() {
        let dir = scratch("old-keys");
        let file = written(&dir, LEGACY_TEXT, 0o600);
        let error = Config::load_from(&file).err().unwrap();
        assert!(error.contains("before 1.14.0"), "{error}");
        assert!(
            error.contains("default_account is now default_space"),
            "{error}"
        );
        assert!(
            error.contains("[accounts.main] is now [spaces.main]"),
            "{error}"
        );
        assert!(
            error.contains("account = under [hosts.example.com] is now space ="),
            "{error}"
        );
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn spaces_read_their_name_and_projects_and_write_them_back() {
        let text = r#"
            [spaces.acme]
            name = "Acme Co"
            account_id = "a"
            token = ""

            [spaces.acme.projects]
            "Example site" = ["example.com"]
            Kiosk = ["kiosk.example.com"]

            [hosts."example.com"]
            space = "acme"
            "#;
        let config: Config = toml::from_str(text).unwrap();
        let acme = &config.accounts["acme"];
        assert_eq!(acme.title("acme"), "Acme Co");
        assert_eq!(acme.project_of("example.com"), Some("Example site"));
        assert_eq!(acme.project_of("elsewhere.com"), None);
        assert_eq!(acme.project_named("kiosk"), Some("Kiosk"));
        let bare = Account::default();
        assert_eq!(bare.title("initech"), "initech");
        let written = toml::to_string(&config).unwrap();
        let again: Config = toml::from_str(&written).unwrap();
        assert_eq!(again.accounts["acme"].projects, acme.projects);
        assert_eq!(again.accounts["acme"].name, acme.name);
    }

    #[test]
    fn placing_a_host_moves_it_between_projects_and_renaming_keeps_its_hosts() {
        let mut space = Account::default();
        space.place("a.example.com", "Shop");
        space.place("b.example.com", "shop");
        assert_eq!(space.projects.len(), 1);
        assert_eq!(space.projects["Shop"], ["a.example.com", "b.example.com"]);
        space.place("a.example.com", "Blog");
        assert_eq!(space.projects["Shop"], ["b.example.com"]);
        assert_eq!(space.projects["Blog"], ["a.example.com"]);
        space.rename_project("blog", "Notes");
        assert_eq!(space.project_of("a.example.com"), Some("Notes"));
        assert!(!space.projects.contains_key("Blog"));
        space.unplace("b.example.com");
        assert!(space.projects["Shop"].is_empty());
        space.rename_project("gone", "Other");
        assert!(!space.projects.contains_key("Other"));
    }

    #[test]
    fn a_hosts_project_comes_from_its_spaces_mapping() {
        let config: Config = toml::from_str(
            r#"
            [spaces.a]
            account_id = "1"
            token = ""
            [spaces.a.projects]
            Shop = ["x.example.com"]
            [hosts."x.example.com"]
            space = "a"
            [hosts."y.example.com"]
            space = "a"
            "#,
        )
        .unwrap();
        assert_eq!(config.project_of_host("x.example.com"), Some("Shop"));
        assert_eq!(config.project_of_host("y.example.com"), None);
        assert_eq!(config.project_of_host("z.example.com"), None);
    }

    #[test]
    fn the_space_errors_and_a_bare_space_flag_say_space() {
        let none = accounts(None, &[]);
        assert_eq!(
            none.account(None).err().unwrap(),
            "no space yet; run p99 setup"
        );
        let two = accounts(None, &["a", "b"]);
        assert_eq!(
            two.account(None).err().unwrap(),
            "several spaces; name one with --space"
        );
        assert_eq!(
            two.account(Some("c")).err().unwrap(),
            "no space is called c"
        );
        assert_eq!(
            two.account(Some(WHOLE)).err().unwrap(),
            "--space names a space here; p99 spaces lists them"
        );
        assert_eq!(two.bases("c", None).err().unwrap(), "no space is called c");
    }
}

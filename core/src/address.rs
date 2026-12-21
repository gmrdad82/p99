use crate::config::{Account, Config};

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Address {
    Own(String),
    Site(String),
    WorkersDev(String),
}

impl Address {
    pub fn host(&self) -> &str {
        match self {
            Address::Own(host) | Address::Site(host) | Address::WorkersDev(host) => host,
        }
    }

    pub fn url(&self) -> String {
        match self {
            Address::Site(host) => format!("https://{host}/_p99"),
            _ => format!("https://{}/", self.host()),
        }
    }

    pub fn binding(&self) -> String {
        match self {
            Address::Site(host) => format!("{host}/_p99"),
            _ => self.host().to_owned(),
        }
    }
}

pub fn own(account: &Account, sites: &[&str]) -> Result<Option<Address>, String> {
    let Some(raw) = account.app.as_deref() else {
        return Ok(None);
    };
    let host = raw.trim().trim_end_matches('.').to_ascii_lowercase();
    if !is_hostname(&host) {
        return Err(format!(
            "app = \"{raw}\" is not a host name; give a host such as p99.example.com"
        ));
    }
    let site = sites.iter().any(|h| h.eq_ignore_ascii_case(&host));
    Ok(Some(if site {
        Address::Site(host)
    } else {
        Address::Own(host)
    }))
}

pub fn is_hostname(host: &str) -> bool {
    host.contains('.')
        && host.len() <= 253
        && host.split('.').all(|label| {
            !label.is_empty()
                && label.len() <= 63
                && !label.starts_with('-')
                && !label.ends_with('-')
                && label
                    .bytes()
                    .all(|b| b.is_ascii_lowercase() || b.is_ascii_digit() || b == b'-')
        })
}

pub fn page(config: &Config, space: &str) -> Result<String, String> {
    let account = config
        .accounts
        .get(space)
        .ok_or_else(|| format!("no space is called {space}"))?;
    if let Some(address) = own(account, &config.hosts_of(space))? {
        return Ok(address.url());
    }
    let base = config.bases(space, None)?.swap_remove(0);
    Ok(if base.ends_with("/_p99") {
        base
    } else {
        format!("{base}/_p99")
    })
}

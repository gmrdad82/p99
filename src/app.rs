use serde_json::json;

use crate::cli::Global;
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config};
pub use p99::address::Address;
use p99::address::own;

pub const NO_SUBDOMAIN: &str = "the Cloudflare account has no workers.dev subdomain, so the P99 page has no address; pick one in the Cloudflare dashboard (Workers & Pages) or set app = \"<host>\" for the space in the config, then run p99 deploy";

pub fn address(
    cf: &Cloudflare,
    account: &Account,
    sites: &[&str],
) -> Result<Option<Address>, String> {
    if let Some(found) = own(account, sites)? {
        return Ok(Some(found));
    }
    Ok(cf
        .subdomain(&account.account_id)?
        .map(|sub| Address::WorkersDev(format!("{}.{sub}.workers.dev", account.worker))))
}

pub fn name_workers_dev(
    cf: &Cloudflare,
    space: &str,
    account: &Account,
) -> Result<Option<Address>, String> {
    let slug: String = space
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() { c } else { '-' })
        .collect();
    let slug = slug.trim_matches('-');
    let tail: String = account.account_id.chars().take(6).collect();
    for name in [format!("{slug}-p99"), format!("{slug}-p99-{tail}")] {
        if cf.name_subdomain(&account.account_id, &name).is_ok() {
            return Ok(cf
                .subdomain(&account.account_id)?
                .map(|sub| Address::WorkersDev(format!("{}.{sub}.workers.dev", account.worker))));
        }
    }
    Ok(None)
}

pub fn run(global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    let (name, account) = config.account(global.account.as_deref())?;
    let found = match own(account, &config.hosts_of(name))? {
        Some(found) => found,
        None => {
            let cf = Cloudflare::new(&crate::config::token(account)?);
            address(&cf, account, &[])?.ok_or(NO_SUBDOMAIN)?
        }
    };
    if global.json {
        println!(
            "{}",
            json!({ "space": name, "app": found.url(), "own": !matches!(found, Address::WorkersDev(_)) })
        );
    } else {
        println!("{}", found.url());
    }
    Ok(())
}

pub fn switch(config: &Config, here: &str) -> Option<String> {
    config.accounts.get(here)?;
    let spaces: Vec<_> = config
        .accounts
        .iter()
        .filter_map(|(slug, a)| {
            let address = own(a, &config.hosts_of(slug)).ok()??;
            Some(json!({ "slug": slug, "name": a.title(slug), "url": address.url() }))
        })
        .collect();
    (spaces.len() > 1).then(|| json!({ "spaces": spaces }).to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn switch_lists_every_space_with_a_page() {
        let mut config = Config::default();
        for (slug, name, app) in [
            ("a", "Alpha", Some("p99.example.com")),
            ("b", "", Some("p99.example.org.")),
            ("c", "Gamma", None),
        ] {
            let account = Account {
                name: (!name.is_empty()).then(|| name.into()),
                app: app.map(Into::into),
                ..Account::default()
            };
            config.accounts.insert(slug.into(), account);
        }
        let list: serde_json::Value = serde_json::from_str(&switch(&config, "a").unwrap()).unwrap();
        assert_eq!(
            list,
            json!({ "spaces": [
                { "slug": "a", "name": "Alpha", "url": "https://p99.example.com/" },
                { "slug": "b", "name": "b", "url": "https://p99.example.org/" },
            ] })
        );
        let site = crate::config::Host {
            account: "b".into(),
        };
        config.hosts.insert("p99.example.org".into(), site);
        let mounted: serde_json::Value =
            serde_json::from_str(&switch(&config, "a").unwrap()).unwrap();
        assert_eq!(mounted["spaces"][1]["url"], "https://p99.example.org/_p99");
        config.accounts.remove("b");
        assert_eq!(switch(&config, "a"), None);
        assert_eq!(switch(&config, "z"), None);
    }
    use std::io::{BufRead, BufReader, Read, Write};
    use std::net::TcpListener;
    use std::sync::{Arc, Mutex};

    type Seen = Arc<Mutex<Vec<(String, String, String)>>>;

    fn stub(answer: fn(&str, &str) -> String) -> (String, Seen) {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let base = format!("http://{}", listener.local_addr().unwrap());
        let seen: Seen = Arc::default();
        let log = seen.clone();
        std::thread::spawn(move || {
            for stream in listener.incoming() {
                let mut stream = stream.unwrap();
                let mut reader = BufReader::new(stream.try_clone().unwrap());
                let mut line = String::new();
                reader.read_line(&mut line).unwrap();
                let mut parts = line.split_whitespace();
                let method = parts.next().unwrap_or_default().to_owned();
                let path = parts.next().unwrap_or_default().to_owned();
                let mut length = 0;
                let mut chunked = false;
                loop {
                    let mut header = String::new();
                    reader.read_line(&mut header).unwrap();
                    if header.trim().is_empty() {
                        break;
                    }
                    let (k, v) = header.split_once(':').unwrap_or_default();
                    if k.eq_ignore_ascii_case("content-length") {
                        length = v.trim().parse().unwrap_or(0);
                    }
                    if k.eq_ignore_ascii_case("transfer-encoding") {
                        chunked = v.trim().eq_ignore_ascii_case("chunked");
                    }
                }
                let mut body = vec![0; length];
                reader.read_exact(&mut body).unwrap();
                while chunked {
                    let mut size = String::new();
                    reader.read_line(&mut size).unwrap();
                    let n = usize::from_str_radix(size.trim(), 16).unwrap_or(0);
                    let mut chunk = vec![0; n + 2];
                    reader.read_exact(&mut chunk).unwrap();
                    body.extend_from_slice(&chunk[..n]);
                    chunked = n > 0;
                }
                let body = String::from_utf8_lossy(&body).into_owned();
                let reply = answer(&method, &path);
                log.lock().unwrap().push((method, path, body));
                let _ = write!(
                    stream,
                    "HTTP/1.1 200 OK\r\ncontent-type: application/json\r\ncontent-length: {}\r\nconnection: close\r\n\r\n{reply}",
                    reply.len()
                );
            }
        });
        (base, seen)
    }

    fn cloudflare(method: &str, path: &str) -> String {
        match (method, path) {
            ("GET", "/accounts/a1/workers/subdomain") => {
                r#"{"success":true,"result":{"subdomain":"example"}}"#
            }
            ("GET", p) if p.starts_with("/zones/z1/workers/routes") => {
                r#"{"success":true,"result":[]}"#
            }
            _ => r#"{"success":true,"result":{}}"#,
        }
        .to_owned()
    }

    fn account(app: Option<&str>) -> Account {
        Account {
            account_id: "a1".into(),
            worker: "p99".into(),
            app: app.map(str::to_owned),
            ..Default::default()
        }
    }

    #[test]
    fn deploy_gives_the_page_its_workers_dev_address_or_attaches_the_own_host() {
        let (base, seen) = stub(cloudflare);
        let cf = Cloudflare::at("t", &base);
        let plain = address(&cf, &account(None), &[]).unwrap().unwrap();
        assert_eq!(plain, Address::WorkersDev("p99.example.workers.dev".into()));
        assert_eq!(plain.url(), "https://p99.example.workers.dev/");
        let open = |zones: &[crate::cloudflare::Named], address: &Address| {
            let snap = crate::setup::Snapshot::of(&cf, "a1", zones.to_vec());
            let placed = crate::setup::place_app(&snap, "p99", address).unwrap();
            crate::setup::open_placed(&snap, "p99", address, placed).unwrap()
        };
        open(&[], &plain);
        let zones = [crate::cloudflare::Named {
            id: "z1".into(),
            name: "example.com".into(),
        }];
        let before = seen.lock().unwrap().len();
        let own = address(&cf, &account(Some("P99.Example.com")), &[])
            .unwrap()
            .unwrap();
        assert_eq!(own, Address::Own("p99.example.com".into()));
        assert_eq!(seen.lock().unwrap().len(), before);
        open(&zones, &own);
        let calls = seen.lock().unwrap().clone();
        let enabled = calls
            .iter()
            .find(|c| c.0 == "POST" && c.1 == "/accounts/a1/workers/scripts/p99/subdomain")
            .unwrap();
        let body =
            |c: &(String, String, String)| serde_json::from_str::<serde_json::Value>(&c.2).unwrap();
        assert_eq!(body(enabled)["enabled"], true);
        let attached = calls
            .iter()
            .find(|c| c.0 == "PUT" && c.1 == "/accounts/a1/workers/domains")
            .unwrap();
        assert_eq!(body(attached)["hostname"], "p99.example.com");
        assert_eq!(body(attached)["zone_id"], "z1");
        assert!(
            !calls
                .iter()
                .any(|c| c.0 == "POST" && c.2.contains("p99.example.com/*"))
        );
        let shop = account(Some("Shop.Example.com"));
        assert_eq!(
            address(&cf, &shop, &[]).unwrap().unwrap(),
            Address::Own("shop.example.com".into())
        );
        let site = address(&cf, &shop, &["shop.example.com"]).unwrap().unwrap();
        assert_eq!(site, Address::Site("shop.example.com".into()));
        assert_eq!(site.url(), "https://shop.example.com/_p99");
        assert_eq!(site.binding(), "shop.example.com/_p99");
        assert_eq!(own.binding(), "p99.example.com");
        open(&zones, &site);
        let calls = seen.lock().unwrap().clone();
        let patterns: Vec<String> = calls
            .iter()
            .filter(|c| c.0 == "POST" && c.1 == "/zones/z1/workers/routes")
            .map(|c| body(c)["pattern"].as_str().unwrap().to_owned())
            .collect();
        assert_eq!(patterns, ["shop.example.com/_p99"]);
        assert!(address(&cf, &account(Some("not a host")), &[]).is_err());
    }
}

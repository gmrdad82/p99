use serde_json::{Value, json};
use sha2::{Digest, Sha256};

use crate::cli::Global;
use crate::cloudflare::Cloudflare;
use crate::config::{Account, Config};
use crate::wire::out;

pub const STORE: &str = "p99-profiles";
const SCHEMA: &str = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/worker/profiles.sql"));
const LINK: &str = "INSERT INTO spaces (slug, key_hash, rank) VALUES (?1, ?2, (SELECT coalesce(max(rank) + 1, 0) FROM spaces)) ON CONFLICT (slug) DO UPDATE SET key_hash = excluded.key_hash";
const DOOR_SPACE: &str = "INSERT INTO door_spaces (handle, slug, name, url, updated_at) VALUES (?1, ?2, ?3, ?4, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT (slug) DO UPDATE SET handle = excluded.handle, name = excluded.name, url = excluded.url, updated_at = excluded.updated_at";
const ASK: &str = "INSERT INTO member_checks (slug, url) VALUES (?1, ?2) ON CONFLICT (slug) DO UPDATE SET url = excluded.url";
const SIGN_PUBLIC: &str = "SELECT value FROM settings WHERE key = 'sign_public'";
const KEEP_PUBLIC: &str = "INSERT INTO settings (key, value, updated_at) VALUES ('sign_public', ?1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at";

#[derive(clap::Args)]
pub struct ProfileArgs {
    #[arg(long, help = "your name, shown beside your cards and comments")]
    pub name: Option<String>,
    #[arg(
        long,
        help = "your username, such as ada.lovelace; one e-mail holds it in every space"
    )]
    pub username: Option<String>,
    #[arg(
        long,
        value_name = "file",
        help = "your picture: a PNG, JPEG or WebP of at most 256 KB"
    )]
    pub picture: Option<std::path::PathBuf>,
    #[arg(
        long,
        conflicts_with = "picture",
        help = "remove your picture; P99 shows your marble again"
    )]
    pub no_picture: bool,
    #[arg(
        long,
        value_name = "smart|manual",
        value_parser = sorts(),
        help = "how your spaces are listed: smart (active in the last 14 days first, newest first, then the forgotten ones, with no activity in 14 days, by open cards) or manual, in your own order"
    )]
    pub sort_spaces: Option<String>,
    #[arg(
        long,
        value_name = "smart|manual",
        value_parser = sorts(),
        help = "how each space's projects are listed: smart (active in the last 14 days first, newest first, then the forgotten ones, with no activity in 14 days, by open cards) or manual, in your own order"
    )]
    pub sort_projects: Option<String>,
    #[arg(
        long,
        value_name = "slugs",
        value_delimiter = ',',
        help = "your own order of spaces, by slug and comma-separated, such as main,shop"
    )]
    pub space_order: Option<Vec<String>>,
}

pub fn run(args: &ProfileArgs, global: &Global) -> Result<(), String> {
    let config = Config::load()?;
    let named = match &global.account {
        Some(name) => Some(crate::cli::account_of(&config, global).map(|_| name.as_str())?),
        None => None,
    };
    let local = crate::local::Local::open();
    let order = local
        .kept_profile()
        .map(|kept| p99::profile::Profile::read(&kept["profile"]).space_order)
        .unwrap_or_default();
    let places = p99::profile::places(&config, named, &order)?;
    let bytes = match &args.picture {
        Some(path) => {
            let bytes =
                std::fs::read(path).map_err(|e| format!("cannot read {}: {e}", path.display()))?;
            let kind = p99::profile::picture_type(&bytes)
                .ok_or_else(|| format!("{} is not a PNG, JPEG or WebP image", path.display()))?;
            Some((kind, bytes))
        }
        None => None,
    };
    let word = |w: &Option<String>| {
        w.as_deref()
            .map(|w| p99::profile::Sort::from_word(w).word())
    };
    let names = local.space_names();
    let asked: Option<Vec<String>> = args.space_order.as_ref().map(|order| {
        order
            .iter()
            .map(|slug| p99::colours::server_slug(&config, &names, slug).to_owned())
            .collect()
    });
    let change = p99::profile::Change {
        name: args.name.as_deref(),
        username: args.username.as_deref(),
        sort_spaces: word(&args.sort_spaces),
        sort_projects: word(&args.sort_projects),
        space_order: asked.as_deref(),
        space_colours: None,
        picture: bytes
            .as_ref()
            .map(|(kind, bytes)| (*kind, bytes.as_slice())),
        no_picture: args.no_picture,
    };
    let mine = p99::profile::ask(&config, Some(&local), &places, &change, &global.agent)
        .map_err(|missed| missed.said)?;
    let at = p99::card::iso(p99::client::now());
    let _ = local.keep_profile(&mine.value, mine.from.word(), &at);
    let space = mine.from.word().to_owned();
    let profile = mine.value;
    for skipped in &mine.skipped {
        eprintln!("skipped {skipped}");
    }
    let sort = |key: &str| p99::profile::Sort::read(&profile[key]).said().to_owned();
    let order: Vec<String> = profile["space_order"]
        .as_array()
        .map(|a| {
            a.iter()
                .filter_map(|v| v.as_str().map(str::to_owned))
                .collect()
        })
        .unwrap_or_default();
    let shared = p99::door::token_of(&config).map(|_| config.door.email.clone());
    if global.json {
        return crate::cli::print_json(&json!({
            "space": space,
            "email": profile["email"],
            "name": profile["name"],
            "username": profile["username"],
            "avatar": profile["avatar"],
            "sort_spaces": sort("sort_spaces"),
            "sort_projects": sort("sort_projects"),
            "space_order": order,
            "space_colours": p99::profile::Profile::read(&profile).space_colours,
            "signed_in": {
                "shared": shared,
                "spaces": config.accounts.keys().collect::<Vec<_>>(),
            },
        }));
    }
    let whence = if space == p99::profile::SHARED {
        "from the shared sign-in".to_owned()
    } else {
        format!("in the space {space}")
    };
    out!(
        "{} @{} <{}> {whence}",
        profile["name"].as_str().unwrap_or(""),
        profile["username"].as_str().unwrap_or(""),
        profile["email"].as_str().unwrap_or("")
    );
    out!(
        "signed in: {}",
        match &shared {
            Some(email) if config.accounts.is_empty() =>
                format!("at the shared sign-in as {email}"),
            Some(email) => format!(
                "at the shared sign-in as {email}, and {}",
                crate::signin::through(&config)
            ),
            None => crate::signin::through(&config),
        }
    );
    out!(
        "picture: {}",
        if profile["avatar"].is_null() {
            "none"
        } else {
            "set"
        }
    );
    out!(
        "spaces: {}{}; projects: {}",
        sort("sort_spaces"),
        if order.is_empty() {
            String::new()
        } else {
            format!(" ({})", order.join(", "))
        },
        sort("sort_projects")
    );
    Ok(())
}

fn sorts() -> clap::builder::PossibleValuesParser {
    use clap::builder::PossibleValue;
    clap::builder::PossibleValuesParser::new([
        PossibleValue::new("smart"),
        PossibleValue::new("manual"),
        PossibleValue::new("activity").hide(true),
    ])
}

fn hash(key: &str) -> String {
    p99::sign::hex(&Sha256::digest(key.as_bytes()))
}

pub(crate) fn env(name: &str) -> Option<String> {
    std::env::var(name)
        .ok()
        .map(|v| v.trim().to_owned())
        .filter(|v| !v.is_empty())
}

pub fn sign_key() -> Result<(String, String), String> {
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use ring::signature::KeyPair;
    let mut seed = [0u8; 32];
    p99::random::random(&mut seed)?;
    let pair = ring::signature::Ed25519KeyPair::from_seed_unchecked(&seed)
        .map_err(|_| "could not make the profile store's signing key".to_owned())?;
    let x = URL_SAFE_NO_PAD.encode(pair.public_key().as_ref());
    let jwk = json!({ "kty": "OKP", "crv": "Ed25519", "d": URL_SAFE_NO_PAD.encode(seed), "x": x });
    Ok((jwk.to_string(), x))
}

fn first_value(rows: &[Value]) -> Option<String> {
    rows.first()
        .and_then(|r| r["value"].as_str())
        .filter(|v| !v.is_empty())
        .map(str::to_owned)
}

fn keep_store_keys(
    cf: &Cloudflare,
    account: &str,
    db: &str,
    notes: &mut Vec<String>,
) -> Result<(), String> {
    let held = cf.secrets(account, STORE)?;
    if !held.iter().any(|n| n == "CODE_PEPPER") {
        cf.put_secret(account, STORE, "CODE_PEPPER", &crate::setup::new_key()?)?;
        notes.push("the profile store keys its sign-in limits with a secret of its own".to_owned());
    }
    let public = first_value(&cf.query(account, db, SIGN_PUBLIC, &[])?);
    if public.is_none() || !held.iter().any(|n| n == "SIGN_KEY") {
        let (jwk, x) = sign_key()?;
        cf.put_secret(account, STORE, "SIGN_KEY", &jwk)?;
        cf.query(account, db, KEEP_PUBLIC, &[json!(x)])?;
        notes.push(
            "the profile store signs its member checks with a new key; every space takes its public half on its next deploy".to_owned(),
        );
    }
    Ok(())
}

fn put_store(
    cf: &Cloudflare,
    slug: &str,
    space: &Account,
    host: &str,
    notes: &mut Vec<String>,
) -> Result<String, String> {
    let account = space.account_id.as_str();
    let db = crate::setup::ensure_database(cf, account, "", STORE)?;
    crate::setup::ensure_bucket(cf, account, STORE)?;
    cf.query(account, &db.id, SCHEMA, &[])?;
    let mut bindings = vec![
        json!({ "type": "d1", "name": "DB", "database_id": db.id }),
        json!({ "type": "r2_bucket", "name": "BUCKET", "bucket_name": STORE }),
        json!({ "type": "plain_text", "name": "VERSION", "text": p99::lane::WEB }),
        json!({ "type": "plain_text", "name": "BUNDLE", "text": crate::bundle::stamp() }),
        json!({ "type": "plain_text", "name": "HOLDER", "text": slug }),
    ];
    let held = cf.bindings(account, &space.worker)?.unwrap_or_default();
    if let Some(rate) = crate::setup::find_binding(&held, "ratelimit", Some("RATE")) {
        bindings.push(rate.clone());
    }
    let sender = match &space.mail_from {
        Some(from) => Some(from.clone()),
        None => cf
            .query(
                account,
                &space.database_id,
                "SELECT sender FROM mail WHERE id = 1 AND provider = 'resend'",
                &[],
            )
            .ok()
            .and_then(|rows| {
                rows.first()
                    .and_then(|r| r["sender"].as_str().map(str::to_owned))
            }),
    };
    match &sender {
        Some(from) => {
            bindings.push(json!({ "type": "plain_text", "name": "MAIL_FROM", "text": from }))
        }
        None => notes.push(
            "the profile store has no sender, so sign-in codes are not mailed: set one with p99 email set, then deploy again".to_owned(),
        ),
    }
    let front = env("P99_DOOR_HOST").map(|h| h.to_ascii_lowercase());
    if let Some(front) = &front {
        bindings.push(json!({ "type": "plain_text", "name": "DOOR_HOST", "text": front }));
        bindings.push(json!({ "type": "plain_text", "name": "HTTPS_ONLY", "text": "1" }));
    }
    cf.upload(
        account,
        STORE,
        crate::bundle::STORE_MAIN,
        &bindings,
        None,
        &crate::bundle::store_modules(),
    )?;
    notes.push(format!(
        "uploaded the profile store {STORE} with its D1 and R2"
    ));
    cf.put_schedules(account, STORE, &[crate::cloudflare::CRON])?;
    keep_store_keys(cf, account, &db.id, notes)?;
    notes.push("the profile store backs up daily into its own R2, keeping the last 14".to_owned());
    if let Some(key) = env("P99_RESEND_KEY") {
        cf.put_secret(account, STORE, "RESEND_API_KEY", &key)?;
        notes.push("the sign-in at the profile store mails its codes through Resend".to_owned());
    }
    let relayed = crate::setup::push_keys(cf, account, STORE, space)?;
    if relayed.is_empty() {
        notes.push(
            "the profile store holds no push key, so it forwards no banners for the spaces that linked themselves: set apns_key, apns_kid and apns_team, or fcm_key, under this space in the config and deploy again".to_owned(),
        );
    }
    for line in relayed {
        notes.push(format!(
            "the profile store forwards the banners of the spaces that linked themselves: {line}"
        ));
    }
    let domains = cf.domains(account)?;
    let unserved: Vec<&str> = [Some(host), front.as_deref()]
        .into_iter()
        .flatten()
        .filter(|h| !domains.iter().any(|(_, d, s)| d == h && s == STORE))
        .collect();
    if !unserved.is_empty() {
        let zones = cf.zones(account)?;
        for h in &unserved {
            let zone = crate::cloudflare::zone_for(&zones, h)?;
            cf.attach_domain(account, &zone.id, h, STORE)?;
        }
    }
    if unserved.contains(&host) {
        notes.push(format!("the profile store answers on {host}"));
    }
    if let Some(front) = &front {
        notes.push(format!("the shared board answers on {front}"));
    }
    Ok(db.id)
}

fn find_store(cf: &Cloudflare) -> Result<(String, String), String> {
    for account in cf.accounts()? {
        if let Some(db) = cf
            .databases(&account.id)?
            .into_iter()
            .find(|d| d.name == STORE)
        {
            return Ok((account.id, db.id));
        }
    }
    Err(format!(
        "P99_PROFILES_TOKEN reaches no D1 called {STORE}; deploy the space that holds the profile store first"
    ))
}

pub struct Store {
    pub token: String,
    pub account: String,
    pub database: String,
}

pub fn store(config: &Config) -> Result<Option<Store>, String> {
    if let Some(token) = store_token() {
        let (account, database) = find_store(&Cloudflare::new(&token))?;
        return Ok(Some(Store {
            token,
            account,
            database,
        }));
    }
    let mut asked: Vec<&str> = Vec::new();
    let mut missed = Vec::new();
    for (name, space) in &config.accounts {
        if space.account_id.is_empty() || asked.contains(&space.account_id.as_str()) {
            continue;
        }
        let look = || -> Result<Option<Store>, String> {
            let token = crate::config::secret(&space.token)?;
            let held = Cloudflare::new(&token).databases(&space.account_id)?;
            Ok(held.into_iter().find(|d| d.name == STORE).map(|d| Store {
                token,
                account: space.account_id.clone(),
                database: d.id,
            }))
        };
        match look() {
            Ok(Some(store)) => return Ok(Some(store)),
            Ok(None) => asked.push(&space.account_id),
            Err(why) => missed.push((space.account_id.as_str(), format!("{name}: {why}"))),
        }
    }
    missed.retain(|(account, _)| !asked.contains(account));
    match missed.first() {
        None => Ok(None),
        Some((_, why)) => Err(format!("could not look for it, {why}")),
    }
}

const UNLINK: [&str; 4] = [
    "DELETE FROM door_spaces WHERE slug = ?1",
    "DELETE FROM member_checks WHERE slug = ?1",
    "DELETE FROM seats WHERE space = ?1",
    "DELETE FROM spaces WHERE slug = ?1",
];

pub fn store_token() -> Option<String> {
    env("P99_PROFILES_TOKEN")
}

const LISTED_AT: [&str; 2] = [
    "SELECT url FROM door_spaces WHERE slug = ?1",
    "SELECT url FROM member_checks WHERE slug = ?1",
];

pub enum Unlink {
    Removed,
    NoStore,
    Other(String),
}

fn host_of(url: &str) -> String {
    let rest = url.split_once("://").map_or(url, |(_, rest)| rest);
    rest.split(['/', '?', '#'])
        .next()
        .unwrap_or(rest)
        .to_ascii_lowercase()
}

pub fn unlink(
    space: &str,
    own: &Cloudflare,
    account: &str,
    at: Option<&[&str]>,
) -> Result<Unlink, String> {
    let other = store_token().map(|token| Cloudflare::new(&token));
    let (cf, store_account, db) = match &other {
        Some(cf) => {
            let (id, db) = find_store(cf)?;
            (cf, id, db)
        }
        None => match own
            .databases(account)?
            .into_iter()
            .find(|d| d.name == STORE)
        {
            Some(db) => (own, account.to_owned(), db.id),
            None => return Ok(Unlink::NoStore),
        },
    };
    if let Some(at) = at.filter(|at| !at.is_empty()) {
        let ours: Vec<String> = at.iter().map(|url| host_of(url)).collect();
        let mut listed = Vec::new();
        for sql in LISTED_AT {
            match cf.query(&store_account, &db, sql, &[json!(space)]) {
                Ok(rows) => listed.extend(
                    rows.iter()
                        .filter_map(|row| row["url"].as_str().map(str::to_owned)),
                ),
                Err(e) if e.message.contains("no such table") => {}
                Err(e) => return Err(e.to_string()),
            }
        }
        if let Some(theirs) = listed.first()
            && !listed.iter().any(|url| ours.contains(&host_of(url)))
        {
            return Ok(Unlink::Other(host_of(theirs)));
        }
    }
    for sql in UNLINK {
        cf.query(&store_account, &db, sql, &[json!(space)])?;
    }
    Ok(Unlink::Removed)
}

const SELF_LINKED: &str = "SELECT handle FROM links WHERE handle IN (?1, ?2) UNION SELECT handle FROM link_gone WHERE handle IN (?1, ?2)";

pub fn guard(
    space: &str,
    account: &Account,
    own: &Cloudflare,
    on: &crate::door_link::OnWorker,
) -> Result<(), String> {
    if env("P99_PROFILES").is_none() {
        return Ok(());
    }
    if let crate::door_link::OnWorker::Linked(handle) = on {
        return Err(format!(
            "the space {space} linked itself to the shared sign-in as {handle}, and P99_PROFILES would link it a second time with the profile store's token; unlink it first with p99 spaces unlink {space}, or deploy without P99_PROFILES"
        ));
    }
    let other = store_token().map(|token| Cloudflare::new(&token));
    let (cf, store_account, db) = match &other {
        Some(cf) => {
            let (id, db) = find_store(cf)?;
            (cf, id, db)
        }
        None => match own
            .databases(&account.account_id)?
            .into_iter()
            .find(|d| d.name == STORE)
        {
            Some(db) => (own, account.account_id.clone(), db.id),
            None => return Ok(()),
        },
    };
    let handle = account.handle_of(space);
    let rows = match cf.query(
        &store_account,
        &db,
        SELF_LINKED,
        &[json!(space), json!(handle)],
    ) {
        Ok(rows) => rows,
        Err(e) if e.message.contains("no such table") => return Ok(()),
        Err(e) => return Err(e.message),
    };
    match rows.first().and_then(|r| r["handle"].as_str()) {
        Some(taken) => Err(clash(space, taken)),
        None => Ok(()),
    }
}

fn clash(space: &str, taken: &str) -> String {
    format!(
        "the shared sign-in already knows {taken} as a space that linked itself, so {space} cannot be linked under it with the profile store's token; set handle = \"<another name>\" under [spaces.{space}] in the config and deploy again"
    )
}

pub fn deploy_step(space: &str, account: &Account) -> Result<Vec<String>, String> {
    let Some(host) = env("P99_PROFILES") else {
        return Ok(Vec::new());
    };
    let base = account
        .url
        .as_deref()
        .map(|u| u.trim_end_matches('/').to_owned())
        .ok_or_else(|| {
            format!(
                "the space {space} has no url in the config; the profile store checks members there"
            )
        })?;
    let mut notes = Vec::new();
    let (cf, store_account, db) = match env("P99_PROFILES_TOKEN") {
        Some(token) => {
            let cf = Cloudflare::new(&token);
            let (id, db) = find_store(&cf)?;
            (cf, id, db)
        }
        None => {
            let cf = Cloudflare::new(&crate::config::token(account)?);
            let db = put_store(&cf, space, account, &host, &mut notes)?;
            (cf, account.account_id.clone(), db)
        }
    };
    let key = crate::setup::new_key()?;
    cf.query(
        &store_account,
        &db,
        LINK,
        &[json!(space), json!(hash(&key))],
    )?;
    let public =
        first_value(&cf.query(&store_account, &db, SIGN_PUBLIC, &[])?).ok_or_else(|| {
            "the profile store has no signing key yet; deploy the space that holds it first"
                .to_owned()
        })?;
    cf.query(
        &store_account,
        &db,
        ASK,
        &[json!(space), json!(format!("{base}/profiles/member"))],
    )?;
    cf.query(
        &store_account,
        &db,
        DOOR_SPACE,
        &[
            json!(account.handle_of(space)),
            json!(space),
            json!(account.title(space)),
            json!(format!("{base}/")),
        ],
    )
    .map_err(|e| {
        if e.message.contains("door_spaces.handle") {
            format!(
                "the handle {} is already another space's on the shared sign-in; set handle = \"<another name>\" under [spaces.{space}] in the config and deploy again",
                account.handle_of(space)
            )
        } else {
            e.message
        }
    })?;
    notes.push(format!(
        "listed as {} on the shared sign-in",
        account.handle_of(space)
    ));
    let own = Cloudflare::new(&crate::config::token(account)?);
    own.put_secret(
        &account.account_id,
        &account.worker,
        "PROFILES_SIGN_PUBLIC",
        &public,
    )?;
    own.put_secret(
        &account.account_id,
        &account.worker,
        "PROFILES_URL",
        &format!("https://{host}"),
    )?;
    own.put_secret(&account.account_id, &account.worker, "PROFILES_KEY", &key)?;
    notes.push(format!(
        "linked to the profile store on {host} with a new key of its own"
    ));
    Ok(notes)
}

impl ProfileArgs {
    pub fn unchanged(&self) -> bool {
        self.name.is_none()
            && self.username.is_none()
            && self.picture.is_none()
            && !self.no_picture
            && self.sort_spaces.is_none()
            && self.sort_projects.is_none()
            && self.space_order.is_none()
    }
}

pub fn sample(global: &Global) -> Result<(), String> {
    let demo = crate::cli::demo::Demo::new();
    let profile = demo.core().profile().map_err(|e| e.message)?;
    if global.json {
        return crate::cli::print_json(&json!({
            "space": profile.space,
            "email": profile.email,
            "name": profile.name,
            "username": profile.username,
            "avatar": profile.avatar,
            "sort_spaces": profile.sort_spaces,
            "sort_projects": profile.sort_projects,
            "space_order": profile.space_order,
            "sample": true,
        }));
    }
    out!(
        "{} @{} <{}> in the sample data",
        profile.name,
        profile.username,
        profile.email
    );
    out!(
        "picture: {}",
        if profile.avatar.is_some() {
            "set"
        } else {
            "none"
        }
    );
    out!(
        "spaces: {}; projects: {}",
        profile.sort_spaces,
        profile.sort_projects
    );
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use base64::Engine;
    use base64::engine::general_purpose::URL_SAFE_NO_PAD;
    use ring::signature::KeyPair;

    #[test]
    fn the_store_signing_key_is_a_jwk_whose_seed_and_public_half_agree() {
        let (jwk, x) = sign_key().unwrap();
        let jwk: Value = serde_json::from_str(&jwk).unwrap();
        assert_eq!(jwk["kty"], "OKP");
        assert_eq!(jwk["crv"], "Ed25519");
        assert_eq!(jwk["x"], x.as_str());
        let seed = URL_SAFE_NO_PAD.decode(jwk["d"].as_str().unwrap()).unwrap();
        let public = URL_SAFE_NO_PAD.decode(&x).unwrap();
        let pair =
            ring::signature::Ed25519KeyPair::from_seed_and_public_key(&seed, &public).unwrap();
        assert_eq!(pair.public_key().as_ref(), public.as_slice());
        let signed = pair.sign(b"p99-member-v1\n1\n{}");
        ring::signature::UnparsedPublicKey::new(&ring::signature::ED25519, &public)
            .verify(b"p99-member-v1\n1\n{}", signed.as_ref())
            .unwrap();
        assert_ne!(sign_key().unwrap().1, x);
    }
}

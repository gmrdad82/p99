pub fn version_parts(version: &str) -> Option<(Vec<u64>, Option<String>)> {
    let bare = version.trim().trim_start_matches('v');
    let bare = bare.split('+').next()?;
    let (numbers, pre) = match bare.split_once('-') {
        Some((numbers, pre)) => (numbers, Some(pre.to_owned())),
        None => (bare, None),
    };
    let numbers: Vec<u64> = numbers
        .split('.')
        .map(|part| part.parse().ok())
        .collect::<Option<_>>()?;
    (numbers.len() == 3).then_some((numbers, pre))
}

fn pre_order(a: &str, b: &str) -> std::cmp::Ordering {
    let mut left = a.split('.');
    let mut right = b.split('.');
    loop {
        match (left.next(), right.next()) {
            (None, None) => return std::cmp::Ordering::Equal,
            (None, Some(_)) => return std::cmp::Ordering::Less,
            (Some(_), None) => return std::cmp::Ordering::Greater,
            (Some(x), Some(y)) => {
                let order = match (x.parse::<u64>(), y.parse::<u64>()) {
                    (Ok(x), Ok(y)) => x.cmp(&y),
                    (Ok(_), Err(_)) => std::cmp::Ordering::Less,
                    (Err(_), Ok(_)) => std::cmp::Ordering::Greater,
                    (Err(_), Err(_)) => x.cmp(y),
                };
                if order.is_ne() {
                    return order;
                }
            }
        }
    }
}

pub fn is_newer(version: &str, than: &str) -> bool {
    let (Some((a, a_pre)), Some((b, b_pre))) = (version_parts(version), version_parts(than)) else {
        return false;
    };
    match a.cmp(&b) {
        std::cmp::Ordering::Greater => true,
        std::cmp::Ordering::Less => false,
        std::cmp::Ordering::Equal => match (a_pre, b_pre) {
            (None, Some(_)) => true,
            (Some(a), Some(b)) => pre_order(&a, &b).is_gt(),
            _ => false,
        },
    }
}

pub fn listed(
    list: &serde_json::Value,
    platform: &str,
) -> Result<Option<(String, String)>, String> {
    if list["app"] != "p99-app" {
        return Err("the release list is not p99-app's".to_owned());
    }
    let mut candidates = vec![(&list["version"], &list["platforms"])];
    if let Some(older) = list["releases"].as_array() {
        candidates.extend(older.iter().map(|old| (&old["version"], &old["platforms"])));
    }
    let mut best: Option<(String, String)> = None;
    for (version, platforms) in candidates {
        let version = version.as_str().unwrap_or_default();
        if version_parts(version).is_none() {
            return Err("the release list did not parse".to_owned());
        }
        let Some(entry) = platforms.get(platform) else {
            continue;
        };
        let url = if platform == "macos-arm64" {
            &entry["app"]["url"]
        } else {
            &entry["url"]
        };
        let url = url.as_str().unwrap_or_default().to_owned();
        if best.as_ref().is_none_or(|(had, _)| is_newer(version, had)) {
            best = Some((version.to_owned(), url));
        }
    }
    Ok(best)
}

pub fn version_of(said: &str) -> Option<String> {
    let version = said.lines().next()?.trim().strip_prefix("p99 ")?.trim();
    version_parts(version).map(|_| version.to_owned())
}

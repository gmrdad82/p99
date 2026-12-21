use std::sync::OnceLock;

const SOURCE: &str = include_str!("../../worker/src/said.js");

fn pairs(name: &str) -> Vec<(String, String)> {
    let start = SOURCE.find('{').unwrap_or(0);
    let end = SOURCE.find("\n};").map_or(SOURCE.len(), |at| at + 2);
    let value: serde_json::Value = serde_json::from_str(&SOURCE[start..end]).unwrap_or_default();
    match &value[name] {
        serde_json::Value::Object(map) => map
            .iter()
            .filter_map(|(k, v)| Some((k.clone(), v.as_str()?.to_owned())))
            .collect(),
        serde_json::Value::Array(list) => list
            .iter()
            .filter_map(|pair| Some((pair[0].as_str()?.to_owned(), pair[1].as_str()?.to_owned())))
            .collect(),
        _ => Vec::new(),
    }
}

fn says() -> &'static [(String, String)] {
    static SAYS: OnceLock<Vec<(String, String)>> = OnceLock::new();
    SAYS.get_or_init(|| pairs("says"))
}

fn pieces(pattern: &str) -> Vec<&str> {
    let mut out = Vec::new();
    let mut at = 0;
    loop {
        let open = pattern[at..].find('{').map(|i| at + i);
        let shut = open.and_then(|o| pattern[o..].find('}').map(|i| o + i));
        match (open, shut) {
            (Some(open), Some(shut)) => {
                out.push(&pattern[at..open]);
                out.push(&pattern[open + 1..shut]);
                at = shut + 1;
            }
            _ => {
                out.push(&pattern[at..]);
                return out;
            }
        }
    }
}

fn matched<'a>(pattern: &'a str, text: &str) -> Option<Vec<(&'a str, String)>> {
    let p = pieces(pattern);
    if p.len() == 1 {
        return (text == p[0]).then(Vec::new);
    }
    let mut at = text.strip_prefix(p[0]).map(|_| p[0].len())?;
    let mut got = Vec::new();
    let mut i = 1;
    while i < p.len() {
        let lit = p[i + 1];
        let end = if i + 2 >= p.len() {
            if !text.ends_with(lit) || text.len() - lit.len() < at {
                return None;
            }
            text.len() - lit.len()
        } else {
            if lit.is_empty() {
                return None;
            }
            at + text[at..].find(lit)?
        };
        if end <= at {
            return None;
        }
        got.push((p[i], text[at..end].to_owned()));
        at = end + lit.len();
        i += 2;
    }
    Some(got)
}

fn filled(out: &str, got: &[(&str, String)]) -> String {
    let mut shown = out.to_owned();
    for (name, value) in got {
        shown = shown.replace(&format!("{{{name}}}"), value);
    }
    shown
}

fn sentence(part: &str) -> String {
    let first = part.split(' ').next().unwrap_or("");
    if first
        .chars()
        .any(|c| matches!(c, '.' | '_' | '/' | '@' | '0'..='9'))
    {
        return part.to_owned();
    }
    let mut chars = part.chars();
    match chars.next() {
        Some(c) => c.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

fn bare(raw: &str) -> &str {
    let text = raw.trim();
    let b = text.as_bytes();
    let n = b.len();
    if n >= 6
        && b[n - 1] == b')'
        && b[n - 6] == b' '
        && b[n - 5] == b'('
        && b[n - 4..n - 1].iter().all(u8::is_ascii_digit)
    {
        &text[..n - 6]
    } else {
        text
    }
}

pub fn said(raw: &str) -> String {
    let text = bare(raw);
    if text.is_empty() {
        return String::new();
    }
    let mut best: Option<(usize, &str, String)> = None;
    for (pattern, out) in says() {
        let Some(got) = matched(pattern, text) else {
            continue;
        };
        let weight: usize = pieces(pattern)
            .iter()
            .step_by(2)
            .map(|s| s.chars().count())
            .sum();
        let better = match &best {
            None => true,
            Some((w, p, _)) => weight > *w || (weight == *w && pattern.as_str() < *p),
        };
        if better {
            best = Some((weight, pattern, filled(out, &got)));
        }
    }
    if let Some((_, _, shown)) = best {
        return shown;
    }
    let shown = text
        .split("; ")
        .map(sentence)
        .collect::<Vec<_>>()
        .join(". ");
    if shown.ends_with(['.', '!', '?', '…', ':']) {
        shown
    } else {
        shown + "."
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_table_reads_and_every_example_is_said_as_the_worker_says_it() {
        assert!(says().len() > 50);
        let examples = pairs("examples");
        assert!(!examples.is_empty());
        for (raw, shown) in &examples {
            assert_eq!(&said(raw), shown, "{raw}");
        }
    }

    #[test]
    fn every_sentence_starts_with_a_capital_and_ends_with_a_stop() {
        for (_, out) in says() {
            let first = out.chars().next().unwrap();
            assert!(first.is_uppercase() || first == '{', "{out}");
            assert!(out.ends_with('.'), "{out}");
        }
        assert_eq!(
            said("no project is called Web; p99 projects add makes one"),
            "There is no project called Web. An Owner or an Editor can add it with p99 projects add."
        );
        assert_eq!(said("the image is empty (400)"), "The image is empty.");
    }
}

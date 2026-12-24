use std::collections::HashMap;

const MAX_DEPTH: usize = 6;
const MAX_COLUMNS: usize = 32;
const MAX_URL: usize = 2048;
const MAX_APP_RUN: usize = 512;
const MAX_APP_LINK: usize = 200;
const NEVER_APP: [&str; 8] = [
    "http",
    "https",
    "mailto",
    "javascript",
    "data",
    "vbscript",
    "file",
    "blob",
];
const MAX_OPEN: usize = 8;
const ESCAPABLE: &str = "\\`*_[]|<";
const OPENS_AFTER: &str = "([{\"'“‘—–:*_>-";
const CLOSES_BEFORE: &str = ".,;:!?)]}\"'”’…—–/*_<-";

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Inline {
    Text(String),
    Code(String),
    Link(String, Vec<Inline>),
    Image(String, String),
    Html(String),
    Bold(Vec<Inline>),
    Italic(Vec<Inline>),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Align {
    Left,
    Center,
    Right,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Block {
    Text(Vec<Vec<Inline>>),
    Heading(usize, Vec<Inline>),
    Code(String),
    Table {
        align: Vec<Align>,
        head: Vec<Vec<Inline>>,
        rows: Vec<Vec<Vec<Inline>>>,
    },
    List {
        numbers: Option<Vec<u64>>,
        items: Vec<Vec<Block>>,
    },
}

pub fn parse(text: &str) -> Vec<Block> {
    let text = text.replace("\r\n", "\n").replace('\r', "\n");
    let lines: Vec<Vec<char>> = text.split('\n').map(|l| l.chars().collect()).collect();
    blocks(&lines, 0)
}

pub fn plain(tree: &[Block]) -> bool {
    tree.iter().all(|block| match block {
        Block::Text(lines) => lines.iter().all(|line| {
            line.iter()
                .all(|n| matches!(n, Inline::Text(_) | Inline::Html(_)))
        }),
        _ => false,
    })
}

pub fn words(nodes: &[Inline]) -> String {
    let mut out = String::new();
    for node in nodes {
        match node {
            Inline::Text(s) | Inline::Code(s) | Inline::Html(s) | Inline::Image(_, s) => {
                out.push_str(s)
            }
            Inline::Link(_, kids) | Inline::Bold(kids) | Inline::Italic(kids) => {
                out.push_str(&words(kids));
            }
        }
    }
    out
}

fn blank(line: &[char]) -> bool {
    line.iter().all(|c| c.is_whitespace())
}

fn string(chars: &[char]) -> String {
    chars.iter().collect()
}

fn blocks(lines: &[Vec<char>], depth: usize) -> Vec<Block> {
    let mut out: Vec<Block> = Vec::new();
    let mut run: Vec<&[char]> = Vec::new();
    let flush = |out: &mut Vec<Block>, run: &mut Vec<&[char]>, more: bool| {
        let mut from = 0;
        let mut to = run.len();
        if !out.is_empty() {
            while from < to && blank(run[from]) {
                from += 1;
            }
        }
        if more {
            while to > from && blank(run[to - 1]) {
                to -= 1;
            }
        }
        if to > from {
            out.push(Block::Text(
                run[from..to].iter().map(|l| inline(l, false)).collect(),
            ));
        }
        run.clear();
    };
    let mut i = 0;
    while i < lines.len() {
        let line = &lines[i];
        let interrupts = run.last().is_some_and(|l| !blank(l));
        let found = fenced(lines, i)
            .or_else(|| heading(line, i))
            .or_else(|| table(lines, i))
            .or_else(|| {
                if depth < MAX_DEPTH {
                    list(lines, i, depth, interrupts)
                } else {
                    None
                }
            });
        if let Some((block, next)) = found {
            flush(&mut out, &mut run, true);
            out.push(block);
            i = next;
        } else {
            run.push(line);
            i += 1;
        }
    }
    flush(&mut out, &mut run, false);
    out
}

fn indent_of(line: &[char]) -> usize {
    line.iter().take_while(|c| **c == ' ').count()
}

fn fenced(lines: &[Vec<char>], i: usize) -> Option<(Block, usize)> {
    let line = &lines[i];
    let lead = indent_of(line);
    if lead > 3 {
        return None;
    }
    let mark = *line.get(lead)?;
    if mark != '`' && mark != '~' {
        return None;
    }
    let size = line[lead..].iter().take_while(|c| **c == mark).count();
    if size < 3 || (mark == '`' && line[lead + size..].contains(&'`')) {
        return None;
    }
    let mut body = Vec::new();
    let mut j = i + 1;
    while j < lines.len() {
        let here = &lines[j];
        let end: Vec<char> = string(here).trim().chars().collect();
        if indent_of(here) < 4 && end.len() >= size && end.iter().all(|c| *c == mark) {
            break;
        }
        body.push(string(&here[lead.min(indent_of(here))..]));
        j += 1;
    }
    Some((Block::Code(body.join("\n")), j + 1))
}

fn heading(line: &[char], i: usize) -> Option<(Block, usize)> {
    let lead = indent_of(line);
    if lead > 3 {
        return None;
    }
    let level = line[lead..].iter().take_while(|c| **c == '#').count();
    if !(1..=6).contains(&level) {
        return None;
    }
    let after = &line[lead + level..];
    let gap = after
        .iter()
        .take_while(|c| **c == ' ' || **c == '\t')
        .count();
    if gap == 0 || gap == after.len() || after[gap].is_whitespace() {
        return None;
    }
    let mut words: Vec<char> = string(&after[gap..]).trim_end().chars().collect();
    let mut end = words.len();
    while end > 0 && words[end - 1] == '#' {
        end -= 1;
    }
    if end < words.len() && end > 0 && (words[end - 1] == ' ' || words[end - 1] == '\t') {
        words = string(&words[..end]).trim_end().chars().collect();
    }
    Some((Block::Heading(level, inline(&words, false)), i + 1))
}

fn cells(line: &[char]) -> Vec<Vec<char>> {
    let trimmed: Vec<char> = string(line).trim().chars().collect();
    let s: &[char] = if trimmed.first() == Some(&'|') {
        &trimmed[1..]
    } else {
        &trimmed
    };
    let mut out = Vec::new();
    let mut cell = String::new();
    let mut closed = false;
    let mut i = 0;
    while i < s.len() {
        closed = false;
        if s[i] == '\\' && s.get(i + 1) == Some(&'|') {
            cell.push('|');
            i += 1;
        } else if s[i] == '|' {
            out.push(cell.trim().chars().collect());
            cell.clear();
            closed = true;
        } else {
            cell.push(s[i]);
        }
        i += 1;
    }
    if !closed {
        out.push(cell.trim().chars().collect());
    }
    out
}

fn table(lines: &[Vec<char>], i: usize) -> Option<(Block, usize)> {
    let rule = lines.get(i + 1)?;
    if !lines[i].contains(&'|')
        || !rule.contains(&'|')
        || !rule
            .iter()
            .all(|c| matches!(c, ' ' | '\t' | '|' | ':' | '-'))
    {
        return None;
    }
    let marks = cells(rule);
    let good = |c: &Vec<char>| {
        let inner = c.strip_prefix(&[':']).unwrap_or(c);
        let inner = inner.strip_suffix(&[':']).unwrap_or(inner);
        !inner.is_empty() && inner.iter().all(|x| *x == '-')
    };
    if marks.len() > MAX_COLUMNS || !marks.iter().all(good) {
        return None;
    }
    let head = cells(&lines[i]);
    if head.len() != marks.len() {
        return None;
    }
    let align = marks
        .iter()
        .map(
            |c| match (c.first() == Some(&':'), c.last() == Some(&':')) {
                (true, true) => Align::Center,
                (false, true) => Align::Right,
                _ => Align::Left,
            },
        )
        .collect();
    let mut rows = Vec::new();
    let mut j = i + 2;
    while j < lines.len() && lines[j].contains(&'|') {
        let row = cells(&lines[j]);
        rows.push(
            (0..head.len())
                .map(|n| inline(row.get(n).map_or(&[][..], |c| c), false))
                .collect(),
        );
        j += 1;
    }
    Some((
        Block::Table {
            align,
            head: head.iter().map(|c| inline(c, false)).collect(),
            rows,
        },
        j,
    ))
}

struct Item {
    indent: usize,
    ordered: bool,
    start: u64,
    text: Vec<char>,
    content: usize,
}

fn item(line: &[char]) -> Option<Item> {
    let indent = indent_of(line);
    let rest = &line[indent..];
    let marker = match rest.first()? {
        '-' | '*' | '+' => 1,
        c if c.is_ascii_digit() => {
            let digits = rest.iter().take_while(|c| c.is_ascii_digit()).count();
            if digits > 9 || !matches!(rest.get(digits), Some('.' | ')')) {
                return None;
            }
            digits + 1
        }
        _ => return None,
    };
    let after = &rest[marker..];
    match after.first() {
        Some(' ' | '\t') => {}
        _ => return None,
    }
    let gap = after
        .iter()
        .take_while(|c| **c == ' ' || **c == '\t')
        .count();
    if gap == after.len() || after[gap].is_whitespace() {
        return None;
    }
    let ordered = marker > 1 || rest[0].is_ascii_digit();
    Some(Item {
        indent,
        ordered,
        start: if ordered {
            string(&rest[..marker - 1]).parse().unwrap_or(0)
        } else {
            0
        },
        text: after[gap..].to_vec(),
        content: indent + marker + 1,
    })
}

fn list(lines: &[Vec<char>], i: usize, depth: usize, interrupts: bool) -> Option<(Block, usize)> {
    let first = item(&lines[i])?;
    if first.indent > 3 || (interrupts && first.ordered && first.start != 1) {
        return None;
    }
    let sibling = |m: &Option<Item>| {
        m.as_ref().is_some_and(|m| {
            m.ordered == first.ordered && m.indent >= first.indent && m.indent < first.indent + 2
        })
    };
    let mut items = Vec::new();
    let mut typed = vec![first.start];
    let mut own: Vec<Vec<char>> = vec![first.text.clone()];
    let mut content = first.content;
    let mut j = i + 1;
    while j < lines.len() {
        let mut k = j;
        while k < lines.len() && blank(&lines[k]) {
            k += 1;
        }
        if k == lines.len() {
            break;
        }
        let raw = &lines[k];
        let lead = raw.iter().take_while(|c| **c == ' ' || **c == '\t').count();
        let mut line: Vec<char> = Vec::new();
        for c in &raw[..lead] {
            if *c == '\t' {
                line.extend("    ".chars());
            } else {
                line.push(*c);
            }
        }
        line.extend_from_slice(&raw[lead..]);
        let next = item(&line);
        let indent = indent_of(&line);
        if sibling(&next) {
            items.push(blocks(&own, depth + 1));
            let next = next?;
            typed.push(next.start);
            own = vec![next.text];
            content = next.content;
        } else if indent >= first.indent + 2 {
            for _ in j..k {
                own.push(Vec::new());
            }
            own.push(line[indent.min(content)..].to_vec());
        } else {
            break;
        }
        j = k + 1;
    }
    items.push(blocks(&own, depth + 1));
    Some((
        Block::List {
            numbers: first.ordered.then(|| numbers(typed)),
            items,
        },
        j,
    ))
}

fn numbers(typed: Vec<u64>) -> Vec<u64> {
    let first = typed[0];
    if typed.iter().all(|n| *n == first) {
        return (first..).take(typed.len()).collect();
    }
    typed
}

fn brackets(line: &[char]) -> HashMap<usize, usize> {
    let mut pairs = HashMap::new();
    let mut open = Vec::new();
    let mut i = 0;
    while i < line.len() {
        if line[i] == '\\' {
            i += 1;
        } else if line[i] == '[' {
            open.push(i);
        } else if line[i] == ']'
            && let Some(at) = open.pop()
        {
            pairs.insert(at, i);
        }
        i += 1;
    }
    pairs
}

struct Run {
    at: Vec<usize>,
    next: usize,
}

fn ticks(line: &[char]) -> HashMap<usize, Run> {
    let mut runs: HashMap<usize, Run> = HashMap::new();
    let mut i = 0;
    while i < line.len() {
        if line[i] == '`' {
            let n = line[i..].iter().take_while(|c| **c == '`').count();
            runs.entry(n)
                .or_insert(Run {
                    at: Vec::new(),
                    next: 0,
                })
                .at
                .push(i);
            i += n;
        } else {
            i += 1;
        }
    }
    runs
}

fn cited(url: &str) -> bool {
    url.get(..4)
        .is_some_and(|head| head.eq_ignore_ascii_case("p99:"))
        && (1..=12).contains(&url[4..].len())
        && url[4..].bytes().all(|b| b.is_ascii_digit())
}

fn scheme_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '+' | '.' | '-')
}

fn scheme_len(chars: &[char]) -> Option<usize> {
    let n = chars.iter().take_while(|c| scheme_char(**c)).count();
    (chars.first().is_some_and(char::is_ascii_alphabetic)
        && (2..=32).contains(&n)
        && chars[n..].starts_with(&[':', '/', '/']))
    .then_some(n)
}

fn link_char(c: char) -> bool {
    !(c.is_whitespace() || c.is_control() || matches!(c, '\u{feff}' | '<' | '>' | '"' | '\'' | '`'))
}

pub fn app_link(url: &str) -> Option<(String, &str)> {
    let chars: Vec<char> = url.chars().collect();
    if chars.len() > MAX_APP_LINK {
        return None;
    }
    let n = scheme_len(&chars)?;
    let scheme = url[..n].to_ascii_lowercase();
    let path = &url[n + 3..];
    (!path.is_empty() && path.chars().all(link_char) && !NEVER_APP.contains(&scheme.as_str()))
        .then_some((scheme, path))
}

pub fn app_label(url: &str) -> Option<String> {
    app_link(url).map(|(scheme, path)| format!("{scheme} · {path}"))
}

pub fn app_links(text: &str) -> Vec<String> {
    fn walk_inline(nodes: &[Inline], out: &mut Vec<String>) {
        for node in nodes {
            match node {
                Inline::Link(url, kids) => {
                    if app_link(url).is_some() && !out.contains(url) {
                        out.push(url.clone());
                    }
                    walk_inline(kids, out);
                }
                Inline::Bold(kids) | Inline::Italic(kids) => walk_inline(kids, out),
                _ => {}
            }
        }
    }
    fn walk(blocks: &[Block], out: &mut Vec<String>) {
        for block in blocks {
            match block {
                Block::Text(lines) => lines.iter().for_each(|l| walk_inline(l, out)),
                Block::Heading(_, line) => walk_inline(line, out),
                Block::Code(_) => {}
                Block::Table { head, rows, .. } => {
                    head.iter().for_each(|c| walk_inline(c, out));
                    rows.iter().flatten().for_each(|c| walk_inline(c, out));
                }
                Block::List { items, .. } => items.iter().for_each(|i| walk(i, out)),
            }
        }
    }
    let mut out = Vec::new();
    walk(&parse(text), &mut out);
    out
}

fn shown(url: String) -> Vec<Inline> {
    vec![Inline::Text(app_label(&url).unwrap_or(url))]
}

pub fn safe(url: &str) -> bool {
    if app_link(url).is_some() {
        return true;
    }
    let lower = url.to_ascii_lowercase();
    let rest = ["http://", "https://", "mailto:"]
        .iter()
        .find_map(|scheme| lower.strip_prefix(scheme));
    rest.is_some_and(|rest| {
        !rest.is_empty()
            && rest.chars().all(|c| {
                !(c <= ' ' || ('\u{7f}'..='\u{9f}').contains(&c) || matches!(c, '<' | '>' | '"'))
            })
    })
}

fn destination(line: &[char], from: usize) -> Option<(String, usize)> {
    let mut i = from;
    while line.get(i) == Some(&' ') {
        i += 1;
    }
    let start = i;
    let mut open = 0;
    while i < line.len() && i - start <= MAX_URL {
        let c = line[i];
        if c == ' ' || c == '\t' {
            break;
        }
        if c == '(' {
            open += 1;
        } else if c == ')' {
            if open == 0 {
                break;
            }
            open -= 1;
        }
        i += 1;
    }
    let url = string(&line[start..i]);
    while line.get(i) == Some(&' ') {
        i += 1;
    }
    if line.get(i) == Some(&'"') {
        let quote = line[i + 1..].iter().position(|c| *c == '"')? + i + 1;
        if quote - i > MAX_URL {
            return None;
        }
        i = quote + 1;
        while line.get(i) == Some(&' ') {
            i += 1;
        }
    }
    (line.get(i) == Some(&')') && url.chars().count() <= MAX_URL && (safe(&url) || cited(&url)))
        .then_some((url, i + 1))
}

fn tag_name(line: &[char], mut i: usize) -> Option<usize> {
    if !line.get(i)?.is_ascii_alphabetic() {
        return None;
    }
    while line
        .get(i)
        .is_some_and(|c| c.is_ascii_alphanumeric() || *c == '-')
    {
        i += 1;
    }
    Some(i)
}

fn spaces(line: &[char], mut i: usize) -> usize {
    while line.get(i).is_some_and(|c| c.is_whitespace()) {
        i += 1;
    }
    i
}

fn attribute(line: &[char], i: usize) -> Option<usize> {
    let c = *line.get(i)?;
    if !(c.is_ascii_alphabetic() || c == '_' || c == ':') {
        return None;
    }
    let mut j = i + 1;
    while line
        .get(j)
        .is_some_and(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '.' | ':' | '-'))
    {
        j += 1;
    }
    let k = spaces(line, j);
    if line.get(k) != Some(&'=') {
        return Some(j);
    }
    let v = spaces(line, k + 1);
    match line.get(v)? {
        q @ ('"' | '\'') => Some(line[v + 1..].iter().position(|c| c == q)? + v + 2),
        _ => {
            let n = line[v..]
                .iter()
                .take_while(|c| {
                    !(c.is_whitespace() || matches!(c, '"' | '\'' | '=' | '<' | '>' | '`'))
                })
                .count();
            (n > 0).then_some(v + n)
        }
    }
}

fn tag_at(line: &[char], i: usize) -> Option<usize> {
    let rest = &line[i..];
    if rest.starts_with(&['<', '!', '-', '-']) {
        let end = rest[4..].windows(3).position(|w| w == ['-', '-', '>'])?;
        return Some(end + 7);
    }
    if rest.starts_with(&['<', '/']) {
        let j = spaces(line, tag_name(line, i + 2)?);
        return (line.get(j) == Some(&'>')).then_some(j + 1 - i);
    }
    let mut j = tag_name(line, i + 1)?;
    loop {
        let k = spaces(line, j);
        if k > j
            && let Some(after) = attribute(line, k)
        {
            j = after;
            continue;
        }
        j = k;
        break;
    }
    if line.get(j) == Some(&'/') {
        j += 1;
    }
    (line.get(j) == Some(&'>')).then_some(j + 1 - i)
}

fn autolink_at(line: &[char], i: usize) -> Option<(String, usize)> {
    let body = line[i + 1..]
        .iter()
        .take_while(|c| !(c.is_whitespace() || matches!(c, '<' | '>')))
        .count();
    if line.get(i + 1 + body) != Some(&'>') {
        return None;
    }
    let url = string(&line[i + 1..i + 1 + body]);
    (url.chars().count() <= MAX_URL && safe(&url)).then_some((url, body + 2))
}

fn bare_at(line: &[char], i: usize) -> Option<usize> {
    let rest = &line[i..];
    let scheme = if rest.starts_with(&['h', 't', 't', 'p', 's', ':', '/', '/']) {
        8
    } else if rest.starts_with(&['h', 't', 't', 'p', ':', '/', '/']) {
        7
    } else {
        return None;
    };
    let body = rest[scheme..]
        .iter()
        .take_while(|c| !(c.is_whitespace() || matches!(c, '<' | '>' | '"' | '\'' | '`')))
        .count();
    (body > 0).then_some(scheme + body)
}

fn word_start(line: &[char], i: usize) -> bool {
    i == 0 || !(scheme_char(line[i - 1]) || matches!(line[i - 1], '_' | '/' | ':' | '@'))
}

fn app_at(line: &[char], i: usize) -> Option<usize> {
    let n = scheme_len(&line[i..])?;
    let body = line[i + n + 3..]
        .iter()
        .take(MAX_APP_RUN)
        .take_while(|c| link_char(**c))
        .count();
    (body > 0 && n + 3 + body < MAX_APP_RUN).then_some(n + 3 + body)
}

fn app_end(raw: &[char], underscored: bool) -> usize {
    let end = trimmed(raw, underscored);
    if app_link(&string(&raw[..end])).is_some() {
        end
    } else {
        0
    }
}

fn bare(raw: &[char], underscored: bool) -> usize {
    let end = trimmed(raw, underscored);
    let url = string(&raw[..end]);
    let after = url
        .strip_prefix("https://")
        .or_else(|| url.strip_prefix("http://"));
    if after.is_some_and(|a| !a.is_empty()) {
        end
    } else {
        0
    }
}

fn trimmed(raw: &[char], underscored: bool) -> usize {
    let count = |c: char| raw.iter().filter(|x| **x == c).count() as i64;
    let mut round = count(')') - count('(');
    let mut square = count(']') - count('[');
    let mut end = raw.len();
    while end > 0 {
        let c = raw[end - 1];
        if ".,;:!?*".contains(c) || (c == '_' && underscored) {
            end -= 1;
        } else if c == ')' && round > 0 {
            round -= 1;
            end -= 1;
        } else if c == ']' && square > 0 {
            square -= 1;
            end -= 1;
        } else {
            break;
        }
    }
    end
}

enum Part {
    Node(Inline),
    Mark(String),
}

fn joined(parts: Vec<Part>) -> Vec<Inline> {
    let mut out: Vec<Inline> = Vec::new();
    for part in parts {
        let node = match part {
            Part::Node(n) => n,
            Part::Mark(m) => Inline::Text(m),
        };
        match (out.last_mut(), node) {
            (Some(Inline::Text(last)), Inline::Text(more)) => last.push_str(&more),
            (_, Inline::Text(more)) if more.is_empty() => {}
            (_, node) => out.push(node),
        }
    }
    out
}

fn opens_after(before: Option<char>) -> bool {
    before.is_none_or(|c| c.is_whitespace() || OPENS_AFTER.contains(c))
}

fn closes_before(after: Option<char>) -> bool {
    after.is_none_or(|c| c.is_whitespace() || CLOSES_BEFORE.contains(c))
}

fn inline(line: &[char], in_link: bool) -> Vec<Inline> {
    let mut out: Vec<Part> = Vec::new();
    let mut open: HashMap<String, Vec<usize>> = HashMap::new();
    let pairs = if in_link {
        HashMap::new()
    } else {
        brackets(line)
    };
    let mut runs = ticks(line);
    let mut underscored = false;
    let mut text = String::new();
    let flush = |out: &mut Vec<Part>, text: &mut String| {
        if !text.is_empty() {
            out.push(Part::Node(Inline::Text(std::mem::take(text))));
        }
    };
    let mut i = 0;
    while i < line.len() {
        let c = line[i];
        if c == '\\' && i + 1 < line.len() && ESCAPABLE.contains(line[i + 1]) {
            text.push(line[i + 1]);
            i += 2;
            continue;
        }
        if c == '`' {
            let n = line[i..].iter().take_while(|c| **c == '`').count();
            let mut end = None;
            if let Some(same) = runs.get_mut(&n) {
                while same.next < same.at.len() && same.at[same.next] < i + n {
                    same.next += 1;
                }
                end = same.at.get(same.next).copied();
            }
            let Some(end) = end else {
                text.push_str(&string(&line[i..i + n]));
                i += n;
                continue;
            };
            let mut code = string(&line[i + n..end]);
            if code.chars().count() > 2
                && code.starts_with(' ')
                && code.ends_with(' ')
                && !code.trim().is_empty()
            {
                code = code[1..code.len() - 1].to_owned();
            }
            flush(&mut out, &mut text);
            out.push(Part::Node(Inline::Code(code)));
            i = end + n;
            continue;
        }
        if c == '<' {
            if let Some((url, len)) = (!in_link).then(|| autolink_at(line, i)).flatten() {
                flush(&mut out, &mut text);
                out.push(Part::Node(Inline::Link(url.clone(), shown(url))));
                i += len;
                continue;
            }
            if let Some(len) = tag_at(line, i) {
                flush(&mut out, &mut text);
                out.push(Part::Node(Inline::Html(string(&line[i..i + len]))));
                i += len;
                continue;
            }
        }
        if !in_link && (c == '[' || (c == '!' && line.get(i + 1) == Some(&'['))) {
            let at = if c == '!' { i + 1 } else { i };
            let to = pairs.get(&at).and_then(|&shut| {
                (line.get(shut + 1) == Some(&'('))
                    .then(|| destination(line, shut + 2))
                    .flatten()
                    .map(|to| (shut, to))
            });
            if let Some((shut, (url, end))) = to {
                let label = &line[at + 1..shut];
                flush(&mut out, &mut text);
                i = end;
                if c == '!' && (cited(&url) || url.to_ascii_lowercase().starts_with("https://")) {
                    out.push(Part::Node(Inline::Image(url, string(label))));
                    continue;
                }
                let kids = if blank(label) {
                    shown(url.clone())
                } else {
                    inline(label, true)
                };
                out.push(Part::Node(Inline::Link(url, kids)));
                continue;
            }
        }
        let found = (!in_link && c == 'h')
            .then(|| bare_at(line, i))
            .flatten()
            .map(|len| bare(&line[i..i + len], underscored))
            .filter(|end| *end > 0);
        let found = found.or_else(|| {
            (!in_link && c.is_ascii_alphabetic() && word_start(line, i))
                .then(|| app_at(line, i))
                .flatten()
                .map(|len| app_end(&line[i..i + len], underscored))
                .filter(|end| *end > 0)
        });
        if let Some(end) = found {
            flush(&mut out, &mut text);
            let url = string(&line[i..i + end]);
            out.push(Part::Node(Inline::Link(url.clone(), shown(url))));
            i += end;
            continue;
        }
        if c == '*' || c == '_' {
            let n = line[i..].iter().take_while(|x| **x == c).count();
            let mark = string(&line[i..i + n]);
            let before = i.checked_sub(1).map(|b| line[b]);
            let after = line.get(i + n).copied();
            i += n;
            if n > 3 {
                text.push_str(&mark);
                continue;
            }
            flush(&mut out, &mut text);
            let stack = open.entry(mark.clone()).or_default();
            if !stack.is_empty()
                && before.is_some_and(|b| !b.is_whitespace())
                && closes_before(after)
            {
                let from = stack.pop().unwrap_or_default();
                let mut inner = joined(out.split_off(from + 1));
                if n == 3 {
                    inner = vec![Inline::Italic(inner)];
                }
                out[from] = Part::Node(if n == 1 {
                    Inline::Italic(inner)
                } else {
                    Inline::Bold(inner)
                });
                for other in open.values_mut() {
                    while other.last().is_some_and(|&top| top >= from) {
                        other.pop();
                    }
                }
            } else {
                if stack.len() < MAX_OPEN
                    && after.is_some_and(|a| !a.is_whitespace())
                    && opens_after(before)
                {
                    stack.push(out.len());
                    if c == '_' {
                        underscored = true;
                    }
                }
                out.push(Part::Mark(mark));
            }
            continue;
        }
        text.push(c);
        i += 1;
    }
    flush(&mut out, &mut text);
    joined(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{Value, json};

    fn spans(nodes: &[Inline]) -> Vec<Value> {
        nodes
            .iter()
            .map(|n| match n {
                Inline::Text(s) => json!(s),
                Inline::Code(s) => json!(["code", s]),
                Inline::Bold(k) => [vec![json!("b")], spans(k)].concat().into(),
                Inline::Italic(k) => [vec![json!("i")], spans(k)].concat().into(),
                Inline::Link(url, k) => [vec![json!("a"), json!(url)], spans(k)].concat().into(),
                Inline::Image(url, alt) => json!(["img", url, alt]),
                Inline::Html(s) => json!(["html", s]),
            })
            .collect()
    }

    fn tree(blocks: &[Block]) -> Value {
        blocks
            .iter()
            .map(|b| match b {
                Block::Text(lines) => [
                    vec![json!("text")],
                    lines.iter().map(|l| Value::from(spans(l))).collect(),
                ]
                .concat()
                .into(),
                Block::Heading(level, nodes) => json!(["h", level, spans(nodes)]),
                Block::Code(code) => json!(["code", code]),
                Block::Table { align, head, rows } => {
                    let aligns: Vec<&str> = align
                        .iter()
                        .map(|a| match a {
                            Align::Left => "",
                            Align::Center => "center",
                            Align::Right => "right",
                        })
                        .collect();
                    let row = |cells: &Vec<Vec<Inline>>| -> Value {
                        cells
                            .iter()
                            .map(|c| Value::from(spans(c)))
                            .collect::<Vec<_>>()
                            .into()
                    };
                    [
                        vec![json!("table"), json!(aligns), row(head)],
                        rows.iter().map(row).collect(),
                    ]
                    .concat()
                    .into()
                }
                Block::List { numbers, items } => {
                    let head = match numbers {
                        Some(n) => vec![json!("ol"), json!(n)],
                        None => vec![json!("ul")],
                    };
                    [head, items.iter().map(|i| tree(i)).collect()]
                        .concat()
                        .into()
                }
            })
            .collect::<Vec<_>>()
            .into()
    }

    #[test]
    fn every_shared_fixture_parses_to_the_tree_the_web_board_draws() {
        let cases: Vec<Value> =
            serde_json::from_str(include_str!("../../internal/markdown-fixtures.json")).unwrap();
        assert!(cases.len() > 10);
        for case in cases {
            let md = case["md"].as_str().unwrap();
            assert_eq!(tree(&parse(md)), case["tree"], "{}", case["name"]);
        }
    }

    fn t(s: &str) -> Inline {
        Inline::Text(s.into())
    }

    #[test]
    fn plain_text_stays_one_text_block_with_its_blank_lines() {
        let tree = parse("one\n\ntwo");
        assert_eq!(
            tree,
            vec![Block::Text(vec![vec![t("one")], vec![], vec![t("two")]])]
        );
        assert!(plain(&tree));
    }

    #[test]
    fn task_14_comment_shape_reads_as_heading_list_and_links() {
        let tree = parse(
            "### Feeds: analysis\n\n- **feeds-snapshots-review.html**: the review (https://example.com/r.html)\n- `npm test` passes",
        );
        assert_eq!(tree[0], Block::Heading(3, vec![t("Feeds: analysis")]));
        let Block::List {
            numbers: None,
            items,
        } = &tree[1]
        else {
            panic!("{tree:?}")
        };
        assert_eq!(
            items[0],
            vec![Block::Text(vec![vec![
                Inline::Bold(vec![t("feeds-snapshots-review.html")]),
                t(": the review ("),
                Inline::Link(
                    "https://example.com/r.html".into(),
                    vec![t("https://example.com/r.html")]
                ),
                t(")"),
            ]])]
        );
        assert_eq!(
            items[1],
            vec![Block::Text(vec![vec![
                Inline::Code("npm test".into()),
                t(" passes")
            ]])]
        );
    }

    #[test]
    fn hostile_links_stay_text_and_html_tags_show_as_typed() {
        let tree = parse(
            "[x](javascript:alert(1)) <script>alert(1)</script> <img src=x onerror=alert(1)>",
        );
        assert!(plain(&tree), "{tree:?}");
        assert_eq!(
            words(match &tree[0] {
                Block::Text(l) => &l[0],
                _ => panic!(),
            }),
            "[x](javascript:alert(1)) <script>alert(1)</script> <img src=x onerror=alert(1)>"
        );
    }

    #[test]
    fn https_images_are_pictures_and_only_three_schemes_pass() {
        let tree = parse(
            "![a cat](https://example.com/cat.png) [m](mailto:ada@example.com) [f](file://x)",
        );
        let Block::Text(lines) = &tree[0] else {
            panic!()
        };
        assert_eq!(
            lines[0][0],
            Inline::Image("https://example.com/cat.png".into(), "a cat".into())
        );
        assert_eq!(
            lines[0][2],
            Inline::Link("mailto:ada@example.com".into(), vec![t("m")])
        );
        assert_eq!(lines[0][3], t(" [f](file://x)"));
    }

    #[test]
    fn emphasis_nests_and_lone_marks_stay() {
        let tree = parse("***both*** and 2 * 3 and snake_case_name");
        let Block::Text(lines) = &tree[0] else {
            panic!()
        };
        assert_eq!(
            lines[0][0],
            Inline::Bold(vec![Inline::Italic(vec![t("both")])])
        );
        assert_eq!(lines[0][1], t(" and 2 * 3 and snake_case_name"));
    }

    #[test]
    fn tables_ordered_lists_and_fences() {
        let tree = parse(
            "| a | b |\n|:-|-:|\n| 1 | 2 |\n\n3. three\n4. four\n   - deep\n\n```\nlet x = 1;\n```",
        );
        assert_eq!(
            tree[0],
            Block::Table {
                align: vec![Align::Left, Align::Right],
                head: vec![vec![t("a")], vec![t("b")]],
                rows: vec![vec![vec![t("1")], vec![t("2")]]],
            }
        );
        let Block::List {
            numbers: Some(numbers),
            items,
        } = &tree[1]
        else {
            panic!("{tree:?}")
        };
        assert_eq!(numbers, &[3, 4]);
        assert!(matches!(items[1][1], Block::List { numbers: None, .. }));
        assert_eq!(tree[2], Block::Code("let x = 1;".into()));
    }
}

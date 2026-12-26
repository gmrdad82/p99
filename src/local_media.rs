use std::fs;
use std::path::{Path, PathBuf};

use p99::client::Client;
use p99::wire::ATTACHMENT_LIMIT;

const MEDIA: [&str; 33] = [
    "png", "jpg", "jpeg", "webp", "gif", "avif", "heic", "heif", "bmp", "tif", "tiff", "svg",
    "mp4", "mov", "webm", "mkv", "avi", "m4v", "mpg", "mpeg", "mp3", "wav", "ogg", "opus", "oga",
    "flac", "m4a", "aac", "aif", "aiff", "wma", "jxl", "pdf",
];
const WORDS_IN_A_PATH: usize = 12;

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct Named {
    pub written: String,
    pub path: PathBuf,
    pub bytes: u64,
}

pub(crate) enum Cure<'a> {
    New,
    Attach,
    Card(&'a [String]),
}

struct Places {
    here: PathBuf,
    home: Option<PathBuf>,
}

pub(crate) fn check(
    client: &Client,
    texts: &[&str],
    attached: &[PathBuf],
    cure: Cure<'_>,
) -> Result<(), String> {
    if client.acts().is_none() {
        return Ok(());
    }
    match unattached(texts, attached).as_slice() {
        [] => Ok(()),
        found => Err(refused(found, &cure)),
    }
}

pub(crate) fn unattached(texts: &[&str], attached: &[PathBuf]) -> Vec<Named> {
    let places = Places {
        here: std::env::current_dir().unwrap_or_default(),
        home: p99::paths::home(),
    };
    missing(texts, attached, &places)
}

fn missing(texts: &[&str], attached: &[PathBuf], places: &Places) -> Vec<Named> {
    let sent: Vec<PathBuf> = attached
        .iter()
        .filter_map(|path| fs::canonicalize(places.here.join(path)).ok())
        .collect();
    let mut found: Vec<Named> = Vec::new();
    for named in texts.iter().flat_map(|text| named(text, places)) {
        if !sent.contains(&named.path) && !found.iter().any(|one| one.path == named.path) {
            found.push(named);
        }
    }
    found
}

pub(crate) fn refused(found: &[Named], cure: &Cure<'_>) -> String {
    let paths: Vec<String> = found
        .iter()
        .map(|one| one.path.display().to_string())
        .collect();
    let (what, them, they) = if found.len() == 1 {
        ("a file only this computer can open", "it", "it is")
    } else {
        ("files only this computer can open", "them", "they are")
    };
    let (big, fits): (Vec<&Named>, Vec<&Named>) = found
        .iter()
        .partition(|one| one.bytes > ATTACHMENT_LIMIT as u64);
    let mut said = format!(
        "your text names {}, {what}, so nothing was written.",
        paths.join(" and ")
    );
    if !fits.is_empty() {
        let quoted: Vec<String> = fits.iter().map(|one| shown(&one.path)).collect();
        match cure {
            Cure::New | Cure::Attach => said.push_str(&format!(
                " Run it again with --attach {} and say in the text what to look at.",
                quoted.join(" --attach ")
            )),
            Cure::Card(keys) => {
                let runs: Vec<String> = keys
                    .iter()
                    .map(|key| format!("p99 card attach {key} {}", quoted.join(" ")))
                    .collect();
                said.push_str(&format!(
                    " This command takes no files: run {} first, then name {them} in the text by file name, without the path.",
                    runs.join(" and ")
                ));
            }
        }
    }
    if !big.is_empty() {
        let names: Vec<String> = big.iter().map(|one| shown(&one.path)).collect();
        said.push_str(&format!(
            " {} is over the 20 MB a file may have: make a smaller copy, a short clip or a contact sheet, attach that and name it instead.",
            names.join(" and ")
        ));
    }
    if !matches!(cure, Cure::New) {
        said.push_str(&format!(
            " If {they} on the card already, name {them} by file name and id from p99 show instead of the path."
        ));
    }
    said
}

fn shown(path: &Path) -> String {
    let text = path.display().to_string();
    let plain = |c: char| c.is_alphanumeric() || "/._-+,@%:".contains(c);
    if text.chars().all(plain) {
        text
    } else if cfg!(windows) {
        format!("\"{text}\"")
    } else {
        format!("'{}'", text.replace('\'', "'\\''"))
    }
}

fn named(text: &str, places: &Places) -> Vec<Named> {
    let mut found = Vec::new();
    let mut fence: Option<(char, usize)> = None;
    let mut blank = true;
    let mut listed = false;
    let mut indented = false;
    for line in text.lines() {
        let trimmed = line.trim();
        if let Some((mark, count)) = fence {
            if run_of(trimmed, mark) >= count && trimmed.chars().all(|c| c == mark) {
                fence = None;
            } else {
                found.extend(whole(trimmed, false, places));
            }
            continue;
        }
        let opened = ['`', '~']
            .into_iter()
            .map(|mark| (mark, run_of(trimmed, mark)))
            .find(|(_, count)| *count >= 3);
        if let Some((mark, count)) = opened
            && !(mark == '`' && trimmed[count..].contains('`'))
        {
            fence = Some((mark, count));
            continue;
        }
        if trimmed.is_empty() {
            blank = true;
            continue;
        }
        let deep = line.starts_with("    ") || line.starts_with('\t');
        indented = deep && !listed && (blank || indented);
        if !deep {
            listed = is_item(trimmed) || (listed && !blank);
        }
        blank = false;
        if indented {
            found.extend(whole(trimmed, false, places));
        } else {
            prose(line, places, &mut found);
        }
    }
    found
}

fn run_of(text: &str, mark: char) -> usize {
    text.chars().take_while(|c| *c == mark).count()
}

fn is_item(line: &str) -> bool {
    let rest = line.trim_start_matches(|c: char| c.is_ascii_digit());
    let bullets: &[&str] = if rest.len() < line.len() {
        &[". ", ") "]
    } else {
        &["- ", "* ", "+ "]
    };
    bullets.iter().any(|bullet| rest.starts_with(bullet))
}

fn prose(line: &str, places: &Places, found: &mut Vec<Named>) {
    let line = without_code(line, places, found);
    let line = without_targets(&line, places, found);
    let line = without_quotes(&line, places, found);
    bare(&line, places, found);
}

fn without_code(line: &str, places: &Places, found: &mut Vec<Named>) -> String {
    let mut left = String::new();
    let mut rest = line;
    while let Some(at) = rest.find('`') {
        let count = run_of(&rest[at..], '`');
        let fence = &rest[at..at + count];
        let inside = &rest[at + count..];
        let mut end = None;
        let mut from = 0;
        while let Some(next) = inside[from..].find('`') {
            let start = from + next;
            let run = run_of(&inside[start..], '`');
            if run == count {
                end = Some(start);
                break;
            }
            from = start + run;
        }
        left.push_str(&rest[..at]);
        match end {
            Some(end) => {
                found.extend(whole(inside[..end].trim(), false, places));
                left.push(' ');
                rest = &inside[end + count..];
            }
            None => {
                left.push_str(&" ".repeat(fence.len()));
                rest = inside;
            }
        }
    }
    left.push_str(rest);
    left
}

fn without_targets(line: &str, places: &Places, found: &mut Vec<Named>) -> String {
    if line.trim_start().starts_with('[')
        && let Some((_, target)) = line.split_once("]: ")
    {
        found.extend(target_of(target, places));
        return String::new();
    }
    let mut left = String::new();
    let mut rest = line;
    while let Some(at) = rest.find("](") {
        let inside = &rest[at + 2..];
        let Some(end) = closing(inside) else { break };
        left.push_str(&rest[..at]);
        left.push(' ');
        found.extend(target_of(&inside[..end], places));
        rest = &inside[end + 1..];
    }
    left.push_str(rest);
    left
}

fn closing(text: &str) -> Option<usize> {
    if text.starts_with('<') {
        let end = text.find('>')?;
        return text[end..].find(')').map(|at| end + at);
    }
    let mut deep = 0;
    for (at, c) in text.char_indices() {
        match c {
            '(' => deep += 1,
            ')' if deep == 0 => return Some(at),
            ')' => deep -= 1,
            _ => {}
        }
    }
    None
}

fn target_of(raw: &str, places: &Places) -> Option<Named> {
    let raw = raw.trim();
    if let Some(inside) = raw.strip_prefix('<') {
        return whole(inside.split('>').next().unwrap_or_default(), true, places);
    }
    whole(raw, true, places).or_else(|| {
        let bare = [" \"", " '", " ("]
            .iter()
            .filter_map(|title| raw.find(title))
            .min()
            .map(|at| raw[..at].trim_end())?;
        whole(bare, true, places)
    })
}

fn without_quotes(line: &str, places: &Places, found: &mut Vec<Named>) -> String {
    let mut left = String::new();
    let mut rest = line;
    let pairs = [
        ('"', "\""),
        ('\'', "'"),
        ('“', "”"),
        ('„', "”"),
        ('‘', "’"),
        ('«', "»"),
    ];
    while let Some((at, open)) = rest
        .char_indices()
        .find(|(_, c)| pairs.iter().any(|(open, _)| open == c))
    {
        let close = pairs.iter().find(|(o, _)| *o == open).map_or("\"", |p| p.1);
        let inside = &rest[at + open.len_utf8()..];
        let hit = inside
            .match_indices(close)
            .find_map(|(end, _)| Some((end, whole(&inside[..end], false, places)?)));
        left.push_str(&rest[..at]);
        match hit {
            Some((end, one)) => {
                found.push(one);
                left.push(' ');
                rest = &inside[end + close.len()..];
            }
            None => {
                left.push(' ');
                rest = inside;
            }
        }
    }
    left.push_str(rest);
    left
}

fn bare(line: &str, places: &Places, found: &mut Vec<Named>) {
    let line = if cfg!(windows) {
        line.to_owned()
    } else {
        line.replace("\\ ", "\u{0}")
    };
    let words: Vec<String> = line
        .split_whitespace()
        .map(|word| word.replace('\u{0}', " "))
        .collect();
    let mut at = 0;
    while at < words.len() {
        let first = words[at].trim_start_matches(|c: char| "([{<*_,;:".contains(c));
        let mut joined = String::new();
        let mut next = at + 1;
        for (n, word) in words[at..].iter().take(WORDS_IN_A_PATH).enumerate() {
            joined = if n == 0 {
                first.to_owned()
            } else {
                format!("{joined} {word}")
            };
            if let Some(one) = whole(&joined, false, places).or_else(|| {
                whole(
                    joined.trim_end_matches(|c: char| ".,;:!?)]}>*_…".contains(c)),
                    false,
                    places,
                )
            }) {
                found.push(one);
                next = at + n + 1;
                break;
            }
            if !starts_a_path(first) {
                break;
            }
        }
        at = next;
    }
}

fn starts_a_path(word: &str) -> bool {
    ["/", "~/", "./", "../", "file:/", "$HOME/", "${HOME}/"]
        .iter()
        .any(|start| word.starts_with(start))
        || Path::new(word).is_absolute()
}

fn whole(written: &str, target: bool, places: &Places) -> Option<Named> {
    let written = written.trim();
    let local = match written.strip_prefix("file:") {
        Some(rest) => {
            let rest = rest.strip_prefix("//").unwrap_or(rest);
            let path = decoded(rest.strip_prefix("localhost").unwrap_or(rest))?;
            match path.get(1..3) {
                Some(drive) if cfg!(windows) && drive.ends_with(':') => path[1..].to_owned(),
                _ => path,
            }
        }
        None if written.contains("://") => return None,
        None if target || written.contains('/') || Path::new(written).is_absolute() => {
            written.to_owned()
        }
        None if cfg!(windows) && written.contains('\\') => written.to_owned(),
        None => return None,
    };
    let bare = ["#", "?"]
        .iter()
        .filter_map(|end| local.find(end))
        .min()
        .map(|at| local[..at].to_owned());
    let line = local
        .split_once(':')
        .filter(|(_, tail)| tail.chars().all(|c| c.is_ascii_digit() || c == ':'))
        .map(|(head, _)| head.to_owned());
    [Some(local.clone()), decoded(&local), bare, line]
        .into_iter()
        .flatten()
        .find_map(|path| kept(&path, written, places))
}

fn kept(path: &str, written: &str, places: &Places) -> Option<Named> {
    let home = ["~/", "$HOME/", "${HOME}/"]
        .iter()
        .find_map(|start| path.strip_prefix(start));
    let full = match home {
        Some(rest) => places.home.as_ref()?.join(rest),
        None => places.here.join(path),
    };
    let kind = full.extension()?.to_str()?.to_ascii_lowercase();
    if !MEDIA.contains(&kind.as_str()) {
        return None;
    }
    let facts = fs::metadata(&full).ok()?;
    if !facts.is_file() || facts.len() == 0 {
        return None;
    }
    Some(Named {
        written: written.to_owned(),
        path: fs::canonicalize(&full).ok()?,
        bytes: facts.len(),
    })
}

fn decoded(text: &str) -> Option<String> {
    if !text.contains('%') {
        return Some(text.to_owned());
    }
    let bytes = text.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut at = 0;
    while at < bytes.len() {
        let hex = (bytes[at] == b'%')
            .then(|| bytes.get(at + 1..at + 3))
            .flatten()
            .and_then(|two| std::str::from_utf8(two).ok())
            .and_then(|two| u8::from_str_radix(two, 16).ok());
        match hex {
            Some(byte) => {
                out.push(byte);
                at += 3;
            }
            None => {
                out.push(bytes[at]);
                at += 1;
            }
        }
    }
    String::from_utf8(out).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn places(name: &str) -> Places {
        let home = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("local-media")
            .join(format!("{name}-{}", std::process::id()));
        let here = home.join("work");
        for path in [
            "shots/cart.png",
            "shots/My Cart (2).PNG",
            "shots/it's.pdf",
            "clip.mp4",
            "voice.wav",
            "main.rs",
            "work/cart.png",
            "work/crops/a.webp",
        ] {
            let file = home.join(path);
            fs::create_dir_all(file.parent().unwrap()).unwrap();
            fs::write(file, "words").unwrap();
        }
        fs::create_dir_all(home.join("folder.png")).unwrap();
        fs::write(home.join("nothing.png"), "").unwrap();
        Places {
            home: Some(fs::canonicalize(&home).unwrap()),
            here: fs::canonicalize(&here).unwrap(),
        }
    }

    fn finds(places: &Places, text: &str) -> Vec<String> {
        let home = places.home.as_ref().unwrap();
        missing(
            &[&text.replace("HOME_", &home.display().to_string())],
            &[],
            places,
        )
        .iter()
        .map(|one| {
            one.path
                .strip_prefix(home)
                .unwrap()
                .to_str()
                .unwrap()
                .replace('\\', "/")
        })
        .collect()
    }

    #[test]
    fn every_way_of_naming_a_local_picture_video_sound_or_pdf_is_found() {
        let at = places("found");
        for (text, path) in [
            ("Look at HOME_/shots/cart.png.", "shots/cart.png"),
            ("(see HOME_/shots/cart.png)", "shots/cart.png"),
            ("the total, ~/shots/cart.png, is 0", "shots/cart.png"),
            ("$HOME/clip.mp4 shows it", "clip.mp4"),
            ("**`HOME_/shots/cart.png`**", "shots/cart.png"),
            ("`~/shots/My Cart (2).PNG`", "shots/My Cart (2).PNG"),
            ("\"HOME_/shots/My Cart (2).PNG\"", "shots/My Cart (2).PNG"),
            ("in 'HOME_/shots/it's.pdf' page 2", "shots/it's.pdf"),
            ("“HOME_/voice.wav”", "voice.wav"),
            (
                "here HOME_/shots/My Cart (2).PNG is off",
                "shots/My Cart (2).PNG",
            ),
            ("![the cart](HOME_/shots/cart.png)", "shots/cart.png"),
            (
                "[cart](<HOME_/shots/My Cart (2).PNG>)",
                "shots/My Cart (2).PNG",
            ),
            (
                "[cart](HOME_/shots/My%20Cart%20(2).PNG \"the cart\")",
                "shots/My Cart (2).PNG",
            ),
            ("[cart]: HOME_/shots/cart.png", "shots/cart.png"),
            ("![here](cart.png)", "work/cart.png"),
            (
                "file://HOME_/shots/My%20Cart%20(2).PNG",
                "shots/My Cart (2).PNG",
            ),
            ("file://localhostHOME_/clip.mp4#t=10", "clip.mp4"),
            ("crops/a.webp and more", "work/crops/a.webp"),
            ("../clip.mp4", "clip.mp4"),
            ("HOME_/work/../clip.mp4", "clip.mp4"),
            ("HOME_/shots/cart.png:12", "shots/cart.png"),
            ("```\nHOME_/shots/cart.png\n```", "shots/cart.png"),
            ("- one\n    HOME_/clip.mp4", "clip.mp4"),
        ] {
            assert_eq!(finds(&at, text), [path], "{text}");
        }
        #[cfg(unix)]
        assert_eq!(
            finds(&at, r"HOME_/shots/My\ Cart\ (2).PNG"),
            ["shots/My Cart (2).PNG"]
        );
        assert_eq!(
            finds(&at, "HOME_/clip.mp4 beside ~/clip.mp4 and ~/voice.wav"),
            ["clip.mp4", "voice.wav"]
        );
    }

    #[test]
    fn code_folders_missing_files_links_prose_and_commands_are_left_alone() {
        let at = places("left");
        for text in [
            "fixed in HOME_/main.rs and src/turns.rs:12",
            "HOME_/folder.png and HOME_/shots/ and ~/shots",
            "HOME_/shots/gone.png, `~/gone.mp4`",
            "HOME_/nothing.png",
            "https://example.com/shots/cart.png",
            "[cart](https://example.com/crops/a.webp)",
            "p99://card/acme/BUG-12 and https://p99.example.com/_p99/view/41/1/2/abc",
            "the picture cart.png is attached (id 41), see `cart.png`",
            "png/jpg and and/or, 1/2, it's 5'",
            "```sh\npcod trim HOME_/clip.mp4 --to 5 out.mp4\n```",
            "~~~\n$ open HOME_/shots/cart.png\n~~~",
            "run `pcod probe HOME_/clip.mp4` first",
            "like this:\n\n    pcod probe HOME_/clip.mp4\n    open HOME_/shots/cart.png",
        ] {
            assert_eq!(finds(&at, text), Vec::<String>::new(), "{text}");
        }
    }

    #[test]
    fn only_the_same_file_counts_as_attached_never_the_same_name() {
        let at = places("same");
        let home = at.home.clone().unwrap();
        let text = "Look at ~/shots/cart.png";
        assert_eq!(
            missing(&[text], &[home.join("work/cart.png")], &at).len(),
            1
        );
        assert_eq!(missing(&[text], &["cart.png".into()], &at).len(), 1);
        assert_eq!(missing(&[text], &["../shots/cart.png".into()], &at), []);
        #[cfg(unix)]
        {
            let link = home.join("link.png");
            let _ = std::os::unix::fs::symlink(home.join("shots/cart.png"), &link);
            assert_eq!(missing(&[text], &[link], &at), []);
        }
    }

    #[test]
    fn the_refusal_names_the_file_and_a_way_that_works_for_the_command() {
        let small = Named {
            written: String::new(),
            path: "/home/ada/My Cart.png".into(),
            bytes: 9,
        };
        let large = Named {
            written: String::new(),
            path: "/home/ada/long.mp4".into(),
            bytes: 21 << 20,
        };
        assert_eq!(
            refused(std::slice::from_ref(&small), &Cure::Attach),
            "your text names /home/ada/My Cart.png, a file only this computer can open, so nothing was written. Run it again with --attach '/home/ada/My Cart.png' and say in the text what to look at. If it is on the card already, name it by file name and id from p99 show instead of the path."
        );
        let keys = ["BUG-12".to_owned()];
        let said = refused(&[small, large], &Cure::Card(&keys));
        assert!(
            said.contains("run p99 card attach BUG-12 '/home/ada/My Cart.png' first, then name them in the text by file name"),
            "{said}"
        );
        assert!(
            said.contains("/home/ada/long.mp4 is over the 20 MB"),
            "{said}"
        );
        assert!(!said.contains("--attach"), "{said}");
    }
}

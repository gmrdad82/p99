use unicode_normalization::char::is_combining_mark;

const ZWJ: char = '\u{200d}';

fn joins(c: char) -> bool {
    is_combining_mark(c)
        || matches!(c,
        ZWJ
        | '\u{20e3}'
        | '\u{fe00}'..='\u{fe0f}'
        | '\u{1f3fb}'..='\u{1f3ff}'
        | '\u{e0020}'..='\u{e007f}')
}

fn regional(c: char) -> bool {
    matches!(c, '\u{1f1e6}'..='\u{1f1ff}')
}

fn first_len(text: &str) -> usize {
    let mut chars = text.char_indices();
    let Some((_, first)) = chars.next() else {
        return 0;
    };
    let mut end = first.len_utf8();
    let mut glued = first == ZWJ;
    let mut pair = regional(first);
    for (at, c) in chars {
        let takes = glued || joins(c) || (pair && regional(c));
        if !takes {
            break;
        }
        pair = false;
        glued = c == ZWJ;
        end = at + c.len_utf8();
    }
    end
}

pub fn clusters(text: &str) -> impl Iterator<Item = (usize, &str)> {
    let mut at = 0;
    std::iter::from_fn(move || {
        let rest = &text[at..];
        let len = first_len(rest);
        (len > 0).then(|| {
            let from = at;
            at += len;
            (from, &rest[..len])
        })
    })
}

pub fn take(text: &str, most: usize) -> &str {
    clusters(text).nth(most).map_or(text, |(at, _)| &text[..at])
}

pub fn pop(text: &mut String) -> bool {
    match clusters(text).last() {
        Some((at, _)) => {
            text.truncate(at);
            true
        }
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parts(text: &str) -> Vec<&str> {
        clusters(text).map(|(_, part)| part).collect()
    }

    #[test]
    fn each_emoji_stays_whole_with_its_joiners_tones_and_selector() {
        let text = "ok 🙂👍✅🎉⚠\u{fe0f}👨\u{200d}💻👍\u{1f3fd}🇪🇸1\u{fe0f}\u{20e3}";
        assert_eq!(
            parts(text),
            [
                "o",
                "k",
                " ",
                "🙂",
                "👍",
                "✅",
                "🎉",
                "⚠\u{fe0f}",
                "👨\u{200d}💻",
                "👍\u{1f3fd}",
                "🇪🇸",
                "1\u{fe0f}\u{20e3}"
            ]
        );
    }

    #[test]
    fn a_cut_never_splits_an_emoji() {
        let text = "Hi 👨\u{200d}💻⚠\u{fe0f}";
        assert_eq!(take(text, 3), "Hi ");
        assert_eq!(take(text, 4), "Hi 👨\u{200d}💻");
        assert_eq!(take(text, 9), text);
        assert_eq!(
            crate::wire::cut("Hi 👨\u{200d}💻⚠\u{fe0f} ok", 6),
            "Hi 👨\u{200d}💻⚠\u{fe0f}…"
        );
    }

    #[test]
    fn backspace_takes_a_whole_emoji() {
        let mut text = "Hi ⚠\u{fe0f}👨\u{200d}💻".to_owned();
        assert!(pop(&mut text));
        assert_eq!(text, "Hi ⚠\u{fe0f}");
        assert!(pop(&mut text));
        assert_eq!(text, "Hi ");
        let mut empty = String::new();
        assert!(!pop(&mut empty));
    }
}

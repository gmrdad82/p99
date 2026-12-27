use serde::Serialize;
use std::path::Path;

pub const MOST_MS: u64 = 300_000;
const OVERRUN_MS: u64 = 1000;
const MOST_BYTES: usize = 5 * 1024 * 1024;
const OPUS_RATE: u64 = 48_000;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Voice {
    pub file: String,
    pub ms: u64,
    #[serde(skip)]
    pub sound: crate::local::Upload,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Sound {
    pub ms: u64,
    pub upload: crate::local::Upload,
}

impl Sound {
    pub fn read(path: &Path) -> Result<Sound, String> {
        let shown = path.display();
        crate::wire::check_files(std::slice::from_ref(&path.to_path_buf()))?;
        let upload = crate::wire::read_file(path)?;
        let (_, kind, bytes) = &upload;
        if !matches!(*kind, "audio/mp4" | "audio/ogg") {
            return Err(format!(
                "{shown} isn't an .m4a or .ogg sound; a voice note is one of the two"
            ));
        }
        if bytes.len() > MOST_BYTES {
            return Err(format!(
                "{shown} is over 5 MB; a voice note is a small file"
            ));
        }
        let ms = length(bytes)
            .ok_or_else(|| format!("{shown} doesn't say how long it is; record it again"))?;
        if ms > MOST_MS + OVERRUN_MS {
            return Err(format!(
                "{shown} is {} long; a voice note is five minutes at most",
                clock(ms)
            ));
        }
        Ok(Sound {
            ms: ms.min(MOST_MS),
            upload,
        })
    }

    pub fn for_comment(self, client_uid: &str) -> Voice {
        let (name, _, bytes) = &self.upload;
        Voice {
            file: crate::wire::file_uid(client_uid, name, bytes),
            ms: self.ms,
            sound: self.upload,
        }
    }
}

pub fn clock(ms: u64) -> String {
    let seconds = ((ms + 500) / 1000).max(1);
    format!("{}:{:02}", seconds / 60, seconds % 60)
}

pub fn label(ms: u64) -> String {
    format!("Voice note, {}", clock(ms))
}

pub fn said(body: &str, ms: Option<u64>) -> String {
    match ms.map(label) {
        Some(label) if body.trim() != label => format!("{label}: {body}"),
        _ => body.to_owned(),
    }
}

pub fn length(bytes: &[u8]) -> Option<u64> {
    if bytes.starts_with(b"OggS") {
        ogg(bytes)
    } else {
        boxed(bytes)
    }
    .filter(|ms| *ms > 0)
}

fn be32(bytes: &[u8], at: usize) -> Option<u64> {
    let raw: [u8; 4] = bytes.get(at..at + 4)?.try_into().ok()?;
    Some(u64::from(u32::from_be_bytes(raw)))
}

fn be64(bytes: &[u8], at: usize) -> Option<u64> {
    let raw: [u8; 8] = bytes.get(at..at + 8)?.try_into().ok()?;
    Some(u64::from_be_bytes(raw))
}

fn boxes(bytes: &[u8]) -> impl Iterator<Item = (&[u8], &[u8])> {
    let mut at = 0;
    std::iter::from_fn(move || {
        let kind = bytes.get(at + 4..at + 8)?;
        let (head, size) = match be32(bytes, at)? {
            0 => (8, bytes.len() - at),
            1 => (16, usize::try_from(be64(bytes, at + 8)?).ok()?),
            size => (8, usize::try_from(size).ok()?),
        };
        let end = at.checked_add(size.max(head))?.min(bytes.len());
        let inside = bytes.get(at + head..end)?;
        at = end;
        Some((kind, inside))
    })
}

fn child<'a>(bytes: &'a [u8], name: &[u8; 4]) -> Option<&'a [u8]> {
    boxes(bytes)
        .find(|(kind, _)| *kind == name)
        .map(|(_, inside)| inside)
}

fn boxed(bytes: &[u8]) -> Option<u64> {
    let moov = child(bytes, b"moov")?;
    let mvhd = child(moov, b"mvhd")?;
    let wide = *mvhd.first()? == 1;
    let (scale, long) = if wide {
        (be32(mvhd, 20)?, be64(mvhd, 24)?)
    } else {
        (be32(mvhd, 12)?, be32(mvhd, 16)?)
    };
    let long = match long {
        0 => {
            let mehd = child(child(moov, b"mvex")?, b"mehd")?;
            if *mehd.first()? == 1 {
                be64(mehd, 4)?
            } else {
                be32(mehd, 4)?
            }
        }
        long => long,
    };
    long.checked_mul(1000)?.checked_div(scale)
}

fn ogg(bytes: &[u8]) -> Option<u64> {
    let (mut at, mut heard, mut last) = (0, None, 0);
    while bytes.get(at..at + 4) == Some(b"OggS") {
        let laces = usize::from(*bytes.get(at + 26)?);
        let table = bytes.get(at + 27..at + 27 + laces)?;
        let start = at + 27 + laces;
        if heard.is_none() {
            heard = Some(if bytes.get(start..start + 8)? == b"OpusHead" {
                let skip: [u8; 2] = bytes.get(start + 10..start + 12)?.try_into().ok()?;
                (u64::from(u16::from_le_bytes(skip)), OPUS_RATE)
            } else {
                let rate: [u8; 4] = bytes.get(start + 12..start + 16)?.try_into().ok()?;
                (0, u64::from(u32::from_le_bytes(rate)))
            });
        }
        let granule: [u8; 8] = bytes.get(at + 6..at + 14)?.try_into().ok()?;
        if let Some(granule) = u64::try_from(i64::from_le_bytes(granule))
            .ok()
            .filter(|g| *g > 0)
        {
            last = granule;
        }
        at = start + table.iter().map(|lace| usize::from(*lace)).sum::<usize>();
    }
    let (skip, rate) = heard?;
    last.saturating_sub(skip)
        .checked_mul(1000)?
        .checked_div(rate)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn part(name: &[u8; 4], inside: &[u8]) -> Vec<u8> {
        let mut out = u32::try_from(inside.len() + 8)
            .unwrap()
            .to_be_bytes()
            .to_vec();
        out.extend(name);
        out.extend(inside);
        out
    }

    fn m4a(scale: u32, long: u32, more: &[u8]) -> Vec<u8> {
        let mut head = vec![0; 100];
        head[12..16].copy_from_slice(&scale.to_be_bytes());
        head[16..20].copy_from_slice(&long.to_be_bytes());
        let mut moov = part(b"mvhd", &head);
        moov.extend(more);
        [
            part(b"ftyp", b"M4A \0\0\0\0"),
            part(b"mdat", &[7; 64]),
            part(b"moov", &moov),
        ]
        .concat()
    }

    const OGG: &[u8] = include_bytes!("../../worker/test/fixtures/voice.ogg");

    #[test]
    fn a_length_reads_as_minutes_and_seconds_like_on_the_space() {
        let said: Vec<String> = [400, 1000, 42_400, 59_700, 300_000].map(label).into();
        assert_eq!(
            said,
            [
                "Voice note, 0:01",
                "Voice note, 0:01",
                "Voice note, 0:42",
                "Voice note, 1:00",
                "Voice note, 5:00"
            ]
        );
    }

    #[test]
    fn what_a_voice_note_says_in_a_list_names_it_once() {
        assert_eq!(said("Voice note, 0:42", Some(42_000)), "Voice note, 0:42");
        assert_eq!(
            said("The cart.", Some(42_000)),
            "Voice note, 0:42: The cart."
        );
        assert_eq!(said("The cart.", None), "The cart.");
    }

    #[test]
    fn the_length_is_read_from_an_m4a_and_an_ogg() {
        assert_eq!(length(&m4a(48_000, 48_000 * 42, &[])), Some(42_000));
        let mehd = part(b"mvex", &part(b"mehd", &[0, 0, 0, 0, 0, 0, 0x1f, 0x40]));
        assert_eq!(length(&m4a(1000, 0, &mehd)), Some(8000));
        assert_eq!(length(&m4a(1000, 0, &[])), None);
        assert_eq!(length(b"words, not a sound"), None);
        assert_eq!(length(&OGG[..40]), None);
        let ms = length(OGG).unwrap();
        assert!((2960..=3040).contains(&ms), "{ms}");
    }

    #[test]
    fn only_a_small_sound_of_five_minutes_at_most_is_a_voice_note() {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join("local-tests")
            .join(format!("voice-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let file = |name: &str, bytes: &[u8]| {
            let path = dir.join(name);
            std::fs::write(&path, bytes).unwrap();
            Sound::read(&path)
        };
        assert_eq!(file("a.m4a", &m4a(1000, 300_700, &[])).unwrap().ms, MOST_MS);
        assert_eq!(file("a.ogg", OGG).unwrap().upload.1, "audio/ogg");
        for (name, bytes, why) in [
            ("b.m4a", m4a(1000, 302_000, &[]), "five minutes at most"),
            ("c.wav", b"RIFF".to_vec(), "isn't an .m4a or .ogg"),
            ("d.m4a", m4a(1000, 0, &[]), "doesn't say how long"),
            ("e.m4a", vec![0; MOST_BYTES + 1], "over 5 MB"),
            ("f.m4a", Vec::new(), "is empty"),
        ] {
            let said = file(name, &bytes).unwrap_err();
            assert!(said.contains(why), "{name}: {said}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }
}

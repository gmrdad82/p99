use std::io::Read;

use crate::export::BLOCK;

fn number(field: &[u8]) -> Option<u64> {
    if field.first()? & 0x80 != 0 {
        return field[1..]
            .iter()
            .try_fold(u64::from(field[0] & 0x7f), |n, &b| {
                n.checked_mul(256)?.checked_add(u64::from(b))
            });
    }
    let text = std::str::from_utf8(field).ok()?;
    let text = text.trim_matches(['\0', ' ']);
    if text.is_empty() {
        return Some(0);
    }
    u64::from_str_radix(text, 8).ok()
}

fn text(field: &[u8]) -> String {
    let end = field.iter().position(|&b| b == 0).unwrap_or(field.len());
    String::from_utf8_lossy(&field[..end]).into_owned()
}

pub fn read(
    mut input: impl Read,
    mut each: impl FnMut(&str, u64, &mut dyn Read) -> Result<(), String>,
) -> Result<(), String> {
    let broken = || "its list of files is cut short".to_owned();
    let mut long: Option<String> = None;
    loop {
        let mut head = [0u8; BLOCK];
        input.read_exact(&mut head).map_err(|_| broken())?;
        if head.iter().all(|&b| b == 0) {
            return Ok(());
        }
        let size = number(&head[124..136]).ok_or_else(broken)?;
        let mut body = (&mut input).take(size);
        match head[156] {
            b'L' => {
                let mut name = Vec::new();
                body.read_to_end(&mut name).map_err(|e| e.to_string())?;
                long = Some(text(&name));
            }
            b'0' | 0 => {
                let mut name = long.take().unwrap_or_else(|| text(&head[..100]));
                let prefix = text(&head[345..500]);
                if &head[257..263] == b"ustar\0" && !prefix.is_empty() {
                    name = format!("{prefix}/{name}");
                }
                each(name.strip_prefix("./").unwrap_or(&name), size, &mut body)?;
            }
            b'5' => long = None,
            kind => {
                return Err(format!(
                    "it holds an entry of a kind P99 does not read ({})",
                    char::from(kind)
                ));
            }
        }
        std::io::copy(&mut body, &mut std::io::sink()).map_err(|e| e.to_string())?;
        if body.limit() != 0 {
            return Err(broken());
        }
        let pad = (BLOCK as u64 - size % BLOCK as u64) % BLOCK as u64;
        std::io::copy(&mut (&mut input).take(pad), &mut std::io::sink())
            .map_err(|e| e.to_string())?;
    }
}

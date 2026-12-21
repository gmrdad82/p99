use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Component, Path, PathBuf};

pub const MAX_BYTES: u64 = 1024 * 1024 * 1024;
const BLOCK: usize = 512;
pub const PROGRAMS: [&str; 2] = ["p99", "p99-app"];
const UNDER: [&str; 3] = ["bin", "lib", "share"];
pub const VERSIONS: &str = "opt/p99";

fn plain(name: &str) -> Result<PathBuf, String> {
    let bad = || format!("the archive holds {name}, which is not a plain relative path");
    let path = Path::new(name);
    let mut out = PathBuf::new();
    for part in path.components() {
        match part {
            Component::Normal(part) => out.push(part),
            Component::CurDir => {}
            _ => return Err(bad()),
        }
    }
    if out.as_os_str().is_empty() {
        return Err(bad());
    }
    Ok(out)
}

pub fn place(name: &str) -> Result<PathBuf, String> {
    let path = plain(name)?;
    let mut parts = path.components();
    let first = parts
        .next()
        .and_then(|part| part.as_os_str().to_str())
        .unwrap_or_default()
        .to_owned();
    if parts.next().is_none() {
        if PROGRAMS.contains(&first.as_str()) || PROGRAMS.contains(&format!("{first}.exe").as_str())
        {
            return Ok(Path::new("bin").join(first));
        }
        if UNDER.contains(&first.as_str()) {
            return Ok(path);
        }
        return Ok(Path::new("share").join("p99").join(first));
    }
    if UNDER.contains(&first.as_str())
        || (path.starts_with(VERSIONS) && path.components().count() > 3)
    {
        return Ok(path);
    }
    Err(format!(
        "the archive holds {name}, outside bin, lib, share and {VERSIONS}/<version>"
    ))
}

fn octal(field: &[u8]) -> Option<u64> {
    let text = std::str::from_utf8(field).ok()?;
    let text = text.trim_matches(|c: char| c == '\0' || c == ' ');
    if text.is_empty() {
        return Some(0);
    }
    u64::from_str_radix(text, 8).ok()
}

fn text(field: &[u8]) -> String {
    let end = field.iter().position(|b| *b == 0).unwrap_or(field.len());
    String::from_utf8_lossy(&field[..end]).into_owned()
}

fn padded(size: u64) -> u64 {
    size + ((BLOCK as u64 - size % BLOCK as u64) % BLOCK as u64)
}

fn read_body(tar: &mut impl Read, size: u64) -> Result<Vec<u8>, String> {
    if size > 1024 * 1024 {
        return Err("the archive holds a header larger than it may".to_owned());
    }
    let mut body = vec![0u8; padded(size) as usize];
    tar.read_exact(&mut body)
        .map_err(|_| "the archive ended inside a file".to_owned())?;
    body.truncate(size as usize);
    Ok(body)
}

fn pax_path(body: &[u8]) -> Option<String> {
    let text = String::from_utf8_lossy(body);
    text.lines()
        .filter_map(|line| line.split_once(' ').map(|(_, record)| record))
        .find_map(|record| record.strip_prefix("path="))
        .map(str::to_owned)
}

#[cfg(unix)]
pub fn set_mode(path: &Path, mode: u32) -> std::io::Result<()> {
    use std::os::unix::fs::PermissionsExt;
    fs::set_permissions(path, fs::Permissions::from_mode(mode))
}

#[cfg(not(unix))]
pub fn set_mode(_path: &Path, _mode: u32) -> std::io::Result<()> {
    Ok(())
}

pub fn untar(archive: &Path, into: &Path) -> Result<Vec<PathBuf>, String> {
    let file = File::open(archive).map_err(|e| format!("{}: {e}", archive.display()))?;
    let mut tar = flate2::read::GzDecoder::new(std::io::BufReader::new(file));
    let mut header = [0u8; BLOCK];
    let mut long: Option<String> = None;
    let mut total: u64 = 0;
    let mut files = Vec::new();
    loop {
        if tar.read_exact(&mut header).is_err() {
            return Err("the archive ended before its end mark".to_owned());
        }
        if header.iter().all(|b| *b == 0) {
            return Ok(files);
        }
        let size = octal(&header[124..136]).ok_or("a tar header's size is unreadable")?;
        let kind = header[156];
        let mut name = text(&header[0..100]);
        let prefix = text(&header[345..500]);
        if !prefix.is_empty() && &header[257..262] == b"ustar" {
            name = format!("{prefix}/{name}");
        }
        if let Some(named) = long.take() {
            name = named;
        }
        match kind {
            b'L' => {
                long = Some(text(&read_body(&mut tar, size)?));
                continue;
            }
            b'x' => {
                long = pax_path(&read_body(&mut tar, size)?);
                continue;
            }
            b'g' => {
                read_body(&mut tar, size)?;
                continue;
            }
            _ => {}
        }
        let name = name.strip_prefix("./").unwrap_or(&name).to_owned();
        if kind == b'5' {
            if !name.trim_end_matches('/').is_empty() {
                let dir = into.join(place(name.trim_end_matches('/'))?);
                fs::create_dir_all(&dir).map_err(|e| format!("{}: {e}", dir.display()))?;
            }
            continue;
        }
        if kind != b'0' && kind != 0 {
            return Err(format!(
                "the archive holds {name}, which is not a plain file or folder"
            ));
        }
        total += size;
        if total > MAX_BYTES {
            return Err("the archive holds more than the largest install allowed".to_owned());
        }
        let rel = place(&name)?;
        let path = into.join(&rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        let mut out = File::create(&path).map_err(|e| format!("{}: {e}", path.display()))?;
        let copied = std::io::copy(&mut (&mut tar).take(size), &mut out)
            .map_err(|_| "the archive did not unpack".to_owned())?;
        if copied != size {
            return Err("the archive ended inside a file".to_owned());
        }
        let skip = padded(size) - size;
        std::io::copy(&mut (&mut tar).take(skip), &mut std::io::sink())
            .map_err(|_| "the archive did not unpack".to_owned())?;
        out.flush().map_err(|e| e.to_string())?;
        let mode = octal(&header[100..108]).unwrap_or(0o644) as u32 & 0o777;
        set_mode(&path, if mode & 0o111 != 0 { 0o755 } else { 0o644 })
            .map_err(|e| format!("{}: {e}", path.display()))?;
        files.push(rel);
    }
}

fn le16(bytes: &[u8], at: usize) -> Option<usize> {
    Some(u16::from_le_bytes(bytes.get(at..at + 2)?.try_into().ok()?) as usize)
}

fn le32(bytes: &[u8], at: usize) -> Option<usize> {
    Some(u32::from_le_bytes(bytes.get(at..at + 4)?.try_into().ok()?) as usize)
}

fn stays_inside(link: &Path, target: &str) -> bool {
    let target = Path::new(target);
    if target.is_absolute() {
        return false;
    }
    let mut depth: i64 = link.components().count() as i64 - 1;
    for part in target.components() {
        match part {
            Component::ParentDir => depth -= 1,
            Component::Normal(_) => depth += 1,
            Component::CurDir => {}
            _ => return false,
        }
        if depth < 1 {
            return false;
        }
    }
    true
}

pub fn unzip(archive: &Path, into: &Path) -> Result<Vec<PathBuf>, String> {
    let bytes = fs::read(archive).map_err(|e| format!("{}: {e}", archive.display()))?;
    let torn = || "the archive is not a readable zip".to_owned();
    let tail = bytes.len().saturating_sub(22 + 65_535);
    let end = (tail..bytes.len().saturating_sub(21))
        .rev()
        .find(|at| bytes[*at..].starts_with(&[0x50, 0x4b, 0x05, 0x06]))
        .ok_or_else(torn)?;
    let count = le16(&bytes, end + 10).ok_or_else(torn)?;
    let mut at = le32(&bytes, end + 16).ok_or_else(torn)?;
    let mut total: u64 = 0;
    let mut tops: Vec<PathBuf> = Vec::new();
    for _ in 0..count {
        if !bytes
            .get(at..)
            .is_some_and(|b| b.starts_with(&[0x50, 0x4b, 0x01, 0x02]))
        {
            return Err(torn());
        }
        let flags = le16(&bytes, at + 8).ok_or_else(torn)?;
        let method = le16(&bytes, at + 10).ok_or_else(torn)?;
        let crc = le32(&bytes, at + 16).ok_or_else(torn)?;
        let packed = le32(&bytes, at + 20).ok_or_else(torn)?;
        let size = le32(&bytes, at + 24).ok_or_else(torn)?;
        let long = le16(&bytes, at + 28).ok_or_else(torn)?;
        let extra = le16(&bytes, at + 30).ok_or_else(torn)?;
        let comment = le16(&bytes, at + 32).ok_or_else(torn)?;
        let attrs = le32(&bytes, at + 38).ok_or_else(torn)?;
        let local = le32(&bytes, at + 42).ok_or_else(torn)?;
        let name = bytes.get(at + 46..at + 46 + long).ok_or_else(torn)?;
        let name = String::from_utf8_lossy(name).into_owned();
        at += 46 + long + extra + comment;
        if name.starts_with("__MACOSX/")
            || name
                .rsplit('/')
                .find(|part| !part.is_empty())
                .is_some_and(|last| last.starts_with("._"))
        {
            continue;
        }
        let rel = plain(name.trim_end_matches('/'))?;
        if let Some(top) = rel
            .components()
            .next()
            .map(|c| PathBuf::from(c.as_os_str()))
            && !tops.contains(&top)
        {
            tops.push(top);
        }
        let path = into.join(&rel);
        if name.ends_with('/') {
            fs::create_dir_all(&path).map_err(|e| format!("{}: {e}", path.display()))?;
            continue;
        }
        total += size as u64;
        if flags & 1 != 0 || total > MAX_BYTES || packed == u32::MAX as usize {
            return Err("the archive holds a file this update will not take".to_owned());
        }
        if !bytes
            .get(local..)
            .is_some_and(|b| b.starts_with(&[0x50, 0x4b, 0x03, 0x04]))
        {
            return Err(torn());
        }
        let start = local
            + 30
            + le16(&bytes, local + 26).ok_or_else(torn)?
            + le16(&bytes, local + 28).ok_or_else(torn)?;
        let packed = bytes.get(start..start + packed).ok_or_else(torn)?;
        let mut body = Vec::with_capacity(size);
        match method {
            0 => body.extend_from_slice(packed),
            8 => {
                flate2::read::DeflateDecoder::new(packed)
                    .take(size as u64 + 1)
                    .read_to_end(&mut body)
                    .map_err(|_| "the archive did not unpack".to_owned())?;
            }
            _ => return Err("the archive uses a compression this update does not read".to_owned()),
        }
        let mut sum = flate2::Crc::new();
        sum.update(&body);
        if body.len() != size || sum.sum() as usize != crc {
            return Err("the archive's file does not match its checksum".to_owned());
        }
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| format!("{}: {e}", parent.display()))?;
        }
        let mode = (attrs >> 16) as u32;
        if mode & 0o170000 == 0o120000 {
            let target = String::from_utf8_lossy(&body).into_owned();
            if !stays_inside(&rel, &target) {
                return Err(format!("the archive's link {name} points outside it"));
            }
            link(&target, &path)?;
            continue;
        }
        fs::write(&path, &body).map_err(|e| format!("{}: {e}", path.display()))?;
        set_mode(&path, if mode & 0o111 != 0 { 0o755 } else { 0o644 })
            .map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(tops)
}

#[cfg(unix)]
fn link(target: &str, path: &Path) -> Result<(), String> {
    let _ = fs::remove_file(path);
    std::os::unix::fs::symlink(target, path).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(not(unix))]
fn link(_target: &str, path: &Path) -> Result<(), String> {
    Err(format!("{}: links unpack only on macOS", path.display()))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn names_land_under_bin_lib_and_share_only() {
        assert_eq!(place("p99").unwrap(), Path::new("bin/p99"));
        assert_eq!(place("./p99-app").unwrap(), Path::new("bin/p99-app"));
        assert_eq!(place("p99.png").unwrap(), Path::new("share/p99/p99.png"));
        assert_eq!(
            place("share/applications/p99.desktop").unwrap(),
            Path::new("share/applications/p99.desktop")
        );
        assert_eq!(
            place("lib/p99/libQt6Core.so.6").unwrap(),
            Path::new("lib/p99/libQt6Core.so.6")
        );
        assert_eq!(
            place("opt/p99/5.0.1/lib/libQt6Core.so.6").unwrap(),
            Path::new("opt/p99/5.0.1/lib/libQt6Core.so.6")
        );
        for bad in [
            "../p99",
            "/etc/passwd",
            "etc/passwd",
            "bin/../../x",
            "opt/other/5.0.1/x",
            "opt/p99/x",
        ] {
            assert!(place(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn a_link_must_stay_inside_the_bundle() {
        let link = Path::new("P99.app/Contents/Frameworks/QtCore.framework/QtCore");
        assert!(stays_inside(link, "Versions/Current/QtCore"));
        assert!(stays_inside(link, "../QtGui.framework/QtGui"));
        assert!(!stays_inside(link, "../../../../etc/passwd"));
        assert!(!stays_inside(link, "/etc/passwd"));
    }
}

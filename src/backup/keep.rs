use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::Duration;

use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};

const ANSWERS_WITHIN: Duration = Duration::from_secs(60);
const MOUNTS: &str = "/proc/self/mountinfo";
const PROGRAMS: [&str; 3] = ["age", "rage", "~/.cargo/bin/rage"];
const DAYS_KEPT: i64 = 14;
const NAME: &str = "P99";
pub const KINDS: [(&str, &str); 3] = [("d1", "sql"), ("files", "tar"), ("manifest", "json")];

#[derive(Clone, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Place {
    pub folder: PathBuf,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub mount: Option<PathBuf>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub recipient: Option<PathBuf>,
    #[serde(skip)]
    pub trial: bool,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Kept {
    pub name: String,
    pub bytes: u64,
    pub sum: String,
}

#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Night {
    pub name: String,
    pub stamp: String,
    #[serde(default)]
    pub lines: Vec<String>,
    pub files: Vec<Kept>,
}

fn said(path: &Path) -> impl Fn(std::io::Error) -> String + '_ {
    move |e| format!("{}: {e}", path.display())
}

pub fn settings_file() -> PathBuf {
    p99::config::path().with_file_name("backup.toml")
}

impl Place {
    pub fn load() -> Result<Option<Place>, String> {
        let file = settings_file();
        match fs::read_to_string(&file) {
            Ok(text) => toml::from_str(&text)
                .map(Some)
                .map_err(|e| format!("{}: {}", file.display(), e.message())),
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(said(&file)(e)),
        }
    }

    pub fn save(&self) -> Result<(), String> {
        let file = settings_file();
        let text = toml::to_string(self).map_err(|e| e.to_string())?;
        if let Some(dir) = file.parent() {
            fs::create_dir_all(dir).map_err(said(dir))?;
        }
        p99::paths::write_private(&file, text.as_bytes())
    }

    pub fn ready(&self) -> Result<(), String> {
        let Some(mount) = &self.mount else {
            return Ok(());
        };
        let away = |why: &str| {
            format!(
                "the backup folder is not there: {} {why}, so nothing was written",
                mount.display()
            )
        };
        let (tell, told) = mpsc::channel();
        let root = mount.clone();
        std::thread::spawn(move || {
            let _ = tell.send(fs::read_dir(root).map(drop).map_err(|e| e.to_string()));
        });
        match told.recv_timeout(ANSWERS_WITHIN) {
            Err(_) => return Err(away("does not answer")),
            Ok(Err(error)) => return Err(away(&format!("cannot be opened ({error})"))),
            Ok(Ok(())) => {}
        }
        if mounted(mount) {
            Ok(())
        } else {
            Err(away("is not mounted"))
        }
    }

    pub fn recipient(&self) -> Result<&Path, String> {
        let file = self.recipient.as_deref().ok_or(
            "no public key is set: p99 backup --folder <folder> --recipient <file with the age1… key>",
        )?;
        let text = fs::read_to_string(file).map_err(said(file))?;
        if text.lines().any(|l| l.trim().starts_with("age1")) {
            Ok(file)
        } else {
            Err(format!("{} holds no age1… public key", file.display()))
        }
    }

    pub fn nights(&self) -> Result<Vec<Night>, String> {
        let mut out: Vec<Night> = names_in(&self.folder)?
            .iter()
            .filter(|name| name.contains("-set-") && name.ends_with(".json"))
            .filter_map(|name| {
                let night: Night =
                    serde_json::from_slice(&fs::read(self.folder.join(name)).ok()?).ok()?;
                (stamp_of(name) == Some(night.stamp.as_str())).then_some(night)
            })
            .filter(|night| self.whole(night))
            .collect();
        out.sort_by(|a, b| a.stamp.cmp(&b.stamp));
        out.dedup_by(|a, b| a.stamp == b.stamp);
        Ok(out)
    }

    fn whole(&self, night: &Night) -> bool {
        !night.files.is_empty()
            && night.files.iter().all(|f| {
                plain(&f.name)
                    && fs::metadata(self.folder.join(&f.name))
                        .is_ok_and(|m| m.is_file() && m.len() == f.bytes)
            })
    }

    pub fn put(&self, from: &Path, name: &str) -> Result<Kept, String> {
        self.ready()?;
        fs::create_dir_all(&self.folder).map_err(said(&self.folder))?;
        let to = self.folder.join(name);
        let part = self.folder.join(format!(".{name}"));
        let done = (|| {
            let mut input = File::open(from).map_err(said(from))?;
            let mut out = File::create(&part).map_err(said(&part))?;
            let wrote = pump(&mut input, &mut out).map_err(said(&part))?;
            out.sync_all().map_err(said(&part))?;
            drop(out);
            if read_back(&part)? != wrote {
                return Err(format!("{name} read back different from what was written"));
            }
            self.ready()?;
            fs::rename(&part, &to).map_err(said(&to))?;
            Ok(Kept {
                name: name.to_owned(),
                bytes: wrote.0,
                sum: wrote.1,
            })
        })();
        if done.is_err() {
            let _ = fs::remove_file(&part);
        }
        done
    }

    pub fn write_night(
        &self,
        stage: &Path,
        stamp: &str,
        lines: Vec<String>,
        files: Vec<Kept>,
    ) -> Result<(), String> {
        let night = Night {
            name: NAME.to_owned(),
            stamp: stamp.to_owned(),
            lines,
            files,
        };
        let text = serde_json::to_vec_pretty(&night).map_err(|e| e.to_string())?;
        let sheet = stage.join("set.json");
        p99::paths::write_private(&sheet, &text)?;
        self.put(&sheet, &format!("p99-set-{stamp}.json"))?;
        fs::remove_file(&sheet).map_err(said(&sheet))
    }

    pub fn prune(&self, now: i64) -> Result<Option<String>, String> {
        self.ready()?;
        let names = names_in(&self.folder)?;
        for name in &names {
            let left = name.strip_prefix('.').filter(|n| stamp_of(n).is_some());
            if left.is_some() {
                let _ = fs::remove_file(self.folder.join(name));
            }
        }
        let nights = self.nights()?;
        let cutoff = stamp(now - DAYS_KEPT * 86_400);
        let newest = nights.last().map(|n| n.stamp.as_str());
        let last_with = last_with(&nights);
        let mut aged = false;
        for name in names.iter().filter(|n| !n.starts_with('.')) {
            let Some(at) = stamp_of(name).filter(|at| *at < cutoff.as_str()) else {
                continue;
            };
            match newest {
                Some(newest) if at < newest => {
                    if !last_with.values().any(|kept| *kept == at) {
                        let file = self.folder.join(name);
                        fs::remove_file(&file).map_err(said(&file))?;
                    }
                }
                _ => aged = true,
            }
        }
        Ok(aged.then(|| match newest {
            Some(at) => format!("the newest whole night is {}, and it stays", day(at)),
            None => "there is no whole night, so nothing old was removed".to_owned(),
        }))
    }
}

pub fn last_with(nights: &[Night]) -> BTreeMap<&str, &str> {
    nights
        .iter()
        .flat_map(|n| {
            spaces_of(n)
                .into_iter()
                .map(|space| (space, n.stamp.as_str()))
        })
        .collect()
}

pub fn spaces_of(night: &Night) -> BTreeSet<&str> {
    night
        .files
        .iter()
        .filter_map(|f| Some(part_of(&f.name, &night.stamp)?.0))
        .collect()
}

pub fn part_of<'a>(name: &'a str, stamp: &str) -> Option<(&'a str, &'static str)> {
    KINDS.iter().find_map(|(kind, ext)| {
        name.strip_suffix(&format!("-{kind}-{stamp}.{ext}.age"))
            .filter(|space| !space.is_empty())
            .map(|space| (space, *kind))
    })
}

fn plain(name: &str) -> bool {
    !name.is_empty() && !name.starts_with('.') && !name.contains(['/', '\\', '\0', ':'])
}

fn names_in(dir: &Path) -> Result<Vec<String>, String> {
    let all = match fs::read_dir(dir) {
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(Vec::new()),
        Err(e) => return Err(said(dir)(e)),
        Ok(all) => all,
    };
    let mut out = Vec::new();
    for entry in all {
        if let Ok(name) = entry.map_err(said(dir))?.file_name().into_string() {
            out.push(name);
        }
    }
    out.sort();
    Ok(out)
}

pub fn stamp(seconds: i64) -> String {
    p99::card::iso(seconds).replace(['-', ':'], "")
}

pub fn day(stamp: &str) -> String {
    match (stamp.get(..4), stamp.get(4..6), stamp.get(6..8)) {
        (Some(y), Some(m), Some(d)) => format!("{y}-{m}-{d}"),
        _ => stamp.to_owned(),
    }
}

fn stamp_of(name: &str) -> Option<&str> {
    let at = name.rfind('-')? + 1;
    let (stamp, rest) = (name.get(at..at + 16)?, name.get(at + 16..)?);
    let shaped = stamp.bytes().enumerate().all(|(i, b)| match i {
        8 => b == b'T',
        15 => b == b'Z',
        _ => b.is_ascii_digit(),
    });
    (shaped && rest.starts_with('.')).then_some(stamp)
}

fn unescaped(text: &str) -> PathBuf {
    let bytes = text.as_bytes();
    let mut out = Vec::new();
    let mut i = 0;
    while i < bytes.len() {
        let code = (bytes[i] == b'\\')
            .then(|| text.get(i + 1..i + 4))
            .flatten()
            .and_then(|octal| u8::from_str_radix(octal, 8).ok());
        out.push(code.unwrap_or(bytes[i]));
        i += if code.is_some() { 4 } else { 1 };
    }
    PathBuf::from(String::from_utf8_lossy(&out).into_owned())
}

fn mounted_as<'a>(table: &'a str, root: &Path) -> Option<&'a str> {
    table
        .lines()
        .filter_map(|line| {
            let (left, right) = line.split_once(" - ")?;
            (unescaped(left.split(' ').nth(4)?) == root)
                .then(|| right.split(' ').next().unwrap_or(""))
        })
        .next_back()
}

fn mounted(mount: &Path) -> bool {
    let table = p99::paths::var("P99_BACKUP_MOUNTS").map_or(PathBuf::from(MOUNTS), PathBuf::from);
    match fs::read_to_string(table) {
        Ok(text) => !matches!(mounted_as(&text, mount), None | Some("" | "autofs")),
        Err(_) => another_disk(mount),
    }
}

#[cfg(unix)]
fn another_disk(mount: &Path) -> bool {
    use std::os::unix::fs::MetadataExt;
    let device = |path: &Path| fs::metadata(path).ok().map(|m| m.dev());
    match mount.parent() {
        None => true,
        Some(parent) => device(mount).is_some() && device(mount) != device(parent),
    }
}

#[cfg(not(unix))]
fn another_disk(mount: &Path) -> bool {
    mount.parent().is_none() && mount.exists()
}

fn pump(input: &mut impl Read, out: &mut impl Write) -> std::io::Result<(u64, String)> {
    let mut room = vec![0u8; 1 << 20];
    let mut sha = Sha256::new();
    let mut all = 0;
    loop {
        let n = input.read(&mut room)?;
        if n == 0 {
            return Ok((all, p99::sign::hex(&sha.finalize())));
        }
        sha.update(&room[..n]);
        out.write_all(&room[..n])?;
        all += n as u64;
    }
}

fn read_back(path: &Path) -> Result<(u64, String), String> {
    let mut input = File::open(path).map_err(said(path))?;
    #[cfg(target_os = "linux")]
    unsafe {
        use std::os::fd::AsRawFd;
        libc::posix_fadvise(input.as_raw_fd(), 0, 0, libc::POSIX_FADV_DONTNEED);
    }
    pump(&mut input, &mut std::io::sink()).map_err(said(path))
}

pub fn fetch(from: &Path, to: &Path) -> Result<(u64, String), String> {
    let mut input = File::open(from).map_err(said(from))?;
    let mut out = File::create(to).map_err(said(to))?;
    pump(&mut input, &mut out).map_err(said(from))
}

pub fn sealer() -> Result<PathBuf, String> {
    PROGRAMS
        .iter()
        .map(|name| p99::paths::expand(name))
        .find(|program| {
            Command::new(program)
                .arg("--version")
                .stdin(Stdio::null())
                .output()
                .is_ok_and(|o| o.status.success())
        })
        .ok_or_else(|| {
            "neither age nor rage is on this computer; install one of them (https://age-encryption.org)"
                .to_owned()
        })
}

fn ended(mut command: Command, key: Option<&str>) -> Result<(), String> {
    let mut child = command
        .env_remove("P99_TOKEN")
        .env_remove("P99_PROFILES_TOKEN")
        .stdin(if key.is_some() {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .stdout(Stdio::null())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| e.to_string())?;
    if let (Some(key), Some(mut stdin)) = (key, child.stdin.take()) {
        let _ = stdin.write_all(format!("{key}\n").as_bytes());
    }
    let out = child.wait_with_output().map_err(|e| e.to_string())?;
    if out.status.success() {
        return Ok(());
    }
    Err(String::from_utf8_lossy(&out.stderr)
        .lines()
        .find(|l| !l.trim().is_empty())
        .unwrap_or("it failed without a word")
        .to_owned())
}

pub fn seal(program: &Path, recipient: &Path, plain: &Path, to: &Path) -> Result<(), String> {
    let mut command = Command::new(program);
    command
        .arg("-R")
        .arg(recipient)
        .arg("-o")
        .arg(to)
        .arg(plain);
    ended(command, None).map_err(|e| format!("could not encrypt it: {e}"))
}

pub fn unseal(program: &Path, key: &str, sealed: &Path, to: &Path) -> Result<(), String> {
    let mut command = Command::new(program);
    command.args(["-d", "-i", "-", "-o"]).arg(to).arg(sealed);
    ended(command, Some(key)).map_err(|e| format!("the key does not open it: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_real_mount_after_the_automounts_own_line_counts() {
        let root = "25 1 0:22 / / rw,relatime shared:1 - btrfs /dev/disk rw\n";
        let auto = "47 33 0:42 / /mnt/My\\040Disk rw shared:21 - autofs systemd-1 rw,direct\n";
        let cifs = "149 47 0:80 / /mnt/My\\040Disk rw shared:499 - cifs //10.0.0.1/Disk rw\n";
        let at = Path::new("/mnt/My Disk");
        assert_eq!(mounted_as(root, at), None);
        assert_eq!(mounted_as(&format!("{root}{auto}"), at), Some("autofs"));
        assert_eq!(mounted_as(&format!("{root}{auto}{cifs}"), at), Some("cifs"));
    }

    #[test]
    fn a_file_names_its_space_its_kind_and_its_night() {
        let at = "20261225T113254Z";
        assert_eq!(stamp(1_798_198_374), at);
        assert_eq!(day(at), "2026-12-25");
        let name = format!("my-shop-d1-{at}.sql.age");
        assert_eq!(stamp_of(&name), Some(at));
        assert_eq!(part_of(&name, at), Some(("my-shop", "d1")));
        assert_eq!(part_of(&format!("p99-set-{at}.json"), at), None);
        for name in [
            "notes.txt",
            "a-20261225.sql",
            "a-20261225T113254Z",
            "-é20261225T1132",
        ] {
            assert_eq!(stamp_of(name), None, "{name}");
        }
        assert!(!plain("../x") && !plain(".x") && plain(&name));
    }
}

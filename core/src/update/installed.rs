use std::fs;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};

use super::{Source, is_newer, unpack};

pub const STAMP: &str = "build";
const RUNNING: &str = "app-running.json";
const DELETED: &str = " (deleted)";

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Build {
    pub version: String,
    pub build: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Status {
    pub running: Build,
    pub installed: Option<Build>,
    pub replaced: bool,
    pub restart: bool,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
pub struct Open {
    pub pid: u32,
    pub version: String,
    pub build: String,
    pub exe: Option<PathBuf>,
}

pub fn stamp_time(stamp: &str) -> Option<u64> {
    stamp.trim().rsplit_once('.')?.1.parse().ok()
}

pub fn newer_on_disk(running: &Build, installed: Option<&Build>, replaced: bool) -> bool {
    let Some(installed) = installed else {
        return replaced;
    };
    if installed.version != running.version {
        return is_newer(&installed.version, &running.version);
    }
    match (installed.build.as_deref(), running.build.as_deref()) {
        (Some(disk), Some(here)) if disk.trim() == here.trim() => false,
        (Some(disk), Some(here)) => match (stamp_time(disk), stamp_time(here)) {
            (Some(disk), Some(here)) => disk > here,
            _ => true,
        },
        _ => replaced,
    }
}

fn read_stamp(path: &Path) -> Option<String> {
    let text = fs::read_to_string(path).ok()?;
    let stamp = text.lines().next()?.trim().to_owned();
    (!stamp.is_empty() && stamp.len() <= 200).then_some(stamp)
}

fn version_in_launcher(text: &str) -> Option<String> {
    let at = text.find(&format!("{}/", unpack::VERSIONS))? + unpack::VERSIONS.len() + 1;
    let version: String = text[at..]
        .chars()
        .take_while(|c| c.is_ascii_digit() || *c == '.')
        .collect();
    super::version_parts(&version).map(|_| version)
}

fn plist_version(text: &str) -> Option<String> {
    let after = text.split_once("<key>CFBundleShortVersionString</key>")?.1;
    let value = after
        .split_once("<string>")?
        .1
        .split_once("</string>")?
        .0
        .trim();
    super::version_parts(value).map(|_| value.to_owned())
}

pub fn on_disk(platform: &str, root: &Path, exe: Option<&Path>) -> Option<Build> {
    match platform {
        "macos-arm64" => {
            let contents = root.join("Contents");
            let version = plist_version(&fs::read_to_string(contents.join("Info.plist")).ok()?)?;
            Some(Build {
                version,
                build: read_stamp(&contents.join("Resources").join(STAMP)),
            })
        }
        "linux-x86_64" => {
            let version = fs::read_to_string(root.join("bin").join(super::APP))
                .ok()
                .and_then(|text| version_in_launcher(&text))
                .or_else(|| {
                    let dir = exe?.parent()?;
                    (dir.parent()? == root.join(unpack::VERSIONS))
                        .then(|| dir.file_name()?.to_str().map(str::to_owned))
                        .flatten()
                })?;
            Some(Build {
                build: read_stamp(&root.join(unpack::VERSIONS).join(&version).join(STAMP)),
                version,
            })
        }
        _ => None,
    }
}

pub fn replaced_link(link: &str) -> bool {
    link.ends_with(DELETED)
}

fn replaced_now() -> bool {
    #[cfg(target_os = "linux")]
    {
        fs::read_link("/proc/self/exe")
            .map(|link| replaced_link(&link.to_string_lossy()))
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "linux"))]
    {
        false
    }
}

pub fn exe_path(exe: &Path) -> PathBuf {
    let shown = exe.to_string_lossy();
    match shown.strip_suffix(DELETED) {
        Some(kept) => PathBuf::from(kept),
        None => exe.to_path_buf(),
    }
}

pub fn status(source: &Source) -> Status {
    let running = Build {
        version: source.running.clone(),
        build: Some(crate::BUILD.to_owned()),
    };
    let exe = source.exe.as_deref().map(exe_path);
    let installed = source
        .root
        .as_deref()
        .and_then(|root| on_disk(&source.platform, root, exe.as_deref()));
    let replaced = replaced_now();
    Status {
        restart: newer_on_disk(&running, installed.as_ref(), replaced),
        running,
        installed,
        replaced,
    }
}

fn running_file() -> PathBuf {
    crate::local::data_dir().join(RUNNING)
}

pub fn note_open(source: &Source) -> Result<(), String> {
    let open = Open {
        pid: std::process::id(),
        version: source.running.clone(),
        build: crate::BUILD.to_owned(),
        exe: source.exe.as_deref().map(exe_path),
    };
    let file = running_file();
    if let Some(dir) = file.parent() {
        fs::create_dir_all(dir).map_err(|why| format!("{}: {why}", dir.display()))?;
    }
    let text = serde_json::to_string(&open).map_err(|why| why.to_string())?;
    let part = file.with_extension("json.part");
    fs::write(&part, text).map_err(|why| format!("{}: {why}", part.display()))?;
    fs::rename(&part, &file).map_err(|why| format!("{}: {why}", file.display()))
}

fn alive(pid: u32) -> bool {
    #[cfg(unix)]
    {
        let Ok(pid) = libc::pid_t::try_from(pid) else {
            return false;
        };
        unsafe { libc::kill(pid, 0) == 0 }
    }
    #[cfg(not(unix))]
    {
        let _ = pid;
        false
    }
}

pub fn open_app() -> Option<Open> {
    let open: Open = serde_json::from_str(&fs::read_to_string(running_file()).ok()?).ok()?;
    (open.pid != std::process::id() && alive(open.pid)).then_some(open)
}

pub fn app_status(source: &Source, open: &Open) -> Status {
    let running = Build {
        version: open.version.clone(),
        build: Some(open.build.clone()),
    };
    let exe = open.exe.clone().or_else(|| source.exe.clone());
    let installed = source
        .root
        .as_deref()
        .and_then(|root| on_disk(&source.platform, root, exe.as_deref()));
    let replaced = proc_replaced(open.pid);
    Status {
        restart: newer_on_disk(&running, installed.as_ref(), replaced),
        running,
        installed,
        replaced,
    }
}

fn proc_replaced(pid: u32) -> bool {
    #[cfg(target_os = "linux")]
    {
        fs::read_link(format!("/proc/{pid}/exe"))
            .map(|link| replaced_link(&link.to_string_lossy()))
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "linux"))]
    {
        let _ = pid;
        false
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn scratch(name: &str) -> PathBuf {
        let dir = crate::paths::home()
            .expect("the test home")
            .join(format!("installed-{name}"));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("a folder");
        dir
    }

    fn build(version: &str, build: Option<&str>) -> Build {
        Build {
            version: version.to_owned(),
            build: build.map(str::to_owned),
        }
    }

    #[test]
    fn a_rebuild_of_the_same_version_installed_after_the_running_one_asks_for_a_restart() {
        let running = build("5.0.0", Some("abc.100"));
        assert!(newer_on_disk(
            &running,
            Some(&build("5.0.0", Some("def.200"))),
            false
        ));
        assert!(!newer_on_disk(
            &running,
            Some(&build("5.0.0", Some("abc.100"))),
            true
        ));
        assert!(!newer_on_disk(
            &running,
            Some(&build("5.0.0", Some("old.50"))),
            false
        ));
    }

    #[test]
    fn a_newer_version_on_disk_asks_for_a_restart_and_an_older_one_never_does() {
        let running = build("5.0.0", Some("abc.100"));
        assert!(newer_on_disk(&running, Some(&build("5.0.1", None)), false));
        assert!(!newer_on_disk(
            &running,
            Some(&build("4.9.0", Some("z.900"))),
            true
        ));
    }

    #[test]
    fn a_replaced_executable_counts_when_the_install_has_no_stamp_to_compare() {
        let running = build("5.0.0", Some("abc.100"));
        assert!(newer_on_disk(&running, Some(&build("5.0.0", None)), true));
        assert!(!newer_on_disk(&running, Some(&build("5.0.0", None)), false));
        assert!(newer_on_disk(&running, None, true));
        assert!(!newer_on_disk(&running, None, false));
        assert!(replaced_link(
            "/home/a/.local/opt/p99/5.0.0/p99-app (deleted)"
        ));
        assert_eq!(
            exe_path(Path::new("/x/p99-app (deleted)")),
            PathBuf::from("/x/p99-app")
        );
    }

    #[test]
    fn the_install_is_read_from_the_launcher_and_the_stamp_beside_it_on_linux() {
        let root = scratch("linux");
        let dir = root.join(unpack::VERSIONS).join("5.0.0");
        fs::create_dir_all(&dir).expect("versions");
        fs::create_dir_all(root.join("bin")).expect("bin");
        fs::write(
            root.join("bin").join(super::super::APP),
            "#!/bin/sh\napp=\"$(dirname \"$(readlink -f \"$0\")\")/../opt/p99/5.0.0\"\nexec \"$app/p99-app\" \"$@\"\n",
        )
        .expect("launcher");
        fs::write(dir.join(STAMP), "def456.1766300000\n").expect("stamp");
        assert_eq!(
            on_disk("linux-x86_64", &root, None),
            Some(build("5.0.0", Some("def456.1766300000")))
        );
        assert_eq!(stamp_time("def456.1766300000"), Some(1766300000));
    }

    #[test]
    fn the_install_is_read_from_the_bundles_plist_and_stamp_on_macos() {
        let root = scratch("macos");
        let contents = root.join("Contents");
        fs::create_dir_all(contents.join("Resources")).expect("bundle");
        fs::write(
            contents.join("Info.plist"),
            "<plist><dict><key>CFBundleShortVersionString</key>\n  <string>5.1.0</string></dict></plist>",
        )
        .expect("plist");
        fs::write(contents.join("Resources").join(STAMP), "abc.5\n").expect("stamp");
        assert_eq!(
            on_disk("macos-arm64", &root, None),
            Some(build("5.1.0", Some("abc.5")))
        );
    }

    #[test]
    fn this_build_carries_a_commit_and_a_time() {
        assert!(stamp_time(crate::BUILD).is_some(), "{}", crate::BUILD);
    }
}

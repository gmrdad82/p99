use std::ffi::OsString;
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

pub fn var(name: &str) -> Option<OsString> {
    std::env::var_os(name).filter(|v| !v.is_empty())
}

pub fn home() -> Option<PathBuf> {
    var("HOME")
        .or_else(|| var("USERPROFILE"))
        .map(PathBuf::from)
}

pub fn home_or_err() -> Result<PathBuf, String> {
    home().ok_or_else(|| "no home folder: set HOME".to_owned())
}

pub fn expand_in(path: &str, home: Option<&Path>) -> PathBuf {
    let rest = path
        .strip_prefix("~/")
        .or_else(|| path.strip_prefix("~\\").filter(|_| cfg!(windows)));
    match (rest, home) {
        (Some(rest), Some(home)) => home.join(rest),
        _ => PathBuf::from(path),
    }
}

pub fn expand(path: &str) -> PathBuf {
    expand_in(path, home().as_deref())
}

pub enum Kind {
    Config,
    Data,
    State,
    Cache,
}

pub fn base_in(kind: Kind, windows: bool, var: impl Fn(&str) -> Option<OsString>) -> PathBuf {
    let (appdata, folder, xdg, under) = match kind {
        Kind::Config => ("APPDATA", "Roaming", "XDG_CONFIG_HOME", &[".config"][..]),
        Kind::Data => (
            "LOCALAPPDATA",
            "Local",
            "XDG_DATA_HOME",
            &[".local", "share"][..],
        ),
        Kind::State => (
            "LOCALAPPDATA",
            "Local",
            "XDG_STATE_HOME",
            &[".local", "state"][..],
        ),
        Kind::Cache => ("LOCALAPPDATA", "Local", "XDG_CACHE_HOME", &[".cache"][..]),
    };
    if windows {
        return match (var(appdata), var("USERPROFILE")) {
            (Some(dir), _) => PathBuf::from(dir),
            (None, Some(profile)) => PathBuf::from(profile).join("AppData").join(folder),
            (None, None) => PathBuf::from("AppData").join(folder),
        };
    }
    var(xdg).map(PathBuf::from).unwrap_or_else(|| {
        under
            .iter()
            .fold(PathBuf::from(var("HOME").unwrap_or_default()), |p, part| {
                p.join(part)
            })
    })
}

pub fn base(kind: Kind) -> PathBuf {
    base_in(kind, cfg!(windows), var)
}

#[macro_export]
macro_rules! test_home {
    () => {
        #[used]
        #[cfg_attr(target_os = "linux", unsafe(link_section = ".init_array"))]
        #[cfg_attr(target_os = "macos", unsafe(link_section = "__DATA,__mod_init_func"))]
        #[cfg_attr(windows, unsafe(link_section = ".CRT$XCU"))]
        static SANDBOX: extern "C" fn() = {
            extern "C" fn sandbox() {
                $crate::paths::sandbox(::std::path::Path::new(env!("CARGO_MANIFEST_DIR")));
            }
            sandbox
        };
    };
}

pub fn sandbox(manifest: &Path) {
    let cache = base(Kind::Cache);
    let root = manifest.join("tmp").join("test-home");
    let run = manifest.join("tmp").join("run");
    for root in [&root, &run] {
        let Ok(entries) = fs::read_dir(root) else {
            continue;
        };
        for entry in entries.flatten() {
            let pid = entry.file_name().to_str().and_then(|pid| pid.parse().ok());
            if pid.is_some_and(|pid| !crate::mailbox::alive(pid)) {
                let _ = fs::remove_dir_all(entry.path());
            }
        }
    }
    let home = root.join(std::process::id().to_string());
    let run = run.join(std::process::id().to_string());
    let _ = fs::create_dir_all(&home);
    let _ = fs::create_dir_all(&run);
    let mut vars = homes(&home, run);
    vars.push((
        "MESA_SHADER_CACHE_DIR",
        var("MESA_SHADER_CACHE_DIR").map_or(cache.join("mesa_shader_cache"), PathBuf::from),
    ));
    for (name, value) in vars {
        unsafe { std::env::set_var(name, value) };
    }
}

pub fn homes(home: &Path, run: PathBuf) -> Vec<(&'static str, PathBuf)> {
    vec![
        ("HOME", home.to_path_buf()),
        ("USERPROFILE", home.to_path_buf()),
        ("XDG_CONFIG_HOME", home.join(".config")),
        ("XDG_DATA_HOME", home.join(".local").join("share")),
        ("XDG_STATE_HOME", home.join(".local").join("state")),
        ("XDG_CACHE_HOME", home.join(".cache")),
        ("XDG_RUNTIME_DIR", run),
        ("APPDATA", home.join("AppData").join("Roaming")),
        ("LOCALAPPDATA", home.join("AppData").join("Local")),
        (crate::keychain::FIXTURE_VAR, home.join("keychain")),
    ]
}

pub fn cli_dir(home: &Path) -> PathBuf {
    if cfg!(windows) {
        base(Kind::Data).join("Programs").join("p99")
    } else {
        home.join(".local").join("bin")
    }
}

pub fn private_file(options: &mut OpenOptions) -> &mut OpenOptions {
    #[cfg(unix)]
    {
        use std::os::unix::fs::OpenOptionsExt;
        options.mode(0o600);
    }
    options
}

pub fn write_private(file: &Path, bytes: &[u8]) -> Result<(), String> {
    let mut part = file.as_os_str().to_owned();
    part.push(".part");
    let part = PathBuf::from(part);
    let mut out = private_file(OpenOptions::new().write(true).create(true).truncate(true))
        .open(&part)
        .map_err(|e| format!("{}: {e}", part.display()))?;
    out.write_all(bytes)
        .and_then(|()| out.sync_all())
        .map_err(|e| format!("{}: {e}", part.display()))?;
    drop(out);
    fs::rename(&part, file).map_err(|e| format!("{}: {e}", file.display()))
}

#[cfg(unix)]
pub fn exposed(_file: &Path, meta: &fs::Metadata) -> bool {
    use std::os::unix::fs::PermissionsExt;
    meta.permissions().mode() & 0o077 != 0
}

#[cfg(not(unix))]
pub fn exposed(file: &Path, _: &fs::Metadata) -> bool {
    crate::secret::outside_profile(file)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars(pairs: &'static [(&'static str, &'static str)]) -> impl Fn(&str) -> Option<OsString> {
        move |name: &str| {
            pairs
                .iter()
                .find(|(k, _)| *k == name)
                .map(|(_, v)| OsString::from(v))
                .filter(|v| !v.is_empty())
        }
    }

    #[test]
    fn config_and_data_folders_follow_each_platform() {
        let roaming = vars(&[
            ("APPDATA", "C:\\Users\\ada\\AppData\\Roaming"),
            ("HOME", ""),
        ]);
        assert_eq!(
            base_in(Kind::Config, true, roaming),
            PathBuf::from("C:\\Users\\ada\\AppData\\Roaming")
        );
        let profile = vars(&[("USERPROFILE", "C:\\Users\\ada")]);
        assert_eq!(
            base_in(Kind::Config, true, &profile),
            PathBuf::from("C:\\Users\\ada")
                .join("AppData")
                .join("Roaming")
        );
        assert_eq!(
            base_in(Kind::Data, true, &profile),
            PathBuf::from("C:\\Users\\ada")
                .join("AppData")
                .join("Local")
        );
        assert_eq!(
            base_in(Kind::Config, true, vars(&[])),
            PathBuf::from("AppData").join("Roaming")
        );
        assert_eq!(
            base_in(
                Kind::Config,
                false,
                vars(&[("XDG_CONFIG_HOME", "/x"), ("HOME", "/h")])
            ),
            PathBuf::from("/x")
        );
        assert_eq!(
            base_in(Kind::Config, false, vars(&[("HOME", "/h")])),
            PathBuf::from("/h/.config")
        );
        assert_eq!(
            base_in(Kind::Data, false, vars(&[("HOME", "/h")])),
            PathBuf::from("/h/.local/share")
        );
        assert_eq!(
            base_in(Kind::State, false, vars(&[("HOME", "/h")])),
            PathBuf::from("/h/.local/state")
        );
        assert_eq!(
            base_in(Kind::State, true, &profile),
            PathBuf::from("C:\\Users\\ada")
                .join("AppData")
                .join("Local")
        );
    }

    #[test]
    fn a_tilde_path_lands_in_the_home_folder() {
        let home = Path::new("/h");
        assert_eq!(expand_in("~/a.png", Some(home)), PathBuf::from("/h/a.png"));
        assert_eq!(expand_in("/abs.png", Some(home)), PathBuf::from("/abs.png"));
        assert_eq!(expand_in("~/a.png", None), PathBuf::from("~/a.png"));
    }
}

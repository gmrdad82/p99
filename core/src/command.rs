use std::ffi::OsStr;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use serde::Serialize;

use crate::update::is_newer;

const MARK: &str = "command-offer";
const REFRESHED: &str = "command-refreshed";
const ASK_WAIT: Duration = Duration::from_secs(5);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "kebab-case")]
pub enum Skill {
    Installed,
    Outdated,
    Missing,
}

impl Skill {
    pub fn from_word(word: &str) -> Skill {
        match word {
            "installed" | "matched" => Skill::Installed,
            "outdated" | "stale" => Skill::Outdated,
            _ => Skill::Missing,
        }
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct AgentSkill {
    pub name: &'static str,
    pub via: Option<&'static str>,
    pub skill: Skill,
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum At {
    Missing,
    This,
    Other(Option<String>),
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Seen {
    pub app: String,
    pub home: PathBuf,
    pub place: PathBuf,
    pub at: At,
    pub elsewhere: Option<(PathBuf, Option<String>)>,
    pub skill: Skill,
    pub agents: Vec<AgentSkill>,
    pub mark: Option<String>,
    pub refreshed: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct Other {
    pub path: PathBuf,
    pub version: Option<String>,
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
pub struct State {
    pub app: String,
    pub path: PathBuf,
    pub installed: bool,
    pub version: Option<String>,
    pub older: bool,
    pub newer: bool,
    pub skill: Skill,
    pub agents: Vec<AgentSkill>,
    pub other: Option<Other>,
    pub fix_command: bool,
    pub fix_skill: bool,
    pub action: &'static str,
    pub offer: bool,
    pub refresh: bool,
    pub said: String,
    pub toast: String,
}

pub fn place(home: &Path) -> PathBuf {
    home.join(".local").join("bin").join("p99")
}

pub fn mark_path() -> PathBuf {
    crate::paths::base(crate::paths::Kind::State)
        .join("p99")
        .join(MARK)
}

pub fn refreshed_path() -> PathBuf {
    crate::paths::base(crate::paths::Kind::State)
        .join("p99")
        .join(REFRESHED)
}

fn read_mark(path: &Path) -> Option<String> {
    std::fs::read_to_string(path)
        .ok()
        .map(|text| text.trim().to_owned())
}

fn write_mark(path: &Path, text: &str) -> Result<(), String> {
    if let Some(dir) = path.parent() {
        std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    }
    crate::paths::write_private(path, text.as_bytes())
}

pub fn dismissed(app: &str) -> String {
    format!("dismissed {app}")
}

pub fn dismiss(mark: &Path, app: &str) -> Result<(), String> {
    write_mark(mark, &dismissed(app))
}

pub fn installed(mark: &Path) -> Result<(), String> {
    write_mark(mark, "installed")
}

pub fn first_refresh(stamp: &Path, app: &str) -> bool {
    if read_mark(stamp).as_deref() == Some(app) {
        return false;
    }
    write_mark(stamp, app).is_ok()
}

fn tilde(path: &Path, home: &Path) -> String {
    match path.strip_prefix(home) {
        Ok(rest) if !home.as_os_str().is_empty() => format!("~/{}", rest.display()),
        _ => path.display().to_string(),
    }
}

fn named(agents: &[AgentSkill], wanted: impl Fn(Skill) -> bool) -> String {
    let names: Vec<&str> = agents
        .iter()
        .filter(|agent| wanted(agent.skill))
        .map(|agent| agent.name)
        .collect();
    match names.split_last() {
        Some((last, rest)) if !rest.is_empty() => format!("{} and {last}", rest.join(", ")),
        _ => names.concat(),
    }
}

pub fn judge(seen: &Seen) -> State {
    let app = seen.app.as_str();
    let version = match &seen.at {
        At::Missing => None,
        At::This => Some(seen.app.clone()),
        At::Other(version) => version.clone(),
    };
    let installed = seen.at != At::Missing;
    let unknown = seen.at == At::Other(None);
    let older = version.as_deref().is_some_and(|v| is_newer(app, v));
    let newer = version.as_deref().is_some_and(|v| is_newer(v, app));
    let fix_command = !unknown && (!installed || older);
    let fix_skill = !newer && seen.skill != Skill::Installed;
    let action = if !installed {
        "install"
    } else if fix_command || fix_skill {
        "update"
    } else {
        ""
    };
    let refresh_command = older;
    let refresh_skill = seen.skill == Skill::Outdated && installed && !newer && !unknown;
    let refresh = (refresh_command || refresh_skill) && seen.refreshed.as_deref() != Some(app);
    let offer = match &seen.at {
        At::Missing => seen.mark.is_none(),
        _ if older => !refresh && seen.mark.as_deref() != Some(dismissed(app).as_str()),
        _ => false,
    };
    let shown = tilde(&seen.place, &seen.home);
    let mut said = match (&seen.at, version.as_deref()) {
        (At::Missing, _) if seen.skill == Skill::Missing => {
            "p99 and its skill are not installed".to_owned()
        }
        (At::Missing, _) => "p99 is not installed".to_owned(),
        (_, None) => format!("{shown} is not a p99 this app can run, so it is left as it is"),
        (_, Some(v)) if older => format!("p99 {v} is older than this app"),
        (_, Some(v)) if newer => format!("p99 {v} is newer than this app"),
        (_, Some(v)) => match seen.skill {
            Skill::Installed if seen.agents.is_empty() => {
                format!("p99 {v} and its skill are installed, ready for any agent")
            }
            Skill::Installed => format!(
                "p99 {v} and its skill are installed for {}",
                named(&seen.agents, |_| true)
            ),
            Skill::Outdated => match named(&seen.agents, |skill| skill != Skill::Installed) {
                who if who.is_empty() => {
                    format!("p99 {v} is installed; its skill needs an update")
                }
                who => format!("p99 {v} is installed; its skill needs an update for {who}"),
            },
            Skill::Missing => format!("p99 {v} is installed, without its skill"),
        },
    };
    let other = seen.elsewhere.as_ref().map(|(path, version)| Other {
        path: path.clone(),
        version: version.clone(),
    });
    if let Some(other) = &other {
        let at = tilde(&other.path, &seen.home);
        let named = match &other.version {
            Some(v) => format!("p99 {v}"),
            None => "a p99".to_owned(),
        };
        said.push_str(&format!(
            ". Your PATH also has {named} at {at}, installed by hand, which is left as it is; this app installs its own at {shown}"
        ));
    }
    let toast = if !refresh {
        String::new()
    } else if refresh_command && refresh_skill {
        format!(
            "p99 {} and its skill were updated to {app}",
            version.clone().unwrap_or_default()
        )
    } else if refresh_command {
        format!(
            "p99 {} was updated to {app}",
            version.clone().unwrap_or_default()
        )
    } else {
        format!("The p99 skill was updated to {app}")
    };
    State {
        app: seen.app.clone(),
        path: seen.place.clone(),
        installed,
        version,
        older,
        newer,
        skill: seen.skill,
        agents: seen.agents.clone(),
        other,
        fix_command,
        fix_skill,
        action,
        offer,
        refresh,
        said,
        toast,
    }
}

fn wait_out(mut child: std::process::Child) -> Option<String> {
    let started = Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() < ASK_WAIT => {
                std::thread::sleep(Duration::from_millis(20));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut out = String::new();
    child.stdout.take()?.read_to_string(&mut out).ok()?;
    Some(out)
}

pub fn version_of(path: &Path) -> Option<String> {
    let child = Command::new(path)
        .arg("--version")
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(Stdio::piped())
        .spawn()
        .ok()?;
    let out = wait_out(child)?;
    let said = out.lines().next()?.trim().strip_prefix("p99 ")?.trim();
    let version = match said.split_once(" (") {
        Some((version, lane))
            if lane
                .strip_suffix(')')
                .is_some_and(|lane| crate::lane::of(lane).is_some()) =>
        {
            version
        }
        Some(_) => return None,
        None => said,
    };
    crate::update::version_parts(version).map(|_| version.to_owned())
}

fn real(path: &Path) -> PathBuf {
    std::fs::canonicalize(path).unwrap_or_else(|_| path.to_path_buf())
}

pub fn at(place: &Path, exe: &Path) -> At {
    if !place.exists() {
        return At::Missing;
    }
    if real(place) == real(exe) {
        return At::This;
    }
    At::Other(version_of(place))
}

pub fn elsewhere(search: &OsStr, place: &Path, exe: &Path) -> Option<(PathBuf, Option<String>)> {
    let skip = [real(place), real(exe)];
    let dir = place.parent().map(Path::to_path_buf);
    std::env::split_paths(search)
        .filter(|entry| Some(entry) != dir.as_ref() && entry.is_absolute())
        .map(|entry| entry.join("p99"))
        .find(|candidate| candidate.is_file() && !skip.contains(&real(candidate)))
        .map(|found| {
            let version = version_of(&found);
            (found, version)
        })
}

pub struct Look<'a> {
    pub app: &'a str,
    pub home: &'a Path,
    pub exe: &'a Path,
    pub search: &'a OsStr,
    pub skill: Skill,
    pub agents: Vec<AgentSkill>,
    pub mark: &'a Path,
    pub stamp: &'a Path,
}

pub fn look(look: &Look) -> Seen {
    let place = place(look.home);
    Seen {
        app: look.app.to_owned(),
        home: look.home.to_path_buf(),
        at: at(&place, look.exe),
        elsewhere: elsewhere(look.search, &place, look.exe),
        skill: look.skill,
        agents: look.agents.clone(),
        mark: read_mark(look.mark),
        refreshed: read_mark(look.stamp),
        place,
    }
}

#[cfg(unix)]
fn link(path: &Path, exe: &Path) -> Result<(), String> {
    let dir = path.parent().ok_or("no folder for the link")?;
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let fresh = dir.join(".p99.link-new");
    let _ = std::fs::remove_file(&fresh);
    std::os::unix::fs::symlink(exe, &fresh).map_err(|e| format!("{}: {e}", fresh.display()))?;
    std::fs::rename(&fresh, path).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(not(unix))]
fn link(_path: &Path, _exe: &Path) -> Result<(), String> {
    Err("on Windows the installer puts p99 on PATH".to_owned())
}

pub fn install(path: &Path, exe: &Path, app: &str) -> Result<(), String> {
    let linked = std::fs::read_link(path).is_ok();
    if linked && real(path) == real(exe) {
        return Ok(());
    }
    if !linked && path.exists() {
        return match version_of(path) {
            Some(version) if is_newer(app, &version) => link(path, exe),
            Some(_) => Ok(()),
            None => Err(format!(
                "{} is not a p99 this one can run, so it was left as it is",
                path.display()
            )),
        };
    }
    let newer =
        linked && path.exists() && version_of(path).is_some_and(|version| is_newer(&version, app));
    if newer {
        return Ok(());
    }
    link(path, exe)
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    fn root(name: &str) -> PathBuf {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("command-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    fn fake(path: &Path, version: &str) {
        use std::os::unix::fs::PermissionsExt;
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, format!("#!/bin/sh\necho 'p99 {version}'\n")).unwrap();
        std::fs::set_permissions(path, std::fs::Permissions::from_mode(0o755)).unwrap();
    }

    fn seen(at: At, skill: Skill) -> Seen {
        Seen {
            app: "5.0.6".to_owned(),
            home: PathBuf::from("/home/ada"),
            place: PathBuf::from("/home/ada/.local/bin/p99"),
            at,
            elsewhere: None,
            skill,
            agents: vec![AgentSkill {
                name: "Codex",
                via: Some("codex"),
                skill,
            }],
            mark: None,
            refreshed: None,
        }
    }

    #[test]
    fn an_older_command_at_the_apps_path_is_refreshed_once() {
        let state = judge(&seen(At::Other(Some("4.0.99".to_owned())), Skill::Outdated));
        assert!(state.installed && state.older && !state.newer);
        assert!(state.refresh && state.fix_command && state.fix_skill);
        assert_eq!(state.action, "update");
        assert!(!state.offer);
        assert_eq!(state.said, "p99 4.0.99 is older than this app");
        assert_eq!(
            state.toast,
            "p99 4.0.99 and its skill were updated to 5.0.6"
        );
        let mut done = seen(At::Other(Some("4.0.99".to_owned())), Skill::Installed);
        done.refreshed = Some("5.0.6".to_owned());
        let state = judge(&done);
        assert!(!state.refresh && state.offer && state.older);
        done.mark = Some(dismissed("5.0.6"));
        assert!(!judge(&done).offer);
        done.mark = Some(dismissed("5.0.5"));
        assert!(judge(&done).offer);
    }

    #[test]
    fn the_same_version_is_left_and_only_a_stale_skill_is_refreshed() {
        let state = judge(&seen(At::This, Skill::Installed));
        assert_eq!(state.version.as_deref(), Some("5.0.6"));
        assert!(!state.refresh && !state.offer && !state.fix_command && !state.fix_skill);
        assert_eq!(state.action, "");
        assert_eq!(
            state.said,
            "p99 5.0.6 and its skill are installed for Codex"
        );
        assert_eq!(
            serde_json::to_value(&state.agents).unwrap(),
            serde_json::json!([{"name": "Codex", "via": "codex", "skill": "installed"}])
        );
        let state = judge(&seen(At::This, Skill::Outdated));
        assert!(state.refresh && !state.fix_command && state.fix_skill);
        assert_eq!(state.toast, "The p99 skill was updated to 5.0.6");
        let state = judge(&seen(At::Other(Some("5.0.6".to_owned())), Skill::Missing));
        assert!(!state.refresh && state.fix_skill && !state.fix_command);
        assert_eq!(state.action, "update");
        assert_eq!(state.said, "p99 5.0.6 is installed, without its skill");
    }

    #[test]
    fn a_newer_command_is_never_touched() {
        let state = judge(&seen(At::Other(Some("5.1.0".to_owned())), Skill::Outdated));
        assert!(state.newer && !state.older);
        assert!(!state.refresh && !state.fix_command && !state.fix_skill && !state.offer);
        assert_eq!(state.action, "");
        assert_eq!(state.said, "p99 5.1.0 is newer than this app");
    }

    #[test]
    fn a_missing_command_is_offered_never_installed_unasked() {
        let state = judge(&seen(At::Missing, Skill::Missing));
        assert!(!state.installed && state.offer && !state.refresh);
        assert_eq!(state.action, "install");
        assert_eq!(state.said, "p99 and its skill are not installed");
        let mut gone = seen(At::Missing, Skill::Outdated);
        gone.mark = Some("installed".to_owned());
        let state = judge(&gone);
        assert!(!state.offer && !state.refresh);
        assert_eq!(state.said, "p99 is not installed");
    }

    #[test]
    fn a_command_installed_elsewhere_by_hand_is_named_and_left() {
        let mut other = seen(At::Missing, Skill::Installed);
        other.elsewhere = Some((
            PathBuf::from("/usr/local/bin/p99"),
            Some("4.0.99".to_owned()),
        ));
        let state = judge(&other);
        assert_eq!(state.action, "install");
        assert!(!state.refresh);
        assert_eq!(
            state.other,
            Some(Other {
                path: PathBuf::from("/usr/local/bin/p99"),
                version: Some("4.0.99".to_owned())
            })
        );
        assert_eq!(
            state.said,
            "p99 is not installed. Your PATH also has p99 4.0.99 at /usr/local/bin/p99, installed by hand, which is left as it is; this app installs its own at ~/.local/bin/p99"
        );
        let unknown = judge(&seen(At::Other(None), Skill::Outdated));
        assert!(!unknown.refresh && !unknown.fix_command && !unknown.older);
        assert_eq!(
            unknown.said,
            "~/.local/bin/p99 is not a p99 this app can run, so it is left as it is"
        );
    }

    #[test]
    fn install_replaces_only_an_older_p99_and_the_look_finds_each_case() {
        let root = root("look");
        let home = root.join("home");
        let app = root.join("P99.app/Contents/MacOS/p99");
        fake(&app, "5.0.6");
        let place = place(&home);
        let hand = root.join("usr/local/bin/p99");
        fake(&hand, "4.0.99");
        let search =
            std::env::join_paths([hand.parent().unwrap(), place.parent().unwrap()]).unwrap();
        let mark = root.join("state/mark");
        let stamp = root.join("state/stamp");
        let looked = |skill| {
            look(&Look {
                app: "5.0.6",
                home: &home,
                exe: &app,
                search: &search,
                skill,
                agents: Vec::new(),
                mark: &mark,
                stamp: &stamp,
            })
        };
        let first = looked(Skill::Missing);
        assert_eq!(first.at, At::Missing);
        assert_eq!(
            first.elsewhere,
            Some((hand.clone(), Some("4.0.99".to_owned())))
        );
        fake(&place, "4.0.99");
        assert_eq!(
            looked(Skill::Outdated).at,
            At::Other(Some("4.0.99".to_owned()))
        );
        assert!(judge(&looked(Skill::Outdated)).refresh);
        assert!(first_refresh(&stamp, "5.0.6"));
        assert!(!first_refresh(&stamp, "5.0.6"));
        assert!(!judge(&looked(Skill::Outdated)).refresh);
        install(&place, &app, "5.0.6").unwrap();
        assert_eq!(looked(Skill::Installed).at, At::This);
        assert_eq!(
            std::fs::read_to_string(&hand).unwrap(),
            "#!/bin/sh\necho 'p99 4.0.99'\n"
        );
        std::fs::remove_file(&place).unwrap();
        fake(&place, "5.1.0");
        install(&place, &app, "5.0.6").unwrap();
        assert_eq!(version_of(&place).as_deref(), Some("5.1.0"));
        std::fs::write(&place, "not a program").unwrap();
        assert!(install(&place, &app, "5.0.6").is_err());
        assert_eq!(std::fs::read_to_string(&place).unwrap(), "not a program");
        dismiss(&mark, "5.0.6").unwrap();
        assert_eq!(looked(Skill::Installed).mark, Some(dismissed("5.0.6")));
        std::fs::remove_dir_all(&root).unwrap();
    }

    fn judged(app: &str, command: &str, skill: Skill) -> State {
        let mut seen = seen(At::Other(Some(command.to_owned())), skill);
        seen.app = app.to_owned();
        judge(&seen)
    }

    #[test]
    fn across_the_reset_a_5_0_x_command_and_its_skill_are_older_than_every_lane_app() {
        for app in ["1.0", "1.1", "2.0"] {
            let state = judged(app, "5.0.7", Skill::Outdated);
            assert!(state.older && !state.newer, "{app}");
            assert!(
                state.refresh && state.fix_command && state.fix_skill,
                "{app}"
            );
            assert_eq!(
                state.toast,
                format!("p99 5.0.7 and its skill were updated to {app}")
            );
        }
        let state = judged("1.1", "1.0", Skill::Outdated);
        assert!(state.older && state.refresh);
        let state = judged("1.0", "1.1", Skill::Outdated);
        assert!(state.newer && !state.older);
        assert!(!state.refresh && !state.fix_command && !state.fix_skill && !state.offer);
        assert_eq!(state.said, "p99 1.1 is newer than this app");
    }

    #[test]
    fn a_lane_command_says_its_lane_and_a_5_0_x_app_leaves_it_alone() {
        let root = root("lanes");
        let path = root.join("p99");
        fake(&path, "1.0 (linux)");
        assert_eq!(version_of(&path).as_deref(), Some("1.0"));
        fake(&path, "1.1 (macos)");
        assert_eq!(version_of(&path).as_deref(), Some("1.1"));
        fake(&path, "1.1 (nowhere)");
        assert_eq!(version_of(&path), None);
        for said in [
            "p99 1.0 (linux)",
            "p99 1.0",
            "p99 1.1 (macos)",
            "p99 2.0 (linux)",
        ] {
            assert_eq!(crate::update::field::version_of(said), None, "{said}");
        }
        assert_eq!(
            crate::update::field::version_of("p99 5.0.7").as_deref(),
            Some("5.0.7")
        );
        let app = root.join("P99.app/Contents/MacOS/p99");
        fake(&app, "1.1 (macos)");
        let place = root.join("home/.local/bin/p99");
        fake(&place, "5.0.7");
        install(&place, &app, "1.1").unwrap();
        assert_eq!(std::fs::read_link(&place).unwrap(), app);
        let newer = root.join("newer/p99");
        fake(&newer, "1.2 (macos)");
        std::fs::remove_file(&place).unwrap();
        std::os::unix::fs::symlink(&newer, &place).unwrap();
        install(&place, &app, "1.1").unwrap();
        assert_eq!(std::fs::read_link(&place).unwrap(), newer);
        std::fs::remove_dir_all(&root).unwrap();
    }
}

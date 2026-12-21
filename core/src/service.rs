use std::path::{Path, PathBuf};

use crate::paths::{Kind, base, home_or_err};

pub const NAME: &str = "p99-sync";
pub const LABEL: &str = "com.p99.sync";
pub const BUNDLED_LABEL: &str = "com.pitomd.p99.sync";
pub const BUNDLED_PLIST: &str = "com.pitomd.p99.sync.plist";
pub const DRY: &str = "P99_SERVICE_DRY";

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Os {
    Linux,
    Mac,
    Windows,
}

pub fn os() -> Os {
    if cfg!(target_os = "macos") {
        Os::Mac
    } else if cfg!(windows) {
        Os::Windows
    } else {
        Os::Linux
    }
}

pub fn file(os: Os) -> Result<Option<PathBuf>, String> {
    Ok(match os {
        Os::Linux => Some(
            base(Kind::Config)
                .join("systemd/user")
                .join(format!("{NAME}.service")),
        ),
        Os::Mac => Some(
            home_or_err()?
                .join("Library/LaunchAgents")
                .join(format!("{LABEL}.plist")),
        ),
        Os::Windows => None,
    })
}

pub fn unit(exe: &Path) -> String {
    format!(
        "[Unit]\nDescription=P99 sync: the local copy, the live stream and the reader's pings\nStartLimitIntervalSec=0\n\n[Service]\nExecStart=\"{}\" sync --serve --stay\nRestart=always\nRestartSec=5\n\n[Install]\nWantedBy=default.target\n",
        exe.display()
    )
}

pub fn plist(exe: &Path) -> String {
    format!(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<!DOCTYPE plist PUBLIC \"-//Apple//DTD PLIST 1.0//EN\" \"http://www.apple.com/DTDs/PropertyList-1.0.dtd\">\n<plist version=\"1.0\">\n<dict>\n  <key>Label</key><string>{LABEL}</string>\n  <key>ProgramArguments</key>\n  <array><string>{}</string><string>sync</string><string>--serve</string><string>--stay</string></array>\n  <key>RunAtLoad</key><true/>\n  <key>KeepAlive</key><true/>\n  <key>ThrottleInterval</key><integer>10</integer>\n</dict>\n</plist>\n",
        exe.display()
    )
}

pub fn kick_command(os: Os, uid: &str) -> (&'static str, Vec<String>) {
    kick_command_for(os, uid, LABEL)
}

pub fn kick_command_for(os: Os, uid: &str, label: &str) -> (&'static str, Vec<String>) {
    match os {
        Os::Linux => (
            "systemctl",
            vec![
                "--user".to_owned(),
                "start".to_owned(),
                format!("{NAME}.service"),
            ],
        ),
        Os::Mac => (
            "launchctl",
            vec!["kickstart".to_owned(), format!("gui/{uid}/{label}")],
        ),
        Os::Windows => (
            "schtasks",
            vec!["/Run".to_owned(), "/TN".to_owned(), NAME.to_owned()],
        ),
    }
}

pub type Runner<'a> = &'a dyn Fn(&str, &[String]) -> Result<bool, String>;

#[derive(Clone, Debug, PartialEq, Eq)]
pub enum Kick {
    NotInstalled,
    Running,
    Kicked,
    Failed(String),
}

pub fn kick_with(os: Os, installed: bool, running: bool, uid: &str, run: Runner<'_>) -> Kick {
    kick_label_with(os, installed, running, uid, LABEL, run)
}

pub fn kick_label_with(
    os: Os,
    installed: bool,
    running: bool,
    uid: &str,
    label: &str,
    run: Runner<'_>,
) -> Kick {
    if !installed {
        return Kick::NotInstalled;
    }
    if running {
        return Kick::Running;
    }
    let (program, args) = kick_command_for(os, uid, label);
    match run(program, &args) {
        Ok(true) => Kick::Kicked,
        Ok(false) => Kick::Failed(format!(
            "the background sync service did not start: {program} {} failed",
            args.join(" ")
        )),
        Err(why) => Kick::Failed(format!("the background sync service did not start: {why}")),
    }
}

pub fn run(program: &str, args: &[String]) -> Result<bool, String> {
    crate::platform::may_spawn("starting the background sync service")?;
    if std::env::var_os(DRY).is_some_and(|v| !v.is_empty()) {
        return Ok(true);
    }
    std::process::Command::new(program)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .map_err(|e| format!("{program}: {e}"))
}

pub fn uid() -> String {
    std::env::var("UID").unwrap_or_else(|_| {
        std::process::Command::new("id")
            .arg("-u")
            .output()
            .ok()
            .map(|o| String::from_utf8_lossy(&o.stdout).trim().to_owned())
            .unwrap_or_default()
    })
}

pub fn installed(os: Os) -> bool {
    match file(os) {
        Ok(Some(path)) => path.exists(),
        _ => false,
    }
}

pub fn running(dir: &Path) -> bool {
    crate::hub::host_pid(dir).is_some_and(crate::mailbox::alive)
}

pub fn kick(dir: &Path) -> Kick {
    let os = os();
    let off = std::env::var("P99_SYNC_START").is_ok_and(|v| v == "off");
    if off || os == Os::Windows || !crate::platform::DESKTOP {
        return Kick::NotInstalled;
    }
    let uid = uid();
    if os == Os::Mac && bundled_loaded(&uid) {
        return kick_label_with(os, true, running(dir), &uid, BUNDLED_LABEL, &run);
    }
    kick_with(os, installed(os), running(dir), &uid, &run)
}

fn bundled_loaded(uid: &str) -> bool {
    if crate::platform::may_spawn("asking launchd for the background sync service").is_err()
        || std::env::var_os(DRY).is_some_and(|v| !v.is_empty())
    {
        return false;
    }
    std::process::Command::new("launchctl")
        .args(["print", &format!("gui/{uid}/{BUNDLED_LABEL}")])
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .is_ok_and(|s| s.success())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    #[test]
    fn the_unit_and_the_agent_restart_the_sync_process_whatever_way_it_ends() {
        let exe = Path::new("/opt/p99/bin/p99");
        let unit = unit(exe);
        assert!(unit.contains("ExecStart=\"/opt/p99/bin/p99\" sync --serve --stay"));
        assert!(unit.contains("Restart=always"));
        assert!(unit.contains("RestartSec=5"));
        assert!(unit.contains("StartLimitIntervalSec=0"));
        assert!(!unit.contains("on-failure"));
        let plist = plist(exe);
        assert!(plist.contains("<key>KeepAlive</key><true/>"));
        assert!(plist.contains("<key>ThrottleInterval</key><integer>10</integer>"));
        assert!(!plist.contains("SuccessfulExit"));
    }

    #[test]
    fn a_registered_service_that_is_not_running_is_kicked_and_nothing_else_is() {
        let ran: Mutex<Vec<String>> = Mutex::new(Vec::new());
        let run = |program: &str, args: &[String]| {
            ran.lock()
                .unwrap()
                .push(format!("{program} {}", args.join(" ")));
            Ok(true)
        };
        assert_eq!(
            kick_with(Os::Linux, false, false, "501", &run),
            Kick::NotInstalled
        );
        assert_eq!(kick_with(Os::Linux, true, true, "501", &run), Kick::Running);
        assert!(ran.lock().unwrap().is_empty());
        assert_eq!(kick_with(Os::Linux, true, false, "501", &run), Kick::Kicked);
        assert_eq!(kick_with(Os::Mac, true, false, "501", &run), Kick::Kicked);
        assert_eq!(
            *ran.lock().unwrap(),
            [
                "systemctl --user start p99-sync.service",
                "launchctl kickstart gui/501/com.p99.sync"
            ]
        );
        assert_eq!(
            kick_label_with(Os::Mac, true, false, "501", BUNDLED_LABEL, &run),
            Kick::Kicked
        );
        assert_eq!(
            ran.lock().unwrap().last().unwrap(),
            "launchctl kickstart gui/501/com.pitomd.p99.sync"
        );
        let refused = |_: &str, _: &[String]| Ok(false);
        assert_eq!(
            kick_with(Os::Linux, true, false, "501", &refused),
            Kick::Failed(
                "the background sync service did not start: systemctl --user start p99-sync.service failed"
                    .into()
            )
        );
    }
}

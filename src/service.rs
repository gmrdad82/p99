use std::path::Path;
use std::process::Command;

#[cfg(target_os = "macos")]
use p99::service::LABEL;
use p99::service::{DRY, NAME, Os, file, os, plist, uid, unit};

#[cfg(any(target_os = "macos", test))]
pub const AGENT_PLIST: &str = p99::service::BUNDLED_PLIST;

use crate::cli::{Global, print_json};
use crate::wire::out;

#[derive(Debug, clap::Subcommand)]
pub enum SyncAction {
    #[command(
        about = "the per-user background service that keeps P99's sync process running from logon, with no window open"
    )]
    Service {
        #[command(subcommand)]
        action: ServiceAction,
    },
}

#[derive(Debug, clap::Subcommand)]
pub enum ServiceAction {
    #[command(
        about = "register P99's sync process as a per-user background service that starts at logon and stays (systemd user unit, launchd agent or logon task; no sudo)"
    )]
    Install,
    #[command(about = "say whether the background service is registered and running")]
    Status,
    #[command(
        about = "remove the background service; the sync process then runs only while something uses it"
    )]
    Uninstall,
}

fn dry() -> bool {
    std::env::var_os(DRY).is_some_and(|v| !v.is_empty())
}

fn call(program: &str, args: &[&str]) -> Result<bool, String> {
    if dry() {
        return Ok(true);
    }
    Command::new(program)
        .args(args)
        .stdin(std::process::Stdio::null())
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()
        .map(|s| s.success())
        .map_err(|e| format!("{program}: {e}"))
}

#[cfg(any(target_os = "macos", test))]
pub fn bundled(exe: &Path) -> Option<std::path::PathBuf> {
    let macos = exe.parent()?;
    let contents = macos.parent()?;
    let app = contents.parent()?;
    let shaped = macos.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && app.extension()? == "app";
    (shaped
        && contents
            .join("Library/LaunchAgents")
            .join(AGENT_PLIST)
            .is_file())
    .then(|| app.to_path_buf())
}

#[cfg(target_os = "macos")]
fn drop_loose_agent() -> Result<bool, String> {
    let Some(path) = file(Os::Mac)? else {
        return Ok(false);
    };
    if !path.exists() {
        return Ok(false);
    }
    let domain = format!("gui/{}", uid());
    let _ = call(
        "launchctl",
        &["bootout", &domain, &path.display().to_string()],
    );
    if !dry() {
        std::fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(true)
}

#[cfg(target_os = "macos")]
fn app_install(app: &Path) -> Result<String, String> {
    let moved = drop_loose_agent()?;
    let from = if moved {
        format!("; the old agent {LABEL} is gone")
    } else {
        String::new()
    };
    if dry() {
        return Ok(format!(
            "the sync process runs in the background as {} (Login Items: P99){from}",
            app.display()
        ));
    }
    let agent = crate::appservice::Agent::new()?;
    if agent.state() != crate::appservice::State::Enabled {
        agent.register()?;
    }
    match agent.state() {
        crate::appservice::State::Enabled => Ok(format!(
            "the sync process runs in the background from {} (Login Items: P99){from}",
            app.display()
        )),
        crate::appservice::State::NeedsApproval => Ok(format!(
            "P99 waits for your approval: turn it on in System Settings > General > Login Items{from}"
        )),
        state => Err(format!("macOS did not register the agent ({state:?})")),
    }
}

#[cfg(target_os = "macos")]
fn app_uninstall() -> Result<String, String> {
    drop_loose_agent()?;
    if !dry() {
        let agent = crate::appservice::Agent::new()?;
        if matches!(
            agent.state(),
            crate::appservice::State::Enabled | crate::appservice::State::NeedsApproval
        ) {
            agent.unregister()?;
        }
    }
    Ok(
        "the background service is gone; the sync process runs only while something uses it"
            .to_owned(),
    )
}

#[cfg(target_os = "macos")]
fn app_status() -> Result<(bool, bool), String> {
    let registered =
        !dry() && crate::appservice::Agent::new()?.state() == crate::appservice::State::Enabled;
    let running =
        p99::hub::host_pid(p99::local::Local::open().dir()).is_some_and(p99::mailbox::alive);
    Ok((registered, running))
}

fn install(os: Os, exe: &Path) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    if let Some(app) = bundled(exe) {
        return app_install(&app);
    }
    match os {
        Os::Linux | Os::Mac => {
            let path = file(os)?.unwrap_or_default();
            let text = if os == Os::Linux {
                unit(exe)
            } else {
                plist(exe)
            };
            if let Some(dir) = path.parent() {
                std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
            }
            std::fs::write(&path, text).map_err(|e| format!("{}: {e}", path.display()))?;
            let started = if os == Os::Linux {
                call("systemctl", &["--user", "daemon-reload"])?
                    && call(
                        "systemctl",
                        &["--user", "enable", "--now", &format!("{NAME}.service")],
                    )?
            } else {
                let domain = format!("gui/{}", uid());
                let _ = call(
                    "launchctl",
                    &["bootout", &domain, &path.display().to_string()],
                );
                call(
                    "launchctl",
                    &["bootstrap", &domain, &path.display().to_string()],
                )?
            };
            if !started {
                return Err(format!(
                    "wrote {} but the service did not start",
                    path.display()
                ));
            }
            Ok(format!(
                "the sync process runs in the background from {}",
                path.display()
            ))
        }
        Os::Windows => {
            let run = format!("\"{}\" sync --serve --stay", exe.display());
            let made = call(
                "schtasks",
                &["/Create", "/F", "/SC", "ONLOGON", "/TN", NAME, "/TR", &run],
            )? && call("schtasks", &["/Run", "/TN", NAME])?;
            if !made {
                return Err("schtasks did not register the logon task".to_owned());
            }
            Ok(format!(
                "the sync process runs at every logon as the task {NAME}"
            ))
        }
    }
}

fn uninstall(os: Os, exe: &Path) -> Result<String, String> {
    #[cfg(target_os = "macos")]
    if bundled(exe).is_some() {
        return app_uninstall();
    }
    let _ = exe;
    match os {
        Os::Linux => {
            let _ = call(
                "systemctl",
                &["--user", "disable", "--now", &format!("{NAME}.service")],
            );
        }
        Os::Mac => {
            if let Some(path) = file(os)? {
                let domain = format!("gui/{}", uid());
                let _ = call(
                    "launchctl",
                    &["bootout", &domain, &path.display().to_string()],
                );
            }
        }
        Os::Windows => {
            let _ = call("schtasks", &["/Delete", "/F", "/TN", NAME]);
            return Ok(format!("the logon task {NAME} is gone"));
        }
    }
    if let Some(path) = file(os)?
        && path.exists()
    {
        std::fs::remove_file(&path).map_err(|e| format!("{}: {e}", path.display()))?;
    }
    Ok(
        "the background service is gone; the sync process runs only while something uses it"
            .to_owned(),
    )
}

fn status(os: Os, exe: &Path) -> Result<(bool, bool), String> {
    #[cfg(target_os = "macos")]
    if bundled(exe).is_some() {
        return app_status();
    }
    let _ = exe;
    let registered = match file(os)? {
        Some(path) => path.exists(),
        None => call("schtasks", &["/Query", "/TN", NAME])?,
    };
    let running =
        p99::hub::host_pid(p99::local::Local::open().dir()).is_some_and(p99::mailbox::alive);
    Ok((registered, running))
}

pub fn run(global: &Global, action: &ServiceAction) -> Result<(), String> {
    let os = os();
    #[cfg(target_os = "macos")]
    if let Ok(raw) = std::env::current_exe()
        && let Ok(real) = std::fs::canonicalize(&raw)
        && real != raw
        && bundled(&real).is_some()
    {
        let code = Command::new(&real)
            .args(std::env::args_os().skip(1))
            .status()
            .map_err(|e| format!("{}: {e}", real.display()))?
            .code()
            .unwrap_or(1);
        std::process::exit(code);
    }
    let exe = match p99_core::update::launcher(&p99_core::update::shipped(), "p99") {
        Some(launcher) => launcher,
        None => {
            let exe = std::env::current_exe().map_err(|e| e.to_string())?;
            std::fs::canonicalize(&exe).unwrap_or(exe)
        }
    };
    match action {
        ServiceAction::Install => {
            let said = install(os, &exe)?;
            if global.json {
                return print_json(&serde_json::json!({"installed": true, "said": said}));
            }
            out!("{said}");
        }
        ServiceAction::Uninstall => {
            let said = uninstall(os, &exe)?;
            if global.json {
                return print_json(&serde_json::json!({"installed": false, "said": said}));
            }
            out!("{said}");
        }
        ServiceAction::Status => {
            let (registered, running) = status(os, &exe)?;
            if global.json {
                return print_json(
                    &serde_json::json!({"installed": registered, "running": running}),
                );
            }
            out!(
                "background service: {}; sync process: {}",
                if registered {
                    "installed"
                } else {
                    "not installed"
                },
                if running { "running" } else { "not running" }
            );
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_p99_inside_an_app_bundle_that_carries_the_agent_goes_through_login_items() {
        let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("bundled-{}", std::process::id()));
        let app = root.join("P99.app");
        let exe = app.join("Contents/MacOS/p99");
        std::fs::create_dir_all(exe.parent().unwrap()).unwrap();
        std::fs::write(&exe, "").unwrap();
        assert_eq!(bundled(&exe), None);
        let agents = app.join("Contents/Library/LaunchAgents");
        std::fs::create_dir_all(&agents).unwrap();
        std::fs::write(agents.join(AGENT_PLIST), "").unwrap();
        assert_eq!(bundled(&exe), Some(app.clone()));
        assert_eq!(bundled(&root.join("bin/p99")), None);
        let shipped = std::fs::read_to_string(
            std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
                .join("ui/package/macos")
                .join(AGENT_PLIST),
        )
        .unwrap();
        assert!(shipped.contains("<key>Label</key><string>com.pitomd.p99.sync</string>"));
        assert!(shipped.contains("<key>BundleProgram</key><string>Contents/MacOS/p99</string>"));
        assert!(
            shipped
                .contains("<string>sync</string><string>--serve</string><string>--stay</string>")
        );
        assert!(shipped.contains(
            "<key>AssociatedBundleIdentifiers</key><array><string>com.pitomd.p99</string></array>"
        ));
        assert!(shipped.contains("<key>KeepAlive</key><true/>"));
        std::fs::remove_dir_all(&root).unwrap();
    }
}

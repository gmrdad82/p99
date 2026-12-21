use std::path::{Path, PathBuf};

use p99::paths::home_or_err;

use crate::cli::print_json;
use crate::wire::out;

#[derive(Debug, clap::Args)]
pub struct Args {
    #[command(subcommand)]
    pub action: Action,
}

#[derive(Debug, clap::Subcommand)]
pub enum Action {
    #[command(
        about = "link ~/.local/bin/p99 to this p99 (on macOS the one inside P99.app), so a terminal and your agents find it; no admin rights"
    )]
    Install,
    #[command(about = "say whether ~/.local/bin/p99 links to this p99")]
    Status,
    #[command(
        about = "remove the ~/.local/bin/p99 link; a p99 installed there as a file is left alone"
    )]
    Uninstall,
}

pub struct Standing {
    pub path: PathBuf,
    pub to: Option<PathBuf>,
    pub linked: bool,
    pub file: bool,
}

pub fn place(home: &Path) -> PathBuf {
    home.join(".local").join("bin").join("p99")
}

pub fn standing(path: &Path, exe: &Path) -> Standing {
    let to = std::fs::read_link(path).ok();
    let linked = to
        .as_deref()
        .and_then(|to| std::fs::canonicalize(path.parent().unwrap_or(Path::new("/")).join(to)).ok())
        .is_some_and(|real| real == exe);
    let file = to.is_none() && path.exists();
    Standing {
        path: path.to_path_buf(),
        to,
        linked,
        file,
    }
}

fn holds(all: &std::ffi::OsStr, dir: &Path) -> bool {
    std::env::split_paths(all).any(|entry| entry == dir)
}

fn shell() -> String {
    std::env::var("SHELL")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "/bin/zsh".to_owned())
}

fn shell_path() -> Option<String> {
    let mut child = std::process::Command::new(shell())
        .args(["-ilc", "printf '%s' \"$PATH\""])
        .stdin(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .stdout(std::process::Stdio::piped())
        .spawn()
        .ok()?;
    let started = std::time::Instant::now();
    loop {
        match child.try_wait() {
            Ok(Some(_)) => break,
            Ok(None) if started.elapsed() < std::time::Duration::from_secs(5) => {
                std::thread::sleep(std::time::Duration::from_millis(50));
            }
            _ => {
                let _ = child.kill();
                let _ = child.wait();
                return None;
            }
        }
    }
    let mut out = String::new();
    std::io::Read::read_to_string(&mut child.stdout.take()?, &mut out).ok()?;
    Some(out)
}

fn on_path(path: &Path) -> bool {
    let dir = path.parent().map(Path::to_path_buf).unwrap_or_default();
    std::env::var_os("PATH").is_some_and(|all| holds(&all, &dir))
        || shell_path().is_some_and(|all| holds(std::ffi::OsStr::new(&all), &dir))
}

pub fn line_for(shell: &str) -> (&'static str, &'static str) {
    match shell.rsplit('/').next().unwrap_or_default() {
        "zsh" => ("~/.zshrc", "export PATH=\"$HOME/.local/bin:$PATH\""),
        "bash" => ("~/.bash_profile", "export PATH=\"$HOME/.local/bin:$PATH\""),
        "fish" => ("~/.config/fish/config.fish", "fish_add_path ~/.local/bin"),
        _ => ("~/.profile", "export PATH=\"$HOME/.local/bin:$PATH\""),
    }
}

#[cfg(unix)]
pub fn install(path: &Path, exe: &Path) -> Result<(), String> {
    let now = standing(path, exe);
    if now.linked {
        return Ok(());
    }
    if now.file {
        return Err(format!(
            "{} is a p99 installed another way, so it was left as it is",
            path.display()
        ));
    }
    let dir = path.parent().ok_or("no folder for the link")?;
    std::fs::create_dir_all(dir).map_err(|e| format!("{}: {e}", dir.display()))?;
    let fresh = dir.join(".p99.link-new");
    let _ = std::fs::remove_file(&fresh);
    std::os::unix::fs::symlink(exe, &fresh).map_err(|e| format!("{}: {e}", fresh.display()))?;
    std::fs::rename(&fresh, path).map_err(|e| format!("{}: {e}", path.display()))
}

#[cfg(not(unix))]
pub fn install(_path: &Path, _exe: &Path) -> Result<(), String> {
    Err("on Windows the installer puts p99 on PATH".to_owned())
}

pub fn uninstall(path: &Path) -> Result<bool, String> {
    if std::fs::read_link(path).is_err() {
        return Ok(false);
    }
    std::fs::remove_file(path).map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(true)
}

fn shown(standing: &Standing, exe: &Path, found: bool) -> serde_json::Value {
    let (file, line) = line_for(&shell());
    serde_json::json!({
        "path": standing.path,
        "linked": standing.linked,
        "to": standing.to,
        "exe": exe,
        "file": standing.file,
        "on_path": found,
        "add": if found { serde_json::Value::Null } else { serde_json::json!({"file": file, "line": line}) },
    })
}

pub fn run(args: &Args, json: bool) -> Result<(), String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let exe = std::fs::canonicalize(&exe).unwrap_or(exe);
    let path = place(&home_or_err()?);
    match args.action {
        Action::Install => install(&path, &exe)?,
        Action::Uninstall => {
            uninstall(&path)?;
        }
        Action::Status => {}
    }
    let now = standing(&path, &exe);
    let found = !now.linked || on_path(&path);
    if json {
        return print_json(&shown(&now, &exe, found));
    }
    let hint = if found {
        String::new()
    } else {
        let (file, line) = line_for(&shell());
        format!("; your shell does not search ~/.local/bin yet: add {line} to {file}")
    };
    if now.linked {
        out!("{} runs {}{hint}", path.display(), exe.display());
    } else if now.file {
        out!("{} is a p99 installed another way", path.display());
    } else {
        out!("{} is not linked", path.display());
    }
    Ok(())
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;

    #[test]
    fn the_link_points_at_this_p99_and_a_plain_file_is_left_alone() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("link-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let app = root.join("P99.app/Contents/MacOS");
        std::fs::create_dir_all(&app).unwrap();
        let exe = app.join("p99");
        std::fs::write(&exe, "").unwrap();
        let exe = std::fs::canonicalize(&exe).unwrap();
        let path = place(&root.join("home"));
        assert!(!standing(&path, &exe).linked);
        install(&path, &exe).unwrap();
        assert!(standing(&path, &exe).linked);
        install(&path, &exe).unwrap();
        assert!(uninstall(&path).unwrap());
        assert!(!path.exists());
        std::fs::write(&path, "older").unwrap();
        assert!(standing(&path, &exe).file);
        assert!(install(&path, &exe).is_err());
        assert!(!uninstall(&path).unwrap());
        assert_eq!(std::fs::read_to_string(&path).unwrap(), "older");
        std::fs::remove_dir_all(&root).unwrap();
    }
}

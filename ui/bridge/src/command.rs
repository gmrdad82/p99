use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{Value, json};

use crate::engine::Failure;

pub fn bundled(exe: &Path) -> Option<PathBuf> {
    let dir = exe.parent()?;
    let p99 = dir.join("p99");
    if !p99.is_file() {
        return None;
    }
    let contents = dir.parent()?;
    let mac = dir.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && contents
            .parent()?
            .extension()
            .is_some_and(|ext| ext == "app");
    let linux = contents.file_name()? == "p99"
        && contents.parent()?.file_name()? == "opt"
        && dir
            .file_name()?
            .to_str()
            .is_some_and(|name| p99_core::update::version_parts(name).is_some());
    (mac || linux).then_some(p99)
}

fn here() -> Option<PathBuf> {
    std::env::current_exe()
        .ok()
        .and_then(|exe| std::fs::canonicalize(&exe).ok().or(Some(exe)))
        .as_deref()
        .and_then(bundled)
}

fn ask(p99: &Path, args: &[&str]) -> Result<Value, Failure> {
    let done = Command::new(p99)
        .args(args)
        .arg("--json")
        .stdin(Stdio::null())
        .output()
        .map_err(|why| Failure::new("Store", format!("{}: {why}", p99.display())))?;
    if !done.status.success() {
        let said = String::from_utf8_lossy(&done.stderr);
        let said = said.trim().trim_start_matches("p99: ");
        return Err(Failure::new("Refused", said.to_owned()));
    }
    Ok(serde_json::from_slice(&done.stdout).unwrap_or(Value::Null))
}

fn flag(state: &Value, name: &str) -> bool {
    state.get(name).and_then(Value::as_bool) == Some(true)
}

fn status(p99: &Path) -> Result<Value, Failure> {
    ask(p99, &["command", "status"])
}

pub fn state() -> Value {
    let Some(p99) = here() else {
        return json!({ "offer": false });
    };
    status(&p99).unwrap_or_else(|_| json!({ "offer": false }))
}

pub fn install() -> Result<Value, Failure> {
    let p99 = here().ok_or_else(|| {
        Failure::new(
            "Refused",
            "Only an installed P99 carries its own p99 to install.",
        )
    })?;
    let before = status(&p99)?;
    let link = if flag(&before, "fix_command") {
        ask(&p99, &["command", "install"])?
    } else {
        before
    };
    ask(&p99, &["skill", "install"])?;
    ask(&p99, &["sync", "service", "install"])?;
    let _ = p99_core::command::installed(&p99_core::command::mark_path());
    let mut now = status(&p99)?;
    now["add"] = link.get("add").cloned().unwrap_or(Value::Null);
    Ok(now)
}

pub fn refresh() -> Result<Value, Failure> {
    let Some(p99) = here() else {
        return Ok(json!({ "offer": false, "refreshed": false }));
    };
    let before = status(&p99)?;
    if !flag(&before, "refresh")
        || !p99_core::command::first_refresh(
            &p99_core::command::refreshed_path(),
            p99_core::VERSION,
        )
    {
        return Ok(before);
    }
    if flag(&before, "older") {
        ask(&p99, &["command", "install"])?;
    }
    if before.get("skill").and_then(Value::as_str) == Some("outdated") {
        ask(&p99, &["skill", "install"])?;
    }
    let mut now = status(&p99)?;
    now["refreshed"] = json!(true);
    now["toast"] = before.get("toast").cloned().unwrap_or(Value::Null);
    Ok(now)
}

pub fn dismiss() -> Result<Value, Failure> {
    p99_core::command::dismiss(&p99_core::command::mark_path(), p99_core::VERSION)
        .map_err(|why| Failure::new("Store", why))?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_p99_inside_an_app_bundle_or_an_installed_version_folder_is_offered() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("command-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let inside = root.join("P99.app/Contents/MacOS");
        let loose = root.join("bin");
        std::fs::create_dir_all(&inside).unwrap();
        std::fs::create_dir_all(&loose).unwrap();
        assert_eq!(bundled(&inside.join("p99-app")), None);
        std::fs::write(inside.join("p99"), "").unwrap();
        std::fs::write(loose.join("p99"), "").unwrap();
        assert_eq!(bundled(&inside.join("p99-app")), Some(inside.join("p99")));
        assert_eq!(bundled(&loose.join("p99-app")), None);
        let opt = root.join("home/.local/opt/p99/5.0.6");
        let odd = root.join("home/.local/opt/p99/latest");
        std::fs::create_dir_all(&opt).unwrap();
        std::fs::create_dir_all(&odd).unwrap();
        std::fs::write(opt.join("p99"), "").unwrap();
        std::fs::write(odd.join("p99"), "").unwrap();
        assert_eq!(bundled(&opt.join("p99-app")), Some(opt.join("p99")));
        assert_eq!(bundled(&odd.join("p99-app")), None);
        std::fs::remove_dir_all(&root).unwrap();
    }
}

use std::path::{Path, PathBuf};
use std::process::{Command, Stdio};

use serde_json::{Value, json};

use crate::engine::Failure;

pub fn bundled(exe: &Path) -> Option<PathBuf> {
    let dir = exe.parent()?;
    let contents = dir.parent()?;
    let bundle = contents.parent()?;
    let inside = dir.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && bundle.extension().is_some_and(|ext| ext == "app");
    let p99 = dir.join("p99");
    (inside && p99.is_file()).then_some(p99)
}

fn mark() -> PathBuf {
    p99_core::paths::base(p99_core::paths::Kind::State)
        .join("p99")
        .join("command-offer")
}

fn here() -> Option<PathBuf> {
    std::env::current_exe().ok().as_deref().and_then(bundled)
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

pub fn state() -> Value {
    let Some(p99) = here() else {
        return json!({ "offer": false });
    };
    let status = ask(&p99, &["command", "status"]).unwrap_or(Value::Null);
    let linked = status.get("linked").and_then(Value::as_bool) == Some(true);
    let file = status.get("file").and_then(Value::as_bool) == Some(true);
    json!({
        "offer": !linked && !file && !mark().exists(),
        "linked": linked,
        "path": status.get("path").cloned().unwrap_or(Value::Null),
    })
}

pub fn install() -> Result<Value, Failure> {
    let p99 = here()
        .ok_or_else(|| Failure::new("Refused", "Only P99.app carries its own p99 to install."))?;
    let link = ask(&p99, &["command", "install"])?;
    ask(&p99, &["skill", "install"])?;
    ask(&p99, &["sync", "service", "install"])?;
    let _ = keep(b"installed");
    Ok(json!({
        "path": link.get("path").cloned().unwrap_or(Value::Null),
        "add": link.get("add").cloned().unwrap_or(Value::Null),
    }))
}

fn keep(word: &[u8]) -> Result<(), Failure> {
    let mark = mark();
    if let Some(dir) = mark.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    p99_core::paths::write_private(&mark, word).map_err(|why| Failure::new("Store", why))
}

pub fn dismiss() -> Result<Value, Failure> {
    keep(b"dismissed")?;
    Ok(Value::Null)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_p99_inside_an_app_bundle_is_offered() {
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
        std::fs::remove_dir_all(&root).unwrap();
    }
}

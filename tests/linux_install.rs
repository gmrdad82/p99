use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};

const NEW: &str = "1.7.3";

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn template(name: &str) -> String {
    fs::read_to_string(root().join("ui/package/linux").join(name)).unwrap()
}

fn write(path: &Path, text: &str, mode: u32) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
    fs::set_permissions(path, fs::Permissions::from_mode(mode)).unwrap();
}

fn launcher(version: &str, program: &str) -> String {
    template("launcher")
        .replace("@VERSION@", version)
        .replace("@PROGRAM@", program)
}

fn release(tree: &Path, version: &str) {
    let here = tree.join("opt/p99").join(version);
    write(
        &here.join("install.sh"),
        &template("install.sh").replace("@VERSION@", version),
        0o755,
    );
    write(
        &here.join("p99"),
        &format!(
            "#!/bin/sh\ncase \"${{1:-}}\" in\n  --version) echo 'p99 {version} (linux)' ;;\n  *) echo done ;;\nesac\n"
        ),
        0o755,
    );
    write(&here.join("p99-app"), "#!/bin/sh\n", 0o755);
    write(&here.join("p99.desktop"), &template("p99.desktop"), 0o644);
    write(&tree.join("bin/p99"), &launcher(version, "p99"), 0o755);
    write(
        &tree.join("bin/p99-app"),
        &launcher(version, "p99-app"),
        0o755,
    );
}

struct Window(Child);

impl Drop for Window {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

fn open_window(folder: &Path) -> Window {
    let app = folder.join("p99-app");
    fs::create_dir_all(folder).unwrap();
    fs::copy(which("bash"), &app).unwrap();
    fs::set_permissions(&app, fs::Permissions::from_mode(0o755)).unwrap();
    let child = Command::new(&app)
        .args(["-c", "read -r line"])
        .stdin(Stdio::piped())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .unwrap();
    let pid = child.id();
    let window = Window(child);
    let real = fs::canonicalize(&app).unwrap();
    for _ in 0..200 {
        if fs::read_link(format!("/proc/{pid}/exe")).ok().as_deref() == Some(real.as_path()) {
            return window;
        }
        std::thread::sleep(std::time::Duration::from_millis(10));
    }
    panic!("the stand-in window never ran from {}", app.display());
}

fn which(tool: &str) -> PathBuf {
    for dir in ["/usr/bin", "/bin"] {
        let path = Path::new(dir).join(tool);
        if path.is_file() {
            return path;
        }
    }
    panic!("no {tool}");
}

fn install(scratch: &Path, home: &Path) -> String {
    let stubs = scratch.join("stubs");
    for tool in [
        "systemctl",
        "xdg-mime",
        "update-desktop-database",
        "gtk-update-icon-cache",
    ] {
        write(&stubs.join(tool), "#!/bin/sh\nexit 0\n", 0o755);
    }
    let path = format!(
        "{}:{}:/usr/bin:/bin",
        stubs.display(),
        home.join(".local/bin").display()
    );
    let out = Command::new("sh")
        .arg(scratch.join("tree/opt/p99").join(NEW).join("install.sh"))
        .env_clear()
        .env("HOME", home)
        .env("PATH", path)
        .env("SHELL", "/bin/sh")
        .env("P99_SERVICE_DRY", "1")
        .env("XDG_DATA_HOME", home.join(".local/share"))
        .env("XDG_CONFIG_HOME", home.join(".config"))
        .env("XDG_STATE_HOME", home.join(".local/state"))
        .env("XDG_CACHE_HOME", home.join(".cache"))
        .stdin(Stdio::null())
        .output()
        .unwrap();
    let said = format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(out.status.success(), "{said}");
    said
}

#[test]
fn the_linux_installer_keeps_the_version_a_window_still_runs_from_and_removes_it_later() {
    let scratch = root()
        .join("tmp/linux-install-test")
        .join(std::process::id().to_string());
    let _ = fs::remove_dir_all(&scratch);
    let home = scratch.join("home");
    let opt = home.join(".local/opt/p99");
    let bin = home.join(".local/bin");
    release(&scratch.join("tree"), NEW);

    for old in ["1.7.1", "1.7.2"] {
        write(&opt.join(old).join("p99"), "#!/bin/sh\n", 0o755);
    }
    write(&bin.join("p99"), &launcher("1.7.2", "p99"), 0o755);
    write(&bin.join("p99-app"), &launcher("1.7.2", "p99-app"), 0o755);
    let window = open_window(&opt.join("1.7.0"));

    let said = install(&scratch, &home);
    assert!(said.contains(&format!("Installed P99 {NEW}")), "{said}");
    assert!(
        opt.join("1.7.2").is_dir(),
        "the launcher names 1.7.2, so it stays: {said}"
    );
    assert!(
        opt.join("1.7.0").join("p99-app").is_file(),
        "a window still runs from 1.7.0: {said}"
    );
    assert!(said.contains("Kept P99 1.7.0"), "{said}");
    assert!(!opt.join("1.7.1").exists(), "nothing runs 1.7.1: {said}");
    assert!(said.contains("Removed P99 1.7.1"), "{said}");
    assert!(
        fs::read_to_string(bin.join("p99-app"))
            .unwrap()
            .contains(&format!("/opt/p99/{NEW}\""))
    );
    drop(window);

    let said = install(&scratch, &home);
    assert!(!opt.join("1.7.0").exists(), "the window has closed: {said}");
    assert!(
        !opt.join("1.7.2").exists(),
        "1.7.3 is the one installed now: {said}"
    );
    assert!(opt.join(NEW).join("p99").is_file(), "{said}");
    let _ = fs::remove_dir_all(&scratch);
}

#[test]
fn the_link_opener_can_start_the_app_from_its_desktop_entry() {
    let scratch = root()
        .join("tmp/linux-install-test")
        .join(format!("entry-{}", std::process::id()));
    let _ = fs::remove_dir_all(&scratch);
    release(&scratch.join("tree"), NEW);
    for (home, quoted) in [("home", false), ("my home", true)] {
        let home = scratch.join(home);
        install(&scratch, &home);
        let entry = fs::read_to_string(home.join(".local/share/applications/p99.desktop")).unwrap();
        let app = home.join(".local/bin/p99-app");
        let line = if quoted {
            format!("Exec=\"{}\" %u", app.display())
        } else {
            format!("Exec={} %u", app.display())
        };
        assert!(entry.lines().any(|l| l == line), "{line}\n{entry}");
    }
    let _ = fs::remove_dir_all(&scratch);
}

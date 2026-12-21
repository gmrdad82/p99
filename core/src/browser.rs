use std::process::{Command, Stdio};

const OPENER: &str = "P99_BROWSER";

fn opener() -> Command {
    if let Some(program) = std::env::var_os(OPENER).filter(|v| !v.is_empty()) {
        return Command::new(program);
    }
    if cfg!(target_os = "macos") {
        Command::new("open")
    } else if cfg!(windows) {
        let mut command = Command::new("rundll32");
        command.arg("url.dll,FileProtocolHandler");
        command
    } else {
        Command::new("xdg-open")
    }
}

pub fn launch(url: &str, instead: &str) -> Result<(), String> {
    crate::platform::may_spawn("opening a browser")?;
    let mut command = opener();
    let name = command.get_program().to_string_lossy().into_owned();
    let status = command
        .arg(url)
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .status()
        .map_err(|e| format!("{name}: {e}; {instead} prints the link instead"))?;
    if !status.success() {
        return Err(format!(
            "{name} could not open the browser; {instead} prints the link instead"
        ));
    }
    Ok(())
}

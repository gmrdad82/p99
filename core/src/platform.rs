pub const DESKTOP: bool = !cfg!(any(target_os = "ios", target_os = "android"));

pub const CLIENT: &str = if cfg!(target_os = "android") {
    "android"
} else if cfg!(target_os = "ios") {
    "ios"
} else {
    "desktop"
};

pub fn may_spawn(what: &str) -> Result<(), String> {
    if DESKTOP {
        Ok(())
    } else {
        Err(format!(
            "{what} runs another program, and this device runs no other program"
        ))
    }
}

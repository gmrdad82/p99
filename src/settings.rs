use serde_json::json;

pub use crate::ASK;
use crate::config::{self, CodeFont, Config, Font, Look, Order, Rail, Window, WindowMode};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Switch {
    Notifications,
}

impl Switch {
    pub fn word(self) -> &'static str {
        match self {
            Switch::Notifications => "notifications",
        }
    }

    pub fn of(self, window: &Window) -> bool {
        match self {
            Switch::Notifications => window.notifications,
        }
    }

    pub fn set(self, window: &mut Window, on: bool) {
        match self {
            Switch::Notifications => window.notifications = on,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, clap::ValueEnum)]
pub enum Name {
    Notifications,
    Window,
    #[value(name = "auto-update")]
    AutoUpdate,
    Look,
    Font,
    #[value(name = "code-font")]
    CodeFont,
    Rail,
    Waiting,
}

impl Name {
    const ALL: [Name; 8] = [
        Name::Notifications,
        Name::Window,
        Name::AutoUpdate,
        Name::Look,
        Name::Font,
        Name::CodeFont,
        Name::Rail,
        Name::Waiting,
    ];

    fn switch(self) -> Option<Switch> {
        match self {
            Name::Notifications => Some(Switch::Notifications),
            Name::Window
            | Name::AutoUpdate
            | Name::Look
            | Name::Font
            | Name::CodeFont
            | Name::Rail
            | Name::Waiting => None,
        }
    }

    fn word(self) -> &'static str {
        match self {
            Name::Window => "window",
            Name::AutoUpdate => "auto-update",
            Name::Look => "look",
            Name::Font => "font",
            Name::CodeFont => "code-font",
            Name::Rail => "rail",
            Name::Waiting => "waiting",
            _ => self.switch().map_or("", Switch::word),
        }
    }

    fn key(self) -> &'static str {
        match self {
            Name::AutoUpdate => "auto_update",
            Name::CodeFont => "code_font",
            _ => self.word(),
        }
    }

    fn shown(self, config: &Config) -> &'static str {
        match self {
            Name::Look => config.window.look.word(),
            Name::Font => config.window.font.word(),
            Name::CodeFont => config.window.code_font.word(),
            Name::Window => config.window.mode.word(),
            Name::Rail => config.window.rail.word(),
            Name::Waiting => config.window.waiting.word(),
            _ => on_off(self.of(config)),
        }
    }

    fn value(self, config: &Config) -> serde_json::Value {
        match self {
            Name::Look
            | Name::Font
            | Name::CodeFont
            | Name::Window
            | Name::Rail
            | Name::Waiting => {
                json!(self.shown(config))
            }
            _ => json!(self.of(config)),
        }
    }

    fn of(self, config: &Config) -> bool {
        match self.switch() {
            Some(switch) => switch.of(&config.window),
            None => config.auto_update,
        }
    }

    fn set(self, config: &mut Config, to: &str) -> Result<(), String> {
        if self == Name::Look {
            let look = Look::ALL
                .into_iter()
                .find(|look| look.word() == to)
                .ok_or("look is light, dark or auto")?;
            config.window.look = look;
            return Ok(());
        }
        if self == Name::Font {
            config.window.font = Font::ALL
                .into_iter()
                .find(|font| font.word() == to)
                .ok_or("font is default or system")?;
            return Ok(());
        }
        if self == Name::CodeFont {
            config.window.code_font = CodeFont::ALL
                .into_iter()
                .find(|font| font.word() == to)
                .ok_or("code-font is jetbrains-mono or system")?;
            return Ok(());
        }
        if self == Name::Rail {
            config.window.rail = Rail::ALL
                .into_iter()
                .find(|rail| rail.word() == to)
                .ok_or("rail is open or folded")?;
            return Ok(());
        }
        if self == Name::Waiting {
            config.window.waiting = Order::ALL
                .into_iter()
                .find(|order| order.word() == to)
                .ok_or("waiting is oldest or newest")?;
            return Ok(());
        }
        if self == Name::Window {
            config.window.mode = WindowMode::ALL
                .into_iter()
                .find(|mode| mode.word() == to)
                .ok_or("window is fullscreen, borderless or window")?;
            return Ok(());
        }
        let on = match to {
            "on" => true,
            "off" => false,
            _ => return Err(format!("{} is on or off", self.word())),
        };
        match self.switch() {
            Some(switch) => switch.set(&mut config.window, on),
            None => config.auto_update = on,
        }
        Ok(())
    }
}

fn on_off(on: bool) -> &'static str {
    if on { "on" } else { "off" }
}

#[derive(Debug, clap::Args)]
pub struct Args {
    #[arg(help = "the setting to read or change; all show without it")]
    pub name: Option<Name>,
    #[arg(
        value_parser = ["on", "off", "light", "dark", "auto", "default", "system", "jetbrains-mono", "fullscreen", "borderless", "window", "open", "folded", "oldest", "newest"],
        help = "on or off (look: light, dark or auto; font: default or system; code-font: jetbrains-mono or system; rail: open or folded; waiting: oldest or newest); without this p99 shows it"
    )]
    pub to: Option<String>,
}

pub fn run(args: &Args, json: bool) -> Result<(), String> {
    let config = match (args.name, &args.to) {
        (Some(name), Some(to)) => {
            let file = config::path();
            let mut config = Config::load_from(&file)?;
            name.set(&mut config, to)?;
            config.save_to(&file)?;
            config
        }
        _ => Config::load()?,
    };
    let shown: Vec<Name> = match args.name {
        Some(name) => vec![name],
        None => Name::ALL.to_vec(),
    };
    if json {
        let whole = args.name == Some(Name::Window);
        let value: serde_json::Map<String, serde_json::Value> = Name::ALL
            .iter()
            .filter(|name| whole || shown.contains(name))
            .map(|name| (name.key().to_owned(), name.value(&config)))
            .collect();
        return crate::wire::print_json(&value);
    }
    for name in &shown {
        println!("{} {}", name.word(), name.shown(&config));
    }
    if let [Name::Window] = shown[..] {
        eprintln!("p99: nothing reads the window setting");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::path::PathBuf;

    use clap::{Args as _, Command, ValueEnum};

    use super::*;

    #[test]
    fn an_old_sketch_setting_loads_and_no_sketch_is_offered_in_settings_or_the_cli() {
        let dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .join("target")
            .join("tmp")
            .join(format!("p99-settings-old-sketch-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let file = dir.join("config.toml");
        fs::write(&file, "[window]\nsounds = false\nsketch = true\n").unwrap();
        Config::load_from(&file).unwrap();

        assert!(Name::from_str("sketch", true).is_err());
        assert!(Name::from_str("sounds", true).is_err());
        let help = Args::augment_args(Command::new("settings"))
            .render_long_help()
            .to_string();
        assert!(!help.to_lowercase().contains("sketch"), "{help}");

        let _ = fs::remove_dir_all(&dir);
    }
}

use serde_json::json;

use crate::home::{Home, config};
use crate::stub::{Reply, Stub};

fn home(name: &str) -> Home {
    let stub = Stub::new(|_| Reply::raw(404, "", b""));
    let text = config(&stub.base);
    Home::with_config(name, stub, &text)
}

fn said(home: &Home, args: &[&str]) -> String {
    let out = home.p99(args);
    out.ok();
    out.stdout.clone()
}

#[test]
fn us_settings_001_each_switch_is_set_read_back_and_kept_under_window() {
    let home = home("us-settings-set");
    assert_eq!(
        said(&home, &["settings", "notifications", "off"]),
        "notifications off\n"
    );
    assert_eq!(
        said(&home, &["settings"]),
        "notifications off\nwindow window\nauto-update off\nlook auto\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );
    let window = &home.toml()["window"];
    assert_eq!(window["notifications"].as_bool(), Some(false));
    assert!(
        home.toml()["spaces"].get("main").is_some(),
        "the spaces stay"
    );

    assert_eq!(
        said(&home, &["settings", "notifications", "on"]),
        "notifications on\n"
    );
    assert!(
        home.toml().get("window").is_none(),
        "the defaults leave no lines: {}",
        home.config()
    );
}

#[test]
fn us_settings_001_auto_update_is_the_switch_p99_update_auto_sets() {
    let home = home("us-settings-auto-update");
    assert_eq!(
        said(&home, &["settings", "auto-update", "on"]),
        "auto-update on\n"
    );
    assert_eq!(home.toml()["auto_update"].as_bool(), Some(true));
    assert_eq!(said(&home, &["update", "--auto"]), "auto-update on\n");
    assert_eq!(
        said(&home, &["settings"]),
        "notifications on\nwindow window\nauto-update on\nlook auto\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );

    assert_eq!(
        said(&home, &["update", "--auto", "off"]),
        "auto-update off\n"
    );
    assert_eq!(
        said(&home, &["settings", "auto-update"]),
        "auto-update off\n"
    );
    said(&home, &["update", "auto", "on"]);
    assert_eq!(
        said(&home, &["settings", "auto-update"]),
        "auto-update on\n"
    );

    assert_eq!(
        said(&home, &["settings", "auto-update", "off"]),
        "auto-update off\n"
    );
    assert_eq!(said(&home, &["update", "--auto"]), "auto-update off\n");
    assert!(
        home.toml().get("auto_update").is_none(),
        "off leaves no line: {}",
        home.config()
    );
    assert!(home.stub.seen().is_empty(), "a switch asked a Worker");
}

#[test]
fn us_settings_001_json_answers_the_switches_asked_for() {
    let home = home("us-settings-json");
    let all = home.p99(&["settings", "--json"]);
    all.ok();
    assert_eq!(
        all.json(),
        json!({"notifications": true, "window": "window", "auto_update": false, "look": "auto", "font": "default", "code_font": "jetbrains-mono", "rail": "open", "waiting": "oldest"})
    );
    let quiet = home.p99(&["settings", "notifications", "off", "--json"]);
    quiet.ok();
    assert_eq!(quiet.json(), json!({"notifications": false}));
    let loud = home.p99(&["settings", "notifications", "on", "--json"]);
    loud.ok();
    assert_eq!(loud.json(), json!({"notifications": true}));
    let auto = home.p99(&["settings", "auto-update", "on", "--json"]);
    auto.ok();
    assert_eq!(auto.json(), json!({"auto_update": true}));
    let update = home.p99(&["update", "--auto", "--json"]);
    update.ok();
    assert_eq!(update.json()["auto_update"], true);
    let all = home.p99(&["settings", "--json"]);
    all.ok();
    assert_eq!(
        all.json(),
        json!({"notifications": true, "window": "window", "auto_update": true, "look": "auto", "font": "default", "code_font": "jetbrains-mono", "rail": "open", "waiting": "oldest"})
    );
}

#[test]
fn us_settings_001_only_the_known_settings_and_their_values_are_taken() {
    let home = home("us-settings-usage");
    let before = home.config();
    home.p99(&["settings", "music"])
        .clap("invalid value 'music'");
    home.p99(&["settings", "notifications", "loud"])
        .clap("invalid value 'loud'");
    home.p99(&["settings", "auto-update", "maybe"])
        .clap("invalid value 'maybe'");
    home.p99(&["settings", "look", "purple"])
        .clap("invalid value 'purple'");
    home.p99(&["settings", "look", "on"])
        .refused("look is light, dark or auto");
    home.p99(&["settings", "notifications", "dark"])
        .refused("notifications is on or off");
    home.p99(&["settings", "window", "huge"])
        .clap("invalid value 'huge'");
    home.p99(&["settings", "window", "on"])
        .refused("window is fullscreen, borderless or window");
    home.p99(&["settings", "look", "fullscreen"])
        .refused("look is light, dark or auto");
    for gone in [
        "mode",
        "controller",
        "licence",
        "license",
        "sketch",
        "sounds",
    ] {
        home.p99(&["settings", gone])
            .clap(&format!("invalid value '{gone}'"));
    }
    home.p99(&["settings", "mode", "borderless"])
        .clap("invalid value 'mode'");
    assert_eq!(home.config(), before, "a refused setting wrote the config");
}

#[test]
fn us_settings_001_an_old_config_with_a_licence_window_mode_and_controller_still_loads() {
    let home = home("us-settings-old-config");
    let old = format!(
        "license = \"P99-KEY\"\n{}\n[window]\nsounds = false\nmode = \"borderless\"\ncontroller = true\nsketch = true\n",
        home.config()
    );
    home.write(&old);
    assert_eq!(
        said(&home, &["settings"]),
        "notifications on\nwindow borderless\nauto-update off\nlook auto\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );
    let json = home.p99(&["settings", "--json"]);
    json.ok();
    assert_eq!(
        json.json(),
        json!({"notifications": true, "window": "borderless", "auto_update": false, "look": "auto", "font": "default", "code_font": "jetbrains-mono", "rail": "open", "waiting": "oldest"})
    );
    assert_eq!(home.config(), old, "reading rewrote the old config");

    assert_eq!(
        said(&home, &["settings", "notifications", "off"]),
        "notifications off\n"
    );
    let kept = home.toml();
    for gone in ["license", "controller", "sketch", "sounds"] {
        assert!(
            !home.config().contains(gone),
            "{gone} is still there: {}",
            home.config()
        );
    }
    assert_eq!(kept["window"]["notifications"].as_bool(), Some(false));
    assert_eq!(kept["window"]["mode"].as_str(), Some("borderless"));
    assert_eq!(kept["default_space"].as_str(), Some("main"));
    assert!(kept["spaces"].get("main").is_some(), "the spaces stay");
    assert_eq!(
        said(&home, &["settings"]),
        "notifications off\nwindow borderless\nauto-update off\nlook auto\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );
}

#[test]
fn us_settings_001_look_is_light_dark_or_auto_and_kept_under_window() {
    let home = home("us-settings-look");
    assert_eq!(said(&home, &["settings", "look"]), "look auto\n");
    assert_eq!(said(&home, &["settings", "look", "dark"]), "look dark\n");
    assert_eq!(home.toml()["window"]["look"].as_str(), Some("dark"));
    let read = home.p99(&["settings", "look", "--json"]);
    read.ok();
    assert_eq!(read.json(), json!({"look": "dark"}));
    assert_eq!(said(&home, &["settings", "look", "light"]), "look light\n");
    assert_eq!(
        said(&home, &["settings"]),
        "notifications on\nwindow window\nauto-update off\nlook light\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );
    assert_eq!(said(&home, &["settings", "look", "auto"]), "look auto\n");
    assert!(
        home.toml().get("window").is_none(),
        "auto leaves no line: {}",
        home.config()
    );
    assert!(home.stub.seen().is_empty(), "a setting asked a Worker");
}

#[test]
fn us_settings_001_the_code_font_is_jetbrains_mono_or_system_apart_from_the_font() {
    let home = home("us-settings-code-font");
    assert_eq!(
        said(&home, &["settings", "code-font"]),
        "code-font jetbrains-mono\n"
    );
    assert_eq!(
        said(&home, &["settings", "code-font", "system"]),
        "code-font system\n"
    );
    assert_eq!(home.toml()["window"]["code_font"].as_str(), Some("system"));
    assert_eq!(said(&home, &["settings", "font"]), "font default\n");
    let read = home.p99(&["settings", "code-font", "--json"]);
    assert_eq!(read.json(), json!({"code_font": "system"}));
    home.p99(&["settings", "code-font", "default"])
        .refused("code-font is jetbrains-mono or system");
    home.p99(&["settings", "font", "jetbrains-mono"])
        .refused("font is default or system");
    assert_eq!(
        said(&home, &["settings", "font", "system"]),
        "font system\n"
    );
    assert_eq!(
        said(&home, &["settings", "code-font", "jetbrains-mono"]),
        "code-font jetbrains-mono\n"
    );
    assert_eq!(said(&home, &["settings", "font"]), "font system\n");
}

#[test]
fn us_settings_001_font_is_default_or_system_and_kept_under_window() {
    let home = home("us-settings-font");
    assert_eq!(said(&home, &["settings", "font"]), "font default\n");
    assert_eq!(
        said(&home, &["settings", "font", "system"]),
        "font system\n"
    );
    assert_eq!(home.toml()["window"]["font"].as_str(), Some("system"));
    let read = home.p99(&["settings", "font", "--json"]);
    read.ok();
    assert_eq!(read.json(), json!({"font": "system"}));
    home.p99(&["settings", "font", "dark"])
        .refused("font is default or system");
    home.p99(&["settings", "font", "Comic"])
        .clap("invalid value 'Comic'");
    assert_eq!(
        said(&home, &["settings", "font", "default"]),
        "font default\n"
    );
    assert!(
        home.toml().get("window").is_none(),
        "default leaves no line: {}",
        home.config()
    );
    assert!(home.stub.seen().is_empty(), "a setting asked a Worker");
}

#[test]
fn us_settings_001_window_is_fullscreen_borderless_or_window_and_kept_under_window() {
    let home = home("us-settings-window");
    assert_eq!(said(&home, &["settings", "window"]), "window window\n");
    assert_eq!(
        said(&home, &["settings", "window", "fullscreen"]),
        "window fullscreen\n"
    );
    assert_eq!(home.toml()["window"]["mode"].as_str(), Some("fullscreen"));
    let set = home.p99(&["settings", "window", "borderless", "--json"]);
    set.ok();
    assert_eq!(
        set.json(),
        json!({"notifications": true, "window": "borderless", "auto_update": false, "look": "auto", "font": "default", "code_font": "jetbrains-mono", "rail": "open", "waiting": "oldest"})
    );
    assert_eq!(home.toml()["window"]["mode"].as_str(), Some("borderless"));
    let read = home.p99(&["settings", "window", "--json"]);
    read.ok();
    assert_eq!(read.json()["window"], "borderless");
    assert_eq!(
        said(&home, &["settings"]),
        "notifications on\nwindow borderless\nauto-update off\nlook auto\nfont default\ncode-font jetbrains-mono\nrail open\nwaiting oldest\n"
    );
    assert_eq!(
        said(&home, &["settings", "window", "window"]),
        "window window\n"
    );
    assert!(
        home.toml().get("window").is_none(),
        "a window, the default, leaves no line: {}",
        home.config()
    );
    assert!(home.stub.seen().is_empty(), "a setting asked a Worker");
}

#[test]
fn us_settings_001_rail_is_open_or_folded_and_kept_under_window() {
    let home = home("us-settings-rail");
    assert_eq!(said(&home, &["settings", "rail"]), "rail open\n");
    assert_eq!(
        said(&home, &["settings", "rail", "folded"]),
        "rail folded\n"
    );
    assert_eq!(home.toml()["window"]["rail"].as_str(), Some("folded"));
    let read = home.p99(&["settings", "rail", "--json"]);
    read.ok();
    assert_eq!(read.json(), json!({"rail": "folded"}));
    home.p99(&["settings", "rail", "on"])
        .refused("rail is open or folded");
    home.p99(&["settings", "rail", "wide"])
        .clap("invalid value 'wide'");
    assert_eq!(said(&home, &["settings", "rail", "open"]), "rail open\n");
    assert!(
        home.toml().get("window").is_none(),
        "open, the default, leaves no line: {}",
        home.config()
    );
    assert!(home.stub.seen().is_empty(), "a setting asked a Worker");
}

#[test]
fn us_settings_001_waiting_is_oldest_or_newest_and_kept_under_window() {
    let home = home("us-settings-waiting");
    assert_eq!(said(&home, &["settings", "waiting"]), "waiting oldest\n");
    assert_eq!(
        said(&home, &["settings", "waiting", "newest"]),
        "waiting newest\n"
    );
    assert_eq!(home.toml()["window"]["waiting"].as_str(), Some("newest"));
    let read = home.p99(&["settings", "waiting", "--json"]);
    read.ok();
    assert_eq!(read.json(), json!({"waiting": "newest"}));
    home.p99(&["settings", "waiting", "on"])
        .refused("waiting is oldest or newest");
    assert_eq!(
        said(&home, &["settings", "waiting", "oldest"]),
        "waiting oldest\n"
    );
    assert!(
        home.toml().get("window").is_none(),
        "oldest, the default, leaves no line: {}",
        home.config()
    );
}

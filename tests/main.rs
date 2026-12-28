#[path = "us_support/desk.rs"]
mod desk;
#[path = "cli/exe.rs"]
mod exe;
#[path = "cli/fake.rs"]
mod fake;
#[path = "cli/home.rs"]
mod home;
#[cfg(unix)]
#[path = "us_support/live.rs"]
mod live;
#[path = "cli/stub.rs"]
mod stub;

#[cfg(unix)]
pub static NAMING: std::sync::Mutex<()> = std::sync::Mutex::new(());

#[path = "busy_buttons.rs"]
mod busy_buttons;
#[path = "card_keys.rs"]
mod card_keys;
#[path = "cli_admin.rs"]
mod cli_admin;
#[path = "cli_delete_tty.rs"]
mod cli_delete_tty;
#[path = "cli_items.rs"]
mod cli_items;
#[path = "cli_key.rs"]
mod cli_key;
#[path = "cli_parity.rs"]
mod cli_parity;
#[path = "cli_secrets.rs"]
mod cli_secrets;
#[path = "cli_services.rs"]
mod cli_services;
#[path = "cli_show.rs"]
mod cli_show;
#[path = "cli_vault.rs"]
mod cli_vault;
#[path = "docs_promises.rs"]
mod docs_promises;
#[path = "docs_spaces.rs"]
mod docs_spaces;
#[path = "fastest_frames.rs"]
mod fastest_frames;
#[cfg(unix)]
#[path = "linux_install.rs"]
mod linux_install;
#[path = "lockfile_hooks.rs"]
mod lockfile_hooks;
#[path = "muted_chromium.rs"]
mod muted_chromium;
#[path = "no_ffmpeg.rs"]
mod no_ffmpeg;
#[path = "push_glue.rs"]
mod push_glue;
#[path = "secret_literals.rs"]
mod secret_literals;
#[path = "skill.rs"]
mod skill;
#[path = "skill_commands.rs"]
mod skill_commands;
#[path = "space_tints_web.rs"]
mod space_tints_web;
#[path = "stories_board.rs"]
mod stories_board;
#[path = "stories_cards.rs"]
mod stories_cards;
#[path = "stories_deploy.rs"]
mod stories_deploy;
#[path = "stories_import.rs"]
mod stories_import;
#[path = "stories_marks.rs"]
mod stories_marks;
#[path = "stories_safety.rs"]
mod stories_safety;
#[path = "stories_setup.rs"]
mod stories_setup;
#[path = "stories_triage.rs"]
mod stories_triage;
#[path = "update.rs"]
mod update;
#[path = "us.rs"]
mod us;
#[path = "versions.rs"]
mod versions;
#[path = "video_frames.rs"]
mod video_frames;
#[cfg(unix)]
#[path = "windows_package.rs"]
mod windows_package;

#[test]
fn every_test_file_is_a_module_of_main() {
    let dir = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests");
    let main = std::fs::read_to_string(dir.join("main.rs")).unwrap();
    let mut missing = Vec::new();
    for entry in std::fs::read_dir(&dir).unwrap() {
        let name = entry.unwrap().file_name().into_string().unwrap();
        if name.ends_with(".rs")
            && name != "main.rs"
            && !main.contains(&format!("#[path = \"{name}\"]"))
        {
            missing.push(name);
        }
    }
    assert!(missing.is_empty(), "tests/main.rs doesn't list {missing:?}");
}

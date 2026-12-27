use serde::Serialize;
use sha2::{Digest, Sha256};

use crate::cli::Global;
use crate::cloudflare::Module;

const VERSION: &str = p99::lane::WEB;

pub const MAIN: &str = "worker.js";
pub const COMPATIBILITY_DATE: &str = "2026-09-15";

const ES: &str = "application/javascript+module";
const TEXT: &str = "text/plain";
const DATA: &str = "application/octet-stream";

macro_rules! worker {
    ($name:literal, $kind:expr) => {
        (
            $name,
            $kind,
            include_bytes!(concat!(env!("CARGO_MANIFEST_DIR"), "/worker/src/", $name)) as &[u8],
        )
    };
}

macro_rules! migration {
    ($name:literal) => {
        (
            $name,
            include_str!(concat!(
                env!("CARGO_MANIFEST_DIR"),
                "/worker/migrations/",
                $name
            )),
        )
    };
}

pub const MODULES: &[(&str, &str, &[u8])] = &[
    worker!("worker.js", ES),
    worker!("kit.js", ES),
    worker!("said.js", ES),
    worker!("bytes.js", ES),
    worker!("shell.js", ES),
    worker!("lanes.js", ES),
    worker!("mail.js", ES),
    worker!("boards.js", ES),
    worker!("order.js", ES),
    worker!("labels.js", ES),
    worker!("hooks.js", ES),
    worker!("github.js", ES),
    worker!("purge.js", ES),
    worker!("mailer.js", ES),
    worker!("deletes.js", ES),
    worker!("digest.js", ES),
    worker!("backup.js", ES),
    worker!("restore.js", ES),
    worker!("links.js", ES),
    worker!("qr.js", ES),
    worker!("mail-logo.js", ES),
    worker!("people.js", ES),
    worker!("tries.js", ES),
    worker!("text.js", ES),
    worker!("standalone.js", ES),
    worker!("mount.js", ES),
    worker!("cards.js", ES),
    worker!("cards-read.js", ES),
    worker!("cards-write.js", ES),
    worker!("one-board.js", ES),
    worker!("snapshot.js", ES),
    worker!("tallies.js", ES),
    worker!("took-part.js", ES),
    worker!("etag.js", ES),
    worker!("limits.js", ES),
    worker!("needs-you.js", ES),
    worker!("turns.js", ES),
    worker!("voice.js", ES),
    worker!("reactions.js", ES),
    worker!("devices.js", ES),
    worker!("notify.js", ES),
    worker!("waiters.js", ES),
    worker!("apns.js", ES),
    worker!("fcm.js", ES),
    worker!("push-links.js", ES),
    worker!("due.js", ES),
    worker!("codes-delete.js", ES),
    worker!("lane-words.js", ES),
    worker!("connector-oauth.js", ES),
    worker!("connector-mcp.js", ES),
    worker!("connector-page.js", ES),
    worker!("connector-list.js", ES),
    worker!("connector-help.js", ES),
    worker!("connector-wire.js", ES),
    worker!("connector-link.js", ES),
    worker!("connector-door.js", ES),
    worker!("connector-spaces.js", ES),
    worker!("connector.js", ES),
    worker!("connector-auth.js", ES),
    worker!("connector-tools.js", ES),
    worker!("shown.js", ES),
    worker!("html.js", ES),
    worker!("markdown.js", ES),
    worker!("roles.js", ES),
    worker!("patch.js", ES),
    worker!("grants.js", ES),
    worker!("spaces.js", ES),
    worker!("space-colours.js", ES),
    worker!("avatars.js", ES),
    worker!("icons.js", ES),
    worker!("usernames.js", ES),
    worker!("profiles.js", ES),
    worker!("profile-store.js", ES),
    worker!("caps.js", ES),
    worker!("link-store.js", ES),
    worker!("link-push.js", ES),
    worker!("link.js", ES),
    worker!("prefs.js", ES),
    worker!("door-id.js", ES),
    worker!("door-codes.js", ES),
    worker!("door-guard.js", ES),
    worker!("door-signins.js", ES),
    worker!("door.js", ES),
    worker!("clock.js", ES),
    worker!("media.js", ES),
    worker!("look.js", ES),
    worker!("agents.js", ES),
    worker!("web/look.json", TEXT),
    worker!("web/panel.js", TEXT),
    worker!("web/board.js", TEXT),
    worker!("web/board-kit.js", TEXT),
    worker!("web/board-frame.js", TEXT),
    worker!("web/avatar.js", TEXT),
    worker!("web/markdown.js", TEXT),
    worker!("web/html.js", TEXT),
    worker!("web/live.js", TEXT),
    worker!("web/tip.js", TEXT),
    worker!("web/shelf.js", TEXT),
    worker!("web/voice.js", TEXT),
    worker!("web/agents.js", TEXT),
    worker!("web/still.js", TEXT),
    worker!("web/p99.css", TEXT),
    worker!("web/app.js", TEXT),
    worker!("web/app.css", TEXT),
    worker!("web/app-first.css", TEXT),
    worker!("web/sheet.js", TEXT),
    worker!("web/front.js", TEXT),
    worker!("web/many.js", TEXT),
    worker!("web/front.css", TEXT),
    worker!("web/connect.js", TEXT),
    worker!("web/connect.css", TEXT),
    worker!("web/art/concrete.webp", DATA),
    worker!("web/art/concrete-2x.webp", DATA),
    worker!("web/art/concrete-dark.webp", DATA),
    worker!("web/art/concrete-dark-2x.webp", DATA),
    worker!("web/art/p99.svg", TEXT),
    worker!("web/art/p99-dark.svg", TEXT),
    worker!("web/art/p99-32.png", DATA),
    worker!("web/art/p99-64.png", DATA),
    worker!("web/art/claude-code-64.png", DATA),
    worker!("web/art/openai-64.png", DATA),
    worker!("web/art/sans.woff2", DATA),
    worker!("web/art/sans-medium.woff2", DATA),
    worker!("web/art/sans-semi.woff2", DATA),
    worker!("web/art/sans-bold.woff2", DATA),
    worker!("web/art/verb.woff2", DATA),
    worker!("web/art/mono.woff2", DATA),
];

pub const MIGRATIONS: &[(&str, &str)] = &[
    migration!("0001_p99.sql"),
    migration!("0002_code_uid.sql"),
    migration!("0003_code_totp.sql"),
    migration!("0004_boards.sql"),
    migration!("0005_labels.sql"),
    migration!("0006_hooks.sql"),
    migration!("0007_github.sql"),
    migration!("0008_mail.sql"),
    migration!("0009_merge.sql"),
    migration!("0010_deletions.sql"),
    migration!("0011_lanes.sql"),
    migration!("0012_people.sql"),
    migration!("0013_app.sql"),
    migration!("0014_backup_cut.sql"),
    migration!("0015_cards.sql"),
    migration!("0016_one_board.sql"),
    migration!("0017_delete_archived.sql"),
    migration!("0018_spaces.sql"),
    migration!("0019_drop_old_columns.sql"),
    migration!("0020_landed_into_done.sql"),
    migration!("0021_drop_landed_lane.sql"),
    migration!("0022_drop_environments.sql"),
    migration!("0023_roles.sql"),
    migration!("0024_lanes_marks_mail.sql"),
    migration!("0025_digest.sql"),
    migration!("0026_people_name.sql"),
    migration!("0027_attachment_pages.sql"),
    migration!("0028_done_marked.sql"),
    migration!("0029_marks_test_and_done.sql"),
    migration!("0030_project_order.sql"),
    migration!("0031_people_prefs.sql"),
    migration!("0032_done_indexes.sql"),
    migration!("0033_lean_reads.sql"),
    migration!("0034_project_activity.sql"),
    migration!("0035_lean_lookups.sql"),
    migration!("0036_board_snapshot.sql"),
    migration!("0037_replies_mentions.sql"),
    migration!("0038_reactions.sql"),
    migration!("0039_due.sql"),
    migration!("0040_due_set.sql"),
    migration!("0041_order_insert_touch.sql"),
    migration!("0042_video_kind.sql"),
    migration!("0043_project_archive.sql"),
    migration!("0044_lean_sync.sql"),
    migration!("0045_find.sql"),
    migration!("0046_asks.sql"),
    migration!("0047_cards_by_project.sql"),
    migration!("0048_devices.sql"),
    migration!("0049_waiting_pins.sql"),
    migration!("0050_waiting_seen.sql"),
    migration!("0051_reports_blocks.sql"),
    migration!("0052_set_up.sql"),
    migration!("0053_events_link.sql"),
    migration!("0054_reaction_agent.sql"),
    migration!("0055_card_people.sql"),
    migration!("0056_connector.sql"),
    migration!("0057_agent_reads.sql"),
    migration!("0058_connector_link.sql"),
    migration!("0059_due_filed.sql"),
    migration!("0060_turns.sql"),
    migration!("0061_icons.sql"),
    migration!("0062_places.sql"),
    migration!("0063_asks_end.sql"),
    migration!("0064_private_notes_gone.sql"),
    migration!("0065_voice.sql"),
    migration!("0066_video_frames.sql"),
];

pub const GATED: &[&str] = &[
    "0004", "0011", "0012", "0013", "0016", "0017", "0018", "0020", "0023", "0024", "0025", "0028",
    "0029", "0033", "0036", "0042", "0047", "0055", "0062", "0064",
];

pub const STORE_MAIN: &str = "door.js";

const DOOR_ONLY: &[&str] = &[
    "door.js",
    "connector-door.js",
    "connector-spaces.js",
    "web/front.js",
    "web/many.js",
    "web/front.css",
    "web/connect.js",
    "web/connect.css",
];

const STORE: &[&str] = &[
    "profile-store.js",
    "agents.js",
    "caps.js",
    "link-store.js",
    "link-push.js",
    "apns.js",
    "fcm.js",
    "clock.js",
    "limits.js",
    "mail.js",
    "lane-words.js",
    "connector-oauth.js",
    "connector-mcp.js",
    "connector-page.js",
    "connector-list.js",
    "connector-help.js",
    "connector-wire.js",
    "kit.js",
    "said.js",
    "bytes.js",
    "shell.js",
    "text.js",
    "tries.js",
    "backup.js",
    "prefs.js",
    "space-colours.js",
    "usernames.js",
    "door-id.js",
    "door-codes.js",
    "door-guard.js",
    "door-signins.js",
    "mount.js",
    "look.js",
    "web/look.json",
    "web/app.css",
    "web/app-first.css",
    "web/sheet.js",
    "web/panel.js",
    "web/board.js",
    "web/board-kit.js",
    "web/board-frame.js",
    "web/avatar.js",
    "web/markdown.js",
    "web/html.js",
    "web/live.js",
    "web/tip.js",
    "web/shelf.js",
    "web/voice.js",
    "web/agents.js",
    "web/still.js",
    "web/p99.css",
];

fn door_only(name: &str) -> bool {
    DOOR_ONLY.contains(&name)
}

pub fn store_modules() -> Vec<Module<'static>> {
    every()
        .filter(|m| door_only(m.name) || STORE.contains(&m.name) || m.name.starts_with("web/art/"))
        .collect()
}

pub fn modules() -> Vec<Module<'static>> {
    every().filter(|m| !door_only(m.name)).collect()
}

fn every() -> impl Iterator<Item = Module<'static>> {
    MODULES.iter().map(|&(name, content_type, bytes)| Module {
        name,
        content_type,
        bytes,
    })
}

#[derive(Debug, Serialize)]
pub struct ModuleInfo {
    pub name: &'static str,
    #[serde(rename = "type")]
    pub kind: &'static str,
    pub bytes: usize,
    pub sha256: String,
}

pub fn stamp() -> String {
    let mut all = Sha256::new();
    for &(name, _, bytes) in MODULES {
        all.update(name.as_bytes());
        all.update(bytes);
    }
    p99::sign::hex(&all.finalize()[..4])
}

pub fn listing() -> Vec<ModuleInfo> {
    modules()
        .into_iter()
        .map(|m| ModuleInfo {
            name: m.name,
            kind: m.content_type,
            bytes: m.bytes.len(),
            sha256: p99::sign::hex(&Sha256::digest(m.bytes)),
        })
        .collect()
}

pub fn run(global: &Global) -> Result<(), String> {
    let modules = listing();
    let migrations: Vec<&str> = MIGRATIONS.iter().map(|m| m.0).collect();
    if global.json {
        return p99::wire::print_json(&serde_json::json!({
            "version": VERSION,
            "main": MAIN,
            "modules": modules,
            "migrations": migrations,
        }));
    }
    println!("P99 {VERSION}: the Worker this build uploads (main module {MAIN})");
    for m in &modules {
        println!(
            "  {:<42} {:>8} bytes  {}  {}",
            m.name, m.bytes, m.sha256, m.kind
        );
    }
    println!("migrations");
    for name in migrations {
        println!("  {name}");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_migration_file_is_bundled_in_order() {
        let dir = concat!(env!("CARGO_MANIFEST_DIR"), "/worker/migrations");
        let mut files: Vec<String> = std::fs::read_dir(dir)
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.ends_with(".sql"))
            .collect();
        files.sort();
        let bundled: Vec<&str> = MIGRATIONS.iter().map(|m| m.0).collect();
        assert_eq!(bundled, files);
    }

    #[test]
    fn every_worker_module_and_what_it_imports_is_bundled() {
        let src = concat!(env!("CARGO_MANIFEST_DIR"), "/worker/src");
        let bundled: Vec<&str> = MODULES.iter().map(|m| m.0).collect();
        let mut wanted: Vec<String> = std::fs::read_dir(src)
            .unwrap()
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .filter(|n| n.ends_with(".js"))
            .collect();
        for (name, _, bytes) in MODULES.iter().filter(|m| m.1 == ES) {
            let text = std::str::from_utf8(bytes).unwrap();
            let dir = name.rsplit_once('/').map_or("", |(d, _)| d);
            for quote in ["from \"./", "import \"./"] {
                for part in text.split(quote).skip(1) {
                    let path = &part[..part.find('"').unwrap()];
                    wanted.push(if dir.is_empty() {
                        path.to_owned()
                    } else {
                        format!("{dir}/{path}")
                    });
                }
            }
        }
        for file in wanted {
            assert!(bundled.contains(&file.as_str()), "{file} isn't bundled");
        }
    }

    #[test]
    fn the_web_serves_the_vendored_marks_as_they_are() {
        let pairs: [(&str, &[u8]); 6] = [
            ("web/art/p99.svg", include_bytes!("../assets/marks/p99.svg")),
            (
                "web/art/p99-dark.svg",
                include_bytes!("../assets/marks/p99-dark.svg"),
            ),
            (
                "web/art/p99-32.png",
                include_bytes!("../assets/marks/icons/p99-32.png"),
            ),
            (
                "web/art/p99-64.png",
                include_bytes!("../assets/marks/icons/p99-64.png"),
            ),
            (
                "web/art/claude-code-64.png",
                include_bytes!("../assets/marks/icons/claude-code-64.png"),
            ),
            (
                "web/art/openai-64.png",
                include_bytes!("../assets/marks/icons/openai-64.png"),
            ),
        ];
        for (name, master) in pairs {
            let served = MODULES.iter().find(|(module, ..)| *module == name);
            assert_eq!(served.map(|(.., bytes)| *bytes), Some(master), "{name}");
        }
    }

    #[test]
    fn every_texture_tile_uploads_as_bytes_and_nothing_else_does() {
        for (name, kind, bytes) in MODULES {
            let picture =
                name.ends_with(".webp") || name.ends_with(".png") || name.ends_with(".woff2");
            assert_eq!(*kind == DATA, picture, "{name}");
            if name.ends_with(".webp") {
                assert!(
                    bytes.starts_with(b"RIFF") && &bytes[8..12] == b"WEBP",
                    "{name}"
                );
            }
            if name.ends_with(".png") {
                assert!(bytes.starts_with(b"\x89PNG\r\n\x1a\n"), "{name}");
            }
            if name.ends_with(".woff2") {
                assert!(bytes.starts_with(b"wOF2"), "{name}");
            }
            assert!(!name.ends_with(".wav"), "{name}: P99 has no sounds");
        }
        for base in ["concrete", "concrete-dark"] {
            for tail in [".webp", "-2x.webp"] {
                let name = format!("web/art/{base}{tail}");
                assert!(MODULES.iter().any(|m| m.0 == name), "{name} isn't bundled");
            }
        }
        assert!(!MODULES.iter().any(|m| m.0.contains("owner")));
    }

    #[test]
    fn the_store_uploads_the_caps_and_the_link_routes() {
        let store: Vec<&str> = store_modules().iter().map(|m| m.name).collect();
        for name in [
            "caps.js",
            "link-store.js",
            "link-push.js",
            "apns.js",
            "fcm.js",
        ] {
            assert!(store.contains(&name), "{name} isn't in the store's upload");
        }
        for name in [
            "connector.js",
            "connector-auth.js",
            "connector-tools.js",
            "connector-link.js",
        ] {
            assert!(!store.contains(&name), "{name} rides on the shared board");
        }
        assert!(!store.contains(&"link.js"));
        assert!(!store.contains(&"notify.js"));
        assert!(!store.contains(&"devices.js"));
        let spaces: Vec<&str> = modules().iter().map(|m| m.name).collect();
        for name in ["caps.js", "link.js"] {
            assert!(spaces.contains(&name), "{name} isn't in a space's upload");
        }
        for (name, _, bytes) in MODULES
            .iter()
            .filter(|m| STORE.contains(&m.0) && m.0.ends_with(".js") && !m.0.starts_with("web/"))
        {
            for part in std::str::from_utf8(bytes)
                .unwrap()
                .split("from \"./")
                .skip(1)
            {
                let path = &part[..part.find('"').unwrap()];
                assert!(
                    store.contains(&path),
                    "{name} imports {path}, which the store never uploads"
                );
            }
        }
    }

    #[test]
    fn the_door_uploads_what_it_imports_and_the_spaces_never_carry_it() {
        let store: Vec<&str> = store_modules().iter().map(|m| m.name).collect();
        assert!(store.contains(&STORE_MAIN));
        let door = MODULES.iter().find(|m| m.0 == STORE_MAIN).unwrap();
        for part in std::str::from_utf8(door.2)
            .unwrap()
            .split("from \"./")
            .skip(1)
        {
            let path = &part[..part.find('"').unwrap()];
            assert!(store.contains(&path), "{path} isn't in the door's upload");
        }
        let spaces: Vec<&str> = modules().iter().map(|m| m.name).collect();
        for name in [
            "door.js",
            "connector-door.js",
            "connector-spaces.js",
            "web/front.js",
            "web/many.js",
            "web/connect.js",
            "web/connect.css",
        ] {
            assert!(store.contains(&name), "{name}");
            assert!(!spaces.contains(&name), "{name} rides on every space");
        }
        assert!(spaces.contains(&MAIN) && spaces.contains(&"web/sheet.js"));
    }

    #[test]
    fn the_listing_covers_every_module_the_space_uploads() {
        let listed = listing();
        let uploaded = modules();
        assert_eq!(listed.len(), uploaded.len());
        for (info, m) in listed.iter().zip(&uploaded) {
            assert_eq!(info.name, m.name);
            assert_eq!(info.bytes, m.bytes.len());
            assert_eq!(info.sha256.len(), 64);
        }
        assert!(listed.iter().any(|m| m.name == MAIN));
        assert!(!listed.iter().any(|m| m.name == STORE_MAIN));
    }

    #[test]
    fn the_upload_runs_under_the_date_the_tests_run_under() {
        let wrangler = include_str!(concat!(env!("CARGO_MANIFEST_DIR"), "/worker/wrangler.toml"));
        let line = format!("compatibility_date = \"{COMPATIBILITY_DATE}\"");
        assert!(wrangler.lines().any(|l| l.trim() == line));
    }
}

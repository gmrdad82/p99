use crate::engine::Sink;

fn opened(space: &str, key: &str, token: Option<&str>) -> String {
    let mut line = serde_json::json!({ "event": "open-card", "space": space, "key": key });
    if let Some(token) = token.filter(|token| !token.is_empty()) {
        line["token"] = token.into();
    }
    line.to_string()
}

fn link(space: &str, key: &str) -> String {
    format!("p99://card/{space}/{key}")
}

#[cfg(any(target_os = "linux", target_os = "macos", windows))]
mod desktop {
    use std::path::PathBuf;
    use std::sync::OnceLock;

    use pito_notify::{App, Click, Notice, Notifier};

    use super::{Sink, link, opened};

    pub const NAME: &str = "P99";
    pub const DESKTOP_ID: &str = "p99";
    pub const WINDOWS_ID: &str = "com.pitomd.p99";

    pub fn app() -> App {
        let app = App::new(NAME, DESKTOP_ID)
            .windows_id(WINDOWS_ID)
            .updates("{n} updates");
        match icon() {
            Some(path) => app.icon(path),
            None => app,
        }
    }

    fn icon() -> Option<PathBuf> {
        if !cfg!(target_os = "linux") {
            return None;
        }
        let data = std::env::var_os("XDG_DATA_HOME")
            .filter(|dir| !dir.is_empty())
            .map(PathBuf::from)
            .or_else(|| {
                std::env::var_os("HOME").map(|home| PathBuf::from(home).join(".local/share"))
            })?;
        let path = data.join("icons/hicolor/256x256/apps/p99.png");
        path.is_file().then_some(path)
    }

    pub fn notice(space: &str, key: &str, title: &str, body: &str, sink: Option<Sink>) -> Notice {
        let notice = Notice::new(title).body(body);
        if space.is_empty() || key.is_empty() {
            return notice;
        }
        let notice = notice.key(key_of(space, key));
        let Some(sink) = sink else {
            return notice.on_click(Click::open(link(space, key)));
        };
        let (space, key) = (space.to_owned(), key.to_owned());
        notice.on_click(Click::run_with(move |token| {
            sink(opened(&space, &key, token.as_deref()))
        }))
    }

    pub fn key_of(space: &str, key: &str) -> String {
        format!("{space}/{key}")
    }

    pub struct Notices {
        sink: Option<Sink>,
        notifier: OnceLock<Notifier>,
    }

    impl Notices {
        pub fn new(sink: Option<Sink>) -> Notices {
            Notices {
                sink,
                notifier: OnceLock::new(),
            }
        }

        pub fn send(&self, space: &str, key: &str, title: &str, body: &str) {
            let notifier = self.notifier.get_or_init(|| Notifier::new(app()));
            notifier.send(notice(space, key, title, body, self.sink.clone()));
        }

        pub fn close(&self, space: &str, key: &str) {
            if let Some(notifier) = self.notifier.get() {
                notifier.close(&key_of(space, key));
            }
        }
    }
}

#[cfg(not(any(target_os = "linux", target_os = "macos", windows)))]
mod desktop {
    use super::Sink;

    pub struct Notices;

    impl Notices {
        pub fn new(_sink: Option<Sink>) -> Notices {
            Notices
        }

        pub fn send(&self, _space: &str, _key: &str, _title: &str, _body: &str) {}

        pub fn close(&self, _space: &str, _key: &str) {}
    }
}

pub use desktop::Notices;

#[cfg(test)]
mod tests {
    use std::sync::{Arc, Mutex};

    use super::Sink;

    #[test]
    fn a_click_opens_the_card_it_names() {
        let line: serde_json::Value =
            serde_json::from_str(&super::opened("acme", "BUG-1", None)).unwrap();
        assert_eq!(line["event"], "open-card");
        assert_eq!(
            (line["space"].as_str(), line["key"].as_str()),
            (Some("acme"), Some("BUG-1"))
        );
        assert!(line.get("token").is_none());
        assert_eq!(super::link("acme", "BUG-1"), "p99://card/acme/BUG-1");
    }

    #[cfg(any(target_os = "linux", target_os = "macos", windows))]
    mod desktop {
        use pito_notify::{Click, Urgency};

        use super::super::desktop::{DESKTOP_ID, NAME, WINDOWS_ID, app, notice};
        use super::*;

        fn heard() -> (Sink, Arc<Mutex<Vec<String>>>) {
            let lines = Arc::new(Mutex::new(Vec::new()));
            let kept = Arc::clone(&lines);
            let sink: Sink = Arc::new(move |line| kept.lock().unwrap().push(line));
            (sink, lines)
        }

        #[test]
        fn the_app_is_p99_under_its_desktop_entry_bundle_and_toast_ids() {
            let app = app();
            assert_eq!(
                (
                    app.name.as_str(),
                    app.desktop_id.as_str(),
                    app.windows_id.as_str()
                ),
                (NAME, DESKTOP_ID, WINDOWS_ID)
            );
            assert_eq!(app.updates, "{n} updates");
        }

        #[test]
        fn a_card_notice_is_one_per_card_and_its_click_focuses_the_window_on_it() {
            let (sink, lines) = heard();
            let made = notice(
                "acme",
                "BUG-1",
                "Ada moved a card",
                "Login fails",
                Some(sink),
            );
            assert_eq!(made.key.as_deref(), Some("acme/BUG-1"));
            assert_eq!(made.urgency, Urgency::Normal);
            assert_eq!(
                (made.summary.as_str(), made.body.as_str()),
                ("Ada moved a card", "Login fails")
            );
            let Click::Run(click) = made.click else {
                panic!("a card notice in the window runs its click in the window");
            };
            click(Some("token-1".into()));
            click(None);
            let lines: Vec<serde_json::Value> = lines
                .lock()
                .unwrap()
                .iter()
                .map(|line| serde_json::from_str(line).unwrap())
                .collect();
            assert_eq!(lines.len(), 2);
            assert_eq!(lines[0]["event"], "open-card");
            assert_eq!(
                (lines[0]["space"].as_str(), lines[0]["key"].as_str()),
                (Some("acme"), Some("BUG-1"))
            );
            assert_eq!(lines[0]["token"], "token-1");
            assert!(lines[1].get("token").is_none());
        }

        #[test]
        fn without_a_window_the_click_opens_the_cards_link() {
            let made = notice("acme", "BUG-1", "Ada moved a card", "", None);
            assert!(matches!(made.click, Click::Open(ref link) if link == "p99://card/acme/BUG-1"));
        }

        #[test]
        fn a_notice_naming_no_card_has_no_key_and_no_click() {
            let (sink, _) = heard();
            let made = notice("", "", "P99 synced", "", Some(sink));
            assert!(made.key.is_none());
            assert!(matches!(made.click, Click::Nothing));
        }

        #[test]
        fn the_packages_carry_the_ids_the_notices_post_under() {
            let package = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../package");
            let entry =
                std::fs::read_to_string(package.join(format!("linux/{DESKTOP_ID}.desktop")))
                    .unwrap();
            assert!(entry.contains("MimeType=x-scheme-handler/p99;"));
            assert!(entry.contains(" %u"));
            assert!(entry.contains(&format!("Icon={DESKTOP_ID}\n")));
            let linux = std::fs::read_to_string(package.join("linux/package")).unwrap();
            assert!(linux.contains("for size in 16 22 24 32 48 64 128 256 512; do"));
            assert!(linux.contains("share/icons/hicolor/${size}x$size/apps/p99.png"));
            let plist = std::fs::read_to_string(package.join("macos/Info.plist")).unwrap();
            assert!(plist.contains(&format!(
                "<key>CFBundleIdentifier</key><string>{WINDOWS_ID}</string>"
            )));
            assert!(plist.contains("<key>CFBundleIconFile</key><string>P99</string>"));
            assert!(
                plist.contains("<key>CFBundleURLSchemes</key><array><string>p99</string></array>")
            );
            let setup = std::fs::read_to_string(package.join("windows/setup.nsi")).unwrap();
            assert!(setup.contains(&format!("!define AUMID \"{WINDOWS_ID}\"\n")));
            assert!(setup.contains("!define SCHEME \"Software\\Classes\\p99\"\n"));
            assert!(setup.contains("\"URL Protocol\""));
            assert!(setup.contains("RequestExecutionLevel user"));
        }
    }
}

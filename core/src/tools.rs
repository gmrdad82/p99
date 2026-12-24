use std::ffi::{OsStr, OsString};
use std::path::Path;

pub const CLAUDE_SKILL: &str = ".claude/skills/p99";
pub const SHARED_SKILL: &str = ".agents/skills/p99";

#[derive(Debug, PartialEq, Eq)]
pub struct Tool {
    pub name: &'static str,
    pub via: Option<&'static str>,
    pub skill: &'static str,
    program: Option<&'static str>,
    folder: Option<&'static str>,
    marks: &'static [&'static str],
}

pub const TOOLS: [Tool; 5] = [
    Tool {
        name: "Claude Code",
        via: Some("claude-code"),
        skill: CLAUDE_SKILL,
        program: Some("claude"),
        folder: Some("CLAUDE_CONFIG_DIR"),
        marks: &[".claude.json", ".claude/projects"],
    },
    Tool {
        name: "Codex",
        via: Some("codex"),
        skill: SHARED_SKILL,
        program: Some("codex"),
        folder: Some("CODEX_HOME"),
        marks: &[".codex"],
    },
    Tool {
        name: "Pi",
        via: None,
        skill: SHARED_SKILL,
        program: None,
        folder: None,
        marks: &[".pi/agent"],
    },
    Tool {
        name: "OpenCode",
        via: None,
        skill: SHARED_SKILL,
        program: Some("opencode"),
        folder: None,
        marks: &[".config/opencode"],
    },
    Tool {
        name: "Gemini CLI",
        via: None,
        skill: SHARED_SKILL,
        program: Some("gemini"),
        folder: None,
        marks: &[".gemini/settings.json"],
    },
];

fn runs(search: &OsStr, program: &str) -> bool {
    std::env::split_paths(search)
        .filter(|dir| dir.is_absolute())
        .any(|dir| {
            ["", ".exe", ".cmd"]
                .iter()
                .any(|end| dir.join(format!("{program}{end}")).is_file())
        })
}

pub fn found(
    home: &Path,
    search: &OsStr,
    env: impl Fn(&str) -> Option<OsString>,
) -> Vec<&'static Tool> {
    TOOLS
        .iter()
        .filter(|tool| {
            tool.marks.iter().any(|mark| home.join(mark).exists())
                || tool
                    .folder
                    .and_then(&env)
                    .is_some_and(|dir| Path::new(&dir).is_dir())
                || tool.program.is_some_and(|program| runs(search, program))
        })
        .collect()
}

pub fn here(home: &Path, search: &OsStr) -> Vec<&'static Tool> {
    let near = home.join(".local/bin");
    let all = std::env::join_paths(std::env::split_paths(search).chain([near]));
    found(home, &all.unwrap_or_default(), crate::paths::var)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn each_agent_is_found_by_its_own_folder_or_program_and_never_by_the_skill_p99_wrote() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("tools-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let bin = root.join("bin");
        std::fs::create_dir_all(&bin).unwrap();
        std::fs::create_dir_all(root.join(CLAUDE_SKILL)).unwrap();
        std::fs::create_dir_all(root.join(SHARED_SKILL)).unwrap();
        let names = |search: &OsStr, home: Option<&Path>| -> Vec<&'static str> {
            found(&root, search, |name| {
                (name == "CODEX_HOME").then(|| home.map(OsString::from))?
            })
            .iter()
            .map(|tool| tool.name)
            .collect()
        };
        let nowhere = OsStr::new("");
        assert!(names(nowhere, None).is_empty());
        assert_eq!(names(nowhere, Some(&bin)), ["Codex"]);
        std::fs::create_dir_all(root.join(".codex")).unwrap();
        std::fs::write(bin.join("claude"), "").unwrap();
        std::fs::write(bin.join("gemini"), "").unwrap();
        assert_eq!(names(nowhere, None), ["Codex"]);
        assert_eq!(
            names(bin.as_os_str(), None),
            ["Claude Code", "Codex", "Gemini CLI"]
        );
        for via in TOOLS.iter().filter_map(|tool| tool.via) {
            assert!(["Claude", "Codex"].contains(&crate::agents::known(Some(via)).name));
        }
        std::fs::remove_dir_all(&root).unwrap();
    }
}

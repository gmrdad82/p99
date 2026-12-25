use std::fs;
use std::path::{Path, PathBuf};

use crate::client::{Client, segment};
use crate::local::private_dir;
use crate::paths::{Kind, base, write_private};

pub const ICON: &str = "-icon-";

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Face {
    pub bytes: Vec<u8>,
    pub path: PathBuf,
    pub fetched: bool,
}

pub struct Faces {
    root: PathBuf,
}

pub fn version(avatar: &str) -> Option<&str> {
    let (_, query) = avatar.split_once('?')?;
    query
        .split('&')
        .find_map(|pair| pair.strip_prefix("v="))
        .filter(|v| segment(v).is_ok())
}

pub fn icon(address: &str) -> Option<(String, String)> {
    let version = version(address)?;
    let of = address.split_once('?')?.0.rsplit('/').next()?;
    segment(of).ok()?;
    Some((format!("{ICON}{of}"), version.to_owned()))
}

fn parts(space: &str, username: &str, version: &str) -> Result<(), String> {
    for part in [space, username, version] {
        segment(part)?;
    }
    Ok(())
}

impl Faces {
    pub fn here() -> Faces {
        Faces {
            root: base(Kind::Cache).join("p99").join("faces"),
        }
    }

    fn folder(&self, space: &str, username: &str) -> PathBuf {
        self.root.join(space).join(username)
    }

    pub fn kept(&self, space: &str, username: &str, version: &str) -> Option<Face> {
        parts(space, username, version).ok()?;
        self.kept_at(space, username, version)
    }

    fn kept_at(&self, space: &str, username: &str, version: &str) -> Option<Face> {
        let path = self.folder(space, username).join(version);
        let bytes = healed(&path)?;
        Some(Face {
            bytes,
            path,
            fetched: false,
        })
    }

    pub fn shown(&self, space: &str, username: &str, version: &str) -> Option<Face> {
        self.kept(space, username, version)
            .or_else(|| self.kept_any(username, version))
    }

    pub fn at(root: PathBuf) -> Faces {
        Faces { root }
    }

    pub fn kept_any(&self, username: &str, version: &str) -> Option<Face> {
        parts("any", username, version).ok()?;
        let mut spaces: Vec<PathBuf> = fs::read_dir(&self.root)
            .ok()?
            .flatten()
            .map(|entry| entry.path())
            .collect();
        spaces.sort();
        spaces.into_iter().find_map(|space| {
            let path = space.join(username).join(version);
            let bytes = healed(&path)?;
            Some(Face {
                bytes,
                path,
                fetched: false,
            })
        })
    }

    pub fn keep(
        &self,
        space: &str,
        username: &str,
        version: &str,
        bytes: &[u8],
    ) -> Result<Face, String> {
        parts(space, username, version)?;
        if crate::profile::picture_type(bytes).is_none() {
            return Err(format!(
                "the picture of {username} isn't a PNG, JPEG or WebP image"
            ));
        }
        let bytes = crate::picture::shown(bytes.to_vec())?;
        let folder = self.folder(space, username);
        private_dir(&folder)?;
        let path = folder.join(version);
        write_private(&path, &bytes)?;
        forget_others(&folder, version);
        Ok(Face {
            bytes,
            path,
            fetched: true,
        })
    }

    pub fn get(
        &self,
        client: &Client,
        space: &str,
        username: &str,
        version: &str,
    ) -> Result<Face, String> {
        parts(space, username, version)?;
        if let Some(face) = self.kept_at(space, username, version) {
            return Ok(face);
        }
        if let Some(face) = self.kept_any(username, version) {
            return self.keep(space, username, version, &face.bytes);
        }
        let bytes = crate::profile::picture(client, username)?;
        self.keep(space, username, version, &bytes)
    }
}

fn healed(path: &Path) -> Option<Vec<u8>> {
    let bytes = fs::read(path).ok()?;
    if !crate::picture::is_webp(&bytes) {
        return Some(bytes);
    }
    let png = crate::picture::webp_to_png(&bytes).ok()?;
    let _ = write_private(path, &png);
    Some(png)
}

fn forget_others(folder: &Path, version: &str) {
    let Ok(entries) = fs::read_dir(folder) else {
        return;
    };
    for entry in entries.flatten() {
        if entry.file_name() != version {
            let _ = fs::remove_file(entry.path());
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_version_is_read_from_the_avatar_address_and_nothing_odd_passes() {
        assert_eq!(
            version("/_p99/api/avatars/ada.lovelace?v=ab12cd34"),
            Some("ab12cd34")
        );
        assert_eq!(version("/_p99/api/avatars/ada?x=1&v=9f"), Some("9f"));
        assert_eq!(version("/_p99/api/avatars/ada"), None);
        assert_eq!(version("/_p99/api/avatars/ada?v=a/b"), None);
        assert_eq!(version("/_p99/api/avatars/ada?v=a%2Fb"), None);
        assert_eq!(version("/_p99/api/avatars/ada?v=.."), None);
        assert!(parts("acme", "..", "v1").is_err());
        assert!(parts("acme", "ada/grace", "v1").is_err());
        assert!(parts("acme", "ada.lovelace", "v1").is_ok());
    }

    #[test]
    fn an_icon_is_kept_under_a_name_no_person_can_have() {
        assert_eq!(
            icon("/_p99/api/icons/12?v=ab12"),
            Some(("-icon-12".to_owned(), "ab12".to_owned()))
        );
        assert_eq!(
            icon("/_p99/api/icons/space?v=9f"),
            Some(("-icon-space".to_owned(), "9f".to_owned()))
        );
        assert_eq!(icon("/_p99/api/icons/space"), None);
        assert_eq!(icon("/_p99/api/icons/..?v=9f"), None);
    }

    #[test]
    fn a_kept_face_is_found_from_any_space_and_a_non_picture_is_not_kept() {
        let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("faces-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        let faces = Faces::at(root.clone());
        let png = b"\x89PNG\r\n\x1a\n....";
        assert!(faces.kept_any("ada", "v1").is_none());
        faces.keep("lab", "ada", "v1", png).unwrap();
        assert_eq!(faces.kept_any("ada", "v1").unwrap().bytes, png);
        assert!(faces.kept("acme", "ada", "v1").is_none());
        assert_eq!(faces.shown("acme", "ada", "v1").unwrap().bytes, png);
        assert!(faces.shown("acme", "ada", "v9").is_none());
        assert!(faces.kept_any("ada", "v2").is_none());
        assert!(faces.keep("lab", "ada", "v3", b"GIF89a").is_err());
        let kept = faces
            .keep("lab", "grace", "w1", &crate::picture::tiny_webp(6, 6))
            .unwrap();
        assert!(kept.bytes.starts_with(b"\x89PNG"));
        assert!(fs::read(&kept.path).unwrap().starts_with(b"\x89PNG"));
        let old = root.join("acme").join("grace").join("w2");
        fs::create_dir_all(old.parent().unwrap()).unwrap();
        let fixture = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/face.webp");
        fs::write(&old, fs::read(fixture).unwrap()).unwrap();
        let healed = faces.kept("acme", "grace", "w2").unwrap();
        assert!(healed.bytes.starts_with(b"\x89PNG"));
        assert!(fs::read(&old).unwrap().starts_with(b"\x89PNG"));
        fs::write(&old, crate::picture::tiny_webp(3, 3)).unwrap();
        assert!(
            faces
                .kept_any("grace", "w2")
                .unwrap()
                .bytes
                .starts_with(b"\x89PNG")
        );
        let _ = fs::remove_dir_all(&root);
    }
}

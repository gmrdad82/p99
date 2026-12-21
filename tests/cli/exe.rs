#![allow(dead_code)]

use std::path::PathBuf;

pub fn p99() -> PathBuf {
    PathBuf::from(env!("CARGO_BIN_EXE_p99"))
}

pub fn tmp_root() -> PathBuf {
    PathBuf::from(env!("CARGO_TARGET_TMPDIR"))
}

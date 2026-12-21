use std::collections::HashSet;
use std::fs::{File, TryLockError};
use std::path::{Path, PathBuf};
use std::sync::{Condvar, Mutex, MutexGuard};

pub const ALONE: bool = cfg!(any(target_os = "android", target_os = "ios"));

static HELD: Mutex<Option<HashSet<PathBuf>>> = Mutex::new(None);
static FREED: Condvar = Condvar::new();

fn held() -> MutexGuard<'static, Option<HashSet<PathBuf>>> {
    HELD.lock().unwrap_or_else(|poisoned| poisoned.into_inner())
}

pub struct Held {
    _file: File,
    path: Option<PathBuf>,
}

impl Drop for Held {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            held().get_or_insert_with(HashSet::new).remove(&path);
            FREED.notify_all();
        }
    }
}

fn in_process(path: &Path, wait: bool) -> Option<PathBuf> {
    let mut set = held();
    loop {
        let paths = set.get_or_insert_with(HashSet::new);
        if paths.insert(path.to_path_buf()) {
            return Some(path.to_path_buf());
        }
        if !wait {
            return None;
        }
        set = FREED
            .wait(set)
            .unwrap_or_else(|poisoned| poisoned.into_inner());
    }
}

pub fn hold(file: File, path: &Path) -> Result<Held, String> {
    if ALONE {
        let path = in_process(path, true);
        let _ = file.try_lock();
        return Ok(Held { _file: file, path });
    }
    file.lock()
        .map_err(|e| format!("{}: {e}", path.display()))?;
    Ok(Held {
        _file: file,
        path: None,
    })
}

pub fn try_hold(file: File, path: &Path) -> Result<Option<Held>, String> {
    if ALONE {
        let Some(path) = in_process(path, false) else {
            return Ok(None);
        };
        let _ = file.try_lock();
        return Ok(Some(Held {
            _file: file,
            path: Some(path),
        }));
    }
    match file.try_lock() {
        Ok(()) => Ok(Some(Held {
            _file: file,
            path: None,
        })),
        Err(TryLockError::WouldBlock) => Ok(None),
        Err(TryLockError::Error(e)) => Err(format!("{}: {e}", path.display())),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_in_process_lock_lets_one_holder_in_and_frees_on_drop() {
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tmp/filelock-test.lock");
        let first = in_process(&path, false);
        assert!(first.is_some());
        assert!(in_process(&path, false).is_none());
        let other = std::thread::spawn({
            let path = path.clone();
            move || in_process(&path, true).is_some()
        });
        held().get_or_insert_with(HashSet::new).remove(&path);
        FREED.notify_all();
        assert!(other.join().unwrap());
        held().get_or_insert_with(HashSet::new).remove(&path);
    }
}

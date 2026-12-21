#![cfg(unix)]
#![allow(dead_code)]

use std::ffi::CStr;
use std::fs::{File, OpenOptions};
use std::io::{Read, Write};
use std::os::fd::FromRawFd;
use std::os::raw::{c_char, c_int};
use std::os::unix::fs::OpenOptionsExt;
use std::process::Stdio;
use std::sync::mpsc;
use std::time::Duration;

use crate::home::{Home, Out};

unsafe extern "C" {
    fn posix_openpt(flags: c_int) -> c_int;
    fn grantpt(fd: c_int) -> c_int;
    fn unlockpt(fd: c_int) -> c_int;
    fn ptsname(fd: c_int) -> *mut c_char;
    fn fcntl(fd: c_int, cmd: c_int, ...) -> c_int;
}

const O_RDWR: c_int = 2;
#[cfg(target_os = "macos")]
const O_NOCTTY: c_int = 0x20000;
#[cfg(target_os = "linux")]
const O_NOCTTY: c_int = 0o400;
#[cfg(target_os = "linux")]
const O_CLOEXEC: c_int = 0o2000000;
#[cfg(target_os = "macos")]
const O_CLOEXEC: c_int = 0;
const F_SETFD: c_int = 2;
const FD_CLOEXEC: c_int = 1;

pub fn pty() -> (File, File) {
    let _held = crate::NAMING.lock().unwrap();
    let fd = unsafe { posix_openpt(O_RDWR | O_NOCTTY | O_CLOEXEC) };
    assert!(fd >= 0, "{}", std::io::Error::last_os_error());
    let master = unsafe { File::from_raw_fd(fd) };
    assert_eq!(unsafe { fcntl(fd, F_SETFD, FD_CLOEXEC) }, 0);
    assert_eq!(unsafe { grantpt(fd) }, 0);
    assert_eq!(unsafe { unlockpt(fd) }, 0);
    let name = unsafe { ptsname(fd) };
    assert!(!name.is_null());
    let name = unsafe { CStr::from_ptr(name) }.to_str().unwrap().to_owned();
    let slave = OpenOptions::new()
        .read(true)
        .write(true)
        .custom_flags(O_NOCTTY)
        .open(name)
        .unwrap();
    (master, slave)
}

pub fn at_terminal(h: &Home, args: &[&str], typed: &[u8]) -> Out {
    let (mut master, slave) = pty();
    master.write_all(typed).unwrap();
    let mut cmd = h.command(args, &[]);
    cmd.stdin(Stdio::from(slave))
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    let mut child = cmd.spawn().unwrap();
    drop(cmd);
    let (done, finished) = mpsc::channel();
    let pipe = |mut from: Box<dyn Read + Send>, done: mpsc::Sender<()>| {
        std::thread::spawn(move || {
            let mut text = String::new();
            let _ = from.read_to_string(&mut text);
            let _ = done.send(());
            text
        })
    };
    let out = pipe(Box::new(child.stdout.take().unwrap()), done.clone());
    let err = pipe(Box::new(child.stderr.take().unwrap()), done);
    let late = (0..2).any(|_| finished.recv_timeout(Duration::from_secs(60)).is_err());
    if late {
        let _ = child.kill();
    }
    let status = child.wait().unwrap();
    drop(master);
    let (stdout, stderr) = (out.join().unwrap(), err.join().unwrap());
    assert!(!late, "p99 {args:?} never finished\n{stdout}{stderr}");
    Out {
        code: status.code(),
        stdout,
        stderr,
    }
}

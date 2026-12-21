use std::ffi::{CStr, CString, c_char, c_void};

use crate::service::AGENT_PLIST as PLIST;

type Id = *mut c_void;
type Sel = *const c_void;

#[link(name = "objc")]
unsafe extern "C" {
    fn objc_getClass(name: *const c_char) -> Id;
    fn sel_registerName(name: *const c_char) -> Sel;
    fn objc_msgSend();
}

#[link(name = "Foundation", kind = "framework")]
unsafe extern "C" {}

#[link(name = "ServiceManagement", kind = "framework")]
unsafe extern "C" {}

fn sel(name: &str) -> Sel {
    let name = CString::new(name).unwrap_or_default();
    unsafe { sel_registerName(name.as_ptr()) }
}

fn class(name: &str) -> Id {
    let name = CString::new(name).unwrap_or_default();
    unsafe { objc_getClass(name.as_ptr()) }
}

unsafe fn send0<R>(obj: Id, op: &str) -> R {
    let f: unsafe extern "C" fn(Id, Sel) -> R =
        unsafe { std::mem::transmute(objc_msgSend as unsafe extern "C" fn()) };
    unsafe { f(obj, sel(op)) }
}

unsafe fn send1<A, R>(obj: Id, op: &str, arg: A) -> R {
    let f: unsafe extern "C" fn(Id, Sel, A) -> R =
        unsafe { std::mem::transmute(objc_msgSend as unsafe extern "C" fn()) };
    unsafe { f(obj, sel(op), arg) }
}

fn ns(text: &str) -> Id {
    let text = CString::new(text).unwrap_or_default();
    unsafe { send1(class("NSString"), "stringWithUTF8String:", text.as_ptr()) }
}

fn said(error: Id) -> String {
    if error.is_null() {
        return "no reason given".to_owned();
    }
    unsafe {
        let text: Id = send0(error, "localizedDescription");
        let utf8: *const c_char = send0(text, "UTF8String");
        if utf8.is_null() {
            return "no reason given".to_owned();
        }
        CStr::from_ptr(utf8).to_string_lossy().into_owned()
    }
}

#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum State {
    NotRegistered,
    Enabled,
    NeedsApproval,
    NotFound,
}

pub struct Agent(Id);

impl Agent {
    pub fn new() -> Result<Agent, String> {
        let manager = class("SMAppService");
        if manager.is_null() {
            return Err("this macOS has no SMAppService".to_owned());
        }
        let agent: Id = unsafe { send1(manager, "agentServiceWithPlistName:", ns(PLIST)) };
        if agent.is_null() {
            return Err(format!("SMAppService has no agent for {PLIST}"));
        }
        Ok(Agent(agent))
    }

    pub fn state(&self) -> State {
        match unsafe { send0::<isize>(self.0, "status") } {
            1 => State::Enabled,
            2 => State::NeedsApproval,
            3 => State::NotFound,
            _ => State::NotRegistered,
        }
    }

    fn call(&self, op: &str) -> Result<(), String> {
        let mut error: Id = std::ptr::null_mut();
        let done: i8 = unsafe { send1(self.0, op, &mut error as *mut Id) };
        if done != 0 { Ok(()) } else { Err(said(error)) }
    }

    pub fn register(&self) -> Result<(), String> {
        self.call("registerAndReturnError:")
    }

    pub fn unregister(&self) -> Result<(), String> {
        self.call("unregisterAndReturnError:")
    }
}

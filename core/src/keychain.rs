use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock, RwLock};

pub const PREFIX: &str = "keychain:";
pub const SERVICE: &str = "p99";
pub const SOURCE: &str = "the system keychain";
pub const FIXTURE_VAR: &str = "P99_KEYCHAIN_FIXTURE";
pub const OTHERS: &str = "keep it in the config file (mode 0600), an env:NAME or file:PATH source, or a password manager through [secrets] command";
pub const PROGRAMS: [&str; 2] = ["p99", "p99-app"];
pub const SHARED: &str = "shared by the P99 app and the p99 command";

pub fn sharers(exe: &Path, exists: impl Fn(&Path) -> bool) -> Vec<PathBuf> {
    let mut out = vec![exe.to_path_buf()];
    if let Some(dir) = exe.parent() {
        for name in PROGRAMS {
            let path = dir.join(name);
            if path != exe && exists(&path) {
                out.push(path);
            }
        }
    }
    out
}

pub trait Backend: Send + Sync {
    fn name(&self) -> &'static str;
    fn get(&self, name: &str) -> Result<Option<String>, String>;
    fn set(&self, name: &str, value: &str) -> Result<(), String>;
    fn delete(&self, name: &str) -> Result<bool, String>;
}

fn slot() -> &'static RwLock<Option<Box<dyn Backend>>> {
    static BACKEND: OnceLock<RwLock<Option<Box<dyn Backend>>>> = OnceLock::new();
    BACKEND.get_or_init(|| RwLock::new(None))
}

pub fn use_backend(backend: Box<dyn Backend>) {
    if let Ok(mut held) = slot().write() {
        *held = Some(backend);
    }
}

fn with<T>(run: impl FnOnce(&dyn Backend) -> Result<T, String>) -> Result<T, String> {
    {
        let held = slot().read().map_err(|e| e.to_string())?;
        if let Some(backend) = held.as_ref() {
            return run(backend.as_ref());
        }
    }
    let made = chosen()?;
    let mut held = slot().write().map_err(|e| e.to_string())?;
    let backend = held.get_or_insert(made);
    run(backend.as_ref())
}

fn chosen() -> Result<Box<dyn Backend>, String> {
    if cfg!(debug_assertions)
        && let Some(dir) = std::env::var_os(FIXTURE_VAR).filter(|d| !d.is_empty())
    {
        return Ok(Box::new(Files::at(PathBuf::from(dir))));
    }
    native()
}

pub fn reference(name: &str) -> String {
    format!("{PREFIX}{name}")
}

pub fn named(value: &str) -> Option<&str> {
    value.strip_prefix(PREFIX)
}

pub fn valid(name: &str) -> Result<(), String> {
    let fits = !name.is_empty()
        && name.len() <= 128
        && !name.starts_with(['-', '.'])
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"._-@".contains(&b));
    if fits {
        Ok(())
    } else {
        Err(format!(
            "{name:?} is not a keychain name: use letters, digits, . _ - and @, at most 128"
        ))
    }
}

pub fn read(name: &str) -> Result<String, String> {
    valid(name)?;
    match with(|b| b.get(name)) {
        Ok(Some(value)) => Ok(value),
        Ok(None) => Err(format!(
            "{PREFIX}{name}: {SOURCE} holds no {name} for {SERVICE}"
        )),
        Err(why) => Err(format!("{PREFIX}{name}: {why}")),
    }
}

pub fn store(name: &str, value: &str) -> Result<String, String> {
    valid(name)?;
    if value.is_empty() {
        return Err(format!("{PREFIX}{name}: nothing to keep"));
    }
    with(|b| b.set(name, value)).map_err(|why| format!("{PREFIX}{name}: {why}"))?;
    Ok(reference(name))
}

pub fn forget(name: &str) -> Result<bool, String> {
    valid(name)?;
    with(|b| b.delete(name)).map_err(|why| format!("{PREFIX}{name}: {why}"))
}

pub fn backend_name() -> Result<&'static str, String> {
    with(|b| Ok(b.name()))
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Store {
    Config,
    Keychain,
    Command(String),
}

pub const STORE_HELP: &str = "where a new secret is kept: keychain, config (the config file, mode 0600), or command:<name> (a name your [secrets] command already reads)";

impl Store {
    pub fn parse(text: &str) -> Result<Store, String> {
        match text.trim() {
            "keychain" => Ok(Store::Keychain),
            "config" => Ok(Store::Config),
            other => match other.strip_prefix("command:") {
                Some(name) if !name.trim().is_empty() => Ok(Store::Command(name.trim().to_owned())),
                _ => Err(format!(
                    "{other} is no place to keep a secret; {STORE_HELP}"
                )),
            },
        }
    }

    pub fn default_of(config: &crate::config::Config) -> Store {
        match config.secrets.default.as_str() {
            "keychain" => Store::Keychain,
            _ => Store::Config,
        }
    }

    pub fn keep(
        &self,
        name: &str,
        secret: crate::secret::Secret,
    ) -> Result<crate::secret::Secret, String> {
        use crate::secret::Secret;
        let Secret::Text(plain) = &secret else {
            return Ok(secret);
        };
        if plain.is_empty() || crate::vault::is_reference(plain) {
            return Ok(secret);
        }
        match self {
            Store::Config => Ok(secret),
            Store::Keychain => store(name, plain).map(Secret::Text),
            Store::Command(held) => {
                let reference = format!("{}{held}", crate::vault::NAMED);
                let read = crate::vault::read(&reference)?;
                if read.trim() != plain.trim() {
                    return Err(format!(
                        "{reference} does not hold this value; put it in your password manager under {held} first"
                    ));
                }
                Ok(Secret::Text(reference))
            }
        }
    }
}

#[derive(Default)]
pub struct Memory(Mutex<BTreeMap<String, String>>);

impl Backend for Memory {
    fn name(&self) -> &'static str {
        "memory"
    }

    fn get(&self, name: &str) -> Result<Option<String>, String> {
        Ok(self.0.lock().map_err(|e| e.to_string())?.get(name).cloned())
    }

    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        self.0
            .lock()
            .map_err(|e| e.to_string())?
            .insert(name.to_owned(), value.to_owned());
        Ok(())
    }

    fn delete(&self, name: &str) -> Result<bool, String> {
        Ok(self
            .0
            .lock()
            .map_err(|e| e.to_string())?
            .remove(name)
            .is_some())
    }
}

pub struct Files {
    dir: PathBuf,
}

impl Files {
    pub fn at(dir: PathBuf) -> Files {
        Files { dir }
    }

    fn file(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{SERVICE}.{name}"))
    }
}

impl Backend for Files {
    fn name(&self) -> &'static str {
        "fixture"
    }

    fn get(&self, name: &str) -> Result<Option<String>, String> {
        read_file(&self.file(name))
    }

    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        crate::paths::write_private(&self.file(name), value.as_bytes())
    }

    fn delete(&self, name: &str) -> Result<bool, String> {
        remove_file(&self.file(name))
    }
}

fn read_file(file: &Path) -> Result<Option<String>, String> {
    match std::fs::read(file) {
        Ok(bytes) => String::from_utf8(bytes)
            .map(Some)
            .map_err(|_| "not UTF-8".to_owned()),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn remove_file(file: &Path) -> Result<bool, String> {
    match std::fs::remove_file(file) {
        Ok(()) => Ok(true),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(false),
        Err(e) => Err(e.to_string()),
    }
}

pub trait Sealer: Send + Sync {
    fn seal(&self, plain: &[u8]) -> Result<Vec<u8>, String>;
    fn open(&self, sealed: &[u8]) -> Result<Vec<u8>, String>;
}

pub struct Sealed<S: Sealer> {
    dir: PathBuf,
    sealer: S,
}

impl<S: Sealer> Sealed<S> {
    pub fn new(dir: PathBuf, sealer: S) -> Sealed<S> {
        Sealed { dir, sealer }
    }

    fn file(&self, name: &str) -> PathBuf {
        self.dir.join(format!("{SERVICE}.{name}.sealed"))
    }
}

impl<S: Sealer> Backend for Sealed<S> {
    fn name(&self) -> &'static str {
        "Android Keystore"
    }

    fn get(&self, name: &str) -> Result<Option<String>, String> {
        let sealed = match std::fs::read(self.file(name)) {
            Ok(bytes) => bytes,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => return Ok(None),
            Err(e) => return Err(e.to_string()),
        };
        let plain = self.sealer.open(&sealed)?;
        String::from_utf8(plain)
            .map(Some)
            .map_err(|_| "not UTF-8".to_owned())
    }

    fn set(&self, name: &str, value: &str) -> Result<(), String> {
        let sealed = self.sealer.seal(value.as_bytes())?;
        std::fs::create_dir_all(&self.dir).map_err(|e| e.to_string())?;
        crate::paths::write_private(&self.file(name), &sealed)
    }

    fn delete(&self, name: &str) -> Result<bool, String> {
        remove_file(&self.file(name))
    }
}

#[cfg(any(target_os = "macos", target_os = "ios"))]
fn native() -> Result<Box<dyn Backend>, String> {
    Ok(Box::new(apple::Keychain))
}

#[cfg(all(target_os = "linux", not(target_os = "android")))]
fn native() -> Result<Box<dyn Backend>, String> {
    Ok(Box::new(linux::SecretService))
}

#[cfg(windows)]
fn native() -> Result<Box<dyn Backend>, String> {
    Ok(Box::new(windows::Credentials))
}

#[cfg(target_os = "android")]
fn native() -> Result<Box<dyn Backend>, String> {
    let dir = crate::paths::base(crate::paths::Kind::Data)
        .join("p99")
        .join("keychain");
    Ok(Box::new(Sealed::new(dir, android::Keystore)))
}

#[cfg(not(any(
    target_os = "macos",
    target_os = "ios",
    target_os = "linux",
    target_os = "android",
    windows
)))]
fn native() -> Result<Box<dyn Backend>, String> {
    Err(format!("this system has no keychain P99 knows; {OTHERS}"))
}

#[cfg(target_os = "ios")]
mod apple {
    use security_framework::access_control::{ProtectionMode, SecAccessControl};
    use security_framework::passwords::{
        PasswordOptions, delete_generic_password_options, generic_password,
        set_generic_password_options,
    };

    const NOT_FOUND: i32 = -25300;

    pub struct Keychain;

    fn options(name: &str) -> PasswordOptions {
        let mut options = PasswordOptions::new_generic_password(super::SERVICE, name);
        if let Ok(access) = SecAccessControl::create_with_protection(
            Some(ProtectionMode::AccessibleAfterFirstUnlockThisDeviceOnly),
            0,
        ) {
            options.set_access_control(access);
        }
        options
    }

    impl super::Backend for Keychain {
        fn name(&self) -> &'static str {
            "Keychain"
        }

        fn get(&self, name: &str) -> Result<Option<String>, String> {
            match generic_password(options(name)) {
                Ok(bytes) => String::from_utf8(bytes)
                    .map(Some)
                    .map_err(|_| "not UTF-8".to_owned()),
                Err(e) if e.code() == NOT_FOUND => Ok(None),
                Err(e) => Err(format!("the Keychain refused: {e}")),
            }
        }

        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            set_generic_password_options(value.as_bytes(), options(name))
                .map_err(|e| format!("the Keychain refused: {e}"))
        }

        fn delete(&self, name: &str) -> Result<bool, String> {
            match delete_generic_password_options(options(name)) {
                Ok(()) => Ok(true),
                Err(e) if e.code() == NOT_FOUND => Ok(false),
                Err(e) => Err(format!("the Keychain refused: {e}")),
            }
        }
    }
}

#[cfg(target_os = "macos")]
mod apple {
    use std::ffi::CString;
    use std::os::raw::c_char;
    use std::os::unix::ffi::OsStrExt;

    use core_foundation::array::{CFArray, CFArrayRef};
    use core_foundation::base::{CFType, CFTypeRef, TCFType};
    use core_foundation::data::CFData;
    use core_foundation::string::{CFString, CFStringRef};
    use security_framework::passwords::{
        PasswordOptions, delete_generic_password_options, generic_password,
    };
    use security_framework_sys::item::kSecValueData;
    use security_framework_sys::keychain::SecKeychainSetUserInteractionAllowed;
    use security_framework_sys::keychain_item::SecItemAdd;

    const NOT_FOUND: i32 = -25300;
    const AUTH_FAILED: i32 = -25293;
    const NO_INTERACTION: i32 = -25308;

    #[link(name = "Security", kind = "framework")]
    unsafe extern "C" {
        static kSecAttrAccess: CFStringRef;
        fn SecAccessCreate(
            descriptor: CFStringRef,
            trusted: CFArrayRef,
            access: *mut CFTypeRef,
        ) -> i32;
        fn SecTrustedApplicationCreateFromPath(path: *const c_char, app: *mut CFTypeRef) -> i32;
    }

    pub struct Keychain;

    fn options(name: &str) -> PasswordOptions {
        PasswordOptions::new_generic_password(super::SERVICE, name)
    }

    fn marked(name: &str) -> PasswordOptions {
        let mut options = options(name);
        options.set_comment(super::SHARED);
        options
    }

    fn never_ask() {
        unsafe {
            SecKeychainSetUserInteractionAllowed(0);
        }
    }

    fn trusted(path: &std::path::Path) -> Option<CFType> {
        let path = CString::new(path.as_os_str().as_bytes()).ok()?;
        let mut app: CFTypeRef = std::ptr::null();
        let status = unsafe { SecTrustedApplicationCreateFromPath(path.as_ptr(), &mut app) };
        (status == 0 && !app.is_null()).then(|| unsafe { CFType::wrap_under_create_rule(app) })
    }

    fn access(name: &str) -> Option<CFType> {
        let exe = std::env::current_exe().ok()?;
        let exe = std::fs::canonicalize(&exe).unwrap_or(exe);
        let apps: Vec<CFType> = super::sharers(&exe, |p| p.is_file())
            .iter()
            .filter_map(|p| trusted(p))
            .collect();
        if apps.is_empty() {
            return None;
        }
        let list = CFArray::from_CFTypes(&apps);
        let label = CFString::new(&format!("{} {name}", super::SERVICE));
        let mut access: CFTypeRef = std::ptr::null();
        let status = unsafe {
            SecAccessCreate(
                label.as_concrete_TypeRef(),
                list.as_concrete_TypeRef(),
                &mut access,
            )
        };
        (status == 0 && !access.is_null())
            .then(|| unsafe { CFType::wrap_under_create_rule(access) })
    }

    fn add(name: &str, value: &str, shared: bool) -> Result<(), i32> {
        let mut options = if shared { marked(name) } else { options(name) };
        options.set_label(&format!("{} {name}", super::SERVICE));
        #[allow(deprecated)]
        {
            if shared && let Some(access) = access(name) {
                options.query.push((
                    unsafe { CFString::wrap_under_get_rule(kSecAttrAccess) },
                    access,
                ));
            }
            options.query.push((
                unsafe { CFString::wrap_under_get_rule(kSecValueData) },
                CFData::from_buffer(value.as_bytes()).into_CFType(),
            ));
        }
        #[allow(deprecated)]
        let query = core_foundation::dictionary::CFDictionary::from_CFType_pairs(&options.query);
        let mut made: CFTypeRef = std::ptr::null();
        match unsafe { SecItemAdd(query.as_concrete_TypeRef(), &mut made) } {
            0 => Ok(()),
            code => Err(code),
        }
    }

    fn remove(name: &str) -> Result<bool, String> {
        match delete_generic_password_options(options(name)) {
            Ok(()) => Ok(true),
            Err(e) if e.code() == NOT_FOUND => Ok(false),
            Err(e) => Err(format!("the Keychain refused: {e}")),
        }
    }

    fn text(bytes: Vec<u8>) -> Result<String, String> {
        String::from_utf8(bytes).map_err(|_| "not UTF-8".to_owned())
    }

    fn refused(name: &str, e: security_framework::base::Error) -> String {
        if e.code() == AUTH_FAILED || e.code() == NO_INTERACTION {
            format!(
                "the Keychain keeps {name} for another program and P99 never asks macOS to show it; the P99 app or p99 command that saved it shares it the next time it reads it, or save it again"
            )
        } else {
            format!("the Keychain refused: {e}")
        }
    }

    impl super::Backend for Keychain {
        fn name(&self) -> &'static str {
            "Keychain"
        }

        fn get(&self, name: &str) -> Result<Option<String>, String> {
            never_ask();
            match generic_password(marked(name)) {
                Ok(bytes) => return text(bytes).map(Some),
                Err(e) if e.code() == NOT_FOUND => {}
                Err(e) => return Err(refused(name, e)),
            }
            match generic_password(options(name)) {
                Ok(bytes) => {
                    let value = text(bytes)?;
                    let _ = self.set(name, &value);
                    Ok(Some(value))
                }
                Err(e) if e.code() == NOT_FOUND => Ok(None),
                Err(e) => Err(refused(name, e)),
            }
        }

        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            never_ask();
            remove(name)?;
            match add(name, value, true) {
                Ok(()) => Ok(()),
                Err(_) => add(name, value, false).map_err(|code| {
                    format!(
                        "the Keychain refused: {}",
                        security_framework::base::Error::from_code(code)
                    )
                }),
            }
        }

        fn delete(&self, name: &str) -> Result<bool, String> {
            never_ask();
            remove(name)
        }
    }
}

#[cfg(all(target_os = "linux", not(target_os = "android")))]
mod linux {
    use std::collections::HashMap;

    use secret_service::EncryptionType;
    use secret_service::blocking::SecretService as Service;

    pub struct SecretService;

    fn attributes(name: &str) -> HashMap<&str, &str> {
        HashMap::from([("service", super::SERVICE), ("account", name)])
    }

    fn connect() -> Result<Service<'static>, String> {
        Service::connect(EncryptionType::Dh).map_err(|e| {
            format!(
                "no Secret Service answers on this session's D-Bus ({e}), so there is no keychain here; {}",
                super::OTHERS
            )
        })
    }

    fn refused(e: secret_service::Error) -> String {
        match e {
            secret_service::Error::Prompt => {
                "the keychain asked to be unlocked and the prompt was dismissed".to_owned()
            }
            secret_service::Error::Locked => "the keychain is locked".to_owned(),
            other => format!("the Secret Service refused: {other}"),
        }
    }

    impl super::Backend for SecretService {
        fn name(&self) -> &'static str {
            "Secret Service"
        }

        fn get(&self, name: &str) -> Result<Option<String>, String> {
            let service = connect()?;
            let found = service.search_items(attributes(name)).map_err(refused)?;
            let Some(item) = found.unlocked.into_iter().chain(found.locked).next() else {
                return Ok(None);
            };
            item.ensure_unlocked().map_err(refused)?;
            let bytes = item.get_secret().map_err(refused)?;
            String::from_utf8(bytes)
                .map(Some)
                .map_err(|_| "not UTF-8".to_owned())
        }

        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            let service = connect()?;
            let collection = service.get_default_collection().map_err(refused)?;
            collection.ensure_unlocked().map_err(refused)?;
            collection
                .create_item(
                    &format!("{} {name}", super::SERVICE),
                    attributes(name),
                    value.as_bytes(),
                    true,
                    "text/plain",
                )
                .map(drop)
                .map_err(refused)
        }

        fn delete(&self, name: &str) -> Result<bool, String> {
            let service = connect()?;
            let found = service.search_items(attributes(name)).map_err(refused)?;
            let mut gone = false;
            for item in found.unlocked.into_iter().chain(found.locked) {
                item.ensure_unlocked().map_err(refused)?;
                item.delete().map_err(refused)?;
                gone = true;
            }
            Ok(gone)
        }
    }
}

#[cfg(windows)]
mod windows {
    use windows_sys::Win32::Foundation::{ERROR_NOT_FOUND, GetLastError};
    use windows_sys::Win32::Security::Credentials::{
        CRED_PERSIST_LOCAL_MACHINE, CRED_TYPE_GENERIC, CREDENTIALW, CredDeleteW, CredFree,
        CredReadW, CredWriteW,
    };

    pub struct Credentials;

    fn target(name: &str) -> Vec<u16> {
        format!("{}:{name}", super::SERVICE)
            .encode_utf16()
            .chain(std::iter::once(0))
            .collect()
    }

    fn failed(what: &str) -> String {
        let code = unsafe { GetLastError() };
        format!("the Credential Manager refused to {what} (error {code})")
    }

    impl super::Backend for Credentials {
        fn name(&self) -> &'static str {
            "Credential Manager"
        }

        fn get(&self, name: &str) -> Result<Option<String>, String> {
            let target = target(name);
            let mut found: *mut CREDENTIALW = std::ptr::null_mut();
            let ok = unsafe { CredReadW(target.as_ptr(), CRED_TYPE_GENERIC, 0, &mut found) };
            if ok == 0 {
                if unsafe { GetLastError() } == ERROR_NOT_FOUND {
                    return Ok(None);
                }
                return Err(failed("read"));
            }
            let bytes = unsafe {
                let cred = &*found;
                std::slice::from_raw_parts(cred.CredentialBlob, cred.CredentialBlobSize as usize)
                    .to_vec()
            };
            unsafe { CredFree(found.cast()) };
            String::from_utf8(bytes)
                .map(Some)
                .map_err(|_| "not UTF-8".to_owned())
        }

        fn set(&self, name: &str, value: &str) -> Result<(), String> {
            let mut target = target(name);
            let mut blob = value.as_bytes().to_vec();
            let cred = CREDENTIALW {
                Type: CRED_TYPE_GENERIC,
                TargetName: target.as_mut_ptr(),
                CredentialBlobSize: blob.len() as u32,
                CredentialBlob: blob.as_mut_ptr(),
                Persist: CRED_PERSIST_LOCAL_MACHINE,
                ..CREDENTIALW::default()
            };
            if unsafe { CredWriteW(&cred, 0) } == 0 {
                return Err(failed("write"));
            }
            Ok(())
        }

        fn delete(&self, name: &str) -> Result<bool, String> {
            let target = target(name);
            if unsafe { CredDeleteW(target.as_ptr(), CRED_TYPE_GENERIC, 0) } == 0 {
                if unsafe { GetLastError() } == ERROR_NOT_FOUND {
                    return Ok(false);
                }
                return Err(failed("delete"));
            }
            Ok(true)
        }
    }
}

#[cfg(target_os = "android")]
mod android {
    use jni::objects::{JByteArray, JClass, JClassLoader, JObject, JValue};
    use jni::{Env, JavaVM, jni_sig, jni_str};

    pub const CLASS: &str = "com.pitomd.p99.P99Keystore";

    pub struct Keystore;

    fn run(env: &mut Env, seal: bool, input: &[u8]) -> jni::errors::Result<Vec<u8>> {
        let context = ndk_context::android_context();
        let app = unsafe { JObject::from_raw(env, context.context().cast()) };
        let loader = env
            .call_method(
                &app,
                jni_str!("getClassLoader"),
                jni_sig!("()Ljava/lang/ClassLoader;"),
                &[],
            )?
            .l()?;
        let loader = env.cast_local::<JClassLoader>(loader)?;
        let name = env.new_string(CLASS)?;
        let class: JClass = loader.load_class(env, &name)?;
        let input = env.byte_array_from_slice(input)?;
        let method = if seal {
            jni_str!("seal")
        } else {
            jni_str!("open")
        };
        let out = env
            .call_static_method(
                &class,
                method,
                jni_sig!("([B)[B"),
                &[JValue::Object(&input)],
            )?
            .l()?;
        let out = env.cast_local::<JByteArray>(out)?;
        env.convert_byte_array(&out)
    }

    fn call(seal: bool, input: &[u8]) -> Result<Vec<u8>, String> {
        let context = ndk_context::android_context();
        let vm = unsafe { JavaVM::from_raw(context.vm().cast()) };
        vm.attach_current_thread(|env| run(env, seal, input))
            .map_err(|e: jni::errors::Error| format!("the Android Keystore refused: {e}"))
    }

    impl super::Sealer for Keystore {
        fn seal(&self, plain: &[u8]) -> Result<Vec<u8>, String> {
            call(true, plain)
        }

        fn open(&self, sealed: &[u8]) -> Result<Vec<u8>, String> {
            call(false, sealed)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    struct Flip;

    impl Sealer for Flip {
        fn seal(&self, plain: &[u8]) -> Result<Vec<u8>, String> {
            let mut out = b"sealed:".to_vec();
            out.extend(plain.iter().map(|b| b ^ 0x5a));
            Ok(out)
        }

        fn open(&self, sealed: &[u8]) -> Result<Vec<u8>, String> {
            let body = sealed
                .strip_prefix(b"sealed:")
                .ok_or("not sealed by this key")?;
            Ok(body.iter().map(|b| b ^ 0x5a).collect())
        }
    }

    fn scratch(name: &str) -> PathBuf {
        let dir = Path::new(env!("CARGO_MANIFEST_DIR"))
            .join("tmp")
            .join(format!("keychain-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        dir
    }

    fn round_trip(backend: &dyn Backend) {
        assert_eq!(backend.get("main.key").unwrap(), None);
        backend.set("main.key", "k-1").unwrap();
        assert_eq!(backend.get("main.key").unwrap().as_deref(), Some("k-1"));
        backend.set("main.key", "k-2").unwrap();
        assert_eq!(backend.get("main.key").unwrap().as_deref(), Some("k-2"));
        assert!(backend.delete("main.key").unwrap());
        assert!(!backend.delete("main.key").unwrap());
        assert_eq!(backend.get("main.key").unwrap(), None);
    }

    #[test]
    fn every_fixture_backend_keeps_replaces_and_forgets_a_value() {
        round_trip(&Memory::default());
        let files = scratch("files");
        round_trip(&Files::at(files.clone()));
        let sealed = scratch("sealed");
        let backend = Sealed::new(sealed.clone(), Flip);
        round_trip(&backend);
        backend.set("door.token", "session-1").unwrap();
        let on_disk = std::fs::read(sealed.join("p99.door.token.sealed")).unwrap();
        assert!(!on_disk.windows(9).any(|w| w == b"session-1"));
        let _ = std::fs::remove_dir_all(files);
        let _ = std::fs::remove_dir_all(sealed);
    }

    #[test]
    fn the_app_and_the_command_beside_it_share_each_keychain_item() {
        let dir = Path::new("/Applications/P99.app/Contents/MacOS");
        let both = |p: &Path| p.parent() == Some(dir);
        assert_eq!(
            sharers(&dir.join("p99"), both),
            [dir.join("p99"), dir.join("p99-app")]
        );
        assert_eq!(
            sharers(&dir.join("p99-app"), both),
            [dir.join("p99-app"), dir.join("p99")]
        );
        let alone = Path::new("/usr/local/bin/p99");
        assert_eq!(sharers(alone, |_| false), [alone.to_path_buf()]);
    }

    #[test]
    fn a_keychain_name_is_plain_and_never_an_option() {
        for good in ["main.key", "door.token", "ops@initech.session", "a-b_c"] {
            assert!(valid(good).is_ok(), "{good}");
        }
        for bad in ["", "-rf", ".hidden", "a/b", "a b", &"x".repeat(129)] {
            assert!(valid(bad).is_err(), "{bad}");
        }
    }

    #[test]
    fn the_test_keychain_is_a_fixture_never_the_persons_own() {
        assert_eq!(backend_name().unwrap(), "fixture");
        let reference = store("probe.value", "v").unwrap();
        assert_eq!(reference, "keychain:probe.value");
        assert_eq!(read("probe.value").unwrap(), "v");
        assert!(forget("probe.value").unwrap());
        assert_eq!(
            read("probe.value").unwrap_err(),
            "keychain:probe.value: the system keychain holds no probe.value for p99"
        );
    }
}

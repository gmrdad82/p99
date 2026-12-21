#[cfg(target_os = "android")]
pub mod android;
pub mod backend;
#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub mod command;
pub mod engine;
pub mod notices;
#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub mod setup;

pub use engine::{CoreEngine, Failure, Sink, options, view_file};

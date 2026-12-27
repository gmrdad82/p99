pub mod address;
pub mod agents;
pub mod api;
pub mod browser;
pub const ASK: &str =
    "P99: got questions or doubts? Ping me on Discord https://discord.gg/XsNcn3kYzn";

pub mod card;
pub mod card_link;
pub mod claude_hook;
pub mod client;
pub mod cluster;
pub mod colours;
#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub mod command;
pub mod config;
pub mod connections;
pub mod demo;
pub mod done;
pub mod door;
pub mod faces;
pub mod filelock;
pub mod forgotten;
pub mod frame;
pub mod hub;
pub mod inbox;
pub mod keychain;
pub mod keys;
pub mod lane;
pub mod local;
pub mod mailbox;
pub mod markdown;
pub mod merged;
pub mod news;
pub mod one_board;
pub mod pace;
pub mod paths;
pub mod picture;
pub mod pinger;
pub mod pings;
pub mod platform;
pub mod profile;
pub mod push;
pub mod random;
pub mod reach;
pub mod said;
pub mod secret;
pub mod service;
pub mod sign;
pub mod store;
pub mod stream;
pub mod tell;
pub mod tools;
pub mod turns;
#[cfg(not(any(target_os = "ios", target_os = "android")))]
pub mod update;
pub mod vault;
pub mod voice;
pub mod waits;
pub mod wire;

pub const VERSION: &str = lane::VERSION;
pub const BUILD: &str = env!("P99_BUILD");

#[cfg(test)]
test_home!();

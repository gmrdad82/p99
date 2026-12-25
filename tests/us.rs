#![cfg_attr(not(unix), allow(dead_code, unused_imports))]

#[path = "us/agent.rs"]
mod agent;
#[path = "us/backup.rs"]
mod backup;
#[path = "us/backups.rs"]
mod backups;
#[path = "us/board.rs"]
mod board;
#[path = "us/bulk.rs"]
mod bulk;
#[path = "us/cloudflare.rs"]
pub(crate) mod cloudflare;
#[path = "us/connections.rs"]
mod connections;
#[path = "us/delete.rs"]
mod delete;
#[path = "us/demo.rs"]
mod demo;
#[path = "us/deploy.rs"]
pub(crate) mod deploy;
#[path = "us/devices.rs"]
mod devices;
#[path = "us/door.rs"]
mod door;
#[path = "us/due.rs"]
mod due;
#[path = "us/email.rs"]
mod email;
#[path = "us/export.rs"]
mod export;
#[path = "us/faces.rs"]
mod faces;
#[path = "us/github.rs"]
mod github;
#[path = "us/hooks.rs"]
mod hooks;
#[path = "us/import.rs"]
mod import;
#[path = "us/install.rs"]
mod install;
#[path = "us/invite.rs"]
mod invite;
#[path = "us/link.rs"]
mod link;
#[path = "us/local.rs"]
mod local;
#[path = "us/mail.rs"]
mod mail;
#[path = "us/mark.rs"]
mod mark;
#[path = "us/mention.rs"]
mod mention;
#[path = "us/migrate.rs"]
mod migrate;
#[path = "us/page.rs"]
mod page;
#[path = "us/parity.rs"]
mod parity;
#[path = "us/pin.rs"]
mod pin;
#[path = "us/profile.rs"]
mod profile;
#[path = "us/projects.rs"]
mod projects;
#[path = "us/reaction.rs"]
mod reaction;
#[path = "us/reader.rs"]
mod reader;
#[path = "us/relink.rs"]
mod relink;
#[path = "us/reply.rs"]
mod reply;
#[path = "us/report.rs"]
mod report;
#[path = "us/revoke.rs"]
mod revoke;
#[path = "us/sealed.rs"]
mod sealed;
#[path = "us/settings.rs"]
mod settings;
#[path = "us/setup.rs"]
mod setup;
#[path = "us/shared.rs"]
mod shared;
#[path = "us/space_delete.rs"]
mod space_delete;
#[path = "us/space_link.rs"]
mod space_link;
#[path = "us/spaces.rs"]
mod spaces;
#[path = "us/sync.rs"]
mod sync;
#[path = "us/triage.rs"]
mod triage;
#[path = "us/turns.rs"]
mod turns;
#[path = "us/waiting.rs"]
mod waiting;

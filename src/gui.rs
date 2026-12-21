use std::process::ExitCode;

use crate::cli::Global;

pub const GONE: &str = "p99 has no window; open the P99 app instead";

pub fn run(_global: &Global) -> ExitCode {
    println!("p99: {GONE}");
    ExitCode::SUCCESS
}

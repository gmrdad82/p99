# Contributing to P99

Thank you for taking the time. Bug reports, ideas and pull requests are welcome through the issue tracker and pull requests on GitHub. A security problem goes privately, as [SECURITY.md](SECURITY.md) says, never in a public issue.

## Before you start

Read [the rules](#the-rules) at the end of this page: every change follows them, people and coding agents alike. Two of them shape most answers:

- P99 is not another Jira. Before a new field, state, permission tier, setting or screen, look for the simplest form or fold it into what exists. These are kept out for good, and a pull request that adds one will be declined: sprints, SSO, password accounts, time tracking, custom fields, a priority field, a time of day on a due day, recurrence, calendar views.
- A space stays on Cloudflare's free plan, so every new query reads only in proportion to what it returns ([docs/d1-reads.md](docs/d1-reads.md)).

For anything larger than a fix, open an issue first so we can agree on the shape before you write it.

## Build

- The command line and the library need Rust 1.97 or newer: `cargo build --locked -p p99`, then `target/debug/p99 --demo list` runs on built-in sample data.
- The Worker needs Node: `cd worker && npm ci && npm test`. Its browser tests need Chromium at `/usr/bin/chromium` or where `P99_CHROMIUM` points.
- The app needs Qt 6.13 and CMake: `ui/bin/build`, `ui/bin/run` ([ui/README.md](ui/README.md)).

## Check

- `bin/gate` is the one check: old words, the notices, `cargo fmt`, `cargo clippy -D warnings`, every Rust test with `cargo nextest`, the tests of the app's bridge in `ui/bridge` (a crate of its own, which needs Qt 6 to build), then the Worker's tests. It must pass before a pull request is merged.
- `ui/bin/test` runs the app's QML tests when you change `ui/`.
- While you work, run what you changed: `cargo nextest run -p p99-core <name>`, `ui/bin/test tst_board.qml` or `ui/bin/test Board::test_name`, `cd worker && npm test -- board-layout`.
- No test may take longer than 30 seconds: every runner stops it there and says so. Each one ends with its ten slowest tests and marks the ones over 5 seconds: split those, or give them less to do. A test waits for something to happen, never for a length of time, and films an animation by frames (`worker/test/frames.mjs`).
- Tests never reach the network, a real space or your home folder.
- A changed command, flag or JSON shape updates `skills/p99/` in the same commit.

## Commits and pull requests

- One change per pull request, with tests for what it changes.
- A commit message is one plain sentence that says what changed, for example "The card screen shows the due day on a Done card".
- No new dependency without a reason in the pull request. Rust crates must be under a permissive licence (MIT, Apache-2.0, BSD, ISC, Zlib or similar); `bin/notices` writes `NOTICE` from them.
- By sending a pull request you agree that your work is published under the MIT licence of this repository.

## Conduct

Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## The rules

Guidance for anyone, person or coding agent, who changes this repository.

- P99 is an issue board that runs on your own Cloudflare account, in four parts:
  - a Worker (`worker/src/worker.js` and its modules, D1, R2, the P99Hub Durable Object), which also serves the web board;
  - the library `p99-core` (`core/`): the Worker client, the local copy, sync, the offline queue, the config and the facade the app calls (`docs/core-api.md`);
  - the `p99` command line (`src/`), a thin layer over `p99-core`;
  - the P99 app (`ui/`, Qt Quick), whose Rust bridge calls `p99_core::api`.
- P99 is open source under the MIT licence (`LICENSE`). There is no tier, key or trial.
- Everything a person does in the app or on the web board has a CLI command with `--json`.
- A space must live on Cloudflare's free plan (5M D1 rows read a day): every query reads in proportion to what it returns, through indexes or stored counts, never a scan of every card, comment or event. A new query is measured with D1's `meta.rows_read` on the seeded 3,500-card space of `worker/test/reads.mjs`, which bounds the rows each common request reads (`docs/d1-reads.md`).
- **Not another Jira:**
  - Before adding a field, workflow state, permission tier, setting or screen, find the simplest form or fold it into what exists.
  - Kept out for good: sprints, SSO, password accounts, time tracking, custom fields, a priority field, a time of day on a due day, recurrence, calendar views.
- **User-agnostic:** nothing assumes one person, machine or account. Samples use example.com, Ada Lovelace and Grace Hopper. A password manager is one optional secret source, never required.
- **Upgrades keep everything:** a new `p99` or app reads the config, keys and local copy an older one wrote, where it wrote them; the local copy's schema only grows, and an older `p99` keeps reading it (`core/tests/upgrade.rs`).
- **The check:** `bin/gate` (old words, notices, fmt, clippy, every Rust test with nextest, the tests of the app's bridge in `ui/bridge`, then the Worker's `npm test` in `worker/`). It is the only gate. The app's QML tests are `ui/bin/test`.
- A new Worker module, web file or migration needs its line in `src/bundle.rs`, because `p99 deploy` uploads only what is listed there. A migration that changes data also goes in `GATED`. A column stops being used one release before a later one drops it.
- A changed command, flag or JSON shape changes `skills/p99/*.md` in the same commit: `tests/skill.rs` and `tests/skill_commands.rs` run every command and JSON shape those pages name.
- README and docs say "card": `bin/no-old-words` fails on the old words outside code spans.
- Rust tests: one integration binary, `tests/main.rs` (`autotests = false`, one `mod` per file), plus `p99-core`'s unit tests and `core/tests/`.
- `--demo` (hidden) serves built-in sample data to `p99 list`, `p99 show` and `p99 invites`, with no config and no network.
- Tests never reach a real space, the network or the person's home: they move `HOME` and the `XDG_*` homes into `tmp/test-home/<pid>` (`p99_core::paths::sandbox`).
- Never print or commit a key, token or session: the `key` and `token` lines of a config, `P99_KEY` and `P99_TOKEN` stay out of logs, tests and commits.
- `p99_core` holds no UI or engine type and builds for iOS and Android: OS-only work stays behind `p99_core::platform`, TLS on rustls, SQLite bundled.
- A release is one lane's: bump its line in `ui/package/versions`, add its `## <Lane> X.Y.Z` section to `CHANGELOG.md`, run `bin/gate`; the lead tags `<lane>-vX.Y.Z` (`ui/package/README.md`). Only `Z` moves; `X` or `Y` only on the owner's word.

# Demo mode: the app and the command line on sample data

Anyone can use the whole of P99 without a space, an account or the network: an App Store or Google Play reviewer, someone trying it before they deploy, an agent testing a command. Demo mode is one shape, kept small enough to copy into another app.

## The shape

1. **One sample, in the core.** `core/demo/sample.json`, with its pictures in `core/demo/faces/` and `core/demo/files/`, is the only sample data: three spaces (Juniper Goods, Side Studio, Lantern Books), their projects, 46 cards across the six lanes and every kind, marks, comments with reactions and mentions, attachments with a screenshot, six people with pictures, codes, the Waiting list with an ask, a pin and a due card, and one open flag in Juniper Goods (`reports` in the file: ASK-9, flagged as spam by Jun, which Mira, an Owner, sees under `Reports`). Times are written as minutes ago and due days as days from today, so the sample reads the same on any day. It is compiled into the core (`include_str!`), so no build or platform reads it from disk.
2. **The same facade.** `Core::open_demo(listener)` (`p99_core::demo`) answers every method of `p99_core::api::Core` from that sample. A screen or a command cannot tell it from a real space, except by `Core::is_demo()`.
3. **Writes stay in memory.** A move, comment, reaction, file, mark, assignment, due day, edit, pin, dismissal, merge, new space order, flag, dismissed flag, deleted comment, block or unblock changes the sample in memory and sends the same events a real write sends. Nothing is queued or sent, and nothing reaches the config, the local copy, the keychain or the last view. `Core::reset_demo()` brings the sample back; closing the app or the run drops it.
4. **No socket.** The sample opens no connection: `the_sample_opens_no_socket_and_leaves_the_config_and_local_copy_alone` (in `core/src/demo/tests.rs`) points a config at a listening socket, calls every facade method and fails on any connection or any changed file.
5. **What needs the world says so, in one sentence.** Delete my profile deletes nothing: `delete_profile` answers `sample: true`, and the app leaves the sample for the first screen. Invites (`Sample data sends no invites. Sign in to invite people to your own space.`), sign-in and joining (`Leave the sample data first, then sign in or join your own space.`), a new space or deploy (`Sample data has no Cloudflare account. Leave it to create your own space.`) and connections (`Sample data reaches no other service. Sign in to connect your own space.`).
6. **Always marked.** Every screen of the app shows a quiet "Sample data" pill; tapping it says `This is sample data. Nothing is saved. Sign in to use your own space.` with Sign in, Reset sample data and Leave sample data. Settings shows the same. Leaving returns to the first screen (to the board when the person has spaces of their own).
7. **Beside a real account, never instead of it.** A signed-in person opens the sample from Settings › Sample data. The app's bridge holds the sample core beside the person's own and routes every call to it until they leave; the person's own core stays open, its events are held back while the sample shows, and nothing of theirs changes (`ui/bridge/tests/sample.rs`).
8. **Nothing counted.** Demo mode keeps no tally of what a visitor does and sends nothing anywhere.

## Where it lives in P99

- Core: `core/src/demo.rs` (the sample, its clock and every facade method), `core/src/api.rs` (`open_demo`, `sample`, `is_demo`, `reset_demo`; each method hands over to the sample first).
- App: "Try P99 with sample data" under sign-in on the first screen (`ui/qml/P99/Door.qml`); the pill (`SamplePill.qml`) and its sheet (`DemoSheet.qml`); Settings › Sample data (`MeView.qml`); `Backend.startDemo()`, `resetDemo()`, `leaveDemo()`; the bridge's `demoStart`, `demoReset` and `demoLeave` calls (`ui/bridge/src/engine.rs`). The app's QML fixture reads the same `sample.json`, so tests and stills show what reviewers see. `ui/tests/tst_demo.qml` covers the entry, the pill, a write, reset, leave and a signed-in visit.
- Command line: `p99 --demo <command>` runs the reads (`spaces`, `list`, `show`, `cards`, `board`, `people`, `projects`, `invites`, `profile`, `queue`, `reports`, `blocked`), the card writes, `p99 report`, `p99 reports dismiss`, `p99 delete --comment`, `p99 block` and `p99 unblock` on the same sample, `--json` included; a write lasts for that one run (`src/cli/demo.rs`, stories in `tests/us/demo.rs`).

## Copying it to another app

Put one sample file and its pictures beside the core, load it with `include_str!`/`include_bytes!`, give the core a `demo: Option<Demo>` and start each public method with a hand-over to it; write the sample's times relative to now. Then add the entry under sign-in, the pill on every screen, the Settings section, the one-sentence refusals, and the two tests: no socket, and the real config untouched.

## Note for app review

Paste this into the review notes of App Store Connect and Google Play Console:

> Tap "Try P99 with sample data" on the first screen; no account is needed. Everything in P99 works on the sample data; nothing is saved or sent. Tap the "Sample data" pill at the top to reset it or to leave.

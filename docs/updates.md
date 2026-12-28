---
title: Updates
description: How an installed P99 finds, checks, stages and applies a newer release from releases.pitomd.com, per platform, and what a release must upload and sign.
---

An install from releases.pitomd.com (Linux, macOS and Windows, not a store) updates itself. The Windows installer is built (`ui/package/README.md`) and none is published. The unit that updates is the whole install: the app, `p99` and the P99 skill move together, at one version. A build from source isn't an install: it updates by building again, and `p99 update` says it can't tell where P99 is installed. An install under a package manager's folder (`/usr/`, `/nix/`, `/snap/`, `/app/`) is refused and left to that package manager.

The code is `p99_core::update` (`core/src/update.rs`), on desktop only: iOS and Android builds leave it out.

## The release list

| What | Where |
|---|---|
| This platform's list, the only one read | `https://releases.pitomd.com/p99-app/<platform>/release.json` |
| Its signature | the list's address with `.minisig` added |
| Release notes | the list's `notes` when it is an `https://` address, else `https://releases.pitomd.com/p99-app/<lane>/<version>/NOTES.md` |

`<platform>` is `linux-x86_64` (the `linux` lane), `macos-arm64` (the `macos` lane) or `windows-x86_64` (the `windows` lane). Each desktop lane has its own version (`ui/package/README.md`), so a list is one lane's:

```json
{
  "app": "p99-app",
  "lane": "linux",
  "release": "1.7.2",
  "version": "5.0.8+1.7.2",
  "issued": 1797724800,
  "notes": "https://releases.pitomd.com/p99-app/linux/1.7.2/NOTES.md",
  "platforms": {
    "linux-x86_64": { "url": "…/p99-app/linux/1.7.2/p99-app-v1.7.2-linux-x86_64.tar.gz", "sha256": "…", "size": 1234 }
  }
}
```

On macOS the entry also names the bundle: `"macos-arm64": { "url": "…", "sha256": "…", "size": 1234, "app": { "url": "…/p99-app/macos/1.1/P99-macos-arm64.app.zip", "sha256": "…", "size": 1234 } }`; a Windows entry names its installer as `bundle`: `"windows-x86_64": { "url": "…", "sha256": "…", "size": 1234, "bundle": { "url": "…/p99-app/windows/1.7.59/P99-1.7.59-setup.exe", "sha256": "…", "size": 1234 } }`.

`p99-app/<platform>/latest.json` is kept for installs of 1.7 and earlier, which read only that file, take a two-part version only, and count a three-part one as older. It names no `release` or `lane`, and its `version` is `1.8`, the bridge: on Linux an archive whose folder is `opt/p99/1.8` and whose programs are the current release (a 1.7 update keeps only the folder named by the version it installed), on macOS the current bundle. Once installed, the release reads `release.json`. 1.7.1 reads `latest.json` too and takes the bridge the same way. Installs from before the lanes (5.x), which read only three-part versions, no longer update by themselves.

A list is taken only when:

- its minisign signature verifies against the pinned release key (`RWSxPRbScw0dBOGxPzCka49XrifN189SC2XPvXt+g2/pX05ooc+2kIqg`, built into P99): a prehashed `ED` signature (Ed25519 over the list's BLAKE2b-512) whose key id is the pinned key's, and the global signature over the trusted comment; a legacy `Ed` signature is refused;
- its `app` is `p99-app`;
- with `release`, its `lane` is this install's lane and `release` is `X.Y.Z` (a `X.Y` reads as `X.Y.0`; a lane version is newer than any 5.x, and two lane versions compare part by part as numbers); a list without `release` (one from before the lanes) is read by its `version` and `releases`, each `X.Y.Z`.

### Ordering

A lane version has two numbers (`1.0`, `1.1`, `2.0`); every version before the lanes had three (`5.0.7`). Every two-number version is newer than every three-number one; within each kind the numbers compare in order (a `-pre` part sorts below the release, a `+build` part never makes one newer). So 1.0 is newer than 5.0.7, 1.1 is newer than 1.0, and a lane install never takes a 5.0.x list, staged copy or `p99` as newer. The latest is the list's `release`; it is available when it is newer than the running version.

### Installs from before the lanes

An install of 5.0.7 or older reads `version` and `releases`, refuses the whole list when one of them isn't three numbers, and takes the newest that is above its own. `version` is therefore `5.0.8+<release>`: it reads 5.0.8, above every 5.0.x, and installs the same files as a lane install would. It applies them as any update; the restart runs the lane version. No bridge release is built, and the lists of every later lane release keep the same form, so a 5.0.x install left behind still reaches the newest. A `p99` of a lane says `p99 1.1 (linux)`, which a 5.0.x app can't read, so it never replaces it.

Each file named has a 64-hex `sha256` and a `size` between 1 byte and 1 GiB. Lists are read over https only, at most 1 MiB, with 4 KiB for a signature.

## What each platform downloads

| Platform | The entry's file | What it holds |
|---|---|---|
| `linux-x86_64` | `url`: `p99-app/linux/<version>/p99-app-v<version>-linux-x86_64.tar.gz` | a ustar tarball of plain files laid out as `~/.local`: the launchers `bin/p99` and `bin/p99-app` (both required), the release itself in `opt/p99/<version>/` (`p99`, `p99-app`, the Qt libraries, plugins and QML modules, `install.sh`, `uninstall.sh`, the notices) and the icons under `share/icons/`. `ui/bin/package linux` makes it (`ui/package/README.md`) |
| `macos-arm64` | `app`: `p99-app/macos/<version>/P99-macos-arm64.app.zip` | the notarized `P99.app` made with `ditto -c -k --keepParent`, with `p99` at `P99.app/Contents/MacOS/p99` beside `p99-app` |
| `windows-x86_64` | `bundle`: `p99-app/windows/<version>/P99-<version>-setup.exe` | the per-user installer (`RequestExecutionLevel user`), which installs the app, `p99` and the skill and takes `/S` to run silently |

Every download is read whole, its size and SHA-256 compared with the signed list's, before anything is unpacked.

## Where an install is

On Linux the install is the folder above `bin/`: `~/.local` for `~/.local/bin/p99`. A program in `~/.local/opt/p99/<version>/`, where the launchers `~/.local/bin/p99` and `p99-app` start it, belongs to the install at `~/.local` too; the background service and the app's restart after an update start the launcher, so they follow the update. A build folder such as `target/release/` isn't an install.

## Staging

`download_and_stage` stages under the local copy's folder: `~/.local/share/p99/update/` on Linux and macOS (`$XDG_DATA_HOME/p99/update/` when set), `%LOCALAPPDATA%\p99\update\` on Windows. It works in `<version>.part/`, unpacks there, writes `ready.json` (version, platform, kind, path) and then renames the folder to `<version>/`, so a version is staged whole or not at all. A file lock (`update/lock`) keeps two processes from staging or applying at once. A version already staged isn't downloaded again; staging a version removes the older staged ones.

- Linux: the tarball is unpacked into `tree/`, laid out as it will sit in `~/.local`: `p99` and `p99-app` in `bin/`, other plain files in `share/p99/`, paths under `bin/`, `lib/`, `share/` and `opt/p99/<version>/` as they are. Anything else (an absolute path, `..`, a link) is refused.
- macOS: the zip is unpacked into `P99.app/`, links kept when they stay inside the bundle; `__MACOSX/` and `._` entries are skipped. The archive must hold exactly one `.app`. Files downloaded by P99 never carry the quarantine attribute.
- Windows: the installer is kept as it is.

## Applying at the next start

`apply_staged_at_start` runs when the app starts, before it opens `Core`. It first removes any staged version that isn't newer than the running one, then applies the newest staged one:

- Linux: each file of `tree/` is moved beside its place in `~/.local` as `<name>.p99-new` and renamed over the old one (one rename per file; libraries and shared files first, `bin/` last). Then every version folder in `~/.local/opt/p99/` but the new one and the running one is removed. Then the new `~/.local/bin/p99 skill install` refreshes the skill.
- macOS: the staged `P99.app` is moved beside the installed bundle as `P99.app.p99-new` (copied when it sits on another volume), the old bundle renamed to `P99.app.p99-old`, the new one renamed into place, and the old one removed; when the second rename fails the old bundle is put back. `xattr -dr com.apple.quarantine` clears the attribute in case anything set it. Then `P99.app/Contents/MacOS/p99 skill install` refreshes the skill. The installed bundle is the one the running program sits in, else `/Applications/P99.app`, else `~/Applications/P99.app`.
- Windows: the installer is started detached with `/S`, and with `/OPEN` when the app starts it, and the call returns the version: the app then exits, the installer waits up to 30 seconds for that, replaces the files, and with `/OPEN` opens the new app. A `p99.exe` still running is renamed to `p99.exe.old`, which the next install or restart of Windows removes. A `launched` mark keeps a start within ten minutes from starting it twice; the next start of the new version removes the staged copy.

It answers the version applied, or nothing when nothing was staged.

## What the app and the sync process do

1. At start, `apply_staged_at_start`; when it answers a version on Windows, exit.
2. The sync process runs `auto_pass(source, auto_update)` at start and every six hours (`update::EVERY`):
   - auto-update on (`p99 update auto on`, the `auto_update` key in the config): check, download and stage silently, then `UpdateStaged { version }`: the app shows "Restart to update", and the restart applies it;
   - auto-update off (the default): only `UpdateAvailable { version }`; the person installs it with the app's update button or `p99 update`;
   - a failure: `UpdateFailed { why }`;
   - nothing newer: no event.
3. A manual check (`check`) answers `Checked { current, latest, notes, available, issued }`.
4. The news is kept, not lost: a pass made while another process holds the folder (the app hosting while the sync service waits) is told to the process that hosts next, and a window that joins later hears it on welcome. The open window also reads the staged folder when it comes to the front and every three minutes, so a version staged without a word to it still lights the dot and "Restart to update". A version not newer than the running one is never offered.

In Settings › Updates the switch reads "Update automatically", with "P99 downloads a new version when one is out and installs it at the next restart." under it; the line below says where P99 stands: "P99 <version> is up to date.", "P99 <version> is available. You have <running>.", "P99 <version> is downloaded. It installs when P99 restarts.", "A newer P99 is installed. Restart to use it.", "Looking for a new version…" or the failure.

`p99 update --check` looks; `p99 update` stages and applies at once, and answers `p99 1.0 is the latest`, `p99 1.1 is out; p99 update installs it`, `updated p99 1.0 to 1.1; p99 deploy carries the new Worker`, or a refusal ending `p99 1.0 was kept`.

## What a release uploads and signs

For a Linux or macOS lane release `X.Y.Z`, under `p99-app/` in the releases bucket (`ui/package/sign <lane>` writes and signs both lists and prints the uploads):

- `p99-app/linux/X.Y.Z/p99-app-vX.Y.Z-linux-x86_64.tar.gz` and the bridge `p99-app-vX.Y.Z-linux-x86_64-bridge.tar.gz` beside it;
- `p99-app/macos/X.Y.Z/P99-macos-arm64.app.zip` (signed with the Developer ID and notarized before zipping) and `P99-X.Y.Z-macos-arm64.dmg` for first installs beside it;
- `p99-app/<lane>/X.Y.Z/NOTES.md`, the release notes;
- the lane's list `p99-app/<platform>/release.json`, then the bridge list `p99-app/<platform>/latest.json`, each with its `.minisig`, after what they name;
- on Linux, `p99/install.sh` last: it reads `release.json`.

For a Windows release, `ui/package/sign windows` writes and signs one list, and there is no bridge, because no older Windows install exists:

- `p99-app/windows/X.Y.Z/P99-X.Y.Z-setup.exe` and its `.minisig`;
- `p99-app/windows/X.Y.Z/NOTES.md`;
- `p99-app/windows-x86_64/release.json` with its `.minisig`, last.

The 5.x releases stay where they were, under `p99-app/X.Y.Z/`, and `p99-app/latest.json`, the shared list of 5.x, is no longer read.

The lists are signed with the release minisign key, kept in the releaser's secret store and read only for that step, whose public half is the pinned key above; the bucket upload uses a Cloudflare token kept the same way; the macOS build signs with the Developer ID in the Mac's keychain and notarizes with the notary profile there. releases.pitomd.com already serves these paths and needs no change.

## Tests

`core/src/update/tests.rs` and `tests/update.rs` serve signed lists and archives from a local stand-in on `127.0.0.1` with a test key; debug builds read `P99_UPDATE_TEST_FEED`, `P99_UPDATE_TEST_KEY` and `P99_UPDATE_TEST_EXE`, which release builds ignore. They cover a release that is or isn't newer, the reset (a 5.0.7 install, read with the 5.0.7 comparison kept in `core/src/update/field.rs`, takes 1.0; 1.0 takes 1.1; 1.1 never goes back to 5.0.7, and a 5.0.x staged copy is dropped), a list of another lane, a changed list, another key's signature, another app's list, a wrong checksum, an unreachable server, a packaged install, staging then applying on Linux, the macOS bundle swap, the Windows installer started once, and auto-update on and off.

## A newer P99 installed under an open window

Installing over a running app (unpacking a release and running `opt/p99/<version>/install.sh`, an update applied by `p99 update`, or a new `P99.app` dropped into Applications) leaves the open window on the old program. The app notices without the network:

- Every build carries a stamp, `<commit>.<unix time>`, built in as `p99_core::BUILD` (`core/build.rs`; a package sets it once in `P99_BUILD` so the app and `p99` share it). The Linux package writes it to `opt/p99/<version>/build`, the macOS package to `P99.app/Contents/Resources/build`.
- The app compares what it runs (`VERSION`, `BUILD`) with the install on disk: on Linux the version the launcher `bin/p99-app` starts and the `build` beside it, on macOS the bundle's `CFBundleShortVersionString` and its `build`. A newer version on disk counts, and so does the same version with a later stamp, so a rebuild of one version counts too. On Linux a running program whose file was replaced (`/proc/self/exe` ends in ` (deleted)`) counts when the install has no stamp to compare.
- On Windows the installer closes P99 before it replaces it, so an open window is never older than its files, and nothing is compared.
- It checks when the window comes to the front and every three minutes, reading two small files.
- A newer install lights the same dot as a release on the feed. Its popup says "A newer P99 is installed. Restart to use it." with Restart, which starts the installed launcher with `--after=<pid>` and the view that is open (space, project and card), and closes this window; the new window waits for the old one to end before it takes over. A release on the feed says "P99 <version> is available." with Update, which downloads and stages it, then "Restart to update".
- Settings › About shows the running version and its build stamp.
- `p99 update status` compares the open window (the app writes its pid, version and stamp to `app-running.json` in P99's data folder when it starts) with the install on disk; `--json` answers `cli`, `app` (`pid`, `version`, `build`, `replaced`, or null with no window open), `installed` (`version`, `build`) and `restart`.

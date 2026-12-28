# Packages

`ui/bin/package <platform>` builds one release of P99 for one platform from this tree: the app, `p99` (which carries the P99 skill and installs it with `p99 skill install`) and the background sync service (`p99 sync service install`). The work is in `ui/package/<platform>/package`. Linux signs nothing there (signing is its own step and needs the release key); macOS signs the bundle as it packs it.

## Lanes

P99 ships in six lanes, each with its own version, released on its own: `ui/package/versions` holds them all.

```text
linux = 1.0
macos = 1.0
windows = 1.0
web = 1.0
android = 1.0
ios = 1.0
android-build = 2
ios-build = 13
```

| Lane | What carries its version |
|---|---|
| `linux` | the Linux app (About row), the `p99` its tarball ships (`p99 --version` says `p99 1.0 (linux)`), `p99 update`, the Linux list `p99-app/linux-x86_64/release.json`, the tarball and its folder `opt/p99/<version>/` |
| `macos` | the Mac app (About row, `CFBundleShortVersionString`), the `p99` inside `P99.app` (`p99 1.0 (macos)`), `p99 update`, the macOS list `p99-app/macos-arm64/release.json`, the zip and the disk image |
| `windows` | the Windows app (About row, the version its files show), the `p99` beside it (`p99 1.0.0 (windows)`), `p99 update`, the Windows list `p99-app/windows-x86_64/release.json` and the installer |
| `web` | the Worker and the web board: the `VERSION` binding `p99 deploy` uploads, `/health`'s `version`, `p99 bundle` |
| `android` | versionName, the About row; versionCode is `1009000 + android-build`, a counter that only rises |
| `ios` | `CFBundleShortVersionString`, the About row; the build number is at least `ios-build` |

A lane version is `X.Y.Z`, and only `Z` moves; `X` or `Y` move only on the owner's word. A two-part value reads as `X.Y.0`. `ui/package/version <lane>` prints it as three numbers (for `android` with its versionCode, for `ios` with its lowest build number) and refuses anything else; the app's CMake build, every package step and `p99-core`'s build script (`p99_core::lane`) read it from there. A `p99` built outside a package (`cargo install`, CI) reports the Linux lane on Linux and the macOS lane on macOS, the lane it would ship in. `[workspace.package] version` in `Cargo.toml` (1.0.0, with `ui/bridge/Cargo.toml` and both lockfiles) is internal: Cargo needs it, nobody sees it, and it does not change with a release. `tests/versions.rs` holds these rules.

### Across the reset

Before the lanes, one version (5.0.0 to 5.0.7) covered desktop, the web board, the Worker and `p99`, and every comparison was of three numbers. Every lane version has two numbers, and every two-number version is newer than every three-number one (`p99_core::update::is_newer`), so 1.0 is newer than 5.0.7, 1.1 newer than 1.0, and nothing goes back to 5.0.x. That ordering holds for the updater, `p99 update`, the staged update, the restart dot and the `p99` and skill refresh in Settings.

An install of 5.0.7 or older only knows its own comparison: it reads a list's `version` (and `releases`), takes three numbers, and refuses the whole list when one is not. So each lane list carries two numbers for the two kinds of reader: `release` (with `lane`) for lane installs, and `version: "5.0.8+<release>"` for older ones, which they read as 5.0.8, newer than any 5.0.x, and install from the same files. Their update says "5.0.8+1.0" once; after the restart they run 1.0. No bridge release is built. A `p99` of 1.0 says `p99 1.0 (linux)`, which a 5.0.x app cannot read, so an older app never replaces a newer `p99`.

Android and iOS have no update check. Every Google Play upload needs a higher versionCode than any before (5.0.x APKs carried 1, the 1.x versions `X × 1000000 + Y × 1000 + build` up to the 1.8 draft's 1008001), so the code is now `1009000 + android-build`: Android 1.0.0 with `android-build = 2` is 1009002, and each upload raises `android-build`. App Store Connect takes the next build number above every upload, never below `ios-build` (the last upload was build 6). If App Store Connect says the 1.0 train is closed, the iOS lane moves to 1.1.

## Releasing one lane alone

Each lane is released by itself from a commit on main that bumps only its line in `ui/package/versions` and adds its `## <Lane> X.Y` section to `CHANGELOG.md`; then `bin/gate`, and the lead makes the signed tag `<lane>-vX.Y` (`git tag -s linux-v1.0`) and pushes it.

| Lane | Bump | Run | Upload | Tag |
|---|---|---|---|---|
| Linux | `linux = `, `## Linux X.Y` | `ui/bin/package linux`, write `tmp/package/linux/out/X.Y/p99-app/linux/X.Y/NOTES.md`, then `ui/package/sign linux tmp/package/linux/out/X.Y` | what the sign step prints, the list last: `p99-app/linux/X.Y/p99-app-vX.Y-linux-x86_64.tar.gz` and its signature, the bridge tarball and its signature, `NOTES.md`, then `p99-app/linux-x86_64/release.json` and `latest.json` with their signatures, then `p99/install.sh` | `linux-vX.Y` |
| macOS | `macos = `, `## macOS X.Y` | `ui/package/macos/remote`, write `tmp/package/macos/p99-app/macos/X.Y/NOTES.md`, then `ui/package/sign macos tmp/package/macos` | what the sign step prints, the list last: `p99-app/macos/X.Y/P99-macos-arm64.app.zip` and its signature, the disk image, `NOTES.md`, then `p99-app/macos-arm64/release.json` and `latest.json` with their signatures | `macos-vX.Y` |
| Windows | `windows = `, `## Windows X.Y.Z` | `ui/bin/package windows`, write `tmp/package/windows/out/X.Y.Z/p99-app/windows/X.Y.Z/NOTES.md`, then `ui/package/sign windows tmp/package/windows/out/X.Y.Z` | what the sign step prints, the list last: `p99-app/windows/X.Y.Z/P99-X.Y.Z-setup.exe` and its signature, `NOTES.md`, then `p99-app/windows-x86_64/release.json` with its signature | `windows-vX.Y.Z` |
| Web | `web = `, `## Web X.Y` | `p99 bundle` names X.Y; `p99 deploy` per space (`docs/deploy.md`) | nothing to the bucket: each space's Worker | `web-vX.Y` |
| Android | `android = ` or `android-build = `, `## Android X.Y` | `ui/bin/package android arm64-v8a` (direct download) and `ui/bin/package android-bundle` (Google Play) | `p99-app/android/X.Y/p99-app-vX.Y-android-arm64-v8a.apk`, then `p99-app/android/latest.json` naming it; the `.aab` to Play Console (`docs/google-play.md`) | `android-vX.Y` |
| iOS and iPadOS | `ios = ` (and `ios-build = ` when App Store Connect is behind it), `## iOS X.Y` | `ui/package/ios/remote --store` | the build goes to App Store Connect under that version | `ios-vX.Y` |

A Linux or macOS release builds the web lane's Worker into its `p99` too: `p99 deploy` uploads whatever `web` says at that commit. Every Google Play upload needs a new versionCode, so every upload bumps `android` or `android-build`.

### 1.0, the first time

Every lane starts at 1.0 from the same commit; the order that keeps every install moving forward:

1. Web: `p99 deploy` each space with a 1.0 `p99` (the lane clients send the wire version `5.0` in `X-P99-Version`, which every 5.0.x Worker takes, so the order of web and desktop does not matter for sign-in).
2. Linux: package, sign, upload; the list last. Installs of 5.0.7 and older see "5.0.8+1.0" and update to 1.0; `curl … install.sh | sh` installs 1.0.
3. macOS: package on the Mac, sign, upload; the list last. Installs of 5.0.7 and older update to 1.0 the same way.
4. Android: `android-bundle` (versionCode 1000001) to Play's internal track, and the APK to the bucket.
5. iOS: `ui/package/ios/remote --store` (build 7 or above).
6. Tags `linux-v1.0`, `macos-v1.0`, `web-v1.0`, `android-v1.0`, `ios-v1.0`, signed, on that commit.

## What a package step writes

Everything goes under `tmp/package/<platform>/`: the build folders (Linux and Android keep cargo's own under `cargo/` there, so lanes that run at once never wait for each other and the next release reuses them), `logs/`, `stage/` (the release as it is unpacked) and `out/<version>/` (the lane's version), laid out as the keys of the release bucket that releases.pitomd.com serves (`P99_RELEASES_BUCKET` names another) (`docs/updates.md`):

| Key | What | Written by |
|---|---|---|
| `p99-app/linux/<version>/p99-app-v<version>-linux-x86_64.tar.gz` | the Linux release | `ui/bin/package linux` |
| `p99/install.sh` | the one-line installer for Linux: `curl -fsSL https://releases.pitomd.com/p99/install.sh \| sh` | `ui/bin/package linux` |
| `…tar.gz.minisig`, the bridge `…-bridge.tar.gz`, `p99-app/linux-x86_64/release.json`, `latest.json` and their `.minisig` | the signatures, the signed list the updater and the installer read, and the list 1.7 and earlier read (`docs/updates.md`) | `ui/package/sign linux` |
| `p99-app/macos/<version>/P99-macos-arm64.app.zip`, the disk image, `p99-app/macos-arm64/release.json`, `latest.json` and the signatures | the macOS release, its signed list and the list 1.7 and earlier read | `ui/package/sign macos`, from what `ui/package/macos/remote` brings back |
| `p99-app/windows/<version>/P99-<version>-setup.exe` | the Windows installer | `ui/bin/package windows` |
| its `.minisig`, `p99-app/windows-x86_64/release.json` and its `.minisig` | the signature and the signed list the updater reads | `ui/package/sign windows` |
| `p99-app/android/<version>/p99-app-v<version>-android-<abi>.apk` (from `out/<version>/`) | the Android app, debug-signed, one per ABI | `ui/bin/package android` |
| `p99-app-v<android version>-<code>-android.aab` and `.apks` (not uploaded to the bucket) | the Android App Bundle for Google Play, signed with the upload key, and the APK set bundletool makes from it | `ui/bin/package android-bundle` |

## Notifications

The app posts its desktop notices through pito_notify as `P99`, desktop entry id `p99` (`bridge/src/notices.rs`), never with a sound, and a click focuses the window on the card. Each package provides what that needs: on Linux `p99.desktop` (with `MimeType=x-scheme-handler/p99;` and `Exec=… %u`) and the logo under `$XDG_DATA_HOME/icons/hicolor/<size>/apps/p99.png`, which the notices show; on macOS P99.app with `CFBundleIdentifier` `com.pitomd.p99`, `P99.icns` and the `p99` URL type, so the notices come from UserNotifications with the bundle's icon and the first one asks for permission. on Windows a Start-menu shortcut carrying the AppUserModelID `com.pitomd.p99` and the `p99` scheme under `HKCU\Software\Classes\p99`, both made by `windows/setup.nsi`. Phones post none. A bridge test holds the packages to these ids.

## Linux

`ui/bin/package linux` builds `p99` (release profile, fat LTO) and the app (CMake Release against the Qt kit in `$P99_QT`, default `~/.local/opt/p99-mobile/qt/6.13.0/gcc_64`) at the same time, then bundles beside the app only what it uses: the QML modules the import scan finds (Basic is the one Quick Controls style), the Qt plugins in `linux/plugins.txt` and every Qt library those need, found with `ldd`. Nothing else is bundled; it prints what the bundle still takes from the system and the newest glibc symbol it needs.

The tarball holds plain files only, laid out as `~/.local`, which is where the updater puts them:

- `opt/p99/<version>/`: `p99`, `p99-app` (its RUNPATH is `$ORIGIN/lib`), `qt.conf`, `lib/`, `plugins/`, `qml/`, `install.sh`, `uninstall.sh`, `p99.desktop`, the licence and notices;
- `bin/p99`, `bin/p99-app`: launchers that start that version;
- `share/icons/hicolor/{16x16,22x22,24x24,32x32,48x48,64x64,128x128,256x256,512x512}/apps/p99.png`: the P99 icon, resized with ImageMagick from the master.

To install from the tarball: unpack it anywhere and run `opt/p99/<version>/install.sh`. It needs no root. It copies the release to `~/.local/opt/p99/<version>/`, the launchers to `~/.local/bin/`, the icons and `p99.desktop` to `$XDG_DATA_HOME` (`~/.local/share`), runs `p99 skill install` and `p99 sync service install`, removes what 4.2.16 left (`~/.local/opt/p99/p99-app`, `p99.png`) and every older version folder but the one that ran before, and keeps the config, keys and local copy where they are. `opt/p99/<version>/uninstall.sh` removes the service, the skill, the launchers, the entry, the icons and the version folders, and nothing else.

Signing and uploading, after the package step:

```sh
<your secret runner> RELEASE_SIGNING_KEY -- ui/package/sign linux tmp/package/linux/out/<version>
```

(`RELEASE_SIGNING_KEY` is the minisign secret key, unencrypted, in the environment of that one step.)

It writes and signs `p99-app/linux-x86_64/release.json` (`lane`, `release`, and `version` `5.0.8+<release>`) and `latest.json` (`version` `1.8`, naming the bridge tarball: the release with its folder named `opt/p99/1.8`, for installs of 1.7 and earlier), and signs the tarballs (minisign, prehashed, with the pinned release key), checks both signatures, then prints the upload commands, the list last.

## macOS

`ui/bin/package macos`, on an Apple silicon Mac with a Qt kit for macOS (`P99_QT`, the folder holding `bin/macdeployqt`), cmake, ninja and cargo, builds `p99` and the app for macOS 26 and later, then `P99.app`: bundle id `com.pitomd.p99`, the `p99://` scheme, `p99` beside `p99-app` in `Contents/MacOS`, the icon as `P99.icns` (every size from 16 to 1024 px), the licence, notices, `licenses/` (LGPL-3.0 and GPL-3.0 texts, Qt's SPDX files) in `Contents/Resources`, and Qt deployed with `macdeployqt` and trimmed by `macos/prune.txt` to the Basic style and the modules P99 loads; a run fails when a kept binary links a framework the trim removed. It writes `P99-<version>-macos-arm64.zip` (made with `ditto -c -k --keepParent`, uploaded as the updater's `P99-macos-arm64.app.zip`) and `P99-<version>-macos-arm64.dmg` (P99.app beside an Applications link, the icon as the disk's icon) to `tmp/package/macos/`.

It signs ad hoc unless `P99_SIGN_IDENTITY` names a Developer ID Application identity (`P99_SIGN_KEYCHAIN` when it is in a signing keychain of its own); then every library, framework, `p99` and the bundle are signed inside out with the hardened runtime and a timestamp, with `macos/entitlements.plist`, which grants nothing: the app is not sandboxed, runs its QML without a JIT exception and keeps secrets in the login keychain as generic passwords. `P99_NOTARY_PROFILE` (a `notarytool` keychain profile) or `P99_NOTARY_KEY`, `P99_NOTARY_KEY_ID` and `P99_NOTARY_ISSUER` notarize and staple the app and the disk image. With `P99_SIGN_KEYCHAIN` and no `P99_SIGN_IDENTITY` it takes the keychain's Developer ID Application identity, and a `P99_NOTARY_PROFILE` is read from that keychain.

From another machine, `ui/package/macos/remote` makes the signed and notarized release in one command, from a clean tree:

```sh
<your password manager's runner> P99_KEYCHAIN_PASSWORD -- \
  env P99_MAC=<ssh host> P99_SIGN_KEYCHAIN=<signing keychain on the Mac> P99_NOTARY_PROFILE=<notarytool profile in it> \
      P99_MAC_DIR=<folder on the Mac> P99_MAC_ENV=<file on the Mac that sets PATH and P99_QT> ui/package/macos/remote
```

It copies the tree to the Mac, hands the keychain password over ssh on standard input (never in an argument), unlocks the signing keychain for this one build, runs `ui/bin/package macos`, locks the keychain again whatever happens, and copies the zip and the disk image back to `tmp/package/macos/`. The signing keychain is one keychain of its own (not the login keychain) holding the Developer ID Application identity, imported with access for `codesign`, and the `notarytool` profile stored in it with `notarytool store-credentials --keychain`; it stays locked at rest.

On its first start P99.app offers "Install the p99 command and its skill for your agents": `p99 command install` (a `~/.local/bin/p99` link to the bundle's `p99`, no admin rights), `p99 skill install` and `p99 sync service install` (the bundle's own agent `Contents/Library/LaunchAgents/com.pitomd.p99.sync.plist`, registered with `SMAppService`, listed in `Login Items` as P99; it runs the bundle's `p99`, which an in-place update keeps). When the login shell does not search `~/.local/bin`, the bar then shows the one line to add and the file it goes in.

On macOS and Linux, Settings › Agents › Install p99 and its skill for your agents shows what `p99 command status` says of `~/.local/bin/p99` and the skill, with Install or Update. At every start, after an update or a new P99.app dragged over the old one, the app refreshes once, quietly and with a toast, a `p99` at `~/.local/bin/p99` older than itself (it becomes the link to the app's own `p99`) and a skill that no longer matches; a newer `p99` there, and a `p99` installed by hand elsewhere on PATH, are never changed. Both packages carry a `p99` of their own version to install from: `P99.app/Contents/MacOS/p99` and `opt/p99/<version>/p99`, and each package step refuses one whose `p99 --version` differs.

## Windows

`ui/bin/package windows` builds P99 for 64-bit Windows 10 and 11 on Linux and makes one installer, `P99-<version>-setup.exe`, with the app, `p99` and the skill `p99` carries. No Windows machine takes part. It needs cmake, ninja, cargo with the target `x86_64-pc-windows-gnu`, jq, curl, bsdtar, ImageMagick, Wine, and this machine's own Qt at the same version as the Qt for Windows, 6.12.1, whose tools (moc, the QML compiler) run during the build (`P99_QT_HOST`, default `/usr`).

Everything else is a pinned download, in `windows/downloads.txt` with its address, size and SHA-256: Qt 6.12.1 for Windows from qt.io (`win64_mingw`), a MinGW-w64 GCC from Debian, the CMake helpers cxx-qt-cmake and Corrosion at a fixed commit, and NSIS 3.13. `windows/fetch` downloads what is missing into `$P99_WINDOWS_KIT` (default `~/.local/opt/p99-windows`), keeps no file that differs from its pin and unpacks each once; `windows/fetch --offline` only checks. The compiler is pinned because one program takes one C runtime: Qt's MinGW build uses `msvcrt.dll`, and a distribution's own MinGW may build for the newer `ucrtbase.dll`. The package step compares the two and stops when they differ. Debian's compiler looks for its assembler and linker in `/usr/bin` first; `fetch` turns that off in the unpacked copy, so the kit's own are used on every machine.

It builds the app with `windows/toolchain.cmake` and `p99` with cargo, then bundles beside them what they use: the QML modules the import scan finds, the plugins in `windows/plugins.txt`, and every library those import. A library that is neither in the kit nor in `windows/system-dlls.txt` stops the step. NSIS then packs `windows/setup.nsi` under Wine.

The installer asks for no administrator and installs for one person, in `%LOCALAPPDATA%\Programs\P99`: the files, a Start-menu entry, the `p99://` scheme, `p99` on the person's PATH, the skill (`p99 skill install`) and an entry in Windows' list of apps. It waits up to 30 seconds for an open P99 to close, and puts a `p99.exe` that is still running aside. `/S` runs it without a window, and `/OPEN` with it opens the app at the end, which is how an update comes back. A silent run that finds P99 still open ends with code 3 and changes nothing. Uninstalling removes all of that and keeps the config, keys and local copy. The installer does not add the background service: a logon task needs an administrator, so on Windows P99 syncs while it is open.

`windows/try <setup.exe> <version> <folder>` is the last part of the step: under Wine, in a folder of its own with no display, sound or network, it installs, runs `p99 --version` and `p99 --demo list`, starts the app through Windows' own window plugin and has Qt's software renderer draw the board with sample data to a picture, installs again over itself and uninstalls. `windows/wine` is what runs every Windows program here.

What Wine does not show, and a real Windows still has to: the app drawn by Direct3D 11 on a graphics card (under Wine it makes its device and finishes no frame), its notices (Wine drops the AppUserModelID a shortcut carries), the microphone, the light and dark setting, an update from one release to the next, and Windows' own warning. The installer is not signed, so Windows says its publisher is unknown until it is signed with a certificate.

## Icons

The icons come from two masters. `assets/marks/icons/p99-1024.png` is the full-bleed P99 tile at 1024 px, RGB with no alpha: the iOS build puts it in an `AppIcon` asset catalog that Xcode resizes and the system masks, and the Android build insets it on the tile's blue as the adaptive launcher icon (`android/res/`). `assets/marks/icons/p99-rounded-1024.png` is the tile in the macOS shape, an 824 px square with continuous corners on a transparent 1024 canvas, because macOS draws an app icon as it is: the macOS package resizes it down with `sips` into every size of `P99.icns` (16 to 512, each with its @2x, up to 1024) and the disk icon, the Linux package resizes it into the hicolor sizes, and the Windows package into `p99.ico` (16 to 256 px), which the app, the installer and the Start menu show.

## iOS and iPadOS

The app's bundle id is `com.pitomd.p99` on every Apple platform. `ui/package/ios/device`, on the Mac an iPhone or iPad is plugged into, finds the device (it must trust the Mac and have Developer Mode on), registers it through the App Store Connect API (`ui/package/ios/asc.mjs`), makes the ad hoc profile `P99 Ad Hoc` for `com.pitomd.p99` with every registered iPhone and iPad and the Apple Distribution certificate in the signing keychain (the one `store` makes the first time), builds the app for the device with `aps-environment` production, signs it with that profile and installs it with `xcrun devicectl`. With one iPhone or iPad reachable it takes that one; with more, `P99_DEVICE` names the one to install on (its name or udid, as `xcrun devicectl list devices` shows them) or is `all`, which registers each, makes the profile once and installs on each in turn; with more and no `P99_DEVICE` it stops and lists them. Once paired, the device takes later installs over Wi-Fi, with Developer Mode on, the device unlocked and on the same network as the Mac. So the installed app takes its pushes from Apple's production service, as the App Store build does, and tells the server so; `device` refuses a profile whose `aps-environment` is not production or that allows a debugger (`get-task-allow`). `--dry-run` does the same on a simulator without changing the account. `--no-install` looks for no device: it makes both ad hoc profiles afresh with every registered iPhone and iPad, builds and signs the app, prints its path and installs nothing. From another machine, with the keychain password and the API key in its environment, `ui/package/ios/remote [--dry-run | --no-install]` sends the tree and runs it there.

The app carries a notification service extension, `P99 Notifications` (`ui/ios-notifications/`: bundle id `com.pitomd.p99.notifications`, built by `ui/ios-notifications/notifications.cmake` as an app extension and embedded at `P99.app/PlugIns/p99-notifications.appex`), which puts the person's picture on a push (`docs/push.md`). Both scripts register its App ID through the App Store Connect API the way the app's is registered (`asc.mjs bundle com.pitomd.p99.notifications "P99 Notifications" USERNOTIFICATIONS_COMMUNICATION`) and turn on the app's own capabilities (`asc.mjs bundle com.pitomd.p99 P99 PUSH_NOTIFICATIONS USERNOTIFICATIONS_TIMESENSITIVE USERNOTIFICATIONS_COMMUNICATION`, each added only when missing). `device` makes its ad hoc profile `P99 Notifications Ad Hoc` beside `P99 Ad Hoc` (`P99_NOTICE_PROFILE_FILE` hands it one instead, as `P99_PROFILE_FILE` does for the app), and `store` its App Store profile `P99 Notifications App Store` beside `P99 App Store`; each signs the extension with its own profile's entitlements and embeds that profile before it signs the app around it. The app's entitlements come from its profile, which carries `aps-environment`, Time Sensitive Notifications and Communication Notifications once the App ID has them; `store` remakes `P99 App Store` when the live one lacks the last two and refuses a build whose profile has no Time Sensitive entitlement. The app's Info.plist gains the `remote-notification` background mode (for the quiet message that clears a card read on another device) and `NSUserActivityTypes` `INSendMessageIntent`.

For the App Store, `ui/package/ios/store [--no-upload]` on the Mac, or `ui/package/ios/remote --store [--no-upload]` from another machine with the App Store Connect key of an Admin in `ASC_KEY`, makes the Apple Distribution identity in the signing keychain the first time (its key is made there by `certtool` and never leaves it; the certificate comes from the API), makes or reuses the App Store profile `P99 App Store` and installs it in Xcode's profiles folder, builds the release as the iOS version in `ui/package/versions` with `aps-environment` production and the next build number above every upload, never below `ios-build` (`P99_BUILD` overrides it), checks the Info.plist keys (versions, `ITSAppUsesNonExemptEncryption` false, the photo library purpose, the launch screen, the background mode, the message intent), `PrivacyInfo.xcprivacy` and the extension (its bundle id, the same version and build number as the app, the notification service point), signs the extension and then the app, packs the `.ipa`, validates it with `altool` and uploads it. The key file altool reads lives in `~/p99-mobile/private_keys` only while the script runs.

## Android

`ui/bin/package android [arm64-v8a] [x86_64]` builds the app once per ABI (both when none is named; arm64-v8a is every current phone and tablet, x86_64 the emulator) against the mobile kit in `$P99_MOBILE` (default `~/.local/opt/p99-mobile`: its JDK, Android SDK, newest NDK and Qt 6.13 `android_*` kits). Each is a CMake Release build whose APK is signed with the Android debug key, so it installs with `adb install -r` on any device with USB debugging, and the same APK serves phones and tablets. The APKs land in `tmp/package/android/out/<android version>/p99-app-v<android version>-android-<abi>.apk`, and the step fails unless `aapt2` reads the Android version and its versionCode in each; the build folders are kept, so the next run only rebuilds what changed.

The manifest is `ui/android/AndroidManifest.xml`, Qt's template with its own permission list: `INTERNET`, for the HTTPS the Rust core makes, and `RECORD_AUDIO`, for voice notes, asked the first time a person records one. It leaves out the storage permission Qt Core would add and the network-state permission Qt Network would add, which only Qt's network-information backend reads and P99 never loads. It also removes androidx.core's receiver permission, which only Android 12 and older use.

Push is off unless the build is given a Firebase project's `google-services.json` by its path in `P99_GOOGLE_SERVICES` (both `android` and `android-bundle`; `docs/push.md`). With it, CMake (`ui/android-push/firebase.cmake`) reads the project's ids into `res/values/p99_firebase.xml`, adds `firebase-messaging` to Qt's `build.gradle`, puts `POST_NOTIFICATIONS`, the messaging service, the card opener and the Mark as read receiver (`P99Read`, not exported) into the manifest, and builds `ui/android-push/firebase/` beside `ui/android/`; without it, `ui/android-push/none/` stands in and the APK is as before. Each has its own build folder (`build-<abi>-push`, `bundle-push`), so switching never mixes them. The file stays out of the repository.

Android has no `p99` or sync service: the app is the whole of P99 there. It is not on Google Play yet, so a newer version is a newer APK. Android counts from 1.0 after 5.0.x: versionName may go down as long as versionCode rises; every 5.0.x APK carried versionCode 1 and the first 1.0 carried 1000000.

`ui/bin/package android-bundle [abi...]` builds the Google Play release: one CMake Release build carrying every ABI named (by default arm64-v8a, and armeabi-v7a when the kit has its Qt `android_armv7` kit and the Rust target `armv7-linux-androideabi`), packed by Qt's `androiddeployqt --aab --release`, signed with `jarsigner`, then checked with bundletool. Its versionName is the Android version in `ui/package/versions` and its versionCode that version's code. With `P99_UPLOAD_KEYSTORE` and `P99_UPLOAD_STORE_PASSWORD` in its environment it signs with the upload key and refuses a tree with changes; without them it signs with a throwaway key it makes in `tmp/package/android/`, which proves the pipeline and must never be uploaded. `docs/google-play.md` has the key, the checks and the Play Console steps.

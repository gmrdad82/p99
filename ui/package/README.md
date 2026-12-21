# Packages

`ui/bin/package <platform>` builds one release of P99 for one platform from this tree: the app, `p99` (which carries the P99 skill and installs it with `p99 skill install`) and the background sync service (`p99 sync service install`). The work is in `ui/package/<platform>/package`. Linux signs nothing there (signing is its own step and needs the release key); macOS signs the bundle as it packs it.

## Version

Desktop (Linux, macOS), the web board, the Worker and `p99` share one version: `[workspace.package] version` in `Cargo.toml`. `project(p99app VERSION …)` in `ui/CMakeLists.txt` and `version` in `ui/bridge/Cargo.toml` say the same, and so do both `Cargo.lock` files; the Linux and macOS package steps refuse when they differ, and `tests/versions.rs` holds them in step. `p99 --version` and the desktop app's `P99_VERSION` come from them.

The Android and iOS apps each have a version of their own, released on its own, in `ui/package/mobile-versions`:

```text
android = 1.0
ios = 1.0
```

Each is `X.Y` or `X.Y.Z`. `ui/package/mobile-version android|ios` prints the version and its Android versionCode, `X × 1000000 + Y × 1000 + Z` (1.0 is 1000000, 1.0.1 is 1000001, 1.1 is 1001000), so the code rises with every new version and stays above the 1 every 5.0.x APK carried. The CMake build of an Android or iOS app reads it: versionName and versionCode on Android, `CFBundleShortVersionString` on iOS, and `P99_VERSION`, which the app's About row shows. Phones have no update check (`docs/updates.md`), so a 1.0 app never meets the 5.x desktop list.

## Releasing one platform alone

| Platform | Bump | Run | Upload |
|---|---|---|---|
| Linux | `[workspace.package] version` (with `ui/CMakeLists.txt`, `ui/bridge/Cargo.toml`, both lockfiles), its `CHANGELOG.md` section, tag `v<version>` | `ui/bin/package linux`, then `ui/package/linux/sign` | `p99-app/<version>/…linux-x86_64.tar.gz`, its signature, then `p99-app/linux-x86_64/latest.json` |
| macOS | the same workspace version | `ui/package/macos/remote` | the zip and the disk image |
| Android | `android = ` in `ui/package/mobile-versions`, its `## Android <version>` section | `ui/bin/package android arm64-v8a` (direct download) and `ui/bin/package android-bundle` (Google Play) | `p99-app/<android version>/p99-app-v<android version>-android-arm64-v8a.apk`, then `p99-app/android/latest.json` naming the Android version; the `.aab` to Play Console (`docs/google-play.md`) |
| iOS and iPadOS | `ios = ` in `ui/package/mobile-versions`, its `## iOS <version>` section | `ui/package/ios/remote --store` | the build goes to App Store Connect under that version |

A mobile release changes no desktop number and needs no tag; commit the bump and build from that commit. Every Google Play upload needs a new versionCode, so every upload is a new Android version.

## What a package step writes

Everything goes under `tmp/package/<platform>/`: the build folders, `logs/`, `stage/` (the release as it is unpacked) and `out/<version>/` (the Android version for Android), laid out as the keys of the release bucket that releases.pitomd.com serves (`P99_RELEASES_BUCKET` names another) (`docs/updates.md`):

| Key | What | Written by |
|---|---|---|
| `p99-app/<version>/p99-app-v<version>-linux-x86_64.tar.gz` | the Linux release | `ui/bin/package linux` |
| `p99/install.sh` | the one-line installer for Linux: `curl -fsSL https://releases.pitomd.com/p99/install.sh \| sh` | `ui/bin/package linux` |
| `…tar.gz.minisig`, `p99-app/linux-x86_64/latest.json` and its `.minisig` | the signatures and the signed list the updater and the installer read | `ui/package/linux/sign` |
| `p99-app/<android version>/p99-app-v<android version>-android-<abi>.apk` | the Android app, debug-signed, one per ABI | `ui/bin/package android` |
| `p99-app-v<android version>-<code>-android.aab` and `.apks` (not uploaded to the bucket) | the Android App Bundle for Google Play, signed with the upload key, and the APK set bundletool makes from it | `ui/bin/package android-bundle` |

## Notifications

The app posts its desktop notices through pito_notify as `P99`, desktop entry id `p99` (`bridge/src/notices.rs`), never with a sound, and a click focuses the window on the card. Each package provides what that needs: on Linux `p99.desktop` (with `MimeType=x-scheme-handler/p99;` and `Exec=… %u`) and the logo under `$XDG_DATA_HOME/icons/hicolor/<size>/apps/p99.png`, which the notices show; on macOS P99.app with `CFBundleIdentifier` `com.pitomd.p99`, `P99.icns` and the `p99` URL type, so the notices come from UserNotifications with the bundle's icon and the first one asks for permission. A Windows package, when there is one, needs a Start-menu shortcut carrying the AppUserModelID `com.pitomd.p99` and the `p99` scheme under `HKCU\Software\Classes\p99` with `URL Protocol` and its `shell\open\command`. Phones post none. A bridge test holds the packages to these ids.

## Linux

`ui/bin/package linux` builds `p99` (release profile, fat LTO) and the app (CMake Release against the Qt kit in `$P99_QT`, default `~/.local/opt/p99-mobile/qt/6.13.0/gcc_64`) at the same time, then bundles beside the app only what it uses: the QML modules the import scan finds (Basic is the one Quick Controls style), the Qt plugins in `linux/plugins.txt` and every Qt library those need, found with `ldd`. Nothing else is bundled; it prints what the bundle still takes from the system and the newest glibc symbol it needs.

The tarball holds plain files only, laid out as `~/.local`, which is where the updater puts them:

- `opt/p99/<version>/`: `p99`, `p99-app` (its RUNPATH is `$ORIGIN/lib`), `qt.conf`, `lib/`, `plugins/`, `qml/`, `install.sh`, `uninstall.sh`, `p99.desktop`, the licence and notices;
- `bin/p99`, `bin/p99-app`: launchers that start that version;
- `share/icons/hicolor/{16x16,22x22,24x24,32x32,48x48,64x64,128x128,256x256,512x512}/apps/p99.png`: the P99 icon, resized with ImageMagick from the master.

To install from the tarball: unpack it anywhere and run `opt/p99/<version>/install.sh`. It needs no root. It copies the release to `~/.local/opt/p99/<version>/`, the launchers to `~/.local/bin/`, the icons and `p99.desktop` to `$XDG_DATA_HOME` (`~/.local/share`), runs `p99 skill install` and `p99 sync service install`, removes what 4.2.16 left (`~/.local/opt/p99/p99-app`, `p99.png`) and every older version folder but the one that ran before, and keeps the config, keys and local copy where they are. `opt/p99/<version>/uninstall.sh` removes the service, the skill, the launchers, the entry, the icons and the version folders, and nothing else.

Signing and uploading, after the package step:

```sh
<your secret runner> RELEASE_SIGNING_KEY -- ui/package/linux/sign tmp/package/linux/out/<version>
```

(`RELEASE_SIGNING_KEY` is the minisign secret key, unencrypted, in the environment of that one step.)

It writes and signs `p99-app/linux-x86_64/latest.json` and signs the tarball (minisign, prehashed, with the pinned release key), checks both signatures, then prints the upload commands, the list last.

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

On its first start P99.app offers "Install the p99 command and the Claude skill": `p99 command install` (a `~/.local/bin/p99` link to the bundle's `p99`, no admin rights), `p99 skill install` and `p99 sync service install` (the bundle's own agent `Contents/Library/LaunchAgents/com.pitomd.p99.sync.plist`, registered with `SMAppService`, listed in `Login Items` as P99; it runs the bundle's `p99`, which an in-place update keeps). When the login shell does not search `~/.local/bin`, the bar then shows the one line to add and the file it goes in.

On macOS and Linux, Settings › Command line (Install p99 and its skill) shows what `p99 command status` says of `~/.local/bin/p99` and the skill, with Install or Update. At every start, after an update or a new P99.app dragged over the old one, the app refreshes once, quietly and with a toast, a `p99` at `~/.local/bin/p99` older than itself (it becomes the link to the app's own `p99`) and a skill that no longer matches; a newer `p99` there, and a `p99` installed by hand elsewhere on PATH, are never changed. Both packages carry a `p99` of their own version to install from: `P99.app/Contents/MacOS/p99` and `opt/p99/<version>/p99`, and each package step refuses one whose `p99 --version` differs.

## Icons

The icons come from two masters. `assets/marks/icons/p99-1024.png` is the full-bleed P99 tile at 1024 px, RGB with no alpha: the iOS build puts it in an `AppIcon` asset catalog that Xcode resizes and the system masks, and the Android build insets it on the tile's blue as the adaptive launcher icon (`android/res/`). `assets/marks/icons/p99-rounded-1024.png` is the tile in the macOS shape, an 824 px square with continuous corners on a transparent 1024 canvas, because macOS draws an app icon as it is: the macOS package resizes it down with `sips` into every size of `P99.icns` (16 to 512, each with its @2x, up to 1024) and the disk icon, and the Linux package resizes it into the hicolor sizes.

## iOS and iPadOS

The app's bundle id is `com.pitomd.p99` on every Apple platform. `ui/package/ios/device`, on the Mac an iPhone or iPad is plugged into, finds the device (it must trust the Mac and have Developer Mode on), registers it through the App Store Connect API (`ui/package/ios/asc.mjs`), makes the development profile `P99 Development` for `com.pitomd.p99` with every registered iPhone and iPad and the Apple Development certificate in the signing keychain, builds the app for the device, signs it with that profile and installs it with `xcrun devicectl`. With one iPhone or iPad reachable it takes that one; with more, `P99_DEVICE` names the one to install on (its name or udid, as `xcrun devicectl list devices` shows them) or is `all`, which registers each, makes the profile once and installs on each in turn; with more and no `P99_DEVICE` it stops and lists them. Once paired, the device takes later installs over Wi-Fi, with Developer Mode on, the device unlocked and on the same network as the Mac. `--dry-run` does the same on a simulator without changing the account. From another machine, with the keychain password and the API key in its environment, `ui/package/ios/remote [--dry-run]` sends the tree and runs it there.

For the App Store, `ui/package/ios/store [--no-upload]` on the Mac, or `ui/package/ios/remote --store [--no-upload]` from another machine with the App Store Connect key of an Admin in `ASC_KEY`, makes the Apple Distribution identity in the signing keychain the first time (its key is made there by `certtool` and never leaves it; the certificate comes from the API), makes or reuses the App Store profile `P99 App Store` and installs it in Xcode's profiles folder, builds the release as the iOS version in `ui/package/mobile-versions` with `aps-environment` production and the next build number above every upload (`P99_BUILD` overrides it), checks the Info.plist keys (versions, `ITSAppUsesNonExemptEncryption` false, the photo library purpose, the launch screen) and `PrivacyInfo.xcprivacy`, signs, packs the `.ipa`, validates it with `altool` and uploads it. The key file altool reads lives in `~/p99-mobile/private_keys` only while the script runs.

## Android

`ui/bin/package android [arm64-v8a] [x86_64]` builds the app once per ABI (both when none is named; arm64-v8a is every current phone and tablet, x86_64 the emulator) against the mobile kit in `$P99_MOBILE` (default `~/.local/opt/p99-mobile`: its JDK, Android SDK, newest NDK and Qt 6.13 `android_*` kits). Each is a CMake Release build whose APK is signed with the Android debug key, so it installs with `adb install -r` on any device with USB debugging, and the same APK serves phones and tablets. The APKs land in `tmp/package/android/out/<android version>/p99-app-v<android version>-android-<abi>.apk`, and the step fails unless `aapt2` reads the Android version and its versionCode in each; the build folders are kept, so the next run only rebuilds what changed.

The manifest is `ui/android/AndroidManifest.xml`, Qt's template with its own permission list: `INTERNET` alone, for the HTTPS the Rust core makes. It leaves out the storage permission Qt Core would add and the network-state permission Qt Network would add, which only Qt's network-information backend reads and P99 never loads. It also removes androidx.core's receiver permission, which only Android 12 and older use.

Push is off unless the build is given a Firebase project's `google-services.json` by its path in `P99_GOOGLE_SERVICES` (both `android` and `android-bundle`; `docs/push.md`). With it, CMake (`ui/android-push/firebase.cmake`) reads the project's ids into `res/values/p99_firebase.xml`, adds `firebase-messaging` to Qt's `build.gradle`, puts `POST_NOTIFICATIONS`, the messaging service and the card opener into the manifest, and builds `ui/android-push/firebase/` beside `ui/android/`; without it, `ui/android-push/none/` stands in and the APK is as before. Each has its own build folder (`build-<abi>-push`, `bundle-push`), so switching never mixes them. The file stays out of the repository.

Android has no `p99` or sync service: the app is the whole of P99 there. It is not on Google Play yet, so a newer version is a newer APK. Android counts from 1.0 after 5.0.5: versionName may go down as long as versionCode rises, and every 5.0.x APK carried versionCode 1.

`ui/bin/package android-bundle [abi...]` builds the Google Play release: one CMake Release build carrying every ABI named (by default arm64-v8a, and armeabi-v7a when the kit has its Qt `android_armv7` kit and the Rust target `armv7-linux-androideabi`), packed by Qt's `androiddeployqt --aab --release`, signed with `jarsigner`, then checked with bundletool. Its versionName is the Android version in `ui/package/mobile-versions` and its versionCode that version's code. With `P99_UPLOAD_KEYSTORE` and `P99_UPLOAD_STORE_PASSWORD` in its environment it signs with the upload key and refuses a tree with changes; without them it signs with a throwaway key it makes in `tmp/package/android/`, which proves the pipeline and must never be uploaded. `docs/google-play.md` has the key, the checks and the Play Console steps.

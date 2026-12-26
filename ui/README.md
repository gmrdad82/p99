# P99 app (Qt Quick)

One QML codebase for Linux, macOS, Windows, iPhone, iPad and Android. The QML talks only to the `Backend` singleton (`qml/P99/Backend.qml`): list models, properties and methods. `Backend` calls one implementation through `call(id, what, argsJson)`, which answers with `answered(id, ok, json)` and reports changes with `happened(json)`:

- `FixtureBackend` (QML) answers from P99's one sample, `core/demo/sample.json` (the same data `Core::open_demo` serves). It serves `--demo`, the tests, the stills and the tour.
- `CoreBackend` (Rust, `bridge/src/backend.rs`, CXX-Qt, QML module `P99Core`) opens `p99_core::api`, runs each call on a worker thread (sign-in, join and sync on their own) and queues every answer and event back to the UI thread. `bridge/src/engine.rs` maps each call onto the facade; `bridge/src/notices.rs` shows `Event::Notice` through pito_notify on desktops (D-Bus on Linux, UserNotifications inside P99.app on macOS, a toast on Windows), never with a sound, one notice per card; a click focuses the window on that card, handing Wayland its activation token. Phones post none.

## Layout

- `CMakeLists.txt`: the project. cxx-qt-cmake 0.10.0 (with Corrosion v0.5.2) builds `bridge/` as a static library for the target triple; on Android the NDK's `<triple><minSdk>-clang` is its C compiler.
- `qml/P99/`: the QML module `P99` (its own `CMakeLists.txt` makes the `p99-app` executable), fonts and marks; the sample and its pictures are bundled from `core/demo/` as `demo/`. It also loads in `qml` and `qmltestrunner` through `qmldir`.
- `desktop/`, `mobile/`: the file picker for each (QtQuick.Dialogs on desktops, the native one on phones), so a phone package carries one Quick Controls style, Basic.
- `app/`: `main.cpp`, the one-instance door (`instance.cpp`, Qt Network) and `qtquickcontrols2.conf`. `limiter.cpp` (one file, the same in every app that uses it, called once with `limitFrames(app)`) holds each desktop window to 120 frames a second in front and 30 behind: an update that comes too early waits in a timer, so input is never held and a still window draws nothing. On phones it does nothing; the system's own rate is asked for there. `tests/limiter.cpp` tests it, and `tests/instance.cpp` tests the door.
- `bridge/`: the `p99_ui_bridge` crate on `p99-core` (`../../core`), with its own lockfile and `tests/engine.rs`.
- `tests/`: the QML tests. `bin/` holds build, run, test and stills.

## Systems it runs on

The current release of each system and the one before it, set in `CMakeLists.txt`:

- `P99_APPLE_MIN` (26.0): the oldest macOS, iOS and iPadOS. It is `CMAKE_OSX_DEPLOYMENT_TARGET` and, for the Rust library, `MACOSX_DEPLOYMENT_TARGET` or `IPHONEOS_DEPLOYMENT_TARGET`.
- `P99_ANDROID_API` (37, Android 17): the current stable Android API level. The app targets and compiles against it (build tools 37.0.0). In December 2026 the SDK manager lists Android 17 (`platforms;android-37.0`, 37.1, 37.2) as stable and Android 18 (`android-38.0-beta2`) as beta. When a new Android becomes stable, raise this number and `P99_ANDROID_MIN_SDK` with it, and install its `platforms;android-<N>.0` and `build-tools;<N>.0.0`.
- `P99_ANDROID_MIN_SDK` (35, Android 15): the oldest Android the app runs on, its `minSdk` and the NDK level the Rust library builds for.

## Build, run, test

```sh
ui/bin/build                  # configure once, then build tmp/ui-build/p99-app (Release, with core)
ui/bin/run                    # build if needed, then run: your spaces, through the same config and local copy as p99
ui/bin/run p99://card/acme/BUG-12
ui/bin/run --demo             # made-up data in a throwaway home ($P99_DEMO_HOME, else <state>/p99-demo); no network
ui/bin/test                   # the QML tests, offscreen, on the fixture
ui/bin/test tst_board.qml     # one file; Board::test_name is one test, Board::test_name:row one row of it
ui/bin/busy <dir> board phone dark   # pictures of the busiest screens, eight at a time, only the ones named
```

Demo mode (sample data for anyone, reviewers included): "Try P99 with sample data" on the first screen and Settings › Sample data open the sample beside the person's own spaces; [../docs/demo-mode.md](../docs/demo-mode.md) holds the shape.

`ui/bin/build -DP99_FIXTURE_ONLY=ON` (on a fresh build folder, `P99_UI_BUILD=<dir>`) builds without Rust. `P99_OFFLINE=1` opens core without reaching the network. The bridge's own tests: `cargo test --manifest-path ui/bridge/Cargo.toml` with `QMAKE=qmake6`. This build is for this machine: link-time optimisation and the QML compiler are off. The packages in `ui/package` call CMake themselves and keep the full release settings.

Demo and still options: `w=`, `h=`, `theme=light|dark|system`, `font=default|system`, `code=jetbrains-mono|system` (the code font), `text=N` (the device's text size, 1 is normal), `motion=still` (the device's reduced motion), `rail=open|folded` (the remembered fold of a wide window's side panel), `screen=board|fold|card|mention|waiting|search|me|door|new|spaces|due|assign|image`, `touch=1`, `safe=top,right,bottom,left`, `tour=1`, `cards=N`, `lane=N` (the lane a phone's board opens on, 0 for New), `offline=1`, `spaces=N` (join only the first N sample spaces), `projects=N` (N more projects in the first space), `door=1`, `update=<version>` (with `staged=1`), `sample=1` (open the sample data as a reviewer does, with `screen=sample-sheet` and `move=<KEY>:<lane>`), `shot=<png>`. Without building: `qml -I ui/qml ui/qml/P99/Main.qml -- --demo`.

The app follows the device through one native object, `Device` (`app/device.h`, the context property `p99Device`): light or dark, text size, reduced motion and the system's fonts, each with its own change signal. `device_android.cpp` with `P99Device.java`, `device_ios.mm`, `device_mac.mm`, `device_linux.cpp` (the settings portal) and `device_win.cpp` fill it. `Theme.qml` is its only reader. In QML a size of text goes through `Theme.sp`, a height that holds text through `Theme.fit`, a width that holds text through `Theme.span`, a small mark through `Theme.glyph`; a phone's sizes are written for text size 0.8. Every animation takes its length from `Theme.fast` or `Theme.normal`, or stops on `Theme.still`.

Android (x86_64 emulator kit; arm64-v8a the same with its kit):

```sh
. ~/.local/opt/p99-mobile/env.sh; Q=$R/qt/6.13.0
cmake -S ui -B tmp/ui-android -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_TOOLCHAIN_FILE=$Q/android_x86_64/lib/cmake/Qt6/qt.toolchain.cmake -DQT_HOST_PATH=$Q/gcc_64 \
  -DANDROID_SDK_ROOT=$ANDROID_SDK_ROOT -DANDROID_NDK_ROOT=$ANDROID_NDK_ROOT -DQT_ANDROID_DEPLOYMENT_TYPE=Debug
cmake --build tmp/ui-android -j 16      # tmp/ui-android/app/android-build/build/outputs/apk/debug/
```

iOS and macOS follow `tmp/proof/RECIPE.md` with this `CMakeLists.txt`; build for the simulator with `CODE_SIGN_IDENTITY=- CODE_SIGNING_ALLOWED=YES CODE_SIGNING_REQUIRED=NO` (not `CODE_SIGNING_ALLOWED=NO`), so Xcode embeds the `application-identifier` the Keychain needs. Both link `Security.framework`.

The system keychain: core keeps the app's sign-ins and joins there (`docs/secrets.md`). On Android, `android/src/com/pitomd/p99/P99Keystore.java` seals each value with an AES-GCM key in the AndroidKeyStore (the nonce leads the sealed bytes, kept in `<app data>/p99/keychain/p99.NAME.sealed`), and `main.cpp` hands the JavaVM and the app Context to `ndk_context` through `p99_android_start` before core opens.

## Creating a space (desktop only)

The desktop app (Linux, macOS, Windows) creates a space by running the `p99` command, never through core; iOS and Android have no "New space" at all. The bridge (`bridge/src/setup.rs`) looks for `p99` beside the app first, then on `PATH`; when neither has it, the app says so and asks for P99 to be installed again. It runs the contract of `docs/secrets.md`:

```sh
p99 setup --json --token-stdin --name <your name> --email <e-mail> --slug <slug> [--space-name <name>] [--account <id>] --store keychain
```

- The Cloudflare token goes in on stdin, one line, then stdin closes. It is never in argv or the environment (`P99_TOKEN` is removed from the child's), and the app never shows or logs it.
- Your name and e-mail come from the config (`[me]`, else the sign-in address, through `Core::setup_person`) and can be changed on the screen. The app always passes `--store keychain`.
- Each stdout line `{"step","state","message"}` lights one row: `token`, `account` (only `done`), `database`, `migrations`, `files`, `worker`, `sign-in`; `done` is not shown. Other lines are skipped.
- `{"done":true,"space":{…}}` ends it: the app reads the config again (`Core::reread_config`) and opens the space.
- `{"error":{"code","message","permission"?}}` ends it with exit 1: `bad-token` and `missing-permission` (its `permission` is added to the message) go back to the token, `name-taken` and `missing-answer` to the names, anything else offers Start again.

## Times on the PC

- Clean desktop build (configure, core, bridge, QML): about 60 s cold, 20 s with sccache warm.
- A QML edit: about 3 s (the bridge is untouched).
- `ui/bin/test`: about 1,000 tests in parts of a few seconds, 16 at once (`P99_UI_JOBS`), each stopped at 30 s (`P99_UI_LIMIT`); a test that films an animation counts frames, not time. No screenshot goldens.
- Android APK: about 85 s clean.

## Package

`ui/bin/package linux|macos`: see `package/README.md`.

## Stills

`ui/bin/stills [<dir>]`: board and card, light and dark, at 2560×1440, 1280×1440, 393×852, 852×393 and 1032×1376, into `tmp/ui-stills/` with `contact-light.png` and `contact-dark.png`. They are for looking at; no test compares them.

`PARITY.md` lists every feature of the old window and the web board, with its state here.

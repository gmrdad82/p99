# Notices for the P99 app (ui/)

## Fonts

- **Inter** 4.001, by Rasmus Andersson and the Inter Project Authors, under the SIL Open Font License 1.1. Bundled as "P99 Sans" (`qml/P99/fonts/sans*.ttf`).
- **JetBrains Mono** 2.211, by the JetBrains Mono Project Authors, under the SIL Open Font License 1.1. Bundled as "P99 Mono" (`qml/P99/fonts/mono.ttf`).
- **P99 Mark** (`qml/P99/fonts/mark.ttf`) is P99's own icon as a font of two shapes, made from `qml/P99/marks/p99-icon-round.png` by `bin/mark-font`.

The licence text and both copyright lines are in `qml/P99/fonts/OFL.txt`, shipped beside the fonts.

## Qt

The app links Qt 6 (QtCore, QtGui, QtQml, QtQuick, QtQuick.Controls, QtQuick.Layouts, QtQuick.Effects, QtQuick.Dialogs on desktops, Qt.labs.platform on phones, QtSvg, QtNetwork, QtMultimedia on Linux and Windows) under the GNU Lesser General Public License v3, unchanged: dynamically on Linux, macOS, Windows and Android, statically on iPhone and iPad (below). Qt's source is at https://code.qt.io/.

### The Linux package

The Linux package (`ui/bin/package linux`) carries Qt 6.13.0 from qt.io's `gcc_64` build, unchanged, as shared libraries in `lib/` beside `p99-app`, with its plugins in `plugins/` and its QML modules in `qml/`. Every Qt file in it is offered under LGPL-3.0-only (or GPL-2.0 or GPL-3.0, or Qt's commercial licence), as Qt's own SBOM says; no GPL-only Qt module (the Wayland compositor, its buffer integrations, Qt Quick 3D and others) is in it. The libraries:

- Qt 6.13.0, LGPL-3.0-only: Qt6Core, Qt6Gui, Qt6DBus, Qt6Network, Qt6OpenGL, Qt6Qml, Qt6QmlMeta, Qt6QmlModels, Qt6QmlWorkerScript, Qt6Quick, Qt6QuickControls2, Qt6QuickControls2Basic, Qt6QuickControls2BasicStyleImpl, Qt6QuickControls2Impl, Qt6QuickTemplates2, Qt6QuickDialogs2, Qt6QuickDialogs2QuickImpl, Qt6QuickDialogs2Utils, Qt6QuickEffects, Qt6QuickLayouts, Qt6QuickShapes, Qt6LabsFolderListModel, Qt6Svg, Qt6Multimedia, Qt6WaylandClient, Qt6XcbQpa;
- the Qt plugins in `ui/package/linux/plugins.txt` (xcb, Wayland with xdg-shell, its EGL client and two decorations, offscreen, compose and IBus input, the desktop portal theme, JPEG, GIF and SVG images, sound) and the QML modules the import scan finds, each LGPL-3.0-only;
- ICU 73 (`icudata`, `icui18n`, `icuuc`), which Qt uses, under the Unicode licence;
- FFmpeg's shared libraries, unchanged, as Qt Multimedia's build carries them, under LGPL-2.1-or-later: they record and play voice notes, and any of them can be replaced in `lib/`. Their source is at https://ffmpeg.org/ and in Qt's SBOM for Qt Multimedia.

The package carries the licence texts in `licenses/` (`LGPL-3.0-only.txt`, `GPL-3.0-only.txt`, `ICU.txt`) and Qt's SBOMs for the five Qt repositories it takes from in `licenses/qt/`, which name every third-party part inside those Qt libraries with its licence.

Relinking: `p99-app` loads Qt from `lib/` beside it at run time (its RUNPATH is `/lib`), so any of those libraries can be replaced with your own build of Qt 6.13, changed or not, by putting it in `lib/` or on `LD_LIBRARY_PATH`. The app itself, with its Rust part, is built from this repository's source, which is MIT, so it can also be rebuilt and linked against a changed Qt with `ui/bin/package linux` and `P99_QT=<your Qt>`. Qt 6.13.0's source is at https://download.qt.io/official_releases/qt/6.13/6.13.0/ and https://code.qt.io/.

### The Windows package

The installer (`ui/bin/package windows`) carries Qt 6.12.1 from qt.io's `win64_mingw` build, unchanged, as DLLs beside `p99-app.exe`, with its plugins in `plugins/` (those in `ui/package/windows/plugins.txt`) and its QML modules in `qml/`, under LGPL-3.0-only as on Linux, and FFmpeg's DLLs as Qt Multimedia's build carries them, under LGPL-2.1-or-later. Beside them are the compiler's own libraries: `libgcc_s_seh-1.dll` and `libstdc++-6.dll` (GPL-3.0 with the GCC Runtime Library Exception 3.1) and `libwinpthread-1.dll` (MIT, the mingw-w64 project). `licenses/` holds the licence texts and Qt's SBOMs. Any of those DLLs can be replaced in the folder P99 is installed in, and the app can be rebuilt against a changed Qt with `ui/bin/package windows`. Qt 6.12.1's source is at https://download.qt.io/official_releases/qt/6.12/6.12.1/ and https://code.qt.io/.

The installer is made with NSIS 3.13, under the zlib licence, whose small program and plug-ins are part of it.

### The macOS app

P99.app (`ui/bin/package macos`) carries Qt 6.13's frameworks, unchanged, as `macdeployqt` deploys them into `Contents/Frameworks` and `Contents/PlugIns`, with the LGPL-3.0 and GPL-3.0 texts and Qt's SPDX files in `Contents/Resources/licenses`. `p99-app` loads them at run time, so any of them can be replaced with your own build of Qt 6.13; because the bundle is signed, re-sign it ad hoc (`codesign --force --deep -s - P99.app`) after a change. The app can also be rebuilt from this repository against a changed Qt with `ui/bin/package macos` and `P99_QT=<your Qt>`.

### The Android app

The APK carries Qt 6.13's libraries for Android, unchanged, as shared libraries (`lib/<abi>/libQt6*.so`) that the app loads at run time. It is rebuilt against a changed Qt with `ui/bin/package android` and `P99_QT_ANDROID=<your Qt>`.

### Push on Android (Firebase)

An Android build made with `P99_GOOGLE_SERVICES` (`docs/push.md`) also carries Firebase Cloud Messaging, `com.google.firebase:firebase-messaging` 25.0.1, and what it pulls in, from Google's Maven repository, unchanged:

- under the Apache License 2.0: firebase-messaging, firebase-common, firebase-components, firebase-annotations, firebase-datatransport, firebase-encoders, firebase-encoders-json, firebase-encoders-proto, firebase-installations, firebase-installations-interop, transport-api, transport-backend-cct and transport-runtime (Google), with the AndroidX and Kotlin libraries, Okio, javax.inject, JSpecify and Guava's listenablefuture that they use;
- under the Android Software Development Kit License (https://developer.android.com/studio/terms), not open source: Google Play services' play-services-base, play-services-basement, play-services-cloud-messaging, play-services-stats and play-services-tasks, and firebase-iid-interop and firebase-measurement-connector. Firebase Messaging needs them on every Android phone; a build without `P99_GOOGLE_SERVICES` carries none of them.

### The iPhone and iPad app

Qt for iOS is linked statically, so the app and Qt are one binary. LGPL-3.0 §4(d) asks that you can relink the app with a changed Qt: the whole app, its Rust part included, is built from this repository's MIT source, and `ui/package/ios/device` builds and signs it against any Qt 6.13 for iOS you name in `P99_QT` (`ui/package/README.md`), for a device registered to your own Apple developer account. Qt 6.13.0's source is at https://download.qt.io/official_releases/qt/6.13/6.13.0/.

## Build and Rust

- **CXX-Qt** 0.10 (cxx-qt, cxx-qt-lib, cxx-qt-build, cxx-qt-cmake) by KDAB, MIT or Apache-2.0.
- **Corrosion** v0.5.2, MIT, fetched by cxx-qt-cmake at build time; nothing of it ships.
- **pito_notify** 1.1.0 by Catalin Ilinca, MIT: desktop notices (D-Bus on Linux; on macOS with objc2, objc2-foundation, objc2-user-notifications and block2 by Mads Marquart, MIT; on Windows with the `windows` crate by Microsoft, MIT or Apache-2.0).
- Every Rust crate linked into the app (through `p99-core` and the bridge, on each platform) is listed with its licence text in the repository's `NOTICE`.

## Marks

The Claude mark (`qml/P99/marks/claude-code.svg`) is the Claude Code logo, a mark of Anthropic, shown beside work done through Claude Code; the drawing is traced from Wikimedia Commons' "File:Claude_Code_loGO.png", dedicated to the public domain under CC0 1.0. The OpenAI mark (`qml/P99/marks/openai.svg`, drawn from `qml/P99/Agents.js`) is OpenAI's blossom, a trademark of OpenAI, shown beside work done through an OpenAI agent; the path is Wikimedia Commons' "File:OpenAI logo 2025 (symbol).svg", marked there as in the public domain. The P99 logo is © Catalin Ilinca and outside the MIT licence (`TRADEMARKS.md`).

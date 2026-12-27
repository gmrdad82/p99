# Google Play: the internal test

P99 reaches Android phones through Google Play's internal testing track: up to 100 testers, each opted in with their Google account, who install and update the app from the Play Store. This page is the owner's checklist: the one key to make, the one command to build, and the Play Console steps. Checked against Google's pages on 20 December 2026; each rule names its source.

## Build the bundle

```sh
<your secret runner> P99_UPLOAD_KEYSTORE P99_UPLOAD_STORE_PASSWORD -- ui/bin/package android-bundle
```

(Any secret runner works: the command reads `P99_UPLOAD_KEYSTORE`, the keystore as base64 or as a path to the file, and `P99_UPLOAD_STORE_PASSWORD`; `P99_UPLOAD_KEY_PASSWORD` and `P99_UPLOAD_KEY_ALIAS`, default `upload`, only when the key differs from what the command below makes.)

It writes `tmp/package/android/out/<android version>/p99-app-v<android version>-<code>-android.aab`, the file to upload, and beside it the `.apks` set bundletool made from it. It needs the mobile kit in `~/.local/opt/p99-mobile` (`ui/package/README.md`) and bundletool at `~/.local/opt/p99-mobile/bundletool/bundletool.jar`: Google's `bundletool-all-1.18.3.jar` from https://github.com/google/bundletool/releases, checked against the sha256 GitHub publishes for it (`a099cfa1543f55593bc2ed16a70a7c67fe54b1747bb7301f37fdfd6d91028e29`, read from https://api.github.com/repos/google/bundletool/releases/latest).

Without those two variables it signs with a throwaway key it makes in `tmp/package/android/` and names the file `…-THROWAWAY-KEY.aab`. That proves the build and nothing else: **never upload it.** For a new app, "The key you use to sign your first release becomes your upload key" (https://developer.android.com/studio/publish/app-signing).

What the command makes and checks, and why:

| What | Rule | Source |
|---|---|---|
| An Android App Bundle, not an APK | "From August 2021, new apps are required to publish with the Android App Bundle on Google Play." | https://developer.android.com/guide/app-bundle |
| arm64-v8a, and armeabi-v7a when the kit has it | The kit has only arm64-v8a (and x86_64, for the emulator), so the bundle carries arm64-v8a: every current 64-bit phone. | — |
| Target API 37, minimum 35 (`ui/CMakeLists.txt`) | "New apps and app updates must target Android 16 (API level 36) or higher to be submitted to Google Play" (since 31 August 2026). | https://developer.android.com/google/play/requirements/target-sdk |
| Native libraries aligned at 16 KB, and the zip too | "all apps targeting Android 15 (API level 35) and higher must support 16 KB memory page sizes on 64-bit devices". NDK r28 and later align at 16 KB by default; the kit's NDK is r30 and Qt 6.13's libraries are built so too, so no linker flag is needed. The command fails when any 64-bit `.so` has a LOAD segment under `2**14` (`llvm-objdump -p`) or when `bundletool dump config` lacks `PAGE_ALIGNMENT_16K`. | https://developer.android.com/guide/practices/page-sizes |
| versionCode = `1009000 + B` of `android-build` B, a counter above every code the old `X × 1000000 + Y × 1000 + B` gave (the 1.8 draft was 1008001); Android 1.0.0 with B = 2 is 1009002 | "A positive integer"; "each successive release of your app uses a greater value"; "You can't upload an APK to the Play Store with a `versionCode` you have already used"; at most 2100000000. The first 1.0 was 1000000, above the 1 every 5.0.x APK carried; 1.0 with `android-build = 1` is 1000001, and every upload bumps `android = ` or `android-build = ` in `ui/package/versions`. With the upload key the command refuses a tree with changes, so one code is one commit. Upload only from main. | https://developer.android.com/studio/publish/versioning |
| versionName = `android = ` in `ui/package/versions` | Android is one of P99's five lanes, each with its own version, released on its own (`ui/package/README.md`). | — |
| Not debuggable | A release build: `androiddeployqt --release` and Gradle's release type; the command fails if the merged manifest says `debuggable`. "set the release build to `isDebuggable = false`" | https://developer.android.com/studio/publish/preparing |
| Two permissions, `INTERNET` and `RECORD_AUDIO` | The Rust core's HTTPS to each space, and voice notes (asked the first time a person records one; the microphone isn't required, `android:required="false"`). The manifest drops what Qt adds: `WRITE_EXTERNAL_STORAGE` (Qt Core; files are picked with the system picker) `ACCESS_NETWORK_STATE` (Qt Network's network-information backend, which P99 never loads) and androidx.core's own signature permission `com.pitomd.p99.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` (used only below Android 13; P99 starts at Android 15). Neither needs a Play declaration either way; the command fails if the merged manifest asks for anything else. | https://support.google.com/googleplay/android-developer/answer/14115180 |
| The P99 icon and the label "P99" | The adaptive launcher icon from `ui/android/res/` and `QT_ANDROID_APP_NAME`. | — |
| Signed with `jarsigner` | "You can't use `apksigner` to sign your app bundle." | https://developer.android.com/build/building-cmdline |
| `bundletool validate`, then `build-apks` and `get-size total` | bundletool's estimate of the download per device: for 5.0.0 the bundle is 37.6 MB and an arm64 phone downloads about 29 MB, far under every limit. Play's limits count the compressed download: 500 MB for the base module, 4 GB for everything installed; above 200 MB, people on mobile data see a warning. | https://support.google.com/googleplay/android-developer/answer/9859372 |

## Push (Firebase)

To ship push to Android, build the bundle with the Firebase project's `google-services.json` (`docs/push.md`, Android):

```sh
P99_GOOGLE_SERVICES=/path/to/google-services.json <your secret runner> P99_UPLOAD_KEYSTORE P99_UPLOAD_STORE_PASSWORD -- ui/bin/package android-bundle
```

Without it the bundle has no push and asks for `INTERNET` and `RECORD_AUDIO` alone, as above. With it the command allows exactly these permissions and fails on any other: `INTERNET`, `RECORD_AUDIO`, `POST_NOTIFICATIONS` (the app's own, asked after sign-in), and what Firebase Messaging's manifest adds, `ACCESS_NETWORK_STATE`, `WAKE_LOCK` and `com.google.android.c2dm.permission.RECEIVE`. None is among those Play asks a declaration for.

The Data safety form gains **Audio files: Voice or sound recordings**, from voice notes. They are collected, not shared; used only for App functionality; sent encrypted to the space the comment is on; optional, because a person can always type; and deleted with the card.

For the Data safety form (due at the closed test, above), a build with push collects one more thing: **Device or other IDs**, the Firebase registration token. It is collected, not shared; it is used only for App functionality (to deliver the person's own notifications); it is sent encrypted (HTTPS to the space's Worker, which keeps it in its own D1 database, and to Firebase); it is required for push but push itself is optional (the person can refuse the notifications prompt); and it is deleted at sign-out, by `p99 devices remove`, and when Firebase says the token is gone (https://support.google.com/googleplay/android-developer/answer/10787469). Google Play services, which Firebase Messaging uses on the phone, is Google's own and is described in Google's privacy policy, not P99's.

## The upload key (the owner makes it once)

Play signs what it delivers with an app signing key Google makes and keeps (Play App Signing, mandatory for new apps). The owner signs each upload with an upload key: "an RSA key of 2048 bits or more", valid "for at least 25 years" (https://developer.android.com/studio/publish/app-signing, https://support.google.com/googleplay/android-developer/answer/9842756). A lost upload key can be reset by Google; the app signing key never leaves Google.

Make it outside the tree, then keep it only in the password manager:

```sh
keytool -genkeypair -v -keystore p99-upload.p12 -storetype PKCS12 -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=P99 upload key"
```

keytool asks for the keystore password (a PKCS12 keystore has one password for the store and the key). Then store two secrets and remove the local file:

| Secret | Variable | Holds |
|---|---|---|
| `p99-upload-keystore` (a base64 key) | `P99_UPLOAD_KEYSTORE` | the file `p99-upload.p12`, kept as a file in the password manager |
| `p99-upload-password` | `P99_UPLOAD_STORE_PASSWORD` | its password |

## Play Console: the first internal release

1. **Create the app.** Home > Create app: app name `P99`, default language, App, Free, the contact e-mail, then accept the Developer Program Policies with the US export laws and the Play App Signing terms (https://support.google.com/googleplay/android-developer/answer/9859152). Where it asks for the package name, it is `com.pitomd.p99`; it can never change.
2. **Testers.** Test and release > Testing > Internal testing > Testers: Create email list, name it (for example `P99 testers`), add each tester's Google account address, Save; tick the list; give a feedback e-mail or URL; Save. Copy the link under "How testers join your test" (https://support.google.com/googleplay/android-developer/answer/9845334).
3. **Release.** Same page > Create new release. Keep "Signing by Google Play" with Google's key. Upload the `.aab` from the command above; the release name fills in as `<code> (<version>)`; write the release notes; Next; fix any error it lists; Save; Start rollout to Internal testing (https://support.google.com/googleplay/android-developer/answer/9859348).
4. **Testers join.** Send them the link. Each opens it on the phone, signed in with the address on the list, taps Accept, then the Google Play link to install. The first link "can take several hours to become available to testers", and the Play page shows a temporary name for up to 48 hours. A phone that has a debug build from `ui/bin/package android` must uninstall it first: Play's build is signed with another key.
5. **Updates.** Bump `android = ` (or `android-build = ` for another build of the same version) in `ui/package/versions`, add its `## Android <version>` section to `CHANGELOG.md`, commit, build again (a new versionCode), Create new release on the same track, upload, roll out. Testers get it as a Play update.

## What blocks an internal release, and what doesn't

Before the first rollout:

- **The app's creation fields** above, and the three declarations accepted there.
- **Device check, personal accounts:** "personal account owners must verify access to an Android device using the Play Console mobile app before publishing apps", on a non-rooted phone with Android 10 or later (https://support.google.com/googleplay/android-developer/answer/6112435, https://support.google.com/googleplay/android-developer/answer/14316361). Google doesn't say whether an internal release counts as publishing; do it once anyway.
- **The account's trader declaration**, already made at registration (Account details > About you; https://support.google.com/googleplay/android-developer/answer/17594752).
- **Anything else the Dashboard names.** If "Create new release" is greyed out, Google says to "complete any outstanding setup tasks listed on your Dashboard page" (https://support.google.com/googleplay/android-developer/answer/9845334); no Google page lists which, so fill only what it names.

Not needed for the internal track:

- Google's table of tracks gives the internal test's requirements as "None", against "Complete app setup" for a closed test: "You can start an internal test before completing app setup" (https://support.google.com/googleplay/android-developer/answer/14151465).
- So the store listing (descriptions, icon, feature graphic, screenshots), the content rating, the target audience, the privacy policy, app access, ads and the other App content declarations wait for the closed test. Apps only on internal testing "don't need to complete the Data safety form" (https://support.google.com/googleplay/android-developer/answer/10787469).
- Review: "Internal tests might not be subject to standard Play policy or security reviews."
- The personal account's 12 testers for 14 days gate production only, not internal testing (https://support.google.com/googleplay/android-developer/answer/14151465).

Another way, for one build to a few people: internal app sharing takes any signing key and reused versionCodes, and reaches up to 100 users by link (https://support.google.com/googleplay/android-developer/answer/9844679). The internal test is the one that updates through Play and leads to the closed test.

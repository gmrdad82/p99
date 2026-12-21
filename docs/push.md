# Push notifications

The P99 app on iPhone, iPad and Android phones and tablets can show a banner when something happens to the person: someone mentions them, assigns them a card, replies to or reacts to their comment, or does something to a card that is theirs (one they filed, are assigned, commented on or moved). A new card reaches them only when it is for them or mentions them. Their own actions, and their agent's, never do. The banner is silent: no sound and no badge. Its title is who did what, by first name ("Grace mentioned you"), and its text the card's key and title ("BUG-12 · Checkout button does nothing"), so a short banner cuts neither; a tap opens the card. Several changes to one card collapse into one banner.

The space's Worker sends each banner straight to Apple's push service for an iPhone or iPad, and to Firebase Cloud Messaging for an Android device. Nothing else sits in between, and nothing reaches the space that the person's code does not already reach: a card in a project their code doesn't reach never notifies them.

## What the owner of a space sets up

Each platform is set up on its own: a space with only Apple's key pushes to iPhones and iPads, one with only Firebase's key to Android devices.

### iPhone and iPad

Push needs a key from Apple's developer account for the app's team, once per space:

1. In the Apple developer account, under Keys, make a key with Apple Push Notifications service (APNs) enabled. Download its `.p8` file (Apple offers it once) and note its Key ID and the Team ID.
2. Put the three in the space's config, the key through a source like any other secret (`docs/secrets.md`):

   ```toml
   [spaces.main]
   apns_key = "secret:main.apns_key"   # or { file = "~/.config/p99/apns.p8" }
   apns_kid = "ABC123DEFG"             # the Key ID
   apns_team = "TEAM123456"            # the Team ID
   ```

3. Run `p99 deploy --space main`. It hands the Worker the secrets `APNS_KEY`, `APNS_KEY_ID` and `APNS_TEAM_ID` and says so. Set all three or none: two of them alone is refused.

Without them a space works as before and sends nothing. One key serves every space of the same app.

### Android

Android push goes through Firebase Cloud Messaging (its HTTP v1 API), and needs two files from one Firebase project: `google-services.json`, which goes into the app when it is built, and the service account's key, which goes into the space's config. Once, in the Firebase console (https://console.firebase.google.com):

1. Add a project (Google Analytics is not needed).
2. In it, add an Android app with the package name `com.pitomd.p99`, and download its `google-services.json`. Keep it out of the repository (`.gitignore` names it); it is not a secret, but it names the project.
3. Under Project settings > Service accounts, choose Generate new private key. The JSON file it downloads (`type` `service_account`, with `project_id`, `client_email` and `private_key`) is a secret: keep it where your other P99 secrets are.

Then:

4. Build the app with the first file, by its path:

   ```sh
   P99_GOOGLE_SERVICES=/path/to/google-services.json ui/bin/package android arm64-v8a   # or android-bundle for Google Play
   ```

   Without `P99_GOOGLE_SERVICES` the app builds and runs as before, with no push. With it, the build takes Firebase Messaging from Google's Maven repository and writes the project's ids into the app's resources; the file itself is not copied into the APK or the build folder.
5. Put the second in the space's config, through a source like any other secret (`docs/secrets.md`):

   ```toml
   [spaces.main]
   fcm_key = "secret:main.fcm_key"   # or { file = "~/.config/p99/fcm.json" }
   ```

6. Run `p99 deploy --space main`. It reads `project_id`, `client_email` and `private_key` from the key and hands the Worker the secrets `FCM_KEY`, `FCM_PROJECT_ID` and `FCM_CLIENT_EMAIL`, and says so; a file that is not a service account's key is refused. One key serves every space of the same Firebase project.

To test on a phone: install the APK built with `P99_GOOGLE_SERVICES` (`adb install -r …`), sign in, and allow notifications when Android asks. `p99 devices` then lists the phone as `android`. Have someone else in the space mention you in a comment on a card, with the app closed and again with it open: a silent banner shows each time, and tapping it opens the card. `p99 devices remove <id>` stops it.

## Devices

The app asks for permission to notify after the person signs in, never at first launch (on Android 13 and later this is the system's notifications prompt). Once they allow it, the app registers its device with every space they are in, again when the system hands it a new token, and with each space they join later. Signing out removes it from every space.

```sh
p99 devices                 # your devices that get push from this space
p99 devices --json          # {"space","devices":[{"id","platform","environment","bundle","name","token_end","created_at","last_seen"}]}
p99 devices remove 3        # stop push to device 3 (--json: {"space","id","removed"})
```

The list shows only the last six characters of a device's token. A device Apple says is gone (410), or Firebase says is unregistered (404, `UNREGISTERED`), is removed by itself. Each person keeps at most ten devices per space; registering an eleventh drops the one seen longest ago.

## The Worker's side

- `PUT /devices` registers or refreshes the calling person's device: `{"platform":"ios","token":"<hex>","environment":"sandbox|production","bundle":"com.pitomd.p99","name":"…","replaces":"<old token>"}`, or for Android `{"platform":"android","token":"<Firebase registration token>","environment":"production","bundle":"com.pitomd.p99","name":"…"}`. The Android app hands core the environment `fcm`, which core registers as `android` in `production` (Firebase has no sandbox).
- `GET /devices` lists them; `DELETE /devices/<id>` removes one; `POST /devices/forget {"token"}` removes the calling device at sign-out.
- A banner is `{"aps":{"alert":{"title","body"},"thread-id"},"link":"p99://card/<space>/<KEY>","space","key"}`, sent with the topic `com.pitomd.p99`, push type `alert` and the collapse id `<space>/<KEY>`.
- On Android it is one FCM message, `{"message":{"token","notification":{"title","body"},"data":{"link","space","key"},"android":{"priority":"HIGH","ttl":"86400s","notification":{"channel_id":"cards","tag":"<space>/<KEY>","click_action":"com.pitomd.p99.OPEN_CARD"}}}}`, posted to `https://fcm.googleapis.com/v1/projects/<project_id>/messages:send` with an OAuth access token the Worker mints from the service account's key (an RS256 JWT for the scope `https://www.googleapis.com/auth/firebase.messaging`, kept until five minutes before it ends). The app's channel "Cards" is silent and shows no badge; the tag makes a newer banner of a card replace the older one; a tap opens the card. While the app is open it shows the banner itself, as on iPhone.

Each transport is one module (`worker/src/apns.js` for Apple, `worker/src/fcm.js` for Firebase); the rules of who hears what (`worker/src/notify.js`) and the device registry (`worker/src/devices.js`) are the same for every platform.

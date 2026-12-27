# Push notifications

The P99 app on iPhone, iPad and Android phones and tablets shows a banner when a card starts to wait for the person: when it comes onto their own list, Waiting on you, and for the same reasons as that list. One rule holds for everybody, with no setting beside the system's own on and off.

| It notifies the person | When |
| --- | --- |
| a question for them | their agent asks them something on a card, or a plan their agents agreed on waits for their go |
| a mention | a comment names them |
| a reply | someone answers their comment |
| a card to check | a card that is theirs (assigned to them, or filed by them with nobody assigned) comes to Validating with no mark, is assigned to them there, or loses its mark there |
| a due day | a card that is theirs is given a due day by tomorrow, or its due day comes a day away (once, not again on the day) |

Nothing else sends one: no reaction, no plain comment, no move to another lane, no edit, file or mark, no assignment outside Validating, no far due day, no pin, and no new card, also when its text names someone (it isn't on their list). On a card that already waits only a new question, a mention or a reply notifies again, and the new banner takes the old one's place. What the person does by their own hand never notifies them; what their agent does can.

The banner goes away on all the person's devices when the card no longer waits: opened, answered, marked, moved on or marked as read, on any of them. One that was swiped away stays away until something new begins. Mails, webhooks, Slack and Discord posts and what agents hear have their own rules and aren't part of this.

The banner is silent (no sound), shows the picture of the person who did it, and carries **Mark as read** and **Open**. A tap opens the card.

## What a banner says

Every banner has three parts, built once for every platform (`pushContent` in `worker/src/notify.js`):

- **Title:** the card, `KEY · card title`, shortened at a word to 80 characters: `BUG-214 · Checkout button does nothing on the second tap`.
- **Context:** where it lives, `Space · Project`: `Harbor Studio · Checkout` (the space's name, else its handle; a card with no project shows the space alone). Android shows it on the last line of a banner pulled open, iPhone and iPad beside the person's name.
- **Body:** who did what, by first name, then the gist:

| Reason | Body |
| --- | --- |
| question | `Ada ⬡ Codex asks you: Shall I add --csv?` |
| mention | `Grace mentioned you: @ada can you check the totals on a phone?` (the comment's first lines) |
| reply | `Ada replied to you: Agreed, I moved it to the darker ramp.` (the lines it quotes are left out) |
| card to check | `Ada moved it from In progress to Validating`, `Grace assigned it to you in Validating`, `Ada cleared the mark` |
| due day | `Grace set it due tomorrow` (today, tomorrow, yesterday, else `Fri 25 Dec`), `Grace assigned it to you, due tomorrow`; when the day comes near by itself, `Due tomorrow` |

The gist is plain text: markdown is taken out (links keep their words, a picture shows as `[its alt text]`), mentions stay as `@name`, and it keeps at most four lines and 280 characters. A move or a mark set with a note carries the note. A whole message stays well under the 4 KB that FCM and APNs allow.

When one request does several things to a card, each person gets one banner: a question first, then a mention or a reply, then a card to check, then a due day.

### Android

The banner is P99 blue (`#114AFF`), with P99's mark as its status-bar icon, the actor's profile picture as its picture (cut to a circle; their initials on their own colour, the colour of their marble on the web board, when they have no picture or it doesn't arrive within four seconds), and the body in full when it is pulled open. Closed, a banner shows the card's title, then who did what; pulled open it shows the person, the whole card title, what they did and the space and project. Every banner has **Mark as read** and **Open**, and no others: Android's own suggested actions, such as "Open link" for an address in the text, are turned off. Banners group per space under a summary that lists the latest cards; a tap anywhere on a banner opens its card, and a tap on the summary opens the card when it holds one and the app when it holds several; a card's newer banner replaces its older one. Android's settings show one kind for P99, **Waiting on you** (its id is `waits`). It takes the place of the kinds an earlier P99 had (Mentions and replies, Assigned to you, Card updates, Due) and keeps what the person chose for them: the importance, sound and vibration of the first one that was on; off when all of them were off; and when only some were off, what those would have shown stays hidden until the person turns Waiting on you off and on again.

The picture is kept on the phone by person and picture version (the app's cache folder, `p99-faces/`), so a person's picture is fetched once until they change it. The app sets no number of its own: the launcher counts the banners, one for each card, and the summary of a space doesn't count. A banner swiped away no longer counts, though its card still waits.

### iPhone and iPad

iOS shows about four lines of the text, all of it when pressed. Each card is its own thread. P99 sends it as a communication notification: a notification service extension inside the app (`P99 Notifications`, `com.pitomd.p99.notifications`) fetches the actor's picture, or draws their initials on their colour, and iOS shows it in place of the app icon, the way messaging apps do: the person with the space and project on the first line, the card as the conversation's name on the second, then the text without the name repeated. Where iOS refuses that, the picture is attached as the banner's thumbnail instead. Mentions, replies and assignments are time-sensitive (the app carries Apple's Time Sensitive Notifications entitlement), everything else active. Each kind has its category (`p99.mention`, `p99.reply`, `p99.assigned`, `p99.reaction`, `p99.update`, `p99.due`, `p99.report`) with **Mark as read** and **Open**. The app icon's badge is the number of waiting cards.

### When an agent acted

The name carries the agent's sign (`Ada ✻`, `Ada ⬡ Codex`), the push names the agent (`agent`, `claude` or `openai`), and both apps draw that agent's own mark on a white disc over the person's face. A space or a shared sign-in on an older version sends no `agent`: the sign in the name stays and the face has no mark.

### Mark as read

Mark as read marks that one card read for the person, the same as swiping it away on their waiting list (`p99 cards --waiting`): it leaves the list until something new happens to it for them (a new mention, reply or ask, a lane change, a new due day). On a card that wasn't waiting for them it changes nothing but the banner. The phone does it in the background without opening P99, and the banner goes at once.

Reading a card on one device clears it on the person's others: the Worker sends their other devices a quiet message, which on Android removes the card's banner and on iPhone and iPad sets the badge and, when iOS wakes the app for it, removes the card's banner. The same message goes out whenever a card stops waiting for the person: answered, marked, moved out of Validating, given a later due day, deleted. Nothing else is sent, except that an iPhone or iPad also gets its new badge when the list changes with nothing to tell; a device iOS doesn't wake drops the banner when P99 next opens and its list no longer holds the card.

Every message carries `at`, the time the Worker read the card's state. A phone keeps the newest `at` it handled for each card, also across restarts: a banner that isn't newer, such as a repeat or a late one, isn't shown, and a removal older than the banner on screen leaves it. A message with no `at`, from a space or a shared sign-in on an older version, is handled as it comes.

### The badge

The badge is the number of cards waiting for the person, counted by the Worker with the same rule as `p99 cards --waiting` and the app's waiting list: cards in Validating with no ✓ or ✗ yet that are assigned to them (or that they filed, when nobody is assigned), cards that mention them or ask them, open cards with a due day that they are assigned, or filed with nobody assigned, and the cards they pinned, less the ones they marked read, and only cards in projects they reach. Each push carries the count for its space. On iPhone and iPad a push sets the count of its own space, so a person in several spaces sees that space's count until they open P99; when P99 opens, and whenever its waiting list changes (a card read, pinned, answered), it sets the badge to the whole waiting list across every space. Android ignores the number: there the icon counts the banners ([above](#android)). An Android app from before this rule still shows it.

### Pictures and Mark as read without a key

A push never carries a key, a session or an e-mail address. What it carries instead is only good for one thing, for a day:

- **The picture** is a link to `/_p99/push/face/<person>/<version>/<until>/<signature>`. The signature is an HMAC-SHA256 over the person's picture and its version and the end of the day it is good for, with a key the Worker derives from its own `CODE_PEPPER` secret (the one `p99 deploy` already manages) under the label `p99 push face`. The route checks the signature and the time and nothing else: it reads no D1 row and serves that one stored picture (at most 256 KB; the web board and the apps store 256 × 256) with `nosniff` and a sandboxing CSP. A changed picture has a new version, so an old link finds nothing, and the phone falls back to the initials.
- **Mark as read** carries `read`, `<card>.<until>.<signature>`, an HMAC under the label `p99 push read` over the person's e-mail, the card and the end of its day, and `read_url`, `/_p99/push/read`. The phone posts `{"key","token","device"}` there, `device` being its own push token. The Worker finds the device by its token (only a signed-in device is in the list), checks the signature against that device's person, the card against the key and the time, and that the person's code still reaches the card. An expired token is refused with 410, any other mismatch with 403. It marks only that card, only for that person.

A space that holds its own push keys sends each banner straight to Apple's push service for an iPhone or iPad, and to Firebase Cloud Messaging for an Android device, with nothing in between. A space with no key of its own sends through the shared sign-in ([below](#a-space-with-no-keys)). Either way nothing reaches a person that their code doesn't already reach: a card in a project their code doesn't reach never notifies them.

## A space with no keys

The published P99 apps take banners only from the Apple and Firebase keys of their publisher, which no one else holds. So a space set up with `p99 setup` on your own Cloudflare account, with no key of its own, sends its banners through the shared sign-in it linked itself to (`p99 spaces link`; [privacy.md](privacy.md#the-shared-sign-in)). There is nothing to set up.

**Who gets a banner.** A person gets one from such a space when all of these hold:

- the space is linked to the shared sign-in by itself, as a new `p99 setup` does. A space linked with `P99_PROFILES`, and a space that isn't linked, send nothing without keys of their own;
- the person signed in to the P99 app on that phone at the shared sign-in, with their own e-mail, and allowed notifications. The app registers the phone there, under that sign-in, and proves it holds the phone's push token ([below](#proof-that-the-phone-holds-its-token)). Android 1.0.10 and iOS 1.0.10 are the first apps that do; an older app gets no banner from a space with no keys;
- the person accepted the space's invitation at the shared sign-in. An invitation that still waits, or was declined, gets nothing;
- the phone is signed in to the space too, with the code that space issued, as for any banner.

**What passes through.** For each banner the space's Worker posts to the shared sign-in: the phone's push token, the card's key, the banner's title, context and body (the card's title, the space and project names and the first lines of the comment, as [above](#what-a-banner-says)), the first name, initials, colour and username of the person who did it, the signed link to their picture, the Mark as read token and address, the badge number and the time (`at`). The quiet message that clears a card on a person's other devices carries the token, the card's key, the badge number and the time only. No e-mail address, code or session is sent.

**Only accepted phones are posted.** The shared sign-in's answer to the space's member-list call (`POST /id/link/seats`, signed with the link key) carries `accepted`: the e-mails, among those the space sent, that accepted it. The space keeps them in its `settings` (`link_accepted`, outside its backups) and posts a banner only for a phone whose person is among them; the others get the outcome `unaccepted` and their tokens stay in the space. When a banner is due for someone not among them the space sends its member list again first, up to 200 times a day and then once in 15 minutes, so a person who has just accepted is reached. An answer without `accepted` (an older shared sign-in) makes the space post every phone, and an older space Worker does that anyway; the shared sign-in still refuses a phone whose person didn't accept.

**Nothing is kept.** The shared sign-in's Worker checks that the token is a phone registered there by someone who accepted this space, rebuilds the banner from those fields with the space's handle, name and address as it holds them, signs it with its own keys and hands it to Apple or Google. The words are in its memory for that one call. It writes no token and no text to its database or its log; it keeps counts only. It tells the space which tokens Apple or Google call dead, and which banners it didn't send, with no reason.

**Limits.** 2,000 banners a day for a space, 60 an hour for one phone, 25 a call. Past them banners are dropped, not queued.

**When it stops.** A person who declines the space or is taken off its member list gets no more. If the shared sign-in refuses the space (its link is held or gone, it has no keys, or the space is over its day), the space's Worker stops asking for an hour and then tries again; cards, comments and mail go on as before. A phone over its hour doesn't stop the others.

### Proof that the phone holds its token

A push token is no secret to a space: every space a phone signed in to holds it. So the shared sign-in registers a token for a person only after the phone itself answers for it.

1. The app sends its token on its sign-in (`PUT /id/api/device`). The shared sign-in holds that as unproved, answers `202 {"registered":false,"proving":true,"platform","environment"}` and pushes one message to that token: a challenge, 43 random characters, good once and for 10 minutes. It keeps a keyed hash of the challenge, never the challenge.
2. The message shows nothing: no banner, no sound, no badge. On iPhone and iPad it is a background push (`{"aps":{"content-available":1},"type":"prove","challenge"}`, push type `background`, priority 5), read while the app is open. On Android it is a data-only message (`{"type":"prove","challenge"}`, normal priority, 10 minutes to live) that the app's messaging service hands on without building a banner; one that arrives before the app's window is up waits in memory for it.
3. The app posts the challenge back with its token on the same sign-in (`POST /id/api/device/prove`). Only then is the token registered for that e-mail, and only from then does a banner reach it.

What follows from it:

- someone who knows a phone's token and registers it under their own e-mail never sees the challenge, so nothing is registered and nothing is delivered. The challenge they caused reaches the owner's phone, whose app sends it back on the owner's own sign-in, where it matches nothing;
- an unproved registration is kept apart, per sign-in, so it never stands in the way of anyone else registering the same token, and it is gone after its 10 minutes;
- a proof always wins: a token proved under a new e-mail leaves the e-mail that held it (the phone changed hands). No registration answers 409 any more;
- a phone its person already proved is refreshed at each launch with no new challenge, from any sign-in of that person;
- a challenge is pushed at most 4 times a day for one person, and at most 3 of them for one token, and asking again for the same phone within a minute pushes nothing. Past that the answer is 429 and the app asks again at a later launch. Challenges are counted per person and per person and token together, never per token alone, so nobody else's tries use up the owner's share: whoever else knows the token spends only their own 3, and the owner's phone still registers the same day;
- a shared sign-in with no push key for the phone's platform can push no challenge: it answers 503 and registers nothing;
- an app older than Android 1.0.10 or iOS 1.0.10 doesn't register at the shared sign-in at all, and a build that registers but can't answer a challenge stays unproved. Neither gets a banner from a space with no keys. A space with keys of its own is untouched: its devices are registered with the space, under the code the space issued.

**To send without the shared sign-in**, give the space keys of its own, below. That needs an app built under your own Apple team and Firebase project: the published apps take banners from their publisher's keys only. A platform the space holds a key for is sent by the space itself and never through the shared sign-in; the other platform still is.

## What the owner of a space sets up

Each platform is set up on its own: a space with only Apple's key pushes to iPhones and iPads itself, one with only Firebase's key to Android devices.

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

Apple can limit a key to one environment and to chosen topics. A key for production and the topic `com.pitomd.p99` is enough: every build the scripts put on a device, from `ui/package/ios/device`, TestFlight or the App Store, registers in production, and `com.pitomd.p99` is the only topic P99 sends to.

Without them a space works as before, and sends nothing to iPhones and iPads unless it is linked to the shared sign-in by itself ([above](#a-space-with-no-keys)). One key serves every space of the same app.

### Android

Android push goes through Firebase Cloud Messaging (its HTTP v1 API), and needs two files from one Firebase project: `google-services.json`, which goes into the app when it is built, and the service account's key, which goes into the space's config. Once, in the Firebase console (https://console.firebase.google.com):

1. Add a project (Google Analytics isn't needed).
2. In it, add an Android app with the package name `com.pitomd.p99`, and download its `google-services.json`. Keep it out of the repository (`.gitignore` names it); it isn't a secret, but it names the project.
3. Under Project settings > Service accounts, choose Generate new private key. The JSON file it downloads (`type` `service_account`, with `project_id`, `client_email` and `private_key`) is a secret: keep it where your other P99 secrets are.

Then:

4. Build the app with the first file, by its path:

   ```sh
   P99_GOOGLE_SERVICES=/path/to/google-services.json ui/bin/package android arm64-v8a   # or android-bundle for Google Play
   ```

   Without `P99_GOOGLE_SERVICES` the app builds and runs as before, with no push. With it, the build takes Firebase Messaging from Google's Maven repository and writes the project's ids into the app's resources; the file itself isn't copied into the APK or the build folder.
5. Put the second in the space's config, through a source like any other secret (`docs/secrets.md`):

   ```toml
   [spaces.main]
   fcm_key = "secret:main.fcm_key"   # or { file = "~/.config/p99/fcm.json" }
   ```

6. Run `p99 deploy --space main`. It reads `project_id`, `client_email` and `private_key` from the key and hands the Worker the secrets `FCM_KEY`, `FCM_PROJECT_ID` and `FCM_CLIENT_EMAIL`, and says so; a file that isn't a service account's key is refused. One key serves every space of the same Firebase project.

To test on a phone: install the APK built with `P99_GOOGLE_SERVICES` (`adb install -r …`), sign in, and allow notifications when Android asks. `p99 devices` then lists the phone as `android`. Have someone else in the space mention you in a comment on a card, with the app closed and again with it open: a silent banner shows each time, with the card, the space and project and the comment, and tapping it opens the card. `p99 devices remove <id>` stops it.

## Links that open the app

The web board's blue strip, Open in the app, opens the installed app at the board or card on screen through a `p99://` link: `p99://card/<space>/<KEY>` or `p99://board?space=<space>`. The Linux and Mac apps, the Android app and the iPhone and iPad app all register `p99://`.

On a phone or tablet an address of the shared board, `https://p99.pitomd.com/<space>` or `https://p99.pitomd.com/<space>/<KEY>`, tapped in mail, chat or another app opens the P99 app when it is installed, and the browser when it isn't. The shared board's host answers for that: `/.well-known/assetlinks.json` names the Android app and the certificates its builds are signed with, and `/.well-known/apple-app-site-association` names the Apple app. The Android app declares the host with `autoVerify`; the iPhone and iPad builds carry the Associated Domains entitlement `applinks:p99.pitomd.com`, which the build steps add when the capability is on for the app's identifier and say so when it is off. A desktop browser can't tell whether the app is installed, so there the strip is the way in.

## Devices

The app asks for permission to notify after the person signs in, never at first launch (on Android 13 and later this is the system's notifications prompt). Once they allow it, the app registers its device with every space they are in, again when the system hands it a new token, and with each space they join later. Signing out removes it from every space.

A phone signed in at the shared sign-in registers its token there too, under that sign-in: at every launch, when it signs in there, and when the person accepts an invitation. That sign-in lasts 30 days, and a phone is reached only while it stands; the app renews it by itself, at start and when it comes back to the foreground, once it is in its last 7 days (`POST /id/api/renew` answers `{"renewed","expires_at"}` and keeps the same sign-in, so the registration stays). Someone who doesn't open the app for 30 days signs in again. The first time, and after a sign-out, the shared sign-in pushes it a quiet challenge that the open app sends back, and the registration counts from that answer ([Proof that the phone holds its token](#proof-that-the-phone-holds-its-token)). That is what lets a space with no keys of its own reach it ([A space with no keys](#a-space-with-no-keys)). Signing out removes the registration before the sign-in ends, and the shared sign-in removes it too when that sign-in signs out; a phone whose sign-in there has run out gets no forwarded banner until it signs in again. A shared sign-in older than this, one that asks for no proof, or one that refuses the phone, changes nothing in the app: the spaces that hold their own keys send as before, and the app asks again at its next launch.

```sh
p99 devices                 # your devices that get push from this space
p99 devices --json          # {"space","devices":[{"id","platform","environment","bundle","name","token_end","created_at","last_seen"}]}
p99 devices remove 3        # stop push to device 3 (--json: {"space","id","removed"})
```

The list shows only the last six characters of a device's token. A device Apple says is gone (410), or Firebase says is unregistered (404, `UNREGISTERED`), is removed by itself, also when the shared sign-in passes that answer on. A device the shared sign-in didn't send to stays in the list. So does one whose banner Apple refuses because of the key (`BadEnvironmentKeyInToken`, `BadEnvironmentKeyIdInToken`, `TopicDisallowed`, `InvalidProviderToken`): that is a fault in the set-up, and the Worker's log names the environment and the topic. Each person keeps at most ten devices per space; registering an eleventh drops the one seen longest ago.

## The Worker's side

- `PUT /devices` registers or refreshes the calling person's device: `{"platform":"ios","token":"<hex>","environment":"sandbox|production","bundle":"com.pitomd.p99","name":"…","replaces":"<old token>"}`, or for Android `{"platform":"android","token":"<Firebase registration token>","environment":"production","bundle":"com.pitomd.p99","name":"…"}`. The Android app hands core the environment `fcm`, which core registers as `android` in `production` (Firebase has no sandbox).
- `GET /devices` lists them; `DELETE /devices/<id>` removes one; `POST /devices/forget {"token"}` removes the calling device at sign-out.
- A banner is `{"aps":{"alert":{"title","subtitle","body"},"badge":<n>,"thread-id","category":"p99.<kind>","interruption-level":"time-sensitive|active","mutable-content":1},"link":"p99://card/<space>/<KEY>","space","key","kind","who","initials","face","person","picture","picture_v","read","read_url","at"}`, sent with the topic `com.pitomd.p99`, push type `alert`, priority 10 and the collapse id `<space>/<KEY>`. `person` is the actor's username; `picture` and `picture_v` (the picture's version) are left out when they have no picture, `read` and `read_url` when the Worker can't name its own address. The kinds are `mention`, `reply`, `assigned`, `reaction`, `update`, `due` and `report`. `mutable-content` hands every banner to the notification service extension (`ui/ios-notifications/`), which adds the face.
- On Android it is one high-priority FCM data message, `{"message":{"token","data":{"title","subtitle","body","kind","channel","tag":"<space>/<KEY>","group":"<space>","space_name","who","initials","face":"#rrggbb","link","space","key","badge","person","picture","picture_v","read","read_url","at"},"android":{"priority":"HIGH","ttl":"86400s"}}}` (every value a string), posted to `https://fcm.googleapis.com/v1/projects/<project_id>/messages:send` with an OAuth access token the Worker mints from the service account's key (an RS256 JWT for the scope `https://www.googleapis.com/auth/firebase.messaging`, kept until five minutes before it ends). It has no `notification` part, so Android hands it to the app's messaging service even when the app was closed, and the service builds the banner (`P99Push.show` in `ui/android/src/com/pitomd/p99/P99Push.java`): the channel `mentions`, `assigned`, `cards` or `due` (silent), the tag that makes a newer banner of a card replace the older one, the group and summary per space, the picture or the initials, the badge number, and Open and Mark as read (`P99Read`, a broadcast receiver that posts the read and removes the banner). A message from an older Worker, with a `notification` part, still shows, in Card updates.
- A body that would take a message past 4,000 bytes is shortened at its end, so a message always fits the 4 KB that APNs and FCM allow.
- `POST /_p99/push/read` `{"key","token","device"}` answers `{"key","read","badge","cleared"}`: `read` is whether the card was waiting and is now read, `badge` the person's new count, `cleared` how many of their other devices are told. Those get `{"aps":{"badge":<n>,"content-available":1},"type":"read","tag","space","key","at"}` (push type `alert`, priority 5, no collapse id) on iPhone and iPad, and a normal-priority FCM data message `{"type":"read","tag","badge","space","key","at"}` on Android.
- `GET /_p99/push/face/<person>/<version>/<until>/<signature>` serves the picture (`private, max-age` until the link ends).
- A platform with no key on a self-linked space (`PROFILES_LINK=self`, a link key, a shared sign-in address and no profile store key) goes to the shared sign-in instead: `POST <shared sign-in>/id/link/push` with the space's link key and handle, `{"messages":[{"id","token","kind","key","title","subtitle","body","who","initials","face","person","picture","read","read_url","badge","at"}],"v":1}`, at most 25 messages and 256 KB a call, in turn. `id` is the device's id in the space; a quiet clear is `{"id","token","kind":"read","key","badge","at"}`. The answer is `{"results":[{"id","gone":true|false}|{"id","refused":true}],"v":1}`: a gone device is deleted, a refused one is kept. On 401, 404, 503, or 429 for anything but phones over their hour (`code` `device_cap`), the Worker posts nothing more for an hour, held in memory, and plans no banner for that platform meanwhile (`sendAll` in `worker/src/push-links.js`).
- At the shared sign-in (`worker/src/door-id.js`, tables `door_devices` and `door_device_proofs` in `worker/profiles.sql`), all on the person's sign-in there: `PUT /id/api/device` `{"platform","token","environment","bundle","replaces"}` answers `200 {"registered":true,"platform","environment"}` for a token that person already proved, else `202 {"registered":false,"proving":true,"platform","environment"}` after pushing the challenge; `POST /id/api/device/prove` `{"token","challenge"}` answers `200 {"registered":true,"platform","environment"}`, or 403 for a challenge that is wrong, used, expired or another sign-in's; `DELETE /id/api/device` `{"token"}` removes the registration and any waiting proof. 60 of these an hour a person, 4 challenges a day a person, 8 a day a token (`worker/src/caps.js`).

Each transport is one module (`worker/src/apns.js` for Apple, `worker/src/fcm.js` for Firebase); what waits for whom before and after a write (`worker/src/waiters.js`), what a banner says (`worker/src/notify.js`) and the device registry (`worker/src/devices.js`) are the same for every platform.

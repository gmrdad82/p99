# Push notifications

The P99 app on iPhone and iPad can show a banner when something happens to the person: someone mentions them, assigns them a card, replies to or reacts to their comment, or does something to a card that is theirs (one they filed, are assigned, commented on or moved). A new card reaches them only when it is for them or mentions them. Their own actions, and their agent's, never do. The banner is silent: no sound and no badge. Its title is who did what, by first name ("Grace mentioned you"), and its text the card's key and title ("BUG-12 · Checkout button does nothing"), so a short banner cuts neither; a tap opens the card. Several changes to one card collapse into one banner.

The space's Worker sends each banner straight to Apple's push service. Nothing else sits in between, and nothing reaches the space that the person's code does not already reach: a card in a project their code doesn't reach never notifies them.

## What the owner of a space sets up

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

## Devices

The app asks for permission to notify after the person signs in, never at first launch. Once they allow it, the app registers its device with every space they are in, again when the system hands it a new token, and with each space they join later. Signing out removes it from every space.

```sh
p99 devices                 # your devices that get push from this space
p99 devices --json          # {"space","devices":[{"id","platform","environment","bundle","name","token_end","created_at","last_seen"}]}
p99 devices remove 3        # stop push to device 3 (--json: {"space","id","removed"})
```

The list shows only the last six characters of a device's token. A device Apple says is gone is removed by itself. Each person keeps at most ten devices per space; registering an eleventh drops the one seen longest ago.

## The Worker's side

- `PUT /devices` registers or refreshes the calling person's device: `{"platform":"ios","token":"<hex>","environment":"sandbox|production","bundle":"com.pitomd.p99","name":"…","replaces":"<old token>"}`.
- `GET /devices` lists them; `DELETE /devices/<id>` removes one; `POST /devices/forget {"token"}` removes the calling device at sign-out.
- A banner is `{"aps":{"alert":{"title","body"},"thread-id"},"link":"p99://card/<space>/<KEY>","space","key"}`, sent with the topic `com.pitomd.p99`, push type `alert` and the collapse id `<space>/<KEY>`.

Each transport is one module (`worker/src/apns.js` for Apple); the rules of who hears what (`worker/src/notify.js`) and the device registry (`worker/src/devices.js`) are the same for every platform.

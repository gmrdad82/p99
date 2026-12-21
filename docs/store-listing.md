# Store listing: App Store and Google Play

The text for P99's listing on the App Store (iPhone and iPad) and Google Play (phone and tablets), for the first store version of each app, Android 1.0 and iOS 1.0 (each phone app is a lane with its own version, `ui/package/versions`). Everything here is a fact about what the app does today; nothing promises a feature that does not exist. The screenshots are made from the app's own demo data (`ui/bin/stills`, the `--demo` sample spaces), never from a real space.

Limits were read on 2026-12-21:

- Apple, name and subtitle (30 each): https://developer.apple.com/help/app-store-connect/reference/app-information/app-information/
- Apple, promotional text (170), description (4000), keywords (100 bytes), what's new (4000): https://developer.apple.com/help/app-store-connect/reference/app-information/platform-version-information/
- Google, app name (30), short description (80), full description (4000): https://support.google.com/googleplay/android-developer/answer/9859152

## Name

- App Store: `P99 Board` (9 of 30). "P99" alone is taken on the App Store; the app record uses `P99 Board` with the bundle `com.pitomd.p99`.
- Google Play: `P99 Board` (9 of 30), the same name on both stores.
- The name under the icon on a device stays `P99`, and screenshots that name the app say P99.

## Subtitle (App Store, 30)

`Issues on your own Cloudflare` (29). It does not repeat "Board" from the name.

## Promotional text (App Store, 170)

Your team's cards, lanes and comments on a board that runs on your own Cloudflare account. Open source under the MIT licence, with no price, no tier and no key.

## Keywords (App Store, 100 bytes)

`issue,issues,tracker,kanban,bug,cards,cloudflare,feedback,tasks,lanes,team,self-hosted,open source`

The words of the name (P99, Board) are not repeated; words are split by commas with no spaces.

## Short description (Google Play, 80)

An issue board of six lanes that runs on your own Cloudflare account.

## Description (App Store, 4000) and full description (Google Play, 4000)

The same text serves both.

```text
P99 is an issue board that runs on your own Cloudflare account. The people you invite file cards with files and follow the replies; you and your team work the cards on one board of six lanes: New, Planned, In progress, Validating, Releasing and Done.

The board
- Swipe between lanes on a phone; on a tablet the lanes stand side by side.
- A card is a bug, an idea, an improvement, a question, a task or a video, in a project, with an assignee and a due day.
- Open a card to read its text, its files and its activity: comments with @mentions, reactions, and who moved or assigned it.
- Mark a card checked or crossed, and move it to another lane by holding and dragging it.

What is waiting on you
- One list gathers what needs you across every space: mentions, replies, cards assigned to you, cards that wait on your check.
- Swipe a row to mark it seen, or pin it to keep it at the top.

Every space in one place
- Join several spaces and see them on one board. In All spaces each card's outline takes its space's colour.
- Search finds cards by their words across every space you are in.

Your own Cloudflare account
- Each space is a Cloudflare Worker with its own database and file storage, on the account of whoever set it up. Cards, comments and files stay there. A space is made to stay within Cloudflare's free plan.
- The app keeps a copy of your spaces on the device, so the board opens at once and changes made without a connection are sent when it returns.
- Live updates: a change someone makes shows on your board without a refresh.

Signing in
- Sign in with your e-mail and the code mailed to you, or join a space with the code its owner gives you.
- No passwords.

Open source
- P99 is open source under the MIT licence. There is no price, no Pro tier and no key: every feature is for everyone.
- The same board is on the web and in the p99 command line, where every action has a command with JSON output, for scripts and AI agents.

What you need
- A space. A new space is set up from a computer with the p99 command line or the P99 desktop app, on a Cloudflare account. On a phone or tablet you join a space you were invited to.
```

The App Store text names no other platform: App Review guideline 2.3.10 rejects metadata and screenshots that name other mobile platforms, so Apple's screenshots say "The app on iPhone, iPad and Mac". Google Play's full description adds this line at the end of "Open source", and Google's screenshots name no Apple device:

```text
- The app runs on Android phones and tablets, macOS and Linux.
```

There is no Windows app; no text or image names Windows.

## What's new in 1.0 (App Store 4000; Google Play release notes 500)

```text
The first release of the P99 app in the store.
- The board of six lanes, the cards with their comments, files and reactions, the list of what is waiting on you, search and All spaces.
- Swipe between lanes on a phone; drag a card to move it.
- Light and dark looks.
- P99 is open source under the MIT licence, with no Pro tier, key or price.
```

## Addresses

- Marketing URL (App Store) and website (Google Play): https://pitomd.com/p99
- Support URL (App Store, required): https://pitomd.com/p99. Apple asks that the support page lets people reach you, so the page needs a way to ask for help (an e-mail address or a form).
- Privacy policy URL: required by both stores and does not exist yet. See below.

## Privacy policy: it must exist before submission

Apple requires a privacy policy URL for every app, and Google requires one in the listing and the Data safety form before a closed or production track (`docs/google-play.md`). It must be at a public address, for example https://pitomd.com/p99/privacy, and say what follows, which is what the code does today:

- **Who holds a space's data.** Cards, comments, files, reactions, people's names, usernames, pictures and e-mail addresses live in the space's Cloudflare Worker, its D1 database and R2 bucket, on the Cloudflare account of the space's owner, not on the developer's. The owner controls it, and deletion requests for it go to the owner (`worker/`).
- **The shared sign-in.** By default the app signs in through a service the developer runs at https://p99.pitomd.com (`core/src/door.rs`, `worker/src/door.js`, `worker/src/profile-store.js`). It holds a person's e-mail address, a session, the list of spaces the e-mail belongs to, and, when used as the shared profile, a name, a username and a picture. It must say how long these are kept and how to have them deleted. The app works without it: a person can join a space with a personal code instead.
- **E-mail.** Sign-in codes and invites are sent through a mail service (Resend, `worker/src/mailer.js`), which receives the address and the message.
- **Push notifications (iPhone and iPad).** After sign-in and only with the person's permission, the app registers its device token with each space's Worker, which sends banners through Apple's push service (`docs/push.md`). Tokens are removed at sign-out. There is no push on Android today.
- **On the device.** The app keeps a copy of the person's spaces (SQLite) and their sign-in on the device.
- **Security counters.** A space counts sign-in tries per e-mail and per client address to slow down guessing (`docs/security.md`).
- **What it does not do.** No analytics, no advertising, no tracking across apps or sites, no sale of data; the app asks for no location, contacts, camera roll or microphone. The Android build's only permission is `INTERNET`.
- **Who to contact**, and the date of the policy.

For Apple's App Privacy answers and Google's Data safety form, the data the developer itself receives is only through the shared sign-in: the e-mail address (account management), and the name, username and picture when the shared profile is used. Data in a space belongs to the space's owner. Nothing is used for tracking.

## Account deletion and what people post

Apple asks for account deletion inside the app (guideline 5.1.1(v)) and, where people post to each other, a way to flag content and block a person (guideline 1.2). The app has all three, on every phone, tablet and desktop face and in its sample data, and the web board has the same:

- Settings › Account › `Delete my profile…`: a sheet that says what goes and what stays, asks for the username typed back, deletes the shared profile and signs the device out to the first screen. Not signed in by e-mail, it says there is no shared profile on the device; in the sample data it shows the same sheet and deletes nothing.
- `Report…` in a card's `Card actions` and in a comment's `…` menu (Spam, Abuse or harassment, Something else, an optional note): the flag goes to the space's Owners, by mail and push when the space has them, and into Settings › Spaces › the space › `Reports`, where an Owner dismisses it, deletes the comment or opens the card to delete it.
- `Block <name>…` from a comment's or a card's person and from the people lists: their cards leave the person's board, their comments fold to one line, and their mentions and replies stop notifying; Settings › Account › `Blocked people` lists them with `Unblock`. The blocked person is not told.

## Category

- App Store: primary **Productivity**, secondary **Developer Tools**. Productivity because P99 is a board where a team files and follows its work; Developer Tools because the space is set up and worked from a command line, links projects to GitHub, and is worked by AI agents through `p99 --json`.
- Google Play: **Productivity**, for the same reason (Google takes one category).

## Assets

The store images are made outside the repo (`tmp/store/`) and are not committed. Each device has two sets: plain (the raw app screens, light and dark) and captioned (a designed sequence cut from one wide artboard, so neighbouring screenshots join when the store shows them side by side; frames 1 and 2 form one opening picture with a device across the seam, and each frame still reads alone). The iPhone set has 9 frames, the iPad sets (portrait and landscape) 8, and the Google sets 8, Google's limit:

- App Store screenshots: iPhone with Dynamic Island, medium display (1206x2622, required) and large display (1320x2868); iPad 13-inch (2064x2752 portrait, 2752x2064 landscape, required for an app that runs on iPad). Up to 10 per size, PNG without alpha.
- Google Play screenshots: phone 1080x1920 (9:16, 2 to 8), 7-inch tablet 2560x1440, 10-inch tablet 2880x1620 (16:9, sides between 1080 and 7680, up to 8 each); 24-bit PNG without alpha. Four or more at 1080 px or above, 9:16 or 16:9, keep the app eligible for promotion.
- Google Play feature graphic: 1024x500, 24-bit PNG without alpha.
- Google Play icon: 512x512, 32-bit PNG, made from `assets/marks/icons/p99-1024.png`, square; Google applies the shape.
- App Store icon: `assets/marks/icons/p99-1024.png` is 1024x1024 RGB with no alpha and square corners; the system applies the mask.

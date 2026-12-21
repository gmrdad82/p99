# Companions

P99 is a closed app. Accounts and first setup happen only on a computer: the desktop app (Linux, macOS) and `p99`, which can do everything. The Android and iOS app (phone and tablet) and the web board are companions. A companion can sign in to a profile that already exists, see and switch its spaces, and do everything inside them that it did before. It cannot make a profile, redeem a first code for a person who has none yet, or make a space. Someone already set up may join another space from a companion.

Where a companion meets a closed door it says one calm sentence, "Set up P99 on your computer first, then sign in here.", with the two desktop downloads (macOS <https://releases.pitomd.com/dl/p99-app/mac>, Linux <https://releases.pitomd.com/p99/install.sh>) and, in the app, "Try P99 with sample data". It shows no error code and leaves no dead end.

How the server tells a computer from a companion, and where that stops, is in [security.md](security.md#companions-and-the-computer).

## Every door

| Door | Where | Before | Now |
| --- | --- | --- | --- |
| E-mail and mailed code on the shared sign-in (`POST /id/api/check`) | App on phone and tablet (first screen), shared sign-in web page | The right code opened a session for any e-mail, the first time included. | From a companion the code opens a session only for an e-mail already set up on a computer. Otherwise the answer is 403 `desktop_first` with the sentence, and the code is not used up, so the same code still works on the computer. |
| Joining a space with a personal code or an invite link (`POST /_p99/app/session`) | App on phone and tablet (Join a space, a pasted invite link, a space under Your spaces), shared sign-in web page (a space's code step) | Any live code made a newcomer a member. | A companion joins only for an e-mail already set up: on that space, as one of its Owners, or, through the profile store, on any space. A person already set up can join another space from a companion. A newcomer gets the sentence. |
| A space's own web sign-in, e-mail and authenticator (`POST /_p99/app/signin`) | Web board on any device | The first sign-in with a code's authenticator opened a session. | Refused for an e-mail not yet set up, with the sentence and the downloads in place of an error. |
| An invite link opened in a browser (`…/<handle>#p99=…` on the shared sign-in, `…/#p99=…` on a space's own page) | Web, on any device | The page asked for the e-mail and opened the space after sign-in. | Above the sign-in form the page shows the sentence and the downloads. A person already signed in goes straight through to the space's code step, as before. |
| The invitation mail | Mail | Started with the invitation. | Starts with "Open this on your computer." The code line says to type it in the P99 app on the computer. A new code or authenticator for someone already in a space is unchanged. |
| New space (SpaceSheet, Settings, the narrow title and the top bar's New space screen, "Create a space" on the first screen) | App | Already shown only on a computer, and the bridge's `createSpace` builds only for Linux and macOS. On a phone the no-space line pointed to "the P99 desktop app". | Unchanged on the computer. On a phone or tablet the no-space line is the sentence. No server route makes a space: a space is a deploy to the person's own Cloudflare account. |
| Deploying or setting up a space (`p99 setup`, `p99 deploy`, the desktop's setup sheet) | Computer only | Computer only. | Unchanged. |
| Deep links (`p99://card`, `p99://board`) | App | They open a card or a board. None joins, signs in or makes anything, and the phone and tablet builds register no scheme. | Unchanged. |
| Switching spaces on the web (`/_p99/app/hop`) | Web board | It restores a browser the space already knows, never a first sign-in. | Unchanged. |
| A profile in the store (`/claim` at a space's pull) | Server | It comes from a space's codes, never from a client. | Unchanged. A profile existing is not the same as being set up. |

## Set up

"Set up" is a record per e-mail.

- In each space it lives in the table `set_up` (migration 0052). The migration grandfathers every e-mail that held a live code when it ran.
- In the profile store it lives in its own `set_up` table, which once took every profile that existed.
- A join or a shared sign-in from a computer adds the e-mail to both. A space asks the store through `POST /id/store/setup`, and the store answers only for an e-mail that space holds a seat for.
- A space with no store goes by its own record.
- When the store is unreachable, a companion's first join answers 503 and nobody is let in by mistake.

## Sample data

"Try P99 with sample data" needs no account and no server. It stays on every surface, the phone and tablet included, so a store reviewer can see the app working.

## Removed

Delete my profile, `Report` and `Block` are gone from every surface, along with their CLI commands and their Worker and store routes, which now answer 404. P99 is a closed app: accounts are made on a computer and closed by the space's Owner. The Owner's Delete comment went with them. Migration 0051's tables (`reports`, `blocks`) stay in the schema, unused, and no migration drops them. A profile deleted earlier stays forgotten.

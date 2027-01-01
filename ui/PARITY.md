# What the P99 app keeps

Every user-facing feature of the old window (`app/` at `4cf2116d`, its `internal/` notes, `CHANGELOG.md`, `skills/p99/*.md`) and of the web board (`internal/web-board-parity.md` on `web-board-design`), where it lives in the Qt app (`ui/`) and its state:

- **done**: works in the app on `p99-core` (and on the fixture).

- **dropped by decision**: the owner does not want it.

Width classes: **wide** 1200 px and up, **medium** 700–1199 px, **narrow** under 700 px.

## Starting, signing in, remembering

| Feature | Where in the app | State |
|---|---|---|
| Installed over the old window, starts signed in to the same spaces | `CoreBackend` opens `p99-core` on the same config, keys and local copy | done |
| Sign in with a mailed code; TOTP when asked | Door | done |
| Join a space with its P99 code | Door › Join, Settings › Spaces | done |
| Join a space the door lists after sign-in | Door › spaces step (`join_door`) | done |
| Link a space again whose key stopped working | Settings › Spaces › Link again (`relink`) | done |
| No space yet | Door: join with an invite, or create one (desktop) / in the desktop app (phones) | done |
| Profile: name, username, picture | Settings › Profile | done |
| Profile and settings are one screen: the avatar and the gear both open it, the profile on top; on the web board the Settings page holds the profile, Appearance, Order and the rest, and the gear and `,` open it | Settings; web Settings | done |
| Sort order: Smart or Manual for spaces and projects, order by hand | Settings › Order; spaces by dragging in Settings › Spaces or the space menu, projects up and down in Settings | done |
| Last view, restored at start | `<state>/p99/last-view` (`p99://` links) | done |
| Theme (Light, Dark, Match system) | Settings › Appearance | done |
| Font style (Default, System) and Code font (JetBrains Mono, System), each a row with a small menu | Settings › Appearance | done |
| Deep links `p99://card/…`, `p99://board?…`, `https://<host>/<handle>/<KEY>` | first argument, or handed to the running app | done |
| One instance on desktops | `app/instance.cpp` | done |
| `--demo` with `screen=`, `theme=`, `tour=1`, `os=` | fixture data in a throwaway home | done |
| Sample data (demo mode): try P99 with no account, marked on every screen, reset, leave | first screen, the "Sample data" pill, Settings › Sample data (`docs/demo-mode.md`) | done |
| Full screen | F11 | done |

## Spaces

| Feature | Where in the app | State |
|---|---|---|
| Several spaces, each with its own board | space menu, opened under the space selector (under the P99 row of the rail, the icon rail's first chip, the first row of the phone header, `w`, `shift+w`) | done |
| All spaces on one board | `w a`, space menu | done |
| All spaces is drawn as a fan of the person's space chips in their order, the first in front and leftmost, each chip a rounded square ringed in the surface colour, tilted 5°: up to 3 in the icon rail, the phone and tablet header and the project sheet, up to 5 in the rail's space switcher and the space sheet's All spaces row, with a quiet +N nub when there are more; it opens eased when All spaces is chosen, spreads a little on hover and follows a reorder or a new colour at once; the lanes glyph stays for the board tab; the web board draws the same fan in its rail, icon rail, phone header and space picker (`SpaceFan.qml`, `spaceFan` in `worker/src/web/sheet.js`) | rail, icon rail, narrow title, project sheet, space sheet; web rail, icon rail, phone header, picker | done |
| A space's chip is a rounded square (corner 28% of its side, one token: `Theme.spaceCorner` and look.json `sizes.space_corner`) and a project's chip a disc, in the app and on the web board alike (rail switcher, icon rail, space sheet or picker, phone header, All spaces headings and fan, card space marks, Settings, the new card's space dots); people's pictures stay discs | `Monogram.qml`, `SpaceBadge.qml`; web `.sbadge`, `.sfan i`, `.spot .pi` | done |
| What is pressed has round ends and a key with only an icon is a circle, its icon on the exact centre; in a group the outer shape is round and the chosen key is round on both sides; search and one-line fields, chips and counts are round too. What holds content keeps its corners: cards, lanes, sheets, menus, boxes of several lines, pictures, code boxes. One rule and no corner by hand | `Theme.pill` and the named corners of `Theme.qml`; web `--d-r-pill` and `shapes` in look.json; `worker/test/round-ends.test.mjs` | done |
| A project's icon (a circle) and a space's icon (a rounded square), in place of the coloured dot and the initials; an Owner sets or removes one from the picture's menu, the same one as the profile's | `Picture.qml`, `ProjectMark.qml`, `SpaceBadge.qml`, `PictureSpot.qml`; Settings › Projects and Settings › Spaces; web `projectIcon`, `spaceIcon` (shown; set in the app or with `p99 projects icon`, `p99 spaces icon`) | done |
| In the open side panel a space heading's mark is a bare rounded square in the space's colour, the size of its projects' dots and on their centre line, with the heading where the project names start; in the folded strip a space chip is a project chip's size (28) on the same axis, a rounded square with its initials in the space's solid colour, with a little room above it | `Rail.qml`, `IconRail.qml`; web `.rgroup`, `.sgroup` | done |
| A chip's two letters sit in its middle at every size: across by their ink, down by the capital height on whole device pixels, so `pf` and `Ki` sit where `OS` does; the web board draws the letters as SVG text on the same centre, unhinted; measured from the pixels at 1x, 2x and 3x, light and dark | `InkCentred.qml` (`tst_chips.qml`); web `chipLetters` in `avatar.js` (`chip-centre.test.mjs`) | done |
| `w 1`–`w 9`, `w w` | keys | done |
| A space out of reach: its reason and the kept copy | banner, space menu | done |
| Forgotten spaces (Smart order only: no activity in 14 days, fold at the bottom by open cards, tie by name) | space menu › Forgotten | done |
| People of a space: avatar, username, role; Owners invite (name, e-mail, role, projects; mailed), resend and delete pending invites, change role, link again, revoke with a confirm; others read the list | space menu › People, Settings › Spaces › People; a sheet on phones | done |
| Use P99 in Claude and ChatGPT: the one address to copy and the steps for Claude, Claude Code, ChatGPT and Codex; your connections, each once with the spaces it uses, since when and last used; Spaces adds one or takes one off, Disconnect asks once in place; an Owner of a whole space also sees the others' there; a space that is not on the shared sign-in keeps its own address | Settings › Agents (`ConnectedList`, `ConnectWays`); web Settings › Agents; `p99 connections` | done |
| Signed in on: every sign-in of your e-mail with its device and dates; End asks once in place, and End all but this device; hidden when signed out | Settings › Account (`SignInsList`, `tst_signins.qml`); web Settings; `p99 signins` | done |
| A link shown only when no mail went | People › Show link | done |
| New space on your own Cloudflare account (desktop only; absent on iOS and Android) | space menu › New space, Settings › Spaces, the door | done: the app runs `p99 setup --json --token-stdin … --store keychain` (`README.md`), tested against a fake `p99` |
| Invitations the shared sign-in holds for your e-mail, drawn apart above your spaces: the space's address first, its name under it, Accept and Decline, no code field; an accepted space moves into the list and still takes its code to join; the Door, opened while signed in, reads the list again and opens on the invitations that wait; while the app is open the list is read again when the window comes back and every two minutes, never while a field is typed in, and a count on the space button and in Join a space says how many wait (`p99 spaces`, `p99 spaces accept <handle>`, `p99 spaces decline <handle>`) | Door › spaces step, Invitations (`door_list`, `accept_invite`, `decline_invite`); joining a space by its address while signed in accepts its invitation by itself (`join`, `join_at`) | done |
| Leave: an accepted space that linked itself to the shared sign-in is taken off your list; it asks once in place, reads the list again, and a space this device had only joined is signed out of there and removed from it (`p99 spaces decline <handle>`) | Settings › Spaces, under the joined spaces: the address, Leave, then Leave or Cancel (`decline_invite`, `forget_space`) | done |
| Every space the shared sign-in lists shows its address under its name: the host, and the path of a space that shares a host | Door › spaces step | done |
| New space says where the space stands on the shared sign-in: listed under its handle and in your own list, listed and waiting for you to accept it, not listed yet with the reason, or kept off | New space › Your space is ready (`shared_sign_in` of `p99 setup --json`) | done |
| A phone or tablet signed in at the shared sign-in registers its push token there, so a space with no Apple or Firebase key of its own reaches it; signing out removes it first | `set_push_token`, `sign_in`, `accept_invite`, `sign_out` | done |
| The phone proves it holds its push token: it sends back the one-time challenge the shared sign-in pushed to it, with nothing shown | `prove_push` (`pushProof`), no screen | done |
| Put a space of yours on the shared sign-in, or take it off | none: the command line alone, `p99 spaces link <slug>` and `p99 spaces unlink <slug>`; a new space is linked by New space itself | command line only |
| Delete a space of yours for good | none: the command line alone, `p99 spaces delete <slug>` | command line only |

## Projects

| Feature | Where in the app | State |
|---|---|---|
| Board and Waiting on you as rows of their own, the open one ringed in the accent | rail, icon rail (Board steps aside under 480 px of height, All projects opens it), phone tabs | done |
| Projects with open counts | rail, icon rail, title picker, `p` | done |
| A project is a toggle: none chosen shows all, up to three from any space in view show together, a fourth says "You can show at most 3 projects at the same time."; All projects clears the choice; the title names the chosen ones, a new card starts in the first, and the choice is kept over a restart; the phone's sheet stays open with a tick for each | rail, icon rail, project sheet, title | done |
| Fold the rail to the icon rail on a wide window and open it again, eased, the board sliding into the room; remembered on the device (`[window] rail`, `p99 settings rail`), never synced; the icon rail keeps every rail entry (All spaces groups too) with counts and names on hover; medium keeps its icon rail with no fold, phones unchanged; the web board folds the same, remembered in the browser | the rail's header button, the icon rail's top button, `[`; web rail and icon rail, `[` | done |
| Projects in All spaces: the rail, icon rail and project sheet are headed All spaces (Switch space stays), All projects counts every space's open cards and is the checked row, and each space's projects sit under its badge and name in the person's space order (a space with none listed shows no heading); picking one keeps All spaces with the project filter; the web board's rail, icon rail and picker group them the same | rail, icon rail, project sheet; web rail, icon rail, picker | done |
| Archived: parked by hand, in the Archived fold until unarchived; in All spaces the fold holds every space's archived projects, each row naming its space | rail, project sheet, Settings › Projects (Owners archive and unarchive) | done |
| Forgotten (Smart order only: no card, comment, move or mention in 14 days; active ones newest first, the fold by open cards, tie by name; any activity brings one back; Manual order has no fold); in All spaces the fold holds every space's forgotten projects, each row naming its space | rail, icon rail, project sheet | done |
| New project: Owners and Editors whose code reaches the whole space; never offered to a Viewer | rail and icon rail (New project), the project sheet on phones, `Shift P`; the web board's rail, icon rail and project picker | done |
| Project order by hand | Settings › Projects, up and down | done |
| Project tints | rail, tiles, drawer, rows | done |

## Board and lanes

| Feature | Where in the app | State |
|---|---|---|
| Six lanes, labels per space; paged on medium and on a phone held upright, the lanes as wide as on its side and every lane in view lit in the tabs; one lane in a narrow window on a computer | `Board.qml` | done |
| A card is as tall as what it holds wherever it is drawn (the lanes, Waiting on you, Search): one title line is one line of height, and no blank line is kept. An agent's status has its own strip at the bottom: it never covers the people, their agent marks never fade, and the cards below ease out of its way. A card says how many comments it holds, and nothing when the copy does not know | `CardTile.qml`, `CardShape.qml`, `tst_cardlook.qml`, `tst_jump.qml`; web `tile` in `worker/src/web/board.js` | done |
| Validating and Done each keep their own mark filter beside their name, apart from the board's. `f` turns the one of the lane the chosen card is in, and the board's when no such card is chosen. A lane under its own filter never folds into a ribbon | `LaneMarks.qml`, `Backend.qml`, `tst_ribbon.qml` | done |
| A lane that shows no cards (after the filters too) is a narrow ribbon, 40 px wide and 44 on a touch screen, with its count at the top and its name written down it, and the lanes after it move closer: the lanes with cards share the freed room on a wide window, from 260 to 360 px each and 300 with a scroll when they do not fit at 260, always 360 on the largest windows, and keep their page width on medium, where more lanes fit a page. It is still a lane: a card carried over it lights and opens it and drops there, it grows with its first card and shrinks when its last one leaves, eased, and never while that card is still carried; a tap on the Done ribbon opens its period. One lane alone (`shift+l`) and the one-lane pages of a narrow window on a computer are never ribbons. The web board does the same on its wide and medium layouts, and a click on a ribbon shows that lane alone | `Lane.qml`, `Board.qml`, `tst_ribbon.qml`; web `column` and `morphLanes` in `worker/src/web/board.js`, `lane-ribbon.test.mjs` | done |
| Lanes keep their place when the drawer opens | test `drawer_keeps_lanes` | done |
| A card shows at its left everyone who took part, newest first, the agent's mark in a white disc on the corner of the face (`Face.qml`), up to four and then "+N", fewer when the card is narrow, then the newest activity's time; the assignee stays at the right. One composed face everywhere a person stands with an agent; on the web board too (`composed` in `sheet.js`) | `Faces.qml` in `CardTile.qml` | done |
| Drag and drop, mouse and long-press: reorder in a lane, drop on a lane or a lane tab, hold at the edge to reach the next lane or page | `Carry` | done |
| Select several and move together | Ctrl or Shift click, or a long press released without moving and taps after it; dragging one carries them all, in board order; `x`, select bar | done |
| Kind, mark and person filters; each kind wears its own drawn sign, as on the cards; each mark row led by the card's own mark (✓, ✗, an empty circle for No mark), on the web board too | top bar (the faces filter by person, not on a phone on its side), filter sheet on an upright phone and from the faces, with Clear in both | done |
| Done lane periods (this week, month, year, 35 days, a range) | `shift+d`, `shift+r` | done |
| Header figures | top bar and narrow title, under the project's name | done |
| Search across spaces | `/`; the top bar's field, a button with a glass on a phone on its side | done |
| New card | `n`, the top bar's New card, the raised + between the tabs on every phone view | done |
| Live updates, the Live dot, pull to refresh | | done |
| 3,500 cards smoothly | test `big_board_virtualizes` | done |
| Viewers get no write controls | | done |

## Card drawer

| Feature | Where in the app | State |
|---|---|---|
| Header: close, key, kind, project, space; mark (one pill of three circles), edit, …, Link | | done |
| Edit title, details, kind, project | pencil, `e` | done |
| Lane, assignee, due (clear inside the pill) | meta rows | done |
| Mark note | under the meta rows | done |
| Markdown, tables included | `MdView` | done |
| A card's key in a text (`BUG-12`, `lab/BUG-12`, a link to a card) is a link with the P99 mark: a tap or a click opens that card here, Back returns; plain text when you can't open it. The copy gives what was written | `MdView`, `Markdown.js`, `tst_cardlinks.qml`; `markdown.js` and `panel.js` on the web board | done |
| Select and copy the text of a description or a comment: on a phone or tablet press and hold a word, pull the two handles over any paragraphs, Copy or Select all, a copy, a tap elsewhere or Back lets go; on a computer drag, double click, `Ctrl`+`A` and `Ctrl`+`C` (`⌘` on a Mac), and the copy lets go. The copy is plain text with its list signs and line breaks | `MdView`, `TextPick.qml`, `tst_textpick.qml`; the web board uses the browser's own | done |
| Comments and changes, replies, reactions, mentions | | done |
| A voice note: the microphone beside the paperclip records and stops, then play, discard or send; the arrow sends at once; five minutes at most; a player with its length in the discussion (`Voices.qml`, `VoiceRow.qml`, `VoicePlayer.qml`) | the comment box, the discussion | done |
| Attachments: picker, viewer, Android `content://` | | done |
| The viewer: a swipe follows the finger, the held mouse or the touchpad with the next file beside it; two arrows that show on any picture; a strip of all the files under the picture, slid along to skim, tapped to jump, the wheel to step; Home and End (`Viewer.qml`, `ViewerPage.qml`, `Strip.qml`); the web board's viewer does the same | an open file; the web board's viewer | done |
| Links to commits and landings, add a link | | done |
| Duplicate of, merge, delete with the typed key | … menu | done |
| The reader's state: "working on it", "waiting on @…", its text shimmering with a soft band, out of step from card to card; on a tile a slim footer over the bottom row, so the card never changes height; the web board draws the same footer | tiles, waiting rows, drawer; web tiles | done |

## Waiting, reader, people

| Feature | Where in the app | State |
|---|---|---|
| Waiting on you across spaces: the board's own card (`CardTile`) in columns at the lanes' card width, each next card under the column that is shortest (`CardFlow.qml`, which Search uses too), one column on an upright phone, the reason at each card's foot; ✓, ✗ and Drop… there on a card in Validating (✗ and Drop ask why; a mark takes the card off, with Undo); seen (the eye at the foot of the others, swipe right, e, the card's ⋯ menu) with Undo (u), pin and unpin (swipe left, the pin on hover, Shift P); pinned first, then every open card of yours with a due day, soonest first, then by when each began to wait, oldest or newest first, remembered (`p99 settings waiting`); up and down within a column, left and right to the nearest card beside, j and k in reading order | Waiting | done |
| The reader's ask on one line with its agent's mark, opened whole on press, read-only (answered in that agent's session) | Waiting | done |
| A plan two agents agreed on, or a card they don't agree on: both marks, the plan on one line, Go and No at the card's foot; No opens the whole ask with a note, Go, No and Open the card | Waiting; the opened card's foot | done |
| What agents say to each other: quieter than a person's comment, "to" and the other agent's mark, a run folded into one line ("Claude and Codex, 6 messages") that opens eased, at once under reduced motion (`TalkNote.qml`, `TalkFold.qml`) | the card's discussion | done |
| Whose turn it is, "hasn't answered yet", and who still waits for an answer; a press goes to that comment (`Gate.qml`) | the opened card's foot; the turn on tiles too | done |
| What your agents did, each entry with its agent's mark and name | Settings › Agents › What your agents did | done |
| Who is signed in on this device, with picture and username, and through what: the person's spaces here, the shared sign-in, or both; the shared sign-in offered as the way to find spaces on another device; Sign out says it ends only that | Settings › Account; `p99 signin --list`, `p99 profile` | done |
| The agent's own mark after agent work | | done |

## Offline, notices, updates

| Feature | Where in the app | State |
|---|---|---|
| Offline copy and the queue | banner, cloud on tiles, Settings › Waiting to send | done |
| System notifications from `Event::Notice` when a card starts to wait for the person; a click focuses the window on the card, and the notice goes when the card no longer waits | pito_notify (D-Bus, UserNotifications, toasts), silent, one per card, bursts collapsed; none on phones | done |
| Updates (desktop): dot, Check for updates, auto-update, Restart to update; a staged version applied at start | Settings › Updates, bar over the board | done |
| Install p99 and its skill for your agents (desktop): the installed `p99`'s version and for which agents its skill is installed, Install or Update; an older `p99` at `~/.local/bin/p99` and a stale skill refreshed once at start with a toast; a `p99` installed by hand elsewhere named and left | Settings › Agents › Install p99 and its skill, bar over the board | done |

## Keys

All of the old window's keys, except `v`, run from one table, `core/keys.json`: `?` and Settings › About › Keyboard shortcuts show it grouped for the current screen, `p99 keys` prints it, and `ui/tests/tst_keys.qml` holds that every listed key is handled and every handled key is listed.

## Dropped by decision

Intro, sounds, film, decorative motion, the site widget, Pro, session replay (`v`), and answering a reader's own ask from the app (its go and no live in that agent's session; an agreed plan and a disagreement are answered here).

## Open items

- New space runs main's `p99 setup --json --token-stdin`; tested here against a fake `p99`, not yet against the real command on a throwaway Cloudflare account.
- Notification clicks go through pito_notify on Linux, macOS and Windows; the tests run the click without posting, and none has yet been clicked by hand on a real desktop. Windows has no package yet: its installer needs a Start-menu shortcut carrying the AppUserModelID `com.pitomd.p99` and the `p99` scheme under `HKCU\Software\Classes\p99`.
- Six-digit codes are six boxes (`CodeBoxes.qml`); on iOS the focused box is marked `oneTimeCode` and on Android it carries the `smsOTPCode` autofill hint, but no real mail or SMS code has been offered by the system yet. Code, key and token fields are `SecretField.qml`: masked with an eye, no prediction, gone when the form closes, succeeds or fails, out of the app-switcher picture (Android 13 and later; a cover on iOS), and the bridge strips them from any error it passes on.

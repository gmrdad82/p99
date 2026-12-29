# P99

P99 is an issue board that runs on your own Cloudflare account: the people you invite file cards with files and follow the replies, and you and your agents work the cards on one board, from the app, the web board or the command line.

![The P99 app on a desktop: the board of the sample shop Juniper Goods, with an open card about a coupon bug](docs/img/card-desktop.webp)

<p>
<img src="docs/img/board-phone.webp" width="32%" alt="The P99 app on a phone: the In progress lane of three sample spaces, dark look">
<img src="docs/img/card-phone.webp" width="32%" alt="The P99 app on a phone: one card of the sample shop, with its lane, assignee, due day, steps and files">
</p>

![The P99 app on a desktop, dark look: every lane of three sample spaces in one board](docs/img/board-desktop.webp)

The screenshots show invented sample data.

P99 is open source under the MIT licence. There is no price, tier or key: every feature is for everyone. Status: early.

## What you get

- **A space on your Cloudflare account**: one Worker with a D1 database, an R2 bucket and a Durable Object for live updates. It serves the web board and the signed API, and stays within Cloudflare's free plan ([docs/d1-reads.md](docs/d1-reads.md)). There is no other server of ours in the way.
- **A board of six lanes**, from New to Done. Cards are a bug, a feature, an improvement, a question, a task or a video, with files, comments, mentions, labels and a due day.
- **The web board**, served by each space's own Worker (`p99 app` prints its address).
- **The `p99` command line**: sets up a space, deploys the Worker, invites people and works every card. It does everything the app and the web board do ([docs/cli-parity.md](docs/cli-parity.md)), every command answers `--json`, and an agent can act as you with its work marked.
- **Your own backups**: `p99 backup` keeps a night of every space off Cloudflare, in a folder you choose, encrypted to your public key and checked ([docs/guides/deploy.md](docs/guides/deploy.md#keep-a-night-of-every-space)).
- **Claude and ChatGPT**: add one address, sign in and tick the spaces it may use, and Claude, Claude Code, ChatGPT or Codex works your cards as you ([docs/guides/agents.md](docs/guides/agents.md)).
- **The P99 app** in Qt Quick, on the same library as `p99`, with a local copy that works offline and syncs when back.

| Platform | Today |
| --- | --- |
| Linux (x86_64) | The app, `p99`, its agent skill and the background sync service, from the one-line installer below. It updates itself. |
| macOS (Apple silicon, macOS 26 or newer) | P99.app from its disk image, signed and notarized. It carries `p99` and updates itself. |
| Android (15 or newer) | The debug-signed APK of a release, or build it yourself (`ui/bin/package android`). Not on Google Play yet. |
| iPhone and iPad (iOS 26 or newer) | Build it yourself on a Mac with your own Apple developer account (`ui/package/README.md`). Not on the App Store yet. |
| Windows (10 or 11, 64-bit) | The app, `p99` and its agent skill in one installer, for you alone, with no administrator. It is not signed, so Windows says its publisher is unknown. It updates itself. |
| A browser | The web board of each space. |

## Quick start

On Linux:

```sh
curl -fsSL https://releases.pitomd.com/p99/install.sh | sh
```

It installs under `~/.local` with no root and checks every download against a signed release list ([docs/updates.md](docs/updates.md)). On macOS, download the disk image from <https://releases.pitomd.com/dl/p99-app/mac> and drag P99 to Applications. The Android APK of a release is at `https://releases.pitomd.com/p99-app/android/<version>/p99-app-v<version>-android-arm64-v8a.apk`. Other ways are in [docs/install.md](docs/install.md).

To look first, with no account: the app's first screen has "Try P99 with sample data", and `p99 --demo board` does the same in a terminal ([docs/demo-mode.md](docs/demo-mode.md)).

Then put a space on your own Cloudflare account (the free plan is enough) and invite someone:

```sh
p99 setup
p99 invite --space --name "Grace Hopper" --email grace@example.com
p99 list
```

`p99 setup` asks for an API token and walks through each step; [docs/guides/setup.md](docs/guides/setup.md) lists the token's permissions and every question. [docs/deploy.md](docs/deploy.md) says how a space takes a new version.

To look around first, with no account and no network:

```sh
cargo run --locked -p p99 -- --demo list
```

### The shared sign-in

A space you set up needs nothing of the author's. You reach it through your config; the people you invite join it by its address, by pasting the invite link (it carries the address) or typing the address and their code in the app's Join a space, or with `p99 join --url <address> --code <code>`. The code and the address go only to that space, its card links open on its own board, and the web board signs people in with their e-mail and an authenticator (`p99 invite --totp`).

The app and `p99` also know a shared sign-in, by default `https://p99.pitomd.com`, run by the author of P99. It signs people in by e-mail and lists the spaces they belong to. `p99 setup` links a new space to it with your own Cloudflare token alone, so the people you invite find the space there once they accept it (`p99 spaces accept <handle>`, and setup has you accept your own); `--no-shared-sign-in` keeps a space off it, and you can run your own ([docs/guides/setup.md](docs/guides/setup.md#the-shared-sign-in)). Spaces from both sit side by side in the app. What it and a space store is in [docs/privacy.md](docs/privacy.md).

P99 is a closed app. Accounts and first setup happen on a computer, in the desktop app or with `p99`. The phone and tablet app and the web board sign in to a profile set up there, switch its spaces and join more of them. A first code opened on a phone or in a browser says "Set up P99 on your computer first, then sign in here." with the downloads above ([docs/companions.md](docs/companions.md)).

## How it is built

- `core/`: `p99-core`, the Rust library with the Worker client, the local copy (SQLite), sync, the offline queue and the facade the app calls ([docs/core-api.md](docs/core-api.md)).
- `src/`: the `p99` command line, a thin layer over `p99-core`. The Worker's code is embedded in the binary, and `p99 deploy` uploads it.
- `worker/`: the Cloudflare Worker in JavaScript, its D1 migrations, the web board and its tests.
- `ui/`: the app in Qt 6 Quick, with a Rust bridge (CXX-Qt) to `p99-core` ([ui/README.md](ui/README.md)).
- `skills/p99/`: the agent skill `p99 skill install` puts in place.

Build the command line with Rust 1.97 or newer: `cargo build --release --locked -p p99`. `bin/gate` is the whole check. More in [CONTRIBUTING.md](CONTRIBUTING.md).

## Docs

[docs/install.md](docs/install.md), [docs/config.md](docs/config.md), [docs/cli-parity.md](docs/cli-parity.md), [docs/secrets.md](docs/secrets.md), [docs/api.md](docs/api.md), [docs/security.md](docs/security.md), [docs/companions.md](docs/companions.md), [docs/privacy.md](docs/privacy.md), and one task a page in [docs/guides/](docs/guides/). What changed is in [CHANGELOG.md](CHANGELOG.md).

## Contributing

Issues and pull requests are welcome; read [CONTRIBUTING.md](CONTRIBUTING.md) first. Everyone follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Tell us about a vulnerability privately, as [SECURITY.md](SECURITY.md) says: through GitHub's private vulnerability form or to <pito@hey.com>.

## Licence

MIT, © 2026 Catalin Ilinca ([LICENSE](LICENSE)). The P99 and PITOMD names and logos aren't covered by it ([TRADEMARKS.md](TRADEMARKS.md)). Third-party code and its licences are in [NOTICE](NOTICE), and the app's (Qt, fonts, marks) in [ui/NOTICE.md](ui/NOTICE.md).

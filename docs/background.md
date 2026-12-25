# P99 in the background

One process per machine keeps P99 current: the sync process, `p99 sync --serve`. It follows each space's live stream, keeps the local copy, sends what waits in the offline queue, and writes the reader's pings (`skills/p99/reader.md`). The app and `p99 reader claim` both use the one that runs, and start it when none does.

## When it runs

- Started by the app or `p99 reader claim`, it stays while anything is connected, any reader claims or any session hears turns ([turns.md](turns.md)), then five minutes more, then ends.
- Registered as a service, `p99 sync --serve --stay` starts at logon and never ends by itself:
  - when the config file changes (a space joined in the app, a setting), it reads it again and follows the spaces it now names, with no restart;
  - when another process already keeps the local copy (the app, between a restart of the service), it says `running; this one takes over when it stops` and takes over within five seconds of that one ending;
  - a stream closed by a redeploy, refused (401, 426) or held back by a daily limit is tried again with backoff;
  - it ends only on a fatal error, with a non-zero status, and the service starts it again.
- The app starts a registered service that is not running (`systemctl --user start`, `launchctl kickstart`), and syncs inside itself meanwhile. A space still connecting after 20 seconds says why: no answer from its host, its key not read yet by the secrets command, or what the sync process said.

While the stream is healthy it reads nothing on a timer: a change event brings one catch-up read, and an idle space costs almost no D1 rows. A dropped stream reconnects with backoff.

## The service

The installers call `p99 sync service install`; on macOS, where P99.app is dragged to Applications, the app offers it on its first start with "Install the p99 command and its skill for your agents" (`p99 command install`, `p99 skill install`, then this), and Settings › Agents › Install p99 and its skill does the same at any time. It is per user and needs no administrator rights:

| System | What it registers |
| --- | --- |
| Linux | the systemd user unit `~/.config/systemd/user/p99-sync.service` (`$XDG_CONFIG_HOME` when set), enabled and started with `systemctl --user enable --now` |
| macOS | from inside P99.app: the agent `com.pitomd.p99.sync` the bundle carries in `Contents/Library/LaunchAgents/`, registered with `SMAppService`, so `System Settings > General > Login Items` lists it as P99 with the app's icon. A `p99` outside a bundle: the launchd agent `~/Library/LaunchAgents/com.p99.sync.plist`, loaded with `launchctl bootstrap gui/<uid>` |
| Windows | the logon task `p99-sync`, made with `schtasks /Create /SC ONLOGON` and started once |

Each runs the installed `p99` with `sync --serve --stay`, by its resolved path (on macOS `P99.app/Contents/MacOS/p99` inside the installed bundle, which stays where it is when an update swaps the bundle in place), and starts it again whenever it ends (systemd `Restart=always`, launchd `KeepAlive` with a ten-second `ThrottleInterval`). A service registered by an older `p99` restarted it only on failure: run `p99 sync service install` again to write the new unit or agent. `p99 sync service status` says whether the service is registered and the sync process runs; `p99 sync service uninstall` removes it, after which the sync process runs only while something uses it. A user unit runs only while the user is logged in; for a Linux machine that should hear pings with nobody logged in, `loginctl enable-linger` is the person's own choice.

Tests never start it: `.cargo/config.toml` sets `P99_SYNC_START=off`, which `p99 reader claim` honours, which the app honours too before starting the service, and `P99_SERVICE_DRY` makes `p99 sync service` write its file without calling systemctl, launchctl or schtasks.

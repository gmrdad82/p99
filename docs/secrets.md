# Secrets

P99 keeps a few secrets: a space's Cloudflare `token`, its P99 `key`, your sign-in (`[door] token`), a joined space's `session`, your own `code` and `authenticator`, and the optional `resend_key` and `access_client_secret`. The config never needs to hold one: each secret field says where its value comes from.

## The sources

| In the config | Where the value is |
| --- | --- |
| `"…"`, the value itself | the config file. P99 refuses a config file anyone else can read (mode 0600) |
| `{ env = "NAME" }` | an environment variable |
| `{ file = "~/.config/p99/token" }` | a file only you can read |
| `{ command = ["pass", "show", "p99/token"] }` | a command that prints the value; run with no shell, 20 seconds at most |
| a 1Password reference ([config](config.md)) | 1Password, through `op` |
| `"secret:NAME"` | your password manager, through `[secrets] command` |
| `"keychain:NAME"` | the system keychain |

Every config that worked before keeps working as it is: nothing moves a secret by itself.

## The system keychain

`keychain:NAME` reads the entry of the service `p99` and the account `NAME`:

- **macOS and iOS:** the Keychain, as a generic password. On iOS it is readable after the first unlock, on this device only, and never synced through iCloud.
- **macOS:** each entry's access list names both programs of the bundle, the P99 app and the `p99` command beside it (the background sync), by their code signature, so either reads what the other saved and an update keeps access. P99 never lets macOS ask for leave: an entry it cannot read without asking is shared by the program that saved it the next time that program reads it.
- **Linux:** the Secret Service on the session's D-Bus (GNOME Keyring, KWallet, KeePassXC). When none answers, P99 says so and names the other sources. It never falls back to a file.
- **Windows:** the Credential Manager, as the generic credential `p99:NAME`.
- **Android:** a key in the Android Keystore seals the value, which is kept in the app's private files.

A name is letters, digits and `. _ - @`, at most 128 characters, and may not start with `-` or `.`. P99 uses the field's own name: `door.token`, `<space>.token`, `<space>.key`, `<space>.session`, `<space>.code`, `<space>.authenticator`.

## Which is the default where

- **The app** keeps a new sign-in and a new join in the system keychain on every platform. When there is no keychain, it keeps the secret in the config (mode 0600) and says so.
- **The command line** writes what it always wrote, unless you ask:
  - `p99 signin … --store keychain` and `p99 join … --store keychain` keep the new secret in the keychain;
  - `[secrets] default = "keychain"` in the config makes the keychain the default for `p99 signin`, `p99 join` and `p99 setup`;
  - `--store config` keeps it in the config; `--store command:<name>` writes `secret:<name>`, after checking that your secret command already prints that same value under `<name>`.

## Moving one secret

```sh
p99 secrets move door.token --to keychain
p99 secrets move main.key --to command          # secret:main.key
p99 secrets move main.key --to command:p99-key  # secret:p99-key
```

`p99 secrets move <name>` reads the secret from wherever it is now, keeps it in the new place and rewrites the config's line. Moving to `command` needs the value already in your password manager under that name: P99 checks that the secret command prints it, and refuses otherwise. A keychain entry left behind by the move is removed. The value is never printed (`--json`: `{"name","was","kept","kind"}`).

## A password manager

To keep every key in a password manager, give P99 its command once and name each secret with `secret:NAME`:

```toml
[secrets]
command = ["pass", "show", "p99/{name}"]

[spaces.main]
token = "secret:main.token"
key = "secret:main.key"
```

P99 runs the command with `{name}` replaced, once per secret per command, with no shell, and reads the value from what it prints. Any tool that prints a secret works: `pass`, `gopass`, `bw get password`, `op read` with a 1Password reference, or a wrapper of your own that unlocks once and hands out many keys. This is the way to use a password manager; the keychain is for people who want none.

## Setting up a space without questions

`p99 setup --json --token-stdin` is for the app and for agents. It asks nothing, reads the Cloudflare token from standard input only and never prints it:

```sh
p99 setup --json --token-stdin --name "Ada Lovelace" --email ada@example.com \
  --slug acme --space-name "Acme Co" [--account <id>] [--host <host>…] [--store keychain|config|command:<name>]
```

Standard output carries one JSON line per step, then one final line:

```json
{"step":"token","state":"start","message":"checking the token with Cloudflare"}
{"step":"token","state":"done","message":"Cloudflare accepts the token"}
{"step":"account","state":"done","message":"account …"}
{"step":"database","state":"start","message":"…"}
…
{"step":"done","state":"done","message":"the space acme is set up"}
{"done":true,"space":{"slug":"acme","name":"Acme Co","account_id":"…","worker":"p99","version":"…","database":{"name":"…","id":"…"},"bucket":"…","token":"keychain","key":"keychain","mail":false,"hosts":[…],"sign_in":{…},"shared_sign_in":{"state":"linked","handle":"acme","door":"https://p99.pitomd.com"}}}
```

The steps, in order: `token`, `account`, `database`, `migrations`, `files`, `worker`, `sign-in`, `done`; each state is `start`, `done` or `failed`. A failure prints the step with `"state":"failed"`, then `{"error":{"code","message"}}`, and exits non-zero. The codes are `bad-token`, `missing-permission` (with `"permission"`, what the token lacks), `name-taken` (a Worker of that name uses another database; give `--worker`), `missing-answer` (a flag the run needs) and `failed`. `shared_sign_in` says whether the new space is on the shared sign-in: `state` is `linked` (with `handle` and `door`), `none` or `failed` (each with `why`); it is no step of its own, and a `failed` one leaves the space set up. The secrets the run makes are kept through `--store`, else `[secrets] default`, else as `p99 setup` always kept them.

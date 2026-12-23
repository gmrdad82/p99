# Deploy and migrate a space

A space takes a new version with the `p99` command line alone: the binary carries the Worker, its web files and its migrations (`p99 bundle` lists them, offline), and `p99 deploy` uploads that same build to the space's Cloudflare account. There is no other script and nothing to build. [The deploy guide](guides/deploy.md) explains what each step does; this page is the order to run them in.

## What a deploy reads

Every secret reaches `p99` through the environment or the config, never on the command line. Only the names matter here:

| Variable | What it is |
| --- | --- |
| `P99_TOKEN` | the Cloudflare API token of the space's account; it wins over the token the config names |
| `P99_KEY` | the space's own key (key id `p99`), when the config does not hold it |
| `P99_KEY_SPACE` | the slug of the space `P99_KEY` belongs to; a key for another space is refused |
| `P99_PROFILES` | the host of the shared profile store, for a space linked to it; without it the profile store is neither uploaded nor linked |
| `P99_PROFILES_TOKEN` | a Cloudflare token that reaches the profile store, for a linked space on another account than the store's |
| `P99_DOOR_HOST` | the host of the shared sign-in and board; without it, with `P99_PROFILES` alone, the shared board loses its host |
| `P99_RESEND_KEY` | optional: the Resend key the profile store mails its sign-in codes with |

With the token and the key named in the config through a secret command (`secret:<name>`, see [config](config.md)), a deploy is one line per space, each value read at that moment and never shown:

```sh
p99 deploy --space <slug>
```

A wrapper that puts values in the environment works the same way: `P99_TOKEN`, `P99_KEY` with `P99_KEY_SPACE`, and for a space on another Cloudflare account than the profile store, `P99_PROFILES_TOKEN`.

## The order

1. Check the build: `p99 bundle` names the Web version you mean to ship and lists its files and migrations.
2. Read the plan, read-only, for each space: `p99 migrate --plan --space <slug>`. It names the data-changing migrations (`GATED` in `src/bundle.rs`) this space has not run and ends with a hash. "Nothing to migrate" means `p99 deploy` needs no `--accept-plan`.
3. Deploy the space that holds the profile store first, with `P99_PROFILES` and `P99_DOOR_HOST` set: it uploads the store and the shared board on that account and links itself to it. When that space's config holds push keys (`apns_key`, `apns_kid` and `apns_team`, or `fcm_key`), the same deploy puts them on the store as its own secrets, and the store then forwards phone banners for the spaces that linked themselves ([privacy.md](privacy.md#the-shared-sign-in)); without them it forwards none, and the deploy says so.
4. Then each linked space, one at a time, with the same `P99_PROFILES` and `P99_DOOR_HOST`, and `P99_PROFILES_TOKEN` when the space is on another account. Each gets a new key of its own for the store.
5. A space whose plan listed migrations deploys with `p99 deploy --space <slug> --accept-plan <hash>`, the hash its own plan printed. A plan that changed meanwhile is refused: read it again.

A space that linked itself to the shared sign-in when `p99 setup` made it needs none of those variables. Its deploy keeps the link as the Worker holds it (the bindings `PROFILES_LINK` and `DOOR` and the secret `LINK_KEY`, which a deploy never changes), sends nothing to the shared sign-in, and writes the Worker's handle into a config that lacks it, so a second machine deploys the same space the same way. A space that was never linked stays unlinked: the deploy says so in one line and goes on; `p99 spaces link <slug>` links it and `p99 spaces unlink <slug>` takes it off. `p99 deploy --json` says which it is in `shared_sign_in`: `{"linked","handle","door","how"}`, where `how` is `self`, `token` (linked with the profile store's token) or `none`.

The two kinds of link never overwrite each other. A deploy with `P99_PROFILES` set stops before it writes anything when the space's Worker linked itself (`unlink it first with p99 spaces unlink <slug>`), and when the space's slug or handle is one a self-linked space holds or held on that store; set another `handle` for the space in the config then. A handle another token-linked space already uses is refused in words too. `p99 spaces link` refuses a Worker that holds `PROFILES_KEY`, and the store itself never grants a self-linked space the slug or handle of a token-linked one.

`p99 deploy` migrates before it uploads, so a Worker still on the old version keeps working while the database moves on. A deploy that stops half-way keeps what it applied: run the same command again and it goes on from there. Additive migrations (a new table, index or trigger, filled from rows already there) are not gated and need no plan.

## Check a deploy, read-only

- `curl -s https://<space address>/_p99/health` answers `{"ok":true,"version":"<version>"}` with the version just deployed.
- `p99 migrate --plan --space <slug>` says nothing is left to migrate.
- `p99 list --space <slug>` and `p99 board --space <slug>` read the cards.

None of these writes anything to the space.

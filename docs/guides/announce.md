---
title: Announce builds and landings
description: Name cards in commit trailers and run p99 announce after each deploy, so every card shows which hosts its fix is on.
sidebar:
  order: 6
---

P99 shows on each card where its fix has **landed**: on a branch only, or on which hosts. It learns this from your commits: you name cards in their trailers, and each deploy runs `p99 announce`, which tells P99 which host the build reached.

## 1. Name cards in commits

Add a `Fixes:` or `Refs:` trailer to the commit message, in the last paragraph:

```text
Keep the cart total in step after a remove

Fixes: BUG-11
Refs: FTR-7, IMP-5
```

- `Fixes:` says the commit fixes the card; the card **lands** on a host when its counted build carries the commit.
- `Refs:` links the commit to the card without fixing it; it shows in the card's commits and never lands it.

Any prefix with the right number names the card (`BUG-11`, `TSK-11`), and one trailer can name several, separated by commas or spaces. P99 reads git's own trailers, so `git commit --trailer "Fixes: BUG-11"` writes one too.

## 2. Know your hosts

A host is where a build lands: one hostname in one project. P99 counts a host's **latest announced build**, whatever its branch. A product with a production and a development address makes them two hosts, so a card reads `landed: dev.example.com, example.com`. A card fixed only on a branch no host's counted build carries shows "fixed on a branch".

## 3. Announce each deploy

Run `p99 announce` from the checkout you deployed, right after the deploy:

```sh
p99 announce dev.example.com
p99 announce example.com --version v1.4.0
```

```text
announced 4f1c2a9e main v1.4.0 to example.com: 3 cards (2 fixes)
```

It reads the last 500 commits (or the git range `--rev` names, such as `v1.3.0..HEAD`), collects their trailers, and posts the build: its commit, branch, version (`git describe --tags --always` unless `--version` says otherwise) and whether the checkout had uncommitted changes. The host is the one you name; with none, the space's only host decides. `--branch` overrides the branch git names, for a CI checkout on a detached head.

Announcing again replaces that host's build for that branch, so running it twice is harmless. The first time a card lands on a host is an event on the card, and when mail is on, the person who filed it is mailed then ("Fixed and shipped to example.com").

## From CI

A CI job needs only the space's signing key and a host, not the Cloudflare token. Keep the key in the CI's secret store and write a config for the job:

```sh
umask 077
cat > "$RUNNER_TEMP/p99.toml" <<EOF
[me]
name = "Release bot"
email = "releases@example.com"

[spaces.main]
account_id = "0123456789abcdef0123456789abcdef"
token = ""
key = "$P99_KEY"

[hosts."example.com"]
space = "main"
EOF
P99_CONFIG="$RUNNER_TEMP/p99.toml" p99 announce example.com --branch "$GITHUB_REF_NAME"
```

Check the whole history out (`fetch-depth: 0` in `actions/checkout`), so `git describe` and the 500 commits are there.

## Read the landings

`p99 list` ends each line with where the card has landed, and `p99 show` lists its commits with the hosts each reached. In JSON, a summary's `landing` is `{"branch", "hosts": [{"host","at","sha","version"}]}` ([the API reference](../reference/formats.md#hosts-and-landings)).

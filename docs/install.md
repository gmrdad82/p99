---
title: Install
description: Install P99 on Linux, macOS or Windows, or build the p99 binary from source on Linux, macOS or Windows, then set up a space and file the first card.
sidebar:
  order: 2
---

## Install a release

- **Linux (x86_64):** `curl -fsSL https://releases.pitomd.com/p99/install.sh | sh` installs the app, `p99`, the P99 skill and the background sync service under `~/.local`, with no root, after checking each download against the signed release list.
- **macOS (Apple silicon, macOS 26 or newer):** the disk image at <https://releases.pitomd.com/dl/p99-app/mac> holds P99.app, signed with a Developer ID and notarized; drag it to Applications. On its first start it offers to install the `p99` command and the skill; Settings › Agents › Install p99 and its skill shows which `p99` and skill are installed and updates them.
- **iPhone, iPad and Android:** there is no App Store or Google Play listing yet. Android 15 or newer takes the debug-signed APK of a release; iPhone and iPad builds are made from source on a Mac (`ui/package/README.md`).
- **Windows (10 or 11, 64-bit):** one installer, `P99-<version>-setup.exe`, holds the app, `p99` and the P99 skill; the signed release list at <https://releases.pitomd.com/p99-app/windows-x86_64/release.json> names the newest one with its size and SHA-256. It installs for you alone, in `%LOCALAPPDATA%\Programs\P99`, and asks for no administrator. It is not signed, so Windows says its publisher is unknown: choose More info, then Run anyway.

## Build from source

`p99` is one binary: the CLI and the Worker it uploads to Cloudflare. It builds on Linux, macOS and Windows with a Rust toolchain (1.97 or newer).

```sh
git clone <this repository>
cd p99
cargo build --release --locked -p p99
```

The binary is `target/release/p99`; put it on your PATH, then run `p99 skill install` to give your agents the P99 skill. `bin/install` does both on Linux and macOS, into `~/.local/bin`.

The P99 app, in `ui/`, builds and installs on its own and reads the same config and local copy as `p99`.

## Update

Build a newer checkout the same way, then carry the new Worker to your Cloudflare account:

```sh
p99 deploy
```

An install from releases.pitomd.com updates itself: `p99 update --check` says whether a newer P99 is out, `p99 update` installs it (the app, `p99` and its skill together), and `p99 update auto on` lets the app do it at its next start. A build from source updates by building again. See [updates.md](updates.md).

#!/bin/sh
set -eu

say() { printf '%s\n' "$*"; }

is_version() {
  case $1 in
    *[!0-9.]* | .* | *. | *..*) return 1 ;;
    *.*.*) return 0 ;;
    *) return 1 ;;
  esac
}

ours() { [ -f "$1" ] && grep -q '/opt/p99/' "$1" 2>/dev/null; }

main() {
  [ -n "${HOME:-}" ] || { say 'P99 uninstall: HOME is not set, so nothing was removed' >&2; exit 1; }
  dot=$HOME/.local
  bin=$dot/bin
  opt=$dot/opt/p99
  data=${XDG_DATA_HOME:-$dot/share}
  apps=$data/applications
  icons=$data/icons/hicolor
  here=$(cd "$(dirname "$0")" && pwd -P)

  p99=$here/p99
  ours "$bin/p99" && p99=$bin/p99
  if said=$("$p99" sync service uninstall </dev/null 2>&1); then say "p99 sync service uninstall: $said"; else say "The background service was not removed: $said" >&2; fi
  if said=$("$p99" skill uninstall </dev/null 2>&1); then say "p99 skill uninstall: $said"; else say "The P99 skill was not removed: $said" >&2; fi

  for prog in p99 p99-app; do
    if ours "$bin/$prog"; then rm -f "$bin/$prog" && say "Removed $bin/$prog."; fi
  done
  if [ -f "$apps/p99.desktop" ] && grep -q "/opt/p99/\|$bin/p99-app" "$apps/p99.desktop"; then
    rm -f "$apps/p99.desktop" && say "Removed $apps/p99.desktop."
    update-desktop-database "$apps" >/dev/null 2>&1 || :
  fi
  for size in 16x16 22x22 24x24 32x32 48x48 64x64 128x128 256x256 512x512; do
    if [ -f "$icons/$size/apps/p99.png" ]; then rm -f "$icons/$size/apps/p99.png" && say "Removed $icons/$size/apps/p99.png."; fi
  done
  for old in "$opt"/*; do
    name=${old##*/}
    if [ -d "$old" ] && is_version "$name"; then rm -rf "$old" && say "Removed P99 $name from $opt."; fi
  done
  rmdir "$opt" 2>/dev/null || :
  say "Kept your config (${XDG_CONFIG_HOME:-$HOME/.config}/p99), your keys and your local copy ($data/p99)."
}

main "$@"

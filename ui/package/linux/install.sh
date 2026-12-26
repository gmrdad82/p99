#!/bin/sh
set -eu

version='@VERSION@'

say() { printf '%s\n' "$*"; }
fail() { printf 'P99 install: %s\n' "$1" >&2; exit 1; }

is_version() {
  case $1 in
    *[!0-9.]* | .* | *. | *..*) return 1 ;;
    *.*.*) return 0 ;;
    *) return 1 ;;
  esac
}

ours() { [ -f "$1" ] && grep -q '/opt/p99/' "$1" 2>/dev/null; }

points_at() {
  ours "$1" || return 0
  grep -o '/opt/p99/[0-9][0-9.]*[0-9]' "$1" | head -n 1 | sed 's|.*/||'
}

busy() {
  real=$(cd "$1" 2>/dev/null && pwd -P) || return 1
  case $(ls -l /proc/[0-9]*/exe 2>/dev/null) in
    *" -> $real/"*) return 0 ;;
  esac
  return 1
}

place() {
  cp "$2" "$3.p99-new" && chmod "$1" "$3.p99-new" && mv -f "$3.p99-new" "$3"
}

on_path() {
  case ":${PATH:-}:" in
    *":$bin:"*) return 0 ;;
  esac
  line='export PATH="$HOME/.local/bin:$PATH"'
  case ${SHELL##*/} in
    zsh) file=${ZDOTDIR:-$HOME}/.zshrc ;;
    bash) file=$HOME/.bashrc ;;
    fish) say "Add $bin to your PATH: fish_add_path $bin"; return 0 ;;
    *) file=$HOME/.profile ;;
  esac
  if [ -f "$file" ] && grep -qxF "$line" "$file"; then
    say "$file already puts $bin on your PATH; open a new terminal to run p99."
  elif printf '\n%s\n' "$line" >>"$file" 2>/dev/null; then
    say "Added $bin to your PATH in $file; open a new terminal to run p99."
  else
    say "Add $bin to your PATH: add the line $line to $file."
  fi
}

main() {
  [ -n "${HOME:-}" ] || fail 'HOME is not set, so nothing was installed'
  here=$(cd "$(dirname "$0")" && pwd -P)
  tree=$(cd "$here/../../.." && pwd -P)
  [ "${here##*/}" = "$version" ] || fail "this installer belongs in a folder named $version"
  for file in "$here/p99" "$here/p99-app" "$here/p99.desktop" "$tree/bin/p99" "$tree/bin/p99-app"; do
    [ -f "$file" ] || fail "$file is missing; unpack the whole archive and run this again"
  done
  said=$("$here/p99" --version </dev/null 2>/dev/null | sed -n 1p) || said=''
  [ "$said" = "p99 $version (linux)" ] || fail "p99 $version does not run on this machine, so nothing was installed"

  dot=$HOME/.local
  bin=$dot/bin
  opt=$dot/opt/p99
  data=${XDG_DATA_HOME:-$dot/share}
  apps=$data/applications
  icons=$data/icons/hicolor
  mkdir -p "$bin" "$opt" "$apps"

  before=$(points_at "$bin/p99-app")
  before_cli=$(points_at "$bin/p99")
  older=''
  if [ -f "$bin/p99" ] && ! ours "$bin/p99"; then
    older=$("$bin/p99" --version </dev/null 2>/dev/null | sed -n 1p) || older=''
  fi
  running=0
  if [ -z "${P99_SERVICE_DRY:-}" ] && systemctl --user is-active -q p99-sync.service 2>/dev/null; then
    running=1
  fi

  if [ "$here" != "$(cd "$opt" && pwd -P)/$version" ]; then
    rm -rf "$opt/.$version.p99-new"
    cp -R "$here" "$opt/.$version.p99-new"
    rm -rf "${opt:?}/$version"
    mv "$opt/.$version.p99-new" "$opt/$version"
  fi
  if [ "$tree" != "$(cd "$dot" && pwd -P)" ]; then
    for prog in p99 p99-app; do
      place 755 "$tree/bin/$prog" "$bin/$prog" || fail "could not write $bin/$prog"
    done
    for icon in "$tree"/share/icons/hicolor/*/apps/p99.png; do
      [ -f "$icon" ] || continue
      size=${icon%/apps/p99.png}
      size=${size##*/}
      mkdir -p "$icons/$size/apps"
      place 644 "$icon" "$icons/$size/apps/p99.png"
    done
  fi
  say "Installed P99 $version: the app and p99 in $opt/$version, the commands p99 and p99-app in $bin."
  [ -z "$older" ] || say "It replaced $older; your config, keys and local copy stay where they are."

  for gone in "$opt/p99-app" "$opt/p99.png" "$opt/p99" "$bin/p99.old" "$bin/p99.staging" \
    "$apps/p99-tui.desktop" "$opt"/.p99-app.new* "$opt"/*.new.* "$bin"/.p99.new* "$bin"/.p99-update-*; do
    if [ -f "$gone" ] || [ -L "$gone" ]; then
      rm -f "$gone" && say "Removed $gone, left by an older P99."
    fi
  done
  for old in "$opt"/*; do
    name=${old##*/}
    [ -d "$old" ] && is_version "$name" || continue
    [ "$name" = "$version" ] || [ "$name" = "$before" ] || [ "$name" = "$before_cli" ] && continue
    if busy "$old"; then
      say "Kept P99 $name in $opt: it is still running. A later install removes it."
      continue
    fi
    rm -rf "$old" && say "Removed P99 $name from $opt."
  done

  case "$bin" in
    *[!A-Za-z0-9/._-]*) app="\"$bin/p99-app\"" ;;
    *) app="$bin/p99-app" ;;
  esac
  sed "s|@APP@|$app|g" "$here/p99.desktop" >"$apps/p99.desktop.p99-new" && mv -f "$apps/p99.desktop.p99-new" "$apps/p99.desktop"
  update-desktop-database "$apps" >/dev/null 2>&1 || :
  xdg-mime default p99.desktop x-scheme-handler/p99 >/dev/null 2>&1 || :
  gtk-update-icon-cache -q -t "$icons" >/dev/null 2>&1 || :
  say "Added the P99 entry, $apps/p99.desktop; it opens p99:// links too."

  if said=$("$bin/p99" skill install </dev/null 2>&1); then
    say "p99 skill install: $said"
  else
    say "p99 skill install did not finish ($said); run it again later." >&2
  fi
  if said=$("$bin/p99" sync service install </dev/null 2>&1); then
    say "p99 sync service install: $said"
    if [ "$running" = 1 ]; then
      systemctl --user restart p99-sync.service >/dev/null 2>&1 && say "Restarted the background sync on P99 $version."
    fi
  else
    say "p99 sync service install did not finish ($said); P99 still syncs while the app is open." >&2
  fi
  on_path
  say "Uninstall: $opt/$version/uninstall.sh (it keeps your config, keys and local copy)."
}

main "$@"

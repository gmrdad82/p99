#!/bin/sh
set -eu

SIGNER='RWSxPRbScw0dBOGxPzCka49XrifN189SC2XPvXt+g2/pX05ooc+2kIqg'
PLATFORM=linux-x86_64

fail() { printf 'P99 install: %s\n' "$1" >&2; exit 1; }

fields() {
  awk -v platform="$1" -v prefix="$2" -v app="$3" '
    function fail() { invalid = 1; exit 1 }
    function space() { while (substr(doc, pos, 1) ~ /^[ \t\r\n]$/) pos++ }
    function string(    c) {
      if (substr(doc, pos++, 1) != "\"") fail()
      value = ""
      while (pos <= length(doc)) {
        c = substr(doc, pos++, 1)
        if (c == "\"") return
        if (c == "\\" || c ~ /[[:cntrl:]]/) fail()
        value = value c
      }
      fail()
    }
    function number(    tail) {
      tail = substr(doc, pos)
      if (!match(tail, /^-?(0|[1-9][0-9]*)(\.[0-9]+)?([eE][+-]?[0-9]+)?/)) fail()
      pos += RLENGTH
      return substr(tail, 1, RLENGTH)
    }
    function parse(path, depth,    c, key) {
      if (depth > 32) fail()
      space()
      c = substr(doc, pos, 1)
      if (c == "{") {
        kind[path] = "object"
        pos++
        space()
        if (substr(doc, pos, 1) == "}") { pos++; return }
        while (1) {
          space()
          string()
          key = value
          if (key == "" || key ~ /\//) fail()
          if (seen[path SUBSEP key]++) fail()
          space()
          if (substr(doc, pos++, 1) != ":") fail()
          parse(path == "" ? key : path "/" key, depth + 1)
          space()
          c = substr(doc, pos++, 1)
          if (c == "}") return
          if (c != ",") fail()
        }
      }
      if (c == "[") {
        kind[path] = "array"
        pos++
        space()
        if (substr(doc, pos, 1) == "]") { pos++; return }
        while (1) {
          parse(path "[]", depth + 1)
          space()
          c = substr(doc, pos++, 1)
          if (c == "]") return
          if (c != ",") fail()
        }
      }
      if (c == "\"") { kind[path] = "string"; string(); text[path] = value; return }
      if (c ~ /[-0-9]/) { kind[path] = "number"; digits[path] = number(); return }
      if (substr(doc, pos, 4) == "true" || substr(doc, pos, 4) == "null") pos += 4
      else if (substr(doc, pos, 5) == "false") pos += 5
      else fail()
      kind[path] = "literal"
    }
    { doc = doc $0 "\n" }
    END {
      if (invalid) exit 1
      pos = 1
      parse("", 0)
      space()
      if (pos <= length(doc)) fail()
      if ("release" in kind) {
        version = text["release"]
        if (kind["release"] != "string" || version !~ /^[0-9]+\.[0-9]+(\.[0-9]+)?$/ || kind["lane"] != "string" || text["lane"] != "linux") fail()
      } else {
        version = text["version"]
        if (kind["version"] != "string" || version !~ /^[0-9]+\.[0-9]+\.[0-9]+(-[0-9A-Za-z.-]+)?$/) fail()
      }
      if (kind[""] != "object" || kind["app"] != "string" || text["app"] != app || kind["platforms"] != "object") fail()
      entry = "platforms/" platform
      if (!(entry in kind)) exit 3
      binary = entry
      if (kind[entry] != "object" || kind[binary] != "object") fail()
      url = text[binary "/url"]
      hash = text[binary "/sha256"]
      size = digits[binary "/size"]
      if (kind[binary "/url"] != "string" || index(url, prefix) != 1 || url ~ /[[:space:]@]/ || url ~ /\.\./ || length(url) == length(prefix)) fail()
      if (kind[binary "/sha256"] != "string" || length(hash) != 64 || hash ~ /[^0-9a-f]/) fail()
      if (kind[binary "/size"] != "number" || size !~ /^[1-9][0-9]*$/) fail()
      print version
      print url
      print hash
      print size
    }
  '
}

fetch() {
  curl --fail --silent --show-error --location --max-redirs 5 \
    --proto "$proto" --proto-redir "$proto" --tlsv1.2 --connect-timeout 15 --speed-limit 1024 --speed-time 60 "$@"
}

sha256() { sha256sum "$1" | cut -d ' ' -f 1; }

bytes() { dd if="$1" bs=1 skip="$2" count="$3" 2>/dev/null; }

hex() { od -An -tx1 | tr -d ' \n'; }

signed() {
  if command -v minisign >/dev/null 2>&1; then
    minisign -V -q -P "$3" -m "$1" -x "$2" >/dev/null 2>&1
    return
  fi
  printf '%s' "$3" | openssl base64 -d -A >"$tmp/key.bin" 2>/dev/null || return 1
  sed -n '2p' "$2" | tr -d '\r\n' | openssl base64 -d -A >"$tmp/sig.bin" 2>/dev/null || return 1
  sed -n '4p' "$2" | tr -d '\r\n' | openssl base64 -d -A >"$tmp/global.bin" 2>/dev/null || return 1
  trusted=$(sed -n '3p' "$2" | tr -d '\r')
  case $trusted in
    'trusted comment: '*) trusted=${trusted#trusted comment: } ;;
    *) return 1 ;;
  esac
  [ "$(wc -c <"$tmp/key.bin" | tr -d '[:space:]')" = 42 ] || return 1
  [ "$(wc -c <"$tmp/sig.bin" | tr -d '[:space:]')" = 74 ] || return 1
  [ "$(wc -c <"$tmp/global.bin" | tr -d '[:space:]')" = 64 ] || return 1
  [ "$(bytes "$tmp/sig.bin" 0 2)" = ED ] || return 1
  [ "$(bytes "$tmp/key.bin" 2 8 | hex)" = "$(bytes "$tmp/sig.bin" 2 8 | hex)" ] || return 1
  { printf '\060\052\060\005\006\003\053\145\160\003\041\000'; bytes "$tmp/key.bin" 10 32; } >"$tmp/key.der"
  openssl pkey -pubin -inform DER -in "$tmp/key.der" -out "$tmp/key.pem" >/dev/null 2>&1 || return 1
  bytes "$tmp/sig.bin" 10 64 >"$tmp/sig.raw"
  openssl dgst -blake2b512 -binary "$1" >"$tmp/digest" 2>/dev/null || return 1
  openssl pkeyutl -verify -rawin -pubin -inkey "$tmp/key.pem" -in "$tmp/digest" -sigfile "$tmp/sig.raw" >/dev/null 2>&1 || return 1
  { cat "$tmp/sig.raw"; printf '%s' "$trusted"; } >"$tmp/global.in"
  openssl pkeyutl -verify -rawin -pubin -inkey "$tmp/key.pem" -in "$tmp/global.in" -sigfile "$tmp/global.bin" >/dev/null 2>&1
}

checkable() {
  command -v minisign >/dev/null 2>&1 && return 0
  case "$(openssl version 2>/dev/null)" in
    "OpenSSL "[3-9]* | "OpenSSL "[1-9][0-9]*) return 0 ;;
  esac
  return 1
}

main() {
  [ $# = 0 ] || fail 'this installer takes no arguments'
  case "$(uname -s):$(uname -m)" in
    Linux:x86_64 | Linux:amd64) ;;
    Darwin:*) fail 'on a Mac, install P99 from its disk image on pitomd.com' ;;
    *) fail "there is no P99 build for $(uname -s) $(uname -m)" ;;
  esac
  base=https://releases.pitomd.com
  key=$SIGNER
  proto='=https'
  if [ "${PITO_RELEASES_URL+x}" = x ]; then
    case $PITO_RELEASES_URL in
      http://127.0.0.1:[1-9]*) ;;
      *) fail 'PITO_RELEASES_URL only takes a local test server' ;;
    esac
    port=${PITO_RELEASES_URL#http://127.0.0.1:}
    case $port in *[!0-9]*) fail 'PITO_RELEASES_URL only takes a local test server' ;; esac
    base=$PITO_RELEASES_URL
    proto='=http'
    key=${PITO_RELEASES_KEY:-$SIGNER}
  fi
  for tool in curl tar gzip sha256sum; do
    command -v "$tool" >/dev/null 2>&1 || fail "$tool is needed"
  done
  checkable || fail 'minisign or OpenSSL 3 or newer is needed to check the release signature, so nothing was installed'
  [ -n "${HOME:-}" ] || fail 'HOME is not set, so there is nowhere to install'

  tmp=$(mktemp -d "${TMPDIR:-/tmp}/p99-install.XXXXXXXX") || fail 'could not make a private temp folder; set TMPDIR'
  trap 'rm -rf "$tmp"' 0
  trap 'exit 130' INT
  trap 'exit 143' TERM

  list=$base/p99-app/$PLATFORM/release.json
  fetch --max-time 30 --output "$tmp/release.json" "$list" || fail "couldn't read $list, so nothing was installed"
  fetch --max-time 30 --output "$tmp/release.json.minisig" "$list.minisig" || fail "couldn't read $list.minisig, so nothing was installed"
  signed "$tmp/release.json" "$tmp/release.json.minisig" "$key" || fail "the release list's signature does not verify, so nothing was installed"
  fields "$PLATFORM" "$base/p99-app/" p99-app <"$tmp/release.json" >"$tmp/fields" || fail 'the release list is not a P99 release list, so nothing was installed'
  version=$(sed -n 1p "$tmp/fields")
  url=$(sed -n 2p "$tmp/fields")
  hash=$(sed -n 3p "$tmp/fields")
  size=$(sed -n 4p "$tmp/fields")
  printf 'Fetching P99 %s…\n' "$version"
  fetch --output "$tmp/p99.tar.gz" "$url" || fail 'the download failed, so nothing was installed'
  got=$(wc -c <"$tmp/p99.tar.gz" | tr -d '[:space:]')
  [ "$got" = "$size" ] || fail "the download is $got bytes, not $size, so nothing was installed"
  [ "$(sha256 "$tmp/p99.tar.gz")" = "$hash" ] || fail "the download's SHA-256 is not the signed one, so nothing was installed"
  tar -tvzf "$tmp/p99.tar.gz" >"$tmp/entries" 2>/dev/null || fail 'the download does not read as an archive, so nothing was installed'
  if grep -qv '^-' "$tmp/entries" || tar -tzf "$tmp/p99.tar.gz" | grep -Eq '^/|(^|/)\.\.(/|$)'; then
    fail 'the download holds something other than plain files inside it, so nothing was installed'
  fi
  mkdir "$tmp/tree"
  tar -xzf "$tmp/p99.tar.gz" -C "$tmp/tree" || fail 'the download does not unpack, so nothing was installed'
  [ -f "$tmp/tree/opt/p99/$version/install.sh" ] || fail "the download holds no installer for $version, so nothing was installed"
  sh "$tmp/tree/opt/p99/$version/install.sh"
}

main "$@"

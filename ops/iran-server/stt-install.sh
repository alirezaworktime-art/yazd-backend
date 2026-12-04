#!/bin/bash
# stt1: install the page's voice-to-text files: impyar-frontend/static/stt → <app>/stt (served by server.mjs at /stt/<name>).
#   bash stt-install.sh <impyar-frontend dir> <app dir> [owner]
# Every file listed in MANIFEST ("<sha256>  <name>") is copied, or joined from its <name>.partNN pieces (GitHub keeps files under
# 50 MB), and must match its sha256. The new folder replaces the old one only when every file is right; nothing else is touched.
# Exit 0 = installed or already installed (or the frontend has no such files); exit 1 = not installed (the old folder stays).
# The site works without these files (only the microphone button of the note boxes then says it could not get ready).
set -euo pipefail
FE=${1:?impyar-frontend dir}; APP=${2:?app dir}; OWN=${3:-}
SRC=$FE/static/stt; DST=$APP/stt; NEW=$APP/.stt.new; OLD=$APP/.stt.old
[ -s "$SRC/MANIFEST" ] || { echo "stt: impyar-frontend has no static/stt/MANIFEST — voice to text files not installed"; exit 0; }
if [ -d "$DST" ] && cmp -s "$SRC/MANIFEST" "$DST/MANIFEST" && (cd "$DST" && sha256sum --quiet --strict -c MANIFEST >/dev/null 2>&1); then
  echo "stt: voice to text files already installed and checked"; exit 0; fi
rm -rf "$NEW"; mkdir -p "$NEW"; trap 'rm -rf "$NEW"' EXIT   # a half-built copy never stays (also when cp/cat/chown fail)
bad() { echo "stt: $* — voice to text files not installed (the previous ones stay)"; rm -rf "$NEW"; exit 1; }
while read -r h n rest; do
  [ -n "${h:-}" ] || continue
  [[ "$h" =~ ^[0-9a-f]{64}$ ]] && [[ "$n" =~ ^[a-z0-9][a-z0-9._-]{0,63}$ ]] && [[ "$n" != *..* ]] && [ -z "${rest:-}" ] || bad "bad line in MANIFEST"
  if [ -f "$SRC/$n" ] && [ ! -L "$SRC/$n" ]; then cp "$SRC/$n" "$NEW/$n"
  else
    parts=$(cd "$SRC" && ls -1 -- "$n".part[0-9][0-9] 2>/dev/null | LC_ALL=C sort || true)
    [ -n "$parts" ] || bad "$n is missing"
    : > "$NEW/$n"; for x in $parts; do [ -f "$SRC/$x" ] && [ ! -L "$SRC/$x" ] || bad "$x is not a file"; cat "$SRC/$x" >> "$NEW/$n"; done
  fi
done < "$SRC/MANIFEST"
cp "$SRC/MANIFEST" "$NEW/MANIFEST"
(cd "$NEW" && sha256sum --quiet --strict -c MANIFEST) >/dev/null 2>&1 || bad "a file does not match its sha256"
chmod 755 "$NEW"; chmod 644 "$NEW"/*
[ -n "$OWN" ] && chown -R "$OWN:$OWN" "$NEW"
rm -rf "$OLD"; [ -d "$DST" ] && mv "$DST" "$OLD"; mv "$NEW" "$DST"; rm -rf "$OLD"
echo "stt: voice to text files installed and checked ($(grep -c . "$DST/MANIFEST") files)"

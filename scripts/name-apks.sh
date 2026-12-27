#!/usr/bin/env bash
# Copies the APKs of a release build under the names people download, and fails unless each one
# is there and holds native code for its own processor type only. Adds their checksums.
# Usage: scripts/name-apks.sh <version> <gradle output folder> <destination>
set -euo pipefail

version=$1 from=$2 to=$3
mkdir -p "$to"

for cpu in arm64-v8a armeabi-v7a x86_64 universal; do
  apk="$from/app-$cpu-release.apk"
  [ -f "$apk" ] || { echo "Missing $apk" >&2; exit 1; }

  found=$(unzip -Z1 "$apk" 'lib/*' | cut -d/ -f2 | sort -u | xargs)
  expected=$cpu
  [ "$cpu" = universal ] && expected="arm64-v8a armeabi-v7a x86 x86_64"
  [ "$found" = "$expected" ] || { echo "$apk holds code for: $found" >&2; exit 1; }

  cp "$apk" "$to/Atahon-$version-$cpu.apk"
done
(cd "$to" && sha256sum ./*.apk | sed 's| \./| |' > SHA256SUMS.txt)
ls -l "$to"

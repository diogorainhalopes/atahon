#!/usr/bin/env bash
# Fails unless every APK in a folder is signed with the key in the keystore. The generated Android
# project signs release builds with a debug key, unless Gradle is told otherwise.
# Usage: KEYSTORE_PASSWORD=... scripts/check-signer.sh <folder> <keystore> <alias>
set -euo pipefail

folder=$1 keystore=$2 alias=$3
apksigner=$(find "$ANDROID_HOME/build-tools" -name apksigner | sort -V | tail -1)

expected=$(keytool -exportcert -keystore "$keystore" -alias "$alias" -storepass:env KEYSTORE_PASSWORD | sha256sum | cut -d' ' -f1)
for apk in "$folder"/*.apk; do
  found=$("$apksigner" verify --print-certs "$apk" | sed -n 's/^.*certificate SHA-256 digest: //p' | sort -u)
  [ "$found" = "$expected" ] || { echo "$apk is signed by ${found:-nobody}, not by $expected" >&2; exit 1; }
done
echo "All signed by $expected"

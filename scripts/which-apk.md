

## Which file do I need?

| File ends in | For |
|---|---|
| `arm64-v8a.apk` | Almost every phone and tablet since 2017 |
| `armeabi-v7a.apk` | Older or very cheap phones |
| `x86_64.apk` | Emulators and Chromebooks |
| `universal.apk` | Everything. Larger, but always works |

To check a download, compare it with `SHA256SUMS.txt`: `sha256sum --check --ignore-missing SHA256SUMS.txt`

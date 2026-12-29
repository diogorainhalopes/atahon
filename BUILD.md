# Building Atahon

## What you need

- **Node.js 22** and npm. Not pnpm or yarn.
- **JDK 21**
- **Android SDK** with `ANDROID_HOME` set. Gradle downloads the SDK parts it misses if you have accepted the licenses (`sdkmanager --licenses`).
- A device with USB debugging, or an emulator. Atahon runs on Android 8 (API 26) and newer.

## Run it

```sh
npm ci
make android
```

This creates `android/`, builds a debug app, installs it and starts Metro.

`android/` and `ios/` are generated and not in git. Change `app.json`, `plugins/` or `modules/extension-bridge/` instead, then run `make prebuild`.

## Release build

```sh
make prebuild
cd android && ./gradlew assembleRelease
```

The APK is `android/app/build/outputs/apk/release/app-release.apk`. Two options:

- `-PreactNativeArchitectures=x86_64` builds for the emulator only, which is much faster. Use `arm64-v8a` for a phone.
- `-PapkPerCpu` makes one APK for each processor type and a universal one, as releases have.

Release builds are shrunk by R8. Code that extensions call, or that is found by name, needs a rule in `modules/extension-bridge/android/consumer-rules.pro`. Test such changes in a release build with a real extension.

A local build has a test signature, so Android will not install it over a downloaded release. Uninstalling the release first deletes its library and downloads.

## Checks

```sh
make lint    # ESLint and TypeScript
make test    # Jest
cd android && ./gradlew :extension-bridge:testReleaseUnitTest   # Kotlin
```

Pull requests run the first two. The app itself is built once a day from `main` by the **Daily build** workflow, which also runs the Kotlin tests. Build it yourself before you open a pull request that changes native code, `app.json` or dependencies.

## Releases

1. `python3 scripts/release.py version` shows the next version. It comes from the commits since the last release.
2. Write what changed for the people who use the app in `release-notes/<version>.md`, without the `v`, and merge it.
3. The maintainer starts the **Release APK** workflow on GitHub. It runs the checks, builds and signs the APKs, and publishes them with those notes and their checksums. It stops before building if the notes are missing.

## When something fails

| Problem | Try |
|---|---|
| `SDK location not found` | Set `ANDROID_HOME` |
| `Unable to find a matching variant`, or an unsupported Java version | Check that `java --version` says 21 |
| A native change does not show up | `make prebuild`, then build again |
| Metro serves old code | `npx expo start --clear` |
| Anything else after switching branches | `make clean`, then `npm ci` |

<div align="center">

<img src="assets/icon.png" width="96" height="96" alt="Atahon icon" />

# Atahon

**A manga reader for Android. Free, open source, and no account.**

[![GitHub release](https://img.shields.io/github/v/release/diogorainhalopes/atahon?style=flat-square&color=9D8FFF)](https://github.com/diogorainhalopes/atahon/releases)
[![Platform](https://img.shields.io/badge/platform-Android-green?style=flat-square)](https://github.com/diogorainhalopes/atahon/releases)
[![Expo SDK](https://img.shields.io/badge/Expo-55-blue?style=flat-square)](https://expo.dev)
[![License](https://img.shields.io/badge/license-Apache--2.0-gray?style=flat-square)](LICENSE)

[Download](https://github.com/diogorainhalopes/atahon/releases/latest) · [Quick start](https://diogorainhalopes.github.io/atahon/docs/quick-start/) · [Guide](https://diogorainhalopes.github.io/atahon/docs/)

</div>

---

| Library | A manga | Reader | Updates | Download settings |
|---|---|---|---|---|
| ![Library](docs/src/assets/screens/library.webp) | ![A manga](docs/src/assets/screens/manga.webp) | ![Reader](docs/src/assets/screens/read.webp) | ![Updates](docs/src/assets/screens/updates.webp) | ![Download settings](docs/src/assets/screens/download-settings.webp) |

## What it does

- **Runs Tachiyomi and Mihon extensions.** You add the repositories and choose the sources. Atahon comes with none.
- **Reads your way.** A long strip for webtoons, or page by page to the left, right or down.
- **Works offline.** Download chapters, let new ones download by themselves, and set a storage limit.
- **Tells you what is new.** It checks your library in the background.
- **Keeps everything on your phone.** No account, no cloud, no tracking.

## Build it

You need Node.js 20 or newer, JDK 21, the Android SDK with `ANDROID_HOME` set, and a device or an emulator.

```sh
npm ci
make android   # build and run
make lint      # ESLint and TypeScript
make test      # Jest
```

[BUILD.md](BUILD.md) covers release builds and problems with the setup.

## Find your way around

Atahon is an Expo and React Native app with a Kotlin module that runs the extensions.

| Folder | What is in it |
|---|---|
| `app/` | Screens, one file for each route |
| `src/db/` | SQLite schema, migrations and queries |
| `src/queries/` | TanStack Query hooks |
| `src/stores/` | Zustand stores for settings, the reader and downloads |
| `src/reader/` | The reader: viewers, gestures and controls |
| `src/theme/`, `src/components/ui/` | Design tokens and shared components, described in [DESIGN.md](DESIGN.md) |
| `modules/extension-bridge/` | The Kotlin module and the API that extensions expect |
| `docs/` | The website and guide, made with Astro |

[How it works](https://diogorainhalopes.github.io/atahon/docs/how-it-works/) explains the main parts.

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to pick up an issue and open a pull request. Report security problems as [SECURITY.md](SECURITY.md) describes.

## License

[Apache License 2.0](LICENSE). See [NOTICE](NOTICE) for credits.

The covers in the screenshots belong to their authors and publishers, listed in the [credits](https://diogorainhalopes.github.io/atahon/credits/). The comic page is from [Pepper&Carrot](https://www.peppercarrot.com) by David Revoy, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).

Atahon hosts no manga and is not affiliated with any source. Make sure you have the right to read what you open with it.

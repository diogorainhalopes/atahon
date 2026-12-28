<div align="center">

<img src="assets/icon.png" width="96" height="96" alt="" />

# Atahon

**A manga reader for Android. Free, open source, and no account.**

[Download](https://github.com/diogorainhalopes/atahon/releases/latest) · [Quick start](https://diogorainhalopes.github.io/atahon/docs/quick-start/) · [Guide](https://diogorainhalopes.github.io/atahon/docs/)

<img src=".github/screenshots.webp" alt="Four screens of Atahon: the library, a manga with its chapters, the reader, and new chapters by day" />

<sub>These screenshots show the next version, 0.7.0.</sub>

</div>

## What it does

- **Runs Tachiyomi and Mihon extensions.** You add the repositories and choose the sources. Atahon comes with none.
- **Reads your way.** A long strip for webtoons, or page by page to the left, right or down.
- **Works offline.** Download chapters, let new ones download by themselves, and set a storage limit.
- **Tells you what is new.** It checks your library in the background.
- **Keeps everything on your phone.** No account, no cloud, no tracking.

## Install it

Atahon needs Android 8 or newer. It is not on Google Play: download the APK from the [latest release](https://github.com/diogorainhalopes/atahon/releases/latest), open it, and allow your browser to install apps when Android asks.

## Build it

You need Node.js 22, JDK 21, the Android SDK with `ANDROID_HOME` set, and a device or an emulator.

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

## Contributing

Issues and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to pick up an issue and open a pull request. Report security problems as [SECURITY.md](SECURITY.md) describes.

## License and credits

Atahon is under the [Apache License 2.0](LICENSE). [NOTICE](NOTICE) names the projects it builds on.

Atahon hosts no manga and is not affiliated with any source. Make sure you have the right to read what you open with it.

<details>
<summary>Manga in the screenshots</summary>

The covers belong to their authors and publishers, who have no part in Atahon and do not endorse it. If you own one and want it removed, [open an issue](https://github.com/diogorainhalopes/atahon/issues) and it will be replaced.

| Manga | By | Publisher |
|---|---|---|
| Blue Lock | Muneyuki Kaneshiro and Yusuke Nomura | Kodansha |
| Chainsaw Man | Tatsuki Fujimoto | Shueisha |
| Dandadan | Yukinobu Tatsu | Shueisha |
| Frieren: Beyond Journey’s End | Kanehito Yamada and Tsukasa Abe | Shogakukan |
| Jujutsu Kaisen | Gege Akutami | Shueisha |
| Kagurabachi | Takeru Hokazono | Shueisha |
| One Piece | Eiichiro Oda | Shueisha |
| SPY x FAMILY | Tatsuya Endo | Shueisha |
| Witch Hat Atelier | Kamome Shirahama | Kodansha |

The comic page is from Give My Regards to Black Jack by SHUHO SATO, used under [the author's terms](https://densho810.com/free/) and made smaller.

</details>

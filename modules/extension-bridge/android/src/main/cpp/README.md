# Script engine

Some extensions run JavaScript from the site they read. They call `app.cash.quickjs.QuickJs` from
the app by name, so its package, classes and methods must keep their names.

- `quickjs-ng/` is [quickjs-ng](https://github.com/quickjs-ng/quickjs) v0.19.0
  (`1be9d97be830a174ac53ff64fa3d819d264c62df`), MIT license, with `quickjs-ng.patch` applied.
- The other C++ files and the Java classes come from Cash App's quickjs-java, in the
  [version Mihon uses](https://github.com/zhanghai/quickjs-java) (`547f5b1597`), Apache 2.0 license.
  They are changed for this engine and for the limits below.

## Limits

A script is stopped with a `QuickJsException`, which it cannot catch, when it runs for more than
30 seconds or uses more than 128 MB. `QuickJs.java` sets both. Time in Java methods that a script
calls does not count. One result may hold up to 64 MB.

The engine checks the time after a number of steps, however long a step takes. The patch makes slow
steps count for more, so a script is stopped soon after its time is up.

## Update the engine

1. Read the release notes and security advisories of quickjs-ng.
2. Replace the files in `quickjs-ng/` with the same files of the new version, then run
   `patch -p1 < ../quickjs-ng.patch` in that folder. Update the version above.
3. Run `./gradlew :extension-bridge:testReleaseUnitTest` in `android/`. It builds the engine for
   this computer and tests the limits.
4. Try an extension that runs scripts in a release build.

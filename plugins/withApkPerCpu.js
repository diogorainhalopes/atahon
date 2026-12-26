const { withAppBuildGradle } = require('expo/config-plugins');

// Only with -PapkPerCpu, so other builds keep making a single app-release.apk.
const GRADLE = `
if (project.hasProperty('apkPerCpu')) {
    android.splits.abi {
        enable true
        reset()
        include 'arm64-v8a', 'armeabi-v7a', 'x86_64'
        universalApk true
    }
}
`;

/** Lets a release build make one APK per processor type, plus one that runs on all of them. */
module.exports = (config) =>
  withAppBuildGradle(config, (gradle) => {
    gradle.modResults.contents += GRADLE;
    return gradle;
  });

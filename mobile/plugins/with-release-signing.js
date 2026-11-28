const { withAppBuildGradle } = require('expo/config-plugins')

/**
 * Signs release builds with a keystore that lives outside the repository.
 *
 * The native project is generated (`expo prebuild`), so the signing setup cannot be edited in
 * `android/app/build.gradle` by hand: this plugin writes it on every prebuild. The keystore is
 * named by four Gradle properties, given in `~/.gradle/gradle.properties`, with `-P`, or as
 * `ORG_GRADLE_PROJECT_*` environment variables (what `scripts/build-apk.mjs` does):
 *
 *   VOUCH_UPLOAD_STORE_FILE, VOUCH_UPLOAD_STORE_PASSWORD,
 *   VOUCH_UPLOAD_KEY_ALIAS, VOUCH_UPLOAD_KEY_PASSWORD
 *
 * Without them a release build is signed with the debug keystore, as in the Expo template, so
 * anyone can still build and run the app.
 */
const RELEASE_CONFIG = `        release {
            if (project.hasProperty('VOUCH_UPLOAD_STORE_FILE')) {
                storeFile file(project.property('VOUCH_UPLOAD_STORE_FILE'))
                storePassword project.property('VOUCH_UPLOAD_STORE_PASSWORD')
                keyAlias project.property('VOUCH_UPLOAD_KEY_ALIAS')
                keyPassword project.property('VOUCH_UPLOAD_KEY_PASSWORD')
            }
        }
`

module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (mod) => {
    let gradle = mod.modResults.contents
    if (gradle.includes('VOUCH_UPLOAD_STORE_FILE')) return mod

    // The release build type first: after the next step "release {" also appears in signingConfigs.
    const withBuildType = gradle.replace(
      /(buildTypes \{[\s\S]*?release \{[\s\S]*?)signingConfig signingConfigs\.debug/,
      "$1signingConfig project.hasProperty('VOUCH_UPLOAD_STORE_FILE') ? signingConfigs.release : signingConfigs.debug",
    )
    const withConfig = withBuildType.replace(/(signingConfigs \{\s*debug \{[\s\S]*?\n {8}\}\n)/, `$1${RELEASE_CONFIG}`)
    if (withBuildType === gradle || withConfig === withBuildType) {
      throw new Error('with-release-signing: android/app/build.gradle does not look like the Expo template any more.')
    }
    mod.modResults.contents = withConfig
    return mod
  })
}

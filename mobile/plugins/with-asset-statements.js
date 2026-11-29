const { AndroidConfig, withAndroidManifest, withStringsXml } = require('expo/config-plugins')

/**
 * Declares, from the app's side, that it belongs to the site it names as its wallet identity.
 *
 * The site already lists this package and its signing certificate in
 * /.well-known/assetlinks.json. Wallets that verify a dApp's identity (Phantom does before it
 * re-authorizes a session) also look for the app's own statement, which Android reads from the
 * `asset_statements` meta-data. Without it the wallet reports "Could not verify package" and
 * declines every reconnection.
 */
const SITE = 'https://vouch-psi-six.vercel.app'

module.exports = function withAssetStatements(config) {
  config = withStringsXml(config, (cfg) => {
    cfg.modResults = AndroidConfig.Strings.setStringItem(
      [
        {
          $: { name: 'asset_statements', translatable: 'false' },
          _: JSON.stringify([{ include: `${SITE}/.well-known/assetlinks.json` }]),
        },
      ],
      cfg.modResults,
    )
    return cfg
  })
  return withAndroidManifest(config, (cfg) => {
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(cfg.modResults)
    AndroidConfig.Manifest.addMetaDataItemToMainApplication(app, 'asset_statements', '@string/asset_statements', 'resource')
    return cfg
  })
}

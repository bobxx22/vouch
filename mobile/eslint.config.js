// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config')
const expoConfig = require('eslint-config-expo/flat')

module.exports = defineConfig([
  expoConfig,
  {
    // Build output, the generated native project and the generated program client.
    ignores: ['dist/*', 'android/*', 'generated/*', '.expo/*'],
  },
])

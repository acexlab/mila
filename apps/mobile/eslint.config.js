// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  { ignores: ['dist/*', 'android/*', 'ios/*', '.expo/*'] },
  // React Native <Text> renders apostrophes literally; this HTML rule doesn't apply.
  { rules: { 'react/no-unescaped-entities': 'off' } },
]);

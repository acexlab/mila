const { withPlugins } = require('expo/config-plugins');

/** Firebase's own build steps, kept away from a platform that has no Firebase settings file (they would fail there). */
module.exports = function withFirebase(config, { android, ios }) {
  const before = { android: { ...config.mods?.android }, ios: { ...config.mods?.ios } };
  const out = withPlugins(config, [
    '@react-native-firebase/app',
    '@react-native-firebase/auth',
    '@react-native-firebase/app-check',
    ['@react-native-firebase/messaging', { android: { notificationIcon: './assets/android-icon-monochrome.png', notificationColor: '#E9573F' } }],
  ]);
  if (!android) out.mods = { ...out.mods, android: before.android };
  if (!ios) out.mods = { ...out.mods, ios: before.ios };
  return out;
};

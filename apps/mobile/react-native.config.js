const files = require('./firebase-files');

/** Leaves Firebase's native code out of the platforms that have no Firebase settings file. */
const platforms = { ...(files.android ? {} : { android: null }), ...(files.ios ? {} : { ios: null }) };
module.exports = {
  dependencies: Object.fromEntries(['app', 'auth', 'app-check', 'messaging'].map((m) => [`@react-native-firebase/${m}`, { platforms }])),
};

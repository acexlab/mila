const { existsSync } = require('node:fs');
const { resolve } = require('node:path');

/**
 * Firebase's two settings files, from the Firebase console. A build without them is a working app that signs in
 * with the server's own codes and has no Firebase inside. See docs/guides/firebase.md.
 */
const find = (given, name) => {
  const path = resolve(__dirname, given || `firebase/${name}`);
  return existsSync(path) ? path : null;
};
module.exports = {
  android: find(process.env.GOOGLE_SERVICES_JSON, 'google-services.json'),
  ios: find(process.env.GOOGLE_SERVICE_INFO_PLIST, 'GoogleService-Info.plist'),
};

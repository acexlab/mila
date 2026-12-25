import type { ConfigContext, ExpoConfig } from 'expo/config';
import files from './firebase-files';

/** app.json, plus Firebase for the platforms whose settings file is present. */
export default function config({ config: base }: ConfigContext): ExpoConfig {
  const on = { android: !!files.android, ios: !!files.ios };
  const c = { ...base, extra: { ...base.extra, firebase: on } } as ExpoConfig;
  if (files.android) {
    c.android = {
      ...c.android, googleServicesFile: files.android,
      permissions: [...(c.android?.permissions ?? []), 'android.permission.POST_NOTIFICATIONS'],
    };
  }
  if (files.ios) {
    // Xcode turns "development" into "production" when it archives for the App Store.
    c.ios = { ...c.ios, googleServicesFile: files.ios, entitlements: { ...c.ios?.entitlements, 'aps-environment': 'development' } };
  }
  if (on.android || on.ios) {
    c.plugins = [
      ...(c.plugins ?? []),
      // Firebase for iPhone only builds with dynamic frameworks.
      ...(on.ios ? [['expo-build-properties', { ios: { useFrameworks: 'dynamic' } }] as [string, unknown]] : []),
      ['./plugins/with-firebase', on],
    ];
  }
  return c;
}

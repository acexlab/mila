import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const load = (env: Record<string, string>) => {
  jest.resetModules();
  const old = process.env;
  process.env = { ...old, ...env };
  try {
    const base = jest.requireActual('../../app.json').expo;
    const config = jest.requireActual('../../app.config').default({ config: structuredClone(base) });
    return { base, config, native: jest.requireActual('../../react-native.config').dependencies };
  } finally {
    process.env = old;
  }
};
const names = (c: { plugins: (string | [string])[] }) => c.plugins.map((p) => (Array.isArray(p) ? p[0] : p));

describe('Firebase in the build', () => {
  it('without the Firebase files nothing of Firebase gets into the app', () => {
    const { base, config, native } = load({ GOOGLE_SERVICES_JSON: '/none', GOOGLE_SERVICE_INFO_PLIST: '/none' });
    expect(config.extra.firebase).toEqual({ android: false, ios: false });
    expect(config.plugins).toEqual(base.plugins);
    expect(config.android).toEqual(base.android);
    expect(config.ios).toEqual(base.ios);
    for (const m of ['app', 'auth', 'app-check', 'messaging']) expect(native[`@react-native-firebase/${m}`].platforms).toEqual({ android: null, ios: null });
  });

  it('with the Android file only, Android gets it and iPhone stays as it was', () => {
    const file = join(mkdtempSync(join(tmpdir(), 'mila-')), 'google-services.json');
    writeFileSync(file, '{}');
    const { base, config, native } = load({ GOOGLE_SERVICES_JSON: file, GOOGLE_SERVICE_INFO_PLIST: '/none' });
    expect(config.extra.firebase).toEqual({ android: true, ios: false });
    expect(config.android.googleServicesFile).toBe(file);
    expect(config.android.permissions).toContain('android.permission.POST_NOTIFICATIONS');
    expect(names(config)).toContain('./plugins/with-firebase');
    expect(names(config)).not.toContain('expo-build-properties');
    expect(config.ios).toEqual(base.ios);
    expect(native['@react-native-firebase/app'].platforms).toEqual({ ios: null });
  });
});

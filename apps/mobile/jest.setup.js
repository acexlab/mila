// The Android build job sets these for the app it builds. Tests choose for themselves.
for (const k of Object.keys(process.env)) if (k.startsWith('EXPO_PUBLIC_')) delete process.env[k];

/* In-memory SecureStore for tests (the real one is the OS keystore). */
jest.mock('expo-secure-store', () => {
  const m = new Map();
  return {
    AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 0,
    getItemAsync: jest.fn(async (k) => (m.has(k) ? m.get(k) : null)),
    setItemAsync: jest.fn(async (k, v) => void m.set(k, v)),
    deleteItemAsync: jest.fn(async (k) => void m.delete(k)),
    __store: m,
  };
});
jest.mock('expo-crypto', () => ({ randomUUID: () => require('crypto').randomUUID() }));

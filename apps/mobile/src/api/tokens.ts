import * as SecureStore from './secure-store';

const REFRESH_KEY = 'mila.refresh';
const DEVICE_KEY = 'mila.device';

/**
 * Access token lives in memory only. The refresh token lives in the OS keystore
 * (expo-secure-store). Neither is ever written to AsyncStorage or logs. Web test build: see secure-store.web.ts.
 */
let accessToken: string | null = null;

export const tokens = {
  getAccess: () => accessToken,
  setAccess: (t: string | null) => {
    accessToken = t;
  },
  getRefresh: () => SecureStore.getItemAsync(REFRESH_KEY),
  setRefresh: (t: string) => SecureStore.setItemAsync(REFRESH_KEY, t, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }),
  async clear() {
    accessToken = null;
    await SecureStore.deleteItemAsync(REFRESH_KEY);
  },
  async deviceId(): Promise<string> {
    let id = await SecureStore.getItemAsync(DEVICE_KEY);
    if (!id) {
      const { randomUUID } = await import('expo-crypto');
      id = randomUUID();
      await SecureStore.setItemAsync(DEVICE_KEY, id);
    }
    return id;
  },
};

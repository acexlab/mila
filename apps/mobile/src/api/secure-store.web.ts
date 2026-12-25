/**
 * Browser version, used only by the web test build. Browsers have no keystore, so the refresh token sits
 * in localStorage, where a script injected into the page could read it. The server only hands the web
 * build to testers with fake people (staging). A public web app needs an httpOnly cookie instead.
 */
const memory = new Map<string, string>();
export const AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY = 0;

export async function getItemAsync(key: string): Promise<string | null> {
  try {
    return window.localStorage.getItem(key) ?? memory.get(key) ?? null;
  } catch {
    return memory.get(key) ?? null; // private mode or a sandboxed frame
  }
}
export async function setItemAsync(key: string, value: string, _options?: unknown): Promise<void> {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* kept in memory for this visit */
  }
}
export async function deleteItemAsync(key: string): Promise<void> {
  memory.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* nothing stored */
  }
}

/* The browser versions of the microphone and the token store (iPhone Safari test build). */
import { micStatus, requestMic } from '../features/live/audio/mic.web';
import { deleteItemAsync, getItemAsync, setItemAsync } from '../api/secure-store.web';

// The demo build never opens the microphone, and the APK workflow runs these tests with demo mode on.
jest.mock('../api/config', () => ({ MOCK: false }));

const set = (target: object, key: string, value: unknown) => Object.defineProperty(target, key, { value, configurable: true, writable: true });
const stop = jest.fn();

describe('microphone in the browser', () => {
  beforeEach(() => stop.mockClear());

  it('is blocked where the browser offers no microphone', async () => {
    set(navigator, 'mediaDevices', undefined);
    expect(await micStatus()).toBe('blocked');
    expect(await requestMic()).toBe('blocked');
  });

  it('asks first, turns the microphone off again, and remembers a yes that Safari still reports as "prompt"', async () => {
    set(navigator, 'mediaDevices', { getUserMedia: async () => ({ getTracks: () => [{ stop }] }) });
    set(navigator, 'permissions', { query: async () => ({ state: 'prompt' }) });
    expect(await micStatus()).toBe('ask');
    expect(await requestMic()).toBe('granted');
    expect(stop).toHaveBeenCalledTimes(1);
    expect(await micStatus()).toBe('granted');
  });

  it('a later no wins over the remembered yes', async () => {
    set(navigator, 'permissions', { query: async () => ({ state: 'denied' }) });
    expect(await micStatus()).toBe('blocked');
  });
});

describe('token store in the browser', () => {
  it('keeps working when storage is refused', async () => {
    set(window, 'localStorage', { getItem: () => { throw new Error('refused'); }, setItem: () => { throw new Error('refused'); }, removeItem: () => { throw new Error('refused'); } });
    await setItemAsync('k', 'v');
    expect(await getItemAsync('k')).toBe('v');
    await deleteItemAsync('k');
    expect(await getItemAsync('k')).toBeNull();
  });
});

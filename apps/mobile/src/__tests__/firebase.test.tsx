import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as SecureStore from 'expo-secure-store';
import { Linking, Text } from 'react-native';
import { ApiError } from '../api/errors';
import { httpBackend } from '../api/http-backend';
import { tokens } from '../api/tokens';
import { PushCell } from '../features/push/PushCell';
import { PushPrompt } from '../features/push/PushPrompt';
import { usePush } from '../features/push/usePush';
import { SessionProvider, useSession } from '../state/session';
import { ThemeProvider } from '../theme';

/** A stand-in for the phone's Firebase. Only the native modules are fake; everything of ours is real. */
const mockFb = {
  user: null as null | { phoneNumber: string },
  authListeners: new Set<(u: unknown) => void>(),
  sent: [] as string[],
  rightCode: '123456',
  sendError: null as null | string,
  appCheck: 'attested' as string | null,
  permission: -1,
  answer: 1,
  opened: null as null | ((m: unknown) => void),
  tokenChanged: null as null | ((t: string) => void),
  setUser(u: { phoneNumber: string } | null) {
    this.user = u;
    this.authListeners.forEach((l) => l(u));
  },
};
const mockErr = (code: string) => Object.assign(new Error(`[${code}] secret detail`), { code });
jest.mock('expo-constants', () => ({ __esModule: true, default: { expoConfig: { extra: { firebase: { ios: true, android: true } } } } }));
jest.mock('@react-native-firebase/auth', () => ({
  getAuth: () => ({ get currentUser() { return mockFb.user; } }),
  signInWithPhoneNumber: async (_: unknown, phone: string) => {
    if (mockFb.sendError) throw mockErr(mockFb.sendError);
    mockFb.sent.push(phone);
    return { confirm: async (code: string) => { if (code !== mockFb.rightCode) throw mockErr('auth/invalid-verification-code'); mockFb.setUser({ phoneNumber: phone }); } };
  },
  getIdToken: async () => 'firebase-id-token-1234567890',
  signOut: async () => mockFb.setUser(null),
  onAuthStateChanged: (_: unknown, l: (u: unknown) => void) => { mockFb.authListeners.add(l); l(mockFb.user); return () => mockFb.authListeners.delete(l); },
}));
jest.mock('@react-native-firebase/app-check', () => ({
  initializeAppCheck: () => ({}),
  getToken: async () => { if (!mockFb.appCheck) throw mockErr('appCheck/unknown'); return { token: mockFb.appCheck }; },
}));
jest.mock('@react-native-firebase/messaging', () => ({
  AuthorizationStatus: { NOT_DETERMINED: -1, DENIED: 0, AUTHORIZED: 1, PROVISIONAL: 2 },
  getMessaging: () => ({}),
  hasPermission: async () => mockFb.permission,
  requestPermission: async () => (mockFb.permission = mockFb.answer),
  isDeviceRegisteredForRemoteMessages: () => true,
  registerDeviceForRemoteMessages: async () => undefined,
  getToken: async () => 'push-token-1234567890',
  onTokenRefresh: (_: unknown, l: (t: string) => void) => { mockFb.tokenChanged = l; return () => (mockFb.tokenChanged = null); },
  onMessage: () => () => undefined,
  onNotificationOpenedApp: (_: unknown, l: (m: unknown) => void) => { mockFb.opened = l; return () => (mockFb.opened = null); },
  getInitialNotification: async () => null,
}));
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({ router: { navigate: (...a: unknown[]) => mockNavigate(...a) } }));

const PAIR = { accessToken: 'at', refreshToken: 'rt', accessExpiresAt: '', isNewUser: true };
const calls: { path: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
const at = (path: string) => calls.filter((c) => c.path === path);
const PHONE = '+919847012345';
const ok = (body: object) => ({ status: 200, ok: true, json: async () => body });
const server = { start: (): object => ok({ via: 'sms', firebase: null }) };

beforeEach(async () => {
  await tokens.clear();
  await SecureStore.setItemAsync('mila.device', 'test-device-1');
  Object.assign(mockFb, { user: null, sent: [], sendError: null, appCheck: 'attested', permission: -1, answer: 1 });
  calls.length = 0;
  server.start = () => ok({ via: 'sms', firebase: null });
  mockNavigate.mockClear();
  global.fetch = jest.fn(async (url: string, init?: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: init?.body ? JSON.parse(init.body as string) : {}, headers: init?.headers as Record<string, string> });
    if (path === '/v1/auth/otp/start') return server.start() as Response;
    return { status: path.startsWith('/v1/auth/') ? 200 : 204, ok: true, json: async () => PAIR } as Response;
  }) as unknown as typeof fetch;
});
const wrap = (ui: React.ReactNode) => render(<ThemeProvider scheme="light"><QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { gcTime: 0 }, mutations: { gcTime: 0 } } })}>{ui}</QueryClientProvider></ThemeProvider>);

describe('SMS sign-in through Firebase', () => {
  it('sends the SMS from the phone, trades the proof for our own session and forgets the Firebase one', async () => {
    await httpBackend.startOtp(PHONE);
    expect(mockFb.sent).toEqual([PHONE]);
    expect(at('/v1/auth/otp/start')).toHaveLength(1); // the server's limits come first
    expect((await httpBackend.verifyOtp(PHONE, '123456')).isNewUser).toBe(true);
    expect(at('/v1/auth/firebase')).toHaveLength(1);
    expect(at('/v1/auth/firebase')[0]!.body).toMatchObject({ idToken: 'firebase-id-token-1234567890', platform: 'ios' });
    expect(at('/v1/auth/firebase')[0]!.headers['X-Firebase-AppCheck']).toBe('attested');
    expect(await tokens.getRefresh()).toBe('rt');
    expect(mockFb.user).toBeNull();
  });

  it('explains a wrong code, and too many tries, without Firebase wording', async () => {
    await httpBackend.startOtp(PHONE);
    const wrong = await httpBackend.verifyOtp(PHONE, '000000').catch((e: unknown) => e);
    expect(wrong).toBeInstanceOf(ApiError);
    expect(ApiError.message(wrong)).toMatch(/code isn't right/);
    expect(at('/v1/auth/firebase')).toHaveLength(0);
    mockFb.sendError = 'auth/too-many-requests';
    const many = await httpBackend.startOtp(PHONE).catch((e: unknown) => e);
    expect(ApiError.message(many)).toMatch(/Too many tries/);
  });

  it('never signs in with a number that was verified earlier', async () => {
    mockFb.user = { phoneNumber: '+919000000000' };
    await httpBackend.startOtp(PHONE);
    await expect(httpBackend.verifyOtp(PHONE, '000000')).rejects.toBeInstanceOf(ApiError);
    expect(at('/v1/auth/firebase')).toHaveLength(0);
  });

  it('sends nothing when the server says the limit is reached', async () => {
    server.start = () => ({ status: 429, ok: false, json: async () => ({ error: { code: 'RATE_LIMITED', message: 'Too many codes', retryable: true, correlationId: 'c' } }) });
    await expect(httpBackend.startOtp(PHONE)).rejects.toMatchObject({ status: 429 });
    expect(mockFb.sent).toEqual([]);
  });

  it('uses the server code for the numbers the server handles itself', async () => {
    server.start = () => ok({ via: 'code', expiresInSeconds: 300 });
    await httpBackend.startOtp('+919999000001');
    await httpBackend.verifyOtp('+919999000001', '482913');
    expect(mockFb.sent).toEqual([]);
    expect(at('/v1/auth/otp/verify')[0]!.body).toMatchObject({ code: '482913' });
  });

  it('signs in by itself when Android reads the SMS, and only once', async () => {
    const Status = () => <Text>{useSession().status}</Text>;
    await wrap(<SessionProvider><Status /></SessionProvider>);
    await screen.findByText('signedOut');
    await act(async () => { await httpBackend.startOtp(PHONE); });
    await act(async () => mockFb.setUser({ phoneNumber: PHONE }));
    await screen.findByText('signedIn');
    expect(at('/v1/auth/firebase')).toHaveLength(1);
  });
});

describe('App Check', () => {
  it('is sent where the server asks for it and nowhere else', async () => {
    await httpBackend.liveJoin('audio');
    await httpBackend.swipe('u', 'like', 'k');
    await httpBackend.markRead('m');
    expect(calls.map((c) => c.headers['X-Firebase-AppCheck'])).toEqual(['attested', 'attested', undefined]);
  });
  it('lets the server decide when the phone cannot prove itself', async () => {
    mockFb.appCheck = null;
    await httpBackend.liveJoin('audio');
    expect(calls[0]!.headers['X-Firebase-AppCheck']).toBeUndefined();
  });
});

describe('notifications', () => {
  const Push = () => { usePush(); return null; };

  it('asks only after a tap, then registers this phone', async () => {
    await wrap(<><Push /><PushPrompt /></>);
    const button = await screen.findByText('Turn On Notifications');
    expect(at('/v1/me/push-tokens')).toHaveLength(0);
    await fireEvent.press(button);
    await waitFor(() => expect(at('/v1/me/push-tokens')).toHaveLength(1));
    expect(at('/v1/me/push-tokens')[0]!.body).toEqual({ token: 'push-token-1234567890', platform: 'ios' });
    await waitFor(() => expect(screen.queryByText('Turn On Notifications')).toBeNull());
  });

  it('"Not Now" is remembered', async () => {
    const first = await wrap(<PushPrompt />);
    await fireEvent.press(await screen.findByText('Not Now'));
    await waitFor(() => expect(screen.queryByText('Not Now')).toBeNull());
    await first.unmount();
    await wrap(<PushPrompt />);
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    expect(screen.queryByText('Turn On Notifications')).toBeNull();
  });

  it('the row on the You tab asks once, and after that opens the phone settings', async () => {
    const settings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await wrap(<PushCell />);
    await fireEvent.press(await screen.findByText('Notifications'));
    await waitFor(() => expect(mockFb.permission).toBe(1));
    expect(settings).not.toHaveBeenCalled();
    await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
    await fireEvent.press(screen.getByText('Notifications'));
    await waitFor(() => expect(settings).toHaveBeenCalledTimes(1));
    settings.mockRestore();
  });

  it('registers at start when already allowed, follows token changes, and a tap opens Matches', async () => {
    mockFb.permission = 1;
    await wrap(<Push />);
    await waitFor(() => expect(at('/v1/me/push-tokens')).toHaveLength(1));
    await act(async () => mockFb.tokenChanged?.('push-token-changed'));
    await waitFor(() => expect(at('/v1/me/push-tokens')[1]?.body.token).toBe('push-token-changed'));
    await act(async () => mockFb.opened?.({ data: { kind: 'message' } }));
    expect(mockNavigate).toHaveBeenCalledWith('/(tabs)/matches');
  });
});

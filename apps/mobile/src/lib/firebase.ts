import type { ConfirmationResult } from '@react-native-firebase/auth';
import Constants from 'expo-constants';
import { PermissionsAndroid, Platform } from 'react-native';
import { MOCK } from '../api/config';
import { ApiError } from '../api/errors';

/**
 * Everything the app uses Firebase for: SMS sign-in, App Check and push. On only when the build had the platform's
 * Firebase settings file (app.config.ts). Loaded on first use, because the native code is missing in other builds.
 */
const built = Constants.expoConfig?.extra?.firebase as { android?: boolean; ios?: boolean } | undefined;
export const firebaseOn: boolean = !MOCK && (Platform.OS === 'ios' ? !!built?.ios : Platform.OS === 'android' ? !!built?.android : false);

// Plain requires, because an import at the top would look for the native code at start-up in every build.
/* eslint-disable @typescript-eslint/no-require-imports */
const native = {
  auth: () => require('@react-native-firebase/auth') as typeof import('@react-native-firebase/auth'),
  appCheck: () => require('@react-native-firebase/app-check') as typeof import('@react-native-firebase/app-check'),
  messaging: () => require('@react-native-firebase/messaging') as typeof import('@react-native-firebase/messaging'),
};
/* eslint-enable @typescript-eslint/no-require-imports */

// ---- SMS sign-in

/** Set before the SMS goes out: Android can read it before Firebase hands us the confirmation. */
let waiting: { phone: string; sms: ConfirmationResult | null } | null = null;
let typing = false;

const PLAIN: Record<string, string> = {
  'auth/invalid-verification-code': "That code isn't right. Check the SMS and try again.",
  'auth/missing-verification-code': "That code isn't right. Check the SMS and try again.",
  'auth/session-expired': 'That code has expired. Tap Resend Code.',
  'auth/code-expired': 'That code has expired. Tap Resend Code.',
  'auth/invalid-phone-number': "That number doesn't look right. Check it and try again.",
  'auth/too-many-requests': 'Too many tries. Wait a while and try again.',
  'auth/quota-exceeded': "We can't send codes right now. Try again later.",
};
function plain(e: unknown, fallback: string): ApiError {
  if (e instanceof ApiError) return e;
  const code = (e as { code?: string }).code ?? '';
  if (code === 'auth/network-request-failed') return ApiError.network();
  const limited = code === 'auth/too-many-requests' || code === 'auth/quota-exceeded';
  return new ApiError(limited ? 429 : 400, limited ? 'RATE_LIMITED' : 'VALIDATION_FAILED', PLAIN[code] ?? fallback, !PLAIN[code], 'none');
}

export async function sendSms(phone: string): Promise<void> {
  const { getAuth, signInWithPhoneNumber, signOut } = native.auth();
  try {
    if (getAuth().currentUser) await signOut(getAuth()); // left over from a sign-in that was cut off
    waiting = { phone, sms: null };
    const sms = await signInWithPhoneNumber(getAuth(), phone);
    if (waiting?.phone === phone) waiting.sms = sms;
  } catch (e) {
    waiting = null;
    throw plain(e, "We couldn't send the code. Try again.");
  }
}

export async function confirmSms(phone: string, code: string): Promise<void> {
  const { getAuth } = native.auth();
  if (getAuth().currentUser?.phoneNumber === phone) return; // Android already read the SMS
  if (waiting?.phone !== phone || !waiting.sms) throw plain({ code: 'auth/session-expired' }, '');
  typing = true;
  try {
    await waiting.sms.confirm(code);
  } catch (e) {
    // Reading the SMS uses the code up, so typing it at the same moment fails even though the number is proven.
    if (getAuth().currentUser?.phoneNumber !== phone) throw plain(e, "We couldn't check the code. Try again.");
  } finally {
    typing = false;
  }
}

export async function smsProof(): Promise<string> {
  const { getAuth, getIdToken } = native.auth();
  const user = getAuth().currentUser;
  if (!user) throw plain({ code: 'auth/session-expired' }, '');
  return getIdToken(user);
}

/** Our own session takes over, so the phone keeps no Firebase sign-in. */
export async function forgetSms(): Promise<void> {
  const { getAuth, signOut } = native.auth();
  waiting = null;
  await signOut(getAuth()).catch(() => undefined);
}

export function onSmsRead(proven: () => void): () => void {
  if (!firebaseOn) return () => undefined;
  return later(async () => {
    const { getAuth, onAuthStateChanged } = native.auth();
    return [onAuthStateChanged(getAuth(), (u) => {
      if (u?.phoneNumber && !typing && waiting?.phone === u.phoneNumber) proven();
    })];
  });
}

// ---- App Check

let appCheck: import('@react-native-firebase/app-check').AppCheck | null = null;

/** Null when the phone can't prove itself: the server decides whether that is allowed. */
export async function appCheckToken(): Promise<string | null> {
  if (!firebaseOn) return null;
  try {
    const m = native.appCheck();
    appCheck ??= m.initializeAppCheck(undefined, {
      provider: { providerOptions: {
        android: { provider: __DEV__ ? 'debug' : 'playIntegrity' },
        apple: { provider: __DEV__ ? 'debug' : 'appAttestWithDeviceCheckFallback' },
      } },
      isTokenAutoRefreshEnabled: true,
    });
    return (await m.getToken(appCheck)).token;
  } catch {
    return null;
  }
}

// ---- Push

/** none: this build has no push. ask: not asked yet, or Android would still show its question. */
export type PushState = 'none' | 'ask' | 'on' | 'denied';
const needsAndroidPermission = Platform.OS === 'android' && Number(Platform.Version) >= 33;

export async function pushState(): Promise<PushState> {
  if (!firebaseOn) return 'none';
  if (needsAndroidPermission) return (await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS!)) ? 'on' : 'ask';
  const m = native.messaging();
  return fromStatus(m, await m.hasPermission(m.getMessaging()));
}

export async function askForPush(): Promise<PushState> {
  if (!firebaseOn) return 'none';
  if (needsAndroidPermission) {
    const r = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS!);
    return r === 'granted' ? 'on' : r === 'never_ask_again' ? 'denied' : 'ask';
  }
  const m = native.messaging();
  return fromStatus(m, await m.requestPermission(m.getMessaging()));
}

function fromStatus({ AuthorizationStatus: S }: typeof import('@react-native-firebase/messaging'), s: number): PushState {
  return s === S.AUTHORIZED || s === S.PROVISIONAL ? 'on' : s === S.DENIED ? 'denied' : 'ask';
}

/** Hands over this phone's token now and whenever it changes, and says when something arrived or was tapped. */
export function followPush(on: { token: (t: string) => void; arrived: () => void; tapped: () => void }): () => void {
  return later(async () => {
    const m = native.messaging();
    const messaging = m.getMessaging();
    if (Platform.OS === 'ios' && !m.isDeviceRegisteredForRemoteMessages(messaging)) await m.registerDeviceForRemoteMessages(messaging);
    const offs = [
      m.onTokenRefresh(messaging, on.token),
      m.onMessage(messaging, on.arrived),
      m.onNotificationOpenedApp(messaging, on.tapped),
    ];
    void m.getInitialNotification(messaging).then((n) => n && on.tapped(), () => undefined);
    void m.getToken(messaging).then(on.token, () => undefined); // offline: tried again at the next start
    return offs;
  });
}

/** Listeners that take a moment to attach, with a stop that also works before they are attached. */
function later(attach: () => Promise<(() => void)[]>): () => void {
  let stopped = false;
  let offs: (() => void)[] = [];
  attach().then((o) => {
    if (stopped) o.forEach((f) => f());
    else offs = o;
  }, () => undefined);
  return () => {
    stopped = true;
    offs.forEach((f) => f());
  };
}

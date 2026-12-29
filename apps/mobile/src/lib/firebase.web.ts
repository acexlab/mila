import type { FirebaseWebConfig } from '@mila/shared';
import type { Auth, ConfirmationResult } from 'firebase/auth';
import type * as Native from './firebase';
import { plain } from './sms-errors';

/**
 * SMS sign-in in the browser. The server hands over the settings when it wants an SMS sent, so one build works with
 * and without Firebase, and Google's code loads only then. App Check and push exist only in the installed app.
 */
export const firebaseOn: typeof Native.firebaseOn = false;
export const onSmsRead: typeof Native.onSmsRead = () => () => undefined;
export const appCheckToken: typeof Native.appCheckToken = async () => null;
export const pushState: typeof Native.pushState = async () => 'none';
export const askForPush: typeof Native.askForPush = async () => 'none';
export const followPush: typeof Native.followPush = () => () => undefined;

let auth: Auth | null = null;
let waiting: { phone: string; sms: ConfirmationResult } | null = null;

async function connect(config: FirebaseWebConfig): Promise<Auth> {
  if (auth) return auth;
  const [{ initializeApp }, m] = await Promise.all([import('firebase/app'), import('firebase/auth')]);
  const { emulator, ...options } = config;
  // Kept in memory only: our own session takes over, so the browser stores no Google sign-in.
  auth = m.initializeAuth(initializeApp(options), { persistence: m.inMemoryPersistence });
  if (emulator) {
    m.connectAuthEmulator(auth, emulator, { disableWarnings: true });
    auth.settings.appVerificationDisabledForTesting = true;
  }
  return auth;
}

export const sendSms: typeof Native.sendSms = async (phone, config) => {
  waiting = null;
  if (!config) throw plain({}, "SMS sign-in isn't set up on this server yet.");
  const box = document.body.appendChild(document.createElement('div'));
  let clear = () => undefined as void;
  try {
    const a = await connect(config);
    if (a.currentUser) await a.signOut(); // left over from a sign-in that was cut off
    const { RecaptchaVerifier, signInWithPhoneNumber } = await import('firebase/auth');
    let solved = false;
    const person = new RecaptchaVerifier(a, box, { size: 'invisible', callback: () => (solved = true) });
    clear = () => person.clear();
    const closed = whenClosed(() => solved);
    try {
      waiting = { phone, sms: await Promise.race([signInWithPhoneNumber(a, phone, person), closed.promise]) };
    } finally {
      closed.stop();
    }
  } catch (e) {
    throw plain(e, "We couldn't send the code. Try again.");
  } finally {
    try {
      clear();
    } catch {
      /* it never finished loading */
    }
    box.remove();
  }
};

/** Google says nothing when someone closes the picture puzzle, and the button would spin forever. */
function whenClosed(solved: () => boolean): { promise: Promise<never>; stop: () => void } {
  let timer: ReturnType<typeof setInterval> | undefined;
  const promise = new Promise<never>((_, reject) => {
    let seen = false;
    let gone = 0;
    timer = setInterval(() => {
      const puzzle = document.querySelector('iframe[src*="/recaptcha/"][src*="bframe"]');
      const open = !!puzzle && getComputedStyle(puzzle).visibility === 'visible' && puzzle.getBoundingClientRect().bottom > 0;
      seen ||= open;
      gone = seen && !open && !solved() ? gone + 1 : 0;
      if (gone >= 3) reject({ code: 'auth/captcha-closed' });
    }, 500);
  });
  return { promise, stop: () => clearInterval(timer) };
}

export const confirmSms: typeof Native.confirmSms = async (phone, code) => {
  if (waiting?.phone !== phone) throw plain({ code: 'auth/session-expired' }, '');
  if (auth?.currentUser?.phoneNumber === phone) return; // proven, but our server could not be reached the first time
  try {
    await waiting.sms.confirm(code);
  } catch (e) {
    throw plain(e, "We couldn't check the code. Try again.");
  }
};

export const smsProof: typeof Native.smsProof = async () => {
  if (!auth?.currentUser) throw plain({ code: 'auth/session-expired' }, '');
  return auth.currentUser.getIdToken();
};

export const forgetSms: typeof Native.forgetSms = async () => {
  waiting = null;
  await auth?.signOut().catch(() => undefined);
};

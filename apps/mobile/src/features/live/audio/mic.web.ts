import { MOCK } from '../../../api/config';

export type MicStatus = 'granted' | 'ask' | 'blocked';

/** Safari can keep reporting "prompt" after the user said yes, so remember the answer for this visit. */
let allowed = false;

/** Current microphone permission of this site in the browser. */
export async function micStatus(): Promise<MicStatus> {
  if (MOCK) return allowed ? 'granted' : 'ask'; // demo calls have no sound, so never open the microphone
  if (!navigator.mediaDevices?.getUserMedia) return 'blocked'; // no HTTPS, or an in-app browser without a microphone
  try {
    const { state } = await navigator.permissions.query({ name: 'microphone' as PermissionName });
    if (state === 'denied') return 'blocked';
    if (state === 'granted') return 'granted';
  } catch {
    /* this browser can't tell: fall through */
  }
  return allowed ? 'granted' : 'ask';
}

/** Shows the browser's prompt (only after our own explanation screen), then turns the microphone off again. */
export async function requestMic(): Promise<MicStatus> {
  if (MOCK) {
    allowed = true;
    return 'granted';
  }
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    stream.getTracks().forEach((t) => t.stop());
    allowed = true;
    return 'granted';
  } catch {
    allowed = false;
    return 'blocked';
  }
}

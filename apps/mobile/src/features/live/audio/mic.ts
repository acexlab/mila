import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { Platform } from 'react-native';

export type MicStatus = 'granted' | 'ask' | 'blocked';

function toStatus(p: { granted: boolean; canAskAgain: boolean }): MicStatus {
  return p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'blocked';
}

/** Current microphone permission. 'ask' = we may show the system prompt; 'blocked' = only Settings can change it. */
export async function micStatus(): Promise<MicStatus> {
  if (Platform.OS === 'web') return 'granted';
  try {
    return toStatus(await getRecordingPermissionsAsync());
  } catch {
    return 'ask';
  }
}

/** Shows the system prompt (only after our own explanation screen). */
export async function requestMic(): Promise<MicStatus> {
  if (Platform.OS === 'web') return 'granted';
  try {
    return toStatus(await requestRecordingPermissionsAsync());
  } catch {
    return 'blocked';
  }
}

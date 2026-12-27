import { Platform } from 'react-native';
import { MOCK } from '../../../api/config';

export interface LiveKit {
  client: typeof import('livekit-client');
  /** Native audio session and helpers. null in a browser, which handles audio itself. */
  rn: typeof import('@livekit/react-native') | null;
}

let cached: LiveKit | null | undefined;

/**
 * Loads LiveKit when the app talks to a real API: natively on phones, with the browser's own WebRTC on web.
 * Demo (mock) mode and Jest get null and the call screen simulates audio instead.
 */
export function loadLiveKit(): LiveKit | null {
  if (cached !== undefined) return cached;
  if (MOCK) return (cached = null);
  try {
    if (Platform.OS === 'web') {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const web = require('livekit-client') as LiveKit['client'];
      web.setLogLevel('error');
      return (cached = { client: web, rn: null });
    }
    // Lazy requires keep the native WebRTC module out of web and test bundles' start-up path.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('@livekit/react-native') as NonNullable<LiveKit['rn']>;
    rn.registerGlobals(); // WebRTC globals must exist before livekit-client is used.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const client = require('livekit-client') as LiveKit['client'];
    rn.setLogLevel('error'); // LiveKit's debug logs can include room details; keep them quiet.
    cached = { client, rn };
  } catch {
    cached = null;
  }
  return cached;
}

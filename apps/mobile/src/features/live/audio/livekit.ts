import { Platform } from 'react-native';
import { MOCK } from '../../../api/config';

export interface LiveKit {
  client: typeof import('livekit-client');
  rn: typeof import('@livekit/react-native');
}

let cached: LiveKit | null | undefined;

/**
 * Loads LiveKit only where it can run: a native build talking to the real API.
 * Demo (mock) mode, the web preview and Jest get null and the call screen simulates audio instead.
 */
export function loadLiveKit(): LiveKit | null {
  if (cached !== undefined) return cached;
  if (MOCK || Platform.OS === 'web') return (cached = null);
  try {
    // Lazy requires keep the native WebRTC module out of web and test bundles' start-up path.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const rn = require('@livekit/react-native') as LiveKit['rn'];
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

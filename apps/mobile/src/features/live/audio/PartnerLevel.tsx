import type { RemoteAudioTrack } from 'livekit-client';
import { useEffect } from 'react';
import { withTiming, type SharedValue } from 'react-native-reanimated';
import type { LiveKit } from './livekit';

/** Feeds the partner's live audio level (0–1) into `level` for the waveform. Renders nothing. */
export function PartnerLevel({ lk, track, level }: { lk: LiveKit; track: RemoteAudioTrack; level: SharedValue<number> }) {
  const v = lk.rn.useTrackVolume(track);
  useEffect(() => {
    level.set(withTiming(Math.min(1, v * 3), { duration: 90 }));
  }, [v, level]);
  useEffect(() => () => level.set(withTiming(0, { duration: 200 })), [level]);
  return null;
}

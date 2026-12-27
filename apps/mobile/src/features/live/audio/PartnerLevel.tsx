import type { RemoteAudioTrack } from 'livekit-client';
import { useEffect } from 'react';
import { withTiming, type SharedValue } from 'react-native-reanimated';
import type { LiveKit } from './livekit';

interface Props {
  lk: LiveKit;
  track: RemoteAudioTrack;
  level: SharedValue<number>;
}

/** Feeds the partner's live audio level (0–1) into `level` for the waveform. Renders nothing. */
export function PartnerLevel({ lk, track, level }: Props) {
  return lk.rn ? <NativeLevel rn={lk.rn} track={track} level={level} /> : <WebLevel lk={lk} track={track} level={level} />;
}

function NativeLevel({ rn, track, level }: Omit<Props, 'lk'> & { rn: NonNullable<LiveKit['rn']> }) {
  const v = rn.useTrackVolume(track);
  useEffect(() => {
    level.set(withTiming(Math.min(1, v * 3), { duration: 90 }));
  }, [v, level]);
  useEffect(() => () => level.set(withTiming(0, { duration: 200 })), [level]);
  return null;
}

/** Measures loudness only. Nothing is stored. */
function WebLevel({ lk, track, level }: Props) {
  useEffect(() => {
    const { calculateVolume, cleanup } = lk.client.createAudioAnalyser(track, { smoothingTimeConstant: 0.6 });
    const t = setInterval(() => level.set(withTiming(Math.min(1, calculateVolume() * 2.5), { duration: 90 })), 90);
    return () => {
      clearInterval(t);
      void cleanup();
      level.set(withTiming(0, { duration: 200 }));
    };
  }, [lk, track, level]);
  return null;
}

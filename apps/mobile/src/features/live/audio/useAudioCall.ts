import type { RemoteAudioTrack, Room } from 'livekit-client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import { backend } from '../../../api';
import { loadLiveKit } from './livekit';
import { micStatus } from './mic';

export type AudioStatus = 'off' | 'connecting' | 'connected' | 'failed';

/** Leaving the app for longer than this ends the call (the partner shouldn't talk to silence). */
export const BACKGROUND_LIMIT_MS = 10_000;

interface Opts {
  id: string;
  /** Server says the session is connecting or active. */
  open: boolean;
  muted: boolean;
  speaker: boolean;
  onMicDenied: () => void;
  onBackgrounded: () => void;
}

/**
 * Audio-only LiveKit connection for one audio match.
 * The server owns the session: it hands out a 2-minute, microphone-only token and never records.
 * We connect while the session is open, publish the microphone, play the partner, and disconnect
 * on leave, report, timer end (session no longer open), background > 10 s, and unmount.
 * The token is never stored or logged.
 */
export function useAudioCall({ id, open, muted, speaker, onMicDenied, onBackgrounded }: Opts) {
  const lk = loadLiveKit(); // cached: same object on every render
  const [phase, setPhase] = useState<'connected' | 'failed' | null>(null);
  const [room, setRoom] = useState<Room | null>(null);
  const [partnerTrack, setPartnerTrack] = useState<RemoteAudioTrack | null>(null);
  const [stopped, setStopped] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const cb = useRef({ onMicDenied, onBackgrounded, muted });
  useEffect(() => {
    cb.current = { onMicDenied, onBackgrounded, muted };
  });

  const hangUp = useCallback(() => setStopped(true), []);
  const wanted = !!lk && open && !stopped;
  const status: AudioStatus = wanted ? (phase ?? 'connecting') : 'off';

  useEffect(() => {
    if (!lk || !wanted) return;
    const { client, rn } = lk;
    const { RoomEvent, Track } = client;
    let cancelled = false;
    const r = new client.Room({
      adaptiveStream: false,
      dynacast: false,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    const pick = () => {
      for (const p of r.remoteParticipants.values()) {
        for (const pub of p.audioTrackPublications.values()) {
          if (pub.track) return pub.track as RemoteAudioTrack;
        }
      }
      return null;
    };
    r.on(RoomEvent.TrackSubscribed, (t) => { if (t.kind === Track.Kind.Audio) setPartnerTrack(t as RemoteAudioTrack); });
    r.on(RoomEvent.TrackUnsubscribed, () => setPartnerTrack(pick()));
    // Browsers may refuse to play sound until the user taps something.
    r.on(RoomEvent.AudioPlaybackStatusChanged, () => setNeedsTap(!r.canPlaybackAudio));

    void (async () => {
      try {
        if ((await micStatus()) !== 'granted') {
          if (!cancelled) cb.current.onMicDenied();
          return;
        }
        const grant = await backend.liveAudioToken(id);
        if (cancelled || !grant) return;
        await rn?.AudioSession.startAudioSession();
        await r.connect(grant.url, grant.token, { autoSubscribe: true });
        if (cancelled) return;
        await r.localParticipant.setMicrophoneEnabled(!cb.current.muted);
        setPartnerTrack(pick());
        setRoom(r);
        setPhase('connected');
      } catch {
        if (!cancelled) setPhase('failed');
      }
    })();

    return () => {
      cancelled = true;
      r.removeAllListeners();
      void r.disconnect();
      void rn?.AudioSession.stopAudioSession();
      setRoom(null);
      setPartnerTrack(null);
      setPhase(null);
      setNeedsTap(false);
    };
  }, [lk, wanted, id]);

  // In a browser the partner's sound needs an <audio> element. Phones play it natively.
  useEffect(() => {
    if (!partnerTrack || Platform.OS !== 'web') return;
    const el = partnerTrack.attach();
    el.setAttribute('playsinline', '');
    el.style.display = 'none';
    document.body.appendChild(el);
    return () => partnerTrack.detach().forEach((x) => x.remove());
  }, [partnerTrack]);
  const playSound = useCallback(() => void room?.startAudio().catch(() => undefined), [room]);

  // Mute controls the real microphone track.
  useEffect(() => {
    if (room) void room.localParticipant.setMicrophoneEnabled(!muted).catch(() => undefined);
  }, [room, muted]);

  // Speaker vs earpiece.
  useEffect(() => {
    if (!lk?.rn || !room) return;
    const out = Platform.OS === 'ios' ? (speaker ? 'force_speaker' : 'default') : speaker ? 'speaker' : 'earpiece';
    void lk.rn.AudioSession.selectAudioOutput(out).catch(() => undefined);
  }, [lk, room, speaker]);

  // Background for more than 10 s ends the call.
  useEffect(() => {
    if (!open || stopped) return;
    let since: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let ended = false;
    const end = () => {
      if (ended) return;
      ended = true;
      setStopped(true);
      cb.current.onBackgrounded();
    };
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'background') {
        since = Date.now();
        timer = setTimeout(end, BACKGROUND_LIMIT_MS);
      } else if (s === 'active') {
        if (timer) clearTimeout(timer);
        timer = null;
        if (since !== null && Date.now() - since > BACKGROUND_LIMIT_MS) end();
        since = null;
      }
    });
    return () => {
      sub.remove();
      if (timer) clearTimeout(timer);
    };
  }, [open, stopped]);

  return { lk, available: !!lk, status, partnerTrack, hangUp, needsTap, playSound };
}

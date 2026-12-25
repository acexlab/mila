import { act, renderHook, waitFor } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';

/* A fake LiveKit so the hook's lifecycle can be checked without native WebRTC. */
interface FakeRoom {
  connect: jest.Mock;
  disconnect: jest.Mock;
  localParticipant: { setMicrophoneEnabled: jest.Mock };
}
jest.mock('../features/live/audio/livekit', () => {
  const rooms: unknown[] = [];
  const AudioSession = { startAudioSession: jest.fn(async () => undefined), stopAudioSession: jest.fn(async () => undefined), selectAudioOutput: jest.fn(async () => undefined) };
  class Room {
    connect = jest.fn(async () => undefined);
    disconnect = jest.fn(async () => undefined);
    removeAllListeners = jest.fn();
    on = jest.fn();
    remoteParticipants = new Map();
    localParticipant = { setMicrophoneEnabled: jest.fn(async () => undefined) };
    constructor() {
      rooms.push(this);
    }
  }
  const lk = { client: { Room, RoomEvent: { TrackSubscribed: 'ts', TrackUnsubscribed: 'tu' }, Track: { Kind: { Audio: 'audio' } } }, rn: { AudioSession } };
  return { loadLiveKit: () => lk, __rooms: rooms };
});
const mockMic = jest.fn(async () => 'granted');
jest.mock('../features/live/audio/mic', () => ({ micStatus: () => mockMic() }));
const mockToken = jest.fn(async (_id: string) => ({ url: 'wss://lk.test', token: 'secret-token', room: 'r1' }));
jest.mock('../api', () => ({ backend: { liveAudioToken: (id: string) => mockToken(id) } }));

// eslint-disable-next-line import/first
import { BACKGROUND_LIMIT_MS, useAudioCall } from '../features/live/audio/useAudioCall';

const fake = jest.requireMock('../features/live/audio/livekit') as { loadLiveKit: () => { rn: { AudioSession: Record<string, jest.Mock> } }; __rooms: FakeRoom[] };
const rooms = fake.__rooms;
const audioSession = fake.loadLiveKit().rn.AudioSession;

type Props = { open: boolean; muted: boolean; speaker: boolean };
const setup = async (initial: Props) => {
  const onMicDenied = jest.fn();
  const onBackgrounded = jest.fn();
  const h = await renderHook((p: Props) => useAudioCall({ id: 's1', ...p, onMicDenied, onBackgrounded }), { initialProps: initial });
  return { ...h, onMicDenied, onBackgrounded };
};

describe('useAudioCall', () => {
  beforeEach(() => {
    rooms.length = 0;
    jest.clearAllMocks();
    mockMic.mockImplementation(async () => 'granted');
  });

  it('connects audio-only with the server token, publishes the mic, and disconnects when the session closes', async () => {
    const h = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(h.result.current.status).toBe('connected'));
    expect(mockToken).toHaveBeenCalledWith('s1');
    expect(rooms).toHaveLength(1);
    expect(rooms[0]!.connect).toHaveBeenCalledWith('wss://lk.test', 'secret-token', { autoSubscribe: true });
    expect(rooms[0]!.localParticipant.setMicrophoneEnabled).toHaveBeenCalledWith(true);
    expect(audioSession.startAudioSession).toHaveBeenCalled();

    await h.rerender({ open: false, muted: false, speaker: true }); // timer ended / left / reported
    expect(rooms[0]!.disconnect).toHaveBeenCalled();
    expect(audioSession.stopAudioSession).toHaveBeenCalled();
    expect(h.result.current.status).toBe('off');
  });

  it('mute and speaker control the real track and output', async () => {
    const h = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(h.result.current.status).toBe('connected'));
    await h.rerender({ open: true, muted: true, speaker: false });
    await waitFor(() => expect(rooms[0]!.localParticipant.setMicrophoneEnabled).toHaveBeenLastCalledWith(false));
    expect(audioSession.selectAudioOutput).toHaveBeenLastCalledWith(expect.stringMatching(/earpiece|default/));
  });

  it('disconnects on unmount and on hang-up', async () => {
    const a = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(a.result.current.status).toBe('connected'));
    await a.unmount();
    expect(rooms[0]!.disconnect).toHaveBeenCalled();

    const b = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(b.result.current.status).toBe('connected'));
    await act(() => b.result.current.hangUp());
    expect(rooms[1]!.disconnect).toHaveBeenCalled();
  });

  it('never connects without the microphone permission', async () => {
    mockMic.mockImplementation(async () => 'blocked');
    const h = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(h.onMicDenied).toHaveBeenCalledTimes(1));
    expect(mockToken).not.toHaveBeenCalled();
    expect(rooms[0]!.connect).not.toHaveBeenCalled();
  });

  it('ends the call after more than 10 s in the background, but not after a short switch', async () => {
    let listener: (s: AppStateStatus) => void = () => undefined;
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_e, l) => {
      listener = l as (s: AppStateStatus) => void;
      return { remove: jest.fn() } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const h = await setup({ open: true, muted: false, speaker: true });
    await waitFor(() => expect(h.result.current.status).toBe('connected'));
    jest.useFakeTimers();
    try {
      await act(() => listener('background'));
      await act(() => jest.advanceTimersByTime(4000));
      await act(() => listener('active'));
      expect(h.onBackgrounded).not.toHaveBeenCalled();

      await act(() => listener('background'));
      await act(() => jest.advanceTimersByTime(BACKGROUND_LIMIT_MS + 1));
      await act(() => listener('active'));
      expect(h.onBackgrounded).toHaveBeenCalledTimes(1);
      expect(rooms[0]!.disconnect).toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });
});

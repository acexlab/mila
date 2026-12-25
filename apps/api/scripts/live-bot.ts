import { AudioFrame, AudioSource, AudioStream, LocalAudioTrack, Room, RoomEvent, TrackKind, TrackPublishOptions, TrackSource } from '@livekit/rtc-node';
import { randomUUID } from 'node:crypto';
import type { LiveSessionDto } from '@mila/shared';

const RATE = 48_000;
const FRAME = RATE / 100; // 10 ms
/** Echo bots answer after this long, so a tester alone hears that the call works both ways. */
const ECHO_DELAY = RATE * 1.2;
const HELLO_HZ = [523, 659, 784]; // three soft notes when the call opens
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface Heard {
  frames: number;
  /** Loudest 10 ms block, 0–1. */
  peak: number;
  /** Pitch estimate of the loud blocks, in Hz. */
  hz: number;
}

type Current =
  | { state: 'idle' | 'queued' | 'timeout' }
  | { state: 'session' | 'ended'; session: LiveSessionDto };

/**
 * A fake phone: the same HTTP calls as the mobile app plus a real LiveKit connection.
 * It plays a steady tone, or with voice "echo" repeats what it hears a moment later.
 * Development and staging only. It never records: audio is measured and dropped, and an echo bot
 * holds only the last 1.2 seconds in memory.
 */
export class LiveBot {
  heard: Heard = { frames: 0, peak: 0, hz: 0 };
  private room?: Room;
  private stopTone = false;
  private hzSum = 0;
  private hzN = 0;
  /** Samples waiting to be played back. Echo bots only, never longer than the delay. */
  private echo = new Int16Array(0);

  constructor(private readonly api: string, private readonly token: string, readonly name: string, private readonly toneHz = 440,
    private readonly voice: 'tone' | 'echo' = 'tone') {}

  async call<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await fetch(`${this.api}${path}`, {
      method,
      headers: { Authorization: `Bearer ${this.token}`, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const text = await res.text();
    if (!res.ok) throw new Error(`${method} ${path} -> ${res.status} ${text.slice(0, 200)}`);
    return (text ? JSON.parse(text) : undefined) as T;
  }

  join(mode: 'audio' | 'chat') {
    return this.call('POST', `/v1/live/${mode}/join`);
  }
  leaveQueue(mode: 'audio' | 'chat') {
    return this.call('DELETE', `/v1/live/${mode}/join`);
  }
  current() {
    return this.call<Current>('GET', '/v1/live/current');
  }
  session(id: string) {
    return this.call<LiveSessionDto>('GET', `/v1/live/sessions/${id}`);
  }
  decide(id: string, decision: 'continue' | 'pass') {
    return this.call<{ matched: boolean | null }>('POST', `/v1/live/sessions/${id}/decision`, { decision });
  }
  say(id: string, body: string) {
    return this.call('POST', `/v1/live/sessions/${id}/messages`, { clientMsgId: randomUUID(), body });
  }

  like(id: string) {
    return this.call('POST', `/v1/live/sessions/${id}/like`);
  }

  /** Polls like the app does until paired. Returns null when the queue times out. */
  async waitForSession(ms = 70_000): Promise<LiveSessionDto | null> {
    const end = Date.now() + ms;
    let beat = Date.now();
    while (Date.now() < end) {
      const c = await this.current();
      if (c.state === 'session') return c.session;
      if (c.state === 'timeout') return null;
      if (Date.now() - beat > 8000) {
        beat = Date.now();
        await this.call('POST', '/v1/live/heartbeat');
      }
      await sleep(1000);
    }
    return null;
  }

  async waitForState(id: string, states: string[], ms: number): Promise<LiveSessionDto> {
    const end = Date.now() + ms;
    let s = await this.session(id);
    while (!states.includes(s.state) && Date.now() < end) {
      await sleep(500);
      s = await this.session(id);
    }
    return s;
  }

  /** Same order as the phone: server token, connect, publish the microphone, listen to the partner. */
  async connectAudio(sessionId: string) {
    const grant = await this.call<{ url: string; token: string }>('POST', `/v1/live/sessions/${sessionId}/token`);
    const room = new Room();
    this.room = room;
    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind === TrackKind.KIND_AUDIO) void this.listen(new AudioStream(track, RATE, 1));
    });
    // Bots on the server itself can't reach its public address, so they may use the private one.
    await room.connect(process.env.BOT_LIVEKIT_URL ?? grant.url, grant.token, { autoSubscribe: true, dynacast: false });
    const source = new AudioSource(RATE, 1);
    const track = LocalAudioTrack.createAudioTrack('mic', source);
    await room.localParticipant!.publishTrack(track, new TrackPublishOptions({ source: TrackSource.SOURCE_MICROPHONE }));
    void this.play(source);
  }

  async disconnect() {
    this.stopTone = true;
    await this.room?.disconnect().catch(() => undefined);
    this.room = undefined;
    this.echo = new Int16Array(0);
  }

  private async play(source: AudioSource) {
    this.stopTone = false;
    let n = 0;
    while (!this.stopTone) {
      const data = this.voice === 'echo' ? this.nextEcho(n) : new Int16Array(FRAME);
      if (this.voice === 'tone') for (let i = 0; i < FRAME; i++) data[i] = Math.round(8000 * Math.sin((2 * Math.PI * this.toneHz * (n + i)) / RATE));
      n += FRAME;
      try {
        await source.captureFrame(new AudioFrame(data, RATE, 1, FRAME));
      } catch {
        return; // room closed
      }
    }
  }

  private nextEcho(n: number): Int16Array {
    const out = new Int16Array(FRAME);
    const note = Math.floor((n / RATE - 1) / 0.35); // the notes start one second in
    if (note >= 0 && note < HELLO_HZ.length) {
      for (let i = 0; i < FRAME; i++) {
        const t = (n + i) / RATE - 1 - note * 0.35;
        out[i] = Math.round(7000 * Math.min(1, t * 60) * Math.exp(-t * 9) * Math.sin(2 * Math.PI * HELLO_HZ[note]! * t));
      }
    } else if (this.echo.length >= ECHO_DELAY) {
      out.set(this.echo.subarray(0, FRAME));
      this.echo = this.echo.slice(FRAME);
    }
    return out;
  }

  private hear(data: Int16Array) {
    const all = new Int16Array(this.echo.length + data.length);
    all.set(this.echo);
    all.set(data, this.echo.length);
    this.echo = all.slice(-(ECHO_DELAY + FRAME * 4));
  }

  private async listen(stream: AudioStream) {
    for await (const f of stream as unknown as AsyncIterable<AudioFrame>) {
      if (this.voice === 'echo') this.hear(f.data);
      let peak = 0;
      let crossings = 0;
      for (let i = 0; i < f.data.length; i++) {
        peak = Math.max(peak, Math.abs(f.data[i]!));
        if (i > 0 && f.data[i - 1]! < 0 !== f.data[i]! < 0) crossings++;
      }
      this.heard.frames++;
      this.heard.peak = Math.max(this.heard.peak, peak / 32768);
      if (peak > 1500) {
        this.hzSum += crossings / 2 / (f.data.length / f.sampleRate);
        this.hzN++;
        this.heard.hz = Math.round(this.hzSum / this.hzN);
      }
    }
  }
}

import { Inject, Injectable } from '@nestjs/common';
import { AccessToken, RoomServiceClient, TrackSource, WebhookReceiver } from 'livekit-server-sdk';
import { ENV, type Env } from '../../config/env';

export const LIVEKIT = Symbol('LIVEKIT');
export interface LiveKitWebhookEvent {
  event: string;
  room?: string;
  identity?: string;
}
export interface LiveKitGateway {
  createRoom(name: string): Promise<void>;
  deleteRoom(name: string): Promise<void>;
  audioToken(room: string, identity: string): Promise<string>;
  receiveWebhook(rawBody: string, authHeader: string | undefined): Promise<LiveKitWebhookEvent>;
  /** Address the PHONE connects to. */
  readonly url: string;
}

/** Audio only. No recording or egress is ever configured (rules: "Audio is never recorded"). */
@Injectable()
export class LiveKitServerGateway implements LiveKitGateway {
  private readonly rooms: RoomServiceClient;
  private readonly receiver: WebhookReceiver;
  constructor(@Inject(ENV) private readonly env: Env) {
    const http = env.LIVEKIT_URL.replace(/^ws/, 'http');
    this.rooms = new RoomServiceClient(http, env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
    this.receiver = new WebhookReceiver(env.LIVEKIT_API_KEY, env.LIVEKIT_API_SECRET);
  }
  get url() {
    return this.env.LIVEKIT_PUBLIC_URL ?? this.env.LIVEKIT_URL;
  }
  async createRoom(name: string) {
    await this.rooms.createRoom({ name, maxParticipants: 2, emptyTimeout: 30, departureTimeout: 10 });
  }
  async deleteRoom(name: string) {
    await this.rooms.deleteRoom(name).catch(() => undefined);
  }
  async audioToken(room: string, identity: string) {
    const at = new AccessToken(this.env.LIVEKIT_API_KEY, this.env.LIVEKIT_API_SECRET, { identity, ttl: '2m' });
    at.addGrant({
      roomJoin: true, room, canPublish: true, canSubscribe: true, canPublishData: false,
      canPublishSources: [TrackSource.MICROPHONE], roomRecord: false, recorder: false,
    });
    return at.toJwt();
  }
  async receiveWebhook(rawBody: string, authHeader: string | undefined): Promise<LiveKitWebhookEvent> {
    const e = await this.receiver.receive(rawBody, authHeader);
    return { event: e.event, room: e.room?.name, identity: e.participant?.identity };
  }
}

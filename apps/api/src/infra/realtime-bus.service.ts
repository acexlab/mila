import { Injectable } from '@nestjs/common';
import { newId } from '../common/ids';
import { RedisService } from './redis.service';

export const RT_CHANNEL = 'rt:emit';
export interface RtEnvelope {
  eventId: string;
  type: string;
  version: 1;
  at: string;
  data: Record<string, unknown>;
}

/**
 * Cross-process realtime fan-out. Any process (API or worker) publishes; every API instance's
 * gateway subscribes and emits to the sockets it holds. Works with any number of instances.
 */
@Injectable()
export class RealtimeBus {
  constructor(private readonly redis: RedisService) {}

  async emit(to: string[], type: string, data: Record<string, unknown>, eventId = newId()) {
    const envelope: RtEnvelope = { eventId, type, version: 1, at: new Date().toISOString(), data };
    await this.redis.client.publish(RT_CHANNEL, JSON.stringify({ to, envelope }));
  }
}

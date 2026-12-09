import { Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { OnGatewayConnection, WebSocketGateway, WebSocketServer } from '@nestjs/websockets';
import type { Server, Socket } from 'socket.io';
import { JwtService } from '../../guards/jwt.service';
import { PrismaService } from '../../infra/prisma.service';
import { RedisService } from '../../infra/redis.service';
import { RT_CHANNEL, type RtEnvelope } from '../../infra/realtime-bus.service';
import { LiveQueueService } from '../live/live-queue.service';

/**
 * Socket.IO namespace /rt (BACKEND.md §6). JWT in the handshake, one room per user.
 * Events are fanned out through Redis pub/sub so any API instance can deliver them.
 */
@WebSocketGateway({ namespace: '/rt', cors: { origin: false }, transports: ['websocket'] })
export class RealtimeGateway implements OnGatewayConnection, OnModuleInit, OnModuleDestroy {
  @WebSocketServer() server!: Server;
  private readonly log = new Logger('Realtime');
  private onMessage?: (channel: string, msg: string) => void;

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
    private readonly queue: LiveQueueService,
  ) {}

  async onModuleInit() {
    const sub = this.redis.sub();
    await sub.subscribe(RT_CHANNEL);
    this.onMessage = (channel, msg) => {
      if (channel !== RT_CHANNEL || !this.server) return;
      try {
        const { to, envelope } = JSON.parse(msg) as { to: string[]; envelope: RtEnvelope };
        for (const id of to) this.server.to(`user:${id}`).emit(envelope.type, envelope);
      } catch {
        /* ignore malformed */
      }
    };
    sub.on('message', this.onMessage);
  }

  async onModuleDestroy() {
    if (this.onMessage) this.redis.sub().off('message', this.onMessage);
  }

  async handleConnection(client: Socket) {
    const token = (client.handshake.auth?.token as string | undefined) ?? '';
    const claims = await this.jwt.verify(token);
    const ok = claims && (await this.prisma.authSession.findFirst({ where: { familyId: claims.sid, userId: claims.sub, revokedAt: null, rotatedAt: null } }));
    if (!claims || !ok) {
      client.disconnect(true);
      return;
    }
    client.data.userId = claims.sub;
    await client.join(`user:${claims.sub}`);
    client.on('live.heartbeat', () => void this.queue.heartbeat(claims.sub));
  }
}

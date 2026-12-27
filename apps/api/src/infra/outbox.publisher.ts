import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';
import { PushService } from './push.service';
import { RealtimeBus } from './realtime-bus.service';

const MAX_ATTEMPTS = 10;

/** Publishes outbox rows to sockets and push. Safe to run in several workers (SKIP LOCKED). */
@Injectable()
export class OutboxPublisher {
  private readonly log = new Logger('Outbox');
  constructor(private readonly prisma: PrismaService, private readonly bus: RealtimeBus, private readonly push: PushService) {}

  async publishBatch(limit = 100): Promise<number> {
    const pushes: { to: string[]; type: string }[] = [];
    const count = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: bigint; type: string; payload: { eventId: string; to: string[]; data: Record<string, unknown> }; attempts: number }[]>`
        SELECT id, type, payload, attempts FROM outbox_events
        WHERE published_at IS NULL AND attempts < ${MAX_ATTEMPTS}
        ORDER BY id LIMIT ${limit} FOR UPDATE SKIP LOCKED`;
      for (const r of rows) {
        try {
          await this.bus.emit(r.payload.to, r.type, r.payload.data, r.payload.eventId);
          await tx.outboxEvent.update({ where: { id: r.id }, data: { publishedAt: new Date(), attempts: { increment: 1 } } });
          pushes.push({ to: r.payload.to, type: r.type });
        } catch (e) {
          this.log.warn({ id: String(r.id), err: (e as Error).message }, 'outbox publish failed');
          await tx.outboxEvent.update({ where: { id: r.id }, data: { attempts: { increment: 1 }, lastError: (e as Error).message.slice(0, 500) } });
        }
      }
      return rows.length;
    });
    // After the commit: a slow push service must not hold the transaction open and replay socket events.
    for (const p of pushes) await this.push.send(p.to, p.type);
    return count;
  }
}

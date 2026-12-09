import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { newId } from '../common/ids';
import type { Tx } from './prisma.service';

export interface OutboxMessage {
  type: string;
  /** Users who should receive the realtime event / push. */
  to: string[];
  data: Record<string, unknown>;
  push?: { title: string; body: string } | null;
  aggregateId?: string;
}

/** Side effects are written in the same transaction as the change, then published by the worker. */
@Injectable()
export class OutboxService {
  async write(tx: Tx, m: OutboxMessage) {
    await tx.outboxEvent.create({
      data: {
        type: m.type,
        aggregateId: m.aggregateId,
        payload: { eventId: newId(), to: m.to, data: m.data, push: m.push ?? null } as Prisma.InputJsonValue,
      },
    });
  }
}

import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService, type Tx } from './prisma.service';

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}
  async record(
    e: { actorId?: string | null; action: string; targetType?: string; targetId?: string; meta?: Prisma.InputJsonValue; ip?: string },
    tx?: Tx,
  ) {
    await (tx ?? this.prisma).auditEvent.create({
      data: { actorId: e.actorId ?? null, action: e.action, targetType: e.targetType, targetId: e.targetId, meta: e.meta, ip: e.ip },
    });
  }
}

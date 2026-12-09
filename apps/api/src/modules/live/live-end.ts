import type { LiveEndReason } from '@prisma/client';
import type { OutboxService } from '../../infra/outbox.service';
import type { Tx } from '../../infra/prisma.service';

export const OPEN_STATES = ['matched', 'connecting', 'active'] as const;

/**
 * Ends a live session exactly once (conditional on an open state). Frees both users
 * (is_active=false releases the one-active-session index). Only `completed` sessions get a
 * decision window. Returns false when the session was already closed.
 */
export async function endLiveSession(
  tx: Tx,
  outbox: OutboxService,
  sessionId: string,
  reason: LiveEndReason,
  endedBy: string | null,
  decisionWindowSeconds = 120,
): Promise<boolean> {
  const now = new Date();
  const state = reason === 'connect_failed' ? 'failed' : 'ended';
  const r = await tx.liveSession.updateMany({
    where: { id: sessionId, state: { in: [...OPEN_STATES] } },
    data: {
      state,
      endedAt: now,
      endReason: reason,
      endedBy,
      decisionDeadline: reason === 'completed' ? new Date(now.getTime() + decisionWindowSeconds * 1000) : null,
      version: { increment: 1 },
    },
  });
  if (r.count !== 1) return false;
  await tx.liveParticipant.updateMany({ where: { sessionId, isActive: true }, data: { isActive: false, leftAt: now } });
  const s = await tx.liveSession.findUniqueOrThrow({ where: { id: sessionId } });
  // The partner only learns the session ended, never a report or block ("They moved on").
  const publicReason = reason === 'completed' || reason === 'connect_failed' || reason === 'timeout' || reason === 'kill_switch' ? reason : 'left';
  await outbox.write(tx, {
    type: 'live.ended',
    to: [s.userLo, s.userHi],
    data: { sessionId, reason: publicReason, decisionOpen: reason === 'completed', version: s.version },
    aggregateId: sessionId,
  });
  return true;
}

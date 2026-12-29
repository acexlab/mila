import type { ModerationAction } from '@prisma/client';
import type { NoticeDto } from '@mila/shared';
import type { PrismaService, Tx } from '../../infra/prisma.service';

const NOTICE_DAYS = 14;

/** Restrictions that still apply: made after the last clear or unban, and not past their end date. */
export async function activeRestrictions(db: PrismaService | Tx, userId: string, now = new Date()): Promise<ModerationAction[]> {
  const rows = await db.moderationAction.findMany({ where: { targetUserId: userId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });
  const lifted = rows.findIndex((a) => a.action === 'clear' || a.action === 'unban');
  return (lifted === -1 ? rows : rows.slice(0, lifted)).filter(
    (a) => (a.action === 'restrict_live' || a.action === 'restrict_all') && (!a.expiresAt || a.expiresAt > now),
  );
}

/** The decision a person sees and can appeal: the widest restriction that lasts longest. */
export async function currentRestriction(db: PrismaService | Tx, userId: string): Promise<ModerationAction | null> {
  const rank = (a: ModerationAction) => (a.action === 'restrict_all' ? 1e15 : 0) + (a.expiresAt?.getTime() ?? 9e14);
  return (await activeRestrictions(db, userId)).sort((a, b) => rank(b) - rank(a))[0] ?? null;
}

export async function noticeFor(db: PrismaService, u: { id: string; status: string; liveRestricted: boolean }): Promise<NoticeDto | null> {
  if (u.status === 'restricted' || u.liveRestricted) {
    const kind = u.status === 'restricted' ? 'all' : 'live';
    const a = await currentRestriction(db, u.id);
    // Failing the age check restricts an account without a moderator's decision, so there is nothing to appeal.
    if (!a) return { kind, at: null, until: null, appeal: 'unavailable' };
    const appeal = await db.appeal.findUnique({ where: { moderationActionId: a.id }, select: { status: true } });
    return { kind, at: a.createdAt.toISOString(), until: a.expiresAt?.toISOString() ?? null, appeal: (appeal?.status ?? 'none') as NoticeDto['appeal'] };
  }
  const w = await db.moderationAction.findFirst({
    where: { targetUserId: u.id, action: { in: ['warn', 'remove_photo'] }, createdAt: { gte: new Date(Date.now() - NOTICE_DAYS * 86400_000) } },
    orderBy: { createdAt: 'desc' },
  });
  return w ? { kind: w.action === 'warn' ? 'warning' : 'photo', at: w.createdAt.toISOString(), until: null, appeal: 'unavailable' } : null;
}

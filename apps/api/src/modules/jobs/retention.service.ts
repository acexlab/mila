import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../infra/prisma.service';
import { StorageService } from '../../infra/storage.service';
import { ExportService } from '../account/export.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';

/** DATABASE.md §6 retention. Each rule is idempotent and tested with backdated rows. */
@Injectable()
export class RetentionService {
  private readonly log = new Logger('Retention');
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly exports: ExportService, private readonly photoCheck: PhotoCheckService) {}

  async runAll(now = new Date()) {
    const ago = (h: number) => new Date(now.getTime() - h * 3600_000);
    const otp = await this.prisma.otpChallenge.deleteMany({ where: { createdAt: { lt: ago(24) } } });
    const idem = await this.prisma.idempotencyKey.deleteMany({ where: { createdAt: { lt: ago(48) } } });
    const passes = await this.prisma.swipe.deleteMany({ where: { action: 'pass', createdAt: { lt: ago(30 * 24) } } });
    // Random chat lines: 30 days after the session, unless the session was reported.
    const chat = await this.prisma.$executeRaw`
      DELETE FROM live_chat_messages m USING live_sessions s
      WHERE m.session_id = s.id AND COALESCE(s.ended_at, s.created_at) < ${ago(30 * 24)}
        AND NOT EXISTS (SELECT 1 FROM reports r WHERE r.context_id = s.id)`;
    const sessions = await this.prisma.authSession.deleteMany({ where: { OR: [{ expiresAt: { lt: now } }, { revokedAt: { lt: ago(24 * 30) } }] } });
    await this.prisma.staffSession.deleteMany({ where: { expiresAt: { lt: now } } });
    const outbox = await this.prisma.outboxEvent.deleteMany({ where: { publishedAt: { lt: ago(24 * 7) } } });
    const exports = await this.exports.deleteExpired(now);
    const selfies = await this.photoCheck.cleanUp(now);
    const purged = await this.purgeDeleted(ago(30 * 24));
    const r = { otp: otp.count, idempotency: idem.count, passSwipes: passes.count, liveChat: chat, sessions: sessions.count, outbox: outbox.count, exports, selfies, purgedUsers: purged };
    this.log.log(r, 'retention run');
    return r;
  }

  /** Deleted accounts: profile, photos, prompts, interests, swipes, birth date, messages removed; reports and audit keep the pseudonymous id. */
  async purgeDeleted(before: Date) {
    const users = await this.prisma.user.findMany({ where: { status: 'deleted', deletedAt: { lt: before } }, select: { id: true } });
    for (const { id } of users) {
      const photos = await this.prisma.profilePhoto.findMany({ where: { userId: id } });
      for (const p of photos) for (const k of [p.originalKey, p.displayKey, p.thumbKey, p.blurredKey]) if (k) await this.storage.delete(k).catch(() => undefined);
      await this.prisma.$transaction([
        this.prisma.profilePhoto.deleteMany({ where: { userId: id } }),
        // Rows that still name a file stay for the clean-up, which deletes the file first.
        this.prisma.photoCheck.deleteMany({ where: { userId: id, selfieKey: null, uploadKey: null } }),
        this.prisma.profilePrompt.deleteMany({ where: { userId: id } }),
        this.prisma.userInterest.deleteMany({ where: { userId: id } }),
        this.prisma.ageVerification.deleteMany({ where: { userId: id } }), // holds the birth date
        this.prisma.swipe.deleteMany({ where: { actorId: id } }),
        this.prisma.block.deleteMany({ where: { blockerId: id } }),
        this.prisma.dailyUsage.deleteMany({ where: { userId: id } }),
        this.prisma.matchAnswer.deleteMany({ where: { userId: id } }),
        this.prisma.privateAnswerConsent.deleteMany({ where: { userId: id } }), // takes the private answers with it
        this.prisma.religionAnswer.deleteMany({ where: { userId: id } }),
        this.prisma.preference.deleteMany({ where: { userId: id } }),
        this.prisma.profile.deleteMany({ where: { userId: id } }),
        this.prisma.message.updateMany({ where: { senderId: id }, data: { body: '', status: 'removed' } }),
        this.prisma.liveChatMessage.deleteMany({ where: { senderId: id } }),
        this.prisma.pushToken.deleteMany({ where: { userId: id } }),
        this.prisma.consent.deleteMany({ where: { userId: id } }),
        // Keep a tombstone row (FKs from reports/audit) without any phone data.
        this.prisma.user.update({ where: { id }, data: { phoneHash: `purged:${id}`, phoneEnc: 'purged', phoneKeyVersion: 0 } }),
      ]);
    }
    return users.length;
  }
}

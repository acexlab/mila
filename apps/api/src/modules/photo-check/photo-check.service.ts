import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { randomInt } from 'node:crypto';
import sharp from 'sharp';
import {
  PHOTO_CHECK_CONSENT_VERSION, SELFIE_POSE_IDS, SELFIE_TTL_SECONDS,
  type PhotoCheckDto, type PhotoCheckStartDto, type SelfiePose, type SelfieRejectReason,
} from '@mila/shared';
import { AppError, notFound } from '../../common/errors';
import { newId } from '../../common/ids';
import { Slots } from '../../common/slots';
import { AppConfigService } from '../../infra/app-config.service';
import { AuditService } from '../../infra/audit.service';
import { OutboxService } from '../../infra/outbox.service';
import { PrismaService, type Tx } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { StorageService, TooLargeError } from '../../infra/storage.service';

const MAX_BYTES = 10 * 1024 * 1024;
const FORMATS = new Set(['jpeg', 'png', 'webp']);
/** The person is told "within 7 days"; the clean-up runs every 6 hours, so stop a little earlier. */
const REVIEW_LIMIT_MS = 6.5 * 86400_000;
const UPLOAD_KEEP_MS = 3600_000;
const badPhoto = () => new AppError('VALIDATION_FAILED', 'That file is not a usable photo. Take the selfie again.');

export type PhotoCheckDecision = { decision: 'approve'; photoIds: string[] } | { decision: 'reject'; reason: SelfieRejectReason };

/**
 * A selfie in a random pose, compared with the profile photos by staff, earns the verified badge.
 * The badge belongs to the photos: it shows only while every approved photo was part of a check, so
 * adding a new photo takes it away. The selfie is deleted as soon as it is decided.
 */
@Injectable()
export class PhotoCheckService {
  private readonly log = new Logger('PhotoCheck');
  /** Pictures take memory and CPU, so a rush must not start them all at once. 400 waiting is about 15 seconds of work on 2 cores. */
  readonly processing = new Slots(4, 400, () => new AppError('DEPENDENCY_DOWN', 'Many people are sending a selfie right now. Try again in a minute.'));
  private readonly submitting = new Map<string, Promise<PhotoCheckDto>>();
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly config: AppConfigService,
    private readonly rl: RateLimitService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------ badge
  async verifiedAmong(userIds: string[]): Promise<Set<string>> {
    if (!userIds.length) return new Set();
    const rows = await this.prisma.$queryRaw<{ user_id: string }[]>`
      SELECT user_id FROM profile_photos
      WHERE user_id = ANY(${userIds}::uuid[]) AND state = 'approved'
      GROUP BY user_id HAVING bool_and(verified_at IS NOT NULL)`;
    return new Set(rows.map((r) => r.user_id));
  }

  // ------------------------------------------------------------ the person's own side
  async status(userId: string): Promise<PhotoCheckDto> {
    const [enabled, verified, last] = await Promise.all([
      this.config.get('photo_check_enabled'),
      this.verifiedAmong([userId]),
      this.prisma.photoCheck.findFirst({
        where: { userId, submittedAt: { not: null }, state: { not: 'withdrawn' } },
        orderBy: { createdAt: 'desc' },
        select: { state: true, reason: true },
      }),
    ]);
    const is = (status: PhotoCheckDto['status'], reason: string | null = null) => ({ enabled, status, reason: reason as SelfieRejectReason | null });
    if (last?.state === 'in_review') return is('in_review');
    if (verified.has(userId)) return is('verified');
    if (last?.state === 'rejected') return is('rejected', last.reason);
    if (last?.state === 'expired') return is('expired');
    return is(last ? 'photos_changed' : 'none');
  }

  async start(userId: string): Promise<PhotoCheckStartDto> {
    if (!(await this.config.get('photo_check_enabled'))) throw new AppError('MODE_DISABLED', 'Photo checks are not open yet');
    const { status } = await this.status(userId);
    if (status === 'in_review') throw new AppError('CONFLICT', 'We are already checking your selfie');
    if (status === 'verified') throw new AppError('CONFLICT', 'Your photos are already verified');
    if (!(await this.prisma.profilePhoto.count({ where: { userId, state: 'approved' } }))) {
      throw new AppError('VALIDATION_FAILED', 'Add a profile photo first');
    }
    await this.rl.enforce(`photo-check:${userId}`, 10, 86400, 'Too many tries today. Try again tomorrow.');

    const id = newId();
    const uploadKey = `uploads/${userId}/${id}`;
    const pose = SELFIE_POSE_IDS[randomInt(SELFIE_POSE_IDS.length)]!;
    try {
      await this.prisma.$transaction([
        this.prisma.photoCheck.updateMany({ where: { userId, state: 'started' }, data: { state: 'expired', decidedAt: new Date() } }),
        this.prisma.photoCheck.create({ data: { id, userId, pose, uploadKey, consentVersion: PHOTO_CHECK_CONSENT_VERSION } }),
      ]);
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') throw new AppError('CONFLICT', 'A photo check is already open');
      throw e;
    }
    return {
      pose,
      uploadUrl: await this.storage.signedPutUrl(uploadKey, 'image/jpeg'),
      headers: { 'Content-Type': 'image/jpeg' },
      expiresAt: new Date(Date.now() + SELFIE_TTL_SECONDS * 1000).toISOString(),
    };
  }

  /** Sending again while the first is still being worked on gives the same answer, and takes no second place in the line. */
  submit(userId: string): Promise<PhotoCheckDto> {
    const same = this.submitting.get(userId);
    if (same) return same;
    const job = this.submitOnce(userId).finally(() => this.submitting.delete(userId));
    this.submitting.set(userId, job);
    return job;
  }

  private async submitOnce(userId: string): Promise<PhotoCheckDto> {
    const row = await this.prisma.photoCheck.findFirst({ where: { userId, state: 'started' } });
    if (!row?.uploadKey) {
      const now = await this.status(userId);
      if (now.status === 'in_review') return now; // sent twice
      throw new AppError('CONFLICT', 'Start the photo check again');
    }
    if (Date.now() - row.createdAt.getTime() > (SELFIE_TTL_SECONDS + 60) * 1000) throw new AppError('CONFLICT', 'That took too long. Start again for a new pose.');
    const uploadKey = row.uploadKey;
    await this.processing.run(() => this.accept(userId, row.id, uploadKey));
    return this.status(userId);
  }

  private async accept(userId: string, id: string, uploadKey: string): Promise<void> {
    const original = await this.storage.get(uploadKey, MAX_BYTES).catch((e: unknown) => {
      throw e instanceof TooLargeError ? badPhoto() : e;
    });
    if (!original) throw new AppError('VALIDATION_FAILED', 'The selfie did not arrive. Try again.');
    const selfie = await this.clean(original);

    // The key is saved before the file, so a clean-up can always find the file.
    const selfieKey = `selfies/${userId}/${id}.jpg`;
    await this.prisma.photoCheck.updateMany({ where: { id, state: 'started' }, data: { selfieKey } });
    await this.storage.put(selfieKey, selfie, 'image/jpeg');
    const sent = await this.prisma.photoCheck.updateMany({ where: { id, state: 'started' }, data: { state: 'in_review', submittedAt: new Date() } });
    await this.storage.delete(uploadKey).catch(() => undefined);
    if (sent.count !== 1) {
      const now = await this.prisma.photoCheck.findUnique({ where: { id }, select: { state: true } });
      if (now?.state !== 'in_review') await this.storage.delete(selfieKey).catch(() => undefined);
    }
  }

  /** Re-encoding drops EXIF and GPS, and refuses anything that is not a picture. */
  private async clean(original: Buffer): Promise<Buffer> {
    try {
      const { format } = await sharp(original).metadata();
      if (!format || !FORMATS.has(format)) throw badPhoto();
      return await sharp(original, { failOn: 'error' }).rotate().resize({ width: 1080, height: 1440, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82 }).toBuffer();
    } catch {
      throw badPhoto();
    }
  }

  /** Withdraws the consent: no badge, no selfie, no record of earlier checks. */
  async withdraw(userId: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const had = await tx.photoCheck.updateMany({ where: { userId, state: { not: 'withdrawn' } }, data: { state: 'withdrawn', reason: null, decidedAt: new Date() } });
      await tx.profilePhoto.updateMany({ where: { userId }, data: { verifiedAt: null } });
      if (had.count) await this.audit.record({ actorId: userId, action: 'photo_check.withdrawn', targetType: 'user', targetId: userId }, tx);
    });
    await this.deleteSelfies(userId);
  }

  // ------------------------------------------------------------ staff side (called by the admin console)
  /** Oldest first. */
  async queue(limit = 50) {
    const rows = await this.prisma.photoCheck.findMany({
      where: { state: 'in_review' }, orderBy: { submittedAt: 'asc' }, take: limit, select: { id: true, userId: true, submittedAt: true },
    });
    return rows.map((r) => ({ id: r.id, userId: r.userId, submittedAt: r.submittedAt!.toISOString() }));
  }

  /** Looking at a selfie is recorded. */
  async open(staffId: string, id: string) {
    const r = await this.prisma.photoCheck.findFirst({ where: { id, state: 'in_review' } });
    if (!r?.selfieKey) throw notFound('This check is not open');
    const [photos, rejectedBefore] = await Promise.all([
      this.prisma.profilePhoto.findMany({ where: { userId: r.userId, state: 'approved', displayKey: { not: null } }, orderBy: { position: 'asc' }, select: { id: true, displayKey: true } }),
      this.prisma.photoCheck.count({ where: { userId: r.userId, state: 'rejected' } }),
    ]);
    await this.audit.record({ actorId: staffId, action: 'admin.selfie_viewed', targetType: 'photo_check', targetId: id, meta: { userId: r.userId } });
    return {
      id: r.id, userId: r.userId, pose: r.pose as SelfiePose, submittedAt: r.submittedAt!.toISOString(), rejectedBefore,
      selfieUrl: await this.storage.signedGetUrl(r.selfieKey),
      photos: await Promise.all(photos.map(async (p) => ({ id: p.id, url: await this.storage.signedGetUrl(p.displayKey!) }))),
    };
  }

  /** `photoIds` are the photos the reviewer actually saw. One added in the meantime stays unchecked. */
  async decide(staffId: string | null, id: string, d: PhotoCheckDecision): Promise<void> {
    const userId = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const r = await tx.photoCheck.updateMany({
        where: { id, state: 'in_review' },
        data: d.decision === 'approve' ? { state: 'approved', reviewedBy: staffId, decidedAt: now } : { state: 'rejected', reason: d.reason, reviewedBy: staffId, decidedAt: now },
      });
      if (r.count !== 1) throw new AppError('CONFLICT', 'This check is already closed');
      const { userId } = await tx.photoCheck.findUniqueOrThrow({ where: { id }, select: { userId: true } });
      if (d.decision === 'approve') {
        const seen = await tx.profilePhoto.updateMany({ where: { id: { in: d.photoIds }, userId, state: 'approved' }, data: { verifiedAt: now } });
        if (!seen.count) throw new AppError('CONFLICT', 'The photos changed. Open the check again.');
      } else if (d.reason === 'not_same_person') {
        await tx.profilePhoto.updateMany({ where: { userId }, data: { verifiedAt: null } });
      }
      await this.audit.record({
        actorId: staffId, action: `photo_check.${d.decision === 'approve' ? 'approved' : 'rejected'}`, targetType: 'photo_check', targetId: id,
        meta: { userId, ...(d.decision === 'reject' ? { reason: d.reason } : { photos: d.photoIds.length }) },
      }, tx);
      await this.outbox.write(tx, { type: 'photo_check.decided', to: [userId], data: {} });
      return userId;
    });
    await this.deleteSelfies(userId);
  }

  /** A ban ends the check: staff must not see or approve it any more. Call `deleteSelfies` after the commit. */
  async close(tx: Tx, userId: string): Promise<void> {
    await tx.photoCheck.updateMany({ where: { userId, state: { in: ['started', 'in_review'] } }, data: { state: 'expired', decidedAt: new Date() } });
  }

  // ------------------------------------------------------------ worker
  /** TEST_SELFIE_REVIEW only (refused in production): lets testers see the whole flow without staff. */
  async approveForTesting(waitMs = 8000): Promise<number> {
    const rows = await this.prisma.photoCheck.findMany({ where: { state: 'in_review', submittedAt: { lt: new Date(Date.now() - waitMs) } }, take: 20 });
    for (const r of rows) {
      const photos = await this.prisma.profilePhoto.findMany({ where: { userId: r.userId, state: 'approved' }, select: { id: true } });
      if (photos.length) await this.decide(null, r.id, { decision: 'approve', photoIds: photos.map((p) => p.id) });
      else await this.decide(null, r.id, { decision: 'reject', reason: 'unclear' });
    }
    return rows.length;
  }

  /** Closes checks nobody finished and deletes every face photo that is no longer needed. */
  async cleanUp(now = new Date()): Promise<number> {
    const before = (ms: number) => new Date(now.getTime() - ms);
    await this.prisma.photoCheck.updateMany({ where: { state: 'started', createdAt: { lt: before(UPLOAD_KEEP_MS) } }, data: { state: 'expired', decidedAt: now } });
    await this.prisma.photoCheck.updateMany({ where: { state: 'in_review', submittedAt: { lt: before(REVIEW_LIMIT_MS) } }, data: { state: 'expired', decidedAt: now } });
    const deleted = await this.deleteSelfies();
    // The upload link works for 10 minutes and could be used again after submitting, so delete once more when it is dead.
    const uploads = await this.prisma.photoCheck.findMany({ where: { uploadKey: { not: null }, createdAt: { lt: before(UPLOAD_KEEP_MS) } }, select: { id: true, uploadKey: true } });
    for (const u of uploads) await this.forget(u.id, u.uploadKey!, 'uploadKey');
    await this.prisma.photoCheck.deleteMany({
      where: { uploadKey: null, selfieKey: null, OR: [{ state: 'withdrawn' }, { state: 'expired', submittedAt: null }] },
    });
    return deleted;
  }

  /** Deletes the files of checks that are over. */
  async deleteSelfies(userId?: string): Promise<number> {
    const rows = await this.prisma.photoCheck.findMany({
      where: { userId, selfieKey: { not: null }, state: { notIn: ['started', 'in_review'] } }, select: { id: true, selfieKey: true },
    });
    let n = 0;
    for (const r of rows) if (await this.forget(r.id, r.selfieKey!, 'selfieKey')) n++;
    return n;
  }

  /** The key stays until the file is really gone, so a storage outage is retried by the next clean-up. */
  private async forget(id: string, key: string, field: 'selfieKey' | 'uploadKey'): Promise<boolean> {
    try {
      await this.storage.delete(key);
      await this.prisma.photoCheck.updateMany({ where: { id }, data: { [field]: null } });
      return true;
    } catch (e) {
      this.log.warn({ checkId: id, err: (e as Error).message }, 'could not delete a selfie file yet');
      return false;
    }
  }
}

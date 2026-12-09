import { Injectable } from '@nestjs/common';
import { photoOrderSchema, type PhotoUploadUrlInput } from '@mila/shared';
import type { z } from 'zod';
import { AppError, notFound } from '../../common/errors';
import { newId } from '../../common/ids';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { StorageService } from '../../infra/storage.service';
import { CompletionService } from '../profiles/completion.service';
import { PhotoJobs } from './photo-jobs';

@Injectable()
export class PhotosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly rl: RateLimitService,
    private readonly jobs: PhotoJobs,
    private readonly completion: CompletionService,
  ) {}

  async uploadUrl(userId: string, b: PhotoUploadUrlInput) {
    await this.rl.enforce(`photo-upload:${userId}`, 30, 3600);
    const count = await this.prisma.profilePhoto.count({ where: { userId, state: { not: 'rejected' } } });
    if (count >= 6) throw new AppError('VALIDATION_FAILED', 'You can have up to 6 photos');
    const taken = await this.prisma.profilePhoto.findFirst({ where: { userId, position: b.position } });
    if (taken) {
      if (taken.state !== 'rejected') throw new AppError('CONFLICT', 'That photo slot is taken. Delete it first.');
      await this.prisma.profilePhoto.delete({ where: { id: taken.id } });
    }
    const id = newId();
    const key = `uploads/${userId}/${id}`;
    await this.prisma.profilePhoto.create({ data: { id, userId, position: b.position, originalKey: key, contentType: b.contentType } });
    return { photoId: id, uploadUrl: await this.storage.signedPutUrl(key, b.contentType), method: 'PUT', headers: { 'Content-Type': b.contentType } };
  }

  async complete(userId: string, photoId: string) {
    const p = await this.prisma.profilePhoto.findFirst({ where: { id: photoId, userId } });
    if (!p) throw notFound('Photo not found');
    if (p.state !== 'pending' || !p.originalKey) return { photoId, state: p.state };
    await this.prisma.profilePhoto.update({ where: { id: photoId }, data: { uploadedAt: new Date() } });
    await this.jobs.enqueue(photoId);
    return { photoId, state: 'processing' };
  }

  async remove(userId: string, photoId: string) {
    const p = await this.prisma.profilePhoto.findFirst({ where: { id: photoId, userId } });
    if (!p) throw notFound('Photo not found');
    await this.prisma.profilePhoto.delete({ where: { id: photoId } });
    for (const k of [p.originalKey, p.displayKey, p.thumbKey, p.blurredKey]) if (k) await this.storage.delete(k).catch(() => undefined);
    await this.completion.recompute(userId);
  }

  async reorder(userId: string, body: z.infer<typeof photoOrderSchema>) {
    const mine = await this.prisma.profilePhoto.findMany({ where: { userId, state: { not: 'rejected' } }, select: { id: true } });
    const ids = new Set(mine.map((m) => m.id));
    if (body.photoIds.length !== ids.size || !body.photoIds.every((i) => ids.has(i))) {
      throw new AppError('VALIDATION_FAILED', 'Send every photo id exactly once');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SET CONSTRAINTS profile_photos_user_position_key DEFERRED`;
      for (const [i, id] of body.photoIds.entries()) await tx.profilePhoto.update({ where: { id }, data: { position: i } });
    });
  }
}

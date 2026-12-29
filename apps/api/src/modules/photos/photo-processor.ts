import { Inject, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import sharp from 'sharp';
import { PrismaService } from '../../infra/prisma.service';
import { StorageService, TooLargeError } from '../../infra/storage.service';
import { CompletionService } from '../profiles/completion.service';
import { IMAGE_MODERATION, type ImageModerationProvider } from './image-moderation';

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = new Set(['jpeg', 'png', 'webp']);

/**
 * BACKEND.md §9: verify type/size, strip EXIF (incl. GPS), make 1080px display + 320px thumb +
 * a server-side heavy blur, moderate, then delete the original upload.
 */
@Injectable()
export class PhotoProcessor {
  private readonly log = new Logger('PhotoProcessor');
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly completion: CompletionService,
    @Inject(IMAGE_MODERATION) private readonly moderation: ImageModerationProvider,
  ) {}

  async process(photoId: string): Promise<'approved' | 'rejected' | 'pending' | 'skipped'> {
    const photo = await this.prisma.profilePhoto.findUnique({ where: { id: photoId } });
    if (!photo || photo.state !== 'pending' || !photo.originalKey) return 'skipped';
    const reject = async (reason: string) => {
      await this.prisma.profilePhoto.update({ where: { id: photoId }, data: { state: 'rejected', moderationLabels: { reason } } });
      await this.storage.delete(photo.originalKey!).catch(() => undefined);
      this.log.warn({ photoId, reason }, 'photo rejected');
      return 'rejected' as const;
    };
    let original: Buffer | null;
    try {
      original = await this.storage.get(photo.originalKey, MAX_BYTES);
    } catch (e) {
      if (e instanceof TooLargeError) return reject('too_large');
      throw e;
    }
    if (!original) return reject('missing_upload');
    let meta: Awaited<ReturnType<ReturnType<typeof sharp>['metadata']>>;
    try {
      meta = await sharp(original).metadata();
    } catch {
      return reject('not_an_image');
    }
    if (!meta.format || !ALLOWED.has(meta.format)) return reject('unsupported_type');

    // .rotate() applies the EXIF orientation; output never carries metadata unless asked (EXIF/GPS gone).
    const base = sharp(original, { failOn: 'error' }).rotate();
    const display = await base.clone().resize({ width: 1080, height: 1350, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 82, mozjpeg: true }).toBuffer({ resolveWithObject: true });
    const thumb = await base.clone().resize({ width: 320, height: 400, fit: 'cover', position: 'attention' }).jpeg({ quality: 78 }).toBuffer();
    // Heavy blur from a tiny downscale: nothing recognisable survives, unlike a CSS blur on the original.
    const tiny = await base.clone().resize({ width: 64, height: 80, fit: 'cover', position: 'attention' }).blur(8).toBuffer();
    const blurred = await sharp(tiny).resize({ width: 320, height: 400 }).blur(40).jpeg({ quality: 60 }).toBuffer();

    const verdict = await this.moderation.check(display.data);
    const prefix = `photos/${photo.userId}/${photo.id}`;
    const keys = { displayKey: `${prefix}/display.jpg`, thumbKey: `${prefix}/thumb.jpg`, blurredKey: `${prefix}/blur.jpg` };
    await this.storage.put(keys.displayKey, display.data, 'image/jpeg');
    await this.storage.put(keys.thumbKey, thumb, 'image/jpeg');
    await this.storage.put(keys.blurredKey, blurred, 'image/jpeg');
    await this.storage.delete(photo.originalKey).catch(() => undefined);

    const state = verdict.verdict === 'safe' ? 'approved' : verdict.verdict === 'unsafe' ? 'rejected' : 'pending';
    await this.prisma.profilePhoto.update({
      where: { id: photoId },
      data: {
        ...keys,
        originalKey: null,
        width: display.info.width,
        height: display.info.height,
        state,
        moderationLabels: { verdict: verdict.verdict, labels: verdict.labels } as Prisma.InputJsonValue,
        reviewedAt: state === 'pending' ? null : new Date(),
      },
    });
    await this.completion.recompute(photo.userId);
    return state;
  }
}

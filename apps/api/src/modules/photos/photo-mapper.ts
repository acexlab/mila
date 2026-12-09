import { Injectable } from '@nestjs/common';
import type { OwnPhotoDto, PhotoDto } from '@mila/shared';
import { PrismaService } from '../../infra/prisma.service';
import { StorageService } from '../../infra/storage.service';

/**
 * The only place that turns photo rows into URLs.
 * - Other users: approved photos only, short-lived signed URLs.
 * - Live (before a match): the server-made blurred variant only.
 */
@Injectable()
export class PhotoMapper {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService) {}

  async approvedFor(userIds: string[]): Promise<Map<string, PhotoDto[]>> {
    const rows = await this.prisma.profilePhoto.findMany({
      where: { userId: { in: userIds }, state: 'approved', displayKey: { not: null } },
      orderBy: [{ userId: 'asc' }, { position: 'asc' }],
    });
    const out = new Map<string, PhotoDto[]>(userIds.map((id) => [id, []]));
    for (const r of rows) {
      out.get(r.userId)!.push({
        id: r.id,
        position: r.position,
        url: await this.storage.signedGetUrl(r.displayKey!),
        thumbUrl: await this.storage.signedGetUrl(r.thumbKey!),
      });
    }
    return out;
  }

  async firstThumb(userId: string): Promise<string | null> {
    const r = await this.prisma.profilePhoto.findFirst({ where: { userId, state: 'approved', thumbKey: { not: null } }, orderBy: { position: 'asc' } });
    return r ? this.storage.signedGetUrl(r.thumbKey!) : null;
  }

  async blurredFor(userId: string): Promise<string | null> {
    const r = await this.prisma.profilePhoto.findFirst({ where: { userId, state: 'approved', blurredKey: { not: null } }, orderBy: { position: 'asc' } });
    return r ? this.storage.signedGetUrl(r.blurredKey!) : null;
  }

  async own(userId: string): Promise<OwnPhotoDto[]> {
    const rows = await this.prisma.profilePhoto.findMany({ where: { userId, state: { not: 'rejected' } }, orderBy: { position: 'asc' } });
    const out: OwnPhotoDto[] = [];
    for (const r of rows) {
      out.push({
        id: r.id,
        position: r.position,
        state: r.state,
        url: r.displayKey ? await this.storage.signedGetUrl(r.displayKey) : '',
        thumbUrl: r.thumbKey ? await this.storage.signedGetUrl(r.thumbKey) : '',
      });
    }
    return out;
  }
}

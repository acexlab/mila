import { Injectable } from '@nestjs/common';
import { ageFromBirthDate, commonGround, type PublicProfileDto } from '@mila/shared';
import { PrismaService } from '../../infra/prisma.service';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { PhotoMapper } from '../photos/photo-mapper';

/** Builds PublicProfileDto explicitly. Never phone, birth date, exact location, or anyone's decisions. */
@Injectable()
export class ProfileCards {
  constructor(private readonly prisma: PrismaService, private readonly photos: PhotoMapper, private readonly answers: MatchAnswersService, private readonly photoCheck: PhotoCheckService) {}

  async build(viewerId: string, userIds: string[]): Promise<PublicProfileDto[]> {
    if (!userIds.length) return [];
    const [rows, mine, photos, answersOf, verified] = await Promise.all([
      this.prisma.profile.findMany({
        where: { userId: { in: userIds } },
        include: {
          city: true,
          user: { select: { prompts: { include: { prompt: true }, orderBy: { position: 'asc' } }, interests: { include: { interest: true } } } },
        },
      }),
      this.prisma.userInterest.findMany({ where: { userId: viewerId }, select: { interestId: true } }),
      this.photos.approvedFor(userIds),
      this.answers.publicProfiles([viewerId, ...userIds]),
      this.photoCheck.verifiedAmong(userIds),
    ]);
    const myIds = new Set(mine.map((m) => m.interestId));
    const byId = new Map(rows.map((r) => [r.userId, r]));
    return userIds
      .map((id) => byId.get(id))
      .filter((r): r is NonNullable<typeof r> => !!r && !!r.birthDate && !!r.firstName && !!r.intent)
      .map((r) => ({
        userId: r.userId,
        firstName: r.firstName!,
        age: ageFromBirthDate(r.birthDate!.toISOString().slice(0, 10)),
        city: r.city?.name ?? '',
        intent: r.intent!,
        verified: verified.has(r.userId),
        photos: photos.get(r.userId) ?? [],
        prompts: r.user.prompts.map((p) => ({ promptId: p.promptId, question: p.prompt.text, answer: p.answer })),
        interests: r.user.interests.map((i) => ({ id: i.interest.id, slug: i.interest.slug, label: i.interest.label })),
        sharedInterestIds: r.user.interests.filter((i) => myIds.has(i.interestId)).map((i) => i.interestId),
        commonGround: commonGround(answersOf(viewerId), answersOf(r.userId)),
      }));
  }
}

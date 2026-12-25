import { Injectable } from '@nestjs/common';
import { LEGAL_VERSIONS, MAX_INTERESTS, MIN_APPROVED_PHOTOS, MIN_INTERESTS, MIN_MATCH_ANSWERS } from '@mila/shared';
import { PrismaService } from '../../infra/prisma.service';

/**
 * A profile is complete when: name, DOB (from the age check), gender, intent, city, ≥1 prompt,
 * 3–6 interests, preferences, current consents and ≥2 approved photos (TASKS.md A03), plus the personal
 * questions. Those never lock out someone who finished signing up before they existed.
 */
@Injectable()
export class CompletionService {
  constructor(private readonly prisma: PrismaService) {}

  async missing(userId: string): Promise<string[]> {
    const [p, prompts, interests, prefs, consents, photos, age, answers] = await Promise.all([
      this.prisma.profile.findUnique({ where: { userId } }),
      this.prisma.profilePrompt.count({ where: { userId } }),
      this.prisma.userInterest.count({ where: { userId } }),
      this.prisma.preference.findUnique({ where: { userId } }),
      this.prisma.consent.findMany({ where: { userId, withdrawnAt: null } }),
      this.prisma.profilePhoto.count({ where: { userId, state: 'approved' } }),
      this.prisma.ageVerification.findFirst({ where: { userId, status: 'passed' } }),
      this.prisma.matchAnswer.count({ where: { userId } }),
    ]);
    const m: string[] = [];
    if (!age) m.push('age_check');
    if (!p?.firstName) m.push('first_name');
    if (!p?.birthDate) m.push('birth_date');
    if (!p?.gender) m.push('gender');
    if (!p?.intent) m.push('intent');
    if (!p?.cityId) m.push('city');
    if (prompts < 1) m.push('prompts');
    if (interests < MIN_INTERESTS || interests > MAX_INTERESTS) m.push('interests');
    if (!prefs) m.push('preferences');
    if (!p?.completedAt && answers < MIN_MATCH_ANSWERS) m.push('questions');
    const docs = Object.keys(LEGAL_VERSIONS) as (keyof typeof LEGAL_VERSIONS)[];
    if (!docs.every((d) => consents.some((c) => c.doc === d && c.version === LEGAL_VERSIONS[d]))) m.push('consents');
    if (photos < MIN_APPROVED_PHOTOS) m.push('photos');
    return m;
  }

  async recompute(userId: string): Promise<string[]> {
    const missing = await this.missing(userId);
    const complete = missing.length === 0;
    const p = await this.prisma.profile.findUnique({ where: { userId }, select: { completedAt: true } });
    if (p && complete && !p.completedAt) await this.prisma.profile.update({ where: { userId }, data: { completedAt: new Date() } });
    if (p && !complete && p.completedAt) await this.prisma.profile.update({ where: { userId }, data: { completedAt: null } });
    return missing;
  }
}

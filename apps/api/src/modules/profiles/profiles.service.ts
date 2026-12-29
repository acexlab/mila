import { Injectable } from '@nestjs/common';
import { Prisma, type Gender, type Intent } from '@prisma/client';
import {
  ageFromBirthDate, filterText, LEGAL_VERSIONS, lockedFilter, PlanLabel,
  type ConsentsPostInput, type InterestsPutInput, type MeDto, type PreferencesPatchInput, type ProfilePatchInput, type PromptsPutInput,
} from '@mila/shared';
import { AppError, notEligible } from '../../common/errors';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PlanService } from '../../infra/plan.service';
import { PrismaService } from '../../infra/prisma.service';
import { UsageService } from '../../infra/usage.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { PhotoMapper } from '../photos/photo-mapper';
import { CompletionService } from './completion.service';
import { noticeFor } from '../safety/restrictions';

const dateOnly = (d: Date) => d.toISOString().slice(0, 10);

@Injectable()
export class ProfilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly phones: PhoneCryptoService,
    private readonly usage: UsageService,
    private readonly plans: PlanService,
    private readonly photos: PhotoMapper,
    private readonly completion: CompletionService,
    private readonly audit: AuditService,
    private readonly photoCheck: PhotoCheckService,
  ) {}

  /** Owner view. The only response that contains the phone number. */
  async me(userId: string): Promise<MeDto> {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        profile: { include: { city: true } },
        prompts: { include: { prompt: true }, orderBy: { position: 'asc' } },
        interests: { include: { interest: true } },
        preferences: true,
        ageChecks: { orderBy: { createdAt: 'desc' }, take: 1 },
        consents: { where: { withdrawnAt: null } },
      },
    });
    const missing = await this.completion.recompute(userId);
    const p = u.profile;
    const docs = Object.keys(LEGAL_VERSIONS) as (keyof typeof LEGAL_VERSIONS)[];
    return {
      userId: u.id,
      phone: this.phones.decrypt(u.phoneEnc),
      status: u.status,
      role: u.role,
      ageCheck: u.ageChecks[0]?.status ?? 'none',
      profile: {
        firstName: p?.firstName ?? null,
        age: p?.birthDate ? ageFromBirthDate(dateOnly(p.birthDate)) : null,
        gender: p?.gender ?? null,
        intent: p?.intent ?? null,
        cityId: p?.cityId ?? null,
        city: p?.city?.name ?? null,
        bio: p?.bio ?? null,
        completedAt: p?.completedAt?.toISOString() ?? null,
      },
      photos: await this.photos.own(userId),
      photoCheck: await this.photoCheck.status(userId),
      prompts: u.prompts.map((x) => ({ promptId: x.promptId, question: x.prompt.text, answer: x.answer })),
      interests: u.interests.map((x) => ({ id: x.interest.id, slug: x.interest.slug, label: x.interest.label })),
      preferences: u.preferences
        ? {
            showGenders: u.preferences.showGenders,
            ageMin: u.preferences.ageMin,
            ageMax: u.preferences.ageMax,
            intents: u.preferences.intents,
            cityIds: u.preferences.cityIds,
            interestIds: u.preferences.interestIds,
            verifiedOnly: u.preferences.verifiedOnly,
            religions: u.preferences.religions,
            sameAnswers: u.preferences.sameAnswers,
            paused: u.preferences.paused,
          }
        : null,
      plan: await this.plans.mine(userId),
      consentsCurrent: docs.every((d) => u.consents.some((c) => c.doc === d && c.version === LEGAL_VERSIONS[d])),
      missing,
      notice: await noticeFor(this.prisma, u),
      limits: await this.usage.limits(userId),
    };
  }

  private async ensureProfile(userId: string) {
    await this.prisma.profile.upsert({ where: { userId }, create: { userId }, update: {} });
  }

  async patchProfile(userId: string, b: ProfilePatchInput) {
    if (b.bio) {
      const f = filterText(b.bio);
      if (!f.ok) throw new AppError('VALIDATION_FAILED', 'Keep contact details out of your bio', { reason: 'CONTACT_INFO' });
    }
    if (b.cityId) {
      const city = await this.prisma.city.findFirst({ where: { id: b.cityId, active: true } });
      if (!city) throw new AppError('VALIDATION_FAILED', 'Unknown city');
    }
    await this.ensureProfile(userId);
    await this.prisma.profile.update({
      where: { userId },
      data: { firstName: b.firstName, gender: b.gender as Gender | undefined, intent: b.intent as Intent | undefined, cityId: b.cityId, bio: b.bio },
    });
    return this.me(userId);
  }

  async putPrompts(userId: string, b: PromptsPutInput) {
    const ids = b.prompts.map((p) => p.promptId);
    const found = await this.prisma.promptCatalog.count({ where: { id: { in: ids }, active: true } });
    if (found !== ids.length) throw new AppError('VALIDATION_FAILED', 'Unknown prompt');
    for (const p of b.prompts) {
      if (!filterText(p.answer).ok) throw new AppError('VALIDATION_FAILED', 'Keep contact details out of your answers', { reason: 'CONTACT_INFO' });
    }
    await this.prisma.$transaction([
      this.prisma.profilePrompt.deleteMany({ where: { userId } }),
      this.prisma.profilePrompt.createMany({ data: b.prompts.map((p, i) => ({ userId, position: i, promptId: p.promptId, answer: p.answer })) }),
    ]);
    return this.me(userId);
  }

  async putInterests(userId: string, b: InterestsPutInput) {
    const found = await this.prisma.interest.count({ where: { id: { in: b.interestIds } } });
    if (found !== b.interestIds.length) throw new AppError('VALIDATION_FAILED', 'Unknown interest');
    await this.prisma.$transaction([
      this.prisma.userInterest.deleteMany({ where: { userId } }),
      this.prisma.userInterest.createMany({ data: b.interestIds.map((interestId) => ({ userId, interestId })) }),
    ]);
    return this.me(userId);
  }

  async patchPreferences(userId: string, b: PreferencesPatchInput) {
    const locked = lockedFilter(b, await this.plans.of(userId));
    if (locked) throw notEligible('PLAN_REQUIRED', `This filter comes with ${PlanLabel[locked.plan]}`);
    const cur = await this.prisma.preference.findUnique({ where: { userId } });
    const next = {
      showGenders: (b.showGenders ?? cur?.showGenders ?? ['man', 'woman', 'non_binary']) as Gender[],
      ageMin: b.ageMin ?? cur?.ageMin ?? 18,
      ageMax: b.ageMax ?? cur?.ageMax ?? 99,
      intents: (b.intents ?? cur?.intents ?? []) as Intent[],
      cityIds: b.cityIds ?? cur?.cityIds ?? [],
      interestIds: b.interestIds ?? cur?.interestIds ?? [],
      verifiedOnly: b.verifiedOnly ?? cur?.verifiedOnly ?? false,
      religions: b.religions ?? cur?.religions ?? [],
      sameAnswers: b.sameAnswers ?? cur?.sameAnswers ?? [],
    };
    if (next.ageMin > next.ageMax) throw new AppError('VALIDATION_FAILED', 'Minimum age must be below maximum age');
    if (next.cityIds.length) {
      const n = await this.prisma.city.count({ where: { id: { in: next.cityIds }, active: true } });
      if (n !== new Set(next.cityIds).size) throw new AppError('VALIDATION_FAILED', 'Unknown city');
    }
    if (b.interestIds?.length) {
      const n = await this.prisma.interest.count({ where: { id: { in: b.interestIds } } });
      if (n !== new Set(b.interestIds).size) throw new AppError('VALIDATION_FAILED', 'Unknown interest');
    }
    await this.prisma.preference.upsert({ where: { userId }, create: { userId, ...next }, update: next });
    return this.me(userId);
  }

  async acceptConsents(userId: string, b: ConsentsPostInput, ip?: string) {
    for (const c of b.consents) {
      if (LEGAL_VERSIONS[c.doc] !== c.version) throw new AppError('VALIDATION_FAILED', 'That version is out of date. Reload and try again.');
    }
    await this.prisma.$transaction(
      b.consents.map((c) =>
        this.prisma.consent.upsert({
          where: { userId_doc_version: { userId, doc: c.doc, version: c.version } },
          create: { id: newId(), userId, doc: c.doc, version: c.version, ip },
          update: { withdrawnAt: null, acceptedAt: new Date(), ip },
        }),
      ),
    );
    return this.me(userId);
  }

  /** A02: mock provider passes when DOB ≥ 18 (IST). Under-18 is final: account restricted, no retry. */
  async ageCheck(userId: string, birthDate: string): Promise<{ status: 'passed' }> {
    const prior = await this.prisma.ageVerification.findFirst({ where: { userId, status: { in: ['passed', 'failed'] } } });
    if (prior?.status === 'passed') return { status: 'passed' as const };
    if (prior?.status === 'failed') throw notEligible('UNDERAGE', 'MILA is only for adults 18 and over');
    const d = new Date(`${birthDate}T00:00:00Z`);
    if (Number.isNaN(d.getTime()) || d > new Date()) throw new AppError('VALIDATION_FAILED', 'Enter a real date of birth');
    const age = ageFromBirthDate(birthDate);
    if (age > 100) throw new AppError('VALIDATION_FAILED', 'Enter a real date of birth');
    const passed = age >= 18;
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.ageVerification.create({
          data: {
            id: newId(), userId, provider: 'mock', status: passed ? 'passed' : 'failed', birthDate: d, ageYears: age,
            verifiedAt: new Date(), failureReason: passed ? null : 'underage',
          },
        });
        if (passed) {
          await tx.profile.upsert({ where: { userId }, create: { userId, birthDate: d }, update: { birthDate: d } });
        } else {
          await tx.user.update({ where: { id: userId }, data: { status: 'restricted' } });
        }
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') return this.ageCheck(userId, birthDate);
      throw e;
    }
    await this.audit.record({ actorId: userId, action: passed ? 'age_check.passed' : 'age_check.failed', targetType: 'user', targetId: userId });
    if (!passed) throw notEligible('UNDERAGE', 'MILA is only for adults 18 and over');
    await this.completion.recompute(userId);
    return { status: 'passed' as const };
  }

  async setPaused(userId: string, paused: boolean) {
    const pref = await this.prisma.preference.findUnique({ where: { userId } });
    if (!pref) throw new AppError('VALIDATION_FAILED', 'Set your preferences first');
    await this.prisma.preference.update({ where: { userId }, data: { paused } });
    return { paused };
  }

  async addPushToken(u: { id: string; sessionFamilyId: string }, token: string, platform: 'ios' | 'android' | 'web') {
    const owner = { userId: u.id, familyId: u.sessionFamilyId, platform };
    await this.prisma.pushToken.upsert({ where: { token }, create: { id: newId(), token, ...owner }, update: owner });
  }
}

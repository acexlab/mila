import { Injectable } from '@nestjs/common';
import {
  answersProblem, MATCH_QUESTIONS, PRIVATE_ANSWERS_CONSENT_VERSION, PRIVATE_QUESTIONS, RELIGION_CONSENT_VERSION,
  type Answers, type MatchAnswersDto, type MatchAnswersPutInput, type MatchProfile, type PrivateAnswersPutInput, type ReligionPutInput,
} from '@mila/shared';
import { AppError } from '../../common/errors';
import { AuditService } from '../../infra/audit.service';
import { PrismaService } from '../../infra/prisma.service';
import { RateLimitService } from '../../infra/rate-limit.service';
import { CompletionService } from '../profiles/completion.service';

const EMPTY: MatchProfile = { answers: {}, priorities: [] };

/** The personal sign-up answers: saving them, and loading them for the matching code. */
@Injectable()
export class MatchAnswersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly completion: CompletionService,
    private readonly rl: RateLimitService,
    private readonly audit: AuditService,
  ) {}

  /** Owner view. */
  async mine(userId: string): Promise<MatchAnswersDto> {
    const [rows, consent, religion] = await Promise.all([
      this.prisma.matchAnswer.findMany({ where: { userId } }),
      this.prisma.privateAnswerConsent.findUnique({ where: { userId }, include: { answers: true } }),
      this.prisma.religionAnswer.findUnique({ where: { userId } }),
    ]);
    return {
      answers: toAnswers(rows),
      priorities: rows.filter((r) => r.priority).map((r) => r.questionId),
      privateAnswers: consent ? toAnswers(consent.answers) : null,
      religion: religion?.religion ?? null,
    };
  }

  async save(userId: string, b: MatchAnswersPutInput) {
    const problem = answersProblem(MATCH_QUESTIONS, b.answers);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    const answered = new Set(b.answers.map((a) => a.questionId));
    if (!b.priorities.every((id) => answered.has(id))) throw new AppError('VALIDATION_FAILED', 'Answer a question before you mark it as important');
    await this.limit(userId);
    await this.prisma.$transaction([
      this.prisma.matchAnswer.deleteMany({ where: { userId } }),
      this.prisma.matchAnswer.createMany({
        data: b.answers.map((a) => ({ userId, questionId: a.questionId, optionIds: a.optionIds, priority: b.priorities.includes(a.questionId) })),
      }),
    ]);
    await this.completion.recompute(userId);
    return this.mine(userId);
  }

  async savePrivate(userId: string, b: PrivateAnswersPutInput) {
    if (b.consentVersion !== PRIVATE_ANSWERS_CONSENT_VERSION) throw new AppError('VALIDATION_FAILED', 'That version is out of date. Reload and try again.');
    const problem = answersProblem(PRIVATE_QUESTIONS, b.answers);
    if (problem) throw new AppError('VALIDATION_FAILED', problem);
    await this.limit(userId);
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.privateAnswerConsent.findUnique({ where: { userId } });
      if (before?.version !== b.consentVersion) {
        await tx.privateAnswerConsent.upsert({
          where: { userId }, create: { userId, version: b.consentVersion }, update: { version: b.consentVersion, acceptedAt: new Date() },
        });
        await this.audit.record({ actorId: userId, action: 'private_answers.consent_given', targetType: 'user', targetId: userId, meta: { version: b.consentVersion } }, tx);
      }
      await tx.privateMatchAnswer.deleteMany({ where: { userId } });
      await tx.privateMatchAnswer.createMany({ data: b.answers.map((a) => ({ userId, questionId: a.questionId, optionIds: a.optionIds })) });
    });
    return this.mine(userId);
  }

  /** Withdraws the consent. The database drops the answers with it. */
  async deletePrivate(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.privateAnswerConsent.deleteMany({ where: { userId } });
      if (gone.count) await this.audit.record({ actorId: userId, action: 'private_answers.consent_withdrawn', targetType: 'user', targetId: userId }, tx);
    });
    return this.mine(userId);
  }

  /** Separate from the private answers, because Super Premium members can filter by this one. */
  async saveReligion(userId: string, b: ReligionPutInput) {
    if (b.consentVersion !== RELIGION_CONSENT_VERSION) throw new AppError('VALIDATION_FAILED', 'That version is out of date. Reload and try again.');
    await this.limit(userId);
    await this.prisma.$transaction(async (tx) => {
      const before = await tx.religionAnswer.findUnique({ where: { userId } });
      const same = before?.consentVersion === b.consentVersion;
      await tx.religionAnswer.upsert({
        where: { userId }, create: { userId, religion: b.religion, consentVersion: b.consentVersion },
        update: { religion: b.religion, consentVersion: b.consentVersion, acceptedAt: same ? undefined : new Date() },
      });
      if (!same) await this.audit.record({ actorId: userId, action: 'religion.consent_given', targetType: 'user', targetId: userId, meta: { version: b.consentVersion } }, tx);
    });
    return this.mine(userId);
  }

  /** Withdraws the consent and deletes the answer. */
  async deleteReligion(userId: string) {
    await this.prisma.$transaction(async (tx) => {
      const gone = await tx.religionAnswer.deleteMany({ where: { userId } });
      if (gone.count) await this.audit.record({ actorId: userId, action: 'religion.consent_withdrawn', targetType: 'user', targetId: userId }, tx);
    });
    return this.mine(userId);
  }

  /** What two people have in common is visible to both, so nobody may flip their answers to probe someone else's. */
  private limit(userId: string) {
    return this.rl.enforce(`match-answers:${userId}`, 30, 86_400, "You've changed your answers a lot today. Try again tomorrow.");
  }

  /** For showing people what they share. Has no private answers. */
  async publicProfiles(userIds: string[]): Promise<(userId: string) => MatchProfile> {
    const rows = await this.prisma.matchAnswer.findMany({ where: { userId: { in: userIds } } });
    const map = new Map<string, MatchProfile>();
    for (const r of rows) {
      const p = map.get(r.userId) ?? { answers: {}, priorities: [] };
      p.answers[r.questionId] = r.optionIds;
      if (r.priority) p.priorities.push(r.questionId);
      map.set(r.userId, p);
    }
    return (id) => map.get(id) ?? EMPTY;
  }

  /** For scoring only: includes private answers. Never build a response from this. */
  async scoringProfiles(userIds: string[]): Promise<(userId: string) => MatchProfile> {
    const [open, rows] = await Promise.all([
      this.publicProfiles(userIds),
      this.prisma.privateMatchAnswer.findMany({ where: { userId: { in: userIds } } }),
    ]);
    const map = new Map<string, Answers>();
    for (const r of rows) map.set(r.userId, { ...map.get(r.userId), [r.questionId]: r.optionIds });
    return (id) => ({ ...open(id), privateAnswers: map.get(id) ?? {} });
  }
}

const toAnswers = (rows: { questionId: string; optionIds: string[] }[]): Answers => Object.fromEntries(rows.map((r) => [r.questionId, r.optionIds]));

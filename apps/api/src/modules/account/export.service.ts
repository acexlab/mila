import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MATCH_QUESTIONS, planOf, PRIVATE_QUESTIONS, RELIGIONS } from '@mila/shared';
import { newId } from '../../common/ids';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PrismaService } from '../../infra/prisma.service';
import { StorageService } from '../../infra/storage.service';

const KEEP_MS = 24 * 3600_000;
const MAX_ATTEMPTS = 3;

/**
 * P03 (DPDP Act): everything we hold about one person, as JSON. It never contains another person's
 * data: no names, ids, phone numbers, messages or decisions of anyone else. Whether others reported
 * this person is not disclosed either (DATABASE.md §5).
 */
@Injectable()
export class ExportService {
  private readonly log = new Logger('Export');
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly phones: PhoneCryptoService,
    private readonly audit: AuditService,
  ) {}

  /** Starts an export, or returns the one that is pending or still downloadable. */
  async request(userId: string) {
    const now = await this.status(userId);
    if (now.status === 'pending' || now.status === 'ready') return now;
    try {
      const id = newId();
      await this.prisma.dataExport.create({ data: { id, userId } });
      await this.audit.record({ actorId: userId, action: 'account.export_requested', targetType: 'user', targetId: userId });
    } catch (e) {
      if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e; // asked twice at once
    }
    return this.status(userId);
  }

  async status(userId: string): Promise<{ status: 'none' | 'pending' | 'ready' | 'failed'; downloadUrl: string | null; expiresAt: string | null }> {
    const x = await this.prisma.dataExport.findFirst({ where: { userId }, orderBy: { createdAt: 'desc' } });
    if (!x || (x.expiresAt && x.expiresAt <= new Date())) return { status: 'none', downloadUrl: null, expiresAt: null };
    return {
      status: x.status as 'pending' | 'ready' | 'failed',
      // The file lives 24 hours; each link works for 5 minutes and only its owner can get one.
      downloadUrl: x.status === 'ready' && x.storageKey ? await this.storage.signedGetUrl(x.storageKey) : null,
      expiresAt: x.expiresAt?.toISOString() ?? null,
    };
  }

  /** Worker loop. Claims rows by raising `attempts`, so two workers never build the same export. */
  async processPending(limit = 5): Promise<number> {
    const rows = await this.prisma.dataExport.findMany({ where: { status: 'pending' }, orderBy: { createdAt: 'asc' }, take: limit });
    let done = 0;
    for (const x of rows) {
      const claimed = await this.prisma.dataExport.updateMany({ where: { id: x.id, status: 'pending', attempts: x.attempts }, data: { attempts: { increment: 1 } } });
      if (claimed.count !== 1) continue;
      try {
        const key = `exports/${x.userId}/${x.id}.json`;
        await this.storage.put(key, Buffer.from(JSON.stringify(await this.build(x.userId), null, 2)), 'application/json');
        const now = new Date();
        await this.prisma.dataExport.update({ where: { id: x.id }, data: { status: 'ready', storageKey: key, readyAt: now, expiresAt: new Date(now.getTime() + KEEP_MS) } });
        done++;
      } catch (e) {
        this.log.warn({ exportId: x.id, err: (e as Error).message }, 'export failed');
        if (x.attempts + 1 >= MAX_ATTEMPTS) await this.prisma.dataExport.update({ where: { id: x.id }, data: { status: 'failed' } });
      }
    }
    return done;
  }

  async deleteExpired(now = new Date()): Promise<number> {
    const rows = await this.prisma.dataExport.findMany({
      where: { OR: [{ expiresAt: { lte: now } }, { status: 'failed', createdAt: { lte: new Date(now.getTime() - KEEP_MS) } }] },
    });
    for (const x of rows) {
      if (x.storageKey) await this.storage.delete(x.storageKey);
      await this.prisma.dataExport.delete({ where: { id: x.id } });
    }
    return rows.length;
  }

  private async build(userId: string) {
    const u = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        profile: { include: { city: true } }, preferences: true, consents: true, sessions: true, ageChecks: true, dailyUsage: true, grievances: true,
        photos: { orderBy: { position: 'asc' } }, prompts: { include: { prompt: true }, orderBy: { position: 'asc' } },
        interests: { include: { interest: true } }, swipesMade: true, blocksMade: true, reportsMade: true,
        photoChecks: { where: { submittedAt: { not: null } }, orderBy: { createdAt: 'asc' } }, matchAnswers: true, religion: true, privateConsent: { include: { answers: true } }, membership: { include: { entries: { orderBy: { createdAt: 'asc' } } } },
      },
    });
    const mine = { OR: [{ userLo: userId }, { userHi: userId }] };
    const [messages, chatLines, matches, live, decisions, actions, cities, interests] = await Promise.all([
      this.prisma.message.findMany({ where: { senderId: userId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.liveChatMessage.findMany({ where: { senderId: userId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.match.findMany({ where: mine, orderBy: { createdAt: 'asc' } }),
      this.prisma.liveSession.findMany({ where: mine, orderBy: { createdAt: 'asc' } }),
      this.prisma.liveDecisionRow.findMany({ where: { userId } }),
      this.prisma.moderationAction.findMany({ where: { targetUserId: userId }, orderBy: { createdAt: 'asc' } }),
      this.prisma.city.findMany(),
      this.prisma.interest.findMany(),
    ]);
    const cityName = new Map(cities.map((c) => [c.id, c.name]));
    const decided = new Map(decisions.map((d) => [d.sessionId, d.decision]));
    const day = (d: Date | null | undefined) => d?.toISOString().slice(0, 10) ?? null;
    const said = (a: { questionId: string; optionIds: string[] }) => {
      const q = [...MATCH_QUESTIONS, ...PRIVATE_QUESTIONS].find((x) => x.id === a.questionId);
      return { question: q?.title.replace(', {name}', '') ?? a.questionId, answer: a.optionIds.map((id) => q?.options.find((o) => o.id === id)?.label ?? id) };
    };
    return {
      about: 'Everything MILA holds about you. Other people are left out to protect their privacy.',
      generatedAt: new Date(),
      account: { phone: this.phones.decrypt(u.phoneEnc), status: u.status, createdAt: u.createdAt, lastActiveAt: u.lastActiveAt },
      ageChecks: u.ageChecks.map((a) => ({ provider: a.provider, status: a.status, birthDate: day(a.birthDate), checkedAt: a.createdAt })),
      profile: u.profile && {
        firstName: u.profile.firstName, birthDate: day(u.profile.birthDate), gender: u.profile.gender, intent: u.profile.intent, city: u.profile.city?.name ?? null, bio: u.profile.bio,
      },
      prompts: u.prompts.map((p) => ({ question: p.prompt.text, answer: p.answer })),
      interests: u.interests.map((i) => i.interest.label),
      signUpAnswers: u.matchAnswers.map((a) => ({ ...said(a), mattersMost: a.priority })),
      privateAnswers: u.privateConsent && { consentVersion: u.privateConsent.version, acceptedAt: u.privateConsent.acceptedAt, answers: u.privateConsent.answers.map(said) },
      religion: u.religion && { consentVersion: u.religion.consentVersion, acceptedAt: u.religion.acceptedAt, answer: RELIGIONS.find((r) => r.id === u.religion!.religion)?.label ?? u.religion.religion },
      preferences: u.preferences && {
        showGenders: u.preferences.showGenders, ageMin: u.preferences.ageMin, ageMax: u.preferences.ageMax, intents: u.preferences.intents,
        cities: u.preferences.cityIds.map((id) => cityName.get(id)),
        interests: interests.filter((i) => u.preferences!.interestIds.includes(i.id)).map((i) => i.label), blueCheckOnly: u.preferences.verifiedOnly,
        religions: u.preferences.religions, sameAnswers: u.preferences.sameAnswers, paused: u.preferences.paused,
      },
      premium: u.membership && {
        plan: planOf(u.membership), endsAt: u.membership.endsAt, superPremiumEndsAt: u.membership.superEndsAt, cancelledAt: u.membership.cancelledAt,
        history: u.membership.entries.map((e) => ({ kind: e.kind, plan: e.plan, days: e.days, rupees: e.amountPaise === null ? null : e.amountPaise / 100, reference: e.reference, at: e.createdAt })),
      },
      photos: await Promise.all(
        u.photos.map(async (p) => ({
          position: p.position, state: p.state, uploadedAt: p.uploadedAt, verifiedAt: p.verifiedAt,
          jpegBase64: p.displayKey ? ((await this.storage.get(p.displayKey))?.toString('base64') ?? null) : null,
        })),
      ),
      photoChecks: await Promise.all(
        u.photoChecks.map(async (x) => ({
          pose: x.pose, result: x.state, reason: x.reason, consentVersion: x.consentVersion, sentAt: x.submittedAt, decidedAt: x.decidedAt,
          selfieJpegBase64: x.selfieKey ? ((await this.storage.get(x.selfieKey))?.toString('base64') ?? null) : null,
        })),
      ),
      consents: u.consents.map((c) => ({ document: c.doc, version: c.version, acceptedAt: c.acceptedAt, withdrawnAt: c.withdrawnAt, ip: c.ip })),
      signIns: u.sessions.map((s) => ({ platform: s.platform, device: s.userAgent, at: s.createdAt, expiresAt: s.expiresAt })),
      swipes: u.swipesMade.map((s) => ({ action: s.action, at: s.createdAt })),
      matches: matches.map((m) => ({ metThrough: m.source, status: m.status === 'active' ? 'active' : 'ended', at: m.createdAt })),
      messagesYouSent: messages.map((m) => ({ text: m.body, at: m.createdAt })),
      liveSessions: live.map((s) => ({ mode: s.mode, at: s.createdAt, endedAt: s.endedAt, yourAnswer: decided.get(s.id) ?? null })),
      randomChatLinesYouSent: chatLines.map((m) => ({ text: m.body, at: m.createdAt })),
      dailyUse: u.dailyUsage.map((d) => ({ date: day(d.usageDate), swipes: d.swipesUsed, audio: d.audioUsed, chats: d.chatsUsed })),
      blocksYouMade: u.blocksMade.map((b) => ({ at: b.createdAt })),
      reportsYouMade: u.reportsMade.map((r) => ({ reason: r.reason, details: r.details, at: r.createdAt })),
      restrictionsOnYou: actions.map((a) => ({ action: a.action, at: a.createdAt, expiresAt: a.expiresAt })),
      requestsYouSent: u.grievances.map((g) => ({ category: g.category, message: g.message, status: g.status, answer: g.response, at: g.createdAt })),
    };
  }
}

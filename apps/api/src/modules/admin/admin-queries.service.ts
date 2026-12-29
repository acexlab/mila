import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import {
  ageFromBirthDate, APP_CONFIG_DEFAULTS, istDate,
  type AdminAppealRow, type AdminAuditRow, type AdminConfigRow, type AdminGrievanceRow, type AdminOverviewDto, type AdminPage, type AdminPhotoRow, type AdminReportDto, type AdminReportRow, type AdminSelfieRow, type AdminStatsDto, type AdminUserDto, type AdminUsersDto, type AdminUsersQuery,
} from '@mila/shared';
import { notFound } from '../../common/errors';
import { PrismaService } from '../../infra/prisma.service';
import { StorageService } from '../../infra/storage.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { paidPlan, premiumState } from './premium.service';

const PAGE = 50;
const DAY = 86400_000;
const ENDING_DAYS = 7;
const LIMITED: Prisma.UserWhereInput = { OR: [{ status: 'restricted' }, { status: { in: ['active', 'paused'] }, liveRestricted: true }] };
const OPEN = ['open', 'in_review'] as const;

/** Everything the console reads. No answer here contains a phone number or a birth date. */
@Injectable()
export class AdminQueries {
  constructor(private readonly prisma: PrismaService, private readonly storage: StorageService, private readonly photoCheck: PhotoCheckService) {}

  async overview(): Promise<AdminOverviewDto> {
    const open = { status: { in: [...OPEN] } };
    const waiting = { status: { not: 'resolved' } };
    const [reports, urgentReports, photos, selfies, appeals, grievances, overdueGrievances] = await Promise.all([
      this.prisma.report.count({ where: open }),
      this.prisma.report.count({ where: { ...open, priority: { lte: 2 } } }),
      this.prisma.profilePhoto.count({ where: { state: 'pending', displayKey: { not: null } } }),
      this.prisma.photoCheck.count({ where: { state: 'in_review' } }),
      this.prisma.appeal.count({ where: { status: 'open' } }),
      this.prisma.grievance.count({ where: waiting }),
      this.prisma.grievance.count({ where: { ...waiting, dueAt: { lt: new Date() } } }),
    ]);
    return { reports, urgentReports, photos, selfies, appeals, grievances, overdueGrievances };
  }

  private async names(ids: string[]) {
    const rows = await this.prisma.profile.findMany({ where: { userId: { in: ids } }, select: { userId: true, firstName: true } });
    const map = new Map(rows.map((r) => [r.userId, r.firstName]));
    return (id: string) => map.get(id) ?? null;
  }

  /** Most urgent first, then oldest. Closed reports: newest first. */
  async reports(closed: boolean, offset: number): Promise<AdminPage<AdminReportRow>> {
    const rows = await this.prisma.report.findMany({
      where: { status: { in: closed ? ['actioned', 'dismissed'] : [...OPEN] } },
      orderBy: closed ? [{ resolvedAt: 'desc' }, { id: 'desc' }] : [{ priority: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      skip: offset, take: PAGE + 1,
    });
    const items = rows.slice(0, PAGE);
    const ids = [...new Set(items.map((r) => r.reportedId))];
    const [name, counts] = await Promise.all([
      this.names(ids),
      this.prisma.report.groupBy({ by: ['reportedId'], where: { reportedId: { in: ids }, status: { in: [...OPEN] } }, _count: true }),
    ]);
    const about = new Map(counts.map((c) => [c.reportedId, c._count]));
    return {
      items: items.map((r) => ({
        id: r.id, reason: r.reason, context: r.context, priority: r.priority, status: r.status, createdAt: r.createdAt.toISOString(),
        reported: { userId: r.reportedId, firstName: name(r.reportedId) }, openAbout: about.get(r.reportedId) ?? 0,
      })),
      nextCursor: rows.length > PAGE ? String(offset + PAGE) : null,
    };
  }

  async report(id: string): Promise<AdminReportDto> {
    const r = await this.prisma.report.findUnique({ where: { id }, include: { evidence: { orderBy: { createdAt: 'asc' } } } });
    if (!r) throw notFound('Report not found');
    const [user, reportsSent, dismissed] = await Promise.all([
      this.user(r.reportedId),
      this.prisma.report.count({ where: { reporterId: r.reporterId } }),
      this.prisma.report.count({ where: { reporterId: r.reporterId, status: 'dismissed' } }),
    ]);
    return {
      id: r.id, reason: r.reason, context: r.context, priority: r.priority, status: r.status, details: r.details, createdAt: r.createdAt.toISOString(),
      reported: { userId: r.reportedId, firstName: user.firstName },
      reporter: { userId: r.reporterId, reportsSent, dismissed },
      evidence: r.evidence.map((e) => ({ id: e.id, kind: e.kind, snapshot: e.snapshot })),
      user,
    };
  }

  async user(id: string): Promise<AdminUserDto> {
    const u = await this.prisma.user.findUnique({
      where: { id },
      include: {
        profile: { include: { city: true } }, prompts: { include: { prompt: true }, orderBy: { position: 'asc' } }, photos: { orderBy: { position: 'asc' } },
        reportsReceived: { orderBy: { createdAt: 'desc' }, take: PAGE },
      },
    });
    if (!u) throw notFound('User not found');
    const actions = await this.prisma.moderationAction.findMany({ where: { targetUserId: id }, orderBy: { createdAt: 'desc' }, take: PAGE });
    const by = await this.staffNames(actions.map((a) => a.moderatorId));
    return {
      userId: u.id,
      firstName: u.profile?.firstName ?? null,
      age: u.profile?.birthDate ? ageFromBirthDate(u.profile.birthDate.toISOString().slice(0, 10)) : null,
      city: u.profile?.city?.name ?? null, gender: u.profile?.gender ?? null, intent: u.profile?.intent ?? null, bio: u.profile?.bio ?? null,
      status: u.status, liveRestricted: u.liveRestricted, createdAt: u.createdAt.toISOString(), lastActiveAt: u.lastActiveAt?.toISOString() ?? null,
      photos: await Promise.all(u.photos.map(async (p) => ({ id: p.id, state: p.state, url: p.displayKey ? await this.storage.signedGetUrl(p.displayKey) : null }))),
      prompts: u.prompts.map((p) => ({ question: p.prompt.text, answer: p.answer })),
      reports: u.reportsReceived.map((r) => ({ id: r.id, reason: r.reason, context: r.context, status: r.status, createdAt: r.createdAt.toISOString() })),
      actions: actions.map((a) => ({ id: a.id, action: a.action, reason: a.reason, by: by(a.moderatorId), expiresAt: a.expiresAt?.toISOString() ?? null, createdAt: a.createdAt.toISOString() })),
    };
  }

  async users(f: AdminUsersQuery): Promise<AdminUsersDto> {
    const now = new Date();
    const soon = new Date(now.getTime() + ENDING_DAYS * DAY);
    const status: Record<NonNullable<AdminUsersQuery['status']>, Prisma.UserWhereInput> = {
      active: { status: 'active', liveRestricted: false, profile: { completedAt: { not: null } } },
      unfinished: { status: { in: ['active', 'paused'] }, OR: [{ profile: null }, { profile: { completedAt: null } }] },
      limited: LIMITED, banned: { status: 'banned' }, deleted: { status: 'deleted' },
    };
    const premium: Record<NonNullable<AdminUsersQuery['premium']>, Prisma.UserWhereInput> = {
      active: { membership: { endsAt: { gt: now } } }, super: { membership: { superEndsAt: { gt: now } } }, ending: { membership: { endsAt: { gt: now, lte: soon } } },
      ended: { membership: { endsAt: { lte: now } } }, never: { membership: null, status: { notIn: ['banned', 'deleted'] } },
    };
    const where: Prisma.UserWhereInput = {
      AND: [
        f.status ? status[f.status] : { status: { not: 'deleted' } },
        f.premium ? premium[f.premium] : {},
        f.q ? { profile: { firstName: { startsWith: f.q.replace(/[\\%_]/g, '\\$&'), mode: 'insensitive' } } } : {},
        f.city ? { profile: { cityId: f.city } } : {},
      ],
    };
    const offset = f.cursor ?? 0;
    const byEnd = f.premium && f.premium !== 'never';
    const [total, rows] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where, include: { profile: { include: { city: true } }, membership: true }, skip: offset, take: PAGE + 1,
        orderBy: byEnd ? [{ membership: { endsAt: f.premium === 'ended' ? 'desc' : 'asc' } }, { id: 'desc' }] : [{ createdAt: 'desc' }, { id: 'desc' }],
      }),
    ]);
    return {
      total,
      items: rows.slice(0, PAGE).map((u) => ({
        userId: u.id, firstName: u.profile?.firstName ?? null, age: u.profile?.birthDate ? ageFromBirthDate(u.profile.birthDate.toISOString().slice(0, 10)) : null,
        city: u.profile?.city?.name ?? null, status: u.status, liveRestricted: u.liveRestricted, finished: !!u.profile?.completedAt,
        createdAt: u.createdAt.toISOString(), lastActiveAt: u.lastActiveAt?.toISOString() ?? null,
        premium: { state: premiumState(u.membership, now), plan: paidPlan(u.membership, now), endsAt: u.membership?.endsAt.toISOString() ?? null },
      })),
      nextCursor: rows.length > PAGE ? String(offset + PAGE) : null,
    };
  }

  cities() {
    return this.prisma.city.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  async stats(now = new Date()): Promise<AdminStatsDto> {
    const today = new Date(`${istDate(now)}T00:00:00+05:30`);
    const month = new Date(`${istDate(now).slice(0, 7)}-01T00:00:00+05:30`);
    const week = new Date(now.getTime() - 7 * DAY);
    const soon = new Date(now.getTime() + ENDING_DAYS * DAY);
    const here: Prisma.UserWhereInput = { status: { not: 'deleted' } };
    const people = (w: Prisma.UserWhereInput) => this.prisma.user.count({ where: { AND: [here, w] } });
    const live = (mode: 'audio' | 'chat') => this.prisma.liveSession.count({ where: { mode, startedAt: { gte: week } } });
    const members = (where: Prisma.MembershipWhereInput) => this.prisma.membership.count({ where });
    const [total, finished, newToday, newThisWeek, activeToday, activeThisWeek, restricted, banned] = await Promise.all([
      people({}), people({ profile: { completedAt: { not: null } } }), people({ createdAt: { gte: today } }), people({ createdAt: { gte: week } }),
      people({ lastActiveAt: { gte: today } }), people({ lastActiveAt: { gte: week } }), people(LIMITED), people({ status: 'banned' }),
    ]);
    const [matches, audio, chats, active, superPremium, ending, ended, paid] = await Promise.all([
      this.prisma.match.count({ where: { createdAt: { gte: week } } }), live('audio'), live('chat'),
      members({ endsAt: { gt: now } }), members({ superEndsAt: { gt: now } }), members({ endsAt: { gt: now, lte: soon } }), members({ endsAt: { lte: now } }),
      this.prisma.membershipEntry.aggregate({ where: { kind: 'paid', createdAt: { gte: month } }, _sum: { amountPaise: true } }),
    ]);
    return {
      people: { total, finished, newToday, newThisWeek, activeToday, activeThisWeek, restricted, banned },
      week: { matches, audio, chats },
      premium: { active, super: superPremium, ending, ended, rupeesThisMonth: (paid._sum.amountPaise ?? 0) / 100 },
    };
  }

  private async staffNames(ids: (string | null)[]) {
    const rows = await this.prisma.staffAccount.findMany({ where: { id: { in: ids.filter((x): x is string => !!x) } }, select: { id: true, username: true } });
    const map = new Map(rows.map((r) => [r.id, r.username]));
    return (id: string | null) => (id ? (map.get(id) ?? null) : null);
  }

  async photos(): Promise<AdminPage<AdminPhotoRow>> {
    const rows = await this.prisma.profilePhoto.findMany({ where: { state: 'pending', displayKey: { not: null } }, orderBy: { uploadedAt: 'asc' }, take: PAGE });
    const name = await this.names(rows.map((r) => r.userId));
    return {
      items: await Promise.all(rows.map(async (r) => ({ id: r.id, userId: r.userId, firstName: name(r.userId), url: await this.storage.signedGetUrl(r.displayKey!), uploadedAt: r.uploadedAt?.toISOString() ?? null }))),
      nextCursor: null,
    };
  }

  /** No pictures here: a selfie is only shown by opening it, which is recorded. */
  async selfies(): Promise<AdminPage<AdminSelfieRow>> {
    const rows = await this.photoCheck.queue(PAGE);
    const name = await this.names(rows.map((r) => r.userId));
    return { items: rows.map((r) => ({ ...r, firstName: name(r.userId) })), nextCursor: null };
  }

  async appeals(): Promise<AdminPage<AdminAppealRow>> {
    const rows = await this.prisma.appeal.findMany({ where: { status: 'open' }, include: { action: true }, orderBy: { createdAt: 'asc' }, take: PAGE });
    const name = await this.names(rows.map((r) => r.userId));
    return {
      items: rows.map((r) => ({
        id: r.id, userId: r.userId, firstName: name(r.userId), message: r.message, createdAt: r.createdAt.toISOString(),
        action: r.action.action, actionReason: r.action.reason, actionAt: r.action.createdAt.toISOString(),
      })),
      nextCursor: null,
    };
  }

  async grievances(): Promise<AdminPage<AdminGrievanceRow>> {
    const rows = await this.prisma.grievance.findMany({ where: { status: { not: 'resolved' } }, orderBy: { dueAt: 'asc' }, take: PAGE });
    const name = await this.names(rows.map((r) => r.userId));
    return {
      items: rows.map((g) => ({ id: g.id, userId: g.userId, firstName: name(g.userId), category: g.category, message: g.message, dueAt: g.dueAt.toISOString(), createdAt: g.createdAt.toISOString() })),
      nextCursor: null,
    };
  }

  async config(): Promise<AdminConfigRow[]> {
    const rows = new Map((await this.prisma.appConfig.findMany()).map((r) => [r.key, r]));
    return Object.entries(APP_CONFIG_DEFAULTS).map(([key, fallback]) => {
      const row = rows.get(key);
      return { key, value: (row?.value ?? fallback) as boolean | number, updatedAt: row?.updatedAt.toISOString() ?? null };
    });
  }

  async audit(before?: string): Promise<AdminPage<AdminAuditRow>> {
    const where: Prisma.AuditEventWhereInput = { OR: [{ action: { startsWith: 'admin.' } }, { action: { startsWith: 'moderation.' } }] };
    const rows = await this.prisma.auditEvent.findMany({ where: before ? { AND: [where, { id: { lt: BigInt(before) } }] } : where, orderBy: { id: 'desc' }, take: PAGE + 1 });
    const items = rows.slice(0, PAGE);
    const by = await this.staffNames(items.map((r) => r.actorId));
    return {
      items: items.map((r) => ({ id: String(r.id), actor: by(r.actorId), action: r.action, targetType: r.targetType, targetId: r.targetId, meta: r.meta, createdAt: r.createdAt.toISOString() })),
      nextCursor: rows.length > PAGE ? String(items[items.length - 1]!.id) : null,
    };
  }
}

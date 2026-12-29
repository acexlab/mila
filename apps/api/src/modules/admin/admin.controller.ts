import { Body, Controller, Get, HttpCode, Inject, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { StaffAccount } from '@prisma/client';
import type { Request, Response } from 'express';
import {
  adminActionSchema, adminAppealSchema, adminConfigSchema, adminFindSchema, adminGrievanceSchema, adminLoginSchema, adminPhotoSchema, adminPremiumSchema, adminReasonSchema, adminResolveSchema, adminSelfieSchema, adminStaffChangeSchema, adminStaffCreateSchema, adminUsersQuerySchema, APP_CONFIG_DEFAULTS, SELFIE_POSES,
  type AdminActionInput, type AdminLoginDto, type AdminLoginInput, type AdminResolveInput, type AdminSelfieDto, type AdminSelfieInput, type AdminSessionDto, type AdminStaffChangeInput, type AdminStaffCreateInput, type AdminPremiumInput, type AdminUsersQuery, type StaffRole,
} from '@mila/shared';
import { z } from 'zod';
import { AppError, notFound } from '../../common/errors';
import { zbody } from '../../common/zod.pipe';
import { ENV, type Env } from '../../config/env';
import { AppConfigService } from '../../infra/app-config.service';
import { AuditService } from '../../infra/audit.service';
import { PhoneCryptoService } from '../../infra/phone-crypto.service';
import { PrismaService } from '../../infra/prisma.service';
import { AccountService } from '../account/account.service';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { AdminQueries } from './admin-queries.service';
import { ModerationService } from './moderation.service';
import { PremiumService } from './premium.service';
import { AdminOnly, atLeast, ConsoleRequestGuard, CurrentStaff, STAFF_COOKIE, StaffGuard, staffToken, SuperAdminOnly } from './staff.guard';
import { STAFF_SESSION_HOURS, StaffService } from './staff.service';

const id = () => Param('id', new ParseUUIDPipe());
const cursor = z.string().regex(/^\d{1,18}$/).optional().catch(undefined);
const dto = (s: StaffAccount): AdminSessionDto => ({ username: s.username, role: s.role as StaffRole });

@Controller('v1/admin')
@UseGuards(ConsoleRequestGuard)
export class AdminAuthController {
  constructor(private readonly staff: StaffService, @Inject(ENV) private readonly env: Env) {}

  private cookie() {
    const secure = this.env.NODE_ENV === 'staging' || this.env.NODE_ENV === 'production';
    return { httpOnly: true, secure, sameSite: 'strict', path: '/v1/admin' } as const;
  }

  @Post('login')
  @HttpCode(200)
  async login(@Body(zbody(adminLoginSchema)) b: AdminLoginInput, @Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AdminLoginDto> {
    const r = await this.staff.login(b, req.ip);
    if (r.step === 'enroll') return r;
    res.cookie(STAFF_COOKIE, r.token, { ...this.cookie(), maxAge: STAFF_SESSION_HOURS * 3600_000 });
    return { step: 'done', ...dto(r.staff) };
  }

  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    const token = staffToken(req);
    if (token) await this.staff.logout(token);
    res.clearCookie(STAFF_COOKIE, this.cookie());
  }
}

@Controller('v1/admin')
@UseGuards(ConsoleRequestGuard, StaffGuard)
export class AdminController {
  constructor(
    private readonly q: AdminQueries,
    private readonly mod: ModerationService,
    private readonly account: AccountService,
    private readonly audit: AuditService,
    private readonly phones: PhoneCryptoService,
    private readonly prisma: PrismaService,
    private readonly config: AppConfigService,
    private readonly photoCheck: PhotoCheckService,
    private readonly premium: PremiumService,
    private readonly staff: StaffService,
  ) {}

  @Get('session')
  session(@CurrentStaff() s: StaffAccount) {
    return dto(s);
  }
  @Get('overview')
  overview() {
    return this.q.overview();
  }

  @Get('reports')
  reports(@Query('closed') closed?: string, @Query('cursor') c?: string) {
    return this.q.reports(closed === '1', Number(cursor.parse(c) ?? 0));
  }
  @Get('reports/:id')
  async report(@CurrentStaff() s: StaffAccount, @id() reportId: string) {
    const r = await this.q.report(reportId);
    // It can contain private messages, so looking is recorded too.
    await this.audit.record({ actorId: s.id, action: 'admin.report_viewed', targetType: 'report', targetId: reportId });
    return r;
  }
  @Post('reports/:id/resolve')
  @HttpCode(200)
  async resolve(@CurrentStaff() s: StaffAccount, @id() reportId: string, @Body(zbody(adminResolveSchema)) b: AdminResolveInput) {
    await this.mod.resolveReport(s.id, reportId, b);
    return { ok: true };
  }

  @Get('stats')
  @AdminOnly()
  stats() {
    return this.q.stats();
  }
  @Get('cities')
  @AdminOnly()
  cities() {
    return this.q.cities();
  }

  @Get('staff')
  @SuperAdminOnly()
  async staffList(@CurrentStaff() s: StaffAccount) {
    return { items: await this.staff.list(s.id) };
  }
  @Post('staff')
  @SuperAdminOnly()
  invite(@CurrentStaff() s: StaffAccount, @Body(zbody(adminStaffCreateSchema)) b: AdminStaffCreateInput) {
    return this.staff.invite(s, b);
  }
  @Post('staff/:id')
  @HttpCode(200)
  @SuperAdminOnly()
  changeStaff(@CurrentStaff() s: StaffAccount, @id() staffId: string, @Body(zbody(adminStaffChangeSchema)) b: AdminStaffChangeInput) {
    return this.staff.change(s, staffId, b);
  }

  @Get('users')
  @AdminOnly()
  async users(@CurrentStaff() s: StaffAccount, @Query(zbody(adminUsersQuerySchema)) f: AdminUsersQuery) {
    const r = await this.q.users(f);
    // The log can't be cleaned, so it says that a name was searched, not which one.
    const { q, cursor: from, ...filters } = f;
    if (!from) await this.audit.record({ actorId: s.id, action: 'admin.users_listed', meta: { ...(q ? { name: true } : {}), ...filters } });
    return r;
  }
  @Get('users/:id/premium')
  @AdminOnly()
  premiumOf(@id() userId: string) {
    return this.premium.get(userId);
  }
  @Post('users/:id/premium')
  @HttpCode(200)
  @AdminOnly()
  async givePremium(@CurrentStaff() s: StaffAccount, @id() userId: string, @Body(zbody(adminPremiumSchema)) b: AdminPremiumInput) {
    await this.premium.give(s.id, userId, b);
    return { ok: true };
  }
  @Post('users/:id/premium/cancel')
  @HttpCode(200)
  @AdminOnly()
  async cancelPremium(@CurrentStaff() s: StaffAccount, @id() userId: string, @Body(zbody(adminReasonSchema)) b: { reason: string }) {
    await this.premium.cancel(s.id, userId, b.reason);
    return { ok: true };
  }

  @Post('users/find')
  @HttpCode(200)
  @AdminOnly()
  async find(@CurrentStaff() s: StaffAccount, @Body(zbody(adminFindSchema)) b: { phone: string }) {
    const u = await this.prisma.user.findUnique({ where: { phoneHash: this.phones.hash(b.phone) }, select: { id: true } });
    await this.audit.record({ actorId: s.id, action: 'admin.phone_searched', targetType: 'user', targetId: u?.id });
    if (!u) throw notFound('No account has this number');
    return { userId: u.id };
  }
  @Get('users/:id')
  async user(@CurrentStaff() s: StaffAccount, @id() userId: string) {
    const u = await this.q.user(userId);
    await this.audit.record({ actorId: s.id, action: 'admin.user_viewed', targetType: 'user', targetId: userId });
    return u;
  }
  @Post('users/:id/actions')
  @HttpCode(200)
  async act(@CurrentStaff() s: StaffAccount, @id() userId: string, @Body(zbody(adminActionSchema)) b: AdminActionInput) {
    if (b.action === 'unban' && !atLeast(s, 'admin')) throw new AppError('FORBIDDEN', 'Only an admin can do this');
    await this.mod.act(s.id, userId, b);
    return { ok: true };
  }
  @Post('users/:id/phone')
  @HttpCode(200)
  @AdminOnly()
  async phone(@CurrentStaff() s: StaffAccount, @id() userId: string, @Body(zbody(adminReasonSchema)) b: { reason: string }) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { phoneEnc: true } });
    if (!u || u.phoneEnc === 'purged') throw notFound('No phone number is stored');
    await this.audit.record({ actorId: s.id, action: 'admin.phone_viewed', targetType: 'user', targetId: userId, meta: { reason: b.reason } });
    return { phone: this.phones.decrypt(u.phoneEnc) };
  }
  /** For people who ask by email because they no longer have the app. */
  @Post('users/:id/delete')
  @HttpCode(202)
  @AdminOnly()
  async delete(@CurrentStaff() s: StaffAccount, @id() userId: string, @Body(zbody(adminReasonSchema)) b: { reason: string }) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { status: true } });
    if (!u) throw notFound('User not found');
    // Deleting erases the phone number, which would let a banned person come back.
    if (u.status === 'deleted' || u.status === 'banned') throw new AppError('CONFLICT', `This account is ${u.status}`);
    await this.account.delete(userId);
    await this.audit.record({ actorId: s.id, action: 'admin.account_deleted', targetType: 'user', targetId: userId, meta: { reason: b.reason } });
    return { status: 'deleted' };
  }

  @Get('photos')
  photos() {
    return this.q.photos();
  }
  @Post('photos/:id')
  @HttpCode(200)
  async photo(@CurrentStaff() s: StaffAccount, @id() photoId: string, @Body(zbody(adminPhotoSchema)) b: z.infer<typeof adminPhotoSchema>) {
    await this.mod.reviewPhoto(s.id, photoId, b.decision, b.reason);
    return { ok: true };
  }

  @Get('selfies')
  selfies() {
    return this.q.selfies();
  }
  @Get('selfies/:id')
  async selfie(@CurrentStaff() s: StaffAccount, @id() checkId: string): Promise<AdminSelfieDto> {
    const check = await this.photoCheck.open(s.id, checkId); // records the look
    return { ...check, pose: SELFIE_POSES[check.pose] };
  }
  @Post('selfies/:id')
  @HttpCode(200)
  async decideSelfie(@CurrentStaff() s: StaffAccount, @id() checkId: string, @Body(zbody(adminSelfieSchema)) b: AdminSelfieInput) {
    await this.photoCheck.decide(s.id, checkId, b);
    return { ok: true };
  }

  @Get('appeals')
  appeals() {
    return this.q.appeals();
  }
  @Post('appeals/:id')
  @HttpCode(200)
  async appeal(@CurrentStaff() s: StaffAccount, @id() appealId: string, @Body(zbody(adminAppealSchema)) b: z.infer<typeof adminAppealSchema>) {
    await this.mod.decideAppeal(s.id, appealId, b.decision, b.reason);
    return { ok: true };
  }

  @Get('grievances')
  grievances() {
    return this.q.grievances();
  }
  @Post('grievances/:id')
  @HttpCode(200)
  async grievance(@CurrentStaff() s: StaffAccount, @id() grievanceId: string, @Body(zbody(adminGrievanceSchema)) b: { response: string }) {
    await this.mod.answerGrievance(s.id, grievanceId, b.response);
    return { ok: true };
  }

  @Get('config')
  @AdminOnly()
  settings() {
    return this.q.config();
  }
  @Put('config/:key')
  @AdminOnly()
  async set(@CurrentStaff() s: StaffAccount, @Param('key') key: string, @Body(zbody(adminConfigSchema)) b: { value: boolean | number }) {
    if (!Object.hasOwn(APP_CONFIG_DEFAULTS, key)) throw notFound('Setting not found');
    const from = (await this.q.config()).find((c) => c.key === key)!.value;
    if (typeof b.value !== typeof from) throw new AppError('VALIDATION_FAILED', typeof from === 'boolean' ? 'Use on or off' : 'Use a number');
    if (typeof b.value === 'number' && (!Number.isInteger(b.value) || b.value < 0 || b.value > 10_000)) throw new AppError('VALIDATION_FAILED', 'Use a whole number from 0 to 10000');
    await this.prisma.$transaction(async (tx) => {
      await tx.appConfig.upsert({ where: { key }, create: { key, value: b.value, updatedBy: s.id }, update: { value: b.value, updatedBy: s.id } });
      await this.audit.record({ actorId: s.id, action: 'admin.config_changed', targetType: 'config', targetId: key, meta: { key, from, to: b.value } }, tx);
    });
    this.config.invalidate(); // other API processes follow within 5 seconds
    return { ok: true };
  }
  @Get('audit')
  @AdminOnly()
  log(@Query('cursor') c?: string) {
    return this.q.audit(cursor.parse(c));
  }
}

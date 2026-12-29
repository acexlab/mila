import { z } from 'zod';
import { UserRole, type ModAction } from './enums';
import { SELFIE_REJECT_REASONS } from './photo-check';
import { phoneE164 } from './schemas';
import type { PaidPlan } from './plans';

// Requests and answers of the admin console (S04). The API builds every answer explicitly.
const reason = z.string().trim().min(3).max(500);
const days = z.number().int().min(1).max(365).optional();

export const adminLoginSchema = z.object({
  username: z.string().trim().toLowerCase().min(1).max(40),
  password: z.string().min(1).max(200),
  code: z.string().regex(/^\d{6}$/).optional(),
  newPassword: z.string().min(12, 'Use at least 12 characters').max(200).optional(),
});
export const adminActionSchema = z.object({
  action: z.enum(['warn', 'restrict_live', 'restrict_all', 'ban', 'unban', 'clear']),
  reason,
  /** Only for the two restrictions. Without it, the restriction has no end date. */
  days,
});
export const adminResolveSchema = z
  .object({
    /** dismiss changes nothing; clear also lifts the person's restrictions. */
    decision: z.enum(['dismiss', 'clear', 'warn', 'restrict_live', 'restrict_all', 'ban', 'remove_photo']),
    reason,
    days,
    photoId: z.uuid().optional(),
    /** Close the other open reports about this person in the same way. */
    closeOthers: z.boolean().optional(),
  })
  .refine((r) => r.decision !== 'remove_photo' || r.photoId, { message: 'Choose the photo to remove' });
export const adminReasonSchema = z.object({ reason });
export const adminFindSchema = z.object({ phone: phoneE164 });
export const adminPhotoSchema = z
  .object({ decision: z.enum(['approve', 'reject']), reason: reason.optional() })
  .refine((r) => r.decision === 'approve' || r.reason, { message: 'Give a reason' });
export const adminSelfieSchema = z.discriminatedUnion('decision', [
  /** Exactly the photos the reviewer saw. One added in the meantime stays unchecked. */
  z.object({ decision: z.literal('approve'), photoIds: z.array(z.uuid()).min(1).max(20) }),
  z.object({ decision: z.literal('reject'), reason: z.enum(SELFIE_REJECT_REASONS) }),
]);
export const adminAppealSchema = z.object({ decision: z.enum(['upheld', 'overturned']), reason });
export const adminGrievanceSchema = z.object({ response: z.string().trim().min(10).max(2000) });
export const adminConfigSchema = z.object({ value: z.union([z.boolean(), z.number()]) });

const totp = z.string().regex(/^\d{6}$/);
const staffRole = z.enum(UserRole).exclude(['user']);
/** Every change to staff needs a fresh authenticator code, so a stolen or unattended session can't make new admins. */
export const adminStaffCreateSchema = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{2,40}$/, 'Use 2 to 40 letters, digits, dots or dashes'),
  role: staffRole,
  code: totp,
});
export const adminStaffChangeSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('role'), role: staffRole, code: totp }),
  /** New temporary password. Also lets someone back in who was switched off. */
  z.object({ action: z.literal('reset'), code: totp }),
  z.object({ action: z.literal('disable'), code: totp }),
]);
export const ADMIN_USER_FILTERS = ['active', 'unfinished', 'limited', 'banned', 'deleted'] as const;
export const ADMIN_PREMIUM_FILTERS = ['active', 'super', 'ending', 'ended', 'never'] as const;
export const adminUsersQuerySchema = z.object({
  q: z.string().trim().max(20).optional(),
  status: z.enum(ADMIN_USER_FILTERS).optional(),
  premium: z.enum(ADMIN_PREMIUM_FILTERS).optional(),
  city: z.coerce.number().int().positive().max(1_000_000).optional(),
  cursor: z.coerce.number().int().min(0).max(10_000_000).optional(),
});
export const adminPremiumSchema = z.object({
  /** Made by the browser, so a double tap adds the time once. */
  id: z.uuid(),
  plan: z.enum(['premium', 'super_premium']),
  days: z.number().int().min(1).max(366),
  /** Money that already arrived outside the app. Without it, the time is free. */
  paid: z.object({
    rupees: z.number().min(1).max(100_000).refine((r) => Math.abs(r * 100 - Math.round(r * 100)) < 1e-6, 'Use at most two decimals'),
    reference: z.string().trim().min(2).max(80),
  }).optional(),
  reason,
});

export type AdminStaffCreateInput = z.infer<typeof adminStaffCreateSchema>;
export type AdminStaffChangeInput = z.infer<typeof adminStaffChangeSchema>;
export type AdminUsersQuery = z.infer<typeof adminUsersQuerySchema>;
export type AdminPremiumInput = z.infer<typeof adminPremiumSchema>;
export type AdminLoginInput = z.infer<typeof adminLoginSchema>;
export type AdminActionInput = z.infer<typeof adminActionSchema>;
export type AdminResolveInput = z.infer<typeof adminResolveSchema>;
export type AdminSelfieInput = z.infer<typeof adminSelfieSchema>;

export type StaffRole = Exclude<UserRole, 'user'>;
export interface AdminSessionDto {
  username: string;
  role: StaffRole;
}
export type AdminLoginDto = { step: 'enroll'; secret: string; uri: string } | ({ step: 'done' } & AdminSessionDto);
export interface AdminOverviewDto {
  reports: number;
  urgentReports: number;
  photos: number;
  selfies: number;
  appeals: number;
  grievances: number;
  overdueGrievances: number;
}
export interface AdminPage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface AdminReportRow {
  id: string;
  reason: string;
  context: string;
  priority: number;
  status: string;
  createdAt: string;
  reported: { userId: string; firstName: string | null };
  /** Open reports about the same person, this one included. */
  openAbout: number;
}
export interface AdminReportDto extends Omit<AdminReportRow, 'openAbout'> {
  details: string | null;
  reporter: { userId: string; reportsSent: number; dismissed: number };
  evidence: { id: string; kind: string; snapshot: unknown }[];
  user: AdminUserDto;
}
export interface AdminUserDto {
  userId: string;
  firstName: string | null;
  age: number | null;
  city: string | null;
  gender: string | null;
  intent: string | null;
  bio: string | null;
  status: string;
  liveRestricted: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  photos: { id: string; state: string; url: string | null }[];
  prompts: { question: string; answer: string }[];
  reports: { id: string; reason: string; context: string; status: string; createdAt: string }[];
  actions: { id: string; action: ModAction; reason: string | null; by: string | null; expiresAt: string | null; createdAt: string }[];
}
export interface AdminPhotoRow {
  id: string;
  userId: string;
  firstName: string | null;
  url: string | null;
  uploadedAt: string | null;
}
export interface AdminSelfieRow {
  id: string;
  userId: string;
  firstName: string | null;
  submittedAt: string;
}
export interface AdminSelfieDto {
  id: string;
  userId: string;
  /** What we asked them to do. */
  pose: { emoji: string; title: string; how: string };
  submittedAt: string;
  rejectedBefore: number;
  selfieUrl: string;
  photos: { id: string; url: string }[];
}
export interface AdminAppealRow {
  id: string;
  userId: string;
  firstName: string | null;
  message: string;
  action: ModAction;
  actionReason: string | null;
  actionAt: string;
  createdAt: string;
}
export interface AdminGrievanceRow {
  id: string;
  userId: string;
  firstName: string | null;
  category: string;
  message: string;
  dueAt: string;
  createdAt: string;
}
export interface AdminConfigRow {
  key: string;
  value: boolean | number;
  updatedAt: string | null;
}
export interface AdminAuditRow {
  id: string;
  actor: string | null;
  action: string;
  targetType: string | null;
  targetId: string | null;
  meta: unknown;
  createdAt: string;
}
export interface AdminStaffRow {
  id: string;
  username: string;
  role: StaffRole;
  /** invited: has not finished the first sign-in. */
  status: 'active' | 'invited' | 'disabled';
  createdAt: string;
  lastSignInAt: string | null;
  you: boolean;
}
export type PremiumState = 'active' | 'ended' | 'cancelled' | 'never';
export interface AdminUserRow {
  userId: string;
  firstName: string | null;
  age: number | null;
  city: string | null;
  status: string;
  liveRestricted: boolean;
  /** Finished sign-up, so other people can see them. */
  finished: boolean;
  createdAt: string;
  lastActiveAt: string | null;
  /** plan is null when it is over. endsAt is the end of all paid time together. */
  premium: { state: PremiumState; plan: PaidPlan | null; endsAt: string | null };
}
export interface AdminUsersDto extends AdminPage<AdminUserRow> {
  total: number;
}
export interface AdminPremiumDto {
  state: PremiumState;
  plan: PaidPlan | null;
  endsAt: string | null;
  /** While it is on. Premium follows if endsAt is later. */
  superEndsAt: string | null;
  history: { id: string; kind: 'paid' | 'free' | 'cancelled'; plan: PaidPlan | null; days: number | null; rupees: number | null; reference: string | null; note: string; by: string | null; createdAt: string }[];
}
export interface AdminStatsDto {
  people: { total: number; finished: number; newToday: number; newThisWeek: number; activeToday: number; activeThisWeek: number; restricted: number; banned: number };
  /** The last 7 days. */
  week: { matches: number; audio: number; chats: number };
  /** super: how many of the active ones have Super Premium. */
  premium: { active: number; super: number; ending: number; ended: number; rupeesThisMonth: number };
}

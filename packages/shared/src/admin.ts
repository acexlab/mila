import { z } from 'zod';
import type { ModAction, UserRole } from './enums';
import { SELFIE_REJECT_REASONS } from './photo-check';
import { phoneE164 } from './schemas';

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

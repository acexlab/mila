import { z } from 'zod';
import type { Icebreaker } from './match-questions';
import type { PhotoCheckDto } from './photo-check';
import { MAX_SAME_ANSWERS, PUBLIC_QUESTION_IDS, RELIGION_IDS, type Plan, type PlanFilters } from './plans';
import {
  ConsentDoc, Gender, GrievanceCategory, Intent, LiveDecision, LiveMode, MatchSource, Platform, ReportContext, ReportReason,
  SwipeAction,
} from './enums';

// ---------- primitives ----------
/** Indian mobile numbers only for the Kerala launch. */
export const phoneE164 = z
  .string()
  .trim()
  .regex(/^\+91[6-9]\d{9}$/, 'Enter a valid Indian mobile number');
export const uuid = z.string().uuid();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD');

// ---------- auth ----------
export const otpStartSchema = z.object({ phone: phoneE164 });
export const otpVerifySchema = z.object({
  phone: phoneE164,
  code: z.string().regex(/^\d{6}$/),
  deviceId: z.string().min(8).max(128),
  platform: z.enum(Platform),
});
export const firebaseLoginSchema = z.object({
  idToken: z.string().min(20).max(4096),
  deviceId: z.string().min(8).max(128),
  platform: z.enum(Platform),
});
export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(256) });
/** Public by design: Firebase puts these in every web page that uses it. */
export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
  /** Local tests only. */
  emulator?: string;
}
/** How the code reaches the person: from our server, or by SMS that the app asks Firebase to send. */
export type OtpStartResult =
  | { via: 'code'; expiresInSeconds: number; devCode?: string }
  | { via: 'sms'; firebase: FirebaseWebConfig | null };
export type OtpStartInput = z.infer<typeof otpStartSchema>;
export type OtpVerifyInput = z.infer<typeof otpVerifySchema>;
export type FirebaseLoginInput = z.infer<typeof firebaseLoginSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;

export interface TokenPair {
  accessToken: string;
  refreshToken: string;
  accessExpiresAt: string;
  isNewUser: boolean;
}

// ---------- age check ----------
export const ageCheckStartSchema = z.object({ birthDate: isoDate });
export type AgeCheckStartInput = z.infer<typeof ageCheckStartSchema>;

// ---------- profile ----------
export const firstName = z
  .string()
  .trim()
  .min(1)
  .max(20)
  .regex(/^[\p{L}][\p{L} .'-]*$/u, 'Letters only');
export const profilePatchSchema = z
  .object({
    firstName: firstName.optional(),
    gender: z.enum(Gender).optional(),
    intent: z.enum(Intent).optional(),
    cityId: z.number().int().positive().optional(),
    bio: z.string().trim().max(300).nullable().optional(),
  })
  .strict();
export type ProfilePatchInput = z.infer<typeof profilePatchSchema>;

export const promptsPutSchema = z.object({
  prompts: z
    .array(z.object({ promptId: z.number().int().positive(), answer: z.string().trim().min(1).max(150) }))
    .min(1)
    .max(3)
    .refine((a) => new Set(a.map((p) => p.promptId)).size === a.length, 'Each prompt once'),
});
export type PromptsPutInput = z.infer<typeof promptsPutSchema>;

export const interestsPutSchema = z.object({
  interestIds: z
    .array(z.number().int().positive())
    .min(3)
    .max(6)
    .refine((a) => new Set(a).size === a.length, 'No duplicates'),
});
export type InterestsPutInput = z.infer<typeof interestsPutSchema>;

export const preferencesPatchSchema = z
  .object({
    showGenders: z.array(z.enum(Gender)).min(1).optional(),
    ageMin: z.number().int().min(18).max(99).optional(),
    ageMax: z.number().int().min(18).max(99).optional(),
    intents: z.array(z.enum(Intent)).optional(),
    cityIds: z.array(z.number().int().positive()).max(20).optional(),
    interestIds: z.array(z.number().int().positive()).max(10).optional(),
    verifiedOnly: z.boolean().optional(),
    religions: z.array(z.enum(RELIGION_IDS)).max(RELIGION_IDS.length).optional(),
    sameAnswers: z.array(z.enum(PUBLIC_QUESTION_IDS)).max(MAX_SAME_ANSWERS).optional(),
  })
  .strict()
  .refine((p) => p.ageMin === undefined || p.ageMax === undefined || p.ageMin <= p.ageMax, {
    message: 'ageMin must be ≤ ageMax',
  });
export type PreferencesPatchInput = z.infer<typeof preferencesPatchSchema>;

export const consentsPostSchema = z.object({
  consents: z
    .array(z.object({ doc: z.enum(ConsentDoc), version: z.string().min(1).max(20) }))
    .min(1)
    .max(3),
});
export type ConsentsPostInput = z.infer<typeof consentsPostSchema>;

/** Withdrawing either one starts account deletion. */
export const consentWithdrawSchema = z.object({ doc: z.enum(['terms', 'privacy']) });

export const pushTokenSchema = z.object({ token: z.string().min(10).max(4096), platform: z.enum(Platform) });

// ---------- match answers ----------
const answerList = z.array(z.object({ questionId: z.string().min(1).max(40), optionIds: z.array(z.string().min(1).max(40)).min(1).max(3) })).max(40);
/** Replaces all public answers. Ids are checked against the question list by the API. */
export const matchAnswersPutSchema = z.object({ answers: answerList, priorities: z.array(z.string().min(1).max(40)).max(3) }).strict();
export type MatchAnswersPutInput = z.infer<typeof matchAnswersPutSchema>;
/** Needs its own consent; the version is the text the person agreed to. */
export const privateAnswersPutSchema = z.object({ consentVersion: z.string().min(1).max(20), answers: answerList }).strict();
export type PrivateAnswersPutInput = z.infer<typeof privateAnswersPutSchema>;
/** One call gives the consent and the answer. */
export const religionPutSchema = z.object({ consentVersion: z.string().min(1).max(20), religion: z.enum(RELIGION_IDS) }).strict();
export type ReligionPutInput = z.infer<typeof religionPutSchema>;
/** Owner only. */
export interface MatchAnswersDto {
  answers: Record<string, string[]>;
  priorities: string[];
  /** null until the person agrees to the private questions. */
  privateAnswers: Record<string, string[]> | null;
  /** null until they agree and answer. */
  religion: string | null;
}

// ---------- photos ----------
export const photoUploadUrlSchema = z.object({
  contentType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  sizeBytes: z.number().int().positive().max(10 * 1024 * 1024),
  position: z.number().int().min(0).max(5),
});
export type PhotoUploadUrlInput = z.infer<typeof photoUploadUrlSchema>;
export const photoOrderSchema = z.object({
  photoIds: z.array(uuid).min(1).max(6).refine((a) => new Set(a).size === a.length, 'No duplicates'),
});

// ---------- discover ----------
export const swipeSchema = z.object({ targetId: uuid, action: z.enum(SwipeAction) });
export type SwipeInput = z.infer<typeof swipeSchema>;

// ---------- live ----------
export const liveModeParam = z.enum(LiveMode);
export const liveDecisionSchema = z.object({ decision: z.enum(LiveDecision) });
export const liveChatSendSchema = z.object({ clientMsgId: uuid, body: z.string().trim().min(1).max(500) });

// ---------- matches / chat ----------
export const sendMessageSchema = z.object({ clientMsgId: uuid, body: z.string().trim().min(1).max(2000) });
export type SendMessageInput = z.infer<typeof sendMessageSchema>;

// ---------- safety ----------
export const blockSchema = z.object({ userId: uuid });
/**
 * Live partners stay anonymous until a match, so a Live report may omit userId and name the
 * session instead; the server resolves the other participant.
 */
export const reportSchema = z
  .object({
    userId: uuid.optional(),
    context: z.enum(ReportContext),
    contextId: uuid.optional(),
    reason: z.enum(ReportReason),
    details: z.string().trim().max(1000).optional(),
  })
  .refine((r) => r.userId || (r.contextId && (r.context === 'audio' || r.context === 'random_chat')), {
    message: 'userId is required unless reporting a Live session',
  });
export type ReportInput = z.infer<typeof reportSchema>;

export const grievanceSchema = z.object({
  category: z.enum(GrievanceCategory),
  message: z.string().trim().min(10).max(2000),
});
export interface GrievanceDto {
  id: string;
  category: string;
  message: string;
  status: string;
  dueAt: string;
  createdAt: string;
  response: string | null;
}
export const appealSchema = z.object({ message: z.string().trim().min(10).max(2000) });
/** What a person is told about a decision on their account. Never the internal reason or who reported them. */
export interface NoticeDto {
  kind: 'warning' | 'photo' | 'live' | 'all';
  at: string | null;
  /** End of a restriction, or null when it has no end date. */
  until: string | null;
  appeal: 'none' | 'open' | 'upheld' | 'overturned' | 'unavailable';
}

// ---------- response DTOs (shapes only; the API builds them explicitly) ----------
export interface PhotoDto {
  id: string;
  position: number;
  url: string; // short-lived signed URL
  thumbUrl: string;
}
export interface OwnPhotoDto extends PhotoDto {
  state: 'pending' | 'approved' | 'rejected';
}
export interface PromptAnswerDto {
  promptId: number;
  question: string;
  answer: string;
}
export interface InterestDto {
  id: number;
  slug: string;
  label: string;
}
/** What another user may see. Never phone, birth date, exact location or decisions. */
export interface PublicProfileDto {
  userId: string;
  firstName: string;
  age: number;
  city: string;
  intent: (typeof Intent)[number];
  /** Every photo on this profile was compared with a selfie. */
  verified: boolean;
  photos: PhotoDto[];
  prompts: PromptAnswerDto[];
  interests: InterestDto[];
  sharedInterestIds: number[];
  /** What you both answered the same at sign-up, most telling first. Never from the private questions. */
  commonGround: string[];
}
/** Live modes: blurred photo only, no prompts until matched. */
export interface LivePartnerDto {
  firstName: string;
  age: number;
  city: string;
  blurredPhotoUrl: string | null;
  sharedInterests: string[];
  commonGround: string[];
  /** Conversation starters from what you both answered. */
  icebreakers: Icebreaker[];
}
export interface LimitsDto {
  swipes: { used: number; limit: number };
  audio: { used: number; limit: number };
  chats: { used: number; limit: number };
  resetsAt: string;
}
export interface MeDto {
  userId: string;
  phone: string; // owner only
  status: string;
  role: string;
  ageCheck: 'none' | 'pending' | 'passed' | 'failed' | 'manual_review';
  profile: {
    firstName: string | null;
    age: number | null;
    gender: string | null;
    intent: string | null;
    cityId: number | null;
    city: string | null;
    bio: string | null;
    completedAt: string | null;
  };
  photos: OwnPhotoDto[];
  photoCheck: PhotoCheckDto;
  prompts: PromptAnswerDto[];
  interests: InterestDto[];
  /** Filters above the current plan stay saved, but are not used. */
  preferences: ({
    showGenders: string[];
    ageMin: number;
    ageMax: number;
    paused: boolean;
  } & PlanFilters) | null;
  /** endsAt: all paid time together. superEndsAt: when Super Premium turns into Premium, or ends. */
  plan: { current: Plan; endsAt: string | null; superEndsAt: string | null; callsPerDay: Record<Plan, number> };
  consentsCurrent: boolean;
  missing: string[];
  notice: NoticeDto | null;
  limits: LimitsDto;
}
export interface MatchSummaryDto {
  matchId: string;
  source: (typeof MatchSource)[number];
  createdAt: string;
  partner: { userId: string; firstName: string; age: number; photoUrl: string | null };
  lastMessage: { body: string; fromMe: boolean; at: string } | null;
  unread: number;
  commonGround: string[];
  icebreakers: Icebreaker[];
}
export interface MessageDto {
  id: string;
  clientMsgId: string;
  fromMe: boolean;
  body: string;
  status: string;
  createdAt: string;
}
export interface LiveSessionDto {
  sessionId: string;
  mode: (typeof LiveMode)[number];
  state: string;
  endsAt: string | null;
  partner: LivePartnerDto;
  myDecision: string | null;
  matchId: string | null;
  /** Only present once there is a match. */
  revealedPhotoUrl?: string | null;
  endReason: 'completed' | 'ended' | null;
  decisionDeadline: string | null;
  iLiked: boolean;
}

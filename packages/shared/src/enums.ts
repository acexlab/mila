// Enums mirror DATABASE.md §2. Keep the Prisma schema in sync.
export const UserStatus = ['active', 'paused', 'restricted', 'banned', 'deleted'] as const;
export const UserRole = ['user', 'moderator', 'admin', 'super_admin'] as const;
export const Gender = ['man', 'woman', 'non_binary'] as const;
export const Intent = ['long_term', 'figuring_it_out', 'friendship_first'] as const;
export const AgeCheckStatus = ['pending', 'passed', 'failed', 'manual_review'] as const;
export const PhotoState = ['pending', 'approved', 'rejected'] as const;
export const SwipeAction = ['like', 'pass'] as const;
export const LiveMode = ['audio', 'chat'] as const;
export const LiveState = ['matched', 'connecting', 'active', 'ended', 'decided', 'failed'] as const;
export const LiveEndReason = [
  'completed', 'left', 'skipped', 'reported', 'connect_failed', 'timeout', 'moderation', 'kill_switch',
] as const;
export const LiveDecision = ['continue', 'pass'] as const;
export const MatchSource = ['swipe', 'audio', 'chat'] as const;
export const MatchStatus = ['active', 'unmatched', 'blocked'] as const;
export const MessageStatus = ['sent', 'delivered', 'read', 'removed'] as const;
export const ReportContext = ['profile', 'discover', 'audio', 'random_chat', 'match_chat'] as const;
export const ReportReason = ['harassment', 'sexual_content', 'fake_or_scam', 'underage', 'hate', 'other'] as const;
export const ReportStatus = ['open', 'in_review', 'actioned', 'dismissed'] as const;
export const ModAction = ['warn', 'restrict_live', 'restrict_all', 'ban', 'unban', 'remove_photo', 'clear'] as const;
export const GrievanceCategory = ['intimate_image', 'privacy', 'safety', 'account', 'other'] as const;
export const ConsentDoc = ['terms', 'privacy', 'guidelines'] as const;
export const Platform = ['ios', 'android', 'web'] as const;

export type UserStatus = (typeof UserStatus)[number];
export type UserRole = (typeof UserRole)[number];
export type Gender = (typeof Gender)[number];
export type Intent = (typeof Intent)[number];
export type AgeCheckStatus = (typeof AgeCheckStatus)[number];
export type PhotoState = (typeof PhotoState)[number];
export type SwipeAction = (typeof SwipeAction)[number];
export type LiveMode = (typeof LiveMode)[number];
export type LiveState = (typeof LiveState)[number];
export type LiveEndReason = (typeof LiveEndReason)[number];
export type LiveDecision = (typeof LiveDecision)[number];
export type MatchSource = (typeof MatchSource)[number];
export type MatchStatus = (typeof MatchStatus)[number];
export type MessageStatus = (typeof MessageStatus)[number];
export type ReportContext = (typeof ReportContext)[number];
export type ReportReason = (typeof ReportReason)[number];
export type ReportStatus = (typeof ReportStatus)[number];
export type ModAction = (typeof ModAction)[number];
export type ConsentDoc = (typeof ConsentDoc)[number];
export type Platform = (typeof Platform)[number];

export const IntentLabel: Record<Intent, string> = {
  long_term: 'Long-term',
  figuring_it_out: 'Figuring it out',
  friendship_first: 'Friendship first',
};
export const GenderLabel: Record<Gender, string> = { man: 'Man', woman: 'Woman', non_binary: 'Non-binary' };
export const ReportReasonLabel: Record<ReportReason, string> = {
  harassment: 'Harassment or hate',
  sexual_content: 'Sexual content',
  fake_or_scam: 'Fake profile or scam',
  underage: 'Seems under 18',
  hate: 'Hate speech',
  other: 'Something else',
};

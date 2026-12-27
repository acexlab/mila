import { z } from 'zod';

/**
 * Photo check: a selfie in a pose the server picks at random, compared with the profile photos by a
 * person on MILA's staff. An old or stolen picture will not show the right pose.
 */
export const SELFIE_POSES = {
  two_fingers: { emoji: '✌️', title: 'Two fingers up', how: 'Hold up two fingers next to your face.' },
  thumb_up: { emoji: '👍', title: 'Thumb up', how: 'Hold a thumb up next to your chin.' },
  open_palm: { emoji: '✋', title: 'Open palm', how: 'Hold one open palm next to your face.' },
  one_finger: { emoji: '☝️', title: 'One finger up', how: 'Point one finger up next to your face.' },
  fist: { emoji: '✊', title: 'Closed fist', how: 'Hold a closed fist next to your chin.' },
  ok_sign: { emoji: '👌', title: 'OK sign', how: 'Make an OK sign next to your face.' },
  hand_on_head: { emoji: '🙆', title: 'Hand on head', how: 'Put one hand flat on top of your head.' },
  touch_ear: { emoji: '👂', title: 'Touch your ear', how: 'Touch one ear with your hand.' },
} as const;
export type SelfiePose = keyof typeof SELFIE_POSES;
export const SELFIE_POSE_IDS = Object.keys(SELFIE_POSES) as [SelfiePose, ...SelfiePose[]];

export const SELFIE_REJECT_REASONS = ['pose', 'unclear', 'not_same_person'] as const;
export type SelfieRejectReason = (typeof SELFIE_REJECT_REASONS)[number];

/** Changes when the consent text in the app changes. */
export const PHOTO_CHECK_CONSENT_VERSION = '2026-12-27';
/** Time to take the selfie after the pose is shown. */
export const SELFIE_TTL_SECONDS = 10 * 60;

export const photoCheckStartSchema = z.object({ consentVersion: z.literal(PHOTO_CHECK_CONSENT_VERSION) }).strict();

export const PhotoCheckStatus = ['none', 'in_review', 'verified', 'photos_changed', 'rejected', 'expired'] as const;
/** Owner only. Everyone else sees just `verified` on the card. */
export interface PhotoCheckDto {
  /** False until staff can review selfies (app_config photo_check_enabled). */
  enabled: boolean;
  status: (typeof PhotoCheckStatus)[number];
  /** Only with `rejected`. */
  reason: SelfieRejectReason | null;
}
export interface PhotoCheckStartDto {
  pose: SelfiePose;
  uploadUrl: string;
  headers: Record<string, string>;
  expiresAt: string;
}

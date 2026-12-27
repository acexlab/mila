export const IST_TIMEZONE = 'Asia/Kolkata';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const MIN_APPROVED_PHOTOS = 2;
export const MIN_INTERESTS = 3;
export const MAX_INTERESTS = 6;
export const UNDO_WINDOW_SECONDS = 30;
export const LEGAL_VERSIONS = { terms: '2026-12-01', privacy: '2026-12-01', guidelines: '2026-12-01' } as const;
export const APP_CONFIG_DEFAULTS = {
  swipes_per_day: 20,
  audio_per_day: 5,
  chat_per_day: 10,
  audio_seconds: 60,
  chat_seconds: 300,
  decision_window_seconds: 120,
  live_audio_enabled: true,
  live_chat_enabled: true,
  discover_enabled: true,
  login_enabled: true,
  /** Off until staff can review selfies, so no face photo is collected that nobody looks at. */
  photo_check_enabled: false,
} as const;
export type AppConfigKey = keyof typeof APP_CONFIG_DEFAULTS;

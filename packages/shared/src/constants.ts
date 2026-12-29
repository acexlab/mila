export const IST_TIMEZONE = 'Asia/Kolkata';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const OTP_TTL_SECONDS = 10 * 60;
export const OTP_MAX_ATTEMPTS = 5;
export const MIN_APPROVED_PHOTOS = 2;
export const MIN_INTERESTS = 3;
export const MAX_INTERESTS = 6;
/** IT Rules 2021, as amended in February 2026. */
export const GRIEVANCE_DAYS = 7;
export const INTIMATE_IMAGE_HOURS = 2;
export const UNDO_WINDOW_SECONDS = 30;
export const APP_CONFIG_DEFAULTS = {
  swipes_per_day: 20,
  /** Free, then the two paid plans. */
  audio_per_day: 2,
  audio_per_day_premium: 10,
  audio_per_day_super: 30,
  chat_per_day: 10,
  audio_seconds: 60,
  chat_seconds: 300,
  decision_window_seconds: 120,
  live_audio_enabled: true,
  live_chat_enabled: true,
  discover_enabled: true,
  login_enabled: true,
  /** Every SMS costs money. Test numbers don't count. */
  sms_per_day: 100,
  /** Off until staff can review selfies, so no face photo is collected that nobody looks at. */
  photo_check_enabled: false,
} as const;
export type AppConfigKey = keyof typeof APP_CONFIG_DEFAULTS;

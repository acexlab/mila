import { LEGAL_DOCS, type FirebaseWebConfig, type LegalContact } from '@mila/shared';
import { z } from 'zod';

const bool = z
  .string()
  .optional()
  .transform((v) => v === 'true' || v === '1');
const csv = z
  .string()
  .optional()
  .transform((v) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []));
const key32 = z
  .string()
  .refine((v) => Buffer.from(v, 'base64').length === 32, 'must be 32 bytes, base64 encoded');

/** An empty value in .env means "not set". */
const optionalText = z.string().optional().transform((v) => v?.trim() || undefined);

/** Accepts the block as copied from the Firebase console, comments and all, or as JSON. */
function webConfig(text: string | undefined, ctx: z.RefinementCtx): FirebaseWebConfig | undefined {
  if (!text) return undefined;
  if (/PRIVATE KEY|private_key/.test(text)) {
    ctx.addIssue({ code: 'custom', message: 'this holds a private key. Delete that key in the Google console, and paste the firebaseConfig block of the web app instead' });
    return z.NEVER;
  }
  const pick = (name: string) => new RegExp(`${name}["']?\\s*:\\s*["'“”‘’]([^"'“”‘’\\s]+)["'“”‘’]`).exec(text)?.[1];
  const [apiKey, authDomain, projectId, appId] = ['apiKey', 'authDomain', 'projectId', 'appId'].map(pick);
  if (!apiKey || !authDomain || !projectId || !appId) {
    ctx.addIssue({ code: 'custom', message: 'paste the whole firebaseConfig block from the Firebase console' });
    return z.NEVER;
  }
  return { apiKey, authDomain, projectId, appId };
}

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'staging', 'production']).default('development'),
    PORT: z.coerce.number().int().default(3000),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
    DATABASE_URL: z.string().url(),
    REDIS_URL: z.string().url(),
    CORS_ORIGINS: csv,
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_ISSUER: z.string().default('mila-api'),
    JWT_AUDIENCE: z.string().default('mila-app'),
    OTP_PEPPER: z.string().min(32),
    DEV_OTP_ECHO: bool,
    /** Staging only: the one sign-in code testers share. No SMS is sent. Holds fake people only, never real users. */
    TEST_LOGIN_CODE: z.string().regex(/^\d{6}$/, 'must be 6 digits').optional(),
    /** Test servers only: selfie checks approve themselves after a few seconds. The badge then proves nothing. */
    TEST_SELFIE_REVIEW: bool,
    PHONE_HASH_KEY: key32,
    /** "1:<base64>,2:<base64>" — every version that may still be decrypted. */
    PHONE_ENC_KEYS: z.string().transform((v, ctx) => {
      const map = new Map<number, Buffer>();
      for (const part of v.split(',')) {
        const [ver, k] = part.split(':');
        const buf = Buffer.from(k ?? '', 'base64');
        if (!ver || !/^\d+$/.test(ver) || buf.length !== 32) {
          ctx.addIssue({ code: 'custom', message: 'PHONE_ENC_KEYS must be "version:base64key" pairs of 32-byte keys' });
          return z.NEVER;
        }
        map.set(Number(ver), buf);
      }
      return map;
    }),
    PHONE_ENC_ACTIVE_VERSION: z.coerce.number().int().positive(),
    AUTH_PROVIDERS: csv.pipe(z.array(z.enum(['otp', 'firebase'])).min(1)),
    FIREBASE_PROJECT_ID: optionalText,
    /** The firebaseConfig block from the Firebase console, for SMS sign-in in the browser. */
    FIREBASE_WEB_CONFIG: optionalText.transform(webConfig),
    /** Local tests only: the emulator accepts forged sign-ins. */
    FIREBASE_AUTH_EMULATOR_HOST: optionalText,
    APP_CHECK_ENFORCE: bool,
    STORAGE_DRIVER: z.enum(['s3', 'local']).default('s3'),
    LOCAL_STORAGE_DIR: z.string().default('./.storage'),
    PUBLIC_API_URL: z.string().url().optional(),
    S3_ENDPOINT: z.string().url().optional(),
    S3_PUBLIC_ENDPOINT: z.string().url().optional(),
    S3_REGION: z.string().default('us-east-1'),
    S3_BUCKET: z.string().default('mila-media'),
    S3_ACCESS_KEY: z.string().optional(),
    S3_SECRET_KEY: z.string().optional(),
    S3_FORCE_PATH_STYLE: bool,
    MEDIA_SIGNING_SECRET: z.string().min(32).optional(),
    LIVEKIT_URL: z.string().default('ws://localhost:7880'),
    /** Address phones use (wss://…) when the API reaches LiveKit on a private one. */
    LIVEKIT_PUBLIC_URL: z.string().optional(),
    LIVEKIT_API_KEY: z.string().default('devkey'),
    LIVEKIT_API_SECRET: z.string().default('secret'),
    RUN_WORKERS_IN_API: bool,
    /** Folder with the built admin console (apps/admin/dist). Not served when empty. */
    ADMIN_DIR: optionalText,
    /** Shown in the legal texts, in the app and on the public pages. Required in production. */
    OPERATOR_NAME: optionalText,
    GRIEVANCE_OFFICER_NAME: optionalText,
    GRIEVANCE_EMAIL: optionalText.pipe(z.string().email().optional()),
  })
  .transform((e) => ({ ...e, FIREBASE_PROJECT_ID: e.FIREBASE_PROJECT_ID ?? e.FIREBASE_WEB_CONFIG?.projectId }))
  .superRefine((e, ctx) => {
    if (!e.PHONE_ENC_KEYS.has(e.PHONE_ENC_ACTIVE_VERSION)) {
      ctx.addIssue({ code: 'custom', message: 'PHONE_ENC_ACTIVE_VERSION has no key in PHONE_ENC_KEYS' });
    }
    if (e.NODE_ENV === 'staging') {
      if (e.AUTH_PROVIDERS.includes('otp') && !e.TEST_LOGIN_CODE) {
        ctx.addIssue({ code: 'custom', message: 'TEST_LOGIN_CODE is required for otp login on staging' });
      }
      if (e.DEV_OTP_ECHO) ctx.addIssue({ code: 'custom', message: 'DEV_OTP_ECHO is not allowed on staging' });
    } else if (e.TEST_LOGIN_CODE) {
      ctx.addIssue({ code: 'custom', message: 'TEST_LOGIN_CODE is for staging only' });
    }
    if (e.NODE_ENV === 'staging' || e.NODE_ENV === 'production') {
      if (e.FIREBASE_AUTH_EMULATOR_HOST) ctx.addIssue({ code: 'custom', message: 'FIREBASE_AUTH_EMULATOR_HOST is not allowed online' });
      if (e.LIVEKIT_API_SECRET.length < 32) ctx.addIssue({ code: 'custom', message: 'LIVEKIT_API_SECRET must be at least 32 characters' });
    }
    if (e.NODE_ENV === 'production') {
      if (e.AUTH_PROVIDERS.includes('otp')) {
        ctx.addIssue({ code: 'custom', message: 'The console OTP provider is not allowed in production' });
      }
      if (e.DEV_OTP_ECHO) ctx.addIssue({ code: 'custom', message: 'DEV_OTP_ECHO is not allowed in production' });
      if (e.TEST_SELFIE_REVIEW) ctx.addIssue({ code: 'custom', message: 'TEST_SELFIE_REVIEW is not allowed in production' });
      if (e.STORAGE_DRIVER === 'local') ctx.addIssue({ code: 'custom', message: 'local storage is dev only' });
      if (!e.APP_CHECK_ENFORCE) ctx.addIssue({ code: 'custom', message: 'APP_CHECK_ENFORCE must be true in production' });
    }
    if (e.AUTH_PROVIDERS.includes('firebase') && !e.FIREBASE_PROJECT_ID) {
      ctx.addIssue({ code: 'custom', message: 'FIREBASE_PROJECT_ID is required when firebase login is on' });
    }
    if (e.STORAGE_DRIVER === 'local' && !e.MEDIA_SIGNING_SECRET) {
      ctx.addIssue({ code: 'custom', message: 'MEDIA_SIGNING_SECRET is required for local storage' });
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Fail fast with a readable list of what is wrong. Values are never printed. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const r = envSchema.safeParse(source);
  if (!r.success) {
    const lines = r.error.issues.map((i) => ` - ${i.path.join('.') || 'env'}: ${i.message}`);
    throw new Error(`Invalid environment:\n${lines.join('\n')}`);
  }
  return r.data;
}

export const ENV = Symbol('ENV');

/** The grievance officer's contact, or null until all three settings exist. */
export function legalContact(env: Env): LegalContact | null {
  const { OPERATOR_NAME: operator, GRIEVANCE_OFFICER_NAME: officer, GRIEVANCE_EMAIL: email } = env;
  return operator && officer && email ? { operator, officer, email } : null;
}

/** Real people may only join once a lawyer has approved the texts and complaints reach a named person. */
export function assertLegalReady(env: Env, docs: Record<string, { draft: boolean }> = LEGAL_DOCS) {
  if (env.NODE_ENV !== 'production') return;
  if (!legalContact(env)) throw new Error('Set OPERATOR_NAME, GRIEVANCE_OFFICER_NAME and GRIEVANCE_EMAIL before running in production');
  const drafts = Object.keys(docs).filter((d) => docs[d]!.draft);
  if (drafts.length) throw new Error(`Legal texts are still drafts: ${drafts.join(', ')} (docs/legal/README.md)`);
}

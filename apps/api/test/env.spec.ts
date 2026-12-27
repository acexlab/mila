import { loadEnv } from '../src/config/env';

const key = Buffer.alloc(32, 7).toString('base64');
const base = {
  DATABASE_URL: 'postgresql://u:p@db:5432/mila', REDIS_URL: 'redis://redis:6379', JWT_ACCESS_SECRET: 'x'.repeat(40), OTP_PEPPER: 'y'.repeat(40),
  PHONE_HASH_KEY: key, PHONE_ENC_KEYS: `1:${key}`, PHONE_ENC_ACTIVE_VERSION: '1', AUTH_PROVIDERS: 'otp', LIVEKIT_API_SECRET: 'z'.repeat(40),
};

describe('environment rules', () => {
  it('staging needs a shared test code and never echoes codes', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'staging' })).toThrow(/TEST_LOGIN_CODE is required/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'staging', TEST_LOGIN_CODE: '482913', DEV_OTP_ECHO: 'true' })).toThrow(/DEV_OTP_ECHO/);
    expect(loadEnv({ ...base, NODE_ENV: 'staging', TEST_LOGIN_CODE: '482913' }).TEST_LOGIN_CODE).toBe('482913');
  });
  it('the test code cannot exist outside staging', () => {
    for (const NODE_ENV of ['development', 'production']) expect(() => loadEnv({ ...base, NODE_ENV, TEST_LOGIN_CODE: '482913' })).toThrow(/staging only/);
  });
  it('production refuses otp login and weak LiveKit secrets', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', LIVEKIT_API_SECRET: 'secret' })).toThrow(/OTP provider is not allowed/);
    expect(() => loadEnv({ ...base, NODE_ENV: 'staging', TEST_LOGIN_CODE: '482913', LIVEKIT_API_SECRET: 'secret' })).toThrow(/LIVEKIT_API_SECRET/);
  });
  it('production refuses selfie checks that approve themselves', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', TEST_SELFIE_REVIEW: 'true' })).toThrow(/TEST_SELFIE_REVIEW/);
    expect(loadEnv(base).TEST_SELFIE_REVIEW).toBe(false);
  });
});

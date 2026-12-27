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

  it('reads the block that the Firebase console shows, however it was pasted', () => {
    const pasted = `// Import the functions you need
const firebaseConfig = {
  apiKey: “AIzaSyA-1_b”,
  authDomain: "mila-1.firebaseapp.com",
  projectId: 'mila-1',
  storageBucket: "mila-1.firebasestorage.app",
  messagingSenderId: "123",
  appId: "1:123:web:abc"
};`;
    const want = { apiKey: 'AIzaSyA-1_b', authDomain: 'mila-1.firebaseapp.com', projectId: 'mila-1', appId: '1:123:web:abc' };
    const env = loadEnv({ ...base, NODE_ENV: 'staging', TEST_LOGIN_CODE: '482913', AUTH_PROVIDERS: 'otp,firebase', FIREBASE_WEB_CONFIG: pasted });
    expect(env.FIREBASE_WEB_CONFIG).toEqual(want);
    expect(env.FIREBASE_PROJECT_ID).toBe('mila-1');
    expect(loadEnv({ ...base, FIREBASE_WEB_CONFIG: JSON.stringify(want) }).FIREBASE_WEB_CONFIG).toEqual(want);
    expect(() => loadEnv({ ...base, FIREBASE_WEB_CONFIG: 'apiKey: "x"' })).toThrow(/whole firebaseConfig block/);
    expect(() => loadEnv({ ...base, FIREBASE_WEB_CONFIG: `${pasted}\n"private_key": "-----BEGIN PRIVATE KEY-----"` })).toThrow(/private key/);
  });
  it('the Firebase emulator, which accepts forged sign-ins, cannot run online', () => {
    const on = { ...base, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099', TEST_LOGIN_CODE: '482913' };
    expect(() => loadEnv({ ...on, NODE_ENV: 'staging' })).toThrow(/EMULATOR/);
    expect(() => loadEnv({ ...base, FIREBASE_AUTH_EMULATOR_HOST: 'localhost:9099', NODE_ENV: 'production' })).toThrow(/EMULATOR/);
  });
  it('production refuses selfie checks that approve themselves', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production', TEST_SELFIE_REVIEW: 'true' })).toThrow(/TEST_SELFIE_REVIEW/);
    expect(loadEnv(base).TEST_SELFIE_REVIEW).toBe(false);
  });
});

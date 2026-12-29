import { base32, totpCode, matchTotpStep } from '../src/modules/admin/totp';

describe('authenticator codes', () => {
  const secret = base32(Buffer.from('12345678901234567890'));
  it('matches the RFC 6238 test values', () => {
    expect(secret).toBe('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
    expect(totpCode(secret, 59_000)).toBe('287082');
    expect(totpCode(secret, 1111111109_000)).toBe('081804');
    expect(totpCode(secret, 20000000000_000)).toBe('353130');
  });
  it('allows one step of clock drift and no more', () => {
    const now = 1111111109_000;
    for (const d of [-1, 0, 1]) expect(matchTotpStep(secret, totpCode(secret, now + d * 30_000), now)).toBe(Math.floor(now / 30_000) + d);
    expect(matchTotpStep(secret, totpCode(secret, now + 60_000), now)).toBeNull();
  });
});

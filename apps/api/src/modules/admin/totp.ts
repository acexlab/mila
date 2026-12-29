import { createHmac, timingSafeEqual } from 'node:crypto';

// RFC 6238 with the settings every authenticator app supports: SHA-1, 6 digits, 30 seconds.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_MS = 30_000;

export function base32(buf: Buffer): string {
  let bits = '';
  for (const b of buf) bits += b.toString(2).padStart(8, '0');
  return (bits.match(/.{1,5}/g) ?? []).map((x) => ALPHABET[parseInt(x.padEnd(5, '0'), 2)]).join('');
}
function fromBase32(s: string): Buffer {
  const bits = [...s].map((c) => ALPHABET.indexOf(c).toString(2).padStart(5, '0')).join('');
  return Buffer.from((bits.match(/.{8}/g) ?? []).map((x) => parseInt(x, 2)));
}
function codeForStep(secret: string, step: number): string {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', fromBase32(secret)).update(msg).digest();
  const at = h[h.length - 1]! & 0xf;
  return String((h.readUInt32BE(at) & 0x7fffffff) % 1_000_000).padStart(6, '0');
}
export const totpCode = (secret: string, now = Date.now()) => codeForStep(secret, Math.floor(now / STEP_MS));

/** The time step this code belongs to (now, or one step either side), or null. */
export function matchTotpStep(secret: string, code: string, now = Date.now()): number | null {
  const current = Math.floor(now / STEP_MS);
  for (const step of [current, current - 1, current + 1]) {
    const expected = Buffer.from(codeForStep(secret, step));
    const actual = Buffer.from(code);
    if (expected.length === actual.length && timingSafeEqual(expected, actual)) return step;
  }
  return null;
}

import { Inject, Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';
import { ENV, type Env } from '../config/env';

/**
 * P01: phone numbers are never stored in plaintext.
 * - phone_hash = HMAC-SHA256(PHONE_HASH_KEY, e164) for lookups (unique).
 * - phone_enc  = AES-256-GCM with a versioned key, decrypted only for the owner and admins.
 */
@Injectable()
export class PhoneCryptoService {
  constructor(@Inject(ENV) private readonly env: Env) {}

  hash(e164: string): string {
    return createHmac('sha256', Buffer.from(this.env.PHONE_HASH_KEY, 'base64')).update(e164).digest('hex');
  }

  encrypt(e164: string) {
    return this.seal(e164, 'phone');
  }
  decrypt(enc: string): string {
    return this.open(enc, 'phone');
  }

  /** `purpose` is bound to the ciphertext, so a value sealed for one use can't be opened for another. */
  seal(text: string, purpose: 'phone' | 'totp'): { enc: string; version: number } {
    const version = this.env.PHONE_ENC_ACTIVE_VERSION;
    const key = this.env.PHONE_ENC_KEYS.get(version)!;
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', key, iv);
    c.setAAD(Buffer.from(`${purpose}:v${version}`));
    const data = Buffer.concat([c.update(text, 'utf8'), c.final()]);
    const tag = c.getAuthTag();
    return { enc: `v${version}:${iv.toString('base64url')}:${tag.toString('base64url')}:${data.toString('base64url')}`, version };
  }

  open(enc: string, purpose: 'phone' | 'totp'): string {
    const [v, iv, tag, data] = enc.split(':');
    const version = Number(v?.slice(1));
    const key = this.env.PHONE_ENC_KEYS.get(version);
    if (!key || !iv || !tag || !data) throw new Error('phone key unavailable');
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
    d.setAAD(Buffer.from(`${purpose}:v${version}`));
    d.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([d.update(Buffer.from(data, 'base64url')), d.final()]).toString('utf8');
  }

  /** "+91 98•••••345" for the owner's settings screen. */
  static mask(e164: string): string {
    return `${e164.slice(0, 3)} ${e164.slice(3, 5)}•••••${e164.slice(-3)}`;
  }
}

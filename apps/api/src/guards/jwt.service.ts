import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { ACCESS_TOKEN_TTL_SECONDS } from '@mila/shared';
import { ENV, type Env } from '../config/env';

export interface AccessClaims {
  sub: string;
  sid: string; // session family id
  role: string;
}

const b64 = (b: Buffer | string) => Buffer.from(b).toString('base64url');
const HEADER = b64(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));

/**
 * HS256 access tokens with iss/aud/exp/sid. Small and dependency-free so the algorithm can't be
 * switched by the token ("alg" is never read from the token). Never logged.
 */
@Injectable()
export class JwtService {
  private readonly key: Buffer;
  constructor(@Inject(ENV) private readonly env: Env) {
    this.key = Buffer.from(env.JWT_ACCESS_SECRET, 'utf8');
  }

  private mac(data: string) {
    return createHmac('sha256', this.key).update(data).digest();
  }

  async sign(c: AccessClaims): Promise<{ token: string; expiresAt: Date }> {
    const now = Math.floor(Date.now() / 1000);
    const exp = now + ACCESS_TOKEN_TTL_SECONDS;
    const body = b64(JSON.stringify({ sub: c.sub, sid: c.sid, role: c.role, iss: this.env.JWT_ISSUER, aud: this.env.JWT_AUDIENCE, iat: now, exp }));
    const data = `${HEADER}.${body}`;
    return { token: `${data}.${b64(this.mac(data))}`, expiresAt: new Date(exp * 1000) };
  }

  async verify(token: string): Promise<AccessClaims | null> {
    const parts = token.split('.');
    if (parts.length !== 3 || parts[0] !== HEADER) return null;
    const sig = Buffer.from(parts[2]!, 'base64url');
    const expected = this.mac(`${parts[0]}.${parts[1]}`);
    if (sig.length !== expected.length || !timingSafeEqual(sig, expected)) return null;
    try {
      const p = JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as Record<string, unknown>;
      if (p.iss !== this.env.JWT_ISSUER || p.aud !== this.env.JWT_AUDIENCE) return null;
      if (typeof p.exp !== 'number' || p.exp <= Math.floor(Date.now() / 1000)) return null;
      if (typeof p.sub !== 'string' || typeof p.sid !== 'string') return null;
      return { sub: p.sub, sid: p.sid, role: String(p.role ?? 'user') };
    } catch {
      return null;
    }
  }
}

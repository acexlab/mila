import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../../config/env';

export const FIREBASE_VERIFIER = Symbol('FIREBASE_VERIFIER');
export type FirebaseVerifyResult =
  | { ok: true; phoneE164: string; uid: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'revoked' | 'no_phone' | 'wrong_provider' | 'wrong_project' };

export interface FirebaseTokenVerifier {
  verify(idToken: string): Promise<FirebaseVerifyResult>;
}

@Injectable()
export class AdminFirebaseTokenVerifier implements FirebaseTokenVerifier {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async verify(idToken: string): Promise<FirebaseVerifyResult> {
    const { getAuth } = await import('firebase-admin/auth');
    const { getFirebaseApp } = await import('./firebase-app');
    try {
      const t = await getAuth(getFirebaseApp()).verifyIdToken(idToken, true);
      if (t.aud !== this.env.FIREBASE_PROJECT_ID) return { ok: false, reason: 'wrong_project' };
      if (t.firebase?.sign_in_provider !== 'phone') return { ok: false, reason: 'wrong_provider' };
      if (!t.phone_number) return { ok: false, reason: 'no_phone' };
      return { ok: true, phoneE164: t.phone_number, uid: t.uid };
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code.includes('revoked')) return { ok: false, reason: 'revoked' };
      if (code.includes('expired')) return { ok: false, reason: 'expired' };
      return { ok: false, reason: 'invalid' };
    }
  }
}

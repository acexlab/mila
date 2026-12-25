import { Inject, Injectable } from '@nestjs/common';
import { ENV, type Env } from '../../config/env';

export const FIREBASE_VERIFIER = Symbol('FIREBASE_VERIFIER');
export type FirebaseVerifyResult =
  | { ok: true; phoneE164: string; uid: string }
  | { ok: false; reason: 'invalid' | 'expired' | 'revoked' | 'no_phone' | 'wrong_provider' | 'wrong_project' };

export interface FirebaseTokenVerifier {
  verify(idToken: string): Promise<FirebaseVerifyResult>;
}

interface PhoneToken {
  aud: string;
  uid: string;
  auth_time: number;
  phone_number?: string;
  firebase?: { sign_in_provider?: string };
}
const FRESH_SECONDS = 600;

/** The app trades its proof right after the code was typed, so an older one was copied from somewhere. */
export function checkPhoneToken(t: PhoneToken, projectId: string | undefined, now: number): FirebaseVerifyResult {
  if (!projectId || t.aud !== projectId) return { ok: false, reason: 'wrong_project' };
  if (t.firebase?.sign_in_provider !== 'phone') return { ok: false, reason: 'wrong_provider' };
  if (!t.phone_number) return { ok: false, reason: 'no_phone' };
  if (now - t.auth_time > FRESH_SECONDS) return { ok: false, reason: 'expired' };
  return { ok: true, phoneE164: t.phone_number, uid: t.uid };
}

@Injectable()
export class AdminFirebaseTokenVerifier implements FirebaseTokenVerifier {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async verify(idToken: string): Promise<FirebaseVerifyResult> {
    const { getAuth } = await import('firebase-admin/auth');
    const { getFirebaseApp } = await import('./firebase-app');
    try {
      // Only the signature is checked, against Google's public keys, so SMS sign-in needs no private key on the server.
      // A "was it revoked" call would need one, and says little about a sign-in that is minutes old at most.
      return checkPhoneToken(await getAuth(getFirebaseApp()).verifyIdToken(idToken), this.env.FIREBASE_PROJECT_ID, Date.now() / 1000);
    } catch (e) {
      const code = (e as { code?: string }).code ?? '';
      if (code.includes('expired')) return { ok: false, reason: 'expired' };
      return { ok: false, reason: 'invalid' };
    }
  }
}

import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { notEligible } from '../common/errors';
import type { AuthedRequest } from '../common/current-user';
import { ENV, type Env } from '../config/env';

export const APP_CHECK_VERIFIER = Symbol('APP_CHECK_VERIFIER');
export interface AppCheckVerifier {
  verify(token: string): Promise<boolean>;
}

/** Real verifier: firebase-admin App Check. Loaded lazily so dev needs no Firebase project. */
export class FirebaseAppCheckVerifier implements AppCheckVerifier {
  async verify(token: string): Promise<boolean> {
    try {
      const { getFirebaseApp } = await import('../modules/auth/firebase-app');
      const { getAppCheck } = await import('firebase-admin/app-check');
      await getAppCheck(getFirebaseApp()).verifyToken(token);
      return true;
    } catch {
      return false;
    }
  }
}

/** P02: X-Firebase-AppCheck on auth endpoints, Live join and swipe when APP_CHECK_ENFORCE=true. */
@Injectable()
export class AppCheckGuard implements CanActivate {
  constructor(@Inject(ENV) private readonly env: Env, @Inject(APP_CHECK_VERIFIER) private readonly verifier: AppCheckVerifier) {}
  async canActivate(ctx: ExecutionContext) {
    if (!this.env.APP_CHECK_ENFORCE) return true;
    const h = ctx.switchToHttp().getRequest<AuthedRequest>().headers['x-firebase-appcheck'];
    const token = typeof h === 'string' ? h : null;
    if (!token || !(await this.verifier.verify(token))) throw notEligible('APP_CHECK_FAILED', 'Please update the app and try again');
    return true;
  }
}

import { Inject, Injectable, Logger } from '@nestjs/common';
import { ENV, type Env } from '../config/env';
import { PrismaService } from './prisma.service';

export const PUSH_SENDER = Symbol('PUSH_SENDER');
export interface PushNote {
  title: string;
  body: string;
  /** Tells the app which tab to open. Never an id, name or message. */
  kind: string;
}
export interface PushSender {
  /** Returns the tokens that no longer exist, so they can be deleted. */
  send(tokens: string[], note: PushNote): Promise<string[]>;
}

/** Firebase Cloud Messaging. Off until FIREBASE_PROJECT_ID is set. */
@Injectable()
export class FcmPushSender implements PushSender {
  constructor(@Inject(ENV) private readonly env: Env) {}

  async send(tokens: string[], note: PushNote): Promise<string[]> {
    if (!this.env.FIREBASE_PROJECT_ID || this.env.NODE_ENV === 'test') return [];
    const { getMessaging } = await import('firebase-admin/messaging');
    const { getFirebaseApp } = await import('../modules/auth/firebase-app');
    const dead: string[] = [];
    for (let i = 0; i < tokens.length; i += 500) {
      const batch = tokens.slice(i, i + 500);
      const r = await getMessaging(getFirebaseApp()).sendEachForMulticast({
        tokens: batch,
        notification: { title: note.title, body: note.body },
        data: { kind: note.kind },
        android: { priority: 'high', collapseKey: note.kind },
        apns: { headers: { 'apns-collapse-id': note.kind }, payload: { aps: { sound: 'default' } } },
      });
      r.responses.forEach((x, j) => {
        if (['messaging/registration-token-not-registered', 'messaging/invalid-registration-token'].includes(x.error?.code ?? '')) dead.push(batch[j]!);
      });
    }
    return dead;
  }
}

/** Push notifications (C03). Payloads never contain names or message text. */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  constructor(private readonly prisma: PrismaService, @Inject(PUSH_SENDER) private readonly sender: PushSender) {}

  static safePayload(type: string): PushNote | null {
    switch (type) {
      case 'match.created':
        return { title: 'MILA', body: 'You have a new match', kind: 'match' };
      case 'chat.message':
        return { title: 'MILA', body: 'You have a new message', kind: 'message' };
      case 'photo_check.decided':
        return { title: 'MILA', body: 'Your photo check is done', kind: 'photo_check' };
      default:
        return null;
    }
  }

  /** Never throws: a push outage must not make the outbox send the same socket event again. */
  async send(userIds: string[], type: string): Promise<number> {
    const note = PushService.safePayload(type);
    if (!note || userIds.length === 0) return 0;
    try {
      // Only phones that are still signed in, so nobody reads the notifications of the person before them.
      const live = await this.prisma.authSession.findMany({
        where: { userId: { in: userIds }, revokedAt: null, rotatedAt: null, expiresAt: { gt: new Date() } }, select: { familyId: true },
      });
      const rows = await this.prisma.pushToken.findMany({
        where: { userId: { in: userIds }, familyId: { in: live.map((s) => s.familyId) } }, select: { token: true },
      });
      if (!rows.length) return 0;
      const dead = await this.sender.send(rows.map((r) => r.token), note);
      if (dead.length) await this.prisma.pushToken.deleteMany({ where: { token: { in: dead } } });
      return rows.length - dead.length;
    } catch (e) {
      this.log.warn({ type, err: (e as Error).message }, 'push failed');
      return 0;
    }
  }
}

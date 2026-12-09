import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from './prisma.service';

/**
 * Push notifications (C03). Payloads never contain names or message text.
 * FCM sending is wired in C03 once a Firebase project exists; until then this logs counts only.
 */
@Injectable()
export class PushService {
  private readonly log = new Logger('Push');
  constructor(private readonly prisma: PrismaService) {}

  static safePayload(type: string): { title: string; body: string } | null {
    switch (type) {
      case 'match.created':
        return { title: 'MILA', body: 'You have a new match' };
      case 'chat.message':
        return { title: 'MILA', body: 'You have a new message' };
      default:
        return null;
    }
  }

  async send(userIds: string[], type: string) {
    const payload = PushService.safePayload(type);
    if (!payload || userIds.length === 0) return 0;
    const tokens = await this.prisma.pushToken.count({ where: { userId: { in: userIds } } });
    this.log.debug({ type, tokens }, 'push (not sent: FCM arrives in C03)');
    return tokens;
  }
}

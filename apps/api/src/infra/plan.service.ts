import { Injectable } from '@nestjs/common';
import { planOf, type MeDto, type Plan } from '@mila/shared';
import { AppConfigService } from './app-config.service';
import { PrismaService, type Tx } from './prisma.service';

/** Which plan someone has right now. Nothing has to run when the time is over: it is worked out on each request. */
@Injectable()
export class PlanService {
  constructor(private readonly prisma: PrismaService, private readonly config: AppConfigService) {}

  async of(userId: string, tx: Tx = this.prisma): Promise<Plan> {
    return planOf(await tx.membership.findUnique({ where: { userId } }));
  }

  async callsPerDay(): Promise<Record<Plan, number>> {
    const c = await this.config.all();
    return { free: c.audio_per_day, premium: c.audio_per_day_premium, super_premium: c.audio_per_day_super };
  }

  /** Owner view. */
  async mine(userId: string): Promise<MeDto['plan']> {
    const m = await this.prisma.membership.findUnique({ where: { userId } });
    const current = planOf(m);
    return {
      current,
      endsAt: current === 'free' ? null : m!.endsAt.toISOString(),
      superEndsAt: current === 'super_premium' ? m!.superEndsAt!.toISOString() : null,
      callsPerDay: await this.callsPerDay(),
    };
  }
}

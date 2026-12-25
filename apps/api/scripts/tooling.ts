import '../src/config/load-env-file';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PhoneCryptoService } from '../src/infra/phone-crypto.service';
import { PrismaService } from '../src/infra/prisma.service';
import { RedisService } from '../src/infra/redis.service';
import { AuthService } from '../src/modules/auth/auth.service';
import { WorkersService } from '../src/modules/jobs/workers.service';

export const API = process.env.BOT_API_URL ?? `http://localhost:${process.env.PORT ?? 3000}`;

/** Direct access to the services, for scripts that act as seeded fake users. Never production. */
export async function openTooling() {
  if (process.env.NODE_ENV === 'production') {
    console.error('This script refuses to run in production');
    process.exit(1);
  }
  WorkersService.disabled = true;
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  return { app, prisma: app.get(PrismaService), redis: app.get(RedisService), auth: app.get(AuthService), phones: app.get(PhoneCryptoService) };
}

export type Tooling = Awaited<ReturnType<typeof openTooling>>;

/** Phone numbers of the people created by seed:dev. */
export const seedPhone = (i: number) => `+9199990${String(10000 + i).padStart(5, '0')}`;

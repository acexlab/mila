import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ErrorFilter } from './common/error.filter';
import type { Env } from './config/env';
import { RateLimitService } from './infra/rate-limit.service';

/** Shared by main.ts and the e2e tests so tests exercise the real HTTP pipeline. */
export function configureApp(app: INestApplication, env: Env) {
  const x = app as NestExpressApplication;
  x.set('trust proxy', env.NODE_ENV === 'production' ? 1 : false);
  x.disable('x-powered-by');
  x.use(helmet());
  x.useBodyParser('json', { limit: '64kb' });
  x.enableCors({
    origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
    credentials: false,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id', 'X-Firebase-AppCheck'],
  });
  // Global Redis-backed limiter: 300 requests / minute / IP (per-route limits are stricter).
  const rl = app.get(RateLimitService);
  x.use(async (req: { ip?: string }, res: { status: (n: number) => { json: (b: unknown) => void } }, next: (e?: unknown) => void) => {
    try {
      const r = await rl.hit(`global:${req.ip ?? 'unknown'}`, 300, 60);
      if (!r.ok) return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Slow down', retryable: true, correlationId: 'rate' } });
    } catch {
      // Redis down: fail open for reads; health check reports it.
    }
    next();
  });
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  if (env.NODE_ENV !== 'production') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('MILA API').setVersion('0.1').addBearerAuth().build());
    SwaggerModule.setup('docs', app, doc);
  }
}

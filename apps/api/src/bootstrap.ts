import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { ErrorFilter } from './common/error.filter';
import type { Env } from './config/env';
import { JwtService } from './guards/jwt.service';
import { RateLimitService } from './infra/rate-limit.service';

/** Shared by main.ts and the e2e tests so tests exercise the real HTTP pipeline. */
export function configureApp(app: INestApplication, env: Env) {
  const x = app as NestExpressApplication;
  x.set('trust proxy', env.NODE_ENV === 'production' || env.NODE_ENV === 'staging' ? 1 : false);
  x.disable('x-powered-by');
  x.use(helmet());
  // LiveKit signs its webhooks over the raw body and sends them as application/webhook+json.
  x.useBodyParser('json', { limit: '64kb', type: ['application/json', 'application/webhook+json'] });
  x.enableCors({
    origin: (origin, cb) => cb(null, !origin || env.CORS_ORIGINS.includes(origin)),
    credentials: false,
    allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key', 'X-Request-Id', 'X-Firebase-AppCheck'],
  });
  // Global Redis-backed limiter: 300 requests / minute (per-route limits are stricter). Signed-in requests
  // count per user, because Indian mobile networks put many phones behind one IP address.
  const rl = app.get(RateLimitService);
  const jwt = app.get(JwtService);
  x.use(async (req: { ip?: string; path: string; headers: Record<string, unknown> }, res: { status: (n: number) => { json: (b: unknown) => void } }, next: (e?: unknown) => void) => {
    if (req.path === '/v1/livekit/webhook') return next(); // one busy sender; every call must carry a valid signature
    try {
      const auth = req.headers['authorization'];
      const claims = typeof auth === 'string' && auth.startsWith('Bearer ') ? await jwt.verify(auth.slice(7)) : null;
      const r = await rl.hit(claims ? `global:user:${claims.sub}` : `global:${req.ip ?? 'unknown'}`, 300, 60);
      if (!r.ok) return res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Slow down', retryable: true, correlationId: 'rate' } });
    } catch {
      // Redis down: fail open for reads; health check reports it.
    }
    next();
  });
  if (env.ADMIN_DIR) serveConsole(x, env, env.ADMIN_DIR);
  app.useGlobalFilters(new ErrorFilter());
  app.enableShutdownHooks();
  if (env.NODE_ENV === 'development' || env.NODE_ENV === 'test') {
    const doc = SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('MILA API').setVersion('0.1').addBearerAuth().build());
    SwaggerModule.setup('docs', app, doc);
  }
}

/** apps/admin at /admin, on the same address as the API, so its cookie never leaves this site. */
function serveConsole(x: NestExpressApplication, env: Env, dir: string) {
  const media = env.STORAGE_DRIVER === 's3' ? (env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT) : env.PUBLIC_API_URL;
  const images = media ? ` ${new URL(media).origin} ${new URL(media).protocol}//*.${new URL(media).host}` : '';
  const csp = [
    "default-src 'none'", "script-src 'self'", "style-src 'self'", `img-src 'self' data:${images}`, "connect-src 'self'",
    "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  x.useStaticAssets(dir, {
    prefix: '/admin',
    setHeaders: (res, path) => {
      res.setHeader('Content-Security-Policy', csp);
      res.setHeader('X-Robots-Tag', 'noindex');
      res.setHeader('Cache-Control', path.endsWith('.html') ? 'no-store' : 'public, max-age=31536000, immutable');
    },
  });
}

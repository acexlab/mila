import type { Params } from 'nestjs-pino';
import type { Env } from '../config/env';
import { genReqId } from './request-id';

/** pino with request ids. Secrets, tokens, phones, OTP codes and message bodies are redacted. */
export function loggerParams(env: Env): Params {
  return {
    pinoHttp: {
      level: env.LOG_LEVEL,
      genReqId,
      transport: env.NODE_ENV === 'development' ? { target: 'pino-pretty', options: { singleLine: true } } : undefined,
      redact: {
        paths: [
          'req.headers.authorization', 'req.headers.cookie', 'req.headers["x-firebase-appcheck"]',
          'req.body', 'res.body', '*.phone', '*.code', '*.token', '*.refreshToken', '*.accessToken', '*.idToken', '*.body',
        ],
        censor: '[redacted]',
      },
      serializers: {
        req: (req: { id: string; method: string; url: string }) => ({ id: req.id, method: req.method, url: req.url?.split('?')[0] }),
      },
      customLogLevel: (_req, res, err) => (err || res.statusCode >= 500 ? 'error' : res.statusCode >= 400 ? 'warn' : 'info'),
    },
  };
}

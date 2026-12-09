import type { IncomingMessage, ServerResponse } from 'node:http';
import { randomUUID } from 'node:crypto';

/** Accept a well-formed X-Request-Id from the client, otherwise make one. Echoed on the response. */
export function genReqId(req: IncomingMessage, res: ServerResponse): string {
  const h = req.headers['x-request-id'];
  const id = typeof h === 'string' && /^[A-Za-z0-9_-]{8,64}$/.test(h) ? h : randomUUID();
  res.setHeader('x-request-id', id);
  return id;
}

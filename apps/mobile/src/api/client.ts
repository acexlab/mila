import { appCheckToken } from '../lib/firebase';
import { API_URL } from './config';
import { ApiError } from './errors';
import { tokens } from './tokens';
import type { TokenPair } from '@mila/shared';

type Listener = () => void;
const sessionEndedListeners = new Set<Listener>();
/** Called when the refresh token is gone or rejected: the app returns to Welcome. */
export const onSessionEnded = (l: Listener) => {
  sessionEndedListeners.add(l);
  return () => sessionEndedListeners.delete(l);
};

let inflight: Promise<boolean> | null = null;

/**
 * Single-flight refresh: concurrent 401s share ONE refresh call. The server treats a reused
 * refresh token as theft and logs out every device, so two parallel refreshes must never happen.
 */
export function refreshOnce(fetchImpl: typeof fetch = fetch): Promise<boolean> {
  if (!inflight) {
    inflight = (async () => {
      const refreshToken = await tokens.getRefresh();
      if (!refreshToken) return false;
      try {
        const res = await fetchImpl(`${API_URL}/v1/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken }),
        });
        if (!res.ok) return false;
        const pair = (await res.json()) as TokenPair;
        tokens.setAccess(pair.accessToken);
        await tokens.setRefresh(pair.refreshToken);
        return true;
      } catch {
        // Network failure: keep the refresh token, the user isn't logged out.
        throw ApiError.network();
      }
    })()
      .then(async (ok) => {
        if (!ok) {
          await tokens.clear();
          sessionEndedListeners.forEach((l) => l());
        }
        return ok;
      })
      .finally(() => {
        inflight = null;
      });
  }
  return inflight;
}

/** The calls the server protects with App Check. Asking for a token everywhere would slow every screen. */
const APP_CHECK = /^\/v1\/(auth\/(otp|firebase)|discover\/swipes|live\/(audio|chat)\/join)/;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  idempotencyKey?: string;
  auth?: boolean;
  fetchImpl?: typeof fetch;
}

export async function api<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const f = opts.fetchImpl ?? fetch;
  const check = APP_CHECK.test(path) && opts.method === 'POST' ? await appCheckToken() : null;
  const send = async () => {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
    if (check) headers['X-Firebase-AppCheck'] = check;
    const at = tokens.getAccess();
    if (opts.auth !== false && at) headers.Authorization = `Bearer ${at}`;
    try {
      return await f(`${API_URL}${path}`, {
        method: opts.method ?? 'GET',
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      });
    } catch {
      throw ApiError.network();
    }
  };
  let res = await send();
  if (res.status === 401 && opts.auth !== false) {
    const ok = await refreshOnce(f);
    if (!ok) throw ApiError.from(401, await res.json().catch(() => null));
    res = await send(); // retry once
  }
  if (res.status === 204) return undefined as T;
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok) throw ApiError.from(res.status, body);
  return body as T;
}

export async function saveSession(pair: TokenPair) {
  tokens.setAccess(pair.accessToken);
  await tokens.setRefresh(pair.refreshToken);
}

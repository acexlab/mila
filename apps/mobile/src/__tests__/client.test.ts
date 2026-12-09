import * as SecureStore from 'expo-secure-store';
import { api, onSessionEnded } from '../api/client';
import { tokens } from '../api/tokens';

const json = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body }) as Response;

describe('API client', () => {
  beforeEach(async () => {
    await tokens.clear();
  });

  it('single-flight refresh: 5 parallel 401s cause exactly one refresh, then every call retries once', async () => {
    tokens.setAccess('old');
    await tokens.setRefresh('r1');
    let refreshes = 0;
    const f = jest.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/v1/auth/refresh')) {
        refreshes++;
        await new Promise((r) => setTimeout(r, 20));
        return json(200, { accessToken: 'new', refreshToken: 'r2', accessExpiresAt: '', isNewUser: false });
      }
      const auth = (init?.headers as Record<string, string>).Authorization;
      return auth === 'Bearer new' ? json(200, { ok: true }) : json(401, { error: { code: 'UNAUTHENTICATED', message: 'x', retryable: false, correlationId: 'c' } });
    });
    const res = await Promise.all(Array.from({ length: 5 }, () => api<{ ok: boolean }>('/v1/me', { fetchImpl: f as unknown as typeof fetch })));
    expect(res.every((r) => r.ok)).toBe(true);
    expect(refreshes).toBe(1);
    expect(await tokens.getRefresh()).toBe('r2');
    expect(f).toHaveBeenCalledTimes(5 + 1 + 5);
  });

  it('a rejected refresh clears tokens and ends the session (app returns to Welcome)', async () => {
    tokens.setAccess('old');
    await tokens.setRefresh('stolen');
    const ended = jest.fn();
    const off = onSessionEnded(ended);
    const f = jest.fn(async () => json(401, { error: { code: 'UNAUTHENTICATED', message: 'Session expired', retryable: false, correlationId: 'c' } }));
    await expect(api('/v1/me', { fetchImpl: f as unknown as typeof fetch })).rejects.toMatchObject({ status: 401 });
    expect(ended).toHaveBeenCalledTimes(1);
    expect(tokens.getAccess()).toBeNull();
    expect(await tokens.getRefresh()).toBeNull();
    off();
  });

  it('a network failure during refresh keeps the refresh token (no logout)', async () => {
    tokens.setAccess('old');
    await tokens.setRefresh('keep');
    const f = jest.fn(async (url: string) => {
      if (url.endsWith('/refresh')) throw new TypeError('Network request failed');
      return json(401, null);
    });
    await expect(api('/v1/me', { fetchImpl: f as unknown as typeof fetch })).rejects.toMatchObject({ status: 0 });
    expect(await tokens.getRefresh()).toBe('keep');
  });

  it('sends Idempotency-Key when given and never puts tokens in the URL', async () => {
    tokens.setAccess('at');
    const f = jest.fn(async () => json(200, {}));
    await api('/v1/discover/swipes', { method: 'POST', body: { a: 1 }, idempotencyKey: 'k1', fetchImpl: f as unknown as typeof fetch });
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect((init.headers as Record<string, string>)['Idempotency-Key']).toBe('k1');
    expect(url).not.toContain('at');
  });

  it('refresh token goes to the OS keystore with this-device-only access', async () => {
    await tokens.setRefresh('r');
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith('mila.refresh', 'r', expect.objectContaining({ keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY }));
  });
});

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

let onSignedOut = () => {};
export const whenSignedOut = (f: () => void) => {
  onSignedOut = f;
};

export async function api<T>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/v1/admin/${path}`, {
      method,
      credentials: 'same-origin',
      headers: { 'X-Mila-Admin': '1', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (res.status === 204) return undefined as T;
  const data = (await res.json().catch(() => null)) as { error?: { message?: string } } | null;
  if (!res.ok) {
    if (res.status === 401 && path !== 'login') onSignedOut();
    throw new ApiError(res.status, data?.error?.message ?? 'Something went wrong. Try again.');
  }
  return data as T;
}

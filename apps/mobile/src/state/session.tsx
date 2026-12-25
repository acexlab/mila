import { useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { backend } from '../api';
import { onSessionEnded } from '../api/client';

type Status = 'loading' | 'signedOut' | 'signedIn';
interface Session {
  status: Status;
  signIn: (phone: string, code: string) => Promise<{ isNewUser: boolean }>;
  signOut: () => Promise<void>;
  /** After account deletion: tokens are already gone server-side. */
  ended: () => void;
}
const Ctx = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const qc = useQueryClient();
  const ended = useCallback(() => {
    qc.clear();
    setStatus('signedOut');
  }, [qc]);

  useEffect(() => {
    let alive = true;
    backend.restore().then((ok) => alive && setStatus(ok ? 'signedIn' : 'signedOut'), () => alive && setStatus('signedOut'));
    const off = onSessionEnded(ended);
    const offAuto = backend.onAutoSignIn?.(() => alive && setStatus('signedIn'));
    return () => {
      alive = false;
      off();
      offAuto?.();
    };
  }, [ended]);

  const value = useMemo<Session>(() => ({
    status,
    ended,
    async signIn(phone, code) {
      const pair = await backend.verifyOtp(phone, code);
      setStatus('signedIn');
      return { isNewUser: pair.isNewUser };
    },
    async signOut() {
      await backend.logout();
      ended();
    },
  }), [status, ended]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSession() {
  const s = useContext(Ctx);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

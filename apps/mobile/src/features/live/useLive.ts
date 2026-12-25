import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { backend } from '../../api';
import { qk } from '../../state/queries';

/**
 * Live state by polling (the Socket.IO /rt channel can replace this later; the server is the
 * authority either way). Fast while queued or in a session, idle otherwise.
 */
export function useLiveCurrent(active: boolean) {
  // gcTime 0: a remembered answer would send the next search straight back into the session that just ended.
  return useQuery({ queryKey: qk.live, queryFn: () => backend.liveCurrent(), refetchInterval: active ? 1000 : false, staleTime: 0, gcTime: 0 });
}

export function useLiveSession(id: string, intervalMs = 1500) {
  return useQuery({ queryKey: qk.session(id), queryFn: () => backend.liveSession(id), refetchInterval: intervalMs, staleTime: 0 });
}

/** Queue tickets expire without a heartbeat (server: 10 s). */
export function useHeartbeat(on: boolean) {
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => void backend.liveHeartbeat().catch(() => undefined), 8000);
    return () => clearInterval(t);
  }, [on]);
}

/** Ticks once a second, for countdowns against server `endsAt`. */
export function useNow(on = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [on]);
  return now;
}

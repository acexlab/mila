import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useEffect } from 'react';
import { AppState } from 'react-native';
import { backend } from '../../api';
import { followPush, pushState } from '../../lib/firebase';
import { qk } from '../../state/queries';

export const usePushState = () => {
  const q = useQuery({ queryKey: qk.push, queryFn: pushState, staleTime: 0 });
  const { refetch } = q;
  // The answer can change in the phone's settings while MILA is in the background.
  useEffect(() => {
    const s = AppState.addEventListener('change', (state) => state === 'active' && void refetch());
    return () => s.remove();
  }, [refetch]);
  return q.data ?? 'none';
};

/** Registers this phone for push while signed in and notifications are allowed. */
export function usePush() {
  const qc = useQueryClient();
  const on = usePushState() === 'on';
  useEffect(() => {
    if (!on) return;
    return followPush({
      token: (t) => void backend.savePushToken?.(t).catch(() => undefined),
      arrived: () => void qc.invalidateQueries({ queryKey: qk.matches }),
      tapped: () => router.navigate('/(tabs)/matches'),
    });
  }, [on, qc]);
}

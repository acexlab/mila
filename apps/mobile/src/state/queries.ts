import { useQuery } from '@tanstack/react-query';
import { backend } from '../api';

export const qk = {
  me: ['me'] as const,
  catalog: ['catalog'] as const,
  legal: ['legal'] as const,
  push: ['push'] as const,
  grievances: ['grievances'] as const,
  matchAnswers: ['matchAnswers'] as const,
  candidates: ['candidates'] as const,
  matches: ['matches'] as const,
  messages: (id: string) => ['messages', id] as const,
  live: ['live', 'current'] as const,
  session: (id: string) => ['live', 'session', id] as const,
  liveLines: (id: string) => ['live', 'lines', id] as const,
};

export const useMe = () => useQuery({ queryKey: qk.me, queryFn: () => backend.me(),
  // While a selfie is being checked, look for the answer now and then.
  refetchInterval: (q) => (q.state.data?.photoCheck.status === 'in_review' ? 15_000 : false) });
export const useCatalog = () => useQuery({ queryKey: qk.catalog, queryFn: () => backend.catalog(), staleTime: Infinity });
export const useLegal = () => useQuery({ queryKey: qk.legal, queryFn: () => backend.legal() });
export const useMatchAnswers = () => useQuery({ queryKey: qk.matchAnswers, queryFn: () => backend.matchAnswers() });

/** Where onboarding should resume, from the server's view of what is missing. */
export function nextOnboardingStep(me: Awaited<ReturnType<typeof backend.me>>): '/(onboarding)/age' | '/(onboarding)/profile' | '/(onboarding)/prefs' | '/(onboarding)/questions' | '/(onboarding)/consent' | null {
  const m = new Set(me.missing);
  if (me.ageCheck !== 'passed' || m.has('age_check')) return '/(onboarding)/age';
  if (['first_name', 'prompts', 'interests', 'photos'].some((k) => m.has(k))) return '/(onboarding)/profile';
  if (['gender', 'intent', 'city', 'preferences'].some((k) => m.has(k))) return '/(onboarding)/prefs';
  if (m.has('questions')) return '/(onboarding)/questions';
  if (m.has('consents') || !me.consentsCurrent) return '/(onboarding)/consent';
  return null;
}

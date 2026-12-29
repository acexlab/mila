import { MATCH_QUESTIONS } from './match-questions';
import type { Intent } from './enums';

/** What each plan includes. The API enforces it; the app only shows it. */
export const Plan = ['free', 'premium', 'super_premium'] as const;
export type Plan = (typeof Plan)[number];
export type PaidPlan = Exclude<Plan, 'free'>;
export const PlanLabel: Record<Plan, string> = { free: 'Free', premium: 'Premium', super_premium: 'Super Premium' };

/** Is `needs` part of `plan`? */
export const allows = (plan: Plan, needs: Plan) => Plan.indexOf(plan) >= Plan.indexOf(needs);

/** Super Premium time runs first; Premium time bought before or after it follows. */
export function planOf(m: { endsAt: Date; superEndsAt: Date | null } | null | undefined, now = new Date()): Plan {
  if (!m || m.endsAt <= now) return 'free';
  return m.superEndsAt && m.superEndsAt > now ? 'super_premium' : 'premium';
}

/** The filters that need a plan, as saved in someone's preferences. Empty means "anyone". */
export interface PlanFilters {
  cityIds: number[];
  intents: Intent[];
  interestIds: number[];
  verifiedOnly: boolean;
  religions: string[];
  /** Public sign-up questions where the other person must have given the same answer. */
  sameAnswers: string[];
}
export const NO_FILTERS: PlanFilters = { cityIds: [], intents: [], interestIds: [], verifiedOnly: false, religions: [], sameAnswers: [] };

/** Two of eight are free, six are in Premium (75%), and all eight are in Super Premium. */
export const FILTERS: { id: string; label: string; plan: Plan; key?: keyof PlanFilters }[] = [
  { id: 'gender', label: 'Men, women or everyone', plan: 'free' },
  { id: 'age', label: 'Age', plan: 'free' },
  { id: 'city', label: 'City', plan: 'premium', key: 'cityIds' },
  { id: 'looking_for', label: 'What they are looking for', plan: 'premium', key: 'intents' },
  { id: 'interests', label: 'Interests', plan: 'premium', key: 'interestIds' },
  { id: 'verified', label: 'Blue check only', plan: 'premium', key: 'verifiedOnly' },
  { id: 'religion', label: 'Religion', plan: 'super_premium', key: 'religions' },
  { id: 'answers', label: 'Same answers as you', plan: 'super_premium', key: 'sameAnswers' },
];

const isSet = (v: unknown) => (Array.isArray(v) ? v.length > 0 : !!v);

/** The first filter someone tries to switch on that their plan does not include. */
export const lockedFilter = (f: Partial<PlanFilters>, plan: Plan) => FILTERS.find((x) => x.key && isSet(f[x.key]) && !allows(plan, x.plan));

/** The filters that count right now. The others stay saved for when the plan comes back. */
export function applyPlan(f: PlanFilters, plan: Plan): PlanFilters {
  const on = (key: keyof PlanFilters) => allows(plan, FILTERS.find((x) => x.key === key)!.plan);
  return {
    cityIds: on('cityIds') ? f.cityIds : [],
    intents: on('intents') ? f.intents : [],
    interestIds: on('interestIds') ? f.interestIds : [],
    verifiedOnly: on('verifiedOnly') && f.verifiedOnly,
    religions: on('religions') ? f.religions : [],
    sameAnswers: on('sameAnswers') ? f.sameAnswers : [],
  };
}

/** The version of the text someone agrees to before they tell us their religion. Change it when the text changes. */
export const RELIGION_CONSENT_VERSION = '2026-12-30';
export const RELIGIONS = [
  { id: 'hindu', label: 'Hindu' }, { id: 'muslim', label: 'Muslim' }, { id: 'christian', label: 'Christian' }, { id: 'sikh', label: 'Sikh' },
  { id: 'buddhist', label: 'Buddhist' }, { id: 'jain', label: 'Jain' }, { id: 'other', label: 'Another religion' }, { id: 'none', label: 'No religion' },
] as const;
export const RELIGION_IDS = RELIGIONS.map((r) => r.id);
export const PUBLIC_QUESTION_IDS = MATCH_QUESTIONS.map((q) => q.id);
export const MAX_SAME_ANSWERS = 3;

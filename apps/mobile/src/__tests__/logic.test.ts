import type { MeDto } from '@mila/shared';
import { clock, digits, isIndianMobile, prettyPhone } from '../lib/format';
import { nextOnboardingStep } from '../state/queries';

const me = (p: Partial<MeDto>): MeDto => ({
  userId: 'u', phone: '', status: 'active', role: 'user', ageCheck: 'passed',
  profile: { firstName: 'A', age: 25, gender: 'man', intent: 'long_term', cityId: 1, city: 'Kochi', bio: null, completedAt: '2026-12-01' },
  photos: [], prompts: [], interests: [], preferences: null, photoCheck: { enabled: false, status: 'none', reason: null }, consentsCurrent: true, missing: [], notice: null,
  limits: { swipes: { used: 0, limit: 20 }, audio: { used: 0, limit: 2 }, chats: { used: 0, limit: 10 }, resetsAt: '' },
  plan: { current: 'free', endsAt: null, superEndsAt: null, callsPerDay: { free: 2, premium: 10, super_premium: 30 } },
  ...p,
});

describe('onboarding resume', () => {
  it('follows the server: age → profile → prefs → questions → consent → app', () => {
    expect(nextOnboardingStep(me({ ageCheck: 'none', missing: ['age_check'] }))).toBe('/(onboarding)/age');
    expect(nextOnboardingStep(me({ missing: ['photos', 'preferences'] }))).toBe('/(onboarding)/profile');
    expect(nextOnboardingStep(me({ missing: ['city', 'preferences'] }))).toBe('/(onboarding)/prefs');
    expect(nextOnboardingStep(me({ missing: ['questions', 'consents'], consentsCurrent: false }))).toBe('/(onboarding)/questions');
    expect(nextOnboardingStep(me({ missing: ['consents'], consentsCurrent: false }))).toBe('/(onboarding)/consent');
    expect(nextOnboardingStep(me({}))).toBeNull();
  });
});

describe('format', () => {
  it('phone input', () => {
    expect(digits('+91 98470-12345')).toBe('9198470123');
    expect(prettyPhone('9847012345')).toBe('98470 12345');
    expect(isIndianMobile('9847012345')).toBe(true);
    expect(isIndianMobile('1847012345')).toBe(false);
  });
  it('countdown never goes negative', () => {
    expect(clock(61_000)).toBe('1:01');
    expect(clock(-5)).toBe('0:00');
  });
});

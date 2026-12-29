import { MATCH_QUESTIONS, questionsFor } from '@mila/shared';
import { demo, mockBackend as b, PEOPLE } from '../api/mock-backend';
import { nextOnboardingStep } from '../state/queries';

/** The demo has no server, so its sign-up and ranking are checked here. */
describe('demo: a new account is personal from the first card', () => {
  const answerLike = async (pick: Record<string, string>) => {
    const me = await b.me();
    const qs = questionsFor({ intent: me.profile.intent, interestSlugs: me.interests.map((i) => i.slug) });
    await b.saveMatchAnswers({ answers: qs.map((q) => ({ questionId: q.id, optionIds: [pick[q.id] ?? q.options[0]!.id] })), priorities: [] });
  };

  it('walks every step, then ranks by the answers and says why', async () => {
    demo.signUp = true;
    await b.verifyOtp('', '');
    const next = async () => nextOnboardingStep(await b.me());
    expect(await next()).toBe('/(onboarding)/age');
    await b.ageCheck('1999-01-01');
    expect(await next()).toBe('/(onboarding)/profile');
    const cat = await b.catalog();
    await b.saveProfile({ firstName: 'Asha' });
    await b.savePrompts([{ promptId: 1, answer: 'Tea.' }]);
    await b.saveInterests(cat.interests.slice(0, 3).map((i) => i.id));
    expect(await next()).toBe('/(onboarding)/prefs');
    await b.saveProfile({ gender: 'woman', intent: 'long_term', cityId: 1 });
    await b.savePreferences({ showGenders: ['man'], ageMin: 21, ageMax: 32, intents: [], cityIds: [1] });
    expect(await next()).toBe('/(onboarding)/questions');
    await answerLike({ sunday: 'family', recharge: 'crowd', texting: 'call', care: 'food', laugh: 'dialogues', language: 'malayalam', late_talk: 'plans', payday: 'treat' });
    expect(await next()).toBe('/(onboarding)/consent');
    await b.acceptConsents();
    expect(await next()).toBeNull();

    const first = (await b.candidates()).profiles;
    expect(new Set(first.map((p) => p.userId)).size).toBe(10);
    expect(first.map((p) => p.firstName).sort()).toEqual(['Adarsh', 'Akhil', 'Arjun', 'Faisal', 'Gokul', 'Jithin', 'Jose', 'Kiran', 'Rahul', 'Vishnu']);
    expect(first[0]!.firstName).toBe('Rahul');
    expect(first[0]!.commonGround.length).toBeGreaterThan(0);
    await answerLike({ sunday: 'drive', recharge: 'few', texting: 'when_needed', care: 'help', after_fight: 'space', beginning: 'friends', laugh: 'dry', language: 'english', late_talk: 'ideas', payday: 'trip', future: 'abroad', outdoors: 'go' });
    expect((await b.candidates()).profiles[0]!.firstName).toBe('Arjun');
  });

  it('has ten women and ten men with valid answers, and people who like you back', async () => {
    await b.savePreferences({ showGenders: ['woman'] });
    expect((await b.candidates()).profiles).toHaveLength(10);
    await b.savePreferences({ showGenders: ['man', 'woman', 'non_binary'] });
    const everyone = (await b.candidates()).profiles;
    expect(new Set(everyone.map((p) => p.userId)).size).toBe(20);

    const known = new Set(MATCH_QUESTIONS.flatMap((q) => q.options.map((o) => `${q.id}:${o.id}`)));
    for (const p of PEOPLE) for (const [q, v] of Object.entries(p.answers)) for (const o of v.split(' ')) expect(known).toContain(`${q}:${o}`);

    const divya = everyone.find((p) => p.firstName === 'Divya')!;
    expect((await b.swipe(divya.userId, 'like', 'test')).matched).toBe(true);
  });
});

import type { PreferencesPatchInput } from '@mila/shared';
import { mockBackend as b } from '../api/mock-backend';
import { filterCount } from '../features/plans/plans';

/** The demo has no server, so what each plan opens there is checked here. */
describe('demo: plans', () => {
  const names = async () => (await b.candidates()).profiles.map((p) => p.firstName).sort();
  const off: PreferencesPatchInput = { showGenders: ['man', 'woman', 'non_binary'], ageMin: 18, ageMax: 60, cityIds: [], intents: [], interestIds: [], verifiedOnly: false, religions: [], sameAnswers: [] };

  it('starts on Free with 2 calls and refuses the paid filters', async () => {
    const me = await b.me();
    expect(me.plan.current).toBe('free');
    expect(me.limits.audio.limit).toBe(2);
    await expect(b.savePreferences({ cityIds: [1] })).rejects.toMatchObject({ code: 'NOT_ELIGIBLE' });
    await b.savePreferences(off);
    expect((await names()).length).toBeGreaterThanOrEqual(6);
    await b.savePreferences({ ageMax: 25 });
    for (const p of (await b.candidates()).profiles) expect(p.age).toBeLessThanOrEqual(25);
  });

  it('Premium opens city, interests and the blue check, Super Premium the rest', async () => {
    b.tryPlan!('premium');
    expect((await b.me()).limits.audio.limit).toBe(10);
    await b.savePreferences({ ...off, cityIds: [1], verifiedOnly: true });
    const kochi = (await b.candidates()).profiles;
    expect(kochi.length).toBeGreaterThan(0);
    for (const p of kochi) expect(p).toMatchObject({ city: 'Kochi', verified: true });
    await expect(b.savePreferences({ religions: ['hindu'] })).rejects.toMatchObject({ code: 'NOT_ELIGIBLE' });

    b.tryPlan!('super_premium');
    expect((await b.me()).limits.audio.limit).toBe(30);
    await b.savePreferences({ ...off, sameAnswers: ['sunday'] });
    const same = (await b.candidates()).profiles;
    expect(same.length).toBeGreaterThan(0);
    for (const p of same) expect(p.commonGround.join()).toMatch(/drive by Sunday/);
    await b.savePreferences({ ...off, religions: ['hindu'] });
    const some = await names();
    expect(some.length).toBeGreaterThan(0);

    b.tryPlan!('free');
    expect((await names()).length).toBeGreaterThan(some.length); // saved, but not used
    expect(filterCount((await b.me()))).toBe(0);
  });
});

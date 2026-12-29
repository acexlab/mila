import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allows, applyPlan, FILTERS, lockedFilter, NO_FILTERS, planOf } from './plans';

const at = (days: number) => new Date(Date.now() + days * 86400_000);
const all = { cityIds: [1], intents: ['long_term' as const], interestIds: [2], verifiedOnly: true, religions: ['hindu'], sameAnswers: ['sunday'] };

test('free has age and gender, premium 75% of the filters, super premium all of them', () => {
  const share = (p: 'free' | 'premium' | 'super_premium') => FILTERS.filter((f) => allows(p, f.plan)).length / FILTERS.length;
  assert.deepEqual(FILTERS.filter((f) => f.plan === 'free').map((f) => f.id), ['gender', 'age']);
  assert.equal(share('premium'), 0.75);
  assert.equal(share('super_premium'), 1);
});

test('super premium runs first, then premium, then free', () => {
  assert.equal(planOf(null), 'free');
  assert.equal(planOf({ endsAt: at(-1), superEndsAt: at(-3) }), 'free');
  assert.equal(planOf({ endsAt: at(5), superEndsAt: null }), 'premium');
  assert.equal(planOf({ endsAt: at(5), superEndsAt: at(-1) }), 'premium');
  assert.equal(planOf({ endsAt: at(5), superEndsAt: at(2) }), 'super_premium');
});

test('filters above the plan are not used', () => {
  assert.deepEqual(applyPlan(all, 'free'), NO_FILTERS);
  assert.deepEqual(applyPlan(all, 'premium'), { ...all, religions: [], sameAnswers: [] });
  assert.deepEqual(applyPlan(all, 'super_premium'), all);
});

test('names the first filter a plan does not include, and lets anyone clear one', () => {
  assert.equal(lockedFilter({ cityIds: [1] }, 'free')?.id, 'city');
  assert.equal(lockedFilter({ religions: ['hindu'] }, 'premium')?.id, 'religion');
  assert.equal(lockedFilter({ religions: ['hindu'] }, 'super_premium'), undefined);
  assert.equal(lockedFilter({ cityIds: [], verifiedOnly: false, religions: [] }, 'free'), undefined);
});

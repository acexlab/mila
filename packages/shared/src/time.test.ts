import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageFromBirthDate, istDate, nextIstMidnight } from './time';

test('IST date rolls over at 18:30 UTC', () => {
  assert.equal(istDate(new Date('2026-12-09T18:29:59Z')), '2026-12-09');
  assert.equal(istDate(new Date('2026-12-09T18:30:00Z')), '2026-12-10');
});
test('next IST midnight', () => {
  assert.equal(nextIstMidnight(new Date('2026-12-09T10:00:00Z')).toISOString(), '2026-12-09T18:30:00.000Z');
});
test('age turns on the birthday in IST', () => {
  assert.equal(ageFromBirthDate('2008-12-10', new Date('2026-12-09T18:29:00Z')), 17);
  assert.equal(ageFromBirthDate('2008-12-10', new Date('2026-12-09T18:31:00Z')), 18);
});

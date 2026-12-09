import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterText } from './text-filter';

test('blocks phone numbers, emails, urls, upi and handles', () => {
  for (const t of [
    'call me 98470 12345', '+91-9847012345', 'mail me at a.b@gmail.com', 'see www.example.com',
    'pay me on nikhil@okaxis', 'my insta is @nikhil_k', 'whatsapp me', 'https://wa.me/123',
  ]) {
    assert.equal(filterText(t).ok, false, t);
  }
});
test('masks profanity but delivers', () => {
  const r = filterText('what the fuck');
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.text, 'what the f***');
});
test('normal text passes unchanged', () => {
  const r = filterText('Biryani obviously. Thattukada at 11pm is elite.');
  assert.deepEqual(r, { ok: true, text: 'Biryani obviously. Thattukada at 11pm is elite.' });
});
test('blocks solicitation', () => {
  assert.deepEqual(filterText('send nudes'), { ok: false, reason: 'solicitation' });
});

import { checkPhoneToken } from '../src/modules/auth/firebase-verifier';

const now = 1_800_000_000;
const token = { aud: 'mila-1', uid: 'u', auth_time: now - 5, phone_number: '+919847012345', firebase: { sign_in_provider: 'phone' } };

describe('what counts as proof of a phone number', () => {
  it('accepts a phone sign-in made just now', () => {
    expect(checkPhoneToken(token, 'mila-1', now)).toEqual({ ok: true, phoneE164: '+919847012345', uid: 'u' });
  });
  it('refuses an old sign-in, so a copied token is soon worthless', () => {
    expect(checkPhoneToken({ ...token, auth_time: now - 601 }, 'mila-1', now)).toEqual({ ok: false, reason: 'expired' });
  });
  it('refuses other projects, other sign-in methods and tokens without a number', () => {
    expect(checkPhoneToken(token, 'other', now)).toMatchObject({ reason: 'wrong_project' });
    expect(checkPhoneToken({ ...token, firebase: { sign_in_provider: 'google.com' } }, 'mila-1', now)).toMatchObject({ reason: 'wrong_provider' });
    expect(checkPhoneToken({ ...token, phone_number: undefined }, 'mila-1', now)).toMatchObject({ reason: 'no_phone' });
  });
});

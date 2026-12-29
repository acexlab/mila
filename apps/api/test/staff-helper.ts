import type { StaffRole } from '@mila/shared';
import { StaffService } from '../src/modules/admin/staff.service';
import { totpCode } from '../src/modules/admin/totp';
import type { Ctx } from './helpers';

export const STAFF_HEADER = { 'X-Mila-Admin': '1' };
const H = STAFF_HEADER;

/** Creates a staff account and walks through the first sign-in, like a person would. */
export async function makeStaff(ctx: Ctx, role: StaffRole, username: string = role.replace('_', '-')) {
  await ctx.app.get(StaffService).create({ username, role, password: 'first-password-123' });
  return signInFirstTime(ctx, username, 'first-password-123');
}

export async function signInFirstTime(ctx: Ctx, username: string, password: string) {
  const enroll = await ctx.http.post('/v1/admin/login').set(H).send({ username, password }).expect(200);
  expect(enroll.body).toMatchObject({ step: 'enroll', secret: expect.stringMatching(/^[A-Z2-7]{32}$/) });
  const secret = enroll.body.secret as string;
  const r = await ctx.http.post('/v1/admin/login').set(H).send({ username, password, code: totpCode(secret), newPassword: 'my-own-long-password' }).expect(200);
  const raw = r.headers['set-cookie']![0]!;
  const row = await ctx.prisma.staffAccount.findUniqueOrThrow({ where: { username } });
  /** A code that works now, however many were used before. */
  const code = async () => {
    await ctx.prisma.staffAccount.update({ where: { id: row.id }, data: { lastTotpStep: 0 } });
    return totpCode(secret);
  };
  return { id: row.id, secret, raw, code, auth: { ...H, Cookie: raw.split(';')[0]! } };
}

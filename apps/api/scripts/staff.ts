import '../src/config/load-env-file';
import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/infra/prisma.service';
import { StaffService } from '../src/modules/admin/staff.service';
import { WorkersService } from '../src/modules/jobs/workers.service';

/**
 * Staff accounts for the admin console. Run on the server:
 *   pnpm staff create <username> <moderator|admin>
 *   pnpm staff reset <username>      lost phone or password
 *   pnpm staff disable <username>
 *   pnpm staff list
 * The temporary password comes from STAFF_PASSWORD, or is made up and shown once.
 */
async function main() {
  const [command, username = '', role] = process.argv.slice(2);
  WorkersService.disabled = true;
  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error'] });
  const staff = app.get(StaffService);
  const given = process.env.STAFF_PASSWORD;
  const password = given || randomBytes(12).toString('base64url');
  const tell = () => console.warn(`Sign in as ${username}${given ? '' : ` with the temporary password ${password}`} and leave the code empty. You choose your own password there.`);
  if (command === 'create' && (role === 'moderator' || role === 'admin')) {
    await staff.create({ username, role, password });
    tell();
  } else if (command === 'reset' && username) {
    await staff.reset(username, password);
    tell();
  } else if (command === 'disable' && username) {
    await staff.disable(username);
    console.warn(`${username} can no longer sign in.`);
  } else if (command === 'list') {
    const rows = await app.get(PrismaService).staffAccount.findMany({ orderBy: { createdAt: 'asc' } });
    for (const r of rows) console.warn(`${r.username}  ${r.role}${r.disabledAt ? '  disabled' : r.totpConfirmedAt ? '' : '  not set up yet'}`);
  } else {
    throw new Error('Use: create <username> <moderator|admin>, reset <username>, disable <username> or list');
  }
  await app.close();
}
main().then(() => process.exit(0), (e: Error) => {
  console.error(e.message);
  process.exit(1);
});

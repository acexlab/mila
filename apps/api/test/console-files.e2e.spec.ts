import { mkdirSync, writeFileSync } from 'node:fs';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp, type Ctx } from './helpers';

describe('admin console files', () => {
  let ctx: Ctx;
  beforeAll(async () => {
    const dir = mkdtempSync(join(tmpdir(), 'mila-admin-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>MILA admin</title>');
    writeFileSync(join(dir, 'assets/app.js'), 'console.log(1)');
    process.env.ADMIN_DIR = dir;
    ctx = await createApp();
  });
  afterAll(async () => {
    delete process.env.ADMIN_DIR;
    await ctx.app.close();
  });

  it('serves the console under a strict policy and out of search engines', async () => {
    const r = await ctx.http.get('/admin/').expect(200);
    expect(r.text).toContain('MILA admin');
    const csp = r.headers['content-security-policy'];
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).not.toContain('unsafe');
    expect(r.headers['x-robots-tag']).toBe('noindex');
    expect(r.headers['cache-control']).toBe('no-store');
    await ctx.http.get('/admin').expect(301);
    await ctx.http.get('/admin/assets/app.js').expect(200);
    await ctx.http.get('/admin/../package.json').expect(404);
  });
});

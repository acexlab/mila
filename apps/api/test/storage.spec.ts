import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Env } from '../src/config/env';
import { StorageService, TooLargeError } from '../src/infra/storage.service';

const MB = 1024 * 1024;

describe('reading an uploaded file with a size limit', () => {
  let server: Server;
  let sent = 0;
  let s3: StorageService;
  /** Stands in for R2: the key says how many bytes the file has. */
  beforeAll(async () => {
    server = createServer((req, res) => {
      const size = Number(/(\d+)$/.exec(new URL(req.url!, 'http://x').pathname)?.[1] ?? NaN);
      if (Number.isNaN(size)) return void res.writeHead(404, { 'Content-Type': 'application/xml' }).end('<Error><Code>NoSuchKey</Code></Error>');
      sent = 0;
      let open = true;
      res.on('close', () => (open = false));
      res.writeHead(200, { 'Content-Length': size });
      const more = () => {
        if (!open) return;
        const n = Math.min(size - sent, 65536);
        if (!n) return void res.end();
        sent += n;
        if (res.write(Buffer.alloc(n, 1))) setImmediate(more);
        else res.once('drain', more);
      };
      more();
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    const endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    s3 = new StorageService({ STORAGE_DRIVER: 's3', S3_REGION: 'auto', S3_FORCE_PATH_STYLE: true, S3_ACCESS_KEY: 'a', S3_SECRET_KEY: 'b', S3_ENDPOINT: endpoint, S3_BUCKET: 'mila' } as Env);
  });
  afterAll(async () => {
    server.closeAllConnections();
    await new Promise((r) => server.close(r));
  });

  it('cloud storage: refuses a big file without downloading it', async () => {
    await expect(s3.get(`uploads/${200 * MB}`, 10 * MB)).rejects.toBeInstanceOf(TooLargeError);
    await new Promise((r) => setTimeout(r, 100));
    expect(sent).toBeLessThan(20 * MB);
  });

  it('cloud storage: reads a file at the limit, and a missing file is null', async () => {
    expect((await s3.get(`uploads/${MB}`, MB))?.length).toBe(MB);
    expect((await s3.get(`uploads/${2 * MB}`))?.length).toBe(2 * MB);
    expect(await s3.get('uploads/none', MB)).toBeNull();
  });

  it('local storage follows the same rule', async () => {
    const local = new StorageService({ STORAGE_DRIVER: 'local', LOCAL_STORAGE_DIR: await mkdtemp(join(tmpdir(), 'mila-')) } as Env);
    await local.put('uploads/a', Buffer.alloc(11), 'image/jpeg');
    await expect(local.get('uploads/a', 10)).rejects.toBeInstanceOf(TooLargeError);
    expect((await local.get('uploads/a', 11))?.length).toBe(11);
    expect(await local.get('uploads/b', 11)).toBeNull();
  });
});

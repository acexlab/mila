import { Inject, Injectable } from '@nestjs/common';
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import { ENV, type Env } from '../config/env';

export const GET_URL_TTL_SECONDS = 5 * 60;
export const PUT_URL_TTL_SECONDS = 10 * 60;

export class TooLargeError extends Error {}

/**
 * Private object storage. S3 API (MinIO locally, Cloudflare R2 in beta), or a "local" driver
 * that keeps files on disk and serves them through signed /v1/media URLs (dev and tests only).
 */
@Injectable()
export class StorageService {
  private readonly s3?: S3Client;
  private readonly s3Public?: S3Client;

  constructor(@Inject(ENV) private readonly env: Env) {
    if (env.STORAGE_DRIVER === 's3') {
      const base = {
        region: env.S3_REGION,
        forcePathStyle: env.S3_FORCE_PATH_STYLE,
        credentials: { accessKeyId: env.S3_ACCESS_KEY ?? '', secretAccessKey: env.S3_SECRET_KEY ?? '' },
      };
      this.s3 = new S3Client({ ...base, endpoint: env.S3_ENDPOINT });
      // URLs handed to phones must use an address the phone can reach (e.g. 10.0.2.2 on the emulator).
      this.s3Public = new S3Client({ ...base, endpoint: env.S3_PUBLIC_ENDPOINT ?? env.S3_ENDPOINT });
    }
  }

  get driver() {
    return this.env.STORAGE_DRIVER;
  }

  async signedPutUrl(key: string, contentType: string): Promise<string> {
    if (this.s3Public) {
      return getSignedUrl(this.s3Public, new PutObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key, ContentType: contentType }), {
        expiresIn: PUT_URL_TTL_SECONDS,
      });
    }
    return this.localUrl('put', key, PUT_URL_TTL_SECONDS);
  }

  async signedGetUrl(key: string): Promise<string> {
    if (this.s3Public) {
      return getSignedUrl(this.s3Public, new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }), {
        expiresIn: GET_URL_TTL_SECONDS,
      });
    }
    return this.localUrl('get', key, GET_URL_TTL_SECONDS);
  }

  /**
   * `maxBytes` is for files that people upload: an upload link can't limit the size, so a bigger file is refused
   * (TooLargeError) before it is loaded into memory.
   */
  async get(key: string, maxBytes = Infinity): Promise<Buffer | null> {
    try {
      if (this.s3) {
        const r = await this.s3.send(new GetObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
        if (maxBytes !== Infinity && (r.ContentLength ?? Infinity) > maxBytes) {
          (r.Body as Readable).destroy();
          throw new TooLargeError();
        }
        return Buffer.from(await r.Body!.transformToByteArray());
      }
      const path = this.localPath(key);
      if ((await stat(path)).size > maxBytes) throw new TooLargeError();
      return await readFile(path);
    } catch (e) {
      if (e instanceof TooLargeError) throw e;
      return null;
    }
  }

  async put(key: string, body: Buffer, contentType: string) {
    if (this.s3) {
      await this.s3.send(new PutObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key, Body: body, ContentType: contentType }));
      return;
    }
    const p = this.localPath(key);
    await mkdir(dirname(p), { recursive: true });
    await writeFile(p, body);
  }

  async delete(key: string) {
    if (this.s3) {
      await this.s3.send(new DeleteObjectCommand({ Bucket: this.env.S3_BUCKET, Key: key }));
      return;
    }
    await rm(this.localPath(key), { force: true });
  }

  // ---- local driver helpers ----
  private localPath(key: string): string {
    const root = resolve(this.env.LOCAL_STORAGE_DIR);
    const p = resolve(join(root, key));
    if (!p.startsWith(root + '/') && !p.startsWith(root + '\\')) throw new Error('bad key');
    return p;
  }
  private sign(op: string, key: string, exp: number): string {
    return createHmac('sha256', this.env.MEDIA_SIGNING_SECRET ?? '').update(`${op}\n${key}\n${exp}`).digest('base64url');
  }
  private localUrl(op: 'get' | 'put', key: string, ttl: number): string {
    const exp = Math.floor(Date.now() / 1000) + ttl;
    const base = this.env.PUBLIC_API_URL ?? `http://localhost:${this.env.PORT}`;
    return `${base}/v1/media/${op}?k=${encodeURIComponent(key)}&e=${exp}&s=${this.sign(op, key, exp)}`;
  }
  verifyLocal(op: 'get' | 'put', key: string, exp: number, sig: string): boolean {
    if (this.env.STORAGE_DRIVER !== 'local' || !Number.isFinite(exp) || exp < Date.now() / 1000) return false;
    const a = Buffer.from(this.sign(op, key, exp));
    const b = Buffer.from(sig);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

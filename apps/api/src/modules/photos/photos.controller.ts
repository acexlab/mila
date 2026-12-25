import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Post, Put, Query, Req, Res, UseGuards } from '@nestjs/common';
import type { Request, Response } from 'express';
import { photoOrderSchema, photoUploadUrlSchema, type PhotoUploadUrlInput } from '@mila/shared';
import type { z } from 'zod';
import { CurrentUser, type AuthUser } from '../../common/current-user';
import { AppError } from '../../common/errors';
import { zbody } from '../../common/zod.pipe';
import { AuthGuard } from '../../guards/auth.guard';
import { VerifiedAdultGuard } from '../../guards/eligibility.guards';
import { StorageService } from '../../infra/storage.service';
import { PhotosService } from './photos.service';

@Controller('v1/me/photos')
@UseGuards(AuthGuard, VerifiedAdultGuard)
export class PhotosController {
  constructor(private readonly photos: PhotosService) {}

  @Post('upload-url')
  uploadUrl(@CurrentUser() u: AuthUser, @Body(zbody(photoUploadUrlSchema)) b: PhotoUploadUrlInput) {
    return this.photos.uploadUrl(u.id, b);
  }
  @Post(':id/complete')
  @HttpCode(202)
  complete(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    return this.photos.complete(u.id, id);
  }
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() u: AuthUser, @Param('id', new ParseUUIDPipe()) id: string) {
    await this.photos.remove(u.id, id);
  }
  @Put('order')
  @HttpCode(204)
  async order(@CurrentUser() u: AuthUser, @Body(zbody(photoOrderSchema)) b: z.infer<typeof photoOrderSchema>) {
    await this.photos.reorder(u.id, b);
  }
}

/** Signed media URLs for the dev-only "local" storage driver. Disabled with the S3 driver. */
@Controller('v1/media')
export class MediaController {
  constructor(private readonly storage: StorageService) {}

  @Get('get')
  async get(@Query('k') k: string, @Query('e') e: string, @Query('s') s: string, @Res() res: Response) {
    if (!k || !this.storage.verifyLocal('get', k, Number(e), s)) throw new AppError('NOT_FOUND', 'Not found');
    const body = await this.storage.get(k);
    if (!body) throw new AppError('NOT_FOUND', 'Not found');
    const json = k.endsWith('.json'); // a data export
    res.setHeader('Content-Type', json ? 'application/json' : 'image/jpeg');
    if (json) res.setHeader('Content-Disposition', 'attachment; filename="mila-my-data.json"');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(body);
  }

  @Put('put')
  @HttpCode(200)
  async put(@Query('k') k: string, @Query('e') e: string, @Query('s') s: string, @Req() req: Request) {
    if (!k || !this.storage.verifyLocal('put', k, Number(e), s)) throw new AppError('NOT_FOUND', 'Not found');
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const c of req as AsyncIterable<Buffer>) {
      size += c.length;
      if (size > 10 * 1024 * 1024) throw new AppError('VALIDATION_FAILED', 'File too large');
      chunks.push(c);
    }
    await this.storage.put(k, Buffer.concat(chunks), String(req.header('content-type') ?? 'application/octet-stream'));
    return { ok: true };
  }
}

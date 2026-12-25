import { Module } from '@nestjs/common';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { ExportService } from './export.service';

@Module({ controllers: [AccountController], providers: [AccountService, ExportService], exports: [AccountService, ExportService] })
export class AccountModule {}

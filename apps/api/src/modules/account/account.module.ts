import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { AccountController } from './account.controller';
import { AccountService } from './account.service';
import { ExportService } from './export.service';

@Module({ imports: [ProfilesModule], controllers: [AccountController], providers: [AccountService, ExportService], exports: [AccountService, ExportService] })
export class AccountModule {}

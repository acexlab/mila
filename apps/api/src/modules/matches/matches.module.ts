import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { MatchesController } from './matches.controller';
import { MatchesService } from './matches.service';

@Module({ imports: [ProfilesModule], controllers: [MatchesController], providers: [MatchesService] })
export class MatchesModule {}

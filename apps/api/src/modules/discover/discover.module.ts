import { Module } from '@nestjs/common';
import { ProfilesModule } from '../profiles/profiles.module';
import { DiscoverController } from './discover.controller';
import { DiscoverService } from './discover.service';
import { ProfileCards } from './profile-cards';

@Module({ imports: [ProfilesModule], controllers: [DiscoverController], providers: [DiscoverService, ProfileCards], exports: [ProfileCards] })
export class DiscoverModule {}

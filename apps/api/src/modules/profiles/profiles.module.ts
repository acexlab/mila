import { Module } from '@nestjs/common';
import { IMAGE_MODERATION, MockImageModerationProvider } from '../photos/image-moderation';
import { PhotoJobs } from '../photos/photo-jobs';
import { PhotoMapper } from '../photos/photo-mapper';
import { PhotoProcessor } from '../photos/photo-processor';
import { MediaController, PhotosController } from '../photos/photos.controller';
import { PhotosService } from '../photos/photos.service';
import { MatchAnswersController } from '../match-answers/match-answers.controller';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { PhotoCheckController } from '../photo-check/photo-check.controller';
import { PhotoCheckService } from '../photo-check/photo-check.service';
import { CatalogController } from './catalog.controller';
import { CompletionService } from './completion.service';
import { MeController } from './me.controller';
import { ProfilesService } from './profiles.service';

/** Profile, preferences, consents, age check, the photo pipeline (A02, A03, A04) and the photo check. */
@Module({
  controllers: [MeController, CatalogController, PhotosController, MediaController, MatchAnswersController, PhotoCheckController],
  providers: [
    ProfilesService, CompletionService, MatchAnswersService, PhotosService, PhotoMapper, PhotoProcessor, PhotoJobs, PhotoCheckService,
    { provide: IMAGE_MODERATION, useClass: MockImageModerationProvider },
  ],
  exports: [ProfilesService, CompletionService, MatchAnswersService, PhotoMapper, PhotoProcessor, PhotoCheckService],
})
export class ProfilesModule {}

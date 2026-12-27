import { Module } from '@nestjs/common';
import { IMAGE_MODERATION, MockImageModerationProvider } from '../photos/image-moderation';
import { PhotoJobs } from '../photos/photo-jobs';
import { PhotoMapper } from '../photos/photo-mapper';
import { PhotoProcessor } from '../photos/photo-processor';
import { MediaController, PhotosController } from '../photos/photos.controller';
import { PhotosService } from '../photos/photos.service';
import { MatchAnswersController } from '../match-answers/match-answers.controller';
import { MatchAnswersService } from '../match-answers/match-answers.service';
import { CatalogController } from './catalog.controller';
import { CompletionService } from './completion.service';
import { MeController } from './me.controller';
import { ProfilesService } from './profiles.service';

/** Profile, preferences, consents, age check and the photo pipeline (A02, A03, A04). */
@Module({
  controllers: [MeController, CatalogController, PhotosController, MediaController, MatchAnswersController],
  providers: [
    ProfilesService, CompletionService, MatchAnswersService, PhotosService, PhotoMapper, PhotoProcessor, PhotoJobs,
    { provide: IMAGE_MODERATION, useClass: MockImageModerationProvider },
  ],
  exports: [ProfilesService, CompletionService, MatchAnswersService, PhotoMapper, PhotoProcessor],
})
export class ProfilesModule {}

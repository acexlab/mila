import './config/load-env-file';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { WorkersService } from './modules/jobs/workers.service';

/** Standalone worker process (beta: its own container). No HTTP server. */
async function main() {
  WorkersService.forceStart = true;
  const app = await NestFactory.createApplicationContext(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
}
void main();

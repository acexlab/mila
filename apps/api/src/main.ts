import './config/load-env-file';
import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { configureApp } from './bootstrap';
import { assertLegalReady, loadEnv } from './config/env';

async function main() {
  const env = loadEnv();
  assertLegalReady(env);
  const app = await NestFactory.create(AppModule, { bufferLogs: true, rawBody: true });
  app.useLogger(app.get(Logger));
  configureApp(app, env);
  // 0.0.0.0 so the Android emulator (10.0.2.2) and phones on the LAN can reach it.
  await app.listen(env.PORT, env.HOST);
  app.get(Logger).log(`MILA API listening on http://${env.HOST}:${env.PORT}`);
}
void main();

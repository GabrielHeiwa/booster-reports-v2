import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiModule } from './api.module.js';
import { apiConfig } from './shared/config.js';

const app = await NestFactory.create<NestExpressApplication>(ApiModule, { bodyParser: false });
app.setGlobalPrefix('api');
app.disable('x-powered-by');
app.useBodyParser('json', { limit: '12mb' });
app.enableShutdownHooks();
await app.listen(apiConfig().PORT);

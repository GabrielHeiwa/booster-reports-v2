import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import { ApiModule } from './api.module.js';
import { apiConfig } from './shared/config.js';

const app = await NestFactory.create<NestExpressApplication>(ApiModule, { bodyParser: false });
app.setGlobalPrefix('api');
app.disable('x-powered-by');
// Só o Traefik fala com a API, então só o endereço que ele informa vale.
app.set('trust proxy', 1);
app.use(cookieParser());
app.useBodyParser('json', { limit: '12mb' });
app.enableShutdownHooks();
await app.listen(apiConfig().PORT);

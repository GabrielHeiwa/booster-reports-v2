import { BullModule } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { LimitsService } from '../pdfs/limits.service.js';
import { QueueBoard } from '../queue/queue-board.service.js';
import { PDF_QUEUE } from '../queue/jobs.js';
import { sharedConfig } from './config.js';
import { PrismaService } from './prisma.service.js';
import { RedisService } from './redis.service.js';
import { StorageService } from './storage.service.js';

const services = [PrismaService, RedisService, StorageService, QueueBoard, LimitsService];

/** O que a API e os geradores usam em comum. */
@Global()
@Module({
  imports: [
    BullModule.forRootAsync({ useFactory: () => ({ connection: { url: sharedConfig().REDIS_URL } }) }),
    BullModule.registerQueue({ name: PDF_QUEUE }),
  ],
  providers: services,
  exports: [BullModule, ...services],
})
export class SharedModule {}

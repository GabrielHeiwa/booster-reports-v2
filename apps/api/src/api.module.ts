import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { HealthController } from './health.controller.js';
import { CleanupService } from './pdfs/cleanup.service.js';
import { PdfsController } from './pdfs/pdfs.controller.js';
import { PdfsService } from './pdfs/pdfs.service.js';
import { QueueController } from './queue/queue.controller.js';
import { ReportsController } from './reports/reports.controller.js';
import { localOnly } from './shared/local-only.js';
import { SharedModule } from './shared/shared.module.js';

@Module({
  imports: [SharedModule],
  controllers: [PdfsController, ReportsController, QueueController, HealthController],
  providers: [PdfsService, CleanupService],
})
export class ApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // O Docker confere a saúde por dentro, com outro endereço.
    consumer.apply(localOnly).exclude('health').forRoutes('{*path}');
  }
}

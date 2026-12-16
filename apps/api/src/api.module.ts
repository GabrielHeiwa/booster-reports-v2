import { type MiddlewareConsumer, Module, type NestModule } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth/auth.controller.js';
import { VisitorMiddleware } from './auth/visitor.middleware.js';
import { HealthController } from './health.controller.js';
import { CleanupService } from './pdfs/cleanup.service.js';
import { PdfsController } from './pdfs/pdfs.controller.js';
import { PdfsService } from './pdfs/pdfs.service.js';
import { QueueController } from './queue/queue.controller.js';
import { ReportsController } from './reports/reports.controller.js';
import { apiConfig } from './shared/config.js';
import { SharedModule } from './shared/shared.module.js';

@Module({
  imports: [
    SharedModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: apiConfig().SESSION_SECRET,
        signOptions: { expiresIn: '7d', algorithm: 'HS256' },
        verifyOptions: { algorithms: ['HS256'] },
      }),
    }),
  ],
  controllers: [AuthController, PdfsController, ReportsController, QueueController, HealthController],
  providers: [PdfsService, CleanupService],
})
export class ApiModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(VisitorMiddleware).forRoutes('{*path}');
  }
}

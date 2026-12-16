import { Controller, Get } from '@nestjs/common';
import { PrismaService } from './shared/prisma.service.js';
import { RedisService } from './shared/redis.service.js';

@Controller('health')
export class HealthController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  @Get()
  async check(): Promise<{ ok: true }> {
    await Promise.all([this.prisma.$queryRaw`SELECT 1`, this.redis.ping()]);
    return { ok: true };
  }
}

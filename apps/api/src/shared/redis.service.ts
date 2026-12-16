import { Injectable, type OnApplicationShutdown } from '@nestjs/common';
import { Redis } from 'ioredis';
import { sharedConfig } from './config.js';

@Injectable()
export class RedisService extends Redis implements OnApplicationShutdown {
  constructor() {
    super(sharedConfig().REDIS_URL);
  }

  onApplicationShutdown(): void {
    this.disconnect();
  }
}

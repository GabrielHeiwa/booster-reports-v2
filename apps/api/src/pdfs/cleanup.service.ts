import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../shared/prisma.service.js';
import { StorageService } from '../shared/storage.service.js';
import { type Charge, LimitsService } from './limits.service.js';

const EVERY = 10 * 60_000;
const PER_ROUND = 500;
/** Bem mais do que três tentativas levam. Quem passou disto se perdeu no caminho. */
const LOST_AFTER = 30 * 60_000;

/** Apaga o que passou do prazo. Repetir não causa dano, então pode rodar a qualquer hora. */
@Injectable()
export class CleanupService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CleanupService.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly limits: LimitsService,
  ) {}

  onModuleInit(): void {
    const run = () => void this.run().catch((error) => this.logger.error(`Limpeza falhou: ${String(error)}`));
    run();
    this.timer = setInterval(run, EVERY);
  }

  onApplicationShutdown(): void {
    clearInterval(this.timer);
  }

  async run(now = new Date()): Promise<void> {
    await this.failLost(now);
    for (;;) {
      const expired = await this.prisma.pdf.findMany({
        where: { expiresAt: { lte: now } },
        select: { id: true },
        take: PER_ROUND,
      });
      if (!expired.length) return;
      const ids = expired.map(({ id }) => id);
      // Arquivo primeiro: se falhar, a linha continua lá para a próxima tentativa.
      await this.storage.remove(ids.flatMap((id) => [StorageService.pdf(id), StorageService.input(id)]));
      await this.prisma.pdf.deleteMany({ where: { id: { in: ids } } });
      this.logger.log(`${ids.length} PDFs vencidos apagados`);
    }
  }

  private async failLost(now: Date): Promise<void> {
    const lost = await this.prisma.pdf.findMany({
      where: { status: 'waiting', createdAt: { lte: new Date(now.getTime() - LOST_AFTER) } },
      take: PER_ROUND,
    });
    for (const { id, charge } of lost) {
      const { count } = await this.prisma.pdf.updateMany({
        where: { id, status: 'waiting' },
        data: { status: 'failed', finishedAt: now },
      });
      if (count) await this.limits.giveBack(charge as unknown as Charge);
    }
  }
}

import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../shared/prisma.service.js';
import { StorageService } from '../shared/storage.service.js';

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
    await this.prisma.pdf.updateMany({
      where: { status: 'waiting', createdAt: { lte: new Date(now.getTime() - LOST_AFTER) } },
      data: { status: 'failed', finishedAt: now },
    });
  }
}

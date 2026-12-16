import { randomBytes } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { ConflictException, Controller, HttpCode, type MessageEvent, Post, Sse } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { concatMap, distinctUntilChanged, map, type Observable, retry, share, timer } from 'rxjs';
import { LimitsService } from '../pdfs/limits.service.js';
import { apiConfig } from '../shared/config.js';
import { demoJobId, JOB_OPTIONS, PDF_QUEUE, PRIORITY, type PdfJob } from './jobs.js';
import { QueueBoard, type QueueSnapshot } from './queue-board.service.js';

const BATCH = 100;
const MAX_SCREEN_REQUESTS = 5;
const REFRESH = 300;
const KEEP_ALIVE = 15_000;

const sameBoard = (a: QueueSnapshot, b: QueueSnapshot): boolean =>
  b.now - a.now < KEEP_ALIVE && JSON.stringify({ ...a, now: 0 }) === JSON.stringify({ ...b, now: 0 });

@Controller('queue')
export class QueueController {
  /** Uma leitura só, dividida entre todos que estão com a tela aberta. Sem ninguém, ela para. */
  private readonly stream: Observable<MessageEvent>;

  constructor(
    private readonly board: QueueBoard,
    private readonly limits: LimitsService,
    @InjectQueue(PDF_QUEUE) private readonly queue: Queue<PdfJob>,
  ) {
    this.stream = timer(0, REFRESH).pipe(
      concatMap(() => this.board.snapshot()),
      distinctUntilChanged(sameBoard),
      map((data) => ({ data })),
      retry({ delay: 2_000 }),
      share(),
    );
  }

  @Sse('events')
  events(): Observable<MessageEvent> {
    return this.stream;
  }

  /** Lote de demonstração: PDFs de verdade, de 1.000 linhas, gerados e descartados. */
  @Post('demo')
  @HttpCode(202)
  async demo(): Promise<void> {
    const busy = () => new ConflictException('Já existe um lote em andamento.');
    if (await this.board.runningBatch()) throw busy();
    const charge = await this.limits.takeHour(
      [{ key: 'limit:demo', max: apiConfig().DEMO_HOURLY_LIMIT }],
      (minutes) => `A demonstração já rodou bastante nesta hora. Tente de novo em ${minutes} min.`,
    );
    const id = randomBytes(6).toString('hex');
    try {
      if (!(await this.board.startBatch(id, BATCH))) throw busy();
      await this.queue.addBulk(
        Array.from({ length: BATCH }, (_, index) => ({
          name: 'demo',
          data: { kind: 'demo' as const, batch: id, index },
          opts: { ...JOB_OPTIONS, jobId: demoJobId(id, index), priority: PRIORITY.batch },
        })),
      );
    } catch (error) {
      await this.limits.giveBack(charge);
      if ((await this.board.runningBatch()) === id) await this.board.cancelBatch(id);
      throw error;
    }
  }

  /** Um pedido avulso no meio do lote, para ver que ele passa na frente. */
  @Post('demo/screen')
  @HttpCode(202)
  async screen(): Promise<void> {
    const batch = await this.board.runningBatch();
    if (!batch) throw new ConflictException('Comece um lote primeiro.');
    await this.limits.takeHour(
      [{ key: `limit:demo:${batch}`, max: MAX_SCREEN_REQUESTS }],
      () => `São até ${MAX_SCREEN_REQUESTS} pedidos avulsos por lote.`,
    );
    await this.queue.add('demo', { kind: 'demo', batch, index: -1 }, { ...JOB_OPTIONS, priority: PRIORITY.screen });
  }

  /** Derruba de verdade o gerador que pegar o próximo PDF do lote. O Docker sobe outro no lugar. */
  @Post('demo/crash')
  @HttpCode(202)
  async crash(): Promise<void> {
    if (!(await this.board.requestCrash())) {
      throw new ConflictException('Dá para derrubar um gerador por lote, enquanto ele está rodando.');
    }
  }
}

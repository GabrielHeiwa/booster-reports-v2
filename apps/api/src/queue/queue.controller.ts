import { randomBytes } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import { ConflictException, Controller, HttpCode, type MessageEvent, Post, Sse } from '@nestjs/common';
import type { Queue } from 'bullmq';
import { concatMap, distinctUntilChanged, map, type Observable, retry, share, timer } from 'rxjs';
import { demoJobId, JOB_OPTIONS, PDF_QUEUE, PRIORITY, type PdfJob } from './jobs.js';
import { QueueBoard, type QueueSnapshot } from './queue-board.service.js';

const BATCH = 100;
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
